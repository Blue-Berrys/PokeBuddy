package io.github.blueberrys.pokebuddy

import android.content.Context
import org.json.JSONObject

/** What happened. The chat may offer to open or undo it, by the kind and the id. */
class Done(val text: String, val kind: String = "", val id: String = "") {
    fun json(): JSONObject {
        val json = JSONObject().put("text", text)
        return if (kind.isEmpty()) json else json.put("shows", JSONObject().put("kind", kind).put("id", id))
    }
}

/** Does the work of one phone tool. Its declaration is packages/tools/phone/<tool>.json. */
interface CapabilityModule {
    val tool: String

    /** The question on the card. Throws IllegalArgumentException when the input is not valid. */
    fun question(context: Context, input: JSONObject): String

    /** Runs on the main thread. Throws when nothing was done. */
    fun run(context: Context, input: JSONObject): Done
}
