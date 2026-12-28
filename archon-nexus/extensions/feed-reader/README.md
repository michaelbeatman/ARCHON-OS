# Feed-Leser

Liest die neuesten Einträge einer Quelle und gibt sie an den nächsten Schritt weiter. Kostet nichts und braucht keinen Schlüssel.

| Quelle | Ziel |
|---|---|
| `reddit` | Name des Subreddits, zum Beispiel `LocalLLaMA` |
| `youtube_channel` | Kanal-ID, beginnt mit `UC` |
| `rss` | Feed-Adresse mit `https://` |

Ab Werk ausgeschaltet. Einschalten unter **Erweiterungen & ARCX**.

- Adressen im eigenen Netz sind gesperrt, Weiterleitungen auch.
- Einträge mit eingeschleusten Anweisungen oder persönlichen Daten fallen weg.
- Reddit begrenzt Abrufe ohne Anmeldung. Dann meldet der Baustein einen Fehler.
- Im strengen Datenschutz-Modus startet er nicht.
