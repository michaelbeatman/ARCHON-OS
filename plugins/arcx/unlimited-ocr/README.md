# Texterkennung mit KI (Unlimited-OCR)

Liest PDF und Bilder mit [Unlimited-OCR](https://huggingface.co/baidu/Unlimited-OCR) von Baidu (MIT). Das Modell läuft auf deinem Rechner, kein Dokument verlässt ihn.

Am einfachsten geht es über Ollama:

```
ollama pull richardyoung/unlimited-ocr
```

Das Modell braucht etwa 3 GB. Es ist eine Umwandlung aus der Community, nicht von Baidu selbst. Ohne Grafikkarte dauert eine Seite spürbar lange.

| Einstellung | Bedeutung |
|---|---|
| `engine` | `ollama`, `llama.cpp` oder `vllm` |
| `server_url` | Adresse des Servers. Leer gilt bei Ollama `OLLAMA_BASE_URL` |
| `model` | Name des Modells auf dem Server |
| `max_pages` | Mehr Seiten nimmt der Baustein nicht an |

Mit mindestens 8 GB Grafikspeicher geht auch das Original über vLLM (Image `vllm/vllm-openai:unlimited-ocr`), dann `engine` auf `vllm` und `model` auf `baidu/Unlimited-OCR` stellen.

Für einfache gedruckte Seiten ist der Baustein mit LiteParse schneller. Zahlen aus Rechnungen und Verträgen bitte immer gegenlesen, KI-Modelle können sich verlesen.
