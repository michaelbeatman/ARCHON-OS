---
name: humanizer
description: >-
  Entfernt die in Wikipedias „Signs of AI writing“ gesammelten Erzählmuster aus
  Texten: Significance-Puffery, oberflächliche Analysen, vage Zuschreibungen,
  Rule of Three, Negative Parallelisms, Outline-Fazits und Listen-Tells. Für
  Content-Agent, Blog, LinkedIn und Newsletter.
version: 1.0.0
author: Archon OS Intelligence
category: Text-Qualitätssicherung
source: https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing
tags: ["humanizer", "anti-slop", "ai-writing", "wikipedia-signs", "content-agent"]
---

# Humanizer — nach Wikipedias „Signs of AI writing“

Grundlage ist die Liste, mit der Wikipedias Autor:innen KI-Texte erkennen
(Stand 2026). Der Skill prüft einen Entwurf gegen die **inhaltlichen** Muster
und schreibt die betroffenen Stellen um. Ergänzung zu `li-human` (Oberfläche:
Em-Dashes, unsichtbare Zeichen, Floskeln) und `anti-ai-slop` (Wortliste).

## Kernregeln (Pflichtprüfung)

- Keine Bedeutungsschwelle: streiche „markiert einen Wendepunkt“, „spiegelt breitere Trends“, „unterstreicht die Bedeutung“.
- Keine oberflächliche Analyse: „unterstreicht/reflektiert/zeigt, wie wichtig …“ nur stehen lassen, wenn ein Beleg oder eine Zahl folgt.
- Keine vagen Zuschreibungen: „Experten sagen“, „Beobachter weisen darauf hin“, „mehrere Quellen“ durch Namen und Datum ersetzen oder streichen.
- Keine Negative Parallelisms: „nicht nur X, sondern Y“ und „es ist nicht X – es ist Y“ in eine direkte Aussage umbauen.
- Keine Rule of Three: drei Adjektive oder drei Satzglieder hintereinander auf zwei oder eines reduzieren, wenn die Dreierfigur nur Rhythmus ist.
- Kein Outline-Fazit: „Trotz der Herausforderungen …“, „Blick in die Zukunft“ streichen oder durch konkrete nächste Schritte ersetzen.

## Weitere Muster

- Konkrete Verbformen statt Kopula-Ersatz: „bietet“, „verfügt über“, „stellt dar“ nur, wenn es keine einfache Form mit „ist/hat“ gibt.
- Keine Übergangsfloskeln am Satzanfang: „Darüber hinaus“, „Zudem“, „Insgesamt“, „Letztlich“ streichen, wenn der Anschluss auch ohne sie trägt.
- Keine aufgewerteten Adjektive ohne Messgröße: „bahnbrechend“, „entscheidend“, „umfassend“, „nahtlos“ durch eine Zahl oder ein Beispiel ersetzen.
- Keine Emoji- oder Fett-Präfixe vor Aufzählungspunkten; Aufzählungen tragen ihre Ordnung im Text.
- Keine Werbe- und Pathosformeln: „in der heutigen schnelllebigen Welt“, „ein wahres Meisterwerk“, „grenzenlose Möglichkeiten“ ersatzlos streichen.
- Keine erfundenen Belege: Zahlen, Zitate und Studien nur mit Datum und Quelle; sonst Aussage weglassen.

## Workflow

1. **Scannen:** `python check.py entwurf.txt` listet die Fundstellen mit Zeilennummer und Muster.
2. **Umschreiben:** jede Fundstelle einzeln umbauen — Bedeutung erhalten, Fakten und Zitate unverändert lassen.
3. **Gegenlesen:** `python check.py entwurf.txt --json` muss die Zahl der High-Findings auf 0 bringen.
4. **Erst dann** geht der Text an das li-human-Review und die Freigabe.

## Grenzen

- Der Checker ist ein Heuristik-Radar, kein Beweis: er markiert Muster, er urteilt nicht über Wahrheit oder Stil.
- Wikipedia-Muster stammen aus Enzyklopädie-Texten; für LinkedIn, Newsletter und Kurztexte zählt vor allem die Inhaltsseite (Punkte 1–6).
- Zahlen und Zitate werden nie „geglättet“ — nur Formulierungen drumherum.
