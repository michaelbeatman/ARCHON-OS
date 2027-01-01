#!/usr/bin/env bash
# ==============================================================================
# [Archon OS] Update für Linux-Server
#
# Holt main, baut Oberfläche und Image neu und startet den Container mit
# denselben Datenträgern. Ein Neustart allein reicht nicht: Programm und
# Oberfläche stecken im Image, ui/dist ist nicht eingecheckt.
#
# Aufruf im Archon-Ordner: bash scripts/update_archon.sh
# Nur prüfen, nichts ändern: bash scripts/update_archon.sh --check
# ==============================================================================
set -euo pipefail

say() { printf '\n==> %s\n' "$*"; }
fail() { printf '\n[FEHLER] %s\n' "$*" >&2; exit 1; }

# Ein gestoppter Container aus früheren Installationen zählt nur, wenn keiner läuft.
find_container() {
  local name state wanted
  for wanted in true ""; do
    for name in "${ARCHON_CONTAINER_NAME:-}" ARCHON-OS ARCHON-OS-dev; do
      [[ -n "$name" ]] || continue
      state="$(docker inspect -f '{{.State.Running}}' "$name" 2>/dev/null)" || continue
      if [[ -z "$wanted" || "$state" == "$wanted" ]]; then echo "$name"; return 0; fi
    done
  done
  return 1
}

label() { docker inspect -f "{{index .Config.Labels \"com.docker.compose.$1\"}}" "$CONTAINER"; }
mount_source() {
  docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$1\"}}{{if eq .Type \"volume\"}}{{.Name}}{{else}}{{.Source}}{{end}}{{end}}{{end}}" "$CONTAINER"
}
served_ui() { curl -fsS --max-time 10 "$BASE_URL/app" 2>/dev/null | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -n1 || true; }

# Bricht ab, wenn der neue Container andere Datenträger bekäme als der laufende.
check_data_mounts() {
  local dest running
  "${COMPOSE[@]}" config --format json > "$TMP_DIR/compose.json"
  for dest in /app/data /app/agent_workspace /app/obsidian_vault /app/.hermes /opt/data; do
    running="$(mount_source "$dest")"
    [[ -n "$running" ]] || continue
    RUNNING="$running" DEST="$dest" SERVICE="$SERVICE" python3 - "$TMP_DIR/compose.json" <<'PY' || fail "Es wurde nichts neu gestartet, die Daten sind unberührt."
import json, os, sys
cfg = json.load(open(sys.argv[1], encoding="utf-8"))
dest, running = os.environ["DEST"], os.environ["RUNNING"]
planned = ""
for vol in cfg["services"][os.environ["SERVICE"]].get("volumes", []):
    if vol.get("target") == dest:
        planned = vol.get("source", "")
        if vol.get("type") == "volume":
            planned = (cfg.get("volumes", {}).get(planned) or {}).get("name", planned)
same = planned == running or (planned.startswith("/") and os.path.realpath(planned) == os.path.realpath(running))
if not same:
    sys.exit(f"{dest} liegt jetzt auf '{running}', nach dem Update wäre es '{planned or 'nichts'}'.")
PY
  done
}

