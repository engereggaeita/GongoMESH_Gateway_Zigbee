# GongoMESH Zigbee Gateway v2.4 (SiriNEO Things)

Um serviço só no Raspberry: coordenador XBee (modo API) → telemetria → fila persistente → SiriNEO Things,
com as telas no padrão da SiriNEO Things na página inicial e a Administração no mesmo menu (`/admin` leva até ela).

    XBee ──serial──► gateway (Python) ──► SiriNEO Things   (fila em disco, reenvia se a internet cair)
                          │
                          ├── /            telas da rede e da BEESP MF, terminal e configuração dos XBee
                          └── /admin       dispositivos, tokens SiriNEO, PAN/nome do coordenador, status da fila

O Python é o único dono da porta serial. O Dashboard recebe os mesmos eventos que o Node enviava
(`update`, `updateTable`, `updateSamples`) por Server-Sent Events (`/events`) e envia comandos por `POST /socket/emit`
(adaptador `dashboard/assets/js/gm-socket.js`, no lugar do socket.io). Não precisa de Node.

## Instalação (Raspberry)
    git clone https://github.com/engereggaeita/GongoMESH_Gateway_Zigbee.git
    cd GongoMESH_Gateway_Zigbee/python-gateway
    bash deploy/install.sh
Depois abra `http://IP-DO-RASPBERRY:8080` e entre com o usuário e a senha que o instalador mostra no final.
Para atualizar: `git pull && bash deploy/install.sh`.

## Primeiro uso
1. Pare o `web_panel.py` e qualquer Node antigo (usam a serial e a porta 8080).
2. Na janela inicial, escolha a porta serial e o baud rate e clique em **Conectar**. Se o módulo ainda estiver em AP=0, use **Colocar em modo API**.
3. **Administração**, passo 1: cole o **token do gateway** (`sneo_gw_...`). PAN e nome do coordenador ficam em Opções avançadas.
4. **Administração**, passo 2: **Procurar nós** e **Cadastrar** com o token `sneo_dev_...`. Em **Pinos da BEESP MF**, defina os pinos de cada nó.
5. Canais ADC padrão (BEESP MF V1.2): AD0=potenciômetro 2, AD1=potenciômetro 1, AD2=luz, AD3=temperatura, sem umidade. Ajuste `adc_temp`/`adc_hum` se a fiação for outra.

## Telas da BEESP MF (v2.2)
- Menu lateral com botão sanduíche: Dispositivos, Saída digital, Entrada digital, Leitura analógica, Saída PWM, Configurar XBee, Console e Pinos da BEESP MF.
- No alto, a trilha mostra onde você está, com Voltar e Fechar. O Voltar do navegador anda pelas telas e capítulos do painel e, com uma janela aberta, só fecha a janela.
- Porta serial, baud rate e **Conectar** abrem numa janela ao entrar no painel (e pelo botão no alto do menu) e valem na hora, sem reiniciar o serviço. Se a porta não abrir, a anterior é mantida.
- Pinagem da brochura V1.2 em `gongomesh/beesp.py` (um lugar só; as telas leem dali). Temperatura (TMP36) no AD3 e LDR no AD2.
- `Pinos da BEESP MF` lê o nó, envia só o que muda, aplica tudo de uma vez (`AC`), confere lendo de novo e, se pedido, grava (`WR`).
- `Configurar XBee` lê e grava os comandos AT do coordenador ou de qualquer nó, em grupos, com explicação, faixa e padrão. Guarda e carrega perfis em arquivo. No coordenador, os comandos que cortariam a serial do gateway (`BD`, `AP`, `RE`...) ficam bloqueados.
- Nos campos numéricos, escreva em decimal ou na unidade de verdade (segundos, ms, volts, %) ou em hexadecimal: um campo converte o outro. Valores especiais, como `AR` = FF (desligado), têm botão próprio.
- XBee em adaptador USB (TIBEE e parecidos): a mesma tela lista os adaptadores das entradas USB, procura a velocidade e o modo de cada XBee sem mudar nada nele e o configura sem desligar o coordenador. Depois mostra uma ficha com nome, modelo, endereços, rede, canal e modo. A mesma busca está na janela de conexão. Módulos em modo transparente são configurados pelo modo de comando (`+++`). Código em `gongomesh/usb.py`.
- `Teoria Zigbee` (menu Aprender, ou `/teoria.html`) ensina redes Zigbee e os módulos da Digi, com as fontes citadas. `Tutorial BEESP MF` (ou `/beesp-mf.html`) ensina a placa, os jumpers e os pinos.
- `Terminal`: clique em um frame para vê-lo em HEX, por partes ou em JSON.
- `Console` monta frames `0x10`, `0x17` e `0x08`, calcula tamanho e checksum, e mostra enviados e recebidos em janelas separadas (Explicado, HEX, ASCII ou Decimal).
- Leitura analógica em gauges ou em cartões com gráfico. Umidade e chuva ficam sem valor até alguém escolher o canal do sensor.
- PWM (`P0`/`P1` = 2, `M0`/`M1`) só existe no XBee 3. Retire os jumpers J2 e J3 para não acionar os relés por PWM.
- API: `GET /api/painel` e `POST /api/no/{ler,configurar,saida,pwm,amostrar}` (JSON).
- Ver as telas sem XBee: `python3 gongomesh_gateway.py --demo` (nós simulados, nada vai para a SiriNEO).
- A tela anterior continua em `/home-classico.html`.

