"""Class and club rosters."""
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user
from app.models.db_models import Student, StudentGroup, StudentGroupMember

router = APIRouter(prefix="/api/student-groups", tags=["Classes and clubs"])


class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    kind: Literal["class", "club"]
    branch: str = Field(min_length=1, max_length=50)
    section: str = Field(min_length=1, max_length=10)
    semester: int = Field(ge=1, le=12)
    year: int = Field(ge=1, le=10)


class MemberSelection(BaseModel):
    student_ids: list[UUID] = Field(max_length=2000)


class GroupDetails(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    branch: str = Field(min_length=1, max_length=50)
    section: str = Field(min_length=1, max_length=10)
    semester: int = Field(ge=1, le=12)
    year: int = Field(ge=1, le=10)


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


def group_data(db, group, user):
    students = db.query(Student).join(
        StudentGroupMember, Student.id == StudentGroupMember.student_id
    ).filter(StudentGroupMember.group_id == group.id).order_by(Student.name).all()
    return {
        "id": str(group.id), "name": group.name, "kind": group.kind,
        "branch": group.branch, "section": group.section, "semester": group.semester,
        "year": group.year, "can_edit": user.get("role") == "admin" or group.faculty_id == staff_id(user),
        "students": [{"id": str(s.id), "name": s.name, "hall_ticket_no": s.hall_ticket_no}
                     for s in students],
    }


@router.get("/directory")
def student_directory(user=Depends(get_current_user), db: Session = Depends(get_db)):
    staff_id(user)
    students = db.query(Student).filter(Student.status == "approved").order_by(Student.name).all()
    return [{"id": str(s.id), "name": s.name, "hall_ticket_no": s.hall_ticket_no} for s in students]


@router.get("")
def list_groups(user=Depends(get_current_user), db: Session = Depends(get_db)):
    staff_id(user)
    query = db.query(StudentGroup)
    return [group_data(db, group, user) for group in query.order_by(StudentGroup.name).all()]


@router.post("")
def create_group(payload: GroupCreate, user=Depends(get_current_user), db: Session = Depends(get_db)):
    owner = staff_id(user)
    name = payload.name.strip()
    if not name:
        raise HTTPException(422, "Enter a class or club name.")
    if not payload.branch.strip() or not payload.section.strip():
        raise HTTPException(422, "Enter a branch and section.")
    group = StudentGroup(name=name, kind=payload.kind, faculty_id=owner,
                         branch=payload.branch.strip().upper(), section=payload.section.strip().upper(),
                         semester=payload.semester, year=payload.year)
    db.add(group)
    db.commit()
    db.refresh(group)
    return group_data(db, group, user)


@router.put("/{group_id}")
def update_group(group_id: UUID, payload: GroupDetails, user=Depends(get_current_user),
                 db: Session = Depends(get_db)):
    group = find_group(db, group_id, user)
    if not all(value.strip() for value in (payload.name, payload.branch, payload.section)):
        raise HTTPException(422, "Name, branch and section are required.")
    group.name = payload.name.strip()
    group.branch = payload.branch.strip().upper()
    group.section = payload.section.strip().upper()
    group.semester = payload.semester
    group.year = payload.year
    db.commit()
    return group_data(db, group, user)


@router.post("/{group_id}/members")
def add_members(group_id: UUID, payload: MemberSelection, user=Depends(get_current_user),
                db: Session = Depends(get_db)):
    group = find_group(db, group_id, user)
    ids = set(payload.student_ids)
    students = db.query(Student).filter(Student.id.in_(ids), Student.status == "approved").all()
    if len(students) != len(ids):
        raise HTTPException(400, "One or more selected students are unavailable.")
    for student in students:
        if not db.get(StudentGroupMember, (group.id, student.id)):
            db.add(StudentGroupMember(group_id=group.id, student_id=student.id))
            db.flush()
    db.commit()
    return group_data(db, group, user)


@router.delete("/{group_id}/members/{student_id}")
def remove_member(group_id: UUID, student_id: UUID, user=Depends(get_current_user),
                  db: Session = Depends(get_db)):
    group = find_group(db, group_id, user)
    member = db.get(StudentGroupMember, (group.id, student_id))
    if member:
        db.delete(member)
        db.commit()
    return group_data(db, group, user)
