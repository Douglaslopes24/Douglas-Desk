package com.douglaslopes.desk

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import kotlin.concurrent.thread

/** O painel em tela cheia (WebView), sempre com a tela ligada. Reencontra o PC sozinho se a conexão cair. */
class DeckActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private var url = ""; private var name = ""; private var pcId = ""
    private val ui = Handler(Looper.getMainLooper())
    @Volatile private var recovering = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        url = intent.getStringExtra(EXTRA_URL) ?: return finish()
        name = intent.getStringExtra(EXTRA_NAME) ?: ""
        pcId = intent.getStringExtra(EXTRA_PC) ?: ""
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        web = WebView(this)
        web.setBackgroundColor(getColor(R.color.bg))
        setContentView(web)
        CookieManager.getInstance().setAcceptCookie(true)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false); builtInZoomControls = false
            allowFileAccess = false; allowContentAccess = false
            userAgentString = "$userAgentString DouglasDeskApp/${BuildConfig.VERSION_NAME}"
        }
        web.isHapticFeedbackEnabled = true
        web.addJavascriptInterface(Bridge(), "DDApp")
        web.webViewClient = object : WebViewClient() {
            // só a página do próprio PC abre aqui; links de fora vão para o navegador
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val target = req.url; val base = Uri.parse(url)
                if (target.host == base.host && target.port == base.port) return false
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, target)) }
                return true
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, err: WebResourceError) {
                if (req.isForMainFrame) recover()
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() = menu() })
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(url)
        immersive()
    }

    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); web.saveState(out) }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) immersive() }
    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { web.onPause(); super.onPause() }
    override fun onDestroy() { web.removeJavascriptInterface("DDApp"); web.destroy(); super.onDestroy() }

    private fun immersive() {
        WindowInsetsControllerCompat(window, web).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
    }

    /** Conexão caiu: procura o PC de novo (talvez com outro IP) e recarrega. */
    private fun recover() {
        if (recovering) return
        recovering = true
        val store = PcStore(this)
        val pc = store.all().firstOrNull { pcId.isNotEmpty() && it.id == pcId }
        thread {
            var next: String? = null
            for (i in 0 until 60) {
                if (isFinishing || isDestroyed) break
                if (pc == null) {
                    val u = Uri.parse(url)
                    if (Connector.ping(u.host ?: "", u.port) != null) { next = url; break }
                } else {
                    val f = Connector.find(pc, includeUsb = false)
                    if (f != null) {
                        pc.lastHost = f.host; pc.port = f.port; pc.lastUsed = System.currentTimeMillis(); store.save(pc)
                        next = "http://${f.host}:${f.port}/?k=${pc.key}"; break
                    }
                }
                Thread.sleep(3000)
            }
            ui.post {
                recovering = false
                if (next != null && !isDestroyed) { url = next!!; web.loadUrl(url) }
            }
        }
    }

    private fun menu() {
        AlertDialog.Builder(this).setTitle(name.ifEmpty { "Douglas Desk" })
            .setItems(arrayOf("Recarregar painel", "Trocar de computador", "Sair")) { _, which ->
                when (which) {
                    0 -> web.reload()
                    1 -> { startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.EXTRA_MANUAL, true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)); finish() }
                    2 -> finishAffinity()
                }
            }.show()
    }

    /** Chamado pelo painel (deck.js). Só a página do PC carrega neste WebView. */
    inner class Bridge {
        @JavascriptInterface fun menu() { ui.post { this@DeckActivity.menu() } }
        @JavascriptInterface fun lost() { ui.post { recover() } }
        @JavascriptInterface fun haptic(kind: String) { ui.post { web.performHapticFeedback(if (kind == "long") HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.VIRTUAL_KEY, HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING) } }
        @JavascriptInterface fun version(): String = BuildConfig.VERSION_NAME
    }

    companion object {
        const val EXTRA_URL = "url"; const val EXTRA_NAME = "name"; const val EXTRA_PC = "pc"
    }
}
