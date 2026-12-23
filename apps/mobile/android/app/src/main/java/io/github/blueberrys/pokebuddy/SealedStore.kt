package io.github.blueberrys.pokebuddy

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.IOException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Named secrets in a preferences file, encrypted with a key that never leaves Android Keystore. */
class SealedStore(context: Context, file: String, private val alias: String) {
    private val saved = context.getSharedPreferences(file, Context.MODE_PRIVATE)

    /** The secret, or "". Throws when a saved one cannot be read. */
    fun get(name: String): String {
        val bytes = Base64.decode(saved.getString(name, null) ?: return "", Base64.NO_WRAP)
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, master(), GCMParameterSpec(128, bytes, 0, IV_BYTES))
        cipher.updateAAD(name.encodeToByteArray())
        return cipher.doFinal(bytes, IV_BYTES, bytes.size - IV_BYTES).decodeToString()
    }

    /** On disk when it returns. An empty secret removes the saved one. */
    fun set(name: String, secret: String) {
        val edit = saved.edit()
        if (secret.isEmpty()) {
            edit.remove(name)
        } else {
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, master())
            cipher.updateAAD(name.encodeToByteArray())
            val bytes = cipher.iv + cipher.doFinal(secret.encodeToByteArray())
            edit.putString(name, Base64.encodeToString(bytes, Base64.NO_WRAP))
        }
        if (!edit.commit()) throw IOException("The secret was not saved")
    }

    private fun master(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(alias, null) as SecretKey?)?.let { return it }
        val purpose = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        val spec = KeyGenParameterSpec.Builder(alias, purpose)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val CIPHER = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
    }
}
