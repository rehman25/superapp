package com.appopay

import androidx.core.content.FileProvider

/**
 * The app's own FileProvider subclass (so its manifest entry can never collide with a library's
 * androidx FileProvider). Serves only cache/receipts/ — see res/xml/receipt_paths.xml.
 */
class ReceiptFileProvider : FileProvider()
