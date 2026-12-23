package io.github.blueberrys.pokebuddy

import android.app.AlertDialog
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout

/**
 * Model keys, one per service (docs/spec/04-security.md). The owner types a key into a native dialog
 * that names the service, and it is only given out for that service. So a page that changes the
 * address cannot send the key elsewhere.
 */
class KeyVault(context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val saved = SealedStore(context, "keys", "model-keys")

    /** The key for this service, or "". Throws when a saved key cannot be read. */
    fun get(origin: String): String = saved.get(origin)

    /** Asks the owner for the key. An empty answer removes the saved one. */
    fun edit(origin: String, reply: (ok: Boolean, text: String) -> Unit) {
        main.post {
            val activity = MainActivity.visible ?: return@post reply(false, "The app is not on screen")
            val field = EditText(activity).apply {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                imeOptions = EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
                importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
                setHint(R.string.key_hint)
            }
            val margin = (24 * activity.resources.displayMetrics.density).toInt()
            val frame = FrameLayout(activity).apply {
                setPadding(margin, 0, margin, 0)
                addView(field)
            }
            var error: Exception? = null
            val dialog = AlertDialog.Builder(activity)
                .setTitle(R.string.key_title)
                .setMessage(origin)
                .setView(frame)
                .setPositiveButton(R.string.save) { _, _ ->
                    try {
                        saved.set(origin, field.text.toString().trim())
                    } catch (e: Exception) {
                        error = e
                    }
                }
                .setNegativeButton(R.string.cancel, null)
                .setOnDismissListener { reply(error == null, error?.toString() ?: "") }
                .create()
            dialog.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            dialog.show()
        }
    }
}
