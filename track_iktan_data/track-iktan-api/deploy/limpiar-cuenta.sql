-- Marca como eliminados (lápidas) todos los datos del espacio PERSONAL de una cuenta, con una revisión
-- nueva, para que cada dispositivo que sincroniza ese espacio los borre en su siguiente sincronización.
-- (El espacio personal de una cuenta tiene el mismo id que el usuario.)
-- Uso: docker compose exec -T db psql -U iktan -d iktan -v ON_ERROR_STOP=1 -v email='correo@ejemplo.com' < limpiar-cuenta.sql
BEGIN;

UPDATE spaces SET sync_revision = sync_revision + 1
 WHERE id = (SELECT id FROM users WHERE email = :'email');

UPDATE activity_entries
   SET deleted = TRUE, updated_at = now(), revision = (SELECT s.sync_revision FROM spaces s JOIN users u ON u.id = s.id WHERE u.email = :'email')
 WHERE space_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

UPDATE activity_types
   SET deleted = TRUE, updated_at = now(), revision = (SELECT s.sync_revision FROM spaces s JOIN users u ON u.id = s.id WHERE u.email = :'email')
 WHERE space_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

UPDATE reminders
   SET deleted = TRUE, updated_at = now(), revision = (SELECT s.sync_revision FROM spaces s JOIN users u ON u.id = s.id WHERE u.email = :'email')
 WHERE space_id = (SELECT id FROM users WHERE email = :'email') AND NOT deleted;

SELECT u.email, s.sync_revision FROM users u JOIN spaces s ON s.id = u.id WHERE u.email = :'email';
COMMIT;
