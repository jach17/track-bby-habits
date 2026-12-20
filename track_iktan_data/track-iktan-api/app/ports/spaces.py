from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.domain.spaces import Invite, Member


class SpaceRepository(Protocol):
    async def members(self, space_id: UUID) -> list[Member]:
        """Usuarios cuyo espacio activo es `space_id`, ordenados por correo."""
        ...

    async def add_invite(self, invite: Invite) -> None:
        """Lanza KeyError si el código ya existe (colisión; se reintenta con otro)."""
        ...

    async def get_invite(self, code: str) -> Invite | None: ...

    async def join(self, user_id: UUID, code: str, space_id: UUID, at: datetime) -> bool:
        """Marca el código como usado por `user_id` y mueve al usuario a `space_id`, en una transacción.
        Devuelve False si otro lo usó primero (carrera)."""
        ...

    async def set_space(self, user_id: UUID, space_id: UUID) -> None: ...


class DeviceTokenRepository(Protocol):
    async def upsert(self, token: str, user_id: UUID, platform: str, at: datetime) -> None:
        """Un token pertenece a un solo usuario: si ya existía con otro, se reasigna."""
        ...

    async def delete(self, tokens: list[str]) -> None: ...

    async def tokens_for_space(self, space_id: UUID) -> list[str]:
        """Tokens de todos los miembros del espacio."""
        ...


class PushMessenger(Protocol):
    async def send(self, tokens: list[str], data: dict[str, str]) -> list[str]:
        """Envía un mensaje de solo datos (la app decide cómo mostrarlo; `type` dice qué es).
        Devuelve los tokens que ya no son válidos."""
        ...
