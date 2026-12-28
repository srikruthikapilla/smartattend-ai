"""Class and club rosters."""
from typing import Literal
from uuid import UUID
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user
from app.models.db_models import Student, StudentGroup, StudentGroupMember

router = APIRouter(prefix="/api/student-groups", tags=["Classes and clubs"])


class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    kind: Literal["class", "club"]


class RosterRow(BaseModel):
    hall_ticket_no: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    branch: str = Field(default="CSE", max_length=50)
    section: str = Field(default="A", max_length=10)
    year: str = Field(default="3", max_length=10)
    semester: str = Field(default="1", max_length=10)


class RosterImport(BaseModel):
    students: list[RosterRow] = Field(max_length=2000)


def staff_id(user):
    if user.get("role") not in ("faculty", "admin"):
        raise HTTPException(403, "Faculty or administrator account required.")
    return str(user.get("id") or user.get("sub"))


def find_group(db, group_id, user):
    owner = staff_id(user)
    group = db.get(StudentGroup, group_id)
    if not group or (user.get("role") != "admin" and group.faculty_id != owner):
        raise HTTPException(404, "Class or club not found.")
    return group


def group_data(db, group):
    students = db.query(Student).join(
        StudentGroupMember, Student.id == StudentGroupMember.student_id
    ).filter(StudentGroupMember.group_id == group.id).order_by(Student.name).all()
    return {
        "id": str(group.id), "name": group.name, "kind": group.kind,
        "students": [{"id": str(s.id), "name": s.name, "hall_ticket_no": s.hall_ticket_no,
                      "email": s.email} for s in students],
    }


@router.get("")
def list_groups(user=Depends(get_current_user), db: Session = Depends(get_db)):
    owner = staff_id(user)
    query = db.query(StudentGroup)
    if user.get("role") != "admin":
        query = query.filter(StudentGroup.faculty_id == owner)
    return [group_data(db, group) for group in query.order_by(StudentGroup.name).all()]


@router.post("")
def create_group(payload: GroupCreate, user=Depends(get_current_user), db: Session = Depends(get_db)):
    owner = staff_id(user)
    name = payload.name.strip()
    if not name:
        raise HTTPException(422, "Enter a class or club name.")
    group = StudentGroup(name=name, kind=payload.kind, faculty_id=owner)
    db.add(group)
    db.commit()
    db.refresh(group)
    return group_data(db, group)


@router.post("/{group_id}/import")
def import_roster(group_id: UUID, payload: RosterImport, user=Depends(get_current_user),
                  db: Session = Depends(get_db)):
    group = find_group(db, group_id, user)
    added = linked = 0
    errors = []
    for index, row in enumerate(payload.students, 1):
        ticket = row.hall_ticket_no.strip().upper()
        email = row.email.strip().lower()
        if not re.fullmatch(r"2[A-Z0-9]{8,9}", ticket) or not row.name.strip() or "@" not in email:
            errors.append(f"Row {index}: a valid hall ticket, name and email are required.")
            continue
        student = db.query(Student).filter(func.upper(Student.hall_ticket_no) == ticket).first()
        if student and student.email.strip().lower() != email:
            errors.append(f"Row {index}: email differs from the existing student record.")
            continue
        email_owner = db.query(Student).filter(func.lower(Student.email) == email).first()
        if email_owner and (not student or email_owner.id != student.id):
            errors.append(f"Row {index}: email belongs to a different hall ticket.")
            continue
        if not student:
            student = Student(hall_ticket_no=ticket, name=row.name.strip(), email=email,
                              branch=row.branch, section=row.section, year=row.year,
                              semester=row.semester, status="approved")
            db.add(student)
            db.flush()
            added += 1
        membership = db.get(StudentGroupMember, (group.id, student.id))
        if not membership:
            db.add(StudentGroupMember(group_id=group.id, student_id=student.id))
            db.flush()
            linked += 1
    db.commit()
    return {"created": added, "linked": linked, "errors": errors, "group": group_data(db, group)}


@router.delete("/{group_id}/members/{student_id}")
def remove_member(group_id: UUID, student_id: UUID, user=Depends(get_current_user),
                  db: Session = Depends(get_db)):
    group = find_group(db, group_id, user)
    member = db.get(StudentGroupMember, (group.id, student_id))
    if member:
        db.delete(member)
        db.commit()
    return group_data(db, group)
