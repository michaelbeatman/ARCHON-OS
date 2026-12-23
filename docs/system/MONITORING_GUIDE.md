# Überwachung: Lebenszeichen und Alertmanager

Zwei Wege melden Störungen. Sie ergänzen sich:

| | Lebenszeichen (Dead-Man-Switch) | Alertmanager |
|---|---|---|
| Meldet | Archon oder der ganze Rechner ist ausgefallen | Störungen, solange der Rechner läuft |
| Läuft | bei einem Dienst auf einem **anderen** Rechner | als Container neben Archon |
| Kommt an | über den Dienst, z. B. E-Mail oder Telegram | per Telegram |
| Sinnvoll | auf einem Server, der durchgehend läuft | ebenso |

Auf einem Laptop kann beides aus bleiben. Jedes Zuklappen wäre sonst ein Alarm.

## Lebenszeichen einrichten

1. Empfänger anlegen, der auf ausbleibende Meldungen achtet. Er darf nicht auf demselben Rechner laufen, sonst fällt er mit aus.
   - **Healthchecks.io:** Check mit einem Abstand von 2 Minuten und einer Karenzzeit von 5 Minuten anlegen, Ping-Adresse kopieren.
   - **Uptime Kuma auf einem anderen Rechner:** Monitor vom Typ „Push“ mit einem Intervall von 300 Sekunden anlegen, Push-Adresse kopieren. Steht Kuma im eigenen Netz, muss `host:port` in `ARCHON_PROXY_ALLOWED_TARGETS` stehen (durch Komma getrennt, `alertmanager:9093` beibehalten).
   - **Eigener Webhook, z. B. n8n:** Archon schickt ein JSON mit `service`, `status` und `timestamp`, signiert mit `ARCHON_WEBHOOK_HMAC_SECRET`. Der Empfänger muss mit 2xx und einem nicht leeren Text antworten.
2. In Archon **Einstellungen > Container > Lebenszeichen** öffnen, einschalten, Adresse eintragen, speichern und testen. Im Setup-Assistenten geht das in Schritt 4.

Der Alertmanager ist als Empfänger nicht geeignet: Er nimmt Alarme an, bemerkt aber nicht, dass eine Meldung ausbleibt.

### Was gilt

Ein in der Oberfläche gespeicherter Stand geht vor der `.env`. Er liegt in `data/monitoring.json`. Wurde dort nie gespeichert, gelten:

- `ARCHON_DEAD_MAN_SWITCH_ENABLED`: `0` = aus, `1` = an, leer = an, sobald eine Adresse gesetzt ist
- `ARCHON_HEARTBEAT_WEBHOOK_URL`: Adresse des Empfängers

Beide dürfen leer bleiben, Archon startet trotzdem. Ist das Lebenszeichen eingeschaltet und die Adresse fehlt, meldet `/readyz` das. Der Server-Deploy mit Ansible verlangt weiterhin eine Adresse in der `.env`, weil dort zusätzlich ein Cron-Job alle 5 Minuten ein eigenes Lebenszeichen als POST mit JSON sendet.

## Alertmanager einrichten

1. `TELEGRAM_BOT_TOKEN` und `TELEGRAM_CHAT_ID` in der `.env` setzen.
2. Container starten: `docker compose --profile monitoring up -d prometheus alertmanager`. Dauerhaft mit dem normalen Start: `ARCHON_OBSERVABILITY=full` in der `.env`.
3. Unter **Einstellungen > Container > Alertmanager** den Stand prüfen und einen Testalarm senden.

Die Regeln stehen in `config/prometheus/alerts.yml`, die Zustellung in `config/alertmanager/alertmanager.yml`.

---

# Monitoring: heartbeat and Alertmanager (English)

The **heartbeat** reports every two minutes to a service on another machine (Healthchecks.io, Uptime Kuma or your own webhook). If it stops, that service raises the alarm. The **Alertmanager** runs next to Archon and sends faults to Telegram while the machine is still up. Leave both off on a laptop.

- Heartbeat: **Settings > Container**, or step 4 of the setup wizard. The saved setting overrides `ARCHON_DEAD_MAN_SWITCH_ENABLED` and `ARCHON_HEARTBEAT_WEBHOOK_URL` in `.env`. Both may stay empty.
- Alertmanager: set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in `.env`, run `docker compose --profile monitoring up -d prometheus alertmanager`, then send a test alert from the settings.
