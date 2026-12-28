package de.archon.mobil

import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build

object ArchonPrefs {
    private const val PREFS_NAME = "archon_mobil_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_NOTIF_FORWARDING = "notification_forwarding_enabled"
    private const val KEY_ARCHON_POLLING = "archon_polling_enabled"
    private const val KEY_DEVICE_LABEL = "device_label"
    private const val KEY_NOTIFIED_IDS = "notified_task_ids"
    private const val MAX_NOTIFIED_IDS = 100

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getServerUrl(context: Context): String? {
        val raw = prefs(context).getString(KEY_SERVER_URL, null) ?: return null
        return validateServerUrl(raw)
    }

    fun setServerUrl(context: Context, rawUrl: String): String? {
        val valid = validateServerUrl(rawUrl) ?: return null
        prefs(context).edit().putString(KEY_SERVER_URL, valid).apply()
        return valid
    }

    /**
     * Erlaubt ausschliesslich HTTPS-Server-URLs oder http://localhost / http://127.0.0.1 fuer Dev.
     */
    fun validateServerUrl(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty() || trimmed.length > 512) return null
        val uri = try {
            Uri.parse(trimmed)
        } catch (_: Throwable) {
            return null
        }
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        if (host.isBlank() || uri.userInfo != null) return null

        val isHttps = scheme == "https"
        val isLocalDev = scheme == "http" && (host == "localhost" || host == "127.0.0.1")
        if (!isHttps && !isLocalDev) return null

        val portPart = if (uri.port != -1) ":${uri.port}" else ""
        return "$scheme://$host$portPart"
    }

    fun isSameServerOrigin(url: String?, serverBaseUrl: String?): Boolean {
        if (url.isNullOrBlank() || serverBaseUrl.isNullOrBlank()) return false
        val target = try { Uri.parse(url) } catch (_: Throwable) { return false }
        val base = try { Uri.parse(serverBaseUrl) } catch (_: Throwable) { return false }
        val tScheme = target.scheme?.lowercase() ?: return false
        val bScheme = base.scheme?.lowercase() ?: return false
        val tHost = target.host?.lowercase() ?: return false
        val bHost = base.host?.lowercase() ?: return false
        if (tScheme != bScheme || tHost != bHost) return false
        return effectivePort(target, tScheme) == effectivePort(base, bScheme)
    }

    private fun effectivePort(uri: Uri, scheme: String): Int {
        if (uri.port != -1) return uri.port
        return if (scheme == "https") 443 else 80
    }

    /** Standardmaessig AUS (striktes Opt-in fuer Variante B). */
    fun isNotificationForwardingEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_NOTIF_FORWARDING, false)

    fun setNotificationForwardingEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_NOTIF_FORWARDING, enabled).apply()
    }

    fun isArchonPollingEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ARCHON_POLLING, true)

    fun setArchonPollingEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_ARCHON_POLLING, enabled).apply()
    }

    fun getDeviceLabel(context: Context): String {
        val saved = prefs(context).getString(KEY_DEVICE_LABEL, null)?.trim()
        if (!saved.isNullOrEmpty()) return saved.take(120)
        val fallback = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
        return if (fallback.isNotEmpty()) fallback.take(120) else "Android-Geraet"
    }

    fun setDeviceLabel(context: Context, label: String) {
        val cleaned = label.replace(Regex("[\\r\\n\\t\\x00-\\x1F]"), " ").trim().take(120)
        prefs(context).edit().putString(KEY_DEVICE_LABEL, cleaned).apply()
    }

    fun getNotifiedTaskIds(context: Context): Set<String> =
        prefs(context).getStringSet(KEY_NOTIFIED_IDS, emptySet())?.toSet() ?: emptySet()

    fun saveNotifiedTaskIds(context: Context, ids: Set<String>) {
        val capped = ids.take(MAX_NOTIFIED_IDS).toSet()
        prefs(context).edit().putStringSet(KEY_NOTIFIED_IDS, capped).apply()
    }
}
