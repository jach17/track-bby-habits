"""Espacios compartidos: el conjunto de datos que sincronizan una o varias cuentas.

Cada usuario tiene un espacio personal con su mismo id. Puede unirse a otro espacio con un código de
invitación de un solo uso; sus datos personales se quedan aparte y los recupera al salir.
El dueño de un espacio es el usuario cuyo id coincide con el del espacio.
"""

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from app.domain.errors import DomainError

INVITE_TTL = timedelta(hours=24)
INVITE_CODE_LENGTH = 6
# Sin caracteres que se confunden al dictarlos o escribirlos (0/O, 1/I/L).
INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


@dataclass(frozen=True, slots=True)
class Member:
    user_id: UUID
    email: str


@dataclass(frozen=True, slots=True)
class Invite:
    code: str
    space_id: UUID
    created_by: UUID
    expires_at: datetime
    used_by: UUID | None = None


@dataclass(frozen=True, slots=True)
class SpaceView:
    """Lo que ve un usuario de su espacio activo."""

    id: UUID
    owner_id: UUID
    is_shared: bool  # tiene más de un miembro
    members: tuple[Member, ...]


def new_invite_code() -> str:
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(INVITE_CODE_LENGTH))


def normalize_invite_code(code: str) -> str:
    """Acepta minúsculas, espacios y guiones al escribirlo."""
    return "".join(ch for ch in code.upper() if ch.isalnum())


class InvalidInvite(DomainError):
    message = "El código no es válido o ya expiró."


class AlreadyInSpace(DomainError):
    message = "Ya estás en ese espacio."


class NotInSharedSpace(DomainError):
    message = "No estás en un espacio compartido."


class OwnerCannotLeave(DomainError):
    message = "Eres el dueño de este espacio; para dejar de compartir, quita a los demás miembros."


class NotOwner(DomainError):
    message = "Solo el dueño del espacio puede quitar miembros."


class MemberNotFound(DomainError):
    message = "Esa cuenta no es miembro de tu espacio."


class SpaceChanged(DomainError):
    message = "Tu cuenta cambió de espacio; vuelve a sincronizar."
