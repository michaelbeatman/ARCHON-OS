package de.archon.mobil

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object ArchonNotifier {
    const val CHANNEL_ID = "archon_approvals"
    const val EXTRA_TASK_ID = "archon_task_id"

    private val UNSAFE_WHO_REGEX = Regex("[;|`$\\\\/@<>{}\\[\\]€£\\r\\n\\t\\x00-\\x1F]")

    fun ensureChannel(context: Context) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.channel_approvals_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.channel_approvals_desc)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            enableVibration(true)
        }
        manager.createNotificationChannel(channel)
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun sanitizeWho(rawWho: String?): String {
        val cleaned = UNSAFE_WHO_REGEX.replace(rawWho ?: "", " ").trim()
        if (cleaned.isEmpty() || cleaned.length > 36 || cleaned.contains(Regex("\\d{4,}"))) {
            return "Archon"
        }
        return cleaned
    }

    /**
     * Zeigt eine sparsame native Benachrichtigung (nur Wer & Art).
     * Niemals Befehle, Betraege, Kundendaten und niemals einen "Freigeben"-Knopf.
     */
    fun showWaitingTaskNotification(
        context: Context,
        taskId: String,
        who: String?,
        kind: String
    ) {
        if (!hasNotificationPermission(context)) return
        ensureChannel(context)

        val safeWho = sanitizeWho(who)
        val isVideo = kind == "video"
        val title = if (isVideo) "Ein Video ist fertig" else "$safeWho braucht deine Freigabe"
        val text = if (isVideo) "Video-Abnahme wartet" else "Freigabe wartet"

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_TASK_ID, taskId)
        }
        val reqCode = taskId.hashCode()
        val pendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_archon)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .addAction(0, "Ansehen", pendingIntent)
            .build()

        try {
            NotificationManagerCompat.from(context).notify(reqCode, notification)
        } catch (_: SecurityException) {
            // Berechtigung zur Laufzeit entzogen
        }
    }
}
