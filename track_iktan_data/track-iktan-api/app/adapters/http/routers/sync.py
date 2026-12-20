import logging
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query

from app.adapters.http.dependencies import (
    CurrentUser,
    SpaceNotifier,
    get_pull_changes,
    get_push_changes,
    get_space_notifier,
    require_app_key,
)
from app.adapters.http.schemas import ErrorResponse
from app.adapters.http.sync_schemas import PullResponse, PushRequest, PushResponse
from app.application.sync import PullChanges, PushChanges
from app.domain.spaces import SpaceChanged
from app.logging_config import kv

log = logging.getLogger("app.sync")

router = APIRouter(
    prefix="/sync",
    tags=["sync"],
    dependencies=[Depends(require_app_key)],
    responses={401: {"model": ErrorResponse}},
)


@router.post("/push", response_model=PushResponse, responses={409: {"model": ErrorResponse}})
async def push(
    body: PushRequest,
    user: CurrentUser,
    uc: Annotated[PushChanges, Depends(get_push_changes)],
    notifier: Annotated[SpaceNotifier, Depends(get_space_notifier)],
    background: BackgroundTasks,
    x_device_token: Annotated[
        str | None, Header(description="Token FCM de este dispositivo (no se le avisa)")
    ] = None,
) -> PushResponse:
    """Sube cambios al espacio activo. Idempotente: reenviar el mismo lote no cambia nada (`stale`).
    Si algo cambió, avisa por push a los demás dispositivos del espacio."""
    if body.space_id is not None and body.space_id != user.space_id:
        log.warning("push a espacio anterior %s", kv(device_space=body.space_id, current_space=user.space_id))
        raise SpaceChanged()
    result = await uc.execute(user.space_id, body.to_domain())
    log.info(
        "push %s",
        kv(
            types=len(body.activity_types),
            entries=len(body.entries),
            reminders=len(body.reminders),
            deleted=sum(r.deleted for r in [*body.activity_types, *body.entries, *body.reminders]),
            applied=result.applied,
            stale=result.stale,
            rejected=len(result.rejected),
            revision=result.revision,
        ),
    )
    for r in result.rejected:
        log.warning("push rechazado %s", kv(kind=r.kind, id=r.id, reason=repr(r.reason)))
    if result.applied > 0:
        background.add_task(notifier.notify, user.space_id, x_device_token, result.changes, user.email)
    return PushResponse.of(result)


@router.get("/pull", response_model=PullResponse)
async def pull(
    user: CurrentUser,
    uc: Annotated[PullChanges, Depends(get_pull_changes)],
    since: Annotated[int, Query(ge=0, description="Última `revision` recibida; 0 = todo")] = 0,
) -> PullResponse:
    """Cambios del espacio activo con revisión mayor a `since` (incluye lápidas si since > 0).
    `space_id` permite al dispositivo detectar que la cuenta cambió de espacio."""
    changes = await uc.execute(user.space_id, since)
    log.info(
        "pull %s",
        kv(
            since=since,
            revision=changes.revision,
            types=len(changes.activity_types),
            entries=len(changes.entries),
            reminders=len(changes.reminders),
        ),
    )
    return PullResponse.of(user.space_id, changes)
