package com.desolvere.trackiktan;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.UUID;

/**
 * Acceso nativo a los mismos datos que usa la app web: Capacitor Preferences guarda en el
 * SharedPreferences "CapacitorStorage" las colecciones JSON "activity_types" y "activity_entries".
 *
 * Replica a propósito las reglas mínimas del dominio (registrar instantánea, iniciar/finalizar,
 * un solo registro en curso por tipo) para poder operar con la app cerrada.
 */
final class QuickStore {
    static final int MAX_ACTIONS = 10;

    private static final String PREFS = "CapacitorStorage";
    private static final String KEY_TYPES = "activity_types";
    private static final String KEY_ENTRIES = "activity_entries";

    enum Kind { LOG, START, FINISH }

    static final class Action {
        final String typeId;
        final String option; // puede ser null
        final Kind kind;
        final String label;
        /** Texto secundario opcional (p. ej. "desde 13:00"); puede ser null. */
        final String sub;
        /** Registros completos de la categoría en el día de hoy. */
        final int todayCount;

        Action(String typeId, String option, Kind kind, String label, String sub, int todayCount) {
            this.typeId = typeId;
            this.option = option;
            this.kind = kind;
            this.label = label;
            this.sub = sub;
            this.todayCount = todayCount;
        }
    }

    /** Resultado de una acción: éxito + mensaje para el toast + registro afectado (para subirlo al servidor). */
    static final class Result {
        final boolean ok;
        final String message;
        /** Id del registro creado o modificado; null si no hubo cambios. */
        final String entryId;

        Result(boolean ok, String message) {
            this(ok, message, null);
        }

        Result(boolean ok, String message, String entryId) {
            this.ok = ok;
            this.message = message;
            this.entryId = entryId;
        }
    }

    private QuickStore() {}

    /** Acciones a mostrar en el widget (máximo MAX_ACTIONS). Vacío si la app aún no sembró datos. */
    static List<Action> actions(Context context) {
        List<Action> result = new ArrayList<>();
        try {
            SharedPreferences sp = prefs(context);
            JSONArray types = array(sp, KEY_TYPES);
            JSONArray entries = array(sp, KEY_ENTRIES);
            Map<String, Integer> counts = todayCounts(entries);

            for (int i = 0; i < types.length() && result.size() < MAX_ACTIONS; i++) {
                JSONObject type = types.getJSONObject(i);
                String id = type.getString("id");
                String name = type.getString("name");
                String icon = type.optString("icon", "");
                int count = counts.containsKey(id) ? counts.get(id) : 0;
                boolean span = "span".equals(type.optString("mode"));
                JSONArray options = type.optJSONArray("options");
                int optionCount = options == null ? 0 : options.length();

                if (span) {
                    int open = openIndex(entries, id);
                    if (open >= 0) {
                        String since = time(entries.getJSONObject(open).optString("start"));
                        result.add(new Action(id, null, Kind.FINISH, "⏹ Finalizar " + name, "desde " + since, count));
                    } else if (optionCount == 0) {
                        result.add(new Action(id, null, Kind.START, icon + " Iniciar " + name, null, count));
                    } else {
                        for (int o = 0; o < optionCount && result.size() < MAX_ACTIONS; o++) {
                            String option = options.getString(o);
                            result.add(new Action(id, option, Kind.START, icon + " Iniciar " + option, null, count));
                        }
                    }
                } else if (optionCount == 0) {
                    result.add(new Action(id, null, Kind.LOG, icon + " " + name, null, count));
                } else {
                    for (int o = 0; o < optionCount && result.size() < MAX_ACTIONS; o++) {
                        String option = options.getString(o);
                        result.add(new Action(id, option, Kind.LOG, icon + " " + option, null, count));
                    }
                }
            }
        } catch (JSONException e) {
            result.clear();
        }
        return result;
    }

