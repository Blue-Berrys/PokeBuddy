package io.github.blueberrys.pokebuddy

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast
import com.getcapacitor.JSObject

/** What decides whether the system lets the app run while the owner does not look at it. */
object Background {
    private const val BATTERY = "battery"
    private const val VIVO = "vivo"

    /**
     * Pages of the maker, the newest first. None is documented and they change between versions, so each one is only a try.
     * Their packages are in the manifest under `queries`.
     */
    private val PAGES = mapOf(
        "autostart" to listOf(
            ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
            ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"),
            ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
        ),
        "power" to listOf(
            ComponentName("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"),
        ),
    )

    /** Only the battery can be read. The switches of the makers cannot. */
    fun state(context: Context): JSObject {
        val restricted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            context.getSystemService(ActivityManager::class.java).isBackgroundRestricted
        return JSObject()
            .put(BATTERY, if (restricted) "restricted" else if (isFree(context)) "free" else "limited")
            .put("maker", if (isVivo(context)) VIVO else "other")
    }

    private fun isFree(context: Context) =
        context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

    private fun isVivo(context: Context) = Build.MANUFACTURER.equals(VIVO, ignoreCase = true) ||
        PAGES.values.flatten().any { context.packageManager.resolveActivity(Intent().setComponent(it), 0) != null }

    /** Opens the page, or the details of the app when there is none. `done` runs when the owner is back. */
    fun open(activity: MainActivity, page: String, done: () -> Unit) {
        val own = Uri.fromParts("package", activity.packageName, null)
        val tries = when {
            page != BATTERY -> PAGES[page].orEmpty().map { Intent().setComponent(it) }
            state(activity).getString(BATTERY) == "limited" -> listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, own))
            else -> emptyList()
        }
        for (intent in tries) {
            try {
                return activity.leave(intent, done)
            } catch (_: ActivityNotFoundException) {
                // Another version of the system.
            } catch (_: SecurityException) {
                // The maker keeps this page to itself.
            }
        }
        activity.leave(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, own), done)
        if (tries.isNotEmpty()) Toast.makeText(activity, R.string.background_details, Toast.LENGTH_LONG).show()
    }
}
