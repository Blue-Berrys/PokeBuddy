package io.github.blueberrys.pokebuddy

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** The page's only way to the runtime: commands in, events out. */
@CapacitorPlugin(name = "Runtime")
class RuntimePlugin : Plugin() {
    override fun load() {
        NodeRuntime.onUiEvent = { notifyListeners("event", JSObject(it.toString())) }
        // From the recent apps the system sends the old intent again.
        if (activity.intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) open(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) = open(intent)

    /** A widget was tapped. The event waits until the page listens. */
    private fun open(intent: Intent) {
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
