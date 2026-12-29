import Foundation

/**
 * Datos compartidos entre la app y el widget (se compila en ambos targets).
 *
 * En iOS la app guarda sus datos en el App Group (plugin SharedStore) en lugar de Capacitor Preferences,
 * para que el widget lea y escriba lo mismo. Cada clave guarda el mismo JSON que en Android.
 * Replica a propósito QuickStore / ReminderStore / NativePush de Android.
 */
enum TrackShared {
    static let appGroup = "group.com.desolvere.trackiktan"

    static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroup) ?? .standard
    }

    // ---- JSON guardado como texto (igual que Capacitor Preferences) ----

    static func array(_ key: String) -> [[String: Any]] {
        guard let raw = defaults.string(forKey: key), let data = raw.data(using: .utf8),
              let value = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return value
    }

    static func object(_ key: String) -> [String: Any]? {
        guard let raw = defaults.string(forKey: key), let data = raw.data(using: .utf8) else { return nil }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    static func save(_ key: String, _ value: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: value),
              let text = String(data: data, encoding: .utf8) else { return }
        defaults.set(text, forKey: key)
    }

    // ---- fechas: mismo formato que Date.toISOString() de JavaScript ----

    private static let isoMillis: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoPlain = ISO8601DateFormatter()

    static func iso(_ date: Date) -> String { isoMillis.string(from: date) }

    static func parse(_ text: Any?) -> Date? {
        guard let s = text as? String else { return nil }
        return isoMillis.date(from: s) ?? isoPlain.date(from: s)
    }

    static func string(_ value: Any?) -> String? {
        guard let s = value as? String, !s.isEmpty else { return nil }
        return s
    }
}

// MARK: - Acciones rápidas

enum QuickKind: String {
    case log, start, finish
}

struct QuickAction: Identifiable {
    let typeId: String
    let option: String?
    let kind: QuickKind
    let label: String
    /** Texto secundario opcional (p. ej. "desde 13:00"). */
    let sub: String?
    /** Registros completos de la categoría en el día de hoy. */
    let todayCount: Int

    var id: String { "\(typeId)|\(option ?? "")|\(kind.rawValue)" }
}

struct QuickResult {
    let ok: Bool
    let message: String
    /** Id del registro creado o modificado (para subirlo al servidor). */
    let entryId: String?
}

enum QuickStore {
    static let maxActions = 10
    private static let keyTypes = "activity_types"
    private static let keyEntries = "activity_entries"

    /** Acciones a mostrar (máximo maxActions). Vacío si la app aún no sembró datos. */
    static func actions() -> [QuickAction] {
        let types = TrackShared.array(keyTypes)
        let entries = TrackShared.array(keyEntries)
        let counts = todayCounts(entries)
        var result: [QuickAction] = []

        for type in types {
            if result.count >= maxActions { break }
            guard let id = type["id"] as? String, let name = type["name"] as? String else { continue }
            let icon = type["icon"] as? String ?? ""
            let count = counts[id] ?? 0
            let options = type["options"] as? [String] ?? []

            if type["mode"] as? String == "span" {
                if let open = openIndex(entries, typeId: id) {
                    let since = time(entries[open]["start"])
                    result.append(QuickAction(typeId: id, option: nil, kind: .finish, label: "⏹ Finalizar \(name)", sub: "desde \(since)", todayCount: count))
                } else if options.isEmpty {
                    result.append(QuickAction(typeId: id, option: nil, kind: .start, label: "\(icon) Iniciar \(name)", sub: nil, todayCount: count))
                } else {
                    for option in options where result.count < maxActions {
                        result.append(QuickAction(typeId: id, option: option, kind: .start, label: "\(icon) Iniciar \(option)", sub: nil, todayCount: count))
                    }
                }
            } else if options.isEmpty {
                result.append(QuickAction(typeId: id, option: nil, kind: .log, label: "\(icon) \(name)", sub: nil, todayCount: count))
            } else {
                for option in options where result.count < maxActions {
                    result.append(QuickAction(typeId: id, option: option, kind: .log, label: "\(icon) \(option)", sub: nil, todayCount: count))
                }
            }
        }
        return result
    }

    static func perform(typeId: String, option: String?, kind: QuickKind) -> QuickResult {
        guard let type = TrackShared.array(keyTypes).first(where: { $0["id"] as? String == typeId }),
              let name = type["name"] as? String else {
            return QuickResult(ok: false, message: "La actividad ya no existe", entryId: nil)
        }
        var entries = TrackShared.array(keyEntries)
        let now = TrackShared.iso(Date())

        switch kind {
        case .log:
            let e = entry(typeId: typeId, option: option, start: now, end: now)
            entries.append(e)
            TrackShared.save(keyEntries, entries)
            let label = option.map { "\(name) · \($0)" } ?? name
            return QuickResult(ok: true, message: "\(label) registrado ✓", entryId: e["id"] as? String)
        case .start:
            if openIndex(entries, typeId: typeId) != nil {
                return QuickResult(ok: false, message: "\(name) ya está en curso", entryId: nil)
            }
            let e = entry(typeId: typeId, option: option, start: now, end: nil)
            entries.append(e)
            TrackShared.save(keyEntries, entries)
            return QuickResult(ok: true, message: "\(name) iniciada ✓", entryId: e["id"] as? String)
        case .finish:
            guard let open = openIndex(entries, typeId: typeId) else {
                return QuickResult(ok: false, message: "No hay \(name) en curso", entryId: nil)
            }
            entries[open]["end"] = now
            TrackShared.save(keyEntries, entries)
            let took = duration(entries[open]["start"], now)
            return QuickResult(ok: true, message: "\(name) finalizada · \(took) ✓", entryId: entries[open]["id"] as? String)
        }
    }

