package com.appopay

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // the app's own native modules (QrPrint)
          add(AppoNativePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // UnionPay HCE: this must happen before any tap, and Android starts this process from the NFC
    // intent too — so onCreate() is the only place that is guaranteed to run first. Hce.init never
    // throws; it records the reason and HceModule.status() reports it to JS (expected to fail on
    // x86_64, where the 2.08 AAR ships no native library).
    com.appopay.hce.Hce.init(this)
    loadReactNative(this)
    // Debug builds only: lets Chrome on a connected PC inspect the app's WebViews (AppO Social's H5
    // page) from chrome://inspect — react-native-webview does not turn this on by itself.
    if (BuildConfig.DEBUG) android.webkit.WebView.setWebContentsDebuggingEnabled(true)
  }
}
