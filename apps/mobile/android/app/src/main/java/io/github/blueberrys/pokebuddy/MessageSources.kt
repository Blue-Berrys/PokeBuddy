package io.github.blueberrys.pokebuddy

import android.Manifest
import android.app.Notification
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Text messages and notifications for the watches in Node (docs/adr/0017-messages-fill-trackers.md).
 * Both are off until the owner turns them on in the safety gate. A message with a code never leaves this file.
 */
object MessageSources {
    const val SMS = "sms"
    const val NOTIFICATION = "notification"
    val SMS_PERMISSIONS = listOf(Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS)

    private const val APPS = "apps"
    private const val LIMIT = 1_000
    private const val NAMES = "验证码|校验码|动态码|动态密码|随机码|授权码|确认码|激活码|短信口令|verification code|security code|passcode|one-time|\\botp\\b|\\bcode\\b"

    /** The name of a code and the code itself in one sentence, in either order. */
    private val CODE = Regex("(?:$NAMES)[^\\d。；;]{0,16}\\d{4,8}(?!\\d)|(?<!\\d)\\d{4,8}[^\\d。；;,，]{0,12}(?:$NAMES)", RegexOption.IGNORE_CASE)

    fun hasCode(text: String) = CODE.containsMatchIn(text)

    private fun saved(context: Context) = context.getSharedPreferences("sources", Context.MODE_PRIVATE)

    fun isOn(context: Context, source: String) = saved(context).getBoolean(source, false)

    fun setOn(context: Context, source: String, on: Boolean) = saved(context).edit().putBoolean(source, on).apply()

    fun isAllowed(context: Context, source: String): Boolean {
        if (source == SMS) return SMS_PERMISSIONS.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        val listeners = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
        val own = ComponentName(context, NotificationSource::class.java)
        return listeners.split(':').any { ComponentName.unflattenFromString(it) == own }
    }

    fun state(context: Context): JSONObject {
        val state = JSONObject()
        for (source in listOf(SMS, NOTIFICATION)) {
            val last = saved(context).getLong("$source.last", 0)
            state.put(source, JSONObject().put("on", isOn(context, source)).put("allowed", isAllowed(context, source)).put("last", last))
        }
        return state
    }

    /** The apps the watches name. Notifications of all others stay here. */
    fun setApps(context: Context, apps: JSONArray) {
        val names = (0 until apps.length()).map(apps::getString).toSet()
        if (names == apps(context)) return
        saved(context).edit().putStringSet(APPS, names).apply()
    }

    fun apps(context: Context): Set<String> = saved(context).getStringSet(APPS, null).orEmpty()

    /** `done` runs when Node has saved what it needs, or at once when the message is not for it. */
    fun receive(context: Context, message: JSONObject, done: () -> Unit) {
        val source = message.getString("source")
        // Only the time, so that the owner sees whether anything arrives at all.
        saved(context).edit().putLong("$source.last", System.currentTimeMillis()).apply()
        if (hasCode(message.getString("text"))) return done()
        NodeRuntime.message(message, done)
    }

    fun message(source: String, from: String, text: String, at: Long): JSONObject =
        JSONObject().put("source", source).put("from", from).put("text", text).put("at", at)

    /** What is on the phone now, newest first. Throws while the source is off. Notifications are of one app only. */
    fun messages(context: Context, source: String, since: Long, app: String): JSONArray {
        check(isOn(context, source) && isAllowed(context, source)) { "The owner has not turned this source on" }
        val list = if (source == SMS) inbox(context, since) else NotificationSource.shown(app)
        return JSONArray(list.filter { !hasCode(it.getString("text")) })
    }

    private fun inbox(context: Context, since: Long): List<JSONObject> {
        val columns = arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.DATE_SENT)
        val messages = mutableListOf<JSONObject>()
        context.contentResolver.query(
            Telephony.Sms.Inbox.CONTENT_URI, columns, "${Telephony.Sms.DATE} >= ?", arrayOf(since.toString()), "${Telephony.Sms.DATE} DESC",
        )?.use {
            while (it.moveToNext() && messages.size < LIMIT) {
                // The time the network gave it, which SmsSource sends as well.
                val at = it.getLong(3).takeIf { sent -> sent > 0 } ?: it.getLong(2)
                messages += message(SMS, it.getString(0) ?: "", it.getString(1) ?: "", at)
            }
        } ?: error("The text messages cannot be read")
        return messages
    }
}

/** Runs for each text message, also when the app is not running. */
class SmsSource : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION || !MessageSources.isOn(context, MessageSources.SMS)) return
        // A long message comes in parts.
        val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.filterNotNull().orEmpty()
        val first = parts.firstOrNull() ?: return
        val text = parts.joinToString("") { it.messageBody ?: "" }
        val message = MessageSources.message(MessageSources.SMS, first.displayOriginatingAddress ?: "", text, first.timestampMillis)
        val pending = goAsync()
        val main = Handler(Looper.getMainLooper())
        var finished = false
        val finish = {
            if (!finished) {
                finished = true
                pending.finish()
            }
        }
        // The system allows 10 seconds. What is late is found in the inbox at the next start.
        main.postDelayed(finish, 9_000)
        MessageSources.receive(context, message) { main.post(finish) }
    }
}

/** The system runs it while the owner gives access to notifications. */
class NotificationSource : NotificationListenerService() {
    override fun onListenerConnected() {
        connected = this
        // Those that arrived while the app was not running.
        for (notification in active()) pass(notification)
    }

    override fun onListenerDisconnected() {
        connected = null
        // Some phones end it to save power.
        requestRebind(ComponentName(this, NotificationSource::class.java))
    }

    override fun onDestroy() {
        connected = null
        super.onDestroy()
    }

    override fun onNotificationPosted(notification: StatusBarNotification) = pass(notification)

    private fun pass(notification: StatusBarNotification) {
        if (!MessageSources.isOn(this, MessageSources.NOTIFICATION)) return
        if (notification.packageName !in MessageSources.apps(this)) return
        read(notification)?.let { MessageSources.receive(this, it) {} }
    }

    private fun active(): List<StatusBarNotification> = try {
        activeNotifications?.filterNotNull().orEmpty()
    } catch (_: SecurityException) {
        // The owner has just taken the access away.
        emptyList()
    }

    private fun read(notification: StatusBarNotification): JSONObject? {
        val content = notification.notification
        // A summary repeats the others.
        if (notification.packageName == packageName || content.flags and Notification.FLAG_GROUP_SUMMARY != 0) return null
        val words = { key: String -> content.extras.getCharSequence(key)?.toString().orEmpty() }
        val text = listOf(words(Notification.EXTRA_TITLE), words(Notification.EXTRA_BIG_TEXT).ifEmpty { words(Notification.EXTRA_TEXT) })
            .filter { it.isNotBlank() }
            .joinToString("\n")
        if (text.isEmpty()) return null
        return MessageSources.message(MessageSources.NOTIFICATION, notification.packageName, text, notification.postTime)
    }

    companion object {
        @Volatile private var connected: NotificationSource? = null

        fun shown(app: String): List<JSONObject> {
            val source = checkNotNull(connected) { "Notifications are not connected yet. Try again in a moment" }
            return source.active().filter { it.packageName == app }.sortedByDescending { it.postTime }.mapNotNull(source::read)
        }
    }
}
