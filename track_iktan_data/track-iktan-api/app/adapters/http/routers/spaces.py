import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from app.adapters.http.dependencies import (
    CurrentUser,
    get_create_invite,
    get_current_space,
    get_join_space,
    get_leave_space,
    get_remove_member,
    require_app_key,
)
from app.adapters.http.schemas import ErrorResponse
from app.adapters.http.space_schemas import InviteResponse, JoinRequest, SpaceResponse
from app.application.spaces import CreateInvite, GetCurrentSpace, JoinSpace, LeaveSpace, RemoveMember
from app.logging_config import kv

log = logging.getLogger("app.spaces")

router = APIRouter(
    prefix="/spaces",
    tags=["spaces"],
    dependencies=[Depends(require_app_key)],
    responses={401: {"model": ErrorResponse}},
)


@router.get("/current", response_model=SpaceResponse)
async def current(
    user: CurrentUser, uc: Annotated[GetCurrentSpace, Depends(get_current_space)]
) -> SpaceResponse:
    """Espacio activo y sus miembros."""
    return SpaceResponse.of(await uc.execute(user), user)


@router.post("/invites", response_model=InviteResponse, status_code=201)
async def create_invite(
    user: CurrentUser, uc: Annotated[CreateInvite, Depends(get_create_invite)]
) -> InviteResponse:
    """Código de un solo uso, válido 24 h, para que otra cuenta se una al espacio activo."""
    invite = await uc.execute(user)
    log.info("invitación creada %s", kv(space=invite.space_id, expires=invite.expires_at.isoformat()))
    return InviteResponse.of(invite)


@router.post(
    "/join",
    response_model=SpaceResponse,
    responses={400: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def join(
    body: JoinRequest, user: CurrentUser, uc: Annotated[JoinSpace, Depends(get_join_space)]
) -> SpaceResponse:
    """Une la cuenta al espacio del código. Los datos personales se conservan aparte."""
    view = await uc.execute(user, body.code)
    log.info("unido a espacio %s", kv(from_space=user.space_id, to_space=view.id, members=len(view.members)))
    return SpaceResponse.of(view, user)


@router.post(
    "/leave",
    response_model=SpaceResponse,
    responses={400: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def leave(user: CurrentUser, uc: Annotated[LeaveSpace, Depends(get_leave_space)]) -> SpaceResponse:
    """Sale del espacio compartido y vuelve al personal."""
    view = await uc.execute(user)
    log.info("salió de espacio %s", kv(from_space=user.space_id, to_space=view.id))
    return SpaceResponse.of(view, user)


@router.delete(
    "/members/{member_id}",
    response_model=SpaceResponse,
    responses={403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}},
)
async def remove_member(
    member_id: UUID, user: CurrentUser, uc: Annotated[RemoveMember, Depends(get_remove_member)]
) -> SpaceResponse:
    """Solo el dueño: saca a un miembro, que vuelve a su espacio personal."""
    view = await uc.execute(user, member_id)
    log.info("miembro quitado %s", kv(space=view.id, member=member_id))
    return SpaceResponse.of(view, user)