## Tela Dispositivos
- **Sinal:** o gateway lê `DB` em cada nó, um por vez, a cada minuto e só com a tela aberta. Pelo manual da Digi, o valor é só do último salto. Faixas usadas (escolha nossa): forte até -65 dBm, bom até -80, fraco até -90 e, abaixo disso, muito fraco.
- **Copiar:** copia o endereço de 64 bits para cadastrar o nó na plataforma.

## Reiniciar pelo painel
- Botão **Reiniciar**, no pé do menu. **Aplicação do gateway** fecha e abre o programa, já com os arquivos atuais da pasta, e a página recarrega sozinha. O login continua valendo.
- **Só o rádio do coordenador** envia `FR` ao XBee do gateway. O que não foi gravado com `WR` se perde.

## Login
- Um só, na tela `/login.html`, conferido no servidor. Vale para as telas, o `/admin` e a API.
- Usuário e senha: `web_user`/`web_password` em `config/gateway_config.json`. Se estiverem vazios, o `install.sh` cria uma senha e a mostra no final.
- A sessão fica em um cookie (`HttpOnly`) por 12 h, ou 30 dias com "Lembrar-me". Trocar a senha encerra todas. Cinco erros seguidos pedem 30 s de espera.
- Scripts: `POST /api/entrar` com `{"usuario": "...", "senha": "..."}` e reenvie o cookie. O Basic Auth da v2.2 não é mais aceito.

## O que mudou no Dashboard original
- `localhost:3000` → endereços relativos; `/socket.io/socket.io.js` → `gm-socket.js`.
- A seleção de porta/velocidade é informativa: quem define é o `/admin` (o gateway mantém a serial aberta 24 h).
- Tabela de nós sem linhas duplicadas; `Console.log` → `console.log` (erro que travava a tela com botões todos soltos).
- Botão **Admin SiriNEO** na barra superior. O servidor aceita `logo.png` = `logo.PNG` (o projeto foi feito no Windows).
- A pasta `node-ui/` fica só como histórico do projeto Node.

## O que vai para a SiriNEO Things
Um `POST` em JSON por amostra de cada nó cadastrado, com `token`, `gateway`, `zigbee_ieee`, `nome`, `pan_id` e as leituras abaixo. Sem leitura, o campo não vai.

| Campo | Valor | De onde vem |
|---|---|---|
| `temperature` | °C | canal `adc_temp` do cadastro (TMP36 no AD3) |
| `humidity` | % | canal `adc_hum` do cadastro, se houver sensor |
| `luminosity_pct` | 0 a 100, relativo | LDR, AD2 |
| `pot1_pct`, `pot2_pct` | 0 a 100 | AD1 e AD0 |
| `relay1` a `relay4` | 1 ligado, 0 desligado | HK1 (pino 7), HK2 (pino 6), HK3 (pino 12), HK4 (pino 11), só no modo saída |
| `button1` a `button4` | 1 pressionado, 0 solto | PB-1 (pino 7), PB-2 (pino 6), PB-3 (pino 11), PB-4 (pino 12), só no modo entrada |
| `battery_v`, `battery_pct` | V e % | quando o nó envia a alimentação |

