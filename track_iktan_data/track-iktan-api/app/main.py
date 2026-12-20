"""Composition root. Arranque: `uvicorn app.main:create_app --factory`."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.adapters.http.errors import register_error_handlers
from app.adapters.http.request_logging import RequestLoggingMiddleware
from app.adapters.http.routers import auth, devices, health, spaces, sync, users
from app.adapters.postgres.database import create_engine, create_sessionmaker
from app.adapters.push.due_reminders import due_reminders_task
from app.adapters.push.fcm_messenger import FcmMessenger, load_service_account
from app.adapters.security.app_key_validator import EnvAppKeyValidator
from app.adapters.security.jwt_token_service import JwtTokenService
from app.adapters.security.password_hasher import Argon2PasswordHasher
from app.adapters.system_clock import SystemClock
from app.config import Settings, load_settings
from app.logging_config import configure_logging

log = logging.getLogger(__name__)


def _push_messenger(settings: Settings) -> FcmMessenger | None:
    """Los avisos push son opcionales: una clave mal configurada se reporta pero no tumba la API."""
    try:
        service_account = load_service_account(settings.firebase_service_account_b64)
    except ValueError as exc:
        log.error("Avisos push desactivados: %s", exc)
        return None
    if service_account is None:
        log.info("Avisos push desactivados: FIREBASE_SERVICE_ACCOUNT_B64 vacío")
        return None
    log.info("Avisos push activos para el proyecto %s", service_account["project_id"])
    return FcmMessenger(service_account)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    configure_logging(settings.log_level, settings.log_format)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings.database_url)
        app.state.sessionmaker = create_sessionmaker(engine)
        async with due_reminders_task(app.state):
            yield
        if app.state.push_messenger is not None:
            await app.state.push_messenger.aclose()
        await engine.dispose()

    app = FastAPI(title="Track Iktan API", version="0.1.0", lifespan=lifespan)

    # Adaptadores sin estado por petición: uno por aplicación.
    app.state.settings = settings
    app.state.password_hasher = Argon2PasswordHasher()
    app.state.token_service = JwtTokenService(
        secret=settings.jwt_secret,
        issuer=settings.jwt_issuer,
        expires_minutes=settings.jwt_expires_minutes,
    )
    app.state.app_key_validator = EnvAppKeyValidator(settings.app_keys)
    app.state.clock = SystemClock()
    app.state.push_messenger = _push_messenger(settings)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        # X-Device-Token lo manda /sync/push; si falta aquí, el preflight responde 400 y la app no sube nada.
        allow_headers=["Authorization", "Content-Type", "X-App-Key", "X-Device-Token", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )
    # Se agrega después de CORS para envolverlo: también registra los preflight rechazados.
    app.add_middleware(RequestLoggingMiddleware)
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(users.router)
    app.include_router(sync.router)
    app.include_router(spaces.router)
    app.include_router(devices.router)
    return app
