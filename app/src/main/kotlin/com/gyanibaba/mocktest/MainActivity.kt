package com.gyanibaba.mocktest

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.charset.StandardCharsets

class MainActivity : Activity() {

    companion object {
        private const val TAG = "GyaniBabaApp"
        private const val REQ_PICK_DOCUMENT = 1001
        private const val REQ_PICK_LOGO = 1002
        private const val REQ_PICK_BACKUP = 1003
        private const val REQ_EXPORT_BACKUP = 1004
        private const val STATE_FILE_NAME = "gyani_baba_state.json"
    }

    private var webView: WebView? = null
    private var pendingExportJson: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Root container with Royal Navy background so Android 15 edge-to-edge bars look seamless
        val root = FrameLayout(this).apply {
            setBackgroundColor(0xFF071A2F.toInt())
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        // Safely apply system bar padding (prevents overlap on Android 15 / edge-to-edge devices)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()
                )
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                insets
            }
        } else {
            @Suppress("DEPRECATION")
            root.setOnApplyWindowInsetsListener { view, insets ->
                view.setPadding(
                    insets.systemWindowInsetLeft,
                    insets.systemWindowInsetTop,
                    insets.systemWindowInsetRight,
                    insets.systemWindowInsetBottom
                )
                insets
            }
        }

        setContentView(root)

        // Configure dark navy status/navigation bars safely after setContentView
        root.post {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    window.insetsController?.setSystemBarsAppearance(
                        0,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    )
                }
                if (Build.VERSION.SDK_INT < 35) {
                    @Suppress("DEPRECATION")
                    window.statusBarColor = 0xFF071A2F.toInt()
                    @Suppress("DEPRECATION")
                    window.navigationBarColor = 0xFF071A2F.toInt()
                }
            } catch (t: Throwable) {
                Log.w(TAG, "System bar styling skipped: ${t.message}")
            }
        }

        try {
            val wv = WebView(this).apply {
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
                setBackgroundColor(0xFF071A2F.toInt())
                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    allowFileAccess = true
                    allowContentAccess = true
                    builtInZoomControls = false
                    displayZoomControls = false
                    useWideViewPort = true
                    loadWithOverviewMode = true
                    textZoom = 100
                    cacheMode = WebSettings.LOAD_DEFAULT
                }
                webChromeClient = object : WebChromeClient() {
                    override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                        if (consoleMessage != null) {
                            Log.d(TAG, "JS [${consoleMessage.messageLevel()}] ${consoleMessage.message()}")
                        }
                        return true
                    }
                }
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(
                        view: WebView?,
                        request: WebResourceRequest?
                    ): Boolean {
                        return false
                    }

                    override fun onReceivedError(
                        view: WebView?,
                        request: WebResourceRequest?,
                        error: WebResourceError?
                    ) {
                        super.onReceivedError(view, request, error)
                        Log.e(TAG, "WebView error: ${error?.description}")
                    }
                }
                addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            }

            webView = wv
            root.addView(wv)

            if (savedInstanceState == null) {
                val htmlContent = try {
                    assets.open("index.html").bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
                } catch (_: Throwable) {
                    null
                }
                if (!htmlContent.isNullOrBlank()) {
                    wv.loadDataWithBaseURL(
                        "https://gyanibaba.local/",
                        htmlContent,
                        "text/html",
                        "UTF-8",
                        null
                    )
                } else {
                    wv.loadUrl("file:///android_asset/index.html")
                }
            } else {
                wv.restoreState(savedInstanceState)
            }
        } catch (t: Throwable) {
            Log.e(TAG, "WebView init failed", t)
            val errView = TextView(this).apply {
                setTextColor(0xFFFFE08A.toInt())
                textSize = 15f
                gravity = Gravity.CENTER
                setPadding(48, 48, 48, 48)
                text = "Gyani Baba એપ શરૂ કરવામાં ભૂલ આવી:\n${t.javaClass.simpleName}: ${t.message ?: "Android System WebView અપડેટ કરો."}"
            }
            root.addView(errView)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        try {
            webView?.saveState(outState)
        } catch (_: Throwable) {
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val wv = webView
        if (wv == null) {
            @Suppress("DEPRECATION")
            super.onBackPressed()
            return
        }
        wv.evaluateJavascript(
            "try { window.__gyaniHandleBack ? window.__gyaniHandleBack() : false } catch(e) { false }"
        ) { result ->
            if (result != "true") {
                runOnUiThread {
                    @Suppress("DEPRECATION")
                    super.onBackPressed()
                }
            }
        }
    }

    override fun onDestroy() {
        try {
            webView?.destroy()
        } catch (_: Throwable) {
        }
        webView = null
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return

        val uri = data.data ?: return
        when (requestCode) {
            REQ_PICK_DOCUMENT -> handleDocumentPicked(uri)
            REQ_PICK_LOGO -> handleLogoPicked(uri)
            REQ_PICK_BACKUP -> handleBackupPicked(uri)
            REQ_EXPORT_BACKUP -> handleExportWrite(uri)
        }
    }

    private fun handleDocumentPicked(uri: Uri) {
        Thread {
            val fileName = getDisplayName(uri) ?: "uploaded_file"
            val mime = contentResolver.getType(uri) ?: ""
            val isPdf = fileName.lowercase().endsWith(".pdf") || mime.contains("pdf", ignoreCase = true)

            val payload = try {
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw IllegalStateException("ફાઇલ ખોલી શકાઈ નથી.")
                var pageCount = 0
                if (isPdf) {
                    try {
                        val cachedPdf = File(cacheDir, "last_picked.pdf")
                        cachedPdf.writeBytes(bytes)
                        pageCount = GeminiPdfOcr.getPageCount(cachedPdf)
                    } catch (_: Throwable) {
                    }
                }
                val res = if (isPdf) {
                    PdfTextExtractor.extractPdfText(bytes)
                } else {
                    PdfTextExtractor.extractPlainText(bytes)
                }
                JSONObject().apply {
                    put("ok", res.ok)
                    put("fileName", fileName)
                    put("isPdf", isPdf)
                    put("pageCount", pageCount)
                    put("method", res.method)
                    put("text", res.text)
                    if (res.error != null) put("error", res.error)
                    if (res.info != null) put("info", res.info)
                    if (res.embeddedFonts.isNotEmpty()) {
                        val fontsJson = JSONObject()
                        for ((k, v) in res.embeddedFonts) fontsJson.put(k, v)
                        put("embeddedFonts", fontsJson)
                    }
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("fileName", fileName)
                    put("isPdf", isPdf)
                    put("pageCount", 0)
                    put("text", "")
                    put("error", "ફાઇલ વાંચવામાં ભૂલ: ${e.message ?: "અજ્ઞાત ભૂલ"}")
                }
            }

            dispatchToJs("window.__onDocumentExtracted", payload.toString())
        }.start()
    }

    private fun handleLogoPicked(uri: Uri) {
        Thread {
            val payload = try {
                val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: throw IllegalStateException("ઈમેજ ખોલી શકાઈ નથી.")
                val original = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                    ?: throw IllegalStateException("ઈમેજ ફોર્મેટ માન્ય નથી.")
                val circular = makeCircularBitmap(original, 320)
                val baos = ByteArrayOutputStream()
                circular.compress(Bitmap.CompressFormat.PNG, 92, baos)
                val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                JSONObject().apply {
                    put("ok", true)
                    put("dataUrl", "data:image/png;base64,$b64")
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", "લોગો લોડ કરવામાં ભૂલ: ${e.message ?: "અજ્ઞાત ભૂલ"}")
                }
            }
            dispatchToJs("window.__onLogoPicked", payload.toString())
        }.start()
    }

    private fun handleBackupPicked(uri: Uri) {
        Thread {
            val payload = try {
                val text = contentResolver.openInputStream(uri)?.use {
                    String(it.readBytes(), StandardCharsets.UTF_8)
                } ?: throw IllegalStateException("બેકઅપ ફાઇલ ખોલી શકાઈ નથી.")
                JSONObject().apply {
                    put("ok", true)
                    put("content", text)
                    put("fileName", getDisplayName(uri) ?: "backup.json")
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", "બેકઅપ વાંચવામાં ભૂલ: ${e.message ?: "અજ્ઞાત ભૂલ"}")
                }
            }
            dispatchToJs("window.__onBackupPicked", payload.toString())
        }.start()
    }

    private fun handleExportWrite(uri: Uri) {
        val json = pendingExportJson ?: return
        pendingExportJson = null
        Thread {
            val ok = try {
                contentResolver.openOutputStream(uri)?.use {
                    it.write(json.toByteArray(StandardCharsets.UTF_8))
                }
                true
            } catch (_: Exception) {
                false
            }
            runOnUiThread {
                Toast.makeText(
                    this,
                    if (ok) "બેકઅપ ફાઇલ સેવ થઈ ગઈ!" else "બેકઅપ સેવ કરવામાં ભૂલ આવી.",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }.start()
    }

    private fun makeCircularBitmap(src: Bitmap, targetSize: Int): Bitmap {
        val minDim = minOf(src.width, src.height)
        val x = (src.width - minDim) / 2
        val y = (src.height - minDim) / 2
        val square = Bitmap.createBitmap(src, x, y, minDim, minDim)
        val scaled = Bitmap.createScaledBitmap(square, targetSize, targetSize, true)

        val output = Bitmap.createBitmap(targetSize, targetSize, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val rect = Rect(0, 0, targetSize, targetSize)
        val radius = targetSize / 2f
        canvas.drawARGB(0, 0, 0, 0)
        canvas.drawCircle(radius, radius, radius - 2f, paint)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
        canvas.drawBitmap(scaled, rect, rect, paint)
        return output
    }

    private fun getDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun dispatchToJs(fnName: String, jsonPayload: String) {
        val quoted = JSONObject.quote(jsonPayload)
        runOnUiThread {
            webView?.evaluateJavascript(
                "try { $fnName(JSON.parse($quoted)); } catch(e) { console.error(e); }",
                null
            )
        }
    }

    inner class AndroidBridge {

        @JavascriptInterface
        fun loadState(): String {
            return try {
                val file = File(filesDir, STATE_FILE_NAME)
                if (file.exists()) file.readText(StandardCharsets.UTF_8) else ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun saveState(json: String): Boolean {
            return try {
                val tmp = File(filesDir, "$STATE_FILE_NAME.tmp")
                val target = File(filesDir, STATE_FILE_NAME)
                tmp.writeText(json, StandardCharsets.UTF_8)
                tmp.renameTo(target)
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun pickDocument() {
            runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/pdf", "text/plain"))
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_PICK_DOCUMENT)
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "ફાઇલ પિકર ખોલી શકાયો નથી.", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun pickLogo() {
            runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_PICK_LOGO)
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "ગેલેરી ખોલી શકાઈ નથી.", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun pickBackupJson() {
            runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain"))
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_PICK_BACKUP)
                } catch (e: Exception) {
                    Toast.makeText(this@MainActivity, "ફાઇલ પિકર ખોલી શકાયો નથી.", Toast.LENGTH_SHORT).show()
                }
            }
        }

        @JavascriptInterface
        fun exportBackupFile(fileName: String, json: String) {
            pendingExportJson = json
            runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "application/json"
                        putExtra(Intent.EXTRA_TITLE, fileName)
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_EXPORT_BACKUP)
                } catch (_: Exception) {
                    shareText(fileName, json)
                }
            }
        }

        @JavascriptInterface
        fun shareText(title: String, text: String) {
            runOnUiThread {
                try {
                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, title)
                        putExtra(Intent.EXTRA_TEXT, text)
                    }
                    startActivity(Intent.createChooser(sendIntent, title))
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun vibrate(ms: Int) {
            try {
                val dur = ms.toLong().coerceIn(10L, 200L)
                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    vm?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                } ?: return

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(dur)
                }
            } catch (_: Exception) {
            }
        }

        @JavascriptInterface
        fun showToast(message: String) {
            runOnUiThread {
                Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show()
            }
        }

        @JavascriptInterface
        fun renderPdfPage(pageIndex: Int) {
            Thread {
                val cachedPdf = File(cacheDir, "last_picked.pdf")
                val total = GeminiPdfOcr.getPageCount(cachedPdf)
                val dataUrl = GeminiPdfOcr.renderPageDataUrl(cachedPdf, pageIndex, 1080)
                val payload = JSONObject().apply {
                    put("ok", dataUrl != null)
                    put("pageIndex", pageIndex)
                    put("pageCount", total)
                    if (dataUrl != null) put("dataUrl", dataUrl)
                }
                dispatchToJs("window.__onPdfPageRendered", payload.toString())
            }.start()
        }

        @JavascriptInterface
        fun startAiPdfRead(apiKey: String, startPage1Based: Int, endPage1Based: Int) {
            ocrCancelledFlag = false
            Thread {
                val cachedPdf = File(cacheDir, "last_picked.pdf")
                val (ok, resultOrErr) = GeminiPdfOcr.readPageRange(
                    pdfFile = cachedPdf,
                    apiKey = apiKey,
                    startPage1Based = startPage1Based,
                    endPage1Based = endPage1Based,
                    isCancelled = { ocrCancelledFlag },
                    onProgress = { done, total, statusText ->
                        val prog = JSONObject().apply {
                            put("done", done)
                            put("total", total)
                            put("statusText", statusText)
                        }
                        dispatchToJs("window.__onAiOcrProgress", prog.toString())
                    }
                )
                val donePayload = JSONObject().apply {
                    put("ok", ok)
                    if (ok) put("text", resultOrErr) else put("error", resultOrErr)
                }
                dispatchToJs("window.__onAiOcrComplete", donePayload.toString())
            }.start()
        }

        @JavascriptInterface
        fun cancelAiPdfRead() {
            ocrCancelledFlag = true
        }

        @JavascriptInterface
        fun getAppVersion(): String = "1.0.7"
    }

    @Volatile
    private var ocrCancelledFlag: Boolean = false
}
