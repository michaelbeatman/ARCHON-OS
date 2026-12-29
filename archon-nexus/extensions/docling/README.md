# Dokumente umwandeln (Docling)

[Docling](https://github.com/docling-project/docling) (MIT) erkennt Aufbau, Lesereihenfolge und Tabellen in Dokumenten. Start auf dem eigenen Rechner:

```
docker run -d --name docling -p 127.0.0.1:5001:5001 quay.io/docling-project/docling-serve-cpu
```

Das Image ist mehrere GB groß. Ohne Grafikkarte braucht eine Seite einige Sekunden. `ocr` ausschalten macht es schneller, wenn die Dokumente schon echten Text enthalten.

Welcher Baustein wofür:

| Baustein | Stärke |
|---|---|
| LiteParse | schnell, einfache Seiten |
| Docling | Office-Dateien, Tabellen, Aufbau |
| Unlimited-OCR | Scans, Fotos, schwierige Seiten |
