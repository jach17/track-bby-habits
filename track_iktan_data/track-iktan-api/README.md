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

## Sincronización (local-first)

La app guarda primero en el dispositivo y sincroniza con dos endpoints (requieren app key + Bearer):

| Método | Ruta | Uso |
|---|---|---|
| POST | `/sync/push` `{activity_types[], entries[], reminders[]}` | Sube cambios. Responde `{revision, applied, stale, rejected[]}` |
| GET | `/sync/pull?since=<revision>` | Baja cambios con revisión > `since` (0 = estado completo, sin lápidas) |

Reglas:
- **Ids del cliente** (UUID o fijos como `default-nap`); PK `(user_id, id)`.
- **Última escritura gana** por `updated_at` (ISO-8601 con zona horaria). En empate se queda la del servidor.
  Un `updated_at` más de 5 min en el futuro se recorta a la hora del servidor.
- **Eliminaciones** = el mismo registro con `deleted: true` (lápida) y `updated_at` nuevo.
- **Idempotente**: reenviar un lote no cambia nada (cuenta como `stale`).
- Registros inválidos se reportan en `rejected` sin bloquear el resto del lote.
- `revision` es un contador por usuario; el cliente guarda la última y la manda como `since`.

Límites por push: 500 categorías, 5000 registros, 500 recordatorios.

## Desarrollo local y pruebas

```bash
python3.12 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest            # unitarias + HTTP, sin BD
# integración contra Postgres (docker compose up -d db migrations):
DATABASE_URL=postgresql+asyncpg://iktan:<pw>@localhost:5432/iktan .venv/bin/pytest -m integration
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

## Deploy en VPS (Docker Hub)

Se publican dos imágenes multi-arquitectura (amd64 + arm64): `track-iktan-api` y `track-iktan-migrations`
(Liquibase con los changesets incluidos). El VPS no necesita el código fuente.

**Publicar** (desde tu máquina, con `docker login` hecho):

```bash
DOCKERHUB_USER=<usuario> scripts/release.sh          # tag = SHA corto del commit, además de latest
DOCKERHUB_USER=<usuario> scripts/release.sh v1.0.0   # o un tag explícito
```

**Primera vez en el VPS:**

```bash
mkdir ~/track-iktan && cd ~/track-iktan
# copia docker-compose.prod.yml como docker-compose.yml y .env.prod.example como .env (llena los secretos)
docker login                     # solo si los repos de Docker Hub son privados
docker compose up -d --wait
```

**Cada deploy:** `docker compose pull && docker compose up -d --wait`. El `.env` no se toca.
Para fijar versión o hacer rollback, cambia `IMAGE_TAG` en el `.env`.

En producción Postgres no expone puertos y la API solo escucha en `127.0.0.1:8081`. El nginx del host
termina TLS para `https://track-iktan-data.desolvere.com` (config en `deploy/nginx/`, certificado con
`sudo certbot --nginx -d track-iktan-data.desolvere.com`).

## Migraciones

Agrega un archivo `db/changelog/changes/NNN-descripcion.sql` con `--changeset track-iktan:NNN-descripcion`
y su `--rollback`, inclúyelo en `db.changelog-master.yaml` y ejecuta `docker compose up migrations`.
Nunca modifiques un changeset ya aplicado.
