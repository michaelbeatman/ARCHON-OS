# ROS 2 Robot-Agent Bridge (Supervisory Control)

Integriert physische Roboter (AMR, Roboterarme, Drohnen, 3D-Drucker/CNC) über das Standard-Protokoll **ROS 2 `rosbridge_suite`** (WebSocket) direkt in Archon-Workflows — **ohne** schwere ROS-Abhängigkeiten im Archon-Container.

## Verbindliche Sicherheits-Architektur (`physical_actuation`)
1. **Supervisory Control Only:** Archon sendet ausschließlich High-Level-Ziele; harte Echtzeit-Regelung & E-Stop verbleiben lokal auf dem Roboter-Controller (ISO 10218).
2. **Simulate First:** Ohne expliziten Simulationsnachweis läuft jeder Aufruf im `[SIMULATION / DRY-RUN]`-Modus.
3. **Doppelte Freigabe:** Live-Ausführung erfordert zwingend **HITL-Freigabe + FIDO2-Hardware-Passkey (M66)**.