- Relé e botão usam o mesmo pino: o gateway lê o modo do nó sozinho e, até conseguir, deixa os dois de fora.
- Relé acionado pelo painel é enviado na hora, em um pacote só com ele. Mudança de botão não espera o intervalo mínimo do cadastro.
- Para trocar nomes, em `config/gateway_config.json`: `"telemetria_campos": {"luminosity_pct": "luz", "pot2_pct": ""}`. Vazio deixa de enviar.

## Nomes dos dispositivos
O último nome conhecido de cada nó fica no banco `data/nomes.db` (SQLite), que não vai para o Git e continua valendo depois de reiniciar ou atualizar. Código em `gongomesh/nomes.py`.
- O nome gravado no XBee (`NI`) vale mais que o do cadastro. Um pacote sem nome nunca apaga o que está no banco; só apagar o `NI` em Configurar XBee apaga.
- Quando chega algo de um nó sem nome conhecido, o gateway lê o `NI` dele em segundo plano: a cada 30 s se ele não responder, a cada hora se responder que não tem nome.

## Comandos e campos novos (contrato v1.2 com a SiriNEO Things)
Os dois vêm **desligados**, cada um com a sua chave. Ligue em Administração, Opções avançadas, **Comandos da SiriNEO Things**.
- **Receber comandos** (`comandos_ativo`): consulta `GET /api/gateway/comandos/pendentes` a cada `comandos_intervalo_s` (vale o maior entre este e o `intervalo_s` da resposta), com o token do gateway no cabeçalho. Aciona `relay1` a `relay4`, `rgb_r`, `rgb_g` (0/1) e `pwm0`, `pwm1` (0 a 100), um por vez, lê o pino de volta e confirma em `POST /api/gateway/comandos/<id>/confirmacao`. Código em `gongomesh/comandos_nuvem.py`.
- Resultados e confirmações ficam em `data/comandos.db`: um id já resolvido não aciona de novo, só repete a confirmação. O comando é reconhecido por `id` + `criado_em`.
- **Campos novos** (`telemetria_v11`: desligado, um nó de teste ou todos): `seq` (por nó, em disco), `ts_ms`, `origem`, `io1_modo` a `io4_modo`, `pwm0_pct`, `pwm1_pct`, `rgb_r`, `rgb_g`, debounce de 30 ms nos botões e, no heartbeat, `versao`, `intervalo_comandos_s` e `comandos_na_fila`.
- Sem contador salvo, o `seq` começa pela hora em segundos, para não repetir um número já usado.
- Depois de qualquer acionamento, pelo painel ou pela plataforma, o gateway lê todos os pinos do nó com um `IS` e envia todas as saídas, com `origem` "comando". Com os campos novos desligados vão só os relés. Frames montados à mão no Console não disparam esse envio.
- A Administração mostra o erro atual e a última falha de envio e de consulta, com a hora (por exemplo, quando o DNS não responde).
- LED RGB: grave `D8` = 4 e `P2` = 4 em cada nó, com `SM` = 0, em Configurar XBee. O azul não tem pino no XBee.
- `estado_lido` é o registro do pino no XBee. Não prova que o relé físico atuou.

## Testes
    python3 -m unittest discover -s tests -v

## Limitações conhecidas
- Ainda não testado com o XBee e a BEESP MF reais (testado com XBee simulado em porta serial virtual).
- Fórmulas de temperatura/umidade (copiadas do frame-parser.js original) a confirmar com leituras reais.
- Leituras entregues com mais de 30 s de atraso levam o campo `medido_em` (UTC). Falta confirmar se a SiriNEO o usa.
- Sem HTTPS: use VPN (Tailscale) para acesso fora da rede local.
- Nome do coordenador: alfanumérico, ≤ 20 caracteres (firmware 1014).
