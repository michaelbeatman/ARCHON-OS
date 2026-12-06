# Abnahme-Checkliste Phase 0 — meine Kontrolle gegen das Original

Wird nach Abgabe des Agenten von mir (Hermes) ausgeführt. Jeder Punkt = verifiziert oder nicht.

## A. Build & Auslieferung
- [ ] `cd ui && npm run build` läuft ohne Fehler
- [ ] `ui/dist/index.html` ist aktualisiert (Zeitstempel)
- [ ] `/app` liefert HTTP 200 und lädt Assets (`/app/assets/*.js`, `*.css` = 200, korrekte MIME-Typen)
- [ ] `/` liefert weiterhin die klassische UI (`<title>ARCHON-OS`)

## B. Navigation (Soll gegen Ist)
- [ ] 4 Säulen vorhanden: Operative Steuerung, Kognition & Wissen, Wirtschaft & ERP, Infrastruktur & Governance
- [ ] 18 Einträge, exakte Titel (Abgleich mit `docs/system/nav_structure.json`)
- [ ] Untertitel je Eintrag korrekt (Wortlaut)
- [ ] Reihenfolge innerhalb der Säulen stimmt
- [ ] Aktiv-Markierung sitzt auf dem aktuellen Eintrag
- [ ] Klick auf Logo → Dashboard-Platzhalter

## C. Header
- [ ] Höhe 80 px
- [ ] Titel 28 px / Gewicht 500 / line-height ≈ 1.15 (keine abgeschnittenen Unterlängen)
- [ ] „?" hochgestellt rechts neben dem Titel
- [ ] Untertitel in eigener Zeile darunter (nicht daneben)
- [ ] Operations: 6 Icon-Tabs mit korrekten Labels
- [ ] Icon-Tabs nutzen die Bilder aus `static/img/cadre_icons/`

## D. Robustheit
- [ ] Alle 18 Routen per Direktaufruf erreichbar (kein 404, kein leerer Bildschirm)
- [ ] Platzhalter zeigt Titel + Untertitel + „Noch nicht migriert"
- [ ] Keine Konsolenfehler beim Durchklicken
- [ ] Keine erfundenen Zahlen/Texte (Suche nach Dummy-Werten)

## E. Grenzen eingehalten
- [ ] `git status` zeigt keine Änderungen unter `static/`
- [ ] Keine Backend-Dateien (`*.py`) geändert
- [ ] Keine neuen Farben außerhalb der Tokens (Stichprobe im CSS)

## F. Sichtvergleich
- [ ] Screenshot Sidebar klassisch vs. React nebeneinander
- [ ] Screenshot Operations-Header klassisch vs. React nebeneinander
- [ ] Abweichungen dokumentiert (Pixel, Schriftgröße, Abstände)

## Ergebnis
Je Punkt: ✅ verifiziert / ❌ offen / ⚠️ abweichend (mit Begründung). Kein „sieht gut aus" ohne Nachweis.
