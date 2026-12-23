package io.github.blueberrys.pokebuddy

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject

/** The notifications of the Herder: its own, reminders, reports, and answers the owner did not wait for. */
object Notices {
    private const val HERDER = "herder"
    private const val REMINDERS = "reminders"
    private const val ANSWER = "answer"

    /** The clock covers the app for a moment when it sets an alarm. That is not leaving. */
    private const val AWAY_MS = 3_000L

    /** Whether to ask for the permission when the owner is back: "" (never needed), "ask" or "asked". */
    private const val PERMISSION = "permission"

    /** Throws when the owner would not see it. A later one with the same tag takes the place of the first. */
    fun show(context: Context, tag: String, title: String, text: String, reminder: Boolean = false) {
        val manager = manager(context)
        val channel = if (reminder) REMINDERS else HERDER
        val name = context.getString(if (reminder) R.string.reminder_channel else R.string.herder_channel)
        val importance = if (reminder) NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_DEFAULT
        manager.createNotificationChannel(NotificationChannel(channel, name, importance))
        val blocked = manager.getNotificationChannel(channel).importance == NotificationManager.IMPORTANCE_NONE
        check(manager.areNotificationsEnabled() && !blocked) { "The owner turned notifications off in the system settings" }
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
        if (reminder) {
            notification.setCategory(Notification.CATEGORY_REMINDER)
            for ((action, label) in listOf(ScheduleReceiver.DONE to R.string.reminder_done, ScheduleReceiver.LATER to R.string.reminder_later)) {
                val intent = ScheduleReceiver.button(context, action, tag)
                notification.addAction(Notification.Action.Builder(null, context.getString(label), intent).build())
            }
        }
        // The tag keeps it apart from the notification of TurnService.
        manager.notify(tag, 1, notification.build())
    }

    fun hide(context: Context, tag: String) = manager(context).cancel(tag, 1)

    /** The Herder has finished. */
    fun answered(context: Context, message: JSONObject) {
        Handler(Looper.getMainLooper()).postDelayed({ if (MainActivity.visible == null) tell(context, message) }, AWAY_MS)
    }

    private fun tell(context: Context, message: JSONObject) {
        val title = context.getString(if (message.getBoolean("ok")) R.string.answered else R.string.not_answered)
        try {
            show(context, ANSWER, title, message.getString("text"))
        } catch (_: IllegalStateException) {
            // Now the owner knows what the permission is good for, so this is the time to ask, and only once.
            val choices = choices(context)
            if (!choices.contains(PERMISSION)) choices.edit().putString(PERMISSION, "ask").apply()
        }
    }

    /** The owner sees the app. */
    fun onScreen(activity: MainActivity) {
        hide(activity, ANSWER)
        val choices = choices(activity)
        if (choices.getString(PERMISSION, "") != "ask" || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        choices.edit().putString(PERMISSION, "asked").apply()
        activity.askPermissions(listOf(Manifest.permission.POST_NOTIFICATIONS)) {}
    }

    private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

    private fun choices(context: Context) = context.getSharedPreferences("notices", Context.MODE_PRIVATE)
}
