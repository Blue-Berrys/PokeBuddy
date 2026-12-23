package io.github.blueberrys.pokebuddy

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

private typealias Reply = (ok: Boolean, text: String) -> Unit

/**
 * The last check before an action (docs/spec/04-security.md). The owner agrees to one exact input,
 * which stays here; Node can only name its id afterwards, and only once. It also keeps the owner's
 * choice for each tool, so that neither the page nor Node can turn a card off.
 */
class SafetyGate(private val context: Context, declarations: JSONArray, modules: List<CapabilityModule>) {
    private class Agreed(val module: CapabilityModule, val input: JSONObject)

    private val main = Handler(Looper.getMainLooper())
    private val declarations = (0 until declarations.length()).map(declarations::getJSONObject).associateBy { it.getString("name") }
    private val modules = modules.associateBy { it.tool }
    private val choices = context.getSharedPreferences("tools", Context.MODE_PRIVATE)

    // Main thread only.
    private val agreed = HashMap<String, Agreed>()

    /** Tools that run in Node have no module and bring their own question. */
    fun prepare(id: String, tool: String, input: JSONObject, nodeQuestion: String, reply: Reply) = onMain(reply) {
        val declaration = requireNotNull(declarations[tool]) { "Unknown tool" }
        val mode = mode(declaration)
        require(mode != OFF) { "The owner turned this tool off" }
        val module = modules[tool]
        val question = module?.question(context, input) ?: nodeQuestion
        withPermissions(declaration, reply) {
            val agree = {
                if (module != null) agreed[id] = Agreed(module, input)
                reply(true, "")
            }
            // Anything but an explicit "allow" asks.
            if (mode == ALLOW) {
                agree()
            } else {
                ask(declaration.getString("title"), question, agree, context.getString(R.string.card_title)) { reply(false, it) }
            }
        }
    }

    fun run(id: String, reply: Reply) = onMain(reply) {
        val action = requireNotNull(agreed.remove(id)) { "The owner did not agree to this action" }
        reply(true, action.module.run(context, action.input).json().toString())
    }

    /** Every declaration with the owner's choice and the state of its permissions, as JSON. */
    fun tools(reply: Reply) = onMain(reply) {
        val list = declarations.values.map {
            val needed = permissions(it)
            JSONObject()
                .put("declaration", it)
                .put("mode", mode(it))
                .put("native", it.getString("name") in modules)
                .put("permission", if (needed.isEmpty()) "none" else if (missing(needed).isEmpty()) "granted" else "missing")
        }
        reply(true, JSONArray(list).toString())
    }

    /** "Do not ask" is the only choice that lowers the guard, so only it needs a card. */
    fun setMode(tool: String, mode: String, reply: Reply) = onMain(reply) {
        val declaration = requireNotNull(declarations[tool]) { "Unknown tool" }
        require(mode == OFF || mode == ASK || mode == ALLOW) { "Unknown choice" }
        require(mode != ALLOW || declaration.optString("confirm") != ALWAYS) { "This tool always asks" }
        val save = {
            choices.edit().putString(tool, mode).apply()
            reply(true, "")
        }
        if (mode != ALLOW || mode(declaration) == ALLOW) return@onMain save()
        val question = context.getString(R.string.allow_question, declaration.getString("title"))
        // A refusal is an answer, not an error: the choice stays as it was.
        ask(context.getString(R.string.allow_title), question, save) { reply(true, "") }
    }

    /** Reading messages starts only after the owner agreed here, and after the system agreed. */
    fun setSource(source: String, on: Boolean, reply: Reply) = onMain(reply) {
        require(source == MessageSources.SMS || source == MessageSources.NOTIFICATION) { "Unknown source" }
        if (!on) {
            MessageSources.setOn(context, source, false)
            return@onMain reply(true, "")
        }
        val sms = source == MessageSources.SMS
        val allow = {
            // The owner said yes; the page shows when the system still says no.
            val save = {
                MessageSources.setOn(context, source, true)
                reply(true, "")
            }
            when {
                MessageSources.isAllowed(context, source) -> save()
                sms -> onScreen().askPermissions(MessageSources.SMS_PERMISSIONS) { save() }
                else -> onScreen().leave(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) { save() }
            }
        }
        if (MessageSources.isOn(context, source)) return@onMain allow()
        val question = context.getString(if (sms) R.string.source_sms else R.string.source_notification)
        ask(context.getString(R.string.source_title), question, { guarded(reply, allow) }) { reply(false, it) }
    }

    fun openPermissions(reply: Reply) = onMain(reply) {
        val page = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
        context.startActivity(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        reply(true, "")
    }

    private fun mode(declaration: JSONObject): String {
        val confirm = declaration.optString("confirm")
        val saved = choices.getString(declaration.getString("name"), null) ?: if (confirm == ALLOW) ALLOW else ASK
        return if (saved == ALLOW && confirm == ALWAYS) ASK else saved
    }

    private fun permissions(declaration: JSONObject): List<String> {
        val list = declaration.getJSONArray("permissions")
        return (0 until list.length()).map(list::getString)
            // Older systems do not know it and need none.
            .filter { it != "android.permission.POST_NOTIFICATIONS" || Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU }
    }

    private fun missing(permissions: List<String>) =
        permissions.filter { context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }

    private fun withPermissions(declaration: JSONObject, reply: Reply, next: () -> Unit) {
        val needed = permissions(declaration)
        val missing = missing(needed)
        if (missing.isEmpty()) return next()
        onScreen().askPermissions(missing) {
            guarded(reply) {
                require(missing(needed).isEmpty()) { "The owner did not give the system permission" }
                next()
            }
        }
    }

    private fun onScreen() = requireNotNull(MainActivity.visible) { "The app is not on screen, so the owner cannot be asked" }

    private fun ask(title: String, question: String, yes: () -> Unit, caption: String = "", no: (String) -> Unit) {
        var answered = false
        val once = { answer: () -> Unit ->
            if (!answered) {
                answered = true
                answer()
            }
        }
        val card = Sheet(onScreen(), title, caption, face = true)
        // Only the questions of tools have a caption.
        if (caption.isEmpty()) card.text(question) else card.details(question)
        card.action(context.getString(R.string.refuse), false) {
            once { no("The owner refused") }
            card.dismiss()
        }
        val allow = card.action(context.getString(R.string.allow), true) {
            once(yes)
            card.dismiss()
        }
        card.setOnDismissListener { once { no("The owner did not answer") } }
        card.show()
        // Ignore taps while another app draws over the card.
        card.window?.decorView?.filterTouchesWhenObscured = true
        allow.filterTouchesWhenObscured = true
        main.postDelayed({ card.dismiss() }, 60_000)
    }

    private fun onMain(reply: Reply, block: () -> Unit) {
        main.post { guarded(reply, block) }
    }

    private fun guarded(reply: Reply, block: () -> Unit) {
        try {
            block()
        } catch (error: Exception) {
            reply(false, error.message ?: error.javaClass.simpleName)
        }
    }

    private companion object {
        const val OFF = "off"
        const val ASK = "ask"
        const val ALLOW = "allow"
        const val ALWAYS = "always"
    }
}
