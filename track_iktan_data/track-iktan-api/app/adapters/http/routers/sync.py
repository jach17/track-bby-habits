from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.adapters.http.dependencies import CurrentUser, get_pull_changes, get_push_changes, require_app_key
from app.adapters.http.schemas import ErrorResponse
from app.adapters.http.sync_schemas import PullResponse, PushRequest, PushResponse
from app.application.sync import PullChanges, PushChanges

router = APIRouter(
    prefix="/sync",
    tags=["sync"],
    dependencies=[Depends(require_app_key)],
    responses={401: {"model": ErrorResponse}},
)


@router.post("/push", response_model=PushResponse)
async def push(
    body: PushRequest,
    user: CurrentUser,
    uc: Annotated[PushChanges, Depends(get_push_changes)],
) -> PushResponse:
    """Sube cambios locales. Idempotente: reenviar el mismo lote no cambia nada (`stale`)."""
    return PushResponse.of(await uc.execute(user.id, body.to_domain()))


@router.get("/pull", response_model=PullResponse)
async def pull(
    user: CurrentUser,
    uc: Annotated[PullChanges, Depends(get_pull_changes)],
    since: Annotated[int, Query(ge=0, description="Última `revision` recibida; 0 = todo")] = 0,
) -> PullResponse:
    """Cambios con revisión mayor a `since` (incluye lápidas si since > 0)."""
    return PullResponse.of(await uc.execute(user.id, since))
