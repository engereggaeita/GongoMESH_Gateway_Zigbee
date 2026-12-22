# GongoMESH Zigbee Gateway v2.1 (SiriNEO Things)

Um serviço só no Raspberry: coordenador XBee (modo API) → telemetria → fila persistente → SiriNEO Things,
com o **Dashboard original (Angular)** na página inicial e o painel de cadastro em `/admin`.

    XBee ──serial──► gateway (Python) ──► SiriNEO Things   (fila em disco, reenvia se a internet cair)
                          │
                          ├── /            Dashboard (login, rede, terminal, medidores, comandos AT remotos)
                          └── /admin       dispositivos, tokens SiriNEO, PAN/nome do coordenador, status da fila

O Python é o único dono da porta serial. O Dashboard recebe os mesmos eventos que o Node enviava
(`update`, `updateTable`, `updateSamples`) por Server-Sent Events (`/events`) e envia comandos por `POST /socket/emit`
(adaptador `dashboard/assets/js/gm-socket.js`, no lugar do socket.io). Não precisa de Node.

## Instalação (Raspberry)
    git clone https://github.com/engereggaeita/GongoMESH_Gateway_Zigbee.git
    cd GongoMESH_Gateway_Zigbee/python-gateway
    bash deploy/install.sh
Depois abra `http://IP-DO-RASPBERRY:8080` (login do Dashboard: `engebot` / `engebot`).
Para atualizar: `git pull && bash deploy/install.sh`.

## Primeiro uso
1. Pare o `web_panel.py` e qualquer Node antigo (usam a serial e a porta 8080).
2. `/admin` → **Colocar coordenador em modo API (AP=1)** (só se o módulo ainda estiver em AP=0).
3. `/admin` → **Aplicar PAN/Nome** e cole o **token do gateway** (`sneo_gw_...`) em Configuração.
4. Dashboard → **Pesquisar** (ATND) → anote o endereço do nó → `/admin` → **Cadastrar** com o token `sneo_dev_...`.
5. Canais ADC padrão (como no projeto original): AD0=potenciômetro, AD1=luz, AD2=temperatura, AD3=umidade. Ajuste `adc_temp`/`adc_hum` se a fiação for outra.

## O que mudou no Dashboard original
- `localhost:3000` → endereços relativos; `/socket.io/socket.io.js` → `gm-socket.js`.
- A seleção de porta/velocidade é informativa: quem define é o `/admin` (o gateway mantém a serial aberta 24 h).
- Tabela de nós sem linhas duplicadas; `Console.log` → `console.log` (erro que travava a tela com botões todos soltos).
- Botão **Admin SiriNEO** na barra superior. O servidor aceita `logo.png` = `logo.PNG` (o projeto foi feito no Windows).
- A pasta `node-ui/` fica só como histórico do projeto Node.

## Testes
    python3 -m unittest discover -s tests -v

## Limitações conhecidas
- Ainda não testado com o XBee e a BEESP MF reais (testado com XBee simulado em porta serial virtual).
- Fórmulas de temperatura/umidade (copiadas do frame-parser.js original) a confirmar com leituras reais.
- O login do Dashboard (`engebot`/`engebot`) é só da tela. Para proteger o servidor, defina `web_user` e
  `web_password` em `config/gateway_config.json` (vale para o Dashboard e o `/admin`).
- Sem HTTPS: use VPN (Tailscale) para acesso fora da rede local.
- Nome do coordenador: alfanumérico, ≤ 20 caracteres (firmware 1014).
