package io.github.blueberrys.pokebuddy

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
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

class CalendarListModule : CapabilityModule {
    override val tool = "calendar.list"

    override fun question(context: Context, input: JSONObject): String {
        val (from, to) = span(input, "from", "to")
        return "${from.format(SHOWN)} – ${to.format(SHOWN)}"
    }

    override fun run(context: Context, input: JSONObject): String {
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
        return if (events.length() == 0) "No events" else events.toString()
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

    override fun run(context: Context, input: JSONObject): String {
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
        checkNotNull(context.contentResolver.insert(Events.CONTENT_URI, values)) { "The calendar did not save the event" }
        return "Added to the calendar \"$name\""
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
