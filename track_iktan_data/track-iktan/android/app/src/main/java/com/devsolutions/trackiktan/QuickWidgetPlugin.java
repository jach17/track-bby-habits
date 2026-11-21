package com.devsolutions.trackiktan;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Puente web → nativo: la app avisa cuando cambian los datos para redibujar el widget. */
@CapacitorPlugin(name = "QuickWidget")
public class QuickWidgetPlugin extends Plugin {
    @PluginMethod
    public void refresh(PluginCall call) {
        QuickActionsWidget.updateAll(getContext());
        call.resolve();
    }
}
