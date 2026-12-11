from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

MIN_PASSWORD_LENGTH = 8


@dataclass(frozen=True, slots=True)
class User:
    id: UUID
    email: str
    password_hash: str
    created_at: datetime


def normalize_email(email: str) -> str:
    """El email es la identidad del usuario: se compara y guarda sin espacios y en minúsculas."""
    return email.strip().lower()
