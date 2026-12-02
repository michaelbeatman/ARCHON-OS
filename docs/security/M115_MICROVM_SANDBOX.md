# M115 Stufe 2 — MicroVM-Sandbox (gVisor runsc / Kata Containers)

Optionale Isolationsstufe fuer Agenten-Sandbox-Container. **Stufe 1** (Seccomp,
`backend/sandbox_seccomp.py`) bleibt immer aktiv; Stufe 2 ersetzt den
Container-Kernel durch einen eigenen, falls der Host das kann.

## Warum

`runc` teilt den Kernel des Hosts. Ein Kernel-Exploit aus einem Agenten-
Container waere damit ein Host-Exploit. gVisor (`runsc`) fängt Syscalls in
einem Userspace-Kernel ab, Kata Containers startet eine echte, abgespeckte VM.
Beides kostet Startzeit und Speicher — deshalb **optional und policy-gesteuert**.

## Die drei Policies

| Policy | Verhalten | Wann |
|---|---|---|
| `strict_microvm` | Verlangt `runsc` oder `kata-runtime`. Fehlt beides → `SandboxRuntimeUnavailableError` (fail-closed, **kein** Fallback). | Mandanten mit erhoehtem Isolationsbedarf, regulierte Workloads |
| `prefer_microvm` | Nimmt `runsc`/`kata-runtime`, wenn vorhanden; sonst ehrlicher Fallback auf `runc` mit `is_microvm=False`. | **Default** — ueberall, wo Haerten erwuenscht aber Verfuegbarkeit unklar ist |
| `hardened_runc` | Immer `runc`, auch wenn `runsc` installiert ist. Stufe 1 traegt die Haertung. | Hosts ohne MicroVM (Windows, CI, Docker Desktop) |

Gesetzt wird die Policy ueber `ARCHON_SANDBOX_RUNTIME_POLICY`. Die Reihenfolge
der Praeferenz ist fest: `runsc` vor `kata-runtime`.

## Installation auf einem Linux-Host

**gVisor (runsc)** — leichter, kein VM-Boot:

```bash
curl -fsSL https://gvisor.dev/archive.key | sudo gpg --dearmor -o /usr/share/keyrings/gvisor-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/gvisor-archive-keyring.gpg] https://storage.googleapis.com/gvisor/releases release main" \
  | sudo tee /etc/apt/sources.list.d/gvisor.list
sudo apt-get update && sudo apt-get install -y runsc
```

Danach bei Docker registrieren (`/etc/docker/daemon.json`), weil Docker die
Runtime sonst nicht kennt:

```json
{ "runtimes": { "runsc": { "path": "/usr/bin/runsc" } } }
```

`sudo systemctl restart docker` — ab jetzt listet
`docker info --format '{{json .Runtimes}}'` den Key `runsc`.

**Kata Containers (`kata-runtime`)** — echte MicroVM, braucht `/dev/kvm`:

```bash
sudo apt-get install -y kata-containers
sudo kata-runtime check
```

Registrierung analog mit `"kata-runtime": { "path": "/usr/bin/kata-runtime" }`.

## Pruefen

```bash
python -c "from backend import sandbox_runtime as s; print(s.detect_available_runtimes())"
python -c "from backend import sandbox_runtime as s; print(s.select_sandbox_runtime().as_dict())"
```

`select_sandbox_runtime()` liefert `selected_runtime`, `available_runtimes`,
`is_microvm`, `policy` und einen menschenlesbaren `reason` — geeignet fuer
Health- und Audit-Endpunkte. `build_runtime_docker_flags()` gibt genau
`["--runtime=<name>"]` fuer echte MicroVMs zurueck und `[]` fuer `runc`
(der Docker-Default braucht kein Flag).

## Windows / Docker Desktop

MicroVM-Runtimes gibt es dort nicht. `strict_microvm` scheitert dort **absichtlich**;
`prefer_microvm` und `hardened_runc` fallen auf `runc` zurueck und sind dann
ausschliesslich durch **M115 Stufe 1** (Default-Deny-Seccomp-Profil) gehaertet.
Das ist kein Bug, sondern der dokumentierte Betriebsmodus — bitte nicht
`strict_microvm` setzen, wenn der Host es nicht erfuellen kann.
