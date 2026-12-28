package de.centpilot.dev;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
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
        for (int id : ids) manager.updateAppWidget(id, build(context, id));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, id));
    }

    static void updateAll(Context context) {
        AppWidgetManager m = AppWidgetManager.getInstance(context);
        int[] ids = m.getAppWidgetIds(new ComponentName(context, CentPilotWidget.class));
        for (int id : ids) m.updateAppWidget(id, build(context, id));
    }

    static RemoteViews build(Context context, int id) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.cp_widget);
        Bundle opts = AppWidgetManager.getInstance(context).getAppWidgetOptions(id);
        boolean roomy = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110) >= 180 && opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) >= 120;
        v.setViewVisibility(R.id.cp_plan, View.GONE);
        String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "");
        try {
            JSONObject d = new JSONObject(raw);
            long at = d.optLong("at", 0);
            boolean stale = at <= 0 || at > System.currentTimeMillis() + 300000 || !sameDay(at);
            String plan = d.optString("plan", "");
            v.setTextViewText(R.id.cp_title, stale ? "Stand veraltet" : d.optString("title", "Pro Tag bis Monatsende"));
            v.setTextViewText(R.id.cp_value, stale ? "\u2013" : d.optString("value", "\u2013"));
            v.setTextViewText(R.id.cp_status, stale ? "App \u00f6ffnen" : d.optString("status", ""));
            v.setTextViewText(R.id.cp_sub, stale ? "Daten aktualisieren" : !roomy && !plan.isEmpty() ? plan : d.optString("sub", ""));
            if (!stale && roomy && !plan.isEmpty()) {
                v.setTextViewText(R.id.cp_plan, plan);
                v.setViewVisibility(R.id.cp_plan, View.VISIBLE);
            }
            String light = stale ? "" : d.optString("light", "");
            int col = "red".equals(light) ? Color.parseColor("#D93025") : "yellow".equals(light) ? Color.parseColor("#E0A400") : "green".equals(light) ? Color.parseColor("#1FA855") : Color.parseColor("#5d6b7c");
            v.setTextColor(R.id.cp_dot, col);
            v.setTextViewText(R.id.cp_at, at > 0 ? "Stand: " + when(at) : "");
        } catch (Exception e) {
            v.setTextViewText(R.id.cp_title, "CentPilot");
            v.setTextViewText(R.id.cp_value, "–");
            v.setTextViewText(R.id.cp_status, "");
            v.setTextViewText(R.id.cp_sub, "App einmal öffnen, dann erscheinen Budget und Planung.");
            v.setTextViewText(R.id.cp_at, "");
            v.setTextColor(R.id.cp_dot, Color.parseColor("#5d6b7c"));
        }
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.cp_root, pi);
        return v;
    }

    static boolean sameDay(long ms) {
        SimpleDateFormat day = new SimpleDateFormat("yyyyMMdd", Locale.GERMANY);
        return day.format(new Date(ms)).equals(day.format(new Date()));
    }

    static String when(long ms) {
        Date d = new Date(ms);
        SimpleDateFormat day = new SimpleDateFormat("yyyyMMdd", Locale.GERMANY);
        String time = new SimpleDateFormat("HH:mm", Locale.GERMANY).format(d);
        if (day.format(d).equals(day.format(new Date()))) return "heute " + time;
        return new SimpleDateFormat("dd.MM.", Locale.GERMANY).format(d) + " " + time;
    }
}