    // ---- helpers ----

    private static func isOpen(_ e: [String: Any]) -> Bool {
        e["end"] == nil || e["end"] is NSNull
    }

    private static func openIndex(_ entries: [[String: Any]], typeId: String) -> Int? {
        entries.firstIndex { $0["typeId"] as? String == typeId && isOpen($0) }
    }

    /** Registros completos (con fin) por categoría cuyo inicio cae hoy en hora local. */
    private static func todayCounts(_ entries: [[String: Any]]) -> [String: Int] {
        let cal = Calendar.current
        var counts: [String: Int] = [:]
        for e in entries where !isOpen(e) {
            guard let start = TrackShared.parse(e["start"]), cal.isDateInToday(start),
                  let id = e["typeId"] as? String else { continue }
            counts[id, default: 0] += 1
        }
        return counts
    }

    private static func entry(typeId: String, option: String?, start: String, end: String?) -> [String: Any] {
        [
            "id": UUID().uuidString.lowercased(),
            "typeId": typeId,
            "option": option ?? NSNull(),
            "start": start,
            "end": end ?? NSNull(),
        ]
    }

    private static func time(_ iso: Any?) -> String {
        guard let d = TrackShared.parse(iso) else { return "--:--" }
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f.string(from: d)
    }

    private static func duration(_ startIso: Any?, _ endIso: String) -> String {
        guard let s = TrackShared.parse(startIso), let e = TrackShared.parse(endIso) else { return "" }
        let minutes = max(0, Int(e.timeIntervalSince(s) / 60))
        let h = minutes / 60, m = minutes % 60
        return h > 0 ? "\(h) h \(String(format: "%02d", m)) min" : "\(m) min"
    }
}

// MARK: - Recordatorios

struct ReminderItem: Identifiable {
    let id: String
    let name: String
    let intervalMinutes: Int
    let anchor: Date

    var due: Date { anchor.addingTimeInterval(TimeInterval(intervalMinutes * 60)) }
}

enum ReminderStore {
    private static let key = "reminders"

    /** Ordenados por vencimiento (el más urgente o atrasado primero). */
    static func all() -> [ReminderItem] {
        TrackShared.array(key).compactMap { o in
            guard let id = TrackShared.string(o["id"]), let anchor = TrackShared.parse(o["anchor"]) else { return nil }
            let interval = (o["intervalMinutes"] as? NSNumber)?.intValue ?? 0
            return ReminderItem(id: id, name: o["name"] as? String ?? "", intervalMinutes: interval, anchor: anchor)
        }
        .sorted { $0.due < $1.due }
    }

    /** "Hecho": reinicia la cuenta desde ahora. false si ya no existe. */
    static func markDone(id: String) -> Bool {
        var list = TrackShared.array(key)
        guard let i = list.firstIndex(where: { $0["id"] as? String == id }) else { return false }
        list[i]["anchor"] = TrackShared.iso(Date())
        TrackShared.save(key, list)
        return true
    }

    /** 480 -> "8 h" · 90 -> "1 h 30 min" · 45 -> "45 min" */
    static func interval(_ minutes: Int) -> String {
        let h = minutes / 60, m = minutes % 60
        if h == 0 { return "\(m) min" }
        return m == 0 ? "\(h) h" : "\(h) h \(m) min"
    }
}

// MARK: - Subida al servidor

/**
 * Sube al servidor lo registrado desde el widget sin esperar a que se abra la app, para que el servidor
 * avise al momento a los demás dispositivos. Solo hace POST /sync/push de los registros tocados; cuando la
 * app sincronice los volverá a subir y el servidor lo acepta sin notificar de nuevo.
 * Si no hay red, quedan pendientes y se reintentan en el siguiente toque del widget (o los sube la app).
 */
enum NativePush {
    private static let keyEntries = "push_pending_entries"
    private static let keyReminders = "push_pending_reminders"
    private static let keyBaseUrl = "api_base_url"
    private static let keyAppKey = "api_app_key"
    private static let keyDeviceToken = "device_token"

    /** La app guarda aquí la URL del API, su app key y el token push de este teléfono. */
    static func configure(baseUrl: String?, appKey: String?, deviceToken: String?) {
        let d = TrackShared.defaults
        if let baseUrl, let appKey {
            d.set(baseUrl, forKey: keyBaseUrl)
            d.set(appKey, forKey: keyAppKey)
        }
        if let deviceToken { d.set(deviceToken, forKey: keyDeviceToken) }
    }

