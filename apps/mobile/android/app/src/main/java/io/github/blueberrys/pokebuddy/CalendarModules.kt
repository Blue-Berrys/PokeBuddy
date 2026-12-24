package io.github.blueberrys.pokebuddy

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.provider.CalendarContract
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import org.json.JSONArray
import org.json.JSONObject

private val SHOWN = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")

private fun JSONObject.time(name: String): LocalDateTime = LocalDateTime.parse(getString(name))

private fun LocalDateTime.millis() = atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()

/** Both ends of a span; throws IllegalArgumentException when they are not in order. */
private fun span(input: JSONObject, from: String, to: String): Pair<LocalDateTime, LocalDateTime> {
    val start = input.time(from)
    val end = input.time(to)
    require(start < end) { "$to must be after $from" }
    return start to end
}

/** What the owner can do with an event the Herder made. */
object MadeEvents {
    private const val IDS = "ids"

    private fun saved(context: Context) = context.getSharedPreferences("events", Context.MODE_PRIVATE)

    private fun ids(context: Context): Set<String> = saved(context).getStringSet(IDS, null) ?: emptySet()

    fun add(context: Context, id: String) = saved(context).edit().putStringSet(IDS, ids(context) + id).apply()

    fun open(context: Context, id: String) {
        val uri = ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong())
        val view = context.contentResolver.query(uri, arrayOf(Events.DTSTART, Events.DTEND), "${Events.DELETED} = 0", null, null)?.use {
            if (!it.moveToFirst()) return@use null
            // Some calendar apps show nothing without the times.
            Intent(Intent.ACTION_VIEW, uri)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, it.getLong(0))
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, it.getLong(1))
        }
        context.startActivity(checkNotNull(view) { "日历里已经没有这个日程" }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** The page asks for it, so it can only name events the Herder made. */
    fun undo(context: Context, id: String) {
        require(id in ids(context)) { "只能撤销主管新建的日程" }
        // Nothing to delete means the owner already did.
        context.contentResolver.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id.toLong()), null, null)
        saved(context).edit().putStringSet(IDS, ids(context) - id).apply()
    }
}

class CalendarListModule : CapabilityModule {
    override val tool = "calendar.list"

    override fun question(context: Context, input: JSONObject): String {
        val (from, to) = span(input, "from", "to")
        return "${from.format(SHOWN)} – ${to.format(SHOWN)}"
    }

    override fun run(context: Context, input: JSONObject): Done {
        val (from, to) = span(input, "from", "to")
        val uri = Instances.CONTENT_URI.buildUpon().let {
            ContentUris.appendId(it, from.millis())
            ContentUris.appendId(it, to.millis())
            it.build()
        }
        val columns = arrayOf(Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.EVENT_LOCATION)
        val events = JSONArray()
        context.contentResolver.query(uri, columns, "${Instances.VISIBLE} = 1", null, "${Instances.BEGIN} ASC")?.use {
            while (it.moveToNext() && events.length() < LIMIT) {
                val allDay = it.getInt(3) == 1
                // All-day events are stored in UTC, and end at the start of the next day.
                val zone = if (allDay) ZoneOffset.UTC else ZoneId.systemDefault()
                val time = { millis: Long -> Instant.ofEpochMilli(millis).atZone(zone).toLocalDateTime() }
                val event = JSONObject().put("title", it.getString(0) ?: "")
                if (allDay) {
                    event.put("firstDay", time(it.getLong(1)).toLocalDate()).put("lastDay", time(it.getLong(2) - 1).toLocalDate())
                } else {
                    event.put("start", time(it.getLong(1)).format(SHOWN)).put("end", time(it.getLong(2)).format(SHOWN))
                }
                val location = it.getString(4)
                if (!location.isNullOrEmpty()) event.put("location", location)
                events.put(event)
            }
        } ?: error("The calendar did not answer")
        return Done(if (events.length() == 0) "No events" else events.toString())
    }

    private companion object {
        const val LIMIT = 50
    }
}

class CalendarCreateModule : CapabilityModule {
    override val tool = "calendar.create"

    override fun question(context: Context, input: JSONObject): String {
        val (start, end) = span(input, "start", "end")
        val lines = listOf(input.getString("title"), "${start.format(SHOWN)} – ${end.format(SHOWN)}", input.optString("location"))
        return lines.filter { it.isNotEmpty() }.joinToString("\n")
    }

    override fun run(context: Context, input: JSONObject): Done {
        val (start, end) = span(input, "start", "end")
        val (calendar, name) = requireNotNull(calendar(context)) { "This phone has no calendar that can be written to" }
        val values = ContentValues().apply {
            put(Events.CALENDAR_ID, calendar)
            put(Events.TITLE, input.getString("title"))
            put(Events.DTSTART, start.millis())
            put(Events.DTEND, end.millis())
            put(Events.EVENT_TIMEZONE, ZoneId.systemDefault().id)
            if (input.has("location")) put(Events.EVENT_LOCATION, input.getString("location"))
        }
        val event = checkNotNull(context.contentResolver.insert(Events.CONTENT_URI, values)) { "The calendar did not save the event" }
        val id = ContentUris.parseId(event).toString()
        MadeEvents.add(context, id)
        return Done("Added to the calendar \"$name\"", "event", id)
    }

    /** The main calendar, or else the first one that can be written to. */
    private fun calendar(context: Context): Pair<Long, String>? {
        val columns = arrayOf(Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME)
        val writable = "${Calendars.VISIBLE} = 1 AND ${Calendars.CALENDAR_ACCESS_LEVEL} >= ${Calendars.CAL_ACCESS_CONTRIBUTOR}"
        val order = "${Calendars.IS_PRIMARY} DESC, ${Calendars._ID} ASC"
        return context.contentResolver.query(Calendars.CONTENT_URI, columns, writable, null, order)?.use {
            if (it.moveToFirst()) it.getLong(0) to (it.getString(1) ?: "") else null
        }
    }
}
