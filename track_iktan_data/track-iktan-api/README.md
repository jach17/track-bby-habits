# track-iktan-api

Backend de Track Iktan: FastAPI (async) + Postgres + Liquibase, con arquitectura de puertos y adaptadores.

## Levantar todo

```bash
cp .env.example .env        # y cambia JWT_SECRET / POSTGRES_PASSWORD
docker compose up -d --build --wait
```

Orden de arranque: `db` (healthy) → `migrations` (Liquibase `update`, termina) → `api` en `http://localhost:8000`.
Docs interactivas: `http://localhost:8000/docs`.

## Autenticación

Todas las rutas salvo `/health` requieren el header **`X-App-Key`** (una de las `APP_KEYS` del `.env`).
Las rutas de usuario requieren además **`Authorization: Bearer <JWT>`**, que obtienes en `/auth/login`.

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/health` | `200 {"status":"ok"}` |
| POST | `/auth/register` `{email, password}` | `201` usuario · `409` correo existente · `422` datos inválidos |
| POST | `/auth/login` `{email, password}` | `200 {access_token, token_type, expires_in}` · `401` |
| GET | `/users/me` | `200` usuario · `401` |

```bash
curl -H 'X-App-Key: dev-app-key' -H 'Content-Type: application/json' \
     -d '{"email":"ana@example.com","password":"secreto123"}' localhost:8000/auth/register
```

## Desarrollo local y pruebas

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest            # unitarias + HTTP, sin BD
.venv/bin/ruff check . && .venv/bin/ruff format --check .
```

## Estructura

```
app/
  domain/        entidades y errores (sin dependencias externas)
  ports/         interfaces (Protocol) que el dominio necesita
  application/   casos de uso
  adapters/      http (FastAPI), postgres (SQLAlchemy async), security (Argon2, JWT, app key)
  main.py        composition root
db/changelog/    changesets de Liquibase (SQL anotado con rollback)
```

## Migraciones

Agrega un archivo `db/changelog/changes/NNN-descripcion.sql` con `--changeset track-iktan:NNN-descripcion`
y su `--rollback`, inclúyelo en `db.changelog-master.yaml` y ejecuta `docker compose up migrations`.
Nunca modifiques un changeset ya aplicado.
