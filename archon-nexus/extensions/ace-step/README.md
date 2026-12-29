# ACE-Step Musik

Erzeugt Musik mit dem offenen Modell ACE-Step 1.5 (MIT). Nichts verlässt den Rechner, eine Grafikkarte ist nötig.

Start auf dem eigenen Rechner, im Ordner von [ACE-Step 1.5](https://github.com/ace-step/ACE-Step-1.5): Umgebungsvariable `ACESTEP_API_HOST=0.0.0.0` setzen, damit Archon den Server aus Docker erreicht, dann `uv run acestep-api` (Port 8001). Beim ersten Start lädt er die Modelle.

Mit gesetztem `ACESTEP_API_KEY` funktioniert der Baustein nicht. Nutze den Server also nur im eigenen Netz.