    /** Ejecuta la acción y devuelve éxito + un mensaje corto para el toast. */
    static Result perform(Context context, String typeId, String option, Kind kind) {
        try {
            SharedPreferences sp = prefs(context);
            JSONObject type = findType(array(sp, KEY_TYPES), typeId);
            if (type == null) return new Result(false, "La actividad ya no existe");
            String name = type.getString("name");
            JSONArray entries = array(sp, KEY_ENTRIES);
            String now = iso(new Date());

            switch (kind) {
                case LOG: {
                    JSONObject e = entry(typeId, option, now, now);
                    entries.put(e);
                    save(sp, entries);
                    return new Result(true, name + (option != null ? " · " + option : "") + " registrado ✓", e.getString("id"));
                }
                case START: {
                    if (openIndex(entries, typeId) >= 0) return new Result(false, name + " ya está en curso");
                    JSONObject e = entry(typeId, option, now, null);
                    entries.put(e);
                    save(sp, entries);
                    return new Result(true, name + " iniciada ✓", e.getString("id"));
                }
                case FINISH:
                    int open = openIndex(entries, typeId);
                    if (open < 0) return new Result(false, "No hay " + name + " en curso");
                    JSONObject e = entries.getJSONObject(open);
                    e.put("end", now);
                    save(sp, entries);
                    return new Result(true, name + " finalizada · " + duration(e.optString("start"), now) + " ✓", e.getString("id"));
                default:
                    return new Result(false, "");
            }
        } catch (JSONException e) {
            return new Result(false, "No se pudo registrar");
        }
    }

    // ---- helpers ----

    /** Registros completos (con fin) por categoría cuyo inicio cae hoy en hora local. */
    private static Map<String, Integer> todayCounts(JSONArray entries) throws JSONException {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long from = cal.getTimeInMillis();
        cal.add(Calendar.DAY_OF_MONTH, 1);
        long to = cal.getTimeInMillis();

        Map<String, Integer> counts = new HashMap<>();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.getJSONObject(i);
            if (e.isNull("end")) continue; // en curso: aún no cuenta
            Date start = parse(e.optString("start"));
            if (start == null || start.getTime() < from || start.getTime() >= to) continue;
            String id = e.optString("typeId");
            Integer current = counts.get(id);
            counts.put(id, current == null ? 1 : current + 1);
        }
        return counts;
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray array(SharedPreferences sp, String key) throws JSONException {
        String raw = sp.getString(key, null);
        return raw == null ? new JSONArray() : new JSONArray(raw);
    }

    private static void save(SharedPreferences sp, JSONArray entries) {
        sp.edit().putString(KEY_ENTRIES, entries.toString()).commit();
    }

    private static JSONObject findType(JSONArray types, String id) throws JSONException {
        for (int i = 0; i < types.length(); i++) {
            JSONObject t = types.getJSONObject(i);
            if (id.equals(t.optString("id"))) return t;
        }
        return null;
    }

    private static int openIndex(JSONArray entries, String typeId) throws JSONException {
        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.getJSONObject(i);
            if (typeId.equals(e.optString("typeId")) && e.isNull("end")) return i;
        }
        return -1;
    }

    private static JSONObject entry(String typeId, String option, String start, String end) throws JSONException {
        JSONObject e = new JSONObject();
        e.put("id", UUID.randomUUID().toString());
        e.put("typeId", typeId);
        e.put("option", option == null ? JSONObject.NULL : option);
        e.put("start", start);
        e.put("end", end == null ? JSONObject.NULL : end);
        return e;
    }

    private static SimpleDateFormat isoFormat(boolean millis) {
        SimpleDateFormat f = new SimpleDateFormat(millis ? "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'" : "yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f;
    }

    /** Mismo formato que Date.toISOString() de JavaScript. */
    static String iso(Date d) {
        return isoFormat(true).format(d);
    }

    static Date parse(String s) {
        try {
            return isoFormat(true).parse(s);
        } catch (ParseException e) {
            try {
                return isoFormat(false).parse(s);
            } catch (ParseException e2) {
                return null;
            }
        }
    }

    private static String time(String isoString) {
        Date d = parse(isoString);
        if (d == null) return "--:--";
        return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(d);
    }

    private static String duration(String startIso, String endIso) {
        Date s = parse(startIso), e = parse(endIso);
        if (s == null || e == null) return "";
        long minutes = Math.max(0, (e.getTime() - s.getTime()) / 60000);
        long h = minutes / 60, m = minutes % 60;
        return h > 0 ? h + " h " + String.format(Locale.US, "%02d", m) + " min" : m + " min";
    }
}
