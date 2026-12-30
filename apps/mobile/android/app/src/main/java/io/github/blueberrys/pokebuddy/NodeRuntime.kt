package io.github.blueberrys.pokebuddy

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.Settings
import android.system.Os
import android.util.Log
import java.io.File
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import org.json.JSONArray
import org.json.JSONObject

/** Runs Node on its own thread, once per process, and routes its messages. */
object NodeRuntime {
    private const val TAG = "PokeBuddy"

    /** One for each declaration in packages/tools/phone. */
    private val MODULES =
        listOf(AlarmModule(), CalendarListModule(), CalendarCreateModule(), ClipboardModule(), NotifyModule(), MapModule())

    private lateinit var context: Context
    private lateinit var gate: SafetyGate
    private lateinit var keys: KeyVault
    private lateinit var approvals: Approvals

    /** The keys that prove to the owner's other devices who this phone is. */
    private lateinit var secrets: SealedStore

    /** Who waits until an entry or a message is saved, by its id. */
    private val recording = ConcurrentHashMap<String, (ok: Boolean, text: String) -> Unit>()

    /** Receives what the page may show. Nothing else reaches the web view. */
    @Volatile var onUiEvent: ((JSONObject) -> Unit)? = null

    fun start(app: Context) {
        context = app
        System.loadLibrary("node")
        System.loadLibrary("pokebuddy")
        val tools = JSONArray(asset("runtime/tools.json").decodeToString())
        gate = SafetyGate(app, tools, MODULES)
        keys = KeyVault(app)
        approvals = Approvals(app)
        secrets = SealedStore(app, "secrets", "device-keys")
        val script = File(app.filesDir, "main.cjs").apply { writeBytes(asset("runtime/main.cjs")) }
        Os.setenv("HOME", app.filesDir.path, true)
        Os.setenv("TZ", TimeZone.getDefault().id, true)
        val run = Runnable {
            val code = startNode(arrayOf("node", script.path, app.filesDir.path, app.cacheDir.path))
            Log.e(TAG, "Node ended with $code")
        }
        // V8 expects more stack than a Java thread has by default.
        Thread(null, run, "node", 8L * 1024 * 1024).start()
    }

    /** A command from the page. The page cannot send any other kind of message. */
    fun command(command: JSONObject) = send(JSONObject().put("type", "command").put("command", command))

    /** An entry from a widget. Node may still be starting; then it answers later. */
    fun record(id: String, tracker: String, at: Long, values: JSONObject, done: (ok: Boolean, text: String) -> Unit) {
        recording[id] = done
        send(JSONObject().put("type", "record").put("id", id).put("trackerId", tracker).put("at", at).put("values", values))
    }

    /** A text message or a notification. Node may still be starting; then `done` runs later. */
    fun message(message: JSONObject, done: () -> Unit) {
        val id = UUID.randomUUID().toString()
        recording[id] = { _, _ -> done() }
        send(message.put("type", "message").put("id", id))
    }

    /** "due" or "snooze". Node may still be starting; then `done` runs later. */
    fun schedule(event: String, schedule: String, done: () -> Unit) {
        val id = UUID.randomUUID().toString()
        recording[id] = { _, _ -> done() }
        send(JSONObject().put("type", "schedule").put("id", id).put("event", event).put("schedule", schedule))
    }

    private fun onMain(reply: (ok: Boolean, text: String) -> Unit, work: () -> Unit) {
        Handler(Looper.getMainLooper()).post {
            try {
                work()
                reply(true, "")
            } catch (error: Exception) {
                reply(false, error.message ?: error.javaClass.simpleName)
            }
        }
    }

    private fun send(message: JSONObject) = sendToNode(message.toString().encodeToByteArray())

    private fun asset(name: String) = context.assets.open(name).use { it.readBytes() }

