package com.desolvere.trackiktan;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.google.android.gms.tasks.Tasks;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Sube al servidor lo que se registra fuera de la app (widget y "Hecho" de notificaciones), sin esperar
 * a que la app se abra. Así el servidor avisa al momento a los demás dispositivos del espacio.
 *
 * Solo sube (POST /sync/push) los registros tocados; no baja nada ni toca el estado de sincronización
 * de la app. Cuando la app sincronice después volverá a subirlos: el servidor lo acepta sin notificar de
 * nuevo (solo avisa cuando un registro queda completo por primera vez o el ancla de un recordatorio avanza).
 *
 * Se ejecuta con WorkManager: espera a que haya red y reintenta si el servidor no responde.
 */
final class NativePush {
    private static final String NATIVE_PREFS = "TrackIktanNative";
    private static final String CAP_PREFS = "CapacitorStorage";
    private static final String KEY_PENDING_ENTRIES = "push_pending_entries";
    private static final String KEY_PENDING_REMINDERS = "push_pending_reminders";
    private static final String KEY_BASE_URL = "api_base_url";
    private static final String KEY_APP_KEY = "api_app_key";
    private static final String WORK_NAME = "native-push";

    private NativePush() {}

    /** La app guarda aquí la URL del API y su app key (vienen de environment.ts). */
    static void configure(Context context, String baseUrl, String appKey) {
        if (baseUrl == null || appKey == null) return;
        native_(context).edit().putString(KEY_BASE_URL, baseUrl).putString(KEY_APP_KEY, appKey).apply();
    }

    static void entryChanged(Context context, String id) {
        addPending(context, KEY_PENDING_ENTRIES, id);
    }

    static void reminderChanged(Context context, String id) {
        addPending(context, KEY_PENDING_REMINDERS, id);
    }

