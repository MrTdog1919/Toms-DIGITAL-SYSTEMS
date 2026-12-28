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
        if ("null".equals(data)) {
            c.getSharedPreferences(CentPilotWidget.PREFS, Context.MODE_PRIVATE).edit().remove("data").apply();
        } else {
            try {
                org.json.JSONObject snapshot = new org.json.JSONObject(data);
                java.util.Iterator<String> keys = snapshot.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    if ("at".equals(key)) { if (!(snapshot.get(key) instanceof Number)) throw new IllegalArgumentException(); }
                    else if (!java.util.Arrays.asList("title", "value", "light", "status", "sub", "plan").contains(key) || !(snapshot.get(key) instanceof String) || snapshot.getString(key).length() > 120) throw new IllegalArgumentException();
                }
                if (!snapshot.has("at")) throw new IllegalArgumentException();
                c.getSharedPreferences(CentPilotWidget.PREFS, Context.MODE_PRIVATE).edit().putString("data", data).apply();
            } catch (Exception e) { call.reject("invalid snapshot"); return; }
        }
        CentPilotWidget.updateAll(c);
        call.resolve();
    }
}
