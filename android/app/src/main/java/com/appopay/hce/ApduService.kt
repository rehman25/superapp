package com.appopay.hce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import android.util.Log

/**
 * The POS end of UnionPay tap-to-pay. Android binds this the moment a terminal selects one of the
 * AIDs in `@xml/apduservice`, whether or not the app is open, and every command/response pair runs
 * on this thread inside the terminal's window (~300–500 ms) — so there is **nothing** here but the
 * hand-off to the SDK. No React Native, no network, no disk beyond the CDCVM flag.
 *
 * Mirrors the reference app's `domain/myService/ApduService.java` (CDCVM = always verified, like it,
 * since 2026-10-07 — see [Hce.OLD_APP_CDCVM]), with one difference:
 *  - a failure returns 6984 ("command not allowed") instead of null, and the APDU bytes are never
 *    logged in a release build — they carry the token cryptogram.
 */
class ApduService : HostApduService() {

  companion object {
    private const val TAG = "AppoHce/Apdu"
    /** SW1SW2 6984 — "command not allowed", the honest answer when the SDK cannot process. */
    private val SW_6984 = byteArrayOf(0x69.toByte(), 0x84.toByte())
  }

  override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
    if (commandApdu == null) return SW_6984

    val sdk = Hce.service()
    if (sdk == null) {
      // the SDK never initialised (no wallet, or no native lib for this ABI) — refuse, do not crash
      Log.w(TAG, "tap ignored: HCE SDK not initialised (${Hce.error ?: "not started"})")
      return SW_6984
    }

    return try {
      sdk.processApdu(commandApdu, Hce.cdcvm(applicationContext)) ?: SW_6984
    } catch (t: Throwable) {
      // NoActiveCardException / NoMoreTokenException / DBNotInitialised / SQL / ApduProcessing —
      // all of them mean "this tap cannot be completed", which is exactly what 6984 tells the POS.
      Log.e(TAG, "APDU processing failed: ${t.javaClass.simpleName}: ${t.message}")
      SW_6984
    }
  }

  override fun onDeactivated(reason: Int) {
    Log.d(TAG, "deactivated, reason=$reason")
    try {
      Hce.service()?.deactivate(reason)
    } catch (t: Throwable) {
      Log.e(TAG, "deactivate failed", t)
    }
  }
}