    private static synchronized void addPending(Context context, String key, String id) {
        if (id == null) return;
        SharedPreferences sp = native_(context);
        Set<String> ids = new HashSet<>(sp.getStringSet(key, new HashSet<>()));
        ids.add(id);
        sp.edit().putStringSet(key, ids).commit();

        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(PushWorker.class)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        // Si hay un envío en curso, este se encola detrás y sube lo que se haya agregado mientras tanto.
        WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, work);
    }

    private static synchronized void removePending(Context context, String key, Set<String> done) {
        SharedPreferences sp = native_(context);
        Set<String> ids = new HashSet<>(sp.getStringSet(key, new HashSet<>()));
        ids.removeAll(done);
        sp.edit().putStringSet(key, ids).commit();
    }

    private static SharedPreferences native_(Context c) {
        return c.getSharedPreferences(NATIVE_PREFS, Context.MODE_PRIVATE);
    }

    public static class PushWorker extends Worker {
        public PushWorker(@NonNull Context context, @NonNull WorkerParameters params) {
            super(context, params);
        }

        @NonNull
        @Override
        public Result doWork() {
            Context c = getApplicationContext();
            SharedPreferences nat = native_(c);
            Set<String> entryIds = new HashSet<>(nat.getStringSet(KEY_PENDING_ENTRIES, new HashSet<>()));
            Set<String> reminderIds = new HashSet<>(nat.getStringSet(KEY_PENDING_REMINDERS, new HashSet<>()));
            if (entryIds.isEmpty() && reminderIds.isEmpty()) return Result.success();

            try {
                Payload payload = buildPayload(c, entryIds, reminderIds);
                // null = no se puede subir desde aquí (sin sesión, sin configuración o sin sincronización
                // inicial): la app lo sube al abrirse.
                if (payload == null) {
                    clear(c, entryIds, reminderIds);
                    return Result.success();
                }
                int status = post(payload);
                if (status >= 500 || status == 429) return Result.retry();
                // 2xx: listo. 401/409/422: la app lo resuelve en su siguiente sincronización.
                clear(c, entryIds, reminderIds);
                return Result.success();
            } catch (IOException e) {
                return getRunAttemptCount() < 8 ? Result.retry() : Result.success();
            } catch (JSONException e) {
                clear(c, entryIds, reminderIds);
                return Result.success();
            }
        }

        private static void clear(Context c, Set<String> entryIds, Set<String> reminderIds) {
            removePending(c, KEY_PENDING_ENTRIES, entryIds);
            removePending(c, KEY_PENDING_REMINDERS, reminderIds);
        }

        /** Lo necesario para un POST /sync/push. */
        private static final class Payload {
            final String baseUrl;
            final String appKey;
            final String token;
            final JSONObject body;

            Payload(String baseUrl, String appKey, String token, JSONObject body) {
                this.baseUrl = baseUrl;
                this.appKey = appKey;
                this.token = token;
                this.body = body;
            }
        }

        private static Payload buildPayload(Context c, Set<String> entryIds, Set<String> reminderIds) throws JSONException {
            SharedPreferences nat = native_(c);
            String baseUrl = nat.getString(KEY_BASE_URL, null);
            String appKey = nat.getString(KEY_APP_KEY, null);
            if (baseUrl == null || appKey == null) return null;

            SharedPreferences cap = c.getSharedPreferences(CAP_PREFS, Context.MODE_PRIVATE);
            JSONObject session = object(cap, "auth_session");
            JSONObject state = object(cap, "sync_state");
            if (session == null || state == null) return null;

            // La sesión debe seguir vigente y ser la misma cuenta con la que ya sincronizó la app.
            Date expires = QuickStore.parse(session.optString("expiresAt"));
            if (expires == null || expires.getTime() <= System.currentTimeMillis()) return null;
            String userId = session.optString("userId");
            if (userId.isEmpty() || !userId.equals(state.optString("userId")) || state.optLong("revision", 0) <= 0) {
                return null;
            }

            String now = QuickStore.iso(new Date());
            JSONArray entries = new JSONArray();
            JSONArray stored = array(cap, "activity_entries");
            for (int i = 0; i < stored.length(); i++) {
                JSONObject e = stored.getJSONObject(i);
                if (!entryIds.contains(e.optString("id"))) continue;
                JSONObject w = new JSONObject();
                w.put("id", e.getString("id"));
                w.put("updated_at", now);
                w.put("deleted", false);
                w.put("type_id", e.getString("typeId"));
                w.put("option", e.isNull("option") ? JSONObject.NULL : e.getString("option"));
                w.put("start", e.getString("start"));
                w.put("end", e.isNull("end") ? JSONObject.NULL : e.getString("end"));
                String note = e.isNull("note") ? "" : e.optString("note").trim();
                w.put("note", note.isEmpty() ? JSONObject.NULL : note);
                entries.put(w);
            }

            JSONArray reminders = new JSONArray();
            JSONArray storedReminders = array(cap, "reminders");
            for (int i = 0; i < storedReminders.length(); i++) {
                JSONObject r = storedReminders.getJSONObject(i);
                if (!reminderIds.contains(r.optString("id"))) continue;
                JSONObject w = new JSONObject();
                w.put("id", r.getString("id"));
                w.put("updated_at", now);
                w.put("deleted", false);
                w.put("name", r.getString("name"));
                w.put("interval_minutes", r.getLong("intervalMinutes"));
                w.put("anchor", r.getString("anchor"));
                reminders.put(w);
            }
            if (entries.length() == 0 && reminders.length() == 0) return null;

            JSONObject body = new JSONObject();
            String spaceId = state.isNull("spaceId") ? "" : state.optString("spaceId");
            if (!spaceId.isEmpty()) body.put("space_id", spaceId);
            body.put("activity_types", new JSONArray());
            body.put("entries", entries);
            body.put("reminders", reminders);
            return new Payload(baseUrl, appKey, session.getString("token"), body);
        }

        private static int post(Payload p) throws IOException {
            HttpURLConnection conn = (HttpURLConnection) new URL(p.baseUrl + "/sync/push").openConnection();
            try {
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(15_000);
                conn.setReadTimeout(20_000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Authorization", "Bearer " + p.token);
                conn.setRequestProperty("X-App-Key", p.appKey);
                // Con el token FCM de este teléfono el servidor no le manda el aviso de su propio registro.
                String fcm = deviceToken();
                if (fcm != null) conn.setRequestProperty("X-Device-Token", fcm);

                byte[] bytes = p.body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(bytes);
                }
                return conn.getResponseCode();
            } finally {
                conn.disconnect();
            }
        }

        private static String deviceToken() {
            try {
                return Tasks.await(FirebaseMessaging.getInstance().getToken(), 5, TimeUnit.SECONDS);
            } catch (Exception e) {
                return null; // sin Firebase: el servidor también avisaría a este teléfono, no pasa nada
            }
        }

        private static JSONObject object(SharedPreferences sp, String key) {
            String raw = sp.getString(key, null);
            if (raw == null) return null;
            try {
                return new JSONObject(raw);
            } catch (JSONException e) {
                return null;
            }
        }

        private static JSONArray array(SharedPreferences sp, String key) throws JSONException {
            String raw = sp.getString(key, null);
            return raw == null ? new JSONArray() : new JSONArray(raw);
        }
    }
}
