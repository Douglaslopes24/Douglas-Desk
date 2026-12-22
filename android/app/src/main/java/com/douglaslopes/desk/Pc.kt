package com.douglaslopes.desk

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject

/** Um PC com o Douglas Desk. `id` é o identificador fixo do PC; `hosts` são os IPs conhecidos. */
data class Pc(
    val id: String,
    var name: String,
    var port: Int,
    var key: String,
    var hosts: MutableList<String>,
    var lastHost: String = "",
    var lastUsed: Long = 0L,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id).put("name", name).put("port", port).put("key", key)
        .put("hosts", JSONArray(hosts)).put("lastHost", lastHost).put("lastUsed", lastUsed)

    companion object {
        fun fromJson(o: JSONObject): Pc = Pc(
            id = o.optString("id"), name = o.optString("name"), port = o.optInt("port", 8765), key = o.optString("key"),
            hosts = o.optJSONArray("hosts")?.let { a -> MutableList(a.length()) { a.getString(it) } } ?: mutableListOf(),
            lastHost = o.optString("lastHost"), lastUsed = o.optLong("lastUsed"),
        )

        private val IP = Regex("^[0-9a-fA-F:.]{3,45}$")
        private val KEY = Regex("^[0-9a-f]{12}$")

        /**
         * Lê o conteúdo do QR code. Aceita:
         *  - douglasdesk://pair?id=…&n=…&p=8765&k=…&h=192.168.0.10,10.0.0.5  (QR do aplicativo)
         *  - http://192.168.0.10:8765/?k=…                                    (QR do navegador)
         */
        fun fromQr(text: String): Pc? {
            val u = runCatching { Uri.parse(text.trim()) }.getOrNull() ?: return null
            return when {
                u.scheme == "douglasdesk" && u.host == "pair" -> {
                    val key = u.getQueryParameter("k") ?: return null
                    val port = u.getQueryParameter("p")?.toIntOrNull() ?: return null
                    val hosts = (u.getQueryParameter("h") ?: "").split(",").map { it.trim() }.filter { IP.matches(it) }
                    if (!KEY.matches(key) || port !in 1..65535) return null
                    Pc(id = (u.getQueryParameter("id") ?: "").take(40), name = (u.getQueryParameter("n") ?: "PC").take(60), port = port, key = key, hosts = hosts.toMutableList())
                }
                u.scheme == "http" && u.getQueryParameter("k") != null -> {
                    val key = u.getQueryParameter("k")!!
                    val host = u.host ?: return null
                    if (!KEY.matches(key) || !IP.matches(host)) return null
                    Pc(id = "", name = host, port = if (u.port > 0) u.port else 8765, key = key, hosts = mutableListOf(host))
                }
                else -> null
            }
        }
    }
}

/** PCs salvos no celular (SharedPreferences). */
class PcStore(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("pcs", Context.MODE_PRIVATE)

    fun all(): List<Pc> = runCatching {
        val a = JSONArray(prefs.getString("list", "[]"))
        List(a.length()) { Pc.fromJson(a.getJSONObject(it)) }.sortedByDescending { it.lastUsed }
    }.getOrDefault(emptyList())

    fun save(pc: Pc) {
        val list = all().filterNot { (pc.id.isNotEmpty() && it.id == pc.id) || (pc.id.isEmpty() && it.id.isEmpty() && it.hosts == pc.hosts) }.toMutableList()
        list.add(0, pc)
        prefs.edit().putString("list", JSONArray(list.take(10).map { it.toJson() }).toString()).apply()
    }

    fun remove(pc: Pc) {
        prefs.edit().putString("list", JSONArray(all().filterNot { it.id == pc.id && it.hosts == pc.hosts }.map { it.toJson() }).toString()).apply()
    }

    /** Junta o que veio de um QR novo com o que já estava salvo do mesmo PC. */
    fun merge(pc: Pc): Pc {
        val old = all().firstOrNull { pc.id.isNotEmpty() && it.id == pc.id } ?: return pc
        val hosts = (pc.hosts + old.hosts).distinct().take(8).toMutableList()
        return pc.copy(hosts = hosts, lastHost = old.lastHost)
    }
}
