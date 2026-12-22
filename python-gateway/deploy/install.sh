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

# Painel sem senha: cria uma. Quem já definiu a sua não é alterado.
NEW_PASS="$(python3 - "$DIR/config/gateway_config.json" <<'PY'
import json, os, secrets, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as f:
    cfg = json.load(f)
if not (cfg.get("web_user") and cfg.get("web_password")):
    cfg["web_user"] = cfg.get("web_user") or "admin"
    cfg["web_password"] = secrets.token_hex(5)
    tmp = path + ".tmp"
    with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)
    print(f"usuário {cfg['web_user']}  senha {cfg['web_password']}")
PY
)"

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
[ -z "$NEW_PASS" ] || echo "ANOTE o acesso ao painel (pedido pelo navegador): $NEW_PASS"
echo "Logs: journalctl -u gongomesh-gateway -f"
