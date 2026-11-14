package com.og.library;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Home-screen widget mirroring the active "now playing" title. */
public class NowPlayingWidgetProvider extends AppWidgetProvider {
    static final String ACTION_REFRESH = "com.og.library.widget.REFRESH";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        render(context, manager, appWidgetIds);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, NowPlayingWidgetProvider.class));
            render(context, manager, ids);
        }
    }

    private void render(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        String title = MediaSessionHolder.getCurrentTitle();
        for (int id : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.og_widget);
            views.setTextViewText(R.id.widget_title, title == null || title.isEmpty() ? "Nothing playing" : title);
            Intent open = new Intent(context, MainActivity.class);
            PendingIntent pending = PendingIntent.getActivity(
                context,
                0,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_root, pending);
            manager.updateAppWidget(id, views);
        }
    }

    static void refresh(Context context) {
        context.sendBroadcast(new Intent(context, NowPlayingWidgetProvider.class).setAction(ACTION_REFRESH));
    }
}