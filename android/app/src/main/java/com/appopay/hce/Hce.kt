package com.appopay.hce

import android.app.KeyguardManager
import android.content.Context
import android.util.Log
import com.upi.hcesdk.api.CDCVMResult
import com.upi.hcesdk.api.CVMType
import com.upi.hcesdk.api.CVMVerifyingEntity
import com.upi.hcesdk.api.service.HceApiService

/**
 * UnionPay HCE — the one place that owns the SDK's lifecycle and the cardholder-verification state.
 *
 * `libs/SDKenhancement2.08-release.aar` (production keys; the -pm build uses the UAT key, see build.gradle). The
 * tap path is entirely native (POS → NFC → [ApduService] → SDK), so the JS thread is never inside
 * the terminal's ~300–500 ms window; React Native only drives the UI and the UMPS calls.
 *
 * Android-only: Apple does not allow third-party HCE payments.
 */
object Hce {

  private const val TAG = "AppoHce"

  /**
   * UnionPay wallet id. Taken from the client's app (`HceApiService.initialize(this, "39990296")`).
   *
   * OPEN WITH MOE: this id was registered for the old app. The Super App now installs as
   * `com.stuffrs.superapp`, and UnionPay wallet certification is per wallet — confirm this id still
   * applies (and what the certification status is) before a real tap is attempted. JS can override
   * it through `Hce.init(walletId)` so a new id needs no rebuild.
   */
  const val DEFAULT_WALLET_ID = "39990296"

  /**
   * Tap-time CDCVM exactly like the old app (always verified). See [cdcvm].
   *
   * Was TRUE 2026-10-09 → 2026-10-26 (user: "kardeo always verified"), to test Moe's terminal `err(99)` — which
   * turned out to be the -pm SDK's test key, not CDCVM. FALSE since 2026-10-26: the NFC tab now has
   * "Verify to pay" (fingerprint or the phone's screen lock → markCardholderVerified), which gives the terminal
   * the same PASSCODE / MOBILE_APPLICATION answer for 5 minutes, so a verified tap looks exactly like the old
   * app's; a lost phone can no longer tap above the floor limit. Flip back to true only to rule CDCVM out again.
   */
  const val OLD_APP_CDCVM = false

  /**
   * How long an in-app PIN / biometric check counts as cardholder verification for a tap. Matches
   * the app's own 5-minute idle rule (`src/security/SessionGuard.tsx`).
   */
  private const val CDCVM_WINDOW_MS = 5 * 60 * 1000L

  private const val PREFS = "appo_hce"
  private const val KEY_VERIFIED_AT = "cdcvm_verified_at"

  @Volatile var ready: Boolean = false
    private set

  /** Why [init] failed, for JS to show honestly instead of a silent dead button. */
  @Volatile var error: String? = null
    private set

  @Volatile private var walletId: String = DEFAULT_WALLET_ID

  /**
   * Initialise the SDK. Safe to call more than once; the first success wins.
   *
   * Never throws. It is called from `MainApplication.onCreate()`, which also runs when the process
   * is started by an NFC intent — a crash there would take the whole app down on a tap. The failure
   * that is actually expected is an `UnsatisfiedLinkError` on **x86_64**: the 2.08 AAR ships
   * `libbangcle_crypto_tool.so` for arm64-v8a / armeabi-v7a / armeabi / mips / mips64 / x86 but
   * **not x86_64**, so HCE simply does not initialise on the x86_64 emulator. That costs nothing —
   * tap-to-pay cannot be tested on an emulator anyway (it needs NFC hardware and a POS terminal).
   */
  @Synchronized
  fun init(context: Context, wallet: String? = null): Boolean {
    val id = wallet?.takeIf { it.isNotBlank() } ?: walletId
    if (ready && id == walletId) return true
    return try {
      HceApiService.initialize(context.applicationContext, id)
      walletId = id
      ready = true
      error = null
      Log.i(TAG, "HCE SDK ${sdkVersion()} initialised, wallet $id")
      true
    } catch (t: Throwable) {
      ready = false
      error = t.message ?: t.javaClass.simpleName
      Log.e(TAG, "HCE SDK initialisation failed", t)
      false
    }
  }

  fun walletId(): String = walletId

  fun sdkVersion(): String = try {
    HceApiService.getSDKVersion()
  } catch (t: Throwable) {
    "unknown"
  }

  /** The SDK, or null when it never initialised — callers must not assume `getInstance()` works. */
  fun service(): HceApiService? = if (!ready) null else try {
    HceApiService.getInstance()
  } catch (t: Throwable) {
    Log.e(TAG, "getInstance() failed", t)
    null
  }

  /** Record that the customer just proved who they are in the app (PIN or biometric). */
  fun markCardholderVerified(context: Context) {
    prefs(context).edit().putLong(KEY_VERIFIED_AT, System.currentTimeMillis()).apply()
  }

  /** Drop it — on sign-out, or after a tap that should not authorise a second one. */
  fun clearCardholderVerified(context: Context) {
    prefs(context).edit().remove(KEY_VERIFIED_AT).apply()
  }

  /**
   * The CDCVM the SDK is told about at tap time.
   *
   * **Since 2026-10-07 this matches the reference app again ([OLD_APP_CDCVM]).** The real check below was
   * written because the reference app hardcodes
   * `CDCVMResult(true, PASSCODE, MOBILE_APPLICATION)` for every tap — i.e. it tells the terminal the
   * cardholder was verified even when nobody authenticated, which would let anyone who picks the
   * phone up tap above the no-CVM floor limit. Here it is derived from real state:
   *
   *  1. an in-app PIN / biometric check within [CDCVM_WINDOW_MS] → PASSCODE / MOBILE_APPLICATION
   *  2. otherwise a device with a secure lock screen that is currently unlocked
   *     → SCREEN_UNLOCK / MOBILE_DEVICE_OS
   *  3. otherwise **not verified** → the terminal applies its own CVM (PIN on its keypad) for
   *     anything over the floor limit, and small amounts still go through. That is the correct
   *     outcome, not a failure.
   */
  fun cdcvm(context: Context): CDCVMResult {
    // 2026-10-07, user: "old app main nfc chal raha hai tu tum same laga do" — the old app's ApduService
    // answers every tap with CDCVMResult(true, PASSCODE, MOBILE_APPLICATION), and that is what works on
    // the terminals Moe tested. Same here while OLD_APP_CDCVM is true. Trade-off (told to the user): the
    // terminal is told the cardholder was verified even when nobody unlocked the phone, so anyone holding
    // it can tap above the no-CVM floor limit. Set it false to get the real check below back.
    if (OLD_APP_CDCVM) return CDCVMResult(true, CVMType.PASSCODE, CVMVerifyingEntity.MOBILE_APPLICATION)
    val at = prefs(context).getLong(KEY_VERIFIED_AT, 0L)
    val fresh = at > 0L && System.currentTimeMillis() - at <= CDCVM_WINDOW_MS
    if (fresh) return CDCVMResult(true, CVMType.PASSCODE, CVMVerifyingEntity.MOBILE_APPLICATION)

    val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
    val unlocked = km != null && km.isDeviceSecure && !km.isKeyguardLocked
    return if (unlocked) {
      CDCVMResult(true, CVMType.SCREEN_UNLOCK, CVMVerifyingEntity.MOBILE_DEVICE_OS)
    } else {
      CDCVMResult(false, CVMType.NOT_IMPLEMENTED, CVMVerifyingEntity.NO_CVM_APPLIED)
    }
  }

  private fun prefs(context: Context) =
      context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
