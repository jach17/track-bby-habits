import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.adapters.http.dependencies import (
    CurrentUser,
    get_register_device,
    get_unregister_device,
    require_app_key,
)
from app.adapters.http.schemas import ErrorResponse
from app.adapters.http.space_schemas import DeviceRequest
from app.application.spaces import RegisterDevice, UnregisterDevice
from app.logging_config import kv

log = logging.getLogger("app.devices")

router = APIRouter(
    prefix="/devices",
    tags=["devices"],
    dependencies=[Depends(require_app_key)],
    responses={401: {"model": ErrorResponse}},
)


@router.put("", status_code=204)
async def register(
    body: DeviceRequest, user: CurrentUser, uc: Annotated[RegisterDevice, Depends(get_register_device)]
) -> Response:
    """Registra (o reasigna) el token FCM de este dispositivo para recibir avisos de cambios."""
    await uc.execute(user, body.token, body.platform)
    log.info("dispositivo registrado %s", kv(platform=body.platform, token=f"…{body.token[-6:]}"))
    return Response(status_code=204)


@router.post("/unregister", status_code=204)
async def unregister(
    body: DeviceRequest, _: CurrentUser, uc: Annotated[UnregisterDevice, Depends(get_unregister_device)]
) -> Response:
    """Deja de avisar a este dispositivo (al cerrar sesión)."""
    await uc.execute(body.token)
    log.info("dispositivo dado de baja %s", kv(platform=body.platform, token=f"…{body.token[-6:]}"))
    return Response(status_code=204)
