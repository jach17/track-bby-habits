package com.desolvere.trackiktan;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Puente web → nativo: la app avisa cuando cambian los datos para redibujar el widget (y pasa la config del API). */
@CapacitorPlugin(name = "QuickWidget")
public class QuickWidgetPlugin extends Plugin {
    @PluginMethod
    public void refresh(PluginCall call) {
        // La app manda su configuración del API para que el widget pueda subir registros por su cuenta.
        NativePush.configure(getContext(), call.getString("baseUrl"), call.getString("appKey"));
        QuickActionsWidget.updateAll(getContext());
        call.resolve();
    }
}
