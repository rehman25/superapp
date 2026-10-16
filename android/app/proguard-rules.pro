# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# --- AppO: native modules registered by class name / reflection
-keep class com.appopay.nfc.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.swmansion.** { *; }
-keep class com.mrousavy.camera.** { *; }
-keep class com.google.mlkit.** { *; }
-keep class org.reactnative.** { *; }
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod

# --- UnionPay HCE SDK (libs/SDKenhancement2.08-release.aar) -------------------------------------------
# The AAR ships its own consumer rules in proguard.txt (AGP applies them automatically: it keeps
# com.upi.hcesdk.{api,callback,exception,mpp,apdu,orm.database}, com.j256.** and the spongycastle
# classes). These are the host-app side of it:
#  - ApduService is instantiated by the platform from the manifest name, never from our code
#  - the SDK is hardened by Bangcle and loads libbangcle_crypto_tool.so through JNI, so the native
#    entry points and the loader class must keep their names
#  - ORMLite maps the SDK's token/transaction tables by reflection off @DatabaseField
-keep class com.appopay.hce.** { *; }
-keep class com.upi.hcesdk.** { *; }
-keep class com.abl.upi.hcesdk.** { *; }
-keep class com.bangcle.** { *; }
-keepclasseswithmembernames class * { native <methods>; }
-keep class com.j256.ormlite.** { *; }
-keepclassmembers class * { @com.j256.ormlite.field.DatabaseField <fields>; }
-keep class org.bouncycastle.** { *; }
-dontwarn org.bouncycastle.**
-dontwarn org.spongycastle.**
-dontwarn javax.naming.**
# ORMLite compiles against two optional integrations it can live without — JPA annotations and an
# SLF4J log backend. Neither is on the classpath, and without these R8 fails the release build
# outright ("Missing class javax.persistence.Version / org.slf4j.Logger"). The SDK uses ORMLite's
# own annotations and its Android log, so nothing is lost.
-dontwarn javax.persistence.**
-dontwarn org.slf4j.**
