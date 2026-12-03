package de.centpilot.dev;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/**
 * CentPilot-Widget für den Android-Startbildschirm.
 * Zeigt den Stand vom letzten Öffnen der App (Tagesbudget + Ampel). Kein eigener Netzabruf,
 * kein Sync-Passwort im Widget. Die App legt die Zusammenfassung per WidgetBridge ab.
 */
public class CentPilotWidget extends AppWidgetProvider {
    static final String PREFS = "centpilot_widget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    static void updateAll(Context context) {
        AppWidgetManager m = AppWidgetManager.getInstance(context);
        int[] ids = m.getAppWidgetIds(new ComponentName(context, CentPilotWidget.class));
        for (int id : ids) m.updateAppWidget(id, build(context));
    }

    static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.cp_widget);
        String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "");
        try {
            JSONObject d = new JSONObject(raw);
            v.setTextViewText(R.id.cp_title, d.optString("title", "Pro Tag bis Monatsende"));
            v.setTextViewText(R.id.cp_value, d.optString("value", "–"));
            v.setTextViewText(R.id.cp_status, d.optString("status", ""));
            v.setTextViewText(R.id.cp_sub, d.optString("sub", ""));
            String light = d.optString("light", "");
            int col = "red".equals(light) ? Color.parseColor("#D93025") : "yellow".equals(light) ? Color.parseColor("#E0A400") : "green".equals(light) ? Color.parseColor("#1FA855") : Color.parseColor("#5d6b7c");
            v.setTextColor(R.id.cp_dot, col);
            long at = d.optLong("at", 0);
            v.setTextViewText(R.id.cp_at, at > 0 ? "Stand: " + when(at) : "");
        } catch (Exception e) {
            v.setTextViewText(R.id.cp_title, "CentPilot");
            v.setTextViewText(R.id.cp_value, "–");
            v.setTextViewText(R.id.cp_status, "");
            v.setTextViewText(R.id.cp_sub, "App einmal öffnen, dann erscheint hier dein Tagesbudget.");
            v.setTextViewText(R.id.cp_at, "");
            v.setTextColor(R.id.cp_dot, Color.parseColor("#5d6b7c"));
        }
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.cp_root, pi);
        return v;
    }

    static String when(long ms) {
        Date d = new Date(ms);
        SimpleDateFormat day = new SimpleDateFormat("yyyyMMdd", Locale.GERMANY);
        String time = new SimpleDateFormat("HH:mm", Locale.GERMANY).format(d);
        if (day.format(d).equals(day.format(new Date()))) return "heute " + time;
        return new SimpleDateFormat("dd.MM.", Locale.GERMANY).format(d) + " " + time;
    }
}