    @JvmStatic
    @Suppress("unused") // Called from host.cpp on the Node thread.
    private fun onNodeMessage(bytes: ByteArray) {
        val message = JSONObject(bytes.decodeToString())
        val id = message.optString("id")
        val reply = { ok: Boolean, text: String ->
            send(JSONObject().put("type", "reply").put("id", id).put("ok", ok).put("text", text))
        }
        when (message.getString("type")) {
            "prepare" -> gate.prepare(
                id, message.getString("tool"), message.getJSONObject("input"), message.optString("question"), reply,
            )
            "run" -> gate.run(id, reply)
            "tools" -> gate.tools(reply)
            "tool.mode" -> gate.setMode(message.getString("tool"), message.getString("mode"), reply)
            "permissions.open" -> gate.openPermissions(reply)
            "key.get" -> try {
                reply(true, keys.get(message.getString("origin")))
            } catch (error: Exception) {
                reply(false, "The saved key cannot be read. Enter it again. ($error)")
            }
            "key.edit" -> keys.edit(message.getString("origin"), reply)
            "key.remove" -> try {
                keys.remove(message.getString("origin"))
                reply(true, "")
            } catch (error: Exception) {
                reply(false, error.toString())
            }
            "secret.get" -> try {
                reply(true, secrets.get("devices"))
            } catch (error: Exception) {
                reply(false, error.toString())
            }
            "secret.set" -> try {
                secrets.set("devices", message.getString("value"))
                reply(true, "")
            } catch (error: Exception) {
                reply(false, error.toString())
            }
            "approval.can" -> approvals.can(reply)
            "approval.key" -> approvals.makeKey(message.getString("computer"), reply)
            "approval.digits" -> approvals.showDigits(
                message.getString("herd"), message.getString("computer"), message.getString("phone"),
                message.getString("name"), message.getString("random"), reply,
            )
            "approval.ask" -> approvals.ask(
                ApprovalRequest(
                    message.getString("herd"), message.getString("computer"), message.getString("phone"),
                    message.getString("item"), message.getString("request"), message.getLong("until"),
                ),
                message.getString("text"), reply,
            )
            "approval.end" -> approvals.end(reply)
            "approval.keep" -> {
                val list = message.getJSONArray("computers")
                approvals.keepOnly((0 until list.length()).map(list::getString).toSet(), reply)
            }
            "device.name" -> reply(true, Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL)
            "update.install" -> onMain(reply) { AppInstaller.install(context) }
            "result.open" -> onMain(reply) {
                when (message.getString("kind")) {
                    "event" -> MadeEvents.open(context, message.getString("result"))
                    "alarm" -> context.startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }
            }
            "event.undo" -> onMain(reply) { MadeEvents.undo(context, message.getString("event")) }
            "wake" -> ScheduleReceiver.wake(context, if (message.isNull("at")) null else message.getLong("at"))
            "notice" -> try {
                Notices.show(context, id, message.getString("title"), message.getString("text"), message.getBoolean("reminder"))
            } catch (error: IllegalStateException) {
                // The owner turned notifications off. A report is in the chat all the same.
                Log.w(TAG, "No notification", error)
            }
            "answered" -> Notices.answered(context, message)
            "recorded" -> recording.remove(id)?.invoke(message.getBoolean("ok"), message.getString("text"))
            "widgets" -> TrackerWidget.show(context, message.getJSONArray("trackers"))
            "widget.pin" -> Handler(Looper.getMainLooper()).post { TrackerWidget.pin(context, message.getString("tracker")) }
            "sources" -> reply(true, MessageSources.state(context).toString())
            "source.set" -> gate.setSource(message.getString("source"), message.getBoolean("on"), reply)
            "source.apps" -> MessageSources.setApps(context, message.getJSONArray("apps"))
            "messages" -> try {
                reply(true, MessageSources.messages(context, message.getString("source"), message.getLong("since"), message.optString("app")).toString())
            } catch (error: Exception) {
                reply(false, error.message ?: error.javaClass.simpleName)
            }
            "service" -> TurnService.set(context, message.getBoolean("on"))
            "ui" -> {
                val event = message.getJSONObject("event")
                // Only the kind: events hold the owner's words.
                Log.d(TAG, "event ${event.getString("type")}")
                onUiEvent?.invoke(event)
            }
        }
    }

    @JvmStatic private external fun startNode(arguments: Array<String>): Int

    @JvmStatic private external fun sendToNode(message: ByteArray)
}
