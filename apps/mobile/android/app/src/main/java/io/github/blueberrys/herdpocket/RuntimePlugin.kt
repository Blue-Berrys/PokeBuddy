package io.github.blueberrys.herdpocket

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** The page's only way to the runtime: commands in, events out. */
@CapacitorPlugin(name = "Runtime")
class RuntimePlugin : Plugin() {
    override fun load() {
        NodeRuntime.onUiEvent = { notifyListeners("event", JSObject(it.toString()), true) }
    }

    @PluginMethod
    fun send(call: PluginCall) {
        val command = call.getObject("command") ?: return call.reject("command is missing")
        NodeRuntime.command(command)
        call.resolve()
    }
}
