package de.centpilot.dev;

import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Nimmt die Widget-Zusammenfassung aus der App entgegen (nur Anzeige-Texte, keine Umsätze) und aktualisiert alle Widgets. */
@CapacitorPlugin(name = "CentPilotWidget")
public class WidgetBridge extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data", "");
        if (data.length() > 2000) { call.reject("zu groß"); return; }
        Context c = getContext();
        c.getSharedPreferences(CentPilotWidget.PREFS, Context.MODE_PRIVATE).edit().putString("data", data).apply();
        CentPilotWidget.updateAll(c);
        call.resolve();
    }
}
