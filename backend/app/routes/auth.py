"""
Smart Attend — Authentication & User Management Routes
========================================================
Dedicated authentication for Faculty and Administrators using native bcrypt.
Password recovery and student identity verification use Google Sign-In.
Students activate their roster accounts with verified Gmail.
"""

import os
import secrets
import hashlib
import string
import time
import uuid
import logging
import re
import json
from typing import Literal, Optional, Dict, List, Any
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status, Depends, Request, Response
from pydantic import Field, BaseModel, EmailStr
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
import jwt as pyjwt

from app.config import JWT_SECRET, COOKIE_NAME, COOKIE_MAX_AGE, COOKIE_DOMAIN, COOKIE_SECURE, COOKIE_SAMESITE
from app.database import get_db
from app.dependencies.auth import get_current_user, get_optional_current_user, require_role
from app.models.db_models import Admin, Faculty, Student, AttendanceRecord, AuditLog
from app.utils.security import hash_password, verify_password, credential_version
from app.utils.redis_client import claim_once

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Rate Limiter (optional — degrades gracefully if slowapi is not installed)
# ---------------------------------------------------------------------------
try:
    from slowapi import Limiter  # type: ignore
    from slowapi.util import get_remote_address  # type: ignore
    from app.config import REDIS_URL, REDIS_CONNECT_TIMEOUT, REDIS_SOCKET_TIMEOUT
    _limiter = Limiter(
        key_func=get_remote_address,
        storage_uri=REDIS_URL,
        storage_options={
            "socket_connect_timeout": REDIS_CONNECT_TIMEOUT,
            "socket_timeout": REDIS_SOCKET_TIMEOUT,
        },
        in_memory_fallback_enabled=True,
        swallow_errors=True
    )
    _RATE_LIMIT_AVAILABLE = True
except ImportError:
    _limiter = None
    _RATE_LIMIT_AVAILABLE = False


def _get_email_rate_limit_key(request: Request) -> str:
    """
    Extract email identifier for rate limiting OTP & auth requests.
    Prevents false 429 rate limit collisions for distinct users on shared campus Wi-Fi / NAT.
    """
    try:
        body = getattr(request, "_body", None)
        if body:
            data = json.loads(body)
            email = data.get("email")
            if email and isinstance(email, str):
                return f"email:{email.strip().lower()}"
    except Exception:
        pass
    email_param = request.query_params.get("email")
    if email_param:
        return f"email:{email_param.strip().lower()}"
    return get_remote_address(request)


def _get_hall_ticket_rate_limit_key(request: Request) -> str:
    """
    Extract hall ticket identifier for rate limiting enrollment OTP requests.
    Prevents false 429 rate limit collisions for distinct students on shared campus Wi-Fi / NAT.
    """
    try:
        body = getattr(request, "_body", None)
        if body:
            data = json.loads(body)
            ht = data.get("hall_ticket_no") or data.get("hallTicketNo") or data.get("hallTicket")
            if ht and isinstance(ht, str):
                return f"ht:{ht.strip().upper()}"
    except Exception:
        pass
    ht_param = request.query_params.get("hall_ticket_no")
    if ht_param:
        return f"ht:{ht_param.strip().upper()}"
    path_ticket = request.url.path.rstrip("/").rsplit("/", 1)[-1]
    if re.fullmatch(r"2[0-9A-Za-z]{8,9}", path_ticket):
        return f"ht:{path_ticket.upper()}"
    return get_remote_address(request)

def get_checkin_rate_limit_key(request: Request) -> str:
    """Rate-limit check-ins per student, avoiding campus NAT collisions."""
    try:
        body = getattr(request, "_body", None)
        if body:
            data = json.loads(body)
            hall = data.get("hallTicket") or data.get("hall_ticket") or "unknown"
            return f"checkin:{str(hall).strip().upper()}"
    except Exception:
        pass
    return get_remote_address(request)


def _rate_limit(limit_string: str, key_func=None):
    """Decorator factory that applies rate limiting when slowapi is available."""
    def decorator(func):
        if _RATE_LIMIT_AVAILABLE and _limiter:
            if key_func is not None:
                return _limiter.limit(limit_string, key_func=key_func)(func)
            return _limiter.limit(limit_string)(func)
        return func
    return decorator

router = APIRouter(prefix="/api/auth", tags=["Authentication & Password Management"])


# ── Request / Response Schemas ──────────────────────────────────────────────

class LoginRequest(BaseModel):
    email: str
    password: Optional[str] = None
    role: Optional[str] = None

class GoogleResetRequest(BaseModel):
    email: str
    credential: str = Field(min_length=1, max_length=8192)
    new_password: str


class AdminDirectResetRequest(BaseModel):
    email: str
    new_password: str

