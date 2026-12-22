"""Configuração e cadastro de dispositivos (JSON, escrita atômica)."""
import json
import os
import threading
from copy import deepcopy

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_PATH = os.environ.get("GONGOMESH_CONFIG", os.path.join(BASE, "config", "gateway_config.json"))
DEVICES_PATH = os.environ.get("GONGOMESH_DEVICES", os.path.join(BASE, "config", "devices.json"))
DATA_DIR = os.environ.get("GONGOMESH_DATA", os.path.join(BASE, "data"))
LOG_DIR = os.environ.get("GONGOMESH_LOG", os.path.join(BASE, "log"))

DEFAULT_CONFIG = {
    "gateway_id": "GongoMESH-GW-001",
    "token": "",                      # token do gateway (sneo_gw_...)
    "sirineo_url": "https://app-homo.sirineothings.io/api/telemetria",
    "comandos_ativo": False,          # busca comandos na plataforma (rotas /api/gateway/*)
    "comandos_intervalo_s": 1,        # segundos entre as consultas, mínimo 1
    "telemetria_v11": False,          # campos novos do contrato (seq, ts_ms, origem, ioN_modo...): True = todos os nós, ou o endereço de um só
    "telemetria_campos": {},          # troca o nome de um campo enviado: {"luminosity_pct": "luz"}; "" deixa de enviar
    "http_timeout": 10,
    "serial_port": "/dev/serial0",
    "baudrate": 9600,
    "api_escaped": False,             # False = AP=1, True = AP=2
    "pan_id": "1979",
    "channel": "16",
    "nome_no": "CoordGongoMESH1",
    "heartbeat_s": 60,                # POST periódico do gateway (status)
    "queue_max": 5000,                # máx. de mensagens pendentes no disco
    "dashboard_dir": "",              # vazio = pasta 'dashboard' do projeto
    "web_host": "0.0.0.0",
    "web_port": 8080,
    "web_user": "",                   # vazio = sem autenticação
    "web_password": "",
}

DEFAULT_DEVICE = {
    "ieee": "",
    "nome": "",
    "tipo": "temperature",   # temperature | button | sensor | actuator
    "token": "",             # sneo_dev_...
    "ativo": True,
    "adc_temp": "AD3",       # canal ADC da temperatura (BEESP MF V1.2: TMP36 no AD3)
    "adc_hum": "",           # canal ADC da umidade ("" = sem sensor; a BEESP MF não traz um)
    "vref_mv": 1200,         # referência do ADC; atualizada quando a tela lê o nó (XBee 3 usa 1250)
    "min_interval_s": 0,     # 0 = envia toda amostra recebida
}

_lock = threading.Lock()


def _atomic_write(path: str, data: dict, private: bool = False) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    if private:
        os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def normalize_ieee(value: str) -> str:
    """'0013A2004197F72B', '13a2004197f72b' -> '0013A2004197F72B' (16 hex)."""
    v = "".join(c for c in str(value).upper() if c in "0123456789ABCDEF")
    return v.zfill(16)[-16:] if v else ""


def load_config() -> dict:
    cfg = deepcopy(DEFAULT_CONFIG)
    with _lock:
        if os.path.exists(CONFIG_PATH):
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg.update(json.load(f))
    cfg["baudrate"] = int(cfg["baudrate"])
    cfg["web_port"] = int(cfg["web_port"])
    return cfg


def save_config(cfg: dict) -> None:
    with _lock:
        _atomic_write(CONFIG_PATH, cfg, private=True)


def load_devices() -> list:
    with _lock:
        if not os.path.exists(DEVICES_PATH):
            return []
        with open(DEVICES_PATH, "r", encoding="utf-8") as f:
            raw = json.load(f)
    devs = raw["devices"] if isinstance(raw, dict) else raw
    out = []
    for d in devs:
        item = deepcopy(DEFAULT_DEVICE)
        item.update(d)
        item["ieee"] = normalize_ieee(item["ieee"])
        out.append(item)
    return out


def save_devices(devices: list) -> None:
    with _lock:
        _atomic_write(DEVICES_PATH, {"devices": devices}, private=True)


def find_device(devices: list, ieee: str):
    ieee = normalize_ieee(ieee)
    for d in devices:
        if d["ieee"] == ieee:
            return d
    return None
