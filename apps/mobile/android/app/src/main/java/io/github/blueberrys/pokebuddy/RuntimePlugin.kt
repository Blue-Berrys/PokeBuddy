package io.github.blueberrys.pokebuddy

import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlin.concurrent.thread
import org.json.JSONArray

/** The page's only way to the runtime: commands in, events out. */
@CapacitorPlugin(name = "Runtime")
class RuntimePlugin : Plugin() {
    override fun load() {
        passInsets()
        NodeRuntime.onUiEvent = { notifyListeners("event", JSObject(it.toString())) }
    }

    /**
     * Capacitor calls it when a page starts to load, but sometimes only after the page has added its listeners.
     * Then no event arrives and the page waits forever. This app loads its page once, so nothing has to go.
     */
    override fun removeAllListeners() = Unit

    /** The page draws under the system bars, in every version of the web view. Only the keyboard makes it smaller. */
    private fun passInsets() {
        val bars = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        val keyboard = WindowInsetsCompat.Type.ime()
        ViewCompat.setOnApplyWindowInsetsListener(activity.window.decorView) { view, insets ->
            val edge = insets.getInsets(bars)
            val typing = insets.isVisible(keyboard)
            view.setPadding(0, 0, 0, if (typing) insets.getInsets(keyboard).bottom else 0)
            val density = view.resources.displayMetrics.density
            val sizes = JSObject()
                .put("top", edge.top / density)
                .put("right", edge.right / density)
                .put("bottom", if (typing) 0 else edge.bottom / density)
                .put("left", edge.left / density)
            notifyListeners("insets", sizes, true)
            // Newer web views would add them a second time.
            WindowInsetsCompat.Builder(insets).setInsets(bars, Insets.NONE).setInsets(keyboard, Insets.NONE).build()
        }
    }

    /** Capacitor also calls it with the intent that started the app. */
    override fun handleOnNewIntent(intent: Intent) = open(intent)

    /** A widget was tapped, a link to pair was opened, or another app shares something. The event waits until the page listens. */
    private fun open(intent: Intent) {
        if (intent.action == Intent.ACTION_VIEW) {
            notifyListeners("pair", JSObject().put("link", intent.dataString ?: ""), true)
            return
        }
        if (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE) {
            val words = listOf(Intent.EXTRA_SUBJECT, Intent.EXTRA_TEXT).mapNotNull { intent.getCharSequenceExtra(it)?.toString()?.trim() }
            return receive(Pictures.shared(context, intent), words.filter { it.isNotEmpty() }.distinct().joinToString("\n").take(MOST_WORDS))
        }
        val tracker = intent.getStringExtra(TrackerWidget.TRACKER) ?: return
        notifyListeners("tracker", JSObject().put("id", tracker), true)
    }

    /** The page puts it into the message field. Only the owner sends it. */
    private fun receive(uris: List<Uri>, text: String) {
        if (uris.isEmpty() && text.isEmpty()) return
        thread {
            val saved = JSONArray()
            var problem = if (uris.size > Pictures.MOST) "many" else ""
            for (uri in uris.take(Pictures.MOST)) {
                try {
                    saved.put(Pictures.save(context, uri))
                } catch (error: Exception) {
                    Log.w("PokeBuddy", "A picture cannot be read: ${error.javaClass.simpleName}")
                    problem = "unreadable"
                }
            }
            val event = JSObject().put("text", text).put("pictures", saved).put("problem", problem)
            activity.runOnUiThread { notifyListeners("shared", event, true) }
        }
    }

    @PluginMethod
    fun pick(call: PluginCall) {
        activity.runOnUiThread { (activity as MainActivity).pickPictures { receive(it, "") } }
        call.resolve()
    }

    @PluginMethod
    fun paste(call: PluginCall) {
        activity.runOnUiThread { receive(Pictures.copied(context), "") }
        call.resolve()
    }

    @PluginMethod
    fun background(call: PluginCall) = call.resolve(Background.state(context))

    /** Answers with the new state when the owner is back. */
    @PluginMethod
    fun openBackground(call: PluginCall) {
        val page = call.getString("page") ?: return call.reject("page is missing")
        activity.runOnUiThread {
            try {
                Background.open(activity as MainActivity, page) { background(call) }
            } catch (error: Exception) {
                call.reject(error.message ?: error.javaClass.simpleName)
            }
        }
    }

    @PluginMethod
    fun send(call: PluginCall) {
        val command = call.getObject("command") ?: return call.reject("command is missing")
        NodeRuntime.command(command)
        call.resolve()
    }

    private companion object {
        /** A whole article is better shared as its link. */
        const val MOST_WORDS = 10_000
    }
}
