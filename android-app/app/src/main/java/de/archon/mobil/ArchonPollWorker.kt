package de.archon.mobil

import android.content.Context
import android.webkit.CookieManager
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

class ArchonPollWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    private data class SparseTask(val id: String, val who: String, val kind: String)

    override fun doWork(): Result {
        val serverUrl = ArchonPrefs.getServerUrl(applicationContext) ?: return Result.success()
        if (!ArchonPrefs.isArchonPollingEnabled(applicationContext)) return Result.success()
        if (!ArchonNotifier.hasNotificationPermission(applicationContext)) return Result.success()

        val cookie = try {
            CookieManager.getInstance().getCookie(serverUrl)
        } catch (_: Throwable) {
            null
        }
        if (cookie.isNullOrBlank()) return Result.success()

        val waiting = mutableListOf<SparseTask>()
        fetchForYou(serverUrl, cookie, waiting)
        fetchApprovals(serverUrl, cookie, waiting)

        val currentIds = waiting.map { it.id }.toSet()
        val previouslyNotified = ArchonPrefs.getNotifiedTaskIds(applicationContext)
        val freshTasks = waiting.filter { it.id !in previouslyNotified }

        freshTasks.take(3).forEach { task ->
            ArchonNotifier.showWaitingTaskNotification(
                applicationContext,
                taskId = task.id,
                who = task.who,
                kind = task.kind
            )
        }

        ArchonPrefs.saveNotifiedTaskIds(applicationContext, currentIds)
        return Result.success()
    }

    private fun fetchForYou(serverUrl: String, cookie: String, out: MutableList<SparseTask>) {
        val body = httpGetJson("$serverUrl/api/needs-me/for-you", cookie) ?: return
        val items = body.optJSONArray("items") ?: return
        for (i in 0 until items.length()) {
            val obj = items.optJSONObject(i) ?: continue
            val id = obj.optString("id", "").trim()
            if (id.isEmpty()) continue
            val actions = obj.optJSONArray("actions")
            val isVideo = jsonArrayContains(actions, "abnehmen")
            val who = obj.optString("who", "Archon")
            out.add(SparseTask(id = id, who = who, kind = if (isVideo) "video" else "approval"))
        }
    }

    private fun fetchApprovals(serverUrl: String, cookie: String, out: MutableList<SparseTask>) {
        val body = httpGetJson("$serverUrl/api/operations/approvals/requests?status=pending", cookie) ?: return
        val list = body.optJSONArray("requests") ?: body.optJSONArray("items") ?: return
        for (i in 0 until list.length()) {
            val obj = list.optJSONObject(i) ?: continue
            val status = obj.optString("status", "pending").lowercase()
            if (status !in setOf("pending", "first_approved", "escalated")) continue
            val taskId = obj.optString("decision_task_id", "").trim()
            val reqId = obj.optString("id", "").trim()
            val id = when {
                taskId.isNotEmpty() -> taskId
                reqId.startsWith("kanban:") -> reqId.removePrefix("kanban:")
                else -> reqId
            }
            if (id.isEmpty()) continue
            val who = obj.optString("requester_id", "").ifBlank { obj.optString("created_by", "Archon") }
            out.add(SparseTask(id = id, who = who, kind = "approval"))
        }
    }

    private fun jsonArrayContains(arr: JSONArray?, needle: String): Boolean {
        if (arr == null) return false
        for (i in 0 until arr.length()) {
            if (arr.optString(i) == needle) return true
        }
        return false
    }

    private fun httpGetJson(urlString: String, cookie: String): JSONObject? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = false
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("Cookie", cookie)
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode !in 200..299) return null
            val text = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use {
                it.readText()
            }
            JSONObject(text)
        } catch (_: Throwable) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    companion object {
        private const val PERIODIC_WORK_NAME = "archon_poll_periodic"
        private const val ONCE_WORK_NAME = "archon_poll_once"

        fun schedulePeriodic(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<ArchonPollWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }

        fun runNow(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<ArchonPollWorker>()
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                ONCE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
