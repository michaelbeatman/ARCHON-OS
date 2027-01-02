package de.archon.mobil

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.webkit.CookieManager
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Variante B: Optionaler Zugriff auf Android-Systembenachrichtigungen.
 *
 * Sicherheitsregeln:
 * - Standardmaessig AUS (striktes Opt-in ueber ArchonPrefs).
 * - Filtert eigene App, System-UI, laufende/Medien-Benachrichtigungen sowie
 *   sensible Banking-, TAN-, Passwortmanager- und Authenticator-Apps lokal vorab.
 * - Sendet ausschliesslich im Hintergrund (Single-Thread-Executor), fail-silent.
 */
class ArchonNotificationListener : NotificationListenerService() {

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()
    private val recentFingerprints = ConcurrentHashMap<String, Long>()

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val ctx = applicationContext
        if (!ArchonPrefs.isNotificationForwardingEnabled(ctx)) return
        val serverUrl = ArchonPrefs.getServerUrl(ctx) ?: return

        val notification = sbn.notification ?: return
        if (isOngoingOrSystemNoise(sbn, notification)) return

        val pkg = sbn.packageName?.trim() ?: return
        if (isIgnoredOrSensitivePackage(pkg)) return

        val extras = notification.extras ?: return
        val rawTitle = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val rawBig = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        val rawText = rawBig ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""

        val title = sanitizeText(rawTitle, MAX_TITLE_LEN)
        val textPreview = sanitizeText(rawText, MAX_PREVIEW_LEN)
        if (title.isEmpty() && textPreview.isEmpty()) return

        val fingerprint = "$pkg|$title|$textPreview"
        val nowMs = System.currentTimeMillis()
        val prevMs = recentFingerprints[fingerprint]
        if (prevMs != null && (nowMs - prevMs) < DEDUP_WINDOW_MS) return
        recentFingerprints[fingerprint] = nowMs
        pruneRecent(nowMs)

        val appLabel = resolveAppLabel(pkg)
        val postedIso = Instant.ofEpochMilli(if (sbn.postTime > 0) sbn.postTime else nowMs).toString()
        val deviceLabel = ArchonPrefs.getDeviceLabel(ctx)

