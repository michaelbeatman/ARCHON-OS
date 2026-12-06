# React-Migration — Bestandsaufnahme und Plan (03.12.2026)

## 1. Ist-Zustand, gemessen

| Kennzahl | Wert |
|---|---|
| React-Dateien `ui/src` | 288 (.tsx/.ts) |
| Dateien in `ui/src/views` | 160 |
| eigenständige Views (`*View.tsx`) | **19** (alle registriert) |
| Navigationspunkte klassische UI (`static/index.html`) | **36** |
| React-Registry-Routen | **18** + Default = 19 |

### Fehlende Bereiche in React (0 Dateien)

- Dashboard / Mission Control (nur `EconomicsKpiBar.tsx`, keine View)
- Adressen & CRM
- Vorgänge & Verträge
- EU AI Act
- Skills-Markt

### Nur in Fragmenten vorhanden (Panels, keine vollständige View)

- Artikel & Leistungen (5 Dateien)
- Rechnungswesen / ERP (2 Dateien)
- Plugins (2), Autonomie (8), Token Guard (2), Wissensbibliothek (6)

### Struktur-Differenz

Die klassische UI hat:
1. Sidebar mit **4 Grundthemen × 4 Unterpunkten** (Operative Steuerung, Kognition & Wissen, Wirtschaft & ERP, Infrastruktur & Governance)
2. im Header rechts ein **Icon-Tab-Menü** als zusätzliche Ebene (Operations, Master Chat, Kanban, Organisation, n8n, Kommunikation …)
3. 36 Bereiche

Die React-UI hat: flache Liste mit 18 Routen, keine Gruppierung, keine Icon-Tabs im klassischen Sinne.

### Bewertung

Die React-UI ist ein **Gerüst**, kein Port. Sie ersetzt die klassische UI nicht und ist als Arbeitsfläche unbrauchbar. Der AI-Boardroom ist die Ausnahme (funktional eigenständig, laut Nutzer behalten).

## 2. Migrationsstrategie

**Strangler-Fig, bereichsweise, klassische UI bleibt produktiv.**
Umschalten von `/` auf React erst, wenn alle Bereiche abgenommen sind.

### Phase 0 — Shell (2–3 Tage)
- Sidebar exakt wie klassisch: 4 Gruppen, 16 Unterpunkte, aktive Markierung, Collapse
- Header mit Icon-Tab-Menü rechts (Operations, Master Chat, Kanban, Organisation, n8n …)
- Routing: Gruppierung + Unterpunkte, Deep-Link-fähig
- Akzeptanz: Navigation fühlt sich identisch an, alle 16 Unterpunkte erreichbar, Icon-Tabs schalten korrekt

### Phase 1 — Dashboard / Mission Control (2–3 Tage)
- KPI-Zeile, Katalog-Spalte, Kanban-Board, Live-Audit
- Akzeptanz: gleiche Informationsdichte wie klassisch, keine Fake-Werte

### Phase 2 — Wirtschaft & ERP (8–12 Tage)
- Adressen & CRM, Artikel & Leistungen, Vorgänge & Verträge, Rechnungswesen
- Jeweils: Liste + Detail/Drawer + Formular + Suche/Filter
- Akzeptanz: CRUD vollständig, Daten aus denselben APIs

### Phase 3 — restliche Bereiche (6–10 Tage)
- EU AI Act, Skills-Markt, Plugins, Autonomie, Token Guard, Wissensbibliothek
- Akzeptanz: je Bereich ein manueller Abnahmetest

### Phase 4 — Design-Parität (3–5 Tage)
- Tokens gegen klassische Werte abgleichen, Abstände, Schriftgrößen
- Akzeptanz: Screenshot-Vergleich je Bereich

### Umschalten
- `/` → React, `/legacy` bleibt 6 Wochen als Rückweg
- Kriterium: alle 36 Bereiche abgenommen

## 3. Aufwand

| Szenario | Dauer |
|---|---|
| sequenziell, sauber | 4–6 Wochen |
| parallel (mehrere Agenten), wie bisher | 2–3 Wochen, höheres Risiko |
| nur Phase 0 + 1 (Shell + Dashboard) | 4–6 Tage → React fühlt sich erstmals „wie Archon" an |

## 4. Offene Entscheidungen

1. Wird die Shell (Phase 0) zuerst gebaut? Empfehlung: **ja** — größter Effekt pro Tag.
2. AI-Boardroom bleibt, wie er ist? Empfehlung: **ja, unangetastet**.
3. Sollen die Legacy-Views im React als **eingebettete HTML-Fragmente** wiederverwendet werden (schnell, aber technisch unsauber) oder **echt neu gebaut** (sauber, langsamer)?
4. Bleibt die klassische UI dauerhaft unter `/legacy` erreichbar? Empfehlung: **ja, 6 Wochen**.
