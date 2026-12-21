# Security & Destructive Action Interceptor (Core-Hook)

Klinkt sich direkt in `before_tool_execute` und `after_tool_execute` ein.

## Schutzmechanismen
- Blockiert destruktive Shell-Muster (`rm -rf`, Directory Traversal) vor der Ausführung
- Maskiert erkannte API-Keys, Bearer-Tokens und Secrets in Tool-Ausgaben
- Schreibt jede Blockade unveränderlich in die HMAC-SHA256-Audit-Kette
