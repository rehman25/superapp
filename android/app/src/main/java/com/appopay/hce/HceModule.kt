package com.appopay.hce

import android.nfc.NfcAdapter
import android.nfc.cardemulation.CardEmulation
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableMap
import com.upi.hcesdk.api.Token
import com.upi.hcesdk.api.TokenState
import com.upi.hcesdk.callback.StatusCallback
import com.upi.hcesdk.mpp.comm.message.TokenKeyType

/**
 * JS ↔ UnionPay HCE SDK. Everything the app needs to manage tokens on this device; the tap itself
 * never comes through here (see [ApduService]).
 *
 * The SDK does not talk to UnionPay by itself — the **app** fetches from the Samilgo switch and
 * feeds the SDK, so each method below has a server counterpart (`src/services/hce.ts` holds the
 * JS side):
 *
 *   fetch_umps_hce_card_info / umps_token_request  → `provision(cardInfo)`
 *   umps_replenish_token_luk                       → `replenishLuk(tokenId, keys)`
 *   umps_token_state_update                        → `setTokenState(tokenId, state)`
 *   umps_additional_processing_result              → read with `transactions()`
 *
 * Every method resolves or rejects — none of them throw into the bridge.
 */
class HceModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  companion object {
    const val NAME = "AppoHce"
    private const val E_UNAVAILABLE = "HCE_UNAVAILABLE"
    private const val E_FAILED = "HCE_FAILED"
  }

  override fun getName(): String = NAME

  /**
   * What this phone can actually do, so the UI is never a dead button:
   * `nfc` (hardware present), `nfcEnabled` (turned on in Settings), `hce` (host card emulation),
   * `ready` (SDK initialised) and `error` (why not).
   */
  @ReactMethod
  fun status(promise: Promise) {
    val out = Arguments.createMap()
    val adapter = try {
      NfcAdapter.getDefaultAdapter(reactContext)
    } catch (t: Throwable) {
      null
    }
    out.putBoolean("nfc", adapter != null)
    out.putBoolean("nfcEnabled", adapter?.isEnabled == true)
    out.putBoolean(
        "hce",
        reactContext.packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_NFC_HOST_CARD_EMULATION),
    )
    out.putBoolean("ready", Hce.ready)
    out.putString("error", Hce.error)
    out.putString("sdkVersion", if (Hce.ready) Hce.sdkVersion() else null)
    out.putString("walletId", Hce.walletId())
    // is the app the phone's selected contactless-payment app? A tap does nothing if it is not.
    out.putBoolean("defaultPaymentApp", isDefaultPaymentService())
    promise.resolve(out)
  }

  /**
   * Initialise the SDK. `MainApplication` already does this at start-up, so this is only needed to
   * retry after a failure or to switch wallet id without a rebuild. Resolves the same map as
   * [status].
   */
  @ReactMethod
  fun init(walletId: String?, promise: Promise) {
    Hce.init(reactContext, walletId)
    status(promise)
  }

  /**
   * The SDK's own properties blob, which `umps_token_request` must carry as `sdk_properties`. It
   * binds the token to this install, so it is fetched fresh every time and never cached in JS.
   */
  @ReactMethod
  fun sdkProperties(promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      sdk.getSDKProperties(
          object : StatusCallback<String, String> {
            override fun success(props: String?) {
              if (props.isNullOrBlank()) promise.reject(E_FAILED, "The SDK returned no properties.")
              else promise.resolve(props)
            }

            override fun failure(error: String?) {
              promise.reject(E_FAILED, error ?: "The SDK properties could not be read.")
            }
          },
      )
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "The SDK properties could not be read", t)
    }
  }

  /**
   * Whether a token still has taps left, and the `lukSecret` that `umps_replenish_token_luk` needs.
   * Both come from the SDK (`tokenValidForProcessing`) — there is no server call for the secret.
   * `tokenId` empty means "the default token".
   */
  @ReactMethod
  fun lukStatus(tokenId: String?, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      val token =
          if (tokenId.isNullOrBlank()) sdk.defaultToken
          else sdk.cardService.getToken(tokenId) ?: Token().apply { tokenID = tokenId }
      if (token == null) return promise.reject(E_FAILED, "No card is provisioned on this phone yet.")
      val r = sdk.tokenValidForProcessing(token)
      promise.resolve(
          Arguments.createMap().apply {
            putString("tokenId", token.tokenID)
            putBoolean("needReplenish", r?.needReplenishTokenLUK ?: true)
            putString("lukSecret", r?.lukSecret)
          },
      )
    } catch (t: Throwable) {
      // NoCardException when nothing is provisioned — a real answer, not a crash
      promise.reject(E_FAILED, t.message ?: "Could not check the card's keys", t)
    }
  }

  /** The tokens provisioned on this device. `activeOnly` filters to the ones usable for a tap. */
  @ReactMethod
  fun tokens(activeOnly: Boolean, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      val list = if (activeOnly) sdk.allActiveTokens else sdk.allTokens
      val defaultId = try {
        sdk.defaultToken?.tokenID
      } catch (t: Throwable) {
        null // NoCardException — nothing provisioned yet
      }
      val out = Arguments.createArray()
      list?.forEach { out.pushMap(tokenMap(it, defaultId)) }
      promise.resolve(out)
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Could not read the tokens", t)
    }
  }

  /**
   * Provision a card. `cardInfo` is the opaque string the switch returns at
   * `resp_info.resp_data.trxInfo.hceInfo.cardInfo` — pass it through untouched, it is the SDK's to
   * parse. Resolves the new token id.
   */
  @ReactMethod
  fun provision(cardInfo: String, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    if (cardInfo.isBlank()) return promise.reject(E_FAILED, "No card info was returned by the switch.")
    try {
      sdk.cardProvision(
          cardInfo,
          object : StatusCallback<String, String> {
            override fun success(tokenId: String?) {
              promise.resolve(tokenId ?: "")
            }

            override fun failure(error: String?) {
              promise.reject(E_FAILED, error ?: "Provisioning was refused.")
            }
          },
      )
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Provisioning failed", t)
    }
  }

  /**
   * Load limited-use keys for a token, so it has taps left. `keys` is an array of
   * `{ atc, limitedUseKey, limitedUseKey2?, derivationData?, dekID?, ttl? }` — exactly the records
   * `umps_replenish_token_luk` returns. Resolves the number of keys the SDK stored.
   */
  @ReactMethod
  fun replenishLuk(tokenId: String, keys: ReadableArray, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    if (keys.size() == 0) return promise.reject(E_FAILED, "The switch returned no keys.")
    try {
      val list = ArrayList<TokenKeyType>(keys.size())
      for (i in 0 until keys.size()) {
        val m = keys.getMap(i) ?: continue
        list.add(
            TokenKeyType().apply {
              atc = m.getString("atc")
              limitedUseKey = m.getString("limitedUseKey")
              limitedUseKey2 = m.getString("limitedUseKey2")
              derivationData = m.getString("derivationData")
              dekID = m.getString("dekID")
              if (m.hasKey("ttl") && !m.isNull("ttl")) ttl = m.getInt("ttl")
            },
        )
      }
      sdk.replenishTokenLUK(
          tokenId,
          list,
          object : StatusCallback<Int, String> {
            override fun success(stored: Int?) {
              promise.resolve(stored ?: 0)
            }

            override fun failure(error: String?) {
              promise.reject(E_FAILED, error ?: "The keys were refused.")
            }
          },
      )
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Could not load the keys", t)
    }
  }

  /** How many taps this token still has keys for — the number a "top up" prompt is driven by. */
  @ReactMethod
  fun lukCount(tokenId: String, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      promise.resolve(sdk.cardService.getLUKsCount(tokenId))
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Could not read the key count", t)
    }
  }

  /** Which token a tap uses. */
  @ReactMethod
  fun setDefaultToken(tokenId: String, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      sdk.setDefaultoken(Token().apply { tokenID = tokenId })
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Could not set the default card", t)
    }
  }

  /**
   * ACTIVE / SUSPENDED / DELETED. `remote = true` uses the SDK's own lifecycle call (it tells the
   * host); `false` only writes the local state, for mirroring a change the switch already made via
   * `umps_token_state_update`.
   */
  @ReactMethod
  fun setTokenState(tokenId: String, state: String, remote: Boolean, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    val target = when (state.uppercase()) {
      "ACTIVE" -> TokenState.ACTIVE
      "SUSPENDED" -> TokenState.SUSPENDED
      "DELETED" -> TokenState.DELETED
      else -> return promise.reject(E_FAILED, "Unknown token state '$state'")
    }
    try {
      if (remote) sdk.lifecycleManagement(tokenId, target)
      else com.upi.hcesdk.api.service.HceApiService.localLifecycleManagement(tokenId, target)
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "The card state could not be changed", t)
    }
  }

  /** The tap history the SDK holds on this device. `pending` = only the ones not yet uploaded. */
  @ReactMethod
  fun transactions(pendingOnly: Boolean, promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      val out = Arguments.createArray()
      sdk.getAllTransactions(
          if (pendingOnly) com.upi.hcesdk.api.Transaction.PENDING
          else com.upi.hcesdk.api.Transaction.UPLOADED,
      )?.forEach { t ->
        out.pushMap(
            Arguments.createMap().apply {
              putString("tokenId", t.tokenID)
              putString("maskedPan", t.maskedPan)
              // amount is in minor units (cents) — formatted on the JS side
              putDouble("amount", t.amount.toDouble())
              putString("currencyCode", t.currencyCode)
              putString("dateTime", t.dateTime)
              putBoolean("approved", t.isApproved)
              putString("cvm", t.cvm?.name)
              putString("cryptogram", t.cryptogram)
            },
        )
      }
      promise.resolve(out)
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "Could not read the tap history", t)
    }
  }

  /**
   * Tell the SDK the customer just proved who they are in the app (PIN or biometric), so the next
   * tap within 5 minutes carries a real CDCVM instead of making the terminal ask for a PIN.
   * Call it right after a successful in-app PIN check — never speculatively.
   */
  @ReactMethod
  fun setCardholderVerified(verified: Boolean, promise: Promise) {
    if (verified) Hce.markCardholderVerified(reactContext) else Hce.clearCardholderVerified(reactContext)
    promise.resolve(true)
  }

  /** Delete expired tokens / trim the transaction log. Cheap; safe to call on app start. */
  @ReactMethod
  fun houseKeeping(promise: Promise) {
    val sdk = Hce.service() ?: return promise.reject(E_UNAVAILABLE, unavailable())
    try {
      sdk.doHouseKeeping()
      promise.resolve(true)
    } catch (t: Throwable) {
      promise.reject(E_FAILED, t.message ?: "House-keeping failed", t)
    }
  }

  private fun tokenMap(t: Token, defaultId: String?): WritableMap =
      Arguments.createMap().apply {
        putString("tokenId", t.tokenID)
        putString("maskedTokenPan", t.maskedTokenPan)
        putString("maskedRealPan", t.maskedRealPan)
        putString("expiry", t.expiry)
        putString("state", t.tokenState?.name)
        putBoolean("isDefault", defaultId != null && defaultId == t.tokenID)
        putInt(
            "luks",
            try {
              Hce.service()?.cardService?.getLUKsCount(t.tokenID) ?: 0
            } catch (e: Throwable) {
              0
            },
        )
      }

  /**
   * Ask the customer to make this app the phone's tap-to-pay app — the old app's NFCTapFragment /
   * HceVirtualToken dialog, same intents: Android 14+ only allows the NFC payment settings page,
   * older versions get the system "Use <app> for tap & pay?" prompt for our ApduService.
   */
  @ReactMethod
  fun openDefaultPaymentSettings(promise: Promise) {
    try {
      val component =
          android.content.ComponentName(reactContext.packageName, ApduService::class.java.name)
      val intent =
          if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            android.content.Intent(android.provider.Settings.ACTION_NFC_PAYMENT_SETTINGS)
          } else {
            android.content.Intent(CardEmulation.ACTION_CHANGE_DEFAULT).apply {
              putExtra(CardEmulation.EXTRA_CATEGORY, CardEmulation.CATEGORY_PAYMENT)
              putExtra(CardEmulation.EXTRA_SERVICE_COMPONENT, component)
            }
          }
      val activity = reactContext.currentActivity
      if (activity != null) activity.startActivity(intent)
      else reactContext.startActivity(intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(true)
    } catch (t: Throwable) {
      // some OEMs hide one of the two screens — fall back to the general NFC settings
      try {
        val fallback = android.content.Intent(android.provider.Settings.ACTION_NFC_SETTINGS)
            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        reactContext.startActivity(fallback)
        promise.resolve(true)
      } catch (t2: Throwable) {
        promise.reject(E_FAILED, t2.message ?: "Settings could not be opened", t2)
      }
    }
  }

  /** Is this app the phone's selected tap-to-pay app? Without that, a tap never reaches us. */
  private fun isDefaultPaymentService(): Boolean = try {
    val adapter = NfcAdapter.getDefaultAdapter(reactContext) ?: return false
    val component =
        android.content.ComponentName(reactContext.packageName, ApduService::class.java.name)
    CardEmulation.getInstance(adapter).isDefaultServiceForCategory(component, CardEmulation.CATEGORY_PAYMENT)
  } catch (t: Throwable) {
    false
  }

  private fun unavailable(): String =
      Hce.error?.let { "Tap to pay is not available on this phone ($it)." }
          ?: "Tap to pay is not ready on this phone yet."
}
