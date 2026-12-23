package io.github.blueberrys.pokebuddy

import android.content.Intent
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** The page's only way to the runtime: commands in, events out. */
@CapacitorPlugin(name = "Runtime")
class RuntimePlugin : Plugin() {
    override fun load() {
        passInsets()
        NodeRuntime.onUiEvent = { notifyListeners("event", JSObject(it.toString())) }
        // From the recent apps the system sends the old intent again.
        if (activity.intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) open(activity.intent)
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

    override fun handleOnNewIntent(intent: Intent) = open(intent)

    /** A widget was tapped, or a link to pair was opened. The event waits until the page listens. */
    private fun open(intent: Intent) {
        if (intent.action == Intent.ACTION_VIEW) {
            notifyListeners("pair", JSObject().put("link", intent.dataString ?: ""), true)
            return
        }
        val tracker = intent.getStringExtra(TrackerWidget.TRACKER) ?: return
        notifyListeners("tracker", JSObject().put("id", tracker), true)
    }

    @PluginMethod
    fun send(call: PluginCall) {
        val command = call.getObject("command") ?: return call.reject("command is missing")
        NodeRuntime.command(command)
        call.resolve()
    }
}
