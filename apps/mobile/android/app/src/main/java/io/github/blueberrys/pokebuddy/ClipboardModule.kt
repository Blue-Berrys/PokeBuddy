package io.github.blueberrys.pokebuddy

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import org.json.JSONObject

class ClipboardModule : CapabilityModule {
    override val tool = "clipboard.write"

    override fun question(context: Context, input: JSONObject): String = input.getString("text")

    override fun run(context: Context, input: JSONObject): Done {
        context.getSystemService(ClipboardManager::class.java)
            .setPrimaryClip(ClipData.newPlainText("PokeBuddy", input.getString("text")))
        return Done("The text is on the clipboard")
    }
}
