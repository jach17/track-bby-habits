import Capacitor
import Foundation
import WidgetKit

/**
 * Almacenamiento de la app en iOS: mismas operaciones que Capacitor Preferences, pero en el App Group
 * para que el widget lea y escriba los mismos datos (en Android ambos comparten "CapacitorStorage").
 */
@objc(SharedStorePlugin)
public class SharedStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharedStorePlugin"
    public let jsName = "SharedStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    private static let migratedKey = "migrated_from_capacitor_preferences"
    private static let capacitorPrefix = "CapacitorStorage."

    override public func load() {
        Self.migrateFromPreferences()
    }

    /** Una sola vez: trae lo que la app ya había guardado con Capacitor Preferences. */
    static func migrateFromPreferences() {
        let group = TrackShared.defaults
        if group.bool(forKey: migratedKey) { return }
        let standard = UserDefaults.standard
        for (key, value) in standard.dictionaryRepresentation() where key.hasPrefix(capacitorPrefix) {
            let plain = String(key.dropFirst(capacitorPrefix.count))
            if group.object(forKey: plain) == nil { group.set(value, forKey: plain) }
        }
        group.set(true, forKey: migratedKey)
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Falta key") }
        let value: Any = TrackShared.defaults.string(forKey: key) ?? NSNull()
        call.resolve(["value": value])
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Falta key") }
        TrackShared.defaults.set(call.getString("value") ?? "", forKey: key)
        call.resolve()
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("Falta key") }
        TrackShared.defaults.removeObject(forKey: key)
        call.resolve()
    }
}

/** La app avisa que cambiaron los datos: redibuja el widget y le pasa la configuración del API. */
@objc(QuickWidgetPlugin)
public class QuickWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QuickWidgetPlugin"
    public let jsName = "QuickWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "refresh", returnType: CAPPluginReturnPromise),
    ]

    @objc func refresh(_ call: CAPPluginCall) {
        NativePush.configure(
            baseUrl: call.getString("baseUrl"),
            appKey: call.getString("appKey"),
            deviceToken: call.getString("deviceToken")
        )
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

/** Recordatorios en iOS: por ahora solo redibuja el widget (las alarmas locales existen solo en Android). */
@objc(RemindersPlugin)
public class RemindersPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RemindersPlugin"
    public let jsName = "Reminders"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
    ]

    @objc func sync(_ call: CAPPluginCall) {
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
