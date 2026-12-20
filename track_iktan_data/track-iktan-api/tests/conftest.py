from collections.abc import AsyncIterator
from datetime import UTC, datetime

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.adapters.http.dependencies import (
    get_clock,
    get_device_repository,
    get_password_hasher,
    get_space_notifier,
    get_space_repository,
    get_sync_store,
    get_user_repository,
)
from app.config import Settings
from app.main import create_app
from tests.fakes import (
    FakePasswordHasher,
    FixedClock,
    InMemoryDeviceTokenRepository,
    InMemorySpaceRepository,
    InMemorySyncStore,
    InMemoryUserRepository,
    RecordingNotifier,
)

APP_KEY = "test-app-key"


@pytest.fixture
def settings() -> Settings:
    return Settings(
        jwt_secret="x" * 48,
        jwt_expires_minutes=60,  # explícito: no depender del .env local
        app_keys=[APP_KEY],
        cors_origins=["http://localhost:8100"],
        database_url="postgresql+asyncpg://unused/unused",
    )


@pytest.fixture
def users() -> InMemoryUserRepository:
    return InMemoryUserRepository()


@pytest.fixture
def sync_store() -> InMemorySyncStore:
    return InMemorySyncStore()


@pytest.fixture
def clock() -> FixedClock:
    # Posterior a las fechas de los payloads de prueba, para que no se recorten por reloj adelantado.
    return FixedClock(datetime(2026, 12, 2, 12, 0, tzinfo=UTC))


@pytest.fixture
def spaces(users: InMemoryUserRepository) -> InMemorySpaceRepository:
    return InMemorySpaceRepository(users)


@pytest.fixture
def devices(users: InMemoryUserRepository) -> InMemoryDeviceTokenRepository:
    return InMemoryDeviceTokenRepository(users)


@pytest.fixture
def notifier() -> RecordingNotifier:
    return RecordingNotifier()


@pytest.fixture
def app(
    settings: Settings,
    users: InMemoryUserRepository,
    sync_store: InMemorySyncStore,
    clock: FixedClock,
    spaces: InMemorySpaceRepository,
    devices: InMemoryDeviceTokenRepository,
    notifier: RecordingNotifier,
) -> FastAPI:
    """App real (JWT y app key reales) con persistencia en memoria y hasher rápido; no requiere BD."""
    app = create_app(settings)
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_password_hasher] = FakePasswordHasher
    app.dependency_overrides[get_sync_store] = lambda: sync_store
    app.dependency_overrides[get_clock] = lambda: clock
    app.dependency_overrides[get_space_repository] = lambda: spaces
    app.dependency_overrides[get_device_repository] = lambda: devices
    app.dependency_overrides[get_space_notifier] = lambda: notifier
    return app


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test", headers={"X-App-Key": APP_KEY}) as c:
        yield c