    static func entryChanged(_ id: String) { add(keyEntries, id) }
    static func reminderChanged(_ id: String) { add(keyReminders, id) }

    private static func add(_ key: String, _ id: String) {
        let d = TrackShared.defaults
        var ids = Set(d.stringArray(forKey: key) ?? [])
        ids.insert(id)
        d.set(Array(ids), forKey: key)
    }

    private static func remove(_ key: String, _ done: Set<String>) {
        let d = TrackShared.defaults
        let ids = Set(d.stringArray(forKey: key) ?? []).subtracting(done)
        d.set(Array(ids), forKey: key)
    }

    /** Intenta subir todo lo pendiente. */
    static func flush() async {
        let d = TrackShared.defaults
        let entryIds = Set(d.stringArray(forKey: keyEntries) ?? [])
        let reminderIds = Set(d.stringArray(forKey: keyReminders) ?? [])
        if entryIds.isEmpty && reminderIds.isEmpty { return }

        // Sin sesión, configuración o sincronización inicial: no se puede desde aquí; lo sube la app.
        guard let request = buildRequest(entryIds: entryIds, reminderIds: reminderIds) else {
            remove(keyEntries, entryIds)
            remove(keyReminders, reminderIds)
            return
        }
        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status >= 500 || status == 429 { return } // se reintenta en el siguiente toque
            // 2xx: listo. 401/409/422: la app lo resuelve en su siguiente sincronización.
            remove(keyEntries, entryIds)
            remove(keyReminders, reminderIds)
        } catch {
            // sin red: queda pendiente
        }
    }

    private static func buildRequest(entryIds: Set<String>, reminderIds: Set<String>) -> URLRequest? {
        let d = TrackShared.defaults
        guard let baseUrl = d.string(forKey: keyBaseUrl), let appKey = d.string(forKey: keyAppKey),
              let url = URL(string: "\(baseUrl)/sync/push"),
              let session = TrackShared.object("auth_session"),
              let state = TrackShared.object("sync_state"),
              let token = TrackShared.string(session["token"]),
              let expires = TrackShared.parse(session["expiresAt"]), expires > Date(),
              let userId = TrackShared.string(session["userId"]),
              userId == state["userId"] as? String,
              ((state["revision"] as? NSNumber)?.intValue ?? 0) > 0 else { return nil }

        let now = TrackShared.iso(Date())
        let entries: [[String: Any]] = TrackShared.array("activity_entries").compactMap { e in
            guard let id = e["id"] as? String, entryIds.contains(id),
                  let typeId = e["typeId"] as? String, let start = e["start"] as? String else { return nil }
            let note = (e["note"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return [
                "id": id,
                "updated_at": now,
                "deleted": false,
                "type_id": typeId,
                "option": e["option"] as? String ?? NSNull(),
                "start": start,
                "end": e["end"] as? String ?? NSNull(),
                "note": note.isEmpty ? NSNull() : note,
            ]
        }
        let reminders: [[String: Any]] = TrackShared.array("reminders").compactMap { r in
            guard let id = r["id"] as? String, reminderIds.contains(id),
                  let anchor = r["anchor"] as? String else { return nil }
            return [
                "id": id,
                "updated_at": now,
                "deleted": false,
                "name": r["name"] as? String ?? "",
                "interval_minutes": (r["intervalMinutes"] as? NSNumber)?.intValue ?? 1,
                "anchor": anchor,
            ]
        }
        if entries.isEmpty && reminders.isEmpty { return nil }

        var body: [String: Any] = ["activity_types": [], "entries": entries, "reminders": reminders]
        if let spaceId = TrackShared.string(state["spaceId"]) { body["space_id"] = spaceId }

        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(appKey, forHTTPHeaderField: "X-App-Key")
        // Con el token push de este teléfono el servidor no le manda el aviso de su propio registro.
        if let device = d.string(forKey: keyDeviceToken) { request.setValue(device, forHTTPHeaderField: "X-Device-Token") }
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return request
    }
}

// MARK: - Mensaje breve tras un toque (equivale al toast de Android)

enum WidgetStatus {
    private static let key = "widget_status"
    static let visibleFor: TimeInterval = 4

    static func set(_ message: String, ok: Bool) {
        TrackShared.defaults.set(["message": message, "ok": ok, "at": Date().timeIntervalSince1970], forKey: key)
    }

    /** Mensaje vigente y hasta cuándo se muestra. */
    static func current(at now: Date = Date()) -> (message: String, ok: Bool, until: Date)? {
        guard let s = TrackShared.defaults.dictionary(forKey: key),
              let message = s["message"] as? String, let at = s["at"] as? Double else { return nil }
        let until = Date(timeIntervalSince1970: at + visibleFor)
        return until > now ? (message, s["ok"] as? Bool ?? true, until) : nil
    }
}
