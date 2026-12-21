#!/usr/bin/env bash
# Instala dependências e o serviço systemd no Raspberry. Execute a partir da pasta do projeto.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
sudo apt-get install -y python3-serial
sudo usermod -aG dialout "$USER"
mkdir -p "$DIR"/{config,data,log}
[ -f "$DIR/config/gateway_config.json" ] || cp "$DIR/config/gateway_config.example.json" "$DIR/config/gateway_config.json"
chmod 600 "$DIR"/config/*.json
sudo cp "$DIR/deploy/gongomesh-gateway.service" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now gongomesh-gateway
sudo ufw allow 8080/tcp 2>/dev/null || true
echo "OK. Painel: http://$(hostname -I | awk '{print $1}'):8080  |  logs: journalctl -u gongomesh-gateway -f"
