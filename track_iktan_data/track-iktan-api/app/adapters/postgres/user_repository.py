from uuid import UUID, uuid4

from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.models import SpaceRow, UserRow
from app.domain.errors import EmailAlreadyRegistered
from app.domain.user import User


def _to_domain(row: UserRow) -> User:
    return User(
        id=row.id,
        email=row.email,
        password_hash=row.password_hash,
        created_at=row.created_at,
        space_id=row.space_id,
    )


class SqlUserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_id(self, user_id: UUID) -> User | None:
        row = await self._session.get(UserRow, user_id)
        return _to_domain(row) if row else None

    async def get_by_email(self, email: str) -> User | None:
        row = await self._session.scalar(select(UserRow).where(UserRow.email == email))
        return _to_domain(row) if row else None

    async def add(self, email: str, password_hash: str) -> User:
        # Cada usuario nace con su espacio personal, que comparte su id.
        user_id = uuid4()
        stmt = (
            insert(UserRow)
            .values(id=user_id, email=email, password_hash=password_hash, space_id=user_id)
            .returning(UserRow)
        )
        try:
            await self._session.execute(insert(SpaceRow).values(id=user_id))
            row = (await self._session.scalars(stmt)).one()
            await self._session.commit()
        except IntegrityError as exc:  # carrera entre dos registros con el mismo correo
            await self._session.rollback()
            raise EmailAlreadyRegistered() from exc
        return _to_domain(row)
