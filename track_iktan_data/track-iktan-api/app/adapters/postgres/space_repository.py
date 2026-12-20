from datetime import datetime
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.models import DeviceTokenRow, SpaceInviteRow, UserRow
from app.domain.spaces import Invite, Member


class SqlSpaceRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def members(self, space_id: UUID) -> list[Member]:
        rows = await self._session.execute(
            select(UserRow.id, UserRow.email).where(UserRow.space_id == space_id).order_by(UserRow.email)
        )
        return [Member(user_id=r.id, email=r.email) for r in rows]

    async def add_invite(self, invite: Invite) -> None:
        try:
            await self._session.execute(
                insert(SpaceInviteRow).values(
                    code=invite.code,
                    space_id=invite.space_id,
                    created_by=invite.created_by,
                    expires_at=invite.expires_at,
                )
            )
            await self._session.commit()
        except IntegrityError as exc:
            await self._session.rollback()
            raise KeyError(invite.code) from exc

    async def get_invite(self, code: str) -> Invite | None:
        row = await self._session.get(SpaceInviteRow, code)
        if row is None:
            return None
        return Invite(
            code=row.code,
            space_id=row.space_id,
            created_by=row.created_by,
            expires_at=row.expires_at,
            used_by=row.used_by,
        )

    async def join(self, user_id: UUID, code: str, space_id: UUID, at: datetime) -> bool:
        try:
            # El UPDATE condicional hace el código de un solo uso aunque dos cuentas lo canjeen a la vez.
            used = await self._session.scalar(
                update(SpaceInviteRow)
                .where(SpaceInviteRow.code == code, SpaceInviteRow.used_by.is_(None))
                .values(used_by=user_id, used_at=at)
                .returning(SpaceInviteRow.code)
            )
            if used is None:
                await self._session.rollback()
                return False
            await self._session.execute(
                update(UserRow).where(UserRow.id == user_id).values(space_id=space_id)
            )
            await self._session.commit()
            return True
        except BaseException:
            await self._session.rollback()
            raise

    async def set_space(self, user_id: UUID, space_id: UUID) -> None:
        await self._session.execute(update(UserRow).where(UserRow.id == user_id).values(space_id=space_id))
        await self._session.commit()


class SqlDeviceTokenRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def upsert(self, token: str, user_id: UUID, platform: str, at: datetime) -> None:
        stmt = insert(DeviceTokenRow).values(token=token, user_id=user_id, platform=platform, updated_at=at)
        stmt = stmt.on_conflict_do_update(
            index_elements=[DeviceTokenRow.token],
            set_={"user_id": stmt.excluded.user_id, "platform": stmt.excluded.platform, "updated_at": at},
        )
        await self._session.execute(stmt)
        await self._session.commit()

    async def delete(self, tokens: list[str]) -> None:
        if not tokens:
            return
        await self._session.execute(delete(DeviceTokenRow).where(DeviceTokenRow.token.in_(tokens)))
        await self._session.commit()

    async def tokens_for_space(self, space_id: UUID) -> list[str]:
        rows = await self._session.scalars(
            select(DeviceTokenRow.token)
            .join(UserRow, UserRow.id == DeviceTokenRow.user_id)
            .where(UserRow.space_id == space_id)
        )
        return list(rows)
