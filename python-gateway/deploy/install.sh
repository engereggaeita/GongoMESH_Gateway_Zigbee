#!/usr/bin/env bash
# Instala dependências e o serviço systemd no Raspberry, a partir de qualquer pasta onde o projeto esteja.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
RUN_USER="${SUDO_USER:-$USER}"

sudo apt-get install -y python3-serial
sudo usermod -aG dialout "$RUN_USER"
mkdir -p "$DIR"/{config,data,log}
[ -f "$DIR/config/gateway_config.json" ] || cp "$DIR/config/gateway_config.example.json" "$DIR/config/gateway_config.json"
chmod 600 "$DIR"/config/*.json

sudo tee /etc/systemd/system/gongomesh-gateway.service >/dev/null <<UNIT
[Unit]
Description=GongoMESH Zigbee Gateway (SiriNEO Things)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
SupplementaryGroups=dialout
WorkingDirectory=$DIR
ExecStart=/usr/bin/python3 $DIR/gongomesh_gateway.py
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable gongomesh-gateway
sudo systemctl restart gongomesh-gateway
sudo ufw allow 8080/tcp 2>/dev/null || true
echo
echo "OK. Dashboard: http://$(hostname -I | awk '{print $1}'):8080   (login: engebot / engebot)"
echo "Admin SiriNEO: http://$(hostname -I | awk '{print $1}'):8080/admin"
echo "Logs: journalctl -u gongomesh-gateway -f"
