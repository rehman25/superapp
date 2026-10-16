package com.appopay

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * The mobile side of the customer portal's QR "Print" button: renders a small HTML page (title,
 * subtitle, QR image as a data URI) in an off-screen WebView and hands it to Android's print
 * framework, which offers "Save as PDF" and any installed printer.
 *
 * The WebView has to be created on the UI thread and kept referenced until its print adapter
 * has been passed to the PrintManager.
 */
class QrPrintModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private var pending: WebView? = null

  override fun getName(): String = NAME

  @ReactMethod
  fun print(jobName: String, html: String, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Printing needs the app in the foreground.")
      return
    }
    Handler(Looper.getMainLooper()).post {
      try {
        val view = WebView(activity)
        view.webViewClient =
            object : WebViewClient() {
              private var sent = false

              override fun onPageFinished(page: WebView, url: String?) {
                if (sent) return
                sent = true
                val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                manager.print(
                    jobName,
                    page.createPrintDocumentAdapter(jobName),
                    PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build(),
                )
                pending = null
                promise.resolve(true)
              }
            }
        pending = view
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
      } catch (e: Exception) {
        pending = null
        promise.reject("PRINT_FAILED", e.message ?: "Could not print", e)
      }
    }
  }

  companion object {
    const val NAME = "QrPrint"
  }
}
