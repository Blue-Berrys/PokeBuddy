package io.github.blueberrys.herdpocket

import android.content.Context
import android.system.Os
import android.util.Log
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/** Runs Node on its own thread, once per process, and routes its messages. */
object NodeRuntime {
    private const val TAG = "HerdPocket"
    private lateinit var context: Context
    private lateinit var gate: SafetyGate

    /** Receives what the page may show. Nothing else reaches the web view. */
    @Volatile var onUiEvent: ((JSONObject) -> Unit)? = null

    fun start(app: Context) {
        context = app
        System.loadLibrary("node")
        System.loadLibrary("herdpocket")
        val tools = JSONArray(asset("runtime/tools.json").decodeToString())
        gate = SafetyGate(app, tools, listOf(AlarmModule()))
        val script = File(app.filesDir, "main.cjs").apply { writeBytes(asset("runtime/main.cjs")) }
        Os.setenv("TMPDIR", app.cacheDir.path, true)
        Os.setenv("HOME", app.filesDir.path, true)
        val run = Runnable {
            val code = startNode(arrayOf("node", script.path, app.filesDir.path))
            Log.e(TAG, "Node ended with $code")
        }
        // V8 expects more stack than a Java thread has by default.
        Thread(null, run, "node", 8L * 1024 * 1024).start()
    }

    /** A command from the page. The page cannot send any other kind of message. */
    fun command(command: JSONObject) = send(JSONObject().put("type", "command").put("command", command))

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
            "prepare" -> gate.prepare(id, message.getString("tool"), message.getJSONObject("input"), reply)
            "run" -> gate.run(id, reply)
            "service" -> TurnService.set(context, message.getBoolean("on"))
            "ui" -> {
                val event = message.getJSONObject("event")
                Log.i(TAG, event.toString())
                onUiEvent?.invoke(event)
            }
        }
    }

    @JvmStatic private external fun startNode(arguments: Array<String>): Int

    @JvmStatic private external fun sendToNode(message: ByteArray)
}
