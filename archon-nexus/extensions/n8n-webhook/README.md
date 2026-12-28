# n8n Webhook

Startet einen n8n-Ablauf. Der Aufruf ist mit `ARCHON_WEBHOOK_HMAC_SECRET` unterschrieben, die Adresse kommt aus `N8N_URL`.

Die mitgelieferten Empfänger lesen das Geheimnis aus der Umgebung. n8n ab Version 2 sperrt das von Haus aus und antwortet dann mit 401. Dafür muss in n8n `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` gesetzt sein.
