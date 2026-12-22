package io.github.blueberrys.pokebuddy

import android.app.AlertDialog
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.text.InputType
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Model keys, one per service (docs/spec/04-security.md). The owner types a key into a native dialog
 * that names the service, and it is only given out for that service. So a page that changes the
 * address cannot send the key elsewhere.
 */
class KeyVault(context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val saved = context.getSharedPreferences("keys", Context.MODE_PRIVATE)

    /** The key for this service, or "". Throws when a saved key cannot be read. */
    fun get(origin: String): String {
        val bytes = Base64.decode(saved.getString(origin, null) ?: return "", Base64.NO_WRAP)
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, master(), GCMParameterSpec(128, bytes, 0, IV_BYTES))
        cipher.updateAAD(origin.encodeToByteArray())
        return cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES).decodeToString()
    }

    private fun set(origin: String, key: String) {
        if (key.isEmpty()) return saved.edit().remove(origin).apply()
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.ENCRYPT_MODE, master())
        cipher.updateAAD(origin.encodeToByteArray())
        val bytes = cipher.iv + cipher.doFinal(key.encodeToByteArray())
        saved.edit().putString(origin, Base64.encodeToString(bytes, Base64.NO_WRAP)).apply()
    }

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
                        set(origin, field.text.toString().trim())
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

    private fun master(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(ALIAS, null) as SecretKey?)?.let { return it }
        val purpose = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        val spec = KeyGenParameterSpec.Builder(ALIAS, purpose)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val ALIAS = "model-keys"
        const val CIPHER = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
    }
}
