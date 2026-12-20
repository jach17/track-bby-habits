"""Mapeo ORM. El esquema lo define Liquibase (db/changelog); aquí solo se refleja."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import ARRAY, BigInteger, DateTime, ForeignKey, String, Text, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

TZ = DateTime(timezone=True)


class Base(DeclarativeBase):
    pass


class SpaceRow(Base):
    __tablename__ = "spaces"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    sync_revision: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())


class UserRow(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(Text)
    space_id: Mapped[UUID] = mapped_column(ForeignKey("spaces.id"))
    created_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())


class SpaceInviteRow(Base):
    __tablename__ = "space_invites"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    space_id: Mapped[UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    expires_at: Mapped[datetime] = mapped_column(TZ)
    used_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    used_at: Mapped[datetime | None] = mapped_column(TZ)
    created_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())


class DeviceTokenRow(Base):
    __tablename__ = "device_tokens"

    token: Mapped[str] = mapped_column(String(512), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    platform: Mapped[str] = mapped_column(String(16))
    updated_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())


class _SyncedRow:
    """Columnas comunes de las tablas sincronizadas."""

    space_id: Mapped[UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"), primary_key=True)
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
    # Ancla del ciclo cuyo vencimiento ya se avisó por push (solo lo escribe el servidor).
    due_notified_anchor: Mapped[datetime | None] = mapped_column(TZ)
