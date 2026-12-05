package com.appopay.device

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.telephony.TelephonyManager
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * `AppoDevice` — fingerprint login, the NFC tab's "verify to pay", and the country the phone is in.
 *
 * Fingerprint login keeps the customer's Mobile PIN **encrypted under an Android Keystore key that only a
 * fingerprint can unlock** (`setUserAuthenticationRequired`, BIOMETRIC_STRONG, a `CryptoObject` per use). The
 * clear PIN never touches storage; JS gets it back only right after a successful scan and sends it straight to
 * `mobile_app_cust_login`, exactly as if it had been typed. Android itself invalidates the key when a new
 * fingerprint is enrolled (`setInvalidatedByBiometricEnrollment`) — [unlock] then rejects with
 * `INVALIDATED` and the saved PIN is dropped, so a fingerprint added by someone else can never sign in.
 */
class DeviceModule(private val reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    const val NAME = "AppoDevice"
    private const val KEY_ALIAS = "appo_bio_login_v1"
    private const val PREFS = "appo_bio_login"
    private const val P_CIPHER = "cipher"
    private const val P_IV = "iv"
    private const val TRANSFORM = "AES/GCM/NoPadding"
  }

  override fun getName() = NAME

  private fun prefs() = reactContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /* ---------------------------------------------------------------- availability */

  /** `{ fingerprint, deviceLock, reason }` — fingerprint = a strong biometric is enrolled and usable. */
  @ReactMethod
  fun biometricStatus(promise: Promise) {
    val bm = BiometricManager.from(reactContext)
    val strong = bm.canAuthenticate(BIOMETRIC_STRONG)
    val map = Arguments.createMap()
    map.putBoolean("fingerprint", strong == BiometricManager.BIOMETRIC_SUCCESS)
    map.putBoolean("deviceLock", bm.canAuthenticate(verifyAuthenticators()) == BiometricManager.BIOMETRIC_SUCCESS)
    map.putString(
        "reason",
        when (strong) {
          BiometricManager.BIOMETRIC_SUCCESS -> null
          BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "This phone has no fingerprint sensor."
          BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "The fingerprint sensor is not available right now."
          BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "No fingerprint is set up on this phone. Add one in your phone's Settings."
          else -> "Fingerprint is not available on this phone."
        },
    )
    map.putBoolean("enrolled", prefs().contains(P_CIPHER))
    promise.resolve(map)
  }

  /* ---------------------------------------------------------------- fingerprint login */

  /** Encrypt [secret] under a fresh fingerprint-bound key, after one scan. Resolves true; rejects CANCELLED / FAILED. */
  @ReactMethod
  fun enroll(secret: String, title: String, subtitle: String, cancel: String, promise: Promise) {
    val cipher = try {
      deleteKey()
      Cipher.getInstance(TRANSFORM).apply { init(Cipher.ENCRYPT_MODE, createKey()) }
    } catch (t: Throwable) {
      promise.reject("FAILED", t.message ?: "Fingerprint could not be set up.")
      return
    }
    prompt(title, subtitle, cancel, cipher, promise) { c ->
      val out = c.doFinal(secret.toByteArray(Charsets.UTF_8))
      prefs().edit()
          .putString(P_CIPHER, Base64.encodeToString(out, Base64.NO_WRAP))
          .putString(P_IV, Base64.encodeToString(c.iv, Base64.NO_WRAP))
          .apply()
      promise.resolve(true)
    }
  }

  /** One scan → the saved secret. Rejects NOT_ENROLLED, INVALIDATED (new fingerprint added), CANCELLED, FAILED. */
  @ReactMethod
  fun unlock(title: String, subtitle: String, cancel: String, promise: Promise) {
    val data = prefs().getString(P_CIPHER, null)
    val iv = prefs().getString(P_IV, null)
    if (data == null || iv == null) {
      promise.reject("NOT_ENROLLED", "Fingerprint login is not set up.")
      return
    }
    val cipher = try {
      val key = loadKey() ?: throw KeyPermanentlyInvalidatedException()
      Cipher.getInstance(TRANSFORM).apply {
        init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
      }
    } catch (e: KeyPermanentlyInvalidatedException) {
      clearSecret()
      promise.reject("INVALIDATED", "Your fingerprints changed. Sign in with your PIN to turn fingerprint login on again.")
      return
    } catch (t: Throwable) {
      promise.reject("FAILED", t.message ?: "Fingerprint could not be read.")
      return
    }
    prompt(title, subtitle, cancel, cipher, promise) { c ->
      promise.resolve(String(c.doFinal(Base64.decode(data, Base64.NO_WRAP)), Charsets.UTF_8))
    }
  }

  @ReactMethod
  fun clear(promise: Promise) {
    clearSecret()
    promise.resolve(true)
  }

  private fun clearSecret() {
    prefs().edit().clear().apply()
    try {
      deleteKey()
    } catch (_: Throwable) {}
  }

  /* ---------------------------------------------------------------- verify the person (NFC tab) */

  /**
   * The phone owner proves who they are — fingerprint, or the phone's own screen-lock PIN / pattern when there
   * is no fingerprint. No secret involved; JS then arms the HCE cardholder-verified window.
   */
  @ReactMethod
  fun verifyUser(title: String, subtitle: String, promise: Promise) {
    val activity = reactContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.reject("FAILED", "The app is not in the foreground.")
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        val bp = BiometricPrompt(activity, ContextCompat.getMainExecutor(reactContext), callback(promise) { promise.resolve(true) })
        // DEVICE_CREDENTIAL forbids a negative button — the system draws its own "Use PIN" / cancel
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(verifyAuthenticators())
            .build()
        bp.authenticate(info)
      } catch (t: Throwable) {
        promise.reject("FAILED", t.message ?: "Verification could not start.")
      }
    }
  }

  /** BIOMETRIC_STRONG | DEVICE_CREDENTIAL is only a legal pair from Android 11; before that, WEAK | CREDENTIAL. */
  private fun verifyAuthenticators(): Int =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
      else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

  /* ---------------------------------------------------------------- country */

  /** ISO-2 of the mobile network the phone is on right now (no permission needed), else the SIM's, else "". */
  @ReactMethod
  fun networkCountry(promise: Promise) {
    val tm = reactContext.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
    val iso = try {
      tm?.networkCountryIso?.takeIf { it.isNotBlank() } ?: tm?.simCountryIso ?: ""
    } catch (_: Throwable) {
      ""
    }
    promise.resolve(iso.uppercase())
  }

  /* ---------------------------------------------------------------- internals */

  private fun prompt(
      title: String,
      subtitle: String,
      cancel: String,
      cipher: Cipher,
      promise: Promise,
      onOk: (Cipher) -> Unit,
  ) {
    val activity = reactContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.reject("FAILED", "The app is not in the foreground.")
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        val bp = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(reactContext),
            callback(promise) { result ->
              val c = result?.cryptoObject?.cipher
              if (c == null) {
                promise.reject("FAILED", "Fingerprint could not be read.")
              } else {
                try {
                  onOk(c)
                } catch (t: Throwable) {
                  promise.reject("FAILED", t.message ?: "Fingerprint could not be read.")
                }
              }
            },
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setNegativeButtonText(cancel)
            .setAllowedAuthenticators(BIOMETRIC_STRONG)
            .build()
        bp.authenticate(info, BiometricPrompt.CryptoObject(cipher))
      } catch (t: Throwable) {
        promise.reject("FAILED", t.message ?: "Fingerprint could not start.")
      }
    }
  }

  private fun callback(promise: Promise, onOk: (BiometricPrompt.AuthenticationResult?) -> Unit) =
      object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onOk(result)

        override fun onAuthenticationError(code: Int, msg: CharSequence) {
          val cancelled = code == BiometricPrompt.ERROR_USER_CANCELED ||
              code == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
              code == BiometricPrompt.ERROR_CANCELED
          promise.reject(if (cancelled) "CANCELLED" else "FAILED", msg.toString())
        }
        // onAuthenticationFailed = one wrong finger; the system prompt stays open and lets them retry
      }

  private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun loadKey(): SecretKey? = keyStore().getKey(KEY_ALIAS, null) as? SecretKey

  private fun deleteKey() {
    val ks = keyStore()
    if (ks.containsAlias(KEY_ALIAS)) ks.deleteEntry(KEY_ALIAS)
  }

  private fun createKey(): SecretKey {
    val spec = KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .setUserAuthenticationRequired(true)
        .setInvalidatedByBiometricEnrollment(true)
        .apply {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
          }
        }
        .build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(spec)
      generateKey()
    }
  }
}
