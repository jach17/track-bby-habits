package com.desolvere.trackiktan;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import java.util.Map;

/**
 * Muestra los avisos push del espacio compartido (mensajes solo de datos que manda el servidor).
 * Corre en el servicio de mensajería, así que funciona con la app cerrada.
 *
 *  - entry_logged / entries_logged: otro miembro registró actividad.
 *  - reminder_due: un recordatorio llegó a su hora (misma notificación que la alarma local, sin duplicar).
 *  - reminder_done: otro miembro marcó "Hecho": se quita el aviso de vencido, se adopta la nueva ancla
 *    y se reprograma la alarma local, sin esperar a que la app sincronice.
 *  - sync: no muestra nada (la app sincroniza si está abierta).
 */
final class SharedNotifications {
    static final String CHANNEL_ACTIVITY = "shared_activity";

    private SharedNotifications() {}

    static void handle(Context context, Map<String, String> data) {
        String type = data.get("type");
        if (type == null) return;
        switch (type) {
            case "entry_logged":
                show(context, ("entry-" + data.get("entry_id")).hashCode(), data.get("title"), data.get("body"));
                break;
            case "entries_logged":
                show(context, "entries".hashCode(), data.get("title"), data.get("body"));
                break;
            case "reminder_due":
                reminderDue(context, data);
                break;
            case "reminder_done":
                reminderDone(context, data);
                break;
            default:
                break;
        }
    }

    private static void reminderDue(Context context, Map<String, String> data) {
        String id = data.get("reminder_id");
        if (id == null) return;
        ReminderStore.Reminder local = ReminderStore.find(context, id);
        // Aquí ya se marcó "Hecho" (el aviso llegó tarde): no avisar de un vencimiento que ya no aplica.
        if (local != null && local.dueMs() > System.currentTimeMillis() + 60_000) return;
        String name = local != null ? local.name : String.valueOf(data.get("name"));
        long interval = local != null ? local.intervalMinutes : parseLong(data.get("interval_minutes"));
        ReminderAlarmReceiver.show(context, id, name, interval);
        QuickActionsWidget.updateAll(context);
    }

    private static void reminderDone(Context context, Map<String, String> data) {
        String id = data.get("reminder_id");
        String anchor = data.get("anchor");
        if (id == null) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id.hashCode()); // ya no está vencido
        if (anchor != null && ReminderStore.applyRemoteAnchor(context, id, anchor)) {
            ReminderAlarms.rescheduleAll(context);
        }
        QuickActionsWidget.updateAll(context);
        show(context, ("done-" + id).hashCode(), data.get("title"), data.get("body"));
    }

    private static void show(Context context, int notificationId, String title, String body) {
        if (title == null) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ACTIVITY, "Actividad compartida", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Lo que registran los demás miembros de tu espacio compartido");
            nm.createNotificationChannel(channel);
        }

        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent open = launch == null ? null
            : PendingIntent.getActivity(context, notificationId, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL_ACTIVITY)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setColor(0xFF7C6BD6)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        if (open != null) b.setContentIntent(open);
        try {
            nm.notify(notificationId, b.build());
        } catch (SecurityException ignored) {
            // Sin permiso de notificaciones (Android 13+): la app muestra los cambios al abrirla.
        }
    }

    private static long parseLong(String s) {
        try {
            return s == null ? 0 : Long.parseLong(s);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
