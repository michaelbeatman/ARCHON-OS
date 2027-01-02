package de.archon.mobil

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var titleView: TextView

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingMicRequest: PermissionRequest? = null
    private var pendingSharePayload: PendingShare? = null
    private var pendingSharedUri: Uri? = null
    private var lastFailedUrl: String? = null
    private var isShowingOfflinePage: Boolean = false
    private var backInvokedCallback: OnBackInvokedCallback? = null

    private data class PendingShare(
        val title: String,
        val text: String,
        val url: String
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        ArchonNotifier.ensureChannel(this)
        buildRootLayout()
        configureWebView()
        registerBackNavigation()

        handleIncomingIntent(intent, loadImmediately = false)

        val serverUrl = ArchonPrefs.getServerUrl(this)
        if (serverUrl == null) {
            showServerUrlDialog(isFirstSetup = true)
        } else {
            ensureNotificationPermissionIfNeeded()
            ArchonPollWorker.schedulePeriodic(this)
            ArchonPollWorker.runNow(this)
            loadInitialPage(serverUrl)
        }
    }

    override fun onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback?.let { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
        }
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent, loadImmediately = true)
    }

    override fun onResume() {
        super.onResume()
        CookieManager.getInstance().flush()
        if (ArchonPrefs.getServerUrl(this) != null) {
            ArchonPollWorker.runNow(this)
        }
    }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }

    private fun registerBackNavigation() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val cb = OnBackInvokedCallback { handleBackNavigation() }
            backInvokedCallback = cb
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                cb
            )
        }
    }

    private fun handleBackNavigation() {
        if (this::webView.isInitialized && !isShowingOfflinePage && webView.canGoBack()) {
            webView.goBack()
        } else {
            finish()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (this::webView.isInitialized && !isShowingOfflinePage && webView.canGoBack()) {
            webView.goBack()
        } else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    private fun buildRootLayout() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#111827"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            // IME-Insets einbeziehen, damit die Tastatur auf Android 15/16 (targetSdk 36) keine Eingabefelder verdeckt.
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            insets
        }

        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#111827"))
            setPadding(dp(12), dp(2), dp(8), dp(2))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(52)
            )
        }

        titleView = TextView(this).apply {
            text = getString(R.string.app_name)
            setTextColor(Color.parseColor("#F8FAFC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val refreshBtn = Button(this).apply {
            text = "Neu"
            contentDescription = "Seite neu laden"
            setTextColor(Color.parseColor("#22D3EE"))
            setBackgroundColor(Color.TRANSPARENT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            minimumHeight = dp(48)
            minimumWidth = dp(48)
            setOnClickListener {
                pendingSharedUri = null
                val url = ArchonPrefs.getServerUrl(this@MainActivity)
                if (url == null) {
                    showServerUrlDialog(isFirstSetup = true)
                } else if (isShowingOfflinePage || webView.url.isNullOrBlank() || webView.url == "about:blank") {
                    isShowingOfflinePage = false
                    webView.loadUrl(lastFailedUrl ?: "$url/app/mobil")
                } else {
                    webView.reload()
                }
            }
        }

        val settingsBtn = Button(this).apply {
            text = "Einstellungen"
            contentDescription = "Archon Mobil Einstellungen öffnen"
            setTextColor(Color.parseColor("#F8FAFC"))
            setBackgroundColor(Color.TRANSPARENT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            minimumHeight = dp(48)
            minimumWidth = dp(48)
            setOnClickListener { showSettingsDialog() }
        }

        topBar.addView(titleView)
        topBar.addView(refreshBtn)
        topBar.addView(settingsBtn)

        webView = WebView(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            setBackgroundColor(Color.parseColor("#0A0E17"))
        }

        root.addView(topBar)
        root.addView(webView)
        setContentView(root)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieMgr = CookieManager.getInstance()
        cookieMgr.setAcceptCookie(true)
        cookieMgr.setAcceptThirdPartyCookies(webView, false)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val target = request?.url?.toString() ?: return false
                val base = ArchonPrefs.getServerUrl(this@MainActivity) ?: return false
                if (ArchonPrefs.isSameServerOrigin(target, base)) {
                    return false
                }
                openExternalUrl(target)
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!url.isNullOrBlank() && !url.startsWith("about:") && !url.startsWith("data:")) {
                    isShowingOfflinePage = false
                }
                CookieManager.getInstance().flush()
                injectPendingShareIfReady(url)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame != true) return
                val failedUrl = request.url?.toString() ?: ArchonPrefs.getServerUrl(this@MainActivity) ?: ""
                lastFailedUrl = failedUrl.ifBlank { null }
                isShowingOfflinePage = true
                val detail = error?.description?.toString()?.take(160) ?: "Verbindung fehlgeschlagen"
                view?.loadDataWithBaseURL(
                    null,
                    buildOfflineErrorHtml(failedUrl, detail),
                    "text/html",
                    "UTF-8",
                    null
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val base = ArchonPrefs.getServerUrl(this@MainActivity)
                if (!ArchonPrefs.isSameServerOrigin(request.origin?.toString(), base)) {
                    request.deny()
                    return
                }
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) {
                    request.deny()
                    return
                }
                if (hasRecordAudioPermission()) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingMicRequest?.deny()
                    pendingMicRequest = request
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(Manifest.permission.RECORD_AUDIO),
                        REQ_RECORD_AUDIO
                    )
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val sharedUri = pendingSharedUri
                if (sharedUri != null) {
                    pendingSharedUri = null
                    this@MainActivity.filePathCallback?.onReceiveValue(arrayOf(sharedUri))
                    this@MainActivity.filePathCallback = null
                    return true
                }

                val validTypes = fileChooserParams?.acceptTypes
                    ?.map { it.trim() }
                    ?.filter { it.isNotEmpty() && it.contains("/") }
                    ?: emptyList()
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (validTypes.size == 1) validTypes.first() else "*/*"
                    if (validTypes.size > 1) {
                        putExtra(Intent.EXTRA_MIME_TYPES, validTypes.toTypedArray())
                    }
                    if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(
                        Intent.createChooser(intent, "Datei für Archon wählen"),
                        REQ_FILE_CHOOSER
                    )
                    true
                } catch (_: Throwable) {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }
    }

    private fun buildOfflineErrorHtml(failedUrl: String, errorDetail: String): String {
        val safeUrl = TextUtils.htmlEncode(failedUrl.ifBlank { "nicht gesetzt" })
        val safeErr = TextUtils.htmlEncode(errorDetail)
        return """
            <!doctype html>
            <html lang="de">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <style>
                body { margin: 0; padding: 32px 20px; background: #0A0E17; color: #F8FAFC; font: 16px/1.5 system-ui, sans-serif; }
                .card { max-width: 440px; margin: 24px auto; padding: 24px; border-radius: 16px; background: #111827; border: 1px solid #1F2937; }
                h1 { margin: 0 0 10px; font-size: 22px; line-height: 1.25; }
                p { margin: 0 0 14px; color: #CBD5E1; font-size: 15px; }
                ul { margin: 0 0 18px; padding-left: 20px; color: #E2E8F0; font-size: 14px; }
                li { margin-bottom: 6px; }
                .hint { padding: 12px; border-radius: 10px; background: #0F172A; border: 1px solid #334155; font-size: 14px; color: #38BDF8; }
                .meta { margin-top: 16px; font-size: 12px; color: #94A3B8; word-break: break-all; }
              </style>
            </head>
            <body>
              <div class="card">
                <h1>Archon ist gerade nicht erreichbar</h1>
                <p>Die Verbindung zu deinem Server konnte nicht aufgebaut werden. Prüfe kurz diese drei Punkte:</p>
                <ul>
                  <li>Ist <strong>Tailscale</strong> auf deinem Handy eingeschaltet?</li>
                  <li>Läuft dein PC bzw. dein Archon-Server?</li>
                  <li>Stimmt die Adresse oben unter <strong>Einstellungen</strong>?</li>
                </ul>
                <div class="hint">Tippe oben rechts auf <strong>Neu</strong>, um es sofort noch einmal zu versuchen.</div>
                <div class="meta">Adresse: $safeUrl<br>Meldung: $safeErr</div>
              </div>
            </body>
            </html>
        """.trimIndent()
    }

    private fun isSafeSharedContentUri(uri: Uri): Boolean {
        if (!uri.scheme.equals("content", ignoreCase = true)) return false
        val authority = uri.authority?.lowercase() ?: return false
        return !authority.startsWith(packageName.lowercase())
    }

    private fun handleIncomingIntent(intent: Intent?, loadImmediately: Boolean) {
        if (intent == null) return
        val serverUrl = ArchonPrefs.getServerUrl(this)

        val deepLinkTask = intent.getStringExtra(ArchonNotifier.EXTRA_TASK_ID)?.trim()
        if (!deepLinkTask.isNullOrEmpty()) {
            intent.removeExtra(ArchonNotifier.EXTRA_TASK_ID)
            if (loadImmediately && serverUrl != null) {
                webView.loadUrl("$serverUrl/app/mobil?task=${Uri.encode(deepLinkTask)}")
            }
            return
        }

        if (intent.action == Intent.ACTION_SEND) {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim() ?: ""
            val sharedTitle = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim() ?: ""
            val sharedStream = extractStreamUri(intent)

            if (sharedStream != null && isSafeSharedContentUri(sharedStream)) {
                pendingSharedUri = sharedStream
                Toast.makeText(
                    this,
                    "Geteilte Datei bereit: Im Senden-Tab Datei wählen antippen.",
                    Toast.LENGTH_LONG
                ).show()
            }
            if (sharedText.isNotEmpty() || sharedTitle.isNotEmpty()) {
                val urlMatch = Regex("https?://[^\\s<>\"{}|\\\\^`\\[\\]]+", RegexOption.IGNORE_CASE)
                    .find(sharedText)?.value ?: ""
                pendingSharePayload = PendingShare(
                    title = sharedTitle,
                    text = sharedText,
                    url = urlMatch
                )
            }

            if (loadImmediately && serverUrl != null) {
                webView.loadUrl("$serverUrl/app/mobil?tab=senden")
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun extractStreamUri(intent: Intent): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
    }

    private fun loadInitialPage(serverUrl: String) {
        val deepLinkTask = intent?.getStringExtra(ArchonNotifier.EXTRA_TASK_ID)?.trim()
        val url = when {
            !deepLinkTask.isNullOrEmpty() -> "$serverUrl/app/mobil?task=${Uri.encode(deepLinkTask)}"
            pendingSharePayload != null || pendingSharedUri != null -> "$serverUrl/app/mobil?tab=senden"
            else -> "$serverUrl/app/mobil"
        }
        webView.loadUrl(url)
    }

    private fun injectPendingShareIfReady(loadedUrl: String?) {
        val payload = pendingSharePayload ?: return
        val base = ArchonPrefs.getServerUrl(this)
        if (loadedUrl.isNullOrBlank() || !ArchonPrefs.isSameServerOrigin(loadedUrl, base)) return
        if (!loadedUrl.contains("/app/mobil")) return
        pendingSharePayload = null

        val jsonObj = JSONObject().apply {
            put("title", payload.title)
            put("text", payload.text)
            put("url", payload.url)
            put("receivedAt", System.currentTimeMillis())
        }.toString()

        val script = """
            (function() {
              try {
                var data = $jsonObj;
                var req = indexedDB.open("archon-mobil-share", 1);
                req.onupgradeneeded = function() {
                  var db = req.result;
                  if (!db.objectStoreNames.contains("pending")) db.createObjectStore("pending");
                };
                req.onsuccess = function() {
                  var db = req.result;
                  var tx = db.transaction("pending", "readwrite");
                  tx.objectStore("pending").put(data, "latest");
                  tx.oncomplete = function() {
                    db.close();
                    if (window.location.pathname.indexOf("/app/mobil") !== -1) {
                      window.dispatchEvent(new CustomEvent("archon-mobil-shared"));
                    } else {
                      window.location.replace("/app/mobil?tab=senden&shared=1");
                    }
                  };
                };
              } catch (e) {}
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun showServerUrlDialog(isFirstSetup: Boolean) {
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            hint = "https://archon.tailnet.ts.net"
            setText(ArchonPrefs.getServerUrl(this@MainActivity) ?: "")
            setSingleLine(true)
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(12), dp(20), dp(4))
            addView(
                TextView(this@MainActivity).apply {
                    text = "Bitte die private Archon-Server-URL eingeben (HTTPS oder http://localhost)."
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                    setPadding(0, 0, 0, dp(10))
                }
            )
            addView(input)
        }

        val builder = AlertDialog.Builder(this)
            .setTitle(if (isFirstSetup) "Archon-Server einrichten" else "Server-URL ändern")
            .setView(container)
            .setCancelable(!isFirstSetup)
            .setPositiveButton("Speichern", null)

        if (!isFirstSetup) {
            builder.setNegativeButton("Abbrechen", null)
        }

        val dialog = builder.create()
        dialog.show()
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val saved = ArchonPrefs.setServerUrl(this, input.text?.toString() ?: "")
            if (saved == null) {
                input.error = "Nur https://... (oder http://localhost) erlaubt."
                return@setOnClickListener
            }
            dialog.dismiss()
            isShowingOfflinePage = false
            lastFailedUrl = null
            ensureNotificationPermissionIfNeeded()
            ArchonPollWorker.schedulePeriodic(this)
            ArchonPollWorker.runNow(this)
            loadInitialPage(saved)
        }
    }

    @SuppressLint("UseSwitchCompatOrMaterialCode")
    private fun showSettingsDialog() {
        val currentUrl = ArchonPrefs.getServerUrl(this) ?: "nicht gesetzt"
        val listenerActive = isNotificationListenerGranted()

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(12), dp(20), dp(8))
        }

        val serverInfo = TextView(this).apply {
            text = "Server: $currentUrl\nAndroid-Benachrichtigungszugriff: ${if (listenerActive) "Aktiv" else "Nicht erteilt"}"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding(0, 0, 0, dp(12))
        }
        layout.addView(serverInfo)

        val deviceInput = EditText(this).apply {
            hint = "Gerätename (z. B. S24 Ultra)"
            setText(ArchonPrefs.getDeviceLabel(this@MainActivity))
            setSingleLine(true)
        }
        layout.addView(deviceInput)

        val forwardingSwitch = Switch(this).apply {
            text = "Systembenachrichtigungen lesen & an Archon senden (Variante B, Opt-in)"
            isChecked = ArchonPrefs.isNotificationForwardingEnabled(this@MainActivity)
            setPadding(0, dp(12), 0, dp(6))
        }
        layout.addView(forwardingSwitch)

        val safetyHint = TextView(this).apply {
            text = "Banking-, TAN-, Passwort- & Authenticator-Apps sowie Archon selbst werden lokal & serverseitig ignoriert. Gelesene Meldungen lösen nie eigenständig Aktionen aus."
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(0, 0, 0, dp(12))
        }
        layout.addView(safetyHint)

        val pollingSwitch = Switch(this).apply {
            text = "Native Archon-Aufgabenmeldungen (Hintergrund-Check)"
            isChecked = ArchonPrefs.isArchonPollingEnabled(this@MainActivity)
            setPadding(0, dp(4), 0, dp(12))
        }
        layout.addView(pollingSwitch)

        val listenerBtn = Button(this).apply {
            text = "Android-Benachrichtigungszugriff öffnen"
            setOnClickListener { openNotificationListenerSettings() }
        }
        layout.addView(listenerBtn)

        val serverBtn = Button(this).apply {
            text = "Server-URL ändern"
            setOnClickListener { showServerUrlDialog(isFirstSetup = false) }
        }
        layout.addView(serverBtn)

        val browserBtn = Button(this).apply {
            text = "Im HTTPS-Browser öffnen (z. B. für Passkey)"
            setOnClickListener {
                val base = ArchonPrefs.getServerUrl(this@MainActivity)
                if (base != null) openExternalUrl("$base/app/mobil")
            }
        }
        layout.addView(browserBtn)

        val scroll = ScrollView(this).apply { addView(layout) }

        AlertDialog.Builder(this)
            .setTitle("Archon Mobil Einstellungen")
            .setView(scroll)
            .setPositiveButton("Speichern") { _, _ ->
                ArchonPrefs.setDeviceLabel(this, deviceInput.text?.toString() ?: "")
                ArchonPrefs.setNotificationForwardingEnabled(this, forwardingSwitch.isChecked)
                ArchonPrefs.setArchonPollingEnabled(this, pollingSwitch.isChecked)
                if (forwardingSwitch.isChecked && !isNotificationListenerGranted()) {
                    Toast.makeText(
                        this,
                        "Bitte noch im Android-Systemmenü den Benachrichtigungszugriff für Archon Mobil erlauben.",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
            .setNegativeButton("Schließen", null)
            .show()
    }

    private fun isNotificationListenerGranted(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
            ?: return false
        val expected = ComponentName(this, ArchonNotificationListener::class.java).flattenToString()
        return enabled.split(':').any { it.equals(expected, ignoreCase = true) }
    }

    private fun openNotificationListenerSettings() {
        try {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        } catch (_: Throwable) {
            Toast.makeText(this, "Systemmenü konnte nicht geöffnet werden.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openAppSettings() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", packageName, null)
            )
            startActivity(intent)
        } catch (_: Throwable) {
            Toast.makeText(this, "App-Einstellungen konnten nicht geöffnet werden.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showMicSettingsDialog() {
        AlertDialog.Builder(this)
            .setTitle("Mikrofon ist blockiert")
            .setMessage("Du hast den Mikrofonzugriff dauerhaft abgelehnt. Öffne die App-Einstellungen, um das Mikrofon für Jarvis wieder zu erlauben.")
            .setPositiveButton("App-Einstellungen öffnen") { _, _ -> openAppSettings() }
            .setNegativeButton("Schließen", null)
            .show()
    }

    private fun openExternalUrl(url: String) {
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
            startActivity(intent)
        } catch (_: Throwable) {
            Toast.makeText(this, "Kein Browser verfügbar.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun hasRecordAudioPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun ensureNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !ArchonNotifier.hasNotificationPermission(this)
        ) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                REQ_POST_NOTIFICATIONS
            )
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_RECORD_AUDIO) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            val req = pendingMicRequest
            pendingMicRequest = null
            if (req != null) {
                if (granted) {
                    req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    req.deny()
                    if (!ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.RECORD_AUDIO)) {
                        showMicSettingsDialog()
                    }
                }
            }
        } else if (requestCode == REQ_POST_NOTIFICATIONS) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                ArchonPollWorker.runNow(this)
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_FILE_CHOOSER) return
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return

        if (resultCode != RESULT_OK || data == null) {
            callback.onReceiveValue(null)
            return
        }
        val uris = mutableListOf<Uri>()
        val clip = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        } else {
            data.data?.let { uris.add(it) }
        }
        callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    companion object {
        private const val REQ_FILE_CHOOSER = 1001
        private const val REQ_RECORD_AUDIO = 1002
        private const val REQ_POST_NOTIFICATIONS = 1003
    }
}