class RegisterUserRequest(BaseModel):
    email: Optional[str] = None
    name: str
    role: str = "student"
    password: Optional[str] = None
    phone: Optional[str] = None
    college: Optional[str] = "Swarna Bharathi Institute of Science and Technology (SBIT)"
    designation: Optional[str] = None
    department: Optional[str] = None
    assigned_branch: Optional[str] = None
    hall_ticket_no: Optional[str] = None
    branch: Optional[str] = None
    year: Optional[str] = "3"
    status: Optional[str] = "approved"

class UpdateUserRequest(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None
    designation: Optional[str] = None
    department: Optional[str] = None
    assigned_branch: Optional[str] = None
    hall_ticket_no: Optional[str] = None
    branch: Optional[str] = None
    year: Optional[str] = None
    college: Optional[str] = None

class BulkStudentItem(BaseModel):
    email: Optional[str] = None
    name: str
    hall_ticket_no: Optional[str] = None
    branch: Optional[str] = None
    year: Optional[str] = None
    phone: Optional[str] = None
    college: Optional[str] = None
    status: Optional[str] = "approved"

class BulkUpsertRequest(BaseModel):
    students: List[BulkStudentItem]

class BulkDeleteRequest(BaseModel):
    uids: List[str]

class BulkFacultyItem(BaseModel):
    name: str
    email: str
    password: Optional[str] = None  # If not provided, a random temporary password is generated
    phone: Optional[str] = None
    department: Optional[str] = "Computer Science & Engineering"
    designation: Optional[str] = "Assistant Professor"
    assigned_branch: Optional[str] = "CSE"
    college: Optional[str] = "Swarna Bharathi Institute of Science and Technology (SBIT)"
    status: Optional[str] = "approved"

class BulkFacultyRequest(BaseModel):
    faculty: List[BulkFacultyItem]

class GoogleStudentRequest(BaseModel):
    hall_ticket_no: str
    credential: str = Field(min_length=1, max_length=8192)
    purpose: Literal["enrollment", "report", "password_reset"]


class StudentResetPasswordRequest(BaseModel):
    reset_token: str = Field(min_length=1, max_length=4096)
    new_password: str = Field(min_length=8, max_length=72)


# ── Endpoints ───────────────────────────────────────────────────────────────

@router.get("/users")
def get_all_users(
    current_user: Dict[str, Any] = Depends(require_role(["admin", "faculty"])),
    db: Session = Depends(get_db)
):
    """
    Fetch all users across Admins, Faculty, and Students for frontend synchronization.
    Strictly restricted to Admin and Faculty roles (students are forbidden).
    """
    admins = db.query(Admin).all()
    faculty = db.query(Faculty).all()
    students = db.query(Student).all()

    unified_list = []
    for a in admins:
        d = a.to_dict()
        unified_list.append(d)
    for f in faculty:
        d = f.to_dict()
        unified_list.append(d)
    for s in students:
        d = s.to_dict()
        # Never expose raw biometric vectors in list endpoints
        d.pop("face_descriptor", None)
        unified_list.append(d)

    return {
        "success": True,
        "users": unified_list,
        "counts": {
            "admins": len(admins),
            "faculty": len(faculty),
            "students": len(students),
            "total": len(unified_list)
        }
    }


@router.post("/logout")
def logout(response: Response, caller=Depends(get_optional_current_user), db: Session = Depends(get_db)):
    """
    Logout user by clearing the httpOnly cookie.
    """
    if caller:
        db.add(AuditLog(id=uuid.UUID(caller["payload"]["jti"]), action="SESSION_REVOKED",
                        performed_by=caller["id"], performer_role=caller["role"],
                        details={"expires_at": caller["payload"]["exp"]}))
        db.commit()
    response.delete_cookie(
        key=COOKIE_NAME,
        domain=COOKIE_DOMAIN,
        secure=COOKIE_SECURE,
        httponly=True,
        samesite=COOKIE_SAMESITE
    )
    return {"success": True, "message": "Logged out successfully"}


@router.get("/me")
def get_me(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns the authenticated user's profile based on session cookie or Bearer token.
    """
    role = current_user.get("role", "").lower()
    user_id = current_user.get("id") or current_user.get("sub")
    
    if role == "admin":
        user = db.query(Admin).filter(Admin.id == user_id).first()
        if not user:
            user = db.query(Admin).filter(func.lower(Admin.email) == current_user.get("email", "").lower()).first()
        if user:
            return {"success": True, "user": user.to_dict()}
    elif role == "faculty":
        user = db.query(Faculty).filter(Faculty.id == user_id).first()
        if not user:
            user = db.query(Faculty).filter(func.lower(Faculty.email) == current_user.get("email", "").lower()).first()
        if user:
            return {"success": True, "user": user.to_dict()}
    elif role == "student":
        user = db.query(Student).filter(Student.id == user_id).first()
        if not user:
            user = db.query(Student).filter(func.lower(Student.email) == current_user.get("email", "").lower()).first()
        if user:
            return {"success": True, "user": user.to_dict()}
            
    return {"success": True, "user": current_user}



@router.post("/login")
@_rate_limit("10/minute")
def login(request: Request, response: Response, payload: LoginRequest, db: Session = Depends(get_db)):
    """
    Authenticate user against PostgreSQL:
    - Authentication is strictly enabled for Admins and Faculty only.
    - Rejects students with informative guidance (students use Face AI / Kiosk).
    - Sets httpOnly cookie with JWT token for secure authentication.
    """
    clean_email = payload.email.strip().lower()

    if not payload.password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password is required."
        )

    # 1. Check Administrator Account
    admin = db.query(Admin).filter(func.lower(Admin.email) == clean_email).first()
    if admin:
        if not verify_password(payload.password, admin.password_hash) or (payload.role and payload.role.lower() != "admin"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password."
            )

        user_id = str(admin.id)
        token_payload = {
            "sub": user_id,
            "id": user_id,
            "email": admin.email,
            "name": admin.name,
            "role": "admin",
            "jti": str(uuid.uuid4()),
            "credential_version": credential_version(admin.password_hash),
            "type": "access",
            "exp": int(time.time()) + (8 * 3600)  # 8-hour session
        }
        access_token = pyjwt.encode(token_payload, JWT_SECRET, algorithm="HS256")
        
        # Set httpOnly cookie
        response.set_cookie(
            key=COOKIE_NAME,
            value=access_token,
            max_age=COOKIE_MAX_AGE,
            domain=COOKIE_DOMAIN,
            secure=COOKIE_SECURE,
            httponly=True,
            samesite=COOKIE_SAMESITE
        )
        
        # Return user profile and access token for dual-authentication (cookie + Bearer)
        return {
            "success": True,
            "token": access_token,
            "user": admin.to_dict()
        }

    # 2. Check Faculty Account
    faculty = db.query(Faculty).filter(func.lower(Faculty.email) == clean_email).first()
    if faculty:
        if not verify_password(payload.password, faculty.password_hash) or (payload.role and payload.role.lower() != "faculty"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password."
            )
        if faculty.status != "approved":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Faculty account status is '{faculty.status}'. Please contact the administrator."
            )

        user_id = str(faculty.id)
        token_payload = {
            "sub": user_id,
            "id": user_id,
            "email": faculty.email,
            "name": faculty.name,
            "role": "faculty",
            "jti": str(uuid.uuid4()),
            "credential_version": credential_version(faculty.password_hash),
            "type": "access",
            "exp": int(time.time()) + (8 * 3600)  # 8-hour session
        }
        access_token = pyjwt.encode(token_payload, JWT_SECRET, algorithm="HS256")
        
        # Set httpOnly cookie
        response.set_cookie(
            key=COOKIE_NAME,
            value=access_token,
            max_age=COOKIE_MAX_AGE,
            domain=COOKIE_DOMAIN,
            secure=COOKIE_SECURE,
            httponly=True,
            samesite=COOKIE_SAMESITE
        )
        
        # Return user profile and access token for dual-authentication (cookie + Bearer)
        return {
            "success": True,
            "token": access_token,
            "user": faculty.to_dict()
        }

    # 3. Fail closed uniformly on any other account / student attempts / unknown emails.
    # Uniform 401 prevents account enumeration between admin, faculty, student, and non-existent emails.
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email or password."
    )


@router.post("/register")
def register_user(
    payload: RegisterUserRequest,
    caller: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """
    Register a user into the appropriate table:
    - role='admin': Inserts into admins table with bcrypt hash (admin caller required).
    - role='faculty': Inserts into faculty table with bcrypt hash (admin caller required).
    - role='student': Inserts into students table without password (public or admin).
    """
    clean_email = (payload.email or "").strip().lower() or None
    clean_ht = payload.hall_ticket_no.strip().upper() if payload.hall_ticket_no else None
    is_admin = bool(caller and caller.get("role", "").lower() == "admin")

    target_role = payload.role.lower() if payload.role else "student"

    if target_role in ["admin", "faculty"] and not is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Only an authenticated Administrator can register '{target_role}' accounts. Please log in as an administrator first."
        )

    if target_role not in ("admin", "faculty", "student"):
        raise HTTPException(400, "Invalid role.")

    # 1. Admin Registration
    if target_role == "admin":
        if not clean_email or "@" not in clean_email or "." not in clean_email.split("@")[-1]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid administrator email address is strictly mandatory."
            )

        existing = db.query(Admin).filter(func.lower(Admin.email) == clean_email).first()
        if existing:
            if payload.password:
                existing.password_hash = hash_password(payload.password)
            existing.name = payload.name
            existing.phone = payload.phone
            existing.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(existing)
            return {"success": True, "user": existing.to_dict(), "action": "updated"}

        if not payload.password:
            raise HTTPException(status_code=400, detail="Password is required for Admin account.")

        new_admin = Admin(
            id=uuid.uuid4(),
            email=clean_email,
            password_hash=hash_password(payload.password),
            name=payload.name,
            phone=payload.phone,
            college=payload.college or "Swarna Bharathi Institute of Science and Technology (SBIT)",
            designation=payload.designation or "System Administrator",
            status="approved"
        )
        db.add(new_admin)
        db.commit()
        db.refresh(new_admin)
        return {"success": True, "user": new_admin.to_dict(), "action": "created"}

    # 2. Faculty Registration
    elif target_role == "faculty":
        if not clean_email or "@" not in clean_email or "." not in clean_email.split("@")[-1]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid faculty email address is strictly mandatory."
            )

        existing = db.query(Faculty).filter(func.lower(Faculty.email) == clean_email).first()
        if existing:
            if payload.password:
                existing.password_hash = hash_password(payload.password)
            existing.name = payload.name
            existing.phone = payload.phone
            existing.department = payload.department
            existing.designation = payload.designation
            existing.assigned_branch = payload.assigned_branch
            existing.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(existing)
            return {"success": True, "user": existing.to_dict(), "action": "updated"}

        if not payload.password:
            raise HTTPException(status_code=400, detail="Password is required for Faculty account.")

        new_faculty = Faculty(
            id=uuid.uuid4(),
            email=clean_email,
            password_hash=hash_password(payload.password),
            name=payload.name,
            phone=payload.phone,
            department=payload.department or "Computer Science & Engineering",
            designation=payload.designation or "Assistant Professor",
            assigned_branch=payload.assigned_branch or "CSM",
            college=payload.college or "Swarna Bharathi Institute of Science and Technology (SBIT)",
            status=payload.status or "approved"
        )
        db.add(new_faculty)
        db.commit()
        db.refresh(new_faculty)
        return {"success": True, "user": new_faculty.to_dict(), "action": "created"}

    # 3. Student Registration (Passwordless Roster Record — Gmail verified on first login)
    else:
        if clean_email and ("@" not in clean_email or "." not in clean_email.split("@")[-1]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="If provided, student email must be a valid email address."
            )

        if not clean_ht:
            raise HTTPException(status_code=400, detail="Hall ticket number is required for student registration.")

        filters = [func.upper(Student.hall_ticket_no) == clean_ht]
        if clean_email:
            filters.append(func.lower(Student.email) == clean_email)

        existing = db.query(Student).filter(or_(*filters)).first()

        if existing:
            if not is_admin:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Student account '{clean_ht}' already exists."
                )
            existing.name = payload.name
            if clean_email is not None:
                existing.email = clean_email
            existing.phone = payload.phone
            existing.branch = payload.branch or existing.branch
            existing.year = payload.year or existing.year
            existing.updated_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(existing)
            return {"success": True, "user": existing.to_dict(), "action": "updated"}

        new_student = Student(
            id=uuid.uuid4(),
            hall_ticket_no=clean_ht,
            email=clean_email,
            name=payload.name,
            phone=payload.phone,
            branch=payload.branch or "CSE",
            year=payload.year or "3",
            college=payload.college or "Swarna Bharathi Institute of Science and Technology (SBIT)",
            status=(payload.status or "approved") if is_admin else "pending"
        )
        db.add(new_student)
        db.commit()
        db.refresh(new_student)
        return {"success": True, "user": new_student.to_dict(), "action": "created"}


@router.put("/users/{user_id}")
def update_user(
    user_id: str,
    payload: UpdateUserRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update profile in the appropriate table (Admin, Faculty, or Student)."""
    caller_id = str(current_user.get("id") or current_user.get("sub", ""))
    caller_role = current_user.get("role", "").lower()
    is_admin = caller_role == "admin"

    clean_id = user_id.strip()
    target_uuid = None
    try:
        target_uuid = uuid.UUID(clean_id)
    except Exception:
        pass

    # 1. Try Admin
    admin = db.query(Admin).filter(Admin.id == target_uuid).first() if target_uuid else db.query(Admin).filter(func.lower(Admin.email) == clean_id.lower()).first()
    if admin:
        if not is_admin and caller_id != str(admin.id):
            raise HTTPException(status_code=403, detail="Access denied.")
        update_data = payload.dict(exclude_unset=True)
        for field in ["name", "phone", "designation"]:
            if field in update_data and update_data[field] is not None:
                setattr(admin, field, update_data[field])
        admin.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(admin)
        return {"success": True, "user": admin.to_dict()}

    # 2. Try Faculty
    faculty = db.query(Faculty).filter(Faculty.id == target_uuid).first() if target_uuid else db.query(Faculty).filter(func.lower(Faculty.email) == clean_id.lower()).first()
    if faculty:
        if not is_admin and caller_id != str(faculty.id):
            raise HTTPException(status_code=403, detail="Access denied.")
        update_data = payload.dict(exclude_unset=True)
        for field in ["name", "phone", "designation", "department", "assigned_branch"]:
            if field in update_data and update_data[field] is not None:
                setattr(faculty, field, update_data[field])
        if is_admin and "status" in update_data and update_data["status"]:
            faculty.status = update_data["status"]
        faculty.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(faculty)
        return {"success": True, "user": faculty.to_dict()}

    # 3. Try Student
    student = db.query(Student).filter(Student.id == target_uuid).first() if target_uuid else db.query(Student).filter(
        (func.lower(Student.email) == clean_id.lower()) |
        (func.upper(Student.hall_ticket_no) == clean_id.upper())
    ).first()
    if student:
        if not is_admin and caller_id != str(student.id):
            raise HTTPException(403, "Access denied.")
        update_data = payload.dict(exclude_unset=True)
        for field in ["name", "phone", "branch", "year"]:
            if field in update_data and update_data[field] is not None:
                setattr(student, field, update_data[field])
        if is_admin and "status" in update_data and update_data["status"]:
            student.status = update_data["status"]
        student.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(student)
        return {"success": True, "user": student.to_dict()}

    raise HTTPException(status_code=404, detail=f"User '{clean_id}' not found.")


@router.delete("/users/{user_id}")
def delete_user(
    user_id: str,
    current_user: Dict[str, Any] = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    """Delete a user (student/faculty/admin) by ID, email, or hall ticket number."""
    clean_id = user_id.strip()
    target_uuid = None
    try:
        target_uuid = uuid.UUID(clean_id)
    except Exception:
        pass

    for model in [Admin, Faculty, Student]:
        if target_uuid:
            entity = db.query(model).filter(model.id == target_uuid).first()
        else:
            entity = db.query(model).filter(func.lower(model.email) == clean_id.lower()).first()
            if not entity and model == Student:
                entity = db.query(Student).filter(func.upper(Student.hall_ticket_no) == clean_id.upper()).first()

        if entity:
            if model == Admin:
                admin_count = db.query(Admin).count()
                if admin_count <= 1:
                    raise HTTPException(
                        status_code=400,
                        detail="Cannot delete the only remaining administrator account. Please add another administrator before removing this account."
                    )
            if model == Student:
                # Clean up associated attendance records
                try:
                    db.query(AttendanceRecord).filter(
                        (AttendanceRecord.hall_ticket_no == entity.hall_ticket_no) |
                        (AttendanceRecord.student_id == str(entity.id)) |
                        (AttendanceRecord.student_id == entity.hall_ticket_no)
                    ).delete(synchronize_session=False)
                except Exception as del_err:
                    logger.warning(f"Note cleaning student attendance records: {del_err}")

            db.delete(entity)
            db.commit()
            return {"success": True, "message": f"{model.__name__} {clean_id} deleted successfully."}

    raise HTTPException(status_code=404, detail=f"User '{clean_id}' not found.")


@router.post("/users/bulk-delete")
def bulk_delete_users(
    payload: BulkDeleteRequest,
    current_user: Dict[str, Any] = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    """Bulk delete users (students/faculty/admins) by UID or Hall Ticket. Requires Admin authorization."""
    deleted_count = 0
    for uid in payload.uids:
        clean_id = uid.strip()
        target_uuid = None
        try:
            target_uuid = uuid.UUID(clean_id)
        except Exception:
            pass

        for model in [Student, Faculty, Admin]:
            if target_uuid:
                entity = db.query(model).filter(model.id == target_uuid).first()
            else:
                entity = db.query(model).filter(func.lower(model.email) == clean_id.lower()).first()
                if not entity and model == Student:
                    entity = db.query(Student).filter(func.upper(Student.hall_ticket_no) == clean_id.upper()).first()

            if entity:
                if model == Admin:
                    admin_count = db.query(Admin).count()
                    if admin_count <= 1:
                        continue
                if model == Student:
                    try:
                        db.query(AttendanceRecord).filter(
                            (AttendanceRecord.hall_ticket_no == entity.hall_ticket_no) |
                            (AttendanceRecord.student_id == str(entity.id)) |
                            (AttendanceRecord.student_id == entity.hall_ticket_no)
                        ).delete(synchronize_session=False)
                    except Exception:
                        pass

                db.delete(entity)
                deleted_count += 1
                break

    db.commit()
    return {"success": True, "deleted_count": deleted_count, "message": f"Successfully deleted {deleted_count} user(s)."}



@router.post("/users/bulk")
def bulk_upsert_users(
    payload: BulkUpsertRequest,
    current_user: Dict[str, Any] = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    """Bulk upsert student roster into students table. Requires Admin authorization."""
    success_count = 0
    added_count = 0
    duplicate_count = 0
    now_dt = datetime.now(timezone.utc)

    for st in payload.students:
        raw_email = (st.email or "").strip().lower()
        clean_email = raw_email if (raw_email and "@" in raw_email and "." in raw_email.split("@")[-1]) else None
        clean_ht = st.hall_ticket_no.strip().upper() if st.hall_ticket_no else None

        if not clean_ht or not (st.name or "").strip():
            continue

        filters = [func.upper(Student.hall_ticket_no) == clean_ht]
        if clean_email:
            filters.append(func.lower(Student.email) == clean_email)

        existing = db.query(Student).filter(or_(*filters)).first()

        if existing:
            duplicate_count += 1
            existing.name = st.name
            existing.hall_ticket_no = clean_ht
            if clean_email is not None:
                existing.email = clean_email
            existing.phone = st.phone or existing.phone
            existing.branch = st.branch or existing.branch
            existing.year = st.year or existing.year
            existing.status = st.status or existing.status
            existing.updated_at = now_dt
        else:
            new_student = Student(
                id=uuid.uuid4(),
                hall_ticket_no=clean_ht,
                email=clean_email,
                name=st.name,
                branch=st.branch or "CSM",
                year=st.year or "3",
                college=st.college or "Swarna Bharathi Institute of Science and Technology (SBIT)",
                status=st.status or "approved",
                created_at=now_dt,
                updated_at=now_dt
            )
            db.add(new_student)
            added_count += 1
        success_count += 1

    db.commit()
    return {
        "success": True,
        "count": success_count,
        "added_count": added_count,
        "duplicate_count": duplicate_count,
    }


@router.post("/faculty/bulk")
def bulk_upsert_faculty(
    payload: BulkFacultyRequest,
    current_user: Dict[str, Any] = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    """Bulk upsert faculty records into faculty table from Excel. Requires Admin authorization."""
    success_count = 0
    now_dt = datetime.now(timezone.utc)

    for f in payload.faculty:
        clean_email = f.email.strip().lower()
        if not clean_email or not f.name:
            continue

        existing = db.query(Faculty).filter(func.lower(Faculty.email) == clean_email).first()
        # Generate a strong random temporary password if none provided
        if f.password and len(f.password) >= 8:
            pwd = f.password
        else:
            alphabet = string.ascii_letters + string.digits + "@#$!"
            pwd = ''.join(secrets.choice(alphabet) for _ in range(16))
        pwd_hash = hash_password(pwd)

        if existing:
            existing.name = f.name
            existing.phone = f.phone or existing.phone
            existing.department = f.department or existing.department
            existing.designation = f.designation or existing.designation
            existing.assigned_branch = f.assigned_branch or existing.assigned_branch
            existing.updated_at = now_dt
        else:
            new_faculty = Faculty(
                id=uuid.uuid4(),
                email=clean_email,
                password_hash=pwd_hash,
                name=f.name,
                phone=f.phone,
                department=f.department or "Computer Science & Engineering",
                designation=f.designation or "Assistant Professor",
                assigned_branch=f.assigned_branch or "CSE",
                college=f.college or "Swarna Bharathi Institute of Science and Technology (SBIT)",
                status=f.status or "approved",
                created_at=now_dt,
                updated_at=now_dt
            )
            db.add(new_faculty)
        success_count += 1

    db.commit()
    return {"success": True, "count": success_count}


# ── Password Reset Flow (Faculty & Admin Only, with Redis TTL & Brevo SMTP) ──

_google_keys = pyjwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=5)


@router.get("/google-config")
def google_config():
    return {"client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip()}


def verify_google_identity(credential: str, expected_email: str) -> dict:
    client_id = google_config()["client_id"]
    if not client_id:
        raise HTTPException(503, "Google verification is not configured.")
    try:
        key = _google_keys.get_signing_key_from_jwt(credential)
        claims = pyjwt.decode(
            credential, key.key, algorithms=["RS256"], audience=client_id,
            issuer=["accounts.google.com", "https://accounts.google.com"],
            options={"require": ["exp", "iat", "sub", "email", "email_verified"]},
        )
    except pyjwt.PyJWKClientConnectionError:
        raise HTTPException(503, "Google verification is temporarily unavailable.") from None
    except pyjwt.PyJWTError:
        raise HTTPException(401, "Google verification failed. Try signing in again.") from None

    email = claims["email"]
    if (not isinstance(email, str) or claims["email_verified"] is not True
            or not email.lower().endswith("@gmail.com")
            or email.lower() != expected_email.strip().lower()):
        raise HTTPException(403, "Choose the Gmail account registered with SmartAttend.")
    return claims


def consume_google_credential(credential: str, claims: dict) -> None:
    signed_content = credential.rsplit(".", 1)[0]
    digest = hashlib.sha256(signed_content.encode()).hexdigest()
    claimed = claim_once(f"google-identity:{digest}", ttl_seconds=max(1, int(claims["exp"]) - int(time.time())))
    if claimed is None:
        raise HTTPException(503, "Google verification is temporarily unavailable.")
    if not claimed:
        raise HTTPException(401, "This Google verification was already used. Sign in again.")


class StudentLoginRequest(BaseModel):
    hall_ticket_no: str = Field(min_length=9, max_length=10)
    password: str = Field(min_length=1, max_length=72)
    email: str | None = Field(default=None, max_length=255)
    credential: str | None = Field(default=None, max_length=8192)
    new_password: str | None = Field(default=None, max_length=72)


class StudentPasswordChange(BaseModel):
    password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)


def validate_student_password(password: str, hall_ticket: str) -> None:
    if len(password) < 8 or len(password.encode()) > 72:
        raise HTTPException(400, "Use a password of at least 8 characters and at most 72 bytes.")
    if password.strip().upper() == hall_ticket.upper():
        raise HTTPException(400, "Choose a password different from your hall ticket.")


def set_student_session(response: Response, student: Student) -> None:
    student_id = str(student.id)
    token = pyjwt.encode({
        "sub": student_id, "id": student_id, "role": "student",
        "jti": str(uuid.uuid4()), "type": "access",
        "credential_version": credential_version(student.password_hash),
        "exp": int(time.time()) + min(COOKIE_MAX_AGE, 8 * 3600),
    }, JWT_SECRET, algorithm="HS256")
    response.set_cookie(
        COOKIE_NAME, token, max_age=min(COOKIE_MAX_AGE, 8 * 3600),
        domain=COOKIE_DOMAIN, secure=COOKIE_SECURE, httponly=True, samesite=COOKIE_SAMESITE,
    )


@router.post("/student/login")
@_rate_limit("10/minute", key_func=_get_hall_ticket_rate_limit_key)
def student_login(request: Request, response: Response, payload: StudentLoginRequest, db: Session = Depends(get_db)):
    ticket = payload.hall_ticket_no.strip().upper()
    student = db.query(Student).filter(
        func.upper(Student.hall_ticket_no) == ticket, Student.status == "approved",
    ).with_for_update().first()
    if not student or len(payload.password.encode()) > 72:
        raise HTTPException(401, "Invalid hall ticket or password.")
    if student.password_hash:
        if payload.credential or payload.new_password or not verify_password(payload.password, student.password_hash):
            raise HTTPException(401, "Invalid hall ticket or password.")
    else:
        if payload.password != ticket:
            raise HTTPException(401, "Invalid hall ticket or password.")
        if not payload.credential and payload.new_password is None:
            current_email = student.email.strip().lower() if student.email and student.email.strip().lower().endswith("@gmail.com") else ""
            return {"requires_setup": True, "email": current_email}
        if not payload.credential or not payload.new_password:
            raise HTTPException(400, "Google verification and a new password are required.")
        expected_email = (payload.email or student.email or "").strip().lower()
        if not expected_email or not expected_email.endswith("@gmail.com"):
            raise HTTPException(400, "Please enter a valid @gmail.com address to verify.")
        validate_student_password(payload.new_password, ticket)
        claims = verify_google_identity(payload.credential, expected_email)
        consume_google_credential(payload.credential, claims)
        if expected_email != (student.email or "").strip().lower():
            duplicate = db.query(Student).filter(
                func.lower(Student.email) == expected_email,
                Student.id != student.id,
            ).first()
            if duplicate:
                raise HTTPException(409, "This Gmail address is already linked to another student account.")
            student.email = expected_email
        student.password_hash = hash_password(payload.new_password)
        db.commit()
    set_student_session(response, student)
    return {"success": True}


@router.post("/student/change-password")
@_rate_limit("10/minute")
def change_student_password(
    request: Request, response: Response, payload: StudentPasswordChange,
    caller: dict = Depends(require_role("student")), db: Session = Depends(get_db),
):
    student = db.query(Student).filter(
        Student.id == uuid.UUID(caller["id"]), Student.status == "approved",
    ).with_for_update().first()
    if (not student or not student.password_hash or len(payload.password.encode()) > 72
            or not verify_password(payload.password, student.password_hash)):
        raise HTTPException(401, "Current password is incorrect.")
    validate_student_password(payload.new_password, student.hall_ticket_no)
    student.password_hash = hash_password(payload.new_password)
    db.commit()
    set_student_session(response, student)
    return {"success": True}


@router.post("/reset-password")
@_rate_limit("10/minute", key_func=_get_email_rate_limit_key)
def reset_password(request: Request, response: Response, payload: GoogleResetRequest, db: Session = Depends(get_db)):
    claims = verify_google_identity(payload.credential, payload.email)
    clean_email = payload.email.strip().lower()
    if len(payload.new_password) < 8 or len(payload.new_password.encode()) > 72:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must have at least 8 characters and at most 72 bytes."
        )

    user = (
        db.query(Admin).filter(func.lower(Admin.email) == clean_email).first() or
        db.query(Faculty).filter(func.lower(Faculty.email) == clean_email).first() or
        db.query(Student).filter(func.lower(Student.email) == clean_email, Student.status == "approved").first()
    )

    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    if isinstance(user, Student):
        validate_student_password(payload.new_password, user.hall_ticket_no)

    consume_google_credential(payload.credential, claims)

    user.password_hash = hash_password(payload.new_password)
    user.updated_at = datetime.now(timezone.utc)
    db.commit()


    return {
        "success": True,
        "message": "Password successfully updated! You can now log in with your new password."
    }


@router.post("/admin-direct-reset")
def admin_direct_reset(
    payload: AdminDirectResetRequest,
    current_user: Dict[str, Any] = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    """Administrative direct password override for Faculty or Admin. Requires Admin authorization."""
    clean_email = payload.email.strip().lower()
    if len(payload.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters long."
        )

    user = (
        db.query(Admin).filter(func.lower(Admin.email) == clean_email).first() or
        db.query(Faculty).filter(func.lower(Faculty.email) == clean_email).first()
    )

    if not user:
        raise HTTPException(status_code=404, detail=f"Account {clean_email} not found.")

    user.password_hash = hash_password(payload.new_password)
    user.updated_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "success": True,
        "message": f"Password for {clean_email} updated successfully."
    }


@router.post("/student/verify-google")
@_rate_limit("10/minute", key_func=_get_hall_ticket_rate_limit_key)
def verify_student_google(
    request: Request,
    response: Response,
    payload: GoogleStudentRequest,
    db: Session = Depends(get_db),
):
    hall_ticket = payload.hall_ticket_no.strip().upper()
    if not re.fullmatch(r"2[0-9A-Z]{8,9}", hall_ticket):
        raise HTTPException(400, "Enter a valid hall ticket.")
    student = db.query(Student).filter(func.upper(Student.hall_ticket_no) == hall_ticket).first()
    if not student or student.status != "approved":
        raise HTTPException(403, "No approved student record was found. Check your hall ticket or ask an administrator to approve your roster entry.")
    if not student.email or not student.email.strip().lower().endswith("@gmail.com"):
        raise HTTPException(403, "Ask an administrator to add your Gmail address to your student record.")
    claims = verify_google_identity(payload.credential, student.email)
    consume_google_credential(payload.credential, claims)

    if payload.purpose == "password_reset":
        reset_jti = str(uuid.uuid4())
        return {
            "reset_token": pyjwt.encode(
                {
                    "ht": hall_ticket,
                    "jti": reset_jti,
                    "type": "student_password_reset",
                    "exp": int(time.time()) + 600,
                },
                JWT_SECRET,
                algorithm="HS256",
            ),
            "hall_ticket_no": hall_ticket,
            "email": student.email,
        }
    if payload.purpose == "report":
        return {"report_token": pyjwt.encode(
            {"ht": hall_ticket, "type": "attendance_report", "exp": int(time.time()) + 600},
            JWT_SECRET, algorithm="HS256",
        )}
    return {"enrollment_token": pyjwt.encode(
        {"ht": hall_ticket, "email": student.email, "type": "enrollment", "exp": int(time.time()) + 1800},
        JWT_SECRET, algorithm="HS256",
    )}


@router.post("/student/reset-password")
@_rate_limit("10/minute")
def student_reset_password(
    request: Request,
    payload: StudentResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Step 2: Reset student password using the single-use Google-verified reset_token."""
    try:
        claims = pyjwt.decode(
            payload.reset_token,
            JWT_SECRET,
            algorithms=["HS256"],
            options={"require": ["ht", "jti", "type", "exp"]},
        )
    except pyjwt.PyJWTError:
        raise HTTPException(401, "Verification expired or invalid. Please confirm with Google again.")
    if claims.get("type") != "student_password_reset":
        raise HTTPException(403, "Invalid reset token purpose.")

    hall_ticket = str(claims["ht"]).strip().upper()
    token_jti = str(claims["jti"])
    claimed = claim_once(f"student-pwd-reset:{token_jti}", ttl_seconds=max(1, int(claims["exp"]) - int(time.time())))
    if claimed is None:
        raise HTTPException(503, "Password reset is temporarily unavailable. Try again.")
    if not claimed:
        raise HTTPException(401, "This reset verification was already used. Please confirm with Google again.")

    student = db.query(Student).filter(
        func.upper(func.trim(Student.hall_ticket_no)) == hall_ticket,
        Student.status == "approved",
    ).with_for_update().first()
    if not student:
        raise HTTPException(404, "Student account not found.")

    validate_student_password(payload.new_password, student.hall_ticket_no)
    student.password_hash = hash_password(payload.new_password)
    student.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {
        "success": True,
        "hall_ticket_no": hall_ticket,
        "message": "Password updated successfully! You can now sign in with your new password.",
    }