main() {
  ROOT_DIR="${ARCHON_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
  ROOT_DIR="$(cd "$ROOT_DIR" && pwd -P)"
  cd "$ROOT_DIR"
  local check_only=false
  [[ "${1:-}" == "--check" ]] && check_only=true

  for tool in docker git python3 curl; do
    command -v "$tool" >/dev/null || fail "$tool fehlt auf diesem Rechner."
  done
  docker info >/dev/null 2>&1 || fail "Docker läuft nicht oder dieser Benutzer darf es nicht verwenden."
  [[ -d .git ]] || fail "$ROOT_DIR ist kein Git-Ordner."
  CONTAINER="$(find_container)" || fail "Kein Archon-Container gefunden. Für die Erstinstallation ./install.sh verwenden."

  local work_dir files file code_mount port
  work_dir="$(label project.working_dir)"
  PROJECT="$(label project)"
  SERVICE="$(label service)"
  files="$(label project.config_files)"
  [[ -n "$SERVICE" && -n "$files" && -n "$PROJECT" ]] || fail "$CONTAINER wurde nicht mit docker compose gestartet."
  [[ "$(cd "$work_dir" 2>/dev/null && pwd -P)" == "$ROOT_DIR" ]] \
    || fail "Archon läuft aus $work_dir, nicht aus $ROOT_DIR. Bitte dort aktualisieren."
  COMPOSE=(docker compose -p "$PROJECT")
  local IFS=','
  for file in $files; do COMPOSE+=(-f "$file"); done
  unset IFS
  code_mount="$(mount_source /app)"
  if [[ -n "$code_mount" && "$(cd "$code_mount" && pwd -P)" != "$ROOT_DIR" ]]; then
    fail "Der Container nutzt den Programmordner $code_mount, nicht $ROOT_DIR."
  fi
  port="$(docker port "$CONTAINER" 8501/tcp 2>/dev/null | head -n1 || true)"
  port="${port:-127.0.0.1:8501}"
  BASE_URL="http://${port/#0.0.0.0/127.0.0.1}"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT

  say "Ist-Stand"
  echo "Container:    $CONTAINER ($files)"
  echo "Daten:        $(mount_source /app/data)"
  echo "Programm:     ${code_mount:-steckt im Image}"
  echo "Git-Stand:    $(git log -1 --format='%h %cs %s')"
  echo "Oberfläche:   $(served_ui)"
  check_data_mounts
  if $check_only; then echo "Nur geprüft, nichts geändert."; return 0; fi

  say "[1/5] Sicherung"
  local backup item items=()
  backup="${ARCHON_BACKUP_DIR:-$HOME/archon-backups}/$(date +%Y%m%d_%H%M%S)"
  (umask 077; mkdir -p "$backup")
  for item in .env settings.json agent_profiles.json agents.json roles.json config plugins souls; do
    if [[ -e "$item" ]]; then items+=("$item"); fi
  done
  (umask 077; tar -czf "$backup/einstellungen.tar.gz" "${items[@]}")
  docker exec -e PYTHONPATH=/app -w /app "$CONTAINER" python backend/system_updater.py --backup > "$backup/datenbanken.json" \
    || fail "Die Datenbanken ließen sich nicht sichern. Es wurde nichts geändert."
  docker tag "$(docker inspect -f '{{.Image}}' "$CONTAINER")" archon-os-vorher:latest
  echo "Einstellungen: $backup"
  echo "Datenbanken:   im Datenordner von Archon unter snapshots/"

  say "[2/5] Neuen Stand von GitHub holen"
  PYTHONPATH="$ROOT_DIR" python3 backend/system_updater.py --apply | tee "$TMP_DIR/update.json"
  python3 -c 'import json,sys; sys.exit(json.load(open(sys.argv[1], encoding="utf-8")).get("status") != "success")' "$TMP_DIR/update.json" \
    || fail "GitHub-Stand nicht übernommen. Archon läuft unverändert weiter."
  if grep -q '"stash_kept": true' "$TMP_DIR/update.json"; then
    echo "[HINWEIS] Eigene Änderungen an Dateien aus dem Repo passten nicht zum neuen Stand. Sie liegen in 'git stash list' und in der Sicherung."
  fi
  check_data_mounts

  say "[3/5] Oberfläche bauen (die alte Version läuft weiter)"
  local builder expected
  docker build --target ui-build -t archon-ui-build:latest .
  builder="$(docker create archon-ui-build:latest)"
  docker cp "$builder:/ui/dist" "$TMP_DIR/dist"
  docker rm "$builder" >/dev/null
  expected="$(grep -oE 'index-[A-Za-z0-9_-]+\.js' "$TMP_DIR/dist/index.html" | head -n1)"
  [[ -n "$expected" ]] || fail "Die Oberfläche wurde nicht gebaut."

  say "[4/5] Archon bauen und starten"
  ARCHON_BUILD_COMMIT="$(git rev-parse HEAD)"
  export ARCHON_BUILD_COMMIT
  "${COMPOSE[@]}" build "$SERVICE"
  if [[ -n "$code_mount" ]]; then
    # Hier liest der Container ui/dist vom Rechner, nicht aus dem Image.
    rm -rf ui/dist.neu ui/dist.alt
    cp -R "$TMP_DIR/dist" ui/dist.neu
    if [[ -d ui/dist ]]; then mv ui/dist ui/dist.alt; fi
    mv ui/dist.neu ui/dist
    rm -rf ui/dist.alt
  fi
  "${COMPOSE[@]}" up -d "$SERVICE"

  say "[5/5] Prüfen"
  local _try served=""
  for _try in $(seq 1 "${ARCHON_UPDATE_WAIT_TRIES:-60}"); do
    if curl -fsS --max-time 5 "$BASE_URL/livez" >/dev/null 2>&1; then
      served="$(served_ui)"
      break
    fi
    sleep 3
  done
  [[ -n "$served" ]] || fail "Archon antwortet nicht. Protokoll: docker logs --tail 100 $CONTAINER (altes Image: archon-os-vorher:latest)"
  [[ "$served" == "$expected" ]] || fail "Ausgeliefert wird $served, gebaut wurde $expected. Auf $BASE_URL antwortet eine andere Installation."
  echo "Fertig: $(git log -1 --format='%h %cs'), Oberfläche $served. Im Browser einmal Strg+Umschalt+R drücken."
}

main "$@"
