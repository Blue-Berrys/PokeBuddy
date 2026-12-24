package io.github.blueberrys.pokebuddy

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper

/**
 * Wakes the app for reminders and reports, also after a restart of the phone. Node knows what is due.
 * It also gets the buttons of a reminder.
 */
class ScheduleReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.data?.schemeSpecificPart ?: ""
        when (intent.action) {
            DONE -> Notices.hide(context, id)
            LATER -> {
                Notices.hide(context, id)
                NodeRuntime.schedule("snooze", id, untilDone())
            }
            DUE, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> NodeRuntime.schedule("due", "", untilDone())
        }
    }

    companion object {
        const val DONE = "done"
        const val LATER = "later"
        private const val DUE = "due"

        fun button(context: Context, action: String, id: String): PendingIntent = PendingIntent.getBroadcast(
            context,
            0,
            // The data keeps the buttons of two reminders apart.
            Intent(context, ScheduleReceiver::class.java).setAction(action).setData(Uri.fromParts("schedule", id, null)),
            PendingIntent.FLAG_IMMUTABLE,
        )

        /** Only the last call counts; null when nothing is planned. A time that has passed comes at once. */
        fun wake(context: Context, at: Long?) {
            val manager = context.getSystemService(AlarmManager::class.java)
            val due = PendingIntent.getBroadcast(
                context, 0, Intent(context, ScheduleReceiver::class.java).setAction(DUE), PendingIntent.FLAG_IMMUTABLE,
            )
            if (at == null) return manager.cancel(due)
            // Only an exact alarm may start the service that a report needs. Android 12 lets the owner refuse it.
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, due)
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, due)
            }
        }
    }
}

/** Keeps the app running until the result is called. The system allows 10 seconds. */
fun BroadcastReceiver.untilDone(): () -> Unit {
    val pending = goAsync()
    val main = Handler(Looper.getMainLooper())
    var finished = false
    val finish = {
        if (!finished) {
            finished = true
            pending.finish()
        }
    }
    main.postDelayed(finish, 9_000)
    return { main.post(finish) }
}
