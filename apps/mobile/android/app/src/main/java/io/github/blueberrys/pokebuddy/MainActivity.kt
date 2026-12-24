package io.github.blueberrys.pokebuddy

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    /** Called when the owner has answered the system's permission question. Main thread only. */
    private var onPermissions: (() -> Unit)? = null
    private var permissionsAnswered = false

    /** Called when the owner is back from a page of the system settings. Main thread only. */
    private var onReturn: (() -> Unit)? = null

    private val permissionRequest = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permissionsAnswered = true
        if (visible === this) finishPermissions()
    }

    private var onPicked: ((List<Uri>) -> Unit)? = null

    /** The system's own picker, so the app sees only what the owner picks. */
    private val picker = registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(Pictures.MOST)) {
        onPicked?.invoke(it)
        onPicked = null
    }

    fun pickPictures(done: (List<Uri>) -> Unit) {
        onPicked = done
        picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(RuntimePlugin::class.java)
        // When the system brings the app back, it sends the old intent again. What it held was already here.
        val again = savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (again) intent = Intent(this, MainActivity::class.java)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Pages, the menu and sheets are entries in the history of the web view.
        onBackPressedDispatcher.addCallback(this) {
            val web = bridge.webView
            if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
        }
    }

    override fun onResume() {
        super.onResume()
        visible = this
        // The answer arrives before the app is back on screen, and a card may have to follow it.
        if (permissionsAnswered) finishPermissions()
        finishReturn()
        if (onPermissions == null) Notices.onScreen(this)
    }

    override fun onPause() {
        visible = null
        super.onPause()
    }

    override fun onDestroy() {
        finishPermissions()
        finishReturn()
        super.onDestroy()
    }

    /** The caller checks afterwards what was granted. */
    fun askPermissions(permissions: List<String>, done: () -> Unit) {
        check(onPermissions == null) { "Another permission question is open" }
        permissionsAnswered = false
        onPermissions = done
        permissionRequest.launch(permissions.toTypedArray())
    }

    /** Opens a page of the system settings. The caller checks afterwards what changed there. */
    fun leave(page: Intent, done: () -> Unit) {
        check(onReturn == null) { "Another page of the settings is open" }
        startActivity(page)
        onReturn = done
    }

    private fun finishReturn() {
        val done = onReturn
        onReturn = null
        done?.invoke()
    }

    private fun finishPermissions() {
        val done = onPermissions
        onPermissions = null
        permissionsAnswered = false
        done?.invoke()
    }

    companion object {
        /** Set while the owner can see the app. Main thread only. */
        var visible: MainActivity? = null
            private set
    }
}
