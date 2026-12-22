package com.douglaslopes.desk

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlin.concurrent.thread

/** Tela inicial: escanear o QR do PC, PCs salvos e conexão automática. */
class MainActivity : AppCompatActivity() {
    private lateinit var store: PcStore
    @Volatile private var attempt = 0

    private val scanner = registerForActivityResult(ScanContract()) { r ->
        val text = r.contents ?: return@registerForActivityResult
        val pc = Pc.fromQr(text)
        if (pc == null) toast("Esse QR code não é do Douglas Desk") else connect(store.merge(pc), fromQr = true)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        store = PcStore(this)
        findViewById<TextView>(R.id.version).text = "versão " + BuildConfig.VERSION_NAME
        findViewById<Button>(R.id.scan).setOnClickListener { scan() }
        findViewById<Button>(R.id.usb).setOnClickListener { connectUsb(8765) }
        findViewById<TextView>(R.id.cancel).setOnClickListener { attempt++; showStatus(null, null) }
        renderSaved()
        if (!handleIntent(intent) && savedInstanceState == null && !intent.getBooleanExtra(EXTRA_MANUAL, false)) {
            // abriu o app: conecta sozinho no último PC usado
            store.all().firstOrNull()?.let { connect(it, fromQr = false) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (!handleIntent(intent)) renderSaved()
    }

    /** douglasdesk://pair?… (QR lido pela câmera) ou douglasdesk://usb?p=8765 (aberto pelo PC via cabo). */
    private fun handleIntent(i: Intent?): Boolean {
        val data: Uri = i?.data ?: return false
        if (data.scheme != "douglasdesk") return false
        i.data = null
        return when (data.host) {
            "usb" -> { connectUsb(data.getQueryParameter("p")?.toIntOrNull() ?: 8765); true }
            "pair" -> { Pc.fromQr(data.toString())?.let { connect(store.merge(it), fromQr = true) } ?: toast("Link inválido"); true }
            else -> false
        }
    }

    private fun scan() {
        scanner.launch(ScanOptions().apply {
            setDesiredBarcodeFormats(ScanOptions.QR_CODE)
            setPrompt("Aponte para o QR code em Douglas Desk › Dispositivos")
            setBeepEnabled(false)
            setOrientationLocked(false)
        })
    }

    private fun connectUsb(port: Int) {
        val my = ++attempt
        showStatus("Conectando pelo cabo USB…", "porta $port")
        thread {
            val ok = Connector.ping(Connector.USB_HOST, port, 2500) != null
            runOnUiThread {
                if (my != attempt) return@runOnUiThread
                if (ok) openDeck("http://${Connector.USB_HOST}:$port/", "USB")
                else { showStatus(null, null); dialog("Não achei o PC pelo cabo", "Conecte o cabo com a Depuração USB ligada e deixe o Douglas Desk aberto no PC. Ele prepara a conexão sozinho em alguns segundos.") }
            }
        }
    }

    private fun connect(pc: Pc, fromQr: Boolean) {
        val my = ++attempt
        showStatus("Conectando a ${pc.name}…", if (fromQr) "QR code lido" else "Último PC usado")
        thread {
            val found = Connector.find(pc) { step -> runOnUiThread { if (my == attempt) showStatus(step, pc.name) } }
            runOnUiThread {
                if (my != attempt) return@runOnUiThread
                if (found == null) {
                    showStatus(null, null); renderSaved()
                    dialog("Não encontrei ${pc.name}", "Confira se:\n• o Douglas Desk está aberto no PC;\n• “Permitir acesso pela rede” está ligado em Dispositivos;\n• o celular está no mesmo Wi-Fi do PC;\n• o Firewall do Windows liberou o Douglas Desk.")
                    if (fromQr) store.save(pc.copy(lastUsed = System.currentTimeMillis()))
                    return@runOnUiThread
                }
                if (found.name.isNotEmpty()) pc.name = found.name
                pc.port = found.port
                if (found.host != Connector.USB_HOST) { pc.lastHost = found.host; if (found.host !in pc.hosts) pc.hosts.add(0, found.host) }
                pc.lastUsed = System.currentTimeMillis()
                store.save(pc)
                val h = if (found.host.contains(':')) "[${found.host}]" else found.host
                openDeck(if (found.host == Connector.USB_HOST) "http://$h:${found.port}/" else "http://$h:${found.port}/?k=${pc.key}", pc.name, pc.id)
            }
        }
    }

    private fun openDeck(url: String, name: String, pcId: String = "") {
        showStatus(null, null)
        startActivity(Intent(this, DeckActivity::class.java).putExtra(DeckActivity.EXTRA_URL, url).putExtra(DeckActivity.EXTRA_NAME, name).putExtra(DeckActivity.EXTRA_PC, pcId))
    }

    private fun renderSaved() {
        val list = findViewById<LinearLayout>(R.id.savedList); list.removeAllViews()
        val pcs = store.all()
        findViewById<View>(R.id.savedTitle).visibility = if (pcs.isEmpty()) View.GONE else View.VISIBLE
        val dp = resources.displayMetrics.density
        for (pc in pcs) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
                background = ContextCompat.getDrawable(context, R.drawable.card)
                setPadding((16 * dp).toInt(), (14 * dp).toInt(), (8 * dp).toInt(), (14 * dp).toInt())
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = (8 * dp).toInt() }
                isClickable = true; isFocusable = true
                setOnClickListener { connect(pc, fromQr = false) }
                setOnLongClickListener { confirmRemove(pc); true }
            }
            val texts = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutParams = LinearLayout.LayoutParams(0, -2, 1f) }
            texts.addView(TextView(this).apply { text = pc.name; setTextColor(getColor(R.color.fg)); textSize = 16f; paint.isFakeBoldText = true })
            texts.addView(TextView(this).apply { text = (pc.lastHost.ifEmpty { pc.hosts.firstOrNull() ?: "" }) + ":" + pc.port; setTextColor(getColor(R.color.muted)); textSize = 13f })
            row.addView(texts)
            row.addView(TextView(this).apply { text = "Conectar"; setTextColor(getColor(R.color.accent)); textSize = 14f; paint.isFakeBoldText = true; setPadding((8 * dp).toInt(), 0, (8 * dp).toInt(), 0) })
            list.addView(row)
        }
    }

    private fun confirmRemove(pc: Pc) {
        AlertDialog.Builder(this).setTitle("Esquecer ${pc.name}?").setMessage("Para conectar de novo será preciso escanear o QR code.")
            .setPositiveButton("Esquecer") { _, _ -> store.remove(pc); renderSaved() }.setNegativeButton("Cancelar", null).show()
    }

    private fun showStatus(title: String?, sub: String?) {
        findViewById<View>(R.id.statusBox).visibility = if (title == null) View.GONE else View.VISIBLE
        findViewById<TextView>(R.id.statusTitle).text = title ?: ""
        findViewById<TextView>(R.id.statusSub).text = sub ?: ""
    }

    private fun dialog(t: String, m: String) { if (!isFinishing) AlertDialog.Builder(this).setTitle(t).setMessage(m).setPositiveButton("OK", null).show() }
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

    companion object { const val EXTRA_MANUAL = "manual" }
}
