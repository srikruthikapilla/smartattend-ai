"""One-time student and attendance reset. Run from the backend directory."""
import argparse

from sqlalchemy import delete, func, select

from app.database import engine
from app.models.db_models import (
    AttendanceCaptureLog, AttendanceRecord, AttendanceSession, Student,
    StudentFaceEmbedding, StudentGroupMember,
)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute", action="store_true", help="Permanently delete the listed rows")
    args = parser.parse_args()
    tables = [
        StudentGroupMember, StudentFaceEmbedding, AttendanceCaptureLog,
        AttendanceRecord, AttendanceSession, Student,
    ]
    with engine.begin() as connection:
        for model in tables:
            table = model.__table__
            count = connection.execute(select(func.count()).select_from(table)).scalar_one()
            print(f"{table.name}: {count}")
        if not args.execute:
            print("Preview only. Add --execute to delete these rows permanently.")
            return
        for model in tables:
            connection.execute(delete(model.__table__))
    print("Student and attendance data cleared.")


if __name__ == "__main__":
    main()
