package com.douglaslopes.desk

import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException
import java.net.URL
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Encontra o PC: testa os endereços conhecidos ao mesmo tempo e, se nenhum responder, procura na rede. */
object Connector {
    const val DISCOVERY_PORT = 8766
    const val USB_HOST = "localhost"

    data class Found(val host: String, val port: Int, val name: String, val deskId: String)

    /** GET /dd-ping: confirma que é o Douglas Desk (e o PC certo, quando o id é conhecido). */
    fun ping(host: String, port: Int, timeoutMs: Int = 1500): JSONObject? = runCatching {
        val h = if (host.contains(':')) "[$host]" else host
        val c = URL("http://$h:$port/dd-ping").openConnection() as HttpURLConnection
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs; c.useCaches = false
        try {
            if (c.responseCode != 200) return null
            val j = JSONObject(c.inputStream.bufferedReader().use { it.readText().take(2000) })
            if (j.optString("app") == "douglas-desk") j else null
        } finally { c.disconnect() }
    }.getOrNull()

    fun find(pc: Pc, includeUsb: Boolean = true, onStep: (String) -> Unit = {}): Found? {
        val candidates = (listOf(pc.lastHost) + pc.hosts + (if (includeUsb) listOf(USB_HOST) else emptyList())).filter { it.isNotEmpty() }.distinct()
        onStep("Procurando ${pc.name}…")
        probeAll(candidates, pc.port, pc.id)?.let { return it }
        // IP mudou (roteador deu outro endereço): pergunta na rede quem é o Douglas Desk
        onStep("Procurando o PC na rede…")
        return discover(1800).firstOrNull { pc.id.isEmpty() || it.deskId == pc.id }?.let { f ->
            ping(f.host, f.port)?.let { f }
        }
    }

    private fun probeAll(hosts: List<String>, port: Int, deskId: String): Found? {
        if (hosts.isEmpty()) return null
        val pool = Executors.newFixedThreadPool(hosts.size.coerceAtMost(8))
        val cs = ExecutorCompletionService<Found?>(pool)
        hosts.forEach { h ->
            cs.submit {
                val j = ping(h, port) ?: return@submit null
                val desk = j.optString("desk")
                if (deskId.isNotEmpty() && desk.isNotEmpty() && desk != deskId) null else Found(h, port, j.optString("name"), desk)
            }
        }
        try {
            repeat(hosts.size) {
                val r = cs.poll(2500, TimeUnit.MILLISECONDS)?.get() ?: return@repeat
                return r
            }
            return null
        } finally { pool.shutdownNow() }
    }

    /** Pergunta por broadcast UDP; cada Douglas Desk com Wi-Fi ligado responde com nome, id e porta. */
    fun discover(waitMs: Int): List<Found> {
        val out = LinkedHashMap<String, Found>()
        runCatching {
            DatagramSocket().use { s ->
                s.broadcast = true; s.soTimeout = 300
                val msg = "DDDISCOVER 1".toByteArray()
                val targets = mutableSetOf(InetAddress.getByName("255.255.255.255"))
                NetworkInterface.getNetworkInterfaces()?.toList()?.filter { it.isUp && !it.isLoopback }?.forEach { ni ->
                    ni.interfaceAddresses.mapNotNullTo(targets) { it.broadcast }
                }
                targets.forEach { t -> runCatching { s.send(DatagramPacket(msg, msg.size, t, DISCOVERY_PORT)) } }
                val buf = ByteArray(2048); val end = System.currentTimeMillis() + waitMs
                while (System.currentTimeMillis() < end) {
                    val p = DatagramPacket(buf, buf.size)
                    try { s.receive(p) } catch (_: SocketTimeoutException) { continue }
                    runCatching {
                        val j = JSONObject(String(p.data, 0, p.length))
                        if (j.optString("app") == "douglas-desk") {
                            val host = p.address.hostAddress ?: return@runCatching
                            out[j.optString("desk") + host] = Found(host, j.optInt("port", 8765), j.optString("name"), j.optString("desk"))
                        }
                    }
                }
            }
        }
        return out.values.toList()
    }
}
