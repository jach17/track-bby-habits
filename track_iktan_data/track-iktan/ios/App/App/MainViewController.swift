import Capacitor
import UIKit

/** Registra los plugins propios de la app (ver NativePlugins.swift). */
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SharedStorePlugin())
        bridge?.registerPluginInstance(QuickWidgetPlugin())
        bridge?.registerPluginInstance(RemindersPlugin())
    }
}
