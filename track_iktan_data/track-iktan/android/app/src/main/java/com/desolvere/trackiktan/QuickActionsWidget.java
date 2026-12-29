package com.desolvere.trackiktan;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.SystemClock;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;

import java.util.List;

/** Widget de pantalla de inicio: registra actividades sin abrir la app. */
public class QuickActionsWidget extends AppWidgetProvider {
    static final String ACTION_TAP = "com.desolvere.trackiktan.widget.TAP";
    private static final String EXTRA_TYPE = "typeId";
    private static final String EXTRA_OPTION = "option";
    private static final String EXTRA_KIND = "kind";

    /** Cuánto dura el estado "confirmado" (verde con ✓) tras un registro exitoso. */
    private static final long CONFIRM_MS = 1800;
    /** Identifica el último toque; solo el más reciente revierte el estado confirmado. */
    private static volatile int tapSeq = 0;

    private static final int[] REMINDER_ROWS = { R.id.reminder_0, R.id.reminder_1, R.id.reminder_2 };

    /** Filas de 3 botones; caben hasta QuickStore.MAX_ACTIONS (10) acciones. */
    private static final int PER_ROW = 3;
    private static final int[] ROWS = { R.id.row_0, R.id.row_1, R.id.row_2, R.id.row_3 };
    private static final int[] SLOTS = {
        R.id.slot_0, R.id.slot_1, R.id.slot_2, R.id.slot_3, R.id.slot_4, R.id.slot_5,
        R.id.slot_6, R.id.slot_7, R.id.slot_8, R.id.slot_9, R.id.slot_10, R.id.slot_11
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) manager.updateAppWidget(id, build(context, id, null, null));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (!ACTION_TAP.equals(intent.getAction())) return;

        String typeId = intent.getStringExtra(EXTRA_TYPE);
        String option = intent.getStringExtra(EXTRA_OPTION);
        String kind = intent.getStringExtra(EXTRA_KIND);
        if (typeId == null || kind == null) return;

        final Context app = context.getApplicationContext();
        final PendingResult pending = goAsync();
        final int seq = ++tapSeq;

        QuickStore.Result result = QuickStore.perform(context, typeId, option, QuickStore.Kind.valueOf(kind));
        Toast.makeText(context, result.message, Toast.LENGTH_SHORT).show();
        // Sube el registro al servidor ya, para que los demás dispositivos se enteren sin abrir la app.
        if (result.ok) NativePush.entryChanged(app, result.entryId);

        // 1) Redibuja ya, con el contador actualizado y, si salió bien, el botón en verde con ✓.
        updateAll(app, result.ok ? typeId : null, option);

        // 2) Tras un instante vuelve al aspecto normal (si no hubo otro toque entre tanto).
        new Thread(() -> {
            try {
                Thread.sleep(CONFIRM_MS);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            if (seq == tapSeq) updateAll(app, null, null);
            pending.finish();
        }).start();
    }

    /** Redibuja todas las instancias del widget (tras un toque o cambios hechos desde la app). */
    static void updateAll(Context context) {
        updateAll(context, null, null);
    }

