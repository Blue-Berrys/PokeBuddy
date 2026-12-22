package io.github.blueberrys.pokebuddy

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject

/** Hands a destination to the owner's map app. */
class MapModule : CapabilityModule {
    override val tool = "map.navigate"

    override fun question(context: Context, input: JSONObject): String =
        context.getString(R.string.map_question, destination(input))

    override fun run(context: Context, input: JSONObject): String {
        val destination = destination(input)
        // From the background the system would drop the start without an error.
        val activity = checkNotNull(MainActivity.visible) { "The app is not on screen, so the map cannot be opened" }
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=${Uri.encode(destination)}")))
        } catch (error: ActivityNotFoundException) {
            throw IllegalStateException("There is no map app on this phone", error)
        }
        return "The map app was opened with: $destination"
    }

    private fun destination(input: JSONObject): String {
        val destination = input.optString("destination").trim()
        require(destination.length in 1..200) { "destination must have 1 to 200 characters" }
        return destination
    }
}
