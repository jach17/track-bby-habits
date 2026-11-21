package com.devsolutions.trackiktan;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Una alarma por recordatorio, disparada al vencer. Al sonar muestra la notificación y
 * redibuja el widget (que pasa de "faltan" a "está atrasado por").
 */
final class ReminderAlarms {
    static final String ACTION_ALARM = "com.devsolutions.trackiktan.reminder.ALARM";
    private static final String NATIVE_PREFS = "TrackIktanNative";
    private static final String KEY_SCHEDULED = "scheduled_reminder_ids";

    private ReminderAlarms() {}

    /** Deja programadas exactamente las alarmas de los recordatorios guardados que aún no vencen. */
    static void rescheduleAll(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        SharedPreferences sp = context.getSharedPreferences(NATIVE_PREFS, Context.MODE_PRIVATE);

        List<ReminderStore.Reminder> reminders = ReminderStore.all(context);
        Set<String> current = new HashSet<>();
        for (ReminderStore.Reminder r : reminders) current.add(r.id);

        // Recordatorios eliminados: quitar su alarma y su notificación.
        for (String id : new HashSet<>(sp.getStringSet(KEY_SCHEDULED, new HashSet<>()))) {
            if (!current.contains(id)) {
                cancel(context, am, id);
                if (nm != null) nm.cancel(id.hashCode());
            }
        }

        long now = System.currentTimeMillis();
        for (ReminderStore.Reminder r : reminders) {
            cancel(context, am, r.id); // reemplaza cualquier alarma previa (p. ej. tras "Hecho")
            if (r.dueMs() > now) {
                schedule(context, am, r);
                if (nm != null) nm.cancel(r.id.hashCode()); // ya vuelve a estar vigente: quita el aviso viejo
            }
        }
        sp.edit().putStringSet(KEY_SCHEDULED, current).apply();
    }

    private static PendingIntent pending(Context context, String id, int flags) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class)
            .setAction(ACTION_ALARM)
            .setData(Uri.parse("trackiktan://reminder/" + id))
            .putExtra(ReminderAlarmReceiver.EXTRA_ID, id);
        return PendingIntent.getBroadcast(context, id.hashCode(), intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context context, AlarmManager am, ReminderStore.Reminder r) {
        if (am == null) return;
        PendingIntent pi = pending(context, r.id, PendingIntent.FLAG_UPDATE_CURRENT);
        boolean exactAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        if (exactAllowed) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.dueMs(), pi);
        } else {
            // Sin el permiso especial de alarmas exactas: puede retrasarse unos minutos.
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.dueMs(), pi);
        }
    }

    private static void cancel(Context context, AlarmManager am, String id) {
        if (am == null) return;
        PendingIntent existing = pending(context, id, PendingIntent.FLAG_NO_CREATE);
        if (existing != null) {
            am.cancel(existing);
            existing.cancel();
        }
    }
}
