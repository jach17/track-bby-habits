"""Mapeo ORM. El esquema lo define Liquibase (db/changelog); aquí solo se refleja."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import ARRAY, BigInteger, DateTime, ForeignKey, String, Text, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

TZ = DateTime(timezone=True)


class Base(DeclarativeBase):
    pass


class UserRow(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    sync_revision: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())


class _SyncedRow:
    """Columnas comunes de las tablas sincronizadas."""

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    updated_at: Mapped[datetime] = mapped_column(TZ)
    deleted: Mapped[bool] = mapped_column(server_default=text("false"))
    revision: Mapped[int] = mapped_column(BigInteger)


class ActivityTypeRow(_SyncedRow, Base):
    __tablename__ = "activity_types"

    name: Mapped[str] = mapped_column(String(100))
    icon: Mapped[str] = mapped_column(String(32))
    mode: Mapped[str] = mapped_column(String(10))
    options: Mapped[list[str]] = mapped_column(ARRAY(Text))


class ActivityEntryRow(_SyncedRow, Base):
    __tablename__ = "activity_entries"

    type_id: Mapped[str] = mapped_column(String(64))
    option: Mapped[str | None] = mapped_column(String(200))
    start_at: Mapped[datetime] = mapped_column(TZ)
    end_at: Mapped[datetime | None] = mapped_column(TZ)
    note: Mapped[str | None] = mapped_column(Text)


class ReminderRow(_SyncedRow, Base):
    __tablename__ = "reminders"

    name: Mapped[str] = mapped_column(String(100))
    interval_minutes: Mapped[int]
    anchor: Mapped[datetime] = mapped_column(TZ)
