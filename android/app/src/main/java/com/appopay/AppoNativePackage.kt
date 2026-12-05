package com.appopay

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.appopay.device.DeviceModule
import com.appopay.hce.HceModule

/** The app's own native modules (not autolinked): QrPrint, AppoHce (UnionPay tap-to-pay), AppoDevice (fingerprint, country). */
class AppoNativePackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      when (name) {
        QrPrintModule.NAME -> QrPrintModule(reactContext)
        HceModule.NAME -> HceModule(reactContext)
        DeviceModule.NAME -> DeviceModule(reactContext)
        else -> null
      }

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
        QrPrintModule.NAME to
            ReactModuleInfo(
                QrPrintModule.NAME,
                QrPrintModule::class.java.name,
                false, // canOverrideExistingModule
                false, // needsEagerInit
                false, // isCxxModule
                false, // isTurboModule — a classic module, served through the interop layer
            ),
        HceModule.NAME to
            ReactModuleInfo(
                HceModule.NAME,
                HceModule::class.java.name,
                false,
                false,
                false,
                false,
            ),
        DeviceModule.NAME to
            ReactModuleInfo(
                DeviceModule.NAME,
                DeviceModule::class.java.name,
                false,
                false,
                false,
                false,
            ),
    )
  }
}
