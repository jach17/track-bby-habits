--liquibase formatted sql

-- Datos sincronizados desde la app (local-first).
-- * PK (user_id, id): los ids los genera el cliente (UUID o fijos como "default-nap").
-- * updated_at: hora del cliente de la última modificación; decide los conflictos (última escritura gana).
-- * deleted: lápida para propagar eliminaciones entre dispositivos.
-- * revision: revisión del usuario en la que el servidor escribió la fila; base del pull incremental.
-- * activity_entries.type_id NO tiene FK: con sincronización offline un registro puede llegar antes
--   que su categoría, y una categoría borrada (lápida) conserva sus registros hasta que lleguen sus lápidas.

--changeset track-iktan:002-users-sync-revision
ALTER TABLE users ADD COLUMN sync_revision BIGINT NOT NULL DEFAULT 0;
--rollback ALTER TABLE users DROP COLUMN sync_revision;

--changeset track-iktan:002-create-activity-types
CREATE TABLE activity_types (
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    id         VARCHAR(64)  NOT NULL,
    name       VARCHAR(100) NOT NULL,
    icon       VARCHAR(32)  NOT NULL,
    mode       VARCHAR(10)  NOT NULL,
    options    TEXT[]       NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ  NOT NULL,
    deleted    BOOLEAN      NOT NULL DEFAULT FALSE,
    revision   BIGINT       NOT NULL,
    CONSTRAINT pk_activity_types PRIMARY KEY (user_id, id),
    CONSTRAINT ck_activity_types_mode CHECK (mode IN ('instant', 'span'))
);
CREATE INDEX ix_activity_types_user_revision ON activity_types (user_id, revision);
--rollback DROP TABLE activity_types;

--changeset track-iktan:002-create-activity-entries
CREATE TABLE activity_entries (
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    id         VARCHAR(64)  NOT NULL,
    type_id    VARCHAR(64)  NOT NULL,
    option     VARCHAR(200),
    start_at   TIMESTAMPTZ  NOT NULL,
    end_at     TIMESTAMPTZ,
    note       TEXT,
    updated_at TIMESTAMPTZ  NOT NULL,
    deleted    BOOLEAN      NOT NULL DEFAULT FALSE,
    revision   BIGINT       NOT NULL,
    CONSTRAINT pk_activity_entries PRIMARY KEY (user_id, id)
);
CREATE INDEX ix_activity_entries_user_revision ON activity_entries (user_id, revision);
CREATE INDEX ix_activity_entries_user_start ON activity_entries (user_id, start_at DESC);
--rollback DROP TABLE activity_entries;

--changeset track-iktan:002-create-reminders
CREATE TABLE reminders (
    user_id          UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    id               VARCHAR(64)  NOT NULL,
    name             VARCHAR(100) NOT NULL,
    interval_minutes INTEGER      NOT NULL,
    anchor           TIMESTAMPTZ  NOT NULL,
    updated_at       TIMESTAMPTZ  NOT NULL,
    deleted          BOOLEAN      NOT NULL DEFAULT FALSE,
    revision         BIGINT       NOT NULL,
    CONSTRAINT pk_reminders PRIMARY KEY (user_id, id),
    CONSTRAINT ck_reminders_interval CHECK (interval_minutes > 0)
);
CREATE INDEX ix_reminders_user_revision ON reminders (user_id, revision);
--rollback DROP TABLE reminders;
