--liquibase formatted sql

-- Espacios compartidos: los datos sincronizados pertenecen a un espacio, no a un usuario.
-- * Cada usuario tiene un espacio personal con el MISMO id que el usuario (se crea al registrarse).
-- * users.space_id es el espacio activo: el personal, o uno compartido al que se unió con un código.
--   Al salir vuelve al personal, cuyos datos se conservan intactos.
-- * La revisión de sincronización pasa del usuario al espacio (todos los miembros comparten el contador).
-- * Los datos existentes no se mueven: la columna user_id de las tablas sincronizadas se renombra a
--   space_id y, como el espacio personal tiene el id del usuario, las filas ya apuntan a él.

--changeset track-iktan:003-create-spaces
CREATE TABLE spaces (
    id            UUID        PRIMARY KEY,
    sync_revision BIGINT      NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO spaces (id, sync_revision) SELECT id, sync_revision FROM users;
--rollback DROP TABLE spaces;

--changeset track-iktan:003-users-space
ALTER TABLE users ADD COLUMN space_id UUID REFERENCES spaces (id);
UPDATE users SET space_id = id;
ALTER TABLE users ALTER COLUMN space_id SET NOT NULL;
CREATE INDEX ix_users_space ON users (space_id);
ALTER TABLE users DROP COLUMN sync_revision;
--rollback ALTER TABLE users ADD COLUMN sync_revision BIGINT NOT NULL DEFAULT 0;
--rollback UPDATE users u SET sync_revision = s.sync_revision FROM spaces s WHERE s.id = u.id;
--rollback DROP INDEX ix_users_space;
--rollback ALTER TABLE users DROP COLUMN space_id;

--changeset track-iktan:003-synced-tables-by-space
ALTER TABLE activity_types DROP CONSTRAINT activity_types_user_id_fkey;
ALTER TABLE activity_types RENAME COLUMN user_id TO space_id;
ALTER TABLE activity_types ADD CONSTRAINT fk_activity_types_space FOREIGN KEY (space_id) REFERENCES spaces (id) ON DELETE CASCADE;
ALTER INDEX ix_activity_types_user_revision RENAME TO ix_activity_types_space_revision;

ALTER TABLE activity_entries DROP CONSTRAINT activity_entries_user_id_fkey;
ALTER TABLE activity_entries RENAME COLUMN user_id TO space_id;
ALTER TABLE activity_entries ADD CONSTRAINT fk_activity_entries_space FOREIGN KEY (space_id) REFERENCES spaces (id) ON DELETE CASCADE;
ALTER INDEX ix_activity_entries_user_revision RENAME TO ix_activity_entries_space_revision;
ALTER INDEX ix_activity_entries_user_start RENAME TO ix_activity_entries_space_start;

ALTER TABLE reminders DROP CONSTRAINT reminders_user_id_fkey;
ALTER TABLE reminders RENAME COLUMN user_id TO space_id;
ALTER TABLE reminders ADD CONSTRAINT fk_reminders_space FOREIGN KEY (space_id) REFERENCES spaces (id) ON DELETE CASCADE;
ALTER INDEX ix_reminders_user_revision RENAME TO ix_reminders_space_revision;
--rollback ALTER INDEX ix_reminders_space_revision RENAME TO ix_reminders_user_revision;
--rollback ALTER TABLE reminders DROP CONSTRAINT fk_reminders_space;
--rollback ALTER TABLE reminders RENAME COLUMN space_id TO user_id;
--rollback ALTER TABLE reminders ADD CONSTRAINT reminders_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--rollback ALTER INDEX ix_activity_entries_space_start RENAME TO ix_activity_entries_user_start;
--rollback ALTER INDEX ix_activity_entries_space_revision RENAME TO ix_activity_entries_user_revision;
--rollback ALTER TABLE activity_entries DROP CONSTRAINT fk_activity_entries_space;
--rollback ALTER TABLE activity_entries RENAME COLUMN space_id TO user_id;
--rollback ALTER TABLE activity_entries ADD CONSTRAINT activity_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--rollback ALTER INDEX ix_activity_types_space_revision RENAME TO ix_activity_types_user_revision;
--rollback ALTER TABLE activity_types DROP CONSTRAINT fk_activity_types_space;
--rollback ALTER TABLE activity_types RENAME COLUMN space_id TO user_id;
--rollback ALTER TABLE activity_types ADD CONSTRAINT activity_types_user_id_fkey FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;

--changeset track-iktan:003-create-space-invites
-- Código de un solo uso para unirse a un espacio. Se guarda en mayúsculas sin ambigüedades (sin 0/O/1/I).
CREATE TABLE space_invites (
    code       VARCHAR(16)  PRIMARY KEY,
    space_id   UUID         NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
    created_by UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ  NOT NULL,
    used_by    UUID         REFERENCES users (id) ON DELETE SET NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_space_invites_space ON space_invites (space_id);
--rollback DROP TABLE space_invites;

--changeset track-iktan:003-create-device-tokens
-- Tokens de Firebase Cloud Messaging: avisan a los demás dispositivos del espacio que hay cambios.
CREATE TABLE device_tokens (
    token      VARCHAR(512) PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    platform   VARCHAR(16)  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_device_tokens_user ON device_tokens (user_id);
--rollback DROP TABLE device_tokens;