        executor.execute {
            sendToArchon(
                serverUrl = serverUrl,
                packageName = pkg,
                appLabel = appLabel,
                title = title,
                textPreview = textPreview,
                postedAt = postedIso,
                deviceLabel = deviceLabel
            )
        }
    }

    private fun isOngoingOrSystemNoise(sbn: StatusBarNotification, notification: Notification): Boolean {
        if (sbn.isOngoing) return true
        val flags = notification.flags
        if ((flags and Notification.FLAG_ONGOING_EVENT) != 0) return true
        if ((flags and Notification.FLAG_FOREGROUND_SERVICE) != 0) return true
        if ((flags and Notification.FLAG_GROUP_SUMMARY) != 0) return true
        val cat = notification.category
        return cat in IGNORED_CATEGORIES
    }

    private fun isIgnoredOrSensitivePackage(pkg: String): Boolean {
        val lower = pkg.lowercase()
        if (lower == applicationContext.packageName.lowercase() || lower == "de.archon.mobil") {
            return true
        }
        if (lower in IGNORED_SYSTEM_PACKAGES) return true
        for (needle in SENSITIVE_SUBSTRINGS) {
            if (lower.contains(needle)) return true
        }
        val segments = lower.split('.', '_', '-', ':')
        return segments.any { it in SENSITIVE_SEGMENTS }
    }

    private fun resolveAppLabel(pkg: String): String {
        return try {
            val appInfo = packageManager.getApplicationInfo(pkg, 0)
            sanitizeText(packageManager.getApplicationLabel(appInfo).toString(), 120)
        } catch (_: Throwable) {
            pkg.take(120)
        }
    }

    private fun sanitizeText(raw: String, maxLen: Int): String {
        val cleaned = CONTROL_SPACE_REGEX.replace(raw, " ")
            .let { CONTROL_STRIP_REGEX.replace(it, "") }
            .trim()
        return if (cleaned.length > maxLen) cleaned.substring(0, maxLen) else cleaned
    }

    private fun pruneRecent(nowMs: Long) {
        if (recentFingerprints.size <= 128) return
        val iter = recentFingerprints.entries.iterator()
        while (iter.hasNext()) {
            val entry = iter.next()
            if (nowMs - entry.value > DEDUP_WINDOW_MS) {
                iter.remove()
            }
        }
    }

    private fun sendToArchon(
        serverUrl: String,
        packageName: String,
        appLabel: String,
        title: String,
        textPreview: String,
        postedAt: String,
        deviceLabel: String
    ) {
        val cookie = try {
            CookieManager.getInstance().getCookie(serverUrl)
        } catch (_: Throwable) {
            null
        }
        if (cookie.isNullOrBlank()) return

        val payload = JSONObject().apply {
            put("package_name", packageName)
            put("app_label", appLabel)
            put("title", title)
            put("text_preview", textPreview)
            put("posted_at", postedAt)
            put("device_label", deviceLabel)
        }

        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$serverUrl/api/mobil/system-notifications").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                instanceFollowRedirects = false
                doOutput = true
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Cookie", cookie)
            }
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }
            // Antwortcode lesen, damit Request sauber abgeschlossen wird (fail-silent)
            conn.responseCode
        } catch (_: Throwable) {
            // Offline oder Server nicht erreichbar -> still verwerfen
        } finally {
            conn?.disconnect()
        }
    }

    companion object {
        private const val MAX_TITLE_LEN = 160
        private const val MAX_PREVIEW_LEN = 400
        private const val DEDUP_WINDOW_MS = 10_000L

        private val CONTROL_SPACE_REGEX = Regex("[\\r\\n\\t]+")
        private val CONTROL_STRIP_REGEX = Regex("[\\x00-\\x1F\\x7F-\\x9F\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFEFF]")

        private val IGNORED_CATEGORIES = setOf(
            Notification.CATEGORY_TRANSPORT,
            Notification.CATEGORY_SERVICE,
            Notification.CATEGORY_PROGRESS,
            Notification.CATEGORY_SYSTEM
        )

        private val IGNORED_SYSTEM_PACKAGES = setOf(
            "android",
            "com.android.systemui",
            "com.android.settings",
            "com.android.providers.downloads",
            "com.google.android.gms",
            "com.samsung.android.app.aodservice",
            "com.sec.android.app.launcher",
            "com.samsung.android.incallui",
            "com.spotify.music"
        )

        private val SENSITIVE_SUBSTRINGS = listOf(
            "de.archon.mobil",
            "authenticator",
            "bitwarden",
            "onepassword",
            "1password",
            "keepass",
            "dashlane",
            "lastpass",
            "nordpass",
            "protonpass",
            "enpass",
            "sparkasse",
            "pushtan",
            "phototan",
            "chiptan",
            "securego",
            "tan2go",
            "paypal",
            "commerzbank",
            "deutschebank",
            "postbank",
            "volksbank",
            "consorsbank",
            "comdirect",
            "traderepublic",
            "trade.republic",
            "revolut",
            "klarna",
            "number26",
            "authy",
            "duosecurity",
            "starfinanz",
            "finanzassistent"
        )

        private val SENSITIVE_SEGMENTS = setOf(
            "dkb", "ing", "n26", "vr", "vrbanking", "bank", "banking",
            "tan", "totp", "otp", "fido", "passkey", "password", "passwords",
            "vault", "wallet", "finanzen", "finance", "broker", "scalable",
            "wise", "bunq", "vivid", "c24", "sparda", "targobank",
            "santander", "hypovereinsbank", "unicredit", "barclays", "amex"
        )
    }
}
