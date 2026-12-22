package io.github.blueberrys.pokebuddy

import android.content.Context
import org.json.JSONObject

/** Does the work of one phone tool. Its declaration is packages/tools/phone/<tool>.json. */
interface CapabilityModule {
    val tool: String

    /** The question on the card. Throws IllegalArgumentException when the input is not valid. */
    fun question(context: Context, input: JSONObject): String

    /** Runs on the main thread. Returns what happened; throws when nothing was done. */
    fun run(context: Context, input: JSONObject): String
}
