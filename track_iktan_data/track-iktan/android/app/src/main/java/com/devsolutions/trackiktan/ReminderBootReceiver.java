package com.devsolutions.trackiktan;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Las alarmas se pierden al reiniciar o actualizar la app: se vuelven a programar. */
public class ReminderBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            ReminderAlarms.rescheduleAll(context);
            QuickActionsWidget.updateAll(context);
        }
    }
}
