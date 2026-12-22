package io.github.blueberrys.pokebuddy

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import org.json.JSONObject

class AlarmModule : CapabilityModule {
    override val tool = "alarm.set"

    override fun question(context: Context, input: JSONObject): String {
        val (hour, minute) = time(input)
        val label = input.optString("label")
        return context.getString(R.string.alarm_question, "%02d:%02d".format(hour, minute)) + if (label.isEmpty()) "" else "\n$label"
    }

    override fun run(context: Context, input: JSONObject): String {
        val (hour, minute) = time(input)
        val intent = Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, hour)
            .putExtra(AlarmClock.EXTRA_MINUTES, minute)
            .putExtra(AlarmClock.EXTRA_MESSAGE, input.optString("label"))
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        return "The clock app was asked to set %02d:%02d".format(hour, minute)
    }

    private fun time(input: JSONObject): Pair<Int, Int> {
        val match = Regex("([01][0-9]|2[0-3]):([0-5][0-9])").matchEntire(input.optString("time"))
        requireNotNull(match) { "time must be HH:mm" }
        return match.groupValues[1].toInt() to match.groupValues[2].toInt()
    }
}
