package com.desolvere.trackiktan;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;

/**
 * Sonido que suena cuando vence un recordatorio, elegido por el usuario (preferencia de este teléfono).
 *
 * En Android 8+ el sonido pertenece al canal de notificaciones y no se puede cambiar una vez creado, así
 * que al elegir otro se borra el canal y se crea uno nuevo con otro id.
 */
final class ReminderSound {
    private static final String NATIVE_PREFS = "TrackIktanNative";
    /** Ausente = sonido de notificación del sistema; "" = sin sonido; otro valor = URI del sonido. */
    private static final String KEY_SOUND = "reminder_sound";
    private static final String KEY_CHANNEL = "reminder_channel_id";
    /** Canal original (sonido por defecto): se conserva mientras no se elija otro sonido. */
    private static final String DEFAULT_CHANNEL = ReminderAlarmReceiver.CHANNEL_ID;

    private ReminderSound() {}

    /** null = sonido por defecto; Uri.EMPTY = sin sonido. */
    static Uri current(Context context) {
        String raw = prefs(context).getString(KEY_SOUND, null);
        if (raw == null) return null;
        return raw.isEmpty() ? Uri.EMPTY : Uri.parse(raw);
    }

    /** Nombre para mostrar en la app. */
    static String title(Context context) {
        Uri uri = current(context);
        if (uri == null) return "Predeterminado";
        if (Uri.EMPTY.equals(uri)) return "Sin sonido";
        try {
            Ringtone r = RingtoneManager.getRingtone(context, uri);
            String t = r == null ? null : r.getTitle(context);
            return t == null || t.isEmpty() ? "Personalizado" : t;
        } catch (RuntimeException e) {
            return "Personalizado";
        }
    }

    /** URI que el selector debe marcar como elegido. */
    static Uri pickerSelection(Context context) {
        Uri uri = current(context);
        if (uri == null) return Settings.System.DEFAULT_NOTIFICATION_URI;
        return Uri.EMPTY.equals(uri) ? null : uri;
    }

    /** Guarda lo que devolvió el selector (null = "Sin sonido") y rehace el canal con ese sonido. */
    static void save(Context context, Uri picked) {
        String value;
        if (picked == null) value = "";
        else if (Settings.System.DEFAULT_NOTIFICATION_URI.equals(picked)) value = null;
        else value = picked.toString();

        SharedPreferences sp = prefs(context);
        String before = sp.getString(KEY_SOUND, null);
        if (value == null ? before == null : value.equals(before)) return;

        SharedPreferences.Editor edit = sp.edit();
        if (value == null) edit.remove(KEY_SOUND);
        else edit.putString(KEY_SOUND, value);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            String old = sp.getString(KEY_CHANNEL, DEFAULT_CHANNEL);
            if (nm != null) nm.deleteNotificationChannel(old);
            String next = value == null ? DEFAULT_CHANNEL : DEFAULT_CHANNEL + "_" + System.currentTimeMillis();
            // Volver a "Predeterminado" reutiliza el canal original: Android lo restaura con su sonido de siempre.
            edit.putString(KEY_CHANNEL, next);
        }
        edit.commit();
    }

    /** Crea (si hace falta) el canal de recordatorios con el sonido elegido y devuelve su id. */
    static String channel(Context context, NotificationManager nm) {
        String id = prefs(context).getString(KEY_CHANNEL, DEFAULT_CHANNEL);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(id) == null) {
            NotificationChannel channel = new NotificationChannel(id, "Recordatorios", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Avisos cuando un recordatorio llega a su hora");
            Uri uri = current(context);
            if (Uri.EMPTY.equals(uri)) {
                channel.setSound(null, null);
            } else if (uri != null) {
                channel.setSound(uri, new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            }
            nm.createNotificationChannel(channel);
        }
        return id;
    }

    /** Android 7 (sin canales): el sonido va en cada notificación. */
    static void apply(Context context, NotificationCompat.Builder b) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) return;
        Uri uri = current(context);
        if (uri == null) b.setDefaults(NotificationCompat.DEFAULT_SOUND);
        else if (!Uri.EMPTY.equals(uri)) b.setSound(uri);
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(NATIVE_PREFS, Context.MODE_PRIVATE);
    }
}
