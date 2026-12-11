import pytest

CREDS = {"email": "ana@example.com", "password": "secreto123"}


async def register(client, **overrides):
    return await client.post("/auth/register", json={**CREDS, **overrides})


async def login_token(client) -> str:
    await register(client)
    res = await client.post("/auth/login", json=CREDS)
    return res.json()["access_token"]


async def test_health_needs_no_credentials(client):
    res = await client.get("/health", headers={"X-App-Key": ""})
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


class TestRegister:
    async def test_created(self, client):
        res = await register(client, email="Ana@Example.com")

        assert res.status_code == 201
        body = res.json()
        assert body["email"] == "ana@example.com"
        assert set(body) == {"id", "email", "created_at"}  # nunca expone el hash

    async def test_duplicate_is_conflict(self, client):
        await register(client)
        res = await register(client, email="ANA@example.com")

        assert res.status_code == 409
        assert res.json()["detail"] == "Ya existe una cuenta con ese correo."

    @pytest.mark.parametrize(
        "payload",
        [
            {"email": "no-es-correo", "password": "secreto123"},
            {"email": "ana@example.com", "password": "corta"},
            {"email": "ana@example.com", "password": "x" * 129},
            {"email": "ana@example.com"},
        ],
    )
    async def test_invalid_payload_is_422(self, client, payload):
        res = await client.post("/auth/register", json=payload)
        assert res.status_code == 422


class TestAppKey:
    @pytest.mark.parametrize("headers", [{"X-App-Key": ""}, {"X-App-Key": "otra"}])
    async def test_auth_routes_require_valid_app_key(self, client, headers):
        res = await client.post("/auth/register", json=CREDS, headers=headers)
        assert res.status_code == 401
        assert res.json()["detail"] == "Aplicación no autorizada."

    async def test_me_requires_app_key_even_with_valid_token(self, client):
        token = await login_token(client)
        res = await client.get("/users/me", headers={"Authorization": f"Bearer {token}", "X-App-Key": "otra"})
        assert res.status_code == 401


class TestLogin:
    async def test_returns_bearer_token(self, client):
        await register(client)
        res = await client.post("/auth/login", json={**CREDS, "email": "ANA@example.com"})

        assert res.status_code == 200
        body = res.json()
        assert body["token_type"] == "bearer"
        assert body["expires_in"] == 3600
        assert body["access_token"].count(".") == 2

    @pytest.mark.parametrize(
        "payload",
        [{**CREDS, "password": "incorrecta"}, {**CREDS, "email": "nadie@example.com"}],
    )
    async def test_bad_credentials_same_generic_401(self, client, payload):
        await register(client)
        res = await client.post("/auth/login", json=payload)

        assert res.status_code == 401
        assert res.json()["detail"] == "Correo o contraseña incorrectos."


class TestMe:
    async def test_returns_authenticated_user(self, client):
        token = await login_token(client)
        res = await client.get("/users/me", headers={"Authorization": f"Bearer {token}"})

        assert res.status_code == 200
        assert res.json()["email"] == CREDS["email"]

    async def test_missing_bearer_is_401(self, client):
        res = await client.get("/users/me")
        assert res.status_code == 401
        assert res.headers["www-authenticate"] == "Bearer"

    async def test_invalid_bearer_is_401(self, client):
        res = await client.get("/users/me", headers={"Authorization": "Bearer no.es.valido"})
        assert res.status_code == 401
        assert res.json()["detail"] == "Sesión inválida o expirada."


async def test_cors_preflight_allows_app_headers(client):
    res = await client.options(
        "/auth/login",
        headers={
            "Origin": "http://localhost:8100",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-app-key,content-type,authorization",
        },
    )
    assert res.status_code == 200
    assert res.headers["access-control-allow-origin"] == "http://localhost:8100"
