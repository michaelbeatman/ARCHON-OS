# ---------------------------------------------------------------------------
# deploy/openbao/openbao.hcl — P21 / M122
#
# Minimalkonfiguration fuer den opt-in Service `openbao` aus
# docker-compose.scale.yml. Bewusst KEIN `dev`-Mode und KEIN ui:
# der Store startet versiegelt und muss erst initialisiert werden.
#
# Einmalig nach dem Start:
#   docker exec -it archon-openbao bao operator init -key-shares=5 -key-threshold=3
#   docker exec -it archon-openbao bao operator unseal      # 3x wiederholen
#   docker exec -it archon-openbao bao secrets enable -path=secret kv-v2
#   docker exec -it archon-openbao bao token create -policy=default
#
# TLS terminiert in dieser Variante NICHT am Container: der Port ist nur auf
# 127.0.0.1 gebunden, erreichbar ausschliesslich vom Host und von Containern
# im Netz `archon-scale-net`. Fuer Produktion TLS aktivieren (listener unten).
# ---------------------------------------------------------------------------

ui             = false
disable_mlock  = true          # Container ohne CAP_IPC_LOCK -> mlock nicht moeglich
api_addr       = "http://0.0.0.0:8200"
cluster_addr   = "http://0.0.0.0:8201"

storage "file" {
  path = "/openbao/data"
}

listener "tcp" {
  address         = "0.0.0.0:8200"
  cluster_address = "0.0.0.0:8201"
  tls_disable     = 1
}

log_level = "info"
