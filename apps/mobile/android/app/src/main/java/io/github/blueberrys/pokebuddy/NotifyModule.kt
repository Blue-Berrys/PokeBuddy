package io.github.blueberrys.pokebuddy

import android.content.Context
import java.util.UUID
import org.json.JSONObject

class NotifyModule : CapabilityModule {
    override val tool = "notify.show"

    override fun question(context: Context, input: JSONObject): String =
        listOf(input.getString("title"), input.optString("text")).filter { it.isNotEmpty() }.joinToString("\n")

    override fun run(context: Context, input: JSONObject): Done {
        Notices.show(context, UUID.randomUUID().toString(), input.getString("title"), input.optString("text"))
        return Done("The notification was shown")
    }
}
