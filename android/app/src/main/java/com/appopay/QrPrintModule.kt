package com.appopay

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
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
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.UIManagerHelper
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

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

  /**
   * Share a rendered view as a picture — the receipt exactly as it is on screen (Moe 2026-10-30: "change the
   * receipt to the same receipt you see when you generate the transaction"; until then Share sent one line of
   * text). The view is drawn on white into a PNG in cache/receipts/ and handed to the system share sheet through
   * [ReceiptFileProvider]; `text` rides along as the caption. Older receipt files are deleted first.
   */
  @ReactMethod
  fun shareView(tag: Double, title: String, text: String, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "Sharing needs the app in the foreground.")
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        val view = UIManagerHelper.getUIManagerForReactTag(reactContext, tag.toInt())?.resolveView(tag.toInt())
        if (view == null || view.width <= 0 || view.height <= 0) {
          promise.reject("NO_VIEW", "The receipt is not on screen.")
          return@runOnUiThread
        }
        val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        view.draw(canvas)

        val dir = File(reactContext.cacheDir, "receipts").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val file = File(dir, "receipt-${System.currentTimeMillis()}.png")
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()

        val uri = FileProvider.getUriForFile(reactContext, "${reactContext.packageName}.receipts", file)
        val send =
            Intent(Intent.ACTION_SEND).apply {
              type = "image/png"
              putExtra(Intent.EXTRA_STREAM, uri)
              if (text.isNotBlank()) putExtra(Intent.EXTRA_TEXT, text)
              clipData = ClipData.newRawUri(title, uri)
              addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        activity.startActivity(Intent.createChooser(send, title))
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("SHARE_FAILED", e.message ?: "Could not share the receipt", e)
      }
    }
  }

  companion object {
    const val NAME = "QrPrint"
  }
}
