package io.github.blueberrys.pokebuddy

import android.app.AlertDialog
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject

private typealias Reply = (ok: Boolean, text: String) -> Unit

/**
 * The last check before an action (docs/spec/04-security.md). The owner agrees to one exact input,
 * which stays here; Node can only name its id afterwards, and only once.
 */
class SafetyGate(private val context: Context, declarations: JSONArray, modules: List<CapabilityModule>) {
    private class Agreed(val module: CapabilityModule, val input: JSONObject)

    private val main = Handler(Looper.getMainLooper())
    private val declarations = (0 until declarations.length()).map(declarations::getJSONObject).associateBy { it.getString("name") }
    private val modules = modules.associateBy { it.tool }

    // Main thread only.
    private val agreed = HashMap<String, Agreed>()

    fun prepare(id: String, tool: String, input: JSONObject, reply: Reply) = onMain(reply) {
        val declaration = requireNotNull(declarations[tool]) { "Unknown tool" }
        val module = requireNotNull(modules[tool]) { "No module for this tool" }
        val question = module.question(context, input)
        val permissions = declaration.getJSONArray("permissions")
        for (i in 0 until permissions.length()) {
            val granted = context.checkSelfPermission(permissions.getString(i)) == PackageManager.PERMISSION_GRANTED
            require(granted) { "Missing permission ${permissions.getString(i)}" }
        }
        val agree = {
            agreed[id] = Agreed(module, input)
            reply(true, "")
        }
        // Anything but an explicit "allow" asks.
        if (declaration.optString("confirm") == "allow") agree() else ask(question, agree) { reply(false, it) }
    }

    fun run(id: String, reply: Reply) = onMain(reply) {
        val action = requireNotNull(agreed.remove(id)) { "The owner did not agree to this action" }
        reply(true, action.module.run(context, action.input))
    }

    private fun ask(question: String, yes: () -> Unit, no: (String) -> Unit) {
        val activity = requireNotNull(MainActivity.visible) { "The app is not on screen, so the owner cannot be asked" }
        var answered = false
        val once = { answer: () -> Unit ->
            if (!answered) {
                answered = true
                answer()
            }
        }
        val dialog = AlertDialog.Builder(activity)
            .setTitle(R.string.card_title)
            .setMessage(question)
            .setPositiveButton(R.string.allow) { _, _ -> once(yes) }
            .setNegativeButton(R.string.refuse) { _, _ -> once { no("The owner refused") } }
            .setOnDismissListener { once { no("The owner did not answer") } }
            .create()
        dialog.show()
        // Ignore taps while another app draws over the card.
        dialog.window?.decorView?.filterTouchesWhenObscured = true
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).filterTouchesWhenObscured = true
        main.postDelayed({ dialog.dismiss() }, 60_000)
    }

    private fun onMain(reply: Reply, block: () -> Unit) {
        main.post {
            try {
                block()
            } catch (error: Exception) {
                reply(false, error.message ?: error.javaClass.simpleName)
            }
        }
    }
}
