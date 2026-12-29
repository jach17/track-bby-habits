package com.desolvere.trackiktan;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

/** "Hecho" desde el widget o desde la notificación: reinicia la cuenta del recordatorio. */
public class ReminderDoneReceiver extends BroadcastReceiver {
    static final String ACTION_DONE = "com.desolvere.trackiktan.reminder.DONE";
    static final String EXTRA_ID = "reminderId";

    static PendingIntent pending(Context context, String id) {
        Intent intent = new Intent(context, ReminderDoneReceiver.class)
            .setAction(ACTION_DONE)
            .setData(Uri.parse("trackiktan://reminder-done/" + id))
            .putExtra(EXTRA_ID, id);
        return PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra(EXTRA_ID);
        if (id == null) return;

        ReminderStore.Reminder before = ReminderStore.find(context, id);
        boolean ok = ReminderStore.markDone(context, id);
        if (ok) NativePush.reminderChanged(context, id); // avisa a los demás sin esperar a abrir la app

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(id.hashCode());

        ReminderAlarms.rescheduleAll(context);
        QuickActionsWidget.updateAll(context);

        String message = !ok ? "El recordatorio ya no existe"
            : (before != null ? before.name : "Recordatorio") + " ✓ · próxima en " + ReminderStore.interval(before != null ? before.intervalMinutes : 0);
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show();
    }
}