    /** Igual que updateAll, resaltando como "confirmados" los botones de esa categoría (y opción, si hay). */
    private static void updateAll(Context context, String confirmedTypeId, String confirmedOption) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, QuickActionsWidget.class));
        for (int id : ids) manager.updateAppWidget(id, build(context, id, confirmedTypeId, confirmedOption));
    }

    private static boolean isConfirmed(QuickStore.Action a, String typeId, String option) {
        if (typeId == null || !typeId.equals(a.typeId)) return false;
        return option == null || option.equals(a.option);
    }

    /** Texto del botón: línea 1 = acción; línea 2 = (detalle ·) contador del día en negrita. */
    private static CharSequence buttonText(QuickStore.Action a, boolean confirmed) {
        SpannableStringBuilder sb = new SpannableStringBuilder();
        if (confirmed) sb.append("✓ ");
        sb.append(a.label).append('\n');
        if (a.sub != null) sb.append(a.sub).append(" · ");
        int from = sb.length();
        sb.append(String.valueOf(a.todayCount));
        sb.setSpan(new StyleSpan(Typeface.BOLD), from, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        sb.setSpan(new RelativeSizeSpan(1.25f), from, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        sb.append(" hoy");
        return sb;
    }

    private static RemoteViews build(Context context, int appWidgetId, String confirmedTypeId, String confirmedOption) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_actions);
        List<QuickStore.Action> actions = QuickStore.actions(context);

        // Tocar el título abre la app.
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch != null) {
            views.setOnClickPendingIntent(
                R.id.widget_title,
                PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
            );
        }

        views.setViewVisibility(R.id.widget_empty, actions.isEmpty() ? View.VISIBLE : View.GONE);
        // Solo las filas necesarias: 1 a 3 acciones = 1 fila, 4 a 6 = 2, 7 a 9 = 3, 10 = 4.
        int rowsNeeded = (actions.size() + PER_ROW - 1) / PER_ROW;
        for (int r = 0; r < ROWS.length; r++) {
            views.setViewVisibility(ROWS[r], r < rowsNeeded ? View.VISIBLE : View.GONE);
        }

        for (int i = 0; i < SLOTS.length; i++) {
            int slot = SLOTS[i];
            if (i >= actions.size()) {
                // Huecos de la última fila: invisibles pero ocupando espacio, para que los botones se alineen.
                views.setViewVisibility(slot, View.INVISIBLE);
                continue;
            }
            QuickStore.Action a = actions.get(i);
            boolean finish = a.kind == QuickStore.Kind.FINISH;
            boolean confirmed = isConfirmed(a, confirmedTypeId, confirmedOption);

            views.setViewVisibility(slot, View.VISIBLE);
            views.setTextViewText(slot, buttonText(a, confirmed));
            int background = confirmed ? R.drawable.widget_button_done
                : finish ? R.drawable.widget_button_finish : R.drawable.widget_button;
            views.setInt(slot, "setBackgroundResource", background);
            views.setTextColor(slot, finish && !confirmed ? 0xFF2D2946 : 0xFFFFFFFF);

            Intent tap = new Intent(context, QuickActionsWidget.class)
                .setAction(ACTION_TAP)
                .setData(Uri.parse("trackiktan://widget/" + appWidgetId + "/" + i))
                .putExtra(EXTRA_TYPE, a.typeId)
                .putExtra(EXTRA_KIND, a.kind.name());
            if (a.option != null) tap.putExtra(EXTRA_OPTION, a.option);

            views.setOnClickPendingIntent(
                slot,
                PendingIntent.getBroadcast(context, 0, tap, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
            );
        }

        bindReminders(context, views);
        return views;
    }

    /**
     * Hasta 3 recordatorios (los más urgentes). Cada fila es un Chronometer nativo: avanza solo cada
     * segundo sin redibujar el widget. Al vencer, la alarma de ReminderAlarmReceiver redibuja y la fila
     * pasa de cuenta regresiva ("faltan") a cuenta ascendente ("está atrasado por").
     */
    private static void bindReminders(Context context, RemoteViews views) {
        List<ReminderStore.Reminder> reminders = ReminderStore.all(context);
        int shown = Math.min(REMINDER_ROWS.length, reminders.size());
        views.setViewVisibility(R.id.reminders_block, shown > 0 ? View.VISIBLE : View.GONE);

        long now = System.currentTimeMillis();
        long realtime = SystemClock.elapsedRealtime();
        for (int i = 0; i < REMINDER_ROWS.length; i++) {
            int row = REMINDER_ROWS[i];
            if (i >= shown) {
                views.setViewVisibility(row, View.GONE);
                continue;
            }
            ReminderStore.Reminder r = reminders.get(i);
            long diff = r.dueMs() - now; // > 0: faltan; <= 0: atrasado
            boolean overdue = diff <= 0;
            String name = r.name.replace("%", "%%"); // el formato del Chronometer usa %s

            views.setViewVisibility(row, View.VISIBLE);
            views.setChronometerCountDown(row, !overdue);
            views.setChronometer(row, realtime + diff, name + (overdue ? " está atrasado por %s" : " faltan %s"), true);
            views.setTextColor(row, overdue ? 0xFFB3314F : 0xFF2D2946);
            views.setInt(row, "setBackgroundResource", overdue ? R.drawable.widget_reminder_overdue_bg : R.drawable.widget_reminder_bg);
            views.setOnClickPendingIntent(row, ReminderDoneReceiver.pending(context, r.id));
        }
    }
}
