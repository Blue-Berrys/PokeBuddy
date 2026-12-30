package io.github.blueberrys.pokebuddy

import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import org.json.JSONObject

/**
 * Sensitive approvals of a computer, signed by the owner (AgentHerd's ADR 0138). The key stays in
 * Android Keystore and needs a fingerprint or the screen lock for each signature. Node only carries
 * the messages: it can open a card, but cannot press it or choose what is signed.
 */
class Approvals(private val context: Context) {
    private class Setup(val computer: String, val key: String, val random: String)

    private val main = Handler(Looper.getMainLooper())

    // Main thread only.
    private var setup: Setup? = null
    private var card: Sheet? = null

    /** "true" when this phone has a screen lock or fingerprint that can guard the key. */
    fun can(reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        val able = BiometricManager.from(context).canAuthenticate(GUARDS) == BiometricManager.BIOMETRIC_SUCCESS
        reply(true, able.toString())
    }

    /** Makes a new key for this computer. Answers with it and with what fixes our random number. */
    fun makeKey(computer: String, reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        close()
        val spec = KeyGenParameterSpec.Builder(alias(computer), KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .apply {
                // 0 seconds: each signature needs its own check. Before Android 11 that is the default.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
                }
            }
            .build()
        val pair = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE).apply { initialize(spec) }.generateKeyPair()
        val random = ApprovalText.base64url(ByteArray(32).also(SecureRandom()::nextBytes))
        val made = Setup(computer, ApprovalText.base64url(pair.public.encoded), random)
        setup = made
        reply(true, JSONObject().put("key", made.key).put("commit", ApprovalText.commit(random)).toString())
    }

    /** Shows the digits and answers with our random number. Only once for a key: a second try could search for digits. */
    fun showDigits(herd: String, computer: String, phone: String, name: String, random: String, reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        val activity = onScreen()
        val made = requireNotNull(setup?.takeIf { it.computer == computer }) { "No key was made" }
        setup = null
        val digits = ApprovalText.digits(herd, computer, phone, made.key, random, made.random)
        val sheet = Sheet(activity, context.getString(R.string.approval_digits_title), name, face = true)
        sheet.details("${digits.take(3)} ${digits.drop(3)}")
        sheet.text(context.getString(R.string.approval_digits_text))
        sheet.action(context.getString(R.string.close), false) { sheet.dismiss() }
        open(sheet)
        reply(true, made.random)
    }

    /** Shows the whole text. Answers with the signature, or with why there is none. */
    fun ask(request: ApprovalRequest, shown: String, reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        close()
        val activity = onScreen()
        val key = KeyStore.getInstance(STORE).apply { load(null) }.getKey(alias(request.computer), null) as PrivateKey?
            ?: return@onMain reply(false, NO_KEY)
        var open = true
        val answer = { ok: Boolean, text: String ->
            if (open) {
                open = false
                reply(ok, text)
            }
        }
        val sheet = Sheet(activity, context.getString(R.string.approval_title), context.getString(R.string.approval_caption))
        val words = sheet.plain(shown)
        sheet.action(context.getString(R.string.close), false) { sheet.dismiss() }
        lateinit var allow: android.widget.Button
        val prompt = BiometricPrompt(
            activity,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (!open) return
                    try {
                        val signature = requireNotNull(result.cryptoObject?.signature)
                        // From the view, so that what is signed is what was on the screen.
                        signature.update(ApprovalText.signed(request, words.text.toString()).encodeToByteArray())
                        answer(true, ApprovalText.base64url(signature.sign()))
                    } catch (error: Exception) {
                        answer(false, error.message ?: error.javaClass.simpleName)
                    }
                    sheet.dismiss()
                }

                // The card stays, so the owner can try again or close it.
                override fun onAuthenticationError(code: Int, message: CharSequence) {
                    allow.isEnabled = true
                }
            },
        )
        allow = sheet.action(context.getString(R.string.allow), true) {
            try {
                val signature = Signature.getInstance("SHA256withECDSA").apply { initSign(key) }
                allow.isEnabled = false
                prompt.authenticate(promptInfo(), BiometricPrompt.CryptoObject(signature))
            } catch (_: KeyPermanentlyInvalidatedException) {
                answer(false, NO_KEY)
                sheet.dismiss()
            } catch (error: Exception) {
                answer(false, error.message ?: error.javaClass.simpleName)
                sheet.dismiss()
            }
        }
        allow.isEnabled = false
        sheet.whenRead { allow.isEnabled = true }
        sheet.setOnDismissListener {
            if (open) prompt.cancelAuthentication()
            answer(false, CLOSED)
        }
        open(sheet)
        allow.filterTouchesWhenObscured = true
    }

    /** The computer ended it. */
    fun end(reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        setup = null
        close()
        reply(true, "")
    }

    /** Deletes the keys for every computer that is not in the list. */
    fun keepOnly(computers: Set<String>, reply: (ok: Boolean, text: String) -> Unit) = onMain(reply) {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        val kept = computers.map(::alias).toSet()
        store.aliases().toList().filter { it.startsWith(PREFIX) && it !in kept }.forEach(store::deleteEntry)
        reply(true, "")
    }

    private fun promptInfo() = BiometricPrompt.PromptInfo.Builder()
        .setTitle(context.getString(R.string.approval_check))
        .setAllowedAuthenticators(GUARDS)
        .apply { if (GUARDS and DEVICE_CREDENTIAL == 0) setNegativeButtonText(context.getString(R.string.cancel)) }
        .build()

    private fun open(sheet: Sheet) {
        close()
        card = sheet
        sheet.show()
        // Ignore taps while another app draws over the card.
        sheet.window?.decorView?.filterTouchesWhenObscured = true
        main.postDelayed({ sheet.dismiss() }, OPEN_MS)
    }

    private fun close() {
        card?.dismiss()
        card = null
    }

    private fun onScreen() = requireNotNull(MainActivity.visible) { "The app is not on screen, so the owner cannot be asked" }

    private fun onMain(reply: (ok: Boolean, text: String) -> Unit, block: () -> Unit) {
        main.post {
            try {
                block()
            } catch (error: Exception) {
                reply(false, error.message ?: error.javaClass.simpleName)
            }
        }
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val PREFIX = "approval:"

        /** As long as the computer waits. */
        const val OPEN_MS = 5 * 60_000L

        /** Codes for the page. */
        const val CLOSED = "not-signed"
        const val NO_KEY = "no-key"

        /** Before Android 11 a key that is checked each time takes no screen lock. */
        val GUARDS = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL else BIOMETRIC_STRONG

        fun alias(computer: String) = PREFIX + computer
    }
}
