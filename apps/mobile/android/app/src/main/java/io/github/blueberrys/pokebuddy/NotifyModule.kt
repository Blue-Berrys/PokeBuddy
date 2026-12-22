package io.github.blueberrys.pokebuddy

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONObject

class NotifyModule : CapabilityModule {
    override val tool = "notify.show"

    override fun question(context: Context, input: JSONObject): String =
        listOf(input.getString("title"), input.optString("text")).filter { it.isNotEmpty() }.joinToString("\n")

    override fun run(context: Context, input: JSONObject): String {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL, context.getString(R.string.herder_channel), NotificationManager.IMPORTANCE_DEFAULT),
        )
        val blocked = manager.getNotificationChannel(CHANNEL).importance == NotificationManager.IMPORTANCE_NONE
        check(manager.areNotificationsEnabled() && !blocked) { "The owner turned notifications off in the system settings" }
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val text = input.optString("text")
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(input.getString("title"))
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        // The tag keeps it apart from the notification of TurnService.
        manager.notify(CHANNEL, System.currentTimeMillis().toInt(), notification)
        return "The notification was shown"
    }

    private companion object {
        const val CHANNEL = "herder"
    }
}
