-- Marca como eliminados (lápidas) todos los datos sincronizados de UNA cuenta, con una revisión nueva,
-- para que cada dispositivo de esa cuenta los borre en su siguiente sincronización.
-- Uso: docker compose exec -T db psql -U iktan -d iktan -v ON_ERROR_STOP=1 -v email='correo@ejemplo.com' < limpiar-cuenta.sql
BEGIN;

UPDATE users SET sync_revision = sync_revision + 1 WHERE email = :'email';

UPDATE activity_entries
   SET deleted = TRUE, updated_at = now(), revision = (SELECT sync_revision FROM users WHERE email = :'email')
 WHERE user_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

UPDATE activity_types
   SET deleted = TRUE, updated_at = now(), revision = (SELECT sync_revision FROM users WHERE email = :'email')
 WHERE user_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

UPDATE reminders
   SET deleted = TRUE, updated_at = now(), revision = (SELECT sync_revision FROM users WHERE email = :'email')
 WHERE user_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

SELECT email, sync_revision FROM users WHERE email = :'email';
COMMIT;
