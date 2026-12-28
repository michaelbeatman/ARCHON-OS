# ComfyUI

Schickt einen Ablauf an dein lokales ComfyUI, wartet und holt die fertigen Dateien ab.

- Start in ComfyUI: `python main.py --listen` (ComfyUI hat keine Anmeldung, also nur im eigenen Netz)
- Ohne eigenen Ablauf braucht es das Modell `flux1-schnell-fp8.safetensors` unter `models/checkpoints`
- Eigener Ablauf: in ComfyUI „Export (API)“ wählen und den Inhalt bei `workflow_json` einfügen. `%prompt%` wird durch den Prompt ersetzt.
