# LinkedIn-Beitrag

Veröffentlicht einen Textbeitrag in deinem eigenen LinkedIn-Profil.

## Einrichten
1. Im LinkedIn Developer Portal eine App anlegen und die Produkte „Share on LinkedIn“ und „Sign In with LinkedIn using OpenID Connect“ hinzufügen.
2. Dort ein Zugriffstoken mit den Rechten `openid`, `profile` und `w_member_social` erzeugen und beim Baustein eintragen. Es läuft nach einiger Zeit ab, dann ein neues eintragen.
3. Mit `check_account` prüfen, ob das richtige Profil verbunden ist.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `check_account` | zeigt das verbundene Profil | |
| `create_post` | veröffentlicht sofort | `post_text`, `visibility` = `PUBLIC` oder `CONNECTIONS` |

Vor dem Veröffentlichen hält Archon immer an und zeigt dir den Text. Bilder, PDF-Karussells und Unternehmensseiten kann der Baustein nicht.

## Stand der Prüfung
Gebaut nach der öffentlichen Beschreibung von LinkedIn und mit nachgestellten Antworten getestet. **Mit einem echten Profil noch nicht geprüft.**
