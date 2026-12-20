package com.desolvere.trackiktan;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

/** Se ejecuta al vencer un recordatorio: notifica y redibuja el widget. */
public class ReminderAlarmReceiver extends BroadcastReceiver {
    static final String EXTRA_ID = "reminderId";
    static final String CHANNEL_ID = "reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra(EXTRA_ID);
        if (id == null) return;

        ReminderStore.Reminder r = ReminderStore.find(context, id);
        // Ignora alarmas viejas: el recordatorio se eliminó o ya se marcó como hecho.
        if (r != null && r.dueMs() <= System.currentTimeMillis() + 2000) show(context, r.id, r.name, r.intervalMinutes);

        QuickActionsWidget.updateAll(context); // "faltan" -> "está atrasado por"
    }

    /**
     * Notificación de recordatorio vencido. La usan la alarma local y el aviso push del servidor con el mismo
     * id, así que si llegan ambos se ve una sola (y setOnlyAlertOnce evita que suene dos veces).
     */
    static void show(Context context, String id, String name, long intervalMinutes) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Recordatorios", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Avisos cuando un recordatorio llega a su hora");
            nm.createNotificationChannel(channel);
        }

        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent open = launch == null ? null
            : PendingIntent.getActivity(context, id.hashCode(), launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setColor(0xFF7C6BD6)
            .setContentTitle("⏰ " + name)
            .setContentText("Ya es hora · se repite cada " + ReminderStore.interval(intervalMinutes))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .addAction(0, "Hecho", ReminderDoneReceiver.pending(context, id));
        if (open != null) b.setContentIntent(open);

        try {
            nm.notify(id.hashCode(), b.build());
        } catch (SecurityException ignored) {
            // Sin permiso de notificaciones: el widget y la app siguen mostrando el atraso.
        }
    }
}
