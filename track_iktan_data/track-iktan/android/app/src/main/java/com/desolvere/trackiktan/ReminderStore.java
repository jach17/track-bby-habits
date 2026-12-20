package com.desolvere.trackiktan;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Lectura/escritura nativa de los recordatorios que guarda la app web en Capacitor Preferences
 * (clave "reminders"). Cada uno vence en anchor + intervalMinutes.
 */
final class ReminderStore {
    private static final String PREFS = "CapacitorStorage";
    private static final String KEY = "reminders";

    static final class Reminder {
        final String id;
        final String name;
        final long intervalMinutes;
        final long anchorMs;

        Reminder(String id, String name, long intervalMinutes, long anchorMs) {
            this.id = id;
            this.name = name;
            this.intervalMinutes = intervalMinutes;
            this.anchorMs = anchorMs;
        }

        long dueMs() {
            return anchorMs + intervalMinutes * 60_000L;
        }
    }

    private ReminderStore() {}

    /** Todos los recordatorios, ordenados por vencimiento (el más urgente o atrasado primero). */
    static List<Reminder> all(Context context) {
        List<Reminder> result = new ArrayList<>();
        try {
            JSONArray array = read(context);
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.getJSONObject(i);
                Date anchor = QuickStore.parse(o.optString("anchor"));
                String id = o.optString("id");
                if (anchor == null || id.isEmpty()) continue;
                result.add(new Reminder(id, o.optString("name"), o.optLong("intervalMinutes", 0), anchor.getTime()));
            }
        } catch (JSONException e) {
            result.clear();
        }
        Collections.sort(result, (a, b) -> Long.compare(a.dueMs(), b.dueMs()));
        return result;
    }

    static Reminder find(Context context, String id) {
        for (Reminder r : all(context)) if (r.id.equals(id)) return r;
        return null;
    }

    /** "Hecho": reinicia la cuenta desde ahora. Devuelve false si el recordatorio ya no existe. */
    static boolean markDone(Context context, String id) {
        try {
            JSONArray array = read(context);
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.getJSONObject(i);
                if (id.equals(o.optString("id"))) {
                    o.put("anchor", QuickStore.iso(new Date()));
                    prefs(context).edit().putString(KEY, array.toString()).commit();
                    return true;
                }
            }
        } catch (JSONException ignored) {
            // se devuelve false
        }
        return false;
    }

    /**
     * Otro miembro marcó "Hecho" (aviso push): adopta su ancla si es más reciente que la local.
     * Devuelve true si cambió algo. La app sincroniza después y el servidor ya tiene el mismo valor.
     */
    static boolean applyRemoteAnchor(Context context, String id, String anchorIso) {
        Date remote = QuickStore.parse(anchorIso);
        if (remote == null) return false;
        try {
            JSONArray array = read(context);
            for (int i = 0; i < array.length(); i++) {
                JSONObject o = array.getJSONObject(i);
                if (!id.equals(o.optString("id"))) continue;
                Date local = QuickStore.parse(o.optString("anchor"));
                if (local != null && !remote.after(local)) return false;
                o.put("anchor", QuickStore.iso(remote));
                prefs(context).edit().putString(KEY, array.toString()).commit();
                return true;
            }
        } catch (JSONException ignored) {
            // se devuelve false
        }
        return false;
    }

    /** 480 -> "8 h" · 90 -> "1 h 30 min" · 45 -> "45 min" */
    static String interval(long minutes) {
        long h = minutes / 60, m = minutes % 60;
        if (h == 0) return m + " min";
        return m == 0 ? h + " h" : h + " h " + String.format(Locale.US, "%d", m) + " min";
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(Context c) throws JSONException {
        String raw = prefs(c).getString(KEY, null);
        return raw == null ? new JSONArray() : new JSONArray(raw);
    }
}
