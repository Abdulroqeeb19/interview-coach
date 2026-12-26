package com.interviewcoachprobe

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Stores one encrypted string value per key in app-private storage. Values are encrypted
 * with a non-exportable AES-256-GCM key that Android Keystore holds, so the keys, CV,
 * license token and practice history never sit on disk as plain text.
 */
class SecureStoreModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val KEY_ALIAS = "interview_coach_store_key"
    private const val PREFS_NAME = "interview_coach_secure_store"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_TAG_BITS = 128
  }

  override fun getName(): String = "SecureStore"

  private val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun secretKey(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) return existing
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(
      KeyGenParameterSpec.Builder(
        KEY_ALIAS,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return generator.generateKey()
  }

  private fun encrypt(plain: String): String {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, secretKey())
    val bytes = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
    val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
    val body = Base64.encodeToString(bytes, Base64.NO_WRAP)
    return "$iv:$body"
  }

  private fun decrypt(stored: String): String? {
    val parts = stored.split(":", limit = 2)
    if (parts.size != 2) return null
    return try {
      val iv = Base64.decode(parts[0], Base64.NO_WRAP)
      val body = Base64.decode(parts[1], Base64.NO_WRAP)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
      String(cipher.doFinal(body), Charsets.UTF_8)
    } catch (e: Exception) {
      null
    }
  }

  @ReactMethod
  fun getItem(key: String, promise: Promise) {
    try {
      synchronized(this) {
        val stored = prefs.getString(key, null)
        if (stored == null) {
          promise.resolve(null)
          return
        }
        val plain = decrypt(stored)
        if (plain == null) {
          // A value that cannot be decrypted is discarded, never guessed at.
          prefs.edit().remove(key).apply()
          promise.resolve(null)
          return
        }
        promise.resolve(plain)
      }
    } catch (e: Exception) {
      promise.reject("secure-store", e.message ?: "Could not read the secure value.", e)
    }
  }

  @ReactMethod
  fun setItem(key: String, value: String, promise: Promise) {
    try {
      synchronized(this) {
        val encrypted = encrypt(value)
        if (!prefs.edit().putString(key, encrypted).commit()) {
          promise.reject("secure-store", "Could not save the secure value.")
          return
        }
        promise.resolve(true)
      }
    } catch (e: Exception) {
      promise.reject("secure-store", e.message ?: "Could not save the secure value.", e)
    }
  }

  @ReactMethod
  fun removeItem(key: String, promise: Promise) {
    try {
      synchronized(this) {
        prefs.edit().remove(key).commit()
        promise.resolve(true)
      }
    } catch (e: Exception) {
      promise.reject("secure-store", e.message ?: "Could not remove the secure value.", e)
    }
  }
}
