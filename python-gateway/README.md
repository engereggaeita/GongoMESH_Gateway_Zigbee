# GongoMESH Zigbee Gateway v2 (SiriNEO Things)

Serviço único: coordenador XBee (modo API) → telemetria → fila persistente → SiriNEO Things, com painel web.

## Instalação (Raspberry)
    cd ~/GongoMESH_Zigbee_Gateway
    cp config/gateway_config.example.json config/gateway_config.json   # edite o token do gateway
    ./deploy/install.sh
Painel: http://IP:8080 — logs: `journalctl -u gongomesh-gateway -f`

## Primeiro uso
1. No painel, **Colocar coordenador em modo API (AP=1)** (só necessário se o módulo estiver em AP=0).
2. **Aplicar PAN/Nome** (CE=1, ID, SC=FFFF, NJ=FF, NI, WR).
3. **Descobrir nós** → **Cadastrar** o nó da BEESP MF com o token `sneo_dev_...`.
4. Ajuste `adc_temp`/`adc_hum` do dispositivo conforme o canal ADC de cada sensor.

## Migração
Substitui `gateway.py`, `web_panel.py` e `api_server.py` (o antigo depende de Zigbee2MQTT, não usado).
Pare o `web_panel.py` antigo antes de subir o serviço (mesma porta 8080). `devices.json` antigo é lido sem alterações.

## Testes
    python3 -m unittest discover -s tests -v

## Limitações conhecidas
- Nome do coordenador: alfanumérico, ≤20 caracteres (firmware 1014).
- Fórmulas de temperatura/umidade e mapeamento de canais ADC não foram validados com a BEESP MF real.
- Sem HTTPS no painel: use Tailscale ou defina `web_user`/`web_password`.
