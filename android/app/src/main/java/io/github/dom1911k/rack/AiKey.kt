package io.github.dom1911k.rack

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The API key for the AI helper (§6.6), encrypted with a key that lives in the Android Keystore
 * and never leaves this phone. Only the encrypted text is stored, in the app's private settings,
 * which Android doesn't back up (allowBackup="false"). It is never written to a log, a backup or
 * an export: Rack's own backups read the database, and the key isn't in it.
 */
object AiKey {
    private const val ALIAS = "rack-ai-key"
    private const val PREFS = "rack-ai"
    private const val TEXT = "key"
    private const val IV = "iv"

    private fun secret(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return gen.generateKey()
    }

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun save(ctx: Context, key: String) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, secret())
        val enc = c.doFinal(key.toByteArray(Charsets.UTF_8))
        prefs(ctx).edit()
            .putString(TEXT, Base64.encodeToString(enc, Base64.NO_WRAP))
            .putString(IV, Base64.encodeToString(c.iv, Base64.NO_WRAP))
            .commit()
    }

    /** The key, or null if none is saved (or it can't be read any more, for example after a restore). */
    fun read(ctx: Context): String? {
        val p = prefs(ctx)
        val text = p.getString(TEXT, null) ?: return null
        val iv = p.getString(IV, null) ?: return null
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, secret(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
            String(c.doFinal(Base64.decode(text, Base64.NO_WRAP)), Charsets.UTF_8)
        } catch (e: Exception) {
            null
        }
    }

    fun delete(ctx: Context) {
        prefs(ctx).edit().clear().commit()
        try {
            KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(ALIAS)
        } catch (_: Exception) {
        }
    }

    /** "…f3Qa": the last four characters, so I can tell which key is saved. */
    fun hint(ctx: Context): String? = read(ctx)?.let { "…" + it.takeLast(4) }
}
