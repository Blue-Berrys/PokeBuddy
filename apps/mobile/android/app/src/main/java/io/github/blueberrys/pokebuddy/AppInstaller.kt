package io.github.blueberrys.pokebuddy

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import java.io.File

/** Hands a downloaded update to the system, which asks the owner and compares the signature. */
object AppInstaller {
    /** Main thread. Throws when the file is not a newer version of this app. */
    fun install(context: Context) {
        val activity = checkNotNull(MainActivity.visible) { "The app is not on screen" }
        // packages/runtime/src/main.ts saves it here.
        val file = File(context.cacheDir, "updates/pokebuddy.apk")
        val packages = context.packageManager
        val update = requireNotNull(packages.getPackageArchiveInfo(file.path, 0)) { "The file is not an app" }
        // The system would install any other package as a new app.
        require(update.packageName == context.packageName) { "The file is another app" }
        val installed = packages.getPackageInfo(context.packageName, 0)
        require(PackageInfoCompat.getLongVersionCode(update) > PackageInfoCompat.getLongVersionCode(installed)) {
            "The file is not a newer version"
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        activity.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
        )
    }
}
