package io.github.blueberrys.pokebuddy

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import android.widget.Toast
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/**
 * A tracker on the home screen. It draws from the copy Node sent last, so it does not wait for Node
 * (docs/adr/0008-widgets-draw-from-a-copy.md).
 */
class TrackerWidget : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        // The launcher has placed the widget that pin() asked for.
        if (intent.action == PINNED) {
            val widget = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            val tracker = intent.getStringExtra(TRACKER) ?: return
            if (widget != AppWidgetManager.INVALID_APPWIDGET_ID) choose(context, widget, tracker)
        }
    }

    override fun onUpdate(context: Context, manager: AppWidgetManager, widgets: IntArray) {
        for (widget in widgets) draw(context, manager, widget)
    }

    override fun onDeleted(context: Context, widgets: IntArray) {
        val edit = saved(context).edit()
        for (widget in widgets) edit.remove(key(widget))
        edit.apply()
    }

    companion object {
        /** Names a tracker in an intent. */
        const val TRACKER = "tracker"
        private const val PINNED = "io.github.blueberrys.pokebuddy.PINNED"
        private const val COPY = "trackers"

        private fun saved(context: Context) = context.getSharedPreferences("widgets", Context.MODE_PRIVATE)

        private fun key(widget: Int) = "widget-$widget"

        /** Every tracker with its newest entry, as Node sent it last. */
        fun trackers(context: Context): List<JSONObject> {
            val list = JSONArray(saved(context).getString(COPY, "[]"))
            return (0 until list.length()).map(list::getJSONObject)
        }

        fun show(context: Context, trackers: JSONArray) {
            val copy = trackers.toString()
            if (saved(context).getString(COPY, null) == copy) return
            saved(context).edit().putString(COPY, copy).apply()
            val manager = AppWidgetManager.getInstance(context) ?: return
            for (widget in manager.getAppWidgetIds(ComponentName(context, TrackerWidget::class.java))) draw(context, manager, widget)
        }

        /** The owner's choice of the tracker a widget shows. */
        fun choose(context: Context, widget: Int, tracker: String) {
            saved(context).edit().putString(key(widget), tracker).apply()
            draw(context, AppWidgetManager.getInstance(context), widget)
        }

        /** Main thread. The launcher asks the owner. */
        fun pin(context: Context, tracker: String) {
            val manager = AppWidgetManager.getInstance(context)
            if (MainActivity.visible == null) return
            // Mutable, because the launcher adds the id of the widget.
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            val pinned = Intent(PINNED, Uri.fromParts("tracker", tracker, null), context, TrackerWidget::class.java).putExtra(TRACKER, tracker)
            val done = PendingIntent.getBroadcast(context, 0, pinned, PendingIntent.FLAG_UPDATE_CURRENT or mutable)
            val asked = manager != null && manager.isRequestPinAppWidgetSupported &&
                manager.requestPinAppWidget(ComponentName(context, TrackerWidget::class.java), null, done)
            if (!asked) Toast.makeText(context, R.string.widget_no_pin, Toast.LENGTH_LONG).show()
        }

        private fun draw(context: Context, manager: AppWidgetManager, widget: Int) {
            val views = RemoteViews(context.packageName, R.layout.tracker_widget)
            val chosen = saved(context).getString(key(widget), null)
            val tracker = trackers(context).find { it.getString("id") == chosen }
            views.setViewVisibility(R.id.widget_record, if (tracker == null) View.GONE else View.VISIBLE)
            if (tracker == null) {
                views.setTextViewText(R.id.widget_name, context.getString(R.string.app_name))
                views.setTextViewText(R.id.widget_value, "")
                views.setTextViewText(R.id.widget_rest, context.getString(if (chosen == null) R.string.widget_choose else R.string.widget_gone))
                views.setOnClickPendingIntent(R.id.widget, open(context, TrackerActivity.choose(context, widget)))
            } else {
                val id = tracker.getString("id")
                val latest = tracker.optJSONObject("latest")
                val values = latest?.let { values(tracker.getJSONArray("fields"), it.getJSONObject("values")) }.orEmpty()
                val time = latest?.let { SimpleDateFormat("M月d日 HH:mm", Locale.CHINA).format(Date(it.getLong("at"))) }
                views.setTextViewText(R.id.widget_name, tracker.getString("name"))
                views.setTextViewText(R.id.widget_value, values.firstOrNull()?.second ?: "")
                views.setTextViewText(
                    R.id.widget_rest,
                    if (time == null) context.getString(R.string.widget_empty)
                    else (values.drop(1).map { (name, value) -> "$name $value" } + time).joinToString(" · "),
                )
                val page = Intent(context, MainActivity::class.java)
                    .setData(Uri.fromParts("tracker", id, null))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    .putExtra(TRACKER, id)
                views.setOnClickPendingIntent(R.id.widget, open(context, page))
                views.setOnClickPendingIntent(R.id.widget_record, open(context, TrackerActivity.record(context, id)))
            }
            manager.updateAppWidget(widget, views)
        }

        /** The filled fields, in their order. */
        private fun values(fields: JSONArray, values: JSONObject): List<Pair<String, String>> =
            (0 until fields.length()).map(fields::getJSONObject).filter { values.has(it.getString("name")) }.map {
                val name = it.getString("name")
                val value = when (it.getString("type")) {
                    "check" -> if (values.getBoolean(name)) "✓" else "✗"
                    else -> values.get(name).toString()
                }
                name to if (it.has("unit")) "$value ${it.getString("unit")}" else value
            }

        private fun open(context: Context, intent: Intent) =
            PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}
