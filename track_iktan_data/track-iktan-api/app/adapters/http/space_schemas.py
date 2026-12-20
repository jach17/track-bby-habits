"""Contrato JSON de /spaces y /devices."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.domain.spaces import Invite, SpaceView
from app.domain.user import User


class MemberDto(BaseModel):
    user_id: UUID
    email: str
    is_owner: bool
    is_me: bool


class SpaceResponse(BaseModel):
    id: UUID
    is_shared: bool
    i_am_owner: bool
    members: list[MemberDto]

    @classmethod
    def of(cls, view: SpaceView, me: User) -> "SpaceResponse":
        return cls(
            id=view.id,
            is_shared=view.is_shared,
            i_am_owner=view.owner_id == me.id,
            members=[
                MemberDto(
                    user_id=m.user_id,
                    email=m.email,
                    is_owner=m.user_id == view.owner_id,
                    is_me=m.user_id == me.id,
                )
                for m in view.members
            ],
        )


class InviteResponse(BaseModel):
    code: str
    expires_at: datetime

    @classmethod
    def of(cls, invite: Invite) -> "InviteResponse":
        return cls(code=invite.code, expires_at=invite.expires_at)


class JoinRequest(BaseModel):
    code: str = Field(min_length=4, max_length=32)


class DeviceRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)
    platform: Literal["android", "ios", "web"]
