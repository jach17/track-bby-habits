--liquibase formatted sql

-- Avisos push de recordatorios vencidos (los envía el servidor a todos los miembros del espacio).
-- due_notified_anchor = ancla del ciclo que ya se avisó. Al marcar "Hecho" el ancla cambia y el siguiente
-- vencimiento vuelve a avisarse; la sincronización nunca escribe esta columna.

--changeset track-iktan:004-reminders-due-notified
ALTER TABLE reminders ADD COLUMN due_notified_anchor TIMESTAMPTZ;
-- Recordatorios ya vencidos al desplegar no se avisan retroactivamente: el servidor los reclama sin avisar
-- si vencieron hace más de DUE_GRACE (app/domain/notifications.py).
CREATE INDEX ix_reminders_pending_due ON reminders (anchor) WHERE NOT deleted;
--rollback DROP INDEX ix_reminders_pending_due;
--rollback ALTER TABLE reminders DROP COLUMN due_notified_anchor;
