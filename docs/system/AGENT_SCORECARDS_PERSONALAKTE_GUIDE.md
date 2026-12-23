# Agent-Scorecards & Personalakte mit Obsidian-Synchronisation (`t-f257ba`)

## 1. Überblick

Mit dem Feature `t-f257ba` wurden die **Agent-Scorecards** direkt in die **Digitale Personalakte** (`agent_profiles_view.html`) integriert. Anstelle der redundanten Fach-Skills-Kachel zeigt die Personalakte nun eine ganzheitliche Leistungsübersicht mit 6 Kern-KPIs, verknüpften Obsidian-Projektsphären, Meilensteinen und persistenter Operator-Beurteilung.

---

## 2. Die Leistungs-KPIs und ihre Quellen

Grundsatz: nur Messwerte. Fehlen Daten, liefert die API `null` und die Oberfläche zeigt „–“ oder „keine Daten“. Gezählt wird exakt je Agent samt Altnamen aus `backend/agent_aliases.py`.

| Kachel | Feld | Quelle |
|---|---|---|
| Erledigt | `completed_tasks` / `total_tasks` | Kanban-Aufgaben des Agenten |
| Prüfnote oder Abschlussquote | `success_rate`, `success_basis` | Noten der 4-Augen-Prüfung (`review`), sonst erledigte durch alle Aufgaben (`completion`) |
| Ohne Nacharbeit | `autonomy_rate` | Erledigte Aufgaben ohne Ereignis `blocked`, `failed` oder Beanstandung in `task_events` |
| Ø Dauer | `avg_duration_minutes` | `started_at` bis `completed_at`, ISO-Text und Unix-Sekunden |
| Tokens, Kosten | `total_tokens`, `total_cost`, `avg_cost` (je Aufruf), `usage_since` | `role_daily_budget_ledger`. Nennt der Anbieter keinen Preis, ist der Betrag nach Preisliste berechnet |
| Positives Feedback | `feedback_rate`, `feedback_count` | `human_feedback` |
| Learnings | `learnings_count` | `learnings` |

Die ersten sechs Kacheln erscheinen im Agentenkader als schmale Reihe `#agent-scorecard-light` in der Leiste am unteren Rand (`#agent-action-bar`), zusammen mit den Profil-Knöpfen.

Im Abschnitt „Modell & Reasoning“ steht unter Provider und Modell genau eine Infozeile (`ProfileModelInfoRow.tsx`): Key-Status, Preis je 1 Mio. Tokens und Kontextgröße aus `GET /api/v1/models/catalog`. „Lokal“ erscheint nur bei Modellen auf dem eigenen Rechner. OmniRoute ist ein Vermittler und kann an Cloud-Modelle weiterleiten.

---

## 3. Qualitative Inhalte & Obsidian-Sync

- **Beteiligte Projekte (Obsidian Sphären):** Automatische Auflistung aller Projekt-Ordner, in denen der Agent Aufgaben bearbeitet hat.
- **Letzte Meilensteine:** Die 5 neuesten Kanban-Aufgaben mit Status-Badge.
- **Operator-Beurteilung & Arbeitsanweisungen (Option A):**
  - Editierbare Notizen des Operators direkt in der Personalakte.
  - Zwei-Wege-Sync: Wird persistent in `kv_store` und im Markdown-Dossier unter `00_HR_Agenten/Personalakten/{agent_id}.md` (Abschnitt `## Operator-Beurteilung & Arbeitsanweisungen`) gespeichert.

---

## 4. REST Endpunkte

| Methode | Endpunkt | Beschreibung |
|---|---|---|
| `GET` | `/api/operations/agents/{id}/scorecard` | Liefert aggregierte KPIs, Projekte und Meilensteine |
| `POST` | `/api/operations/agents/{id}/operator-notes` | Speichert Operator-Notizen & synct nach Obsidian |
| `GET` | `/api/v1/hr/personalakte/{id}` | Lädt Obsidian-Markdown der Personalakte |
| `POST` | `/api/v1/hr/personalakte/{id}` | Speichert Änderungen im Obsidian-Vault |
