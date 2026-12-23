"""Catálogo dos comandos AT do XBee Zigbee e leitura/gravação deles em qualquer módulo da rede.

Fontes: Digi XBee 3 Zigbee RF Module User Guide (nomes, faixas e padrões) e XBee/XBee-PRO ZB RF Modules,
"XBee Command Reference Tables", 2010 (valores dos módulos S2/S2B, em `s2`).
Ficam de fora os comandos que não funcionam por frame API ou que exigem ferramenta própria: FS, FK, PY, %P, %F e senhas SRP.
"""
import threading
import time
from typing import Dict, List, Optional

from .beesp import STATUS, ErroNo
from . import xbee_api as xb

NUM, BITS, OPCOES, TEXTO, CHAVE, LEITURA, ACAO = "num", "bits", "opcoes", "texto", "chave", "leitura", "acao"
MAX32, MAX64 = 0xFFFFFFFF, 0xFFFFFFFFFFFFFFFF

LIGA = {0: "Desligado", 1: "Ligado"}
_DIO = {3: "Entrada digital", 4: "Saída digital em nível baixo", 5: "Saída digital em nível alto"}
_SPI = {4: _DIO[4], 5: _DIO[5]}
_CANAIS = {b: f"Canal {b + 11} (0x{b + 11:02X})" for b in range(16)}
_PR = {i: n for i, n in enumerate(("DIO4, pino 11", "DIO3, pino 17", "DIO2, pino 18", "DIO1, pino 19", "DIO0, pino 20", "DIO6, pino 16",
                                    "DIO8, pino 9", "DIO14, pino 3", "DIO5, pino 15", "DIO9, pino 13", "DIO12, pino 4", "DIO10, pino 6",
                                    "DIO11, pino 7", "DIO7, pino 12", "DIO13, pino 2", "DIO15", "DIO16", "DIO17", "DIO18", "DIO19"))}
_IC = {i: f"DIO{i}, pino {p}" for i, p in enumerate((20, 19, 18, 17, 11, 15, 16, 12, 9, 13, 6, 7, 4, 2, 3))}


def _c(cmd, nome, tipo, desc, faixa=None, padrao=None, **x) -> dict:
    """x: opcoes, bits, unidade, especial (valor que não é número: desligado, sempre...), so_unidade, decimal, s2, so ('xb3'/'s2'), rede, serial, local, risco, param."""
    d = {"cmd": cmd, "nome": nome, "tipo": tipo, "desc": desc, **x}
    if tipo == OPCOES:
        faixa = faixa or (min(x["opcoes"]), max(x["opcoes"]))
    if faixa:
        d["min"], d["max"] = faixa
        d["bytes"] = x.get("bytes") or max(1, (faixa[1].bit_length() + 7) // 8)
    if padrao is not None:
        d["padrao"] = padrao
    # rede: aplicar pode tirar o módulo da rede. serial: no coordenador, cortaria a conversa com o gateway.
    return d


def _pino(cmd, nome, extra, padrao=0, desc="", **x):
    return _c(cmd, nome, OPCOES, desc or "Função deste pino do módulo.", None, padrao, opcoes={0: "Desligado", **extra}, **x)


GRUPOS: List[tuple] = [
    ("Rede", "Como o módulo forma a rede ou entra nela.", [
        _c("CE", "Função na rede", OPCOES, "Define se o módulo forma a rede (coordenador) ou entra em uma que já existe. Para ser coordenador, SM precisa ser 0.",
           None, 0, opcoes={0: "Entrar na rede", 1: "Formar a rede (coordenador)"}, rede=True, so="xb3"),
        _c("ID", "PAN ID estendido", NUM, "Identidade da rede, em 64 bits. Um nó só entra na rede que tem este mesmo número. Com 0, o nó entra em qualquer rede aberta, "
           "e o coordenador sorteia um número.", (0, MAX64), 0, rede=True, especial={0: "Qualquer rede"}),
        _c("II", "PAN ID inicial de 16 bits", NUM, "Usado só para trocar o coordenador de uma rede que já existe. No valor padrão (FFFF), a rede sorteia o número, que é o recomendado.",
           (0, 0xFFFF), 0xFFFF, rede=True, especial={0xFFFF: "Sorteado pela rede"}),
        _c("ZS", "Perfil da pilha Zigbee", OPCOES, "Precisa ser igual em todos os módulos da rede. Deixe em 0 quando só houver XBee. No XBee 3, mudar este valor grava tudo e reinicia o módulo.",
           None, 0, opcoes={0: "Só módulos Digi", 1: "Zigbee 2006 (antigo)", 2: "Zigbee PRO (outros fabricantes)"}, rede=True),
        _c("SC", "Canais de busca", BITS, "Canais em que o módulo procura ou forma a rede. Cada bit é um canal. Evite o canal 26: nele a potência é limitada a 8 dBm.",
           (1, 0xFFFF), 0x7FFF, bits=_CANAIS, rede=True, s2={"padrao": 0x1FFE}),
        _c("SD", "Tempo de busca por canal", NUM, "Expoente do tempo de escuta em cada canal. Cada ponto a mais dobra o tempo da busca.", (0, 7), 3, rede=True),
        _c("NJ", "Tempo aberto para novos nós", NUM, "Por quantos segundos este módulo aceita novos nós depois de ligar. FF deixa a rede sempre aberta, o que é prático na instalação, "
           "mas foge do Zigbee 3.0. Em 0, só abre com o botão de comissionamento ou com CB2.", (0, 0xFF), 0xFE, unidade="s", s2={"padrao": 0xFF}, especial={0: "Fechada", 0xFF: "Sempre aberta"}),
        _c("JV", "Conferir o coordenador ao entrar", OPCOES, "Ligado, o roteador confirma que o coordenador está no canal ao entrar ou religar. Se não achar, sai e procura outra rede.",
           None, 0, opcoes=LIGA),
        _c("NW", "Vigia da rede", NUM, "Se o módulo ficar três vezes este tempo sem ouvir o coordenador, sai da rede e procura outra. 0 desliga.", (0, 0x64FF), 0, unidade="min", especial={0: "Desligado"}),
        _c("JN", "Avisar ao entrar", OPCOES, "Ligado, o módulo se apresenta a toda a rede quando liga ou entra. Desligue em redes grandes, para não encher o ar de avisos.", None, 0, opcoes=LIGA),
        _c("DJ", "Impedir entrada em redes", OPCOES, "Impede este módulo de entrar em outra rede. Não é gravado: volta ao normal quando o módulo é desligado.", None, None,
           opcoes={0: "Pode entrar", 1: "Não pode entrar"}, so="xb3"),
        _c("CR", "Conflitos para trocar o PAN", NUM, "Quantos avisos de conflito de PAN, em um minuto, fazem o coordenador trocar o PAN de 16 bits. 0 nunca troca.", (0, 0x3F), 3, especial={0: "Nunca troca"}),
        _c("DO", "Opções diversas", BITS, "Ajustes finos que não têm comando próprio.", (0, 0xFF), 0x40, so="xb3",
           bits={4: "Não esperar mais tempo em envios", 5: "Não confirmar amostras de end device", 6: "Concentrador com muita memória", 7: "O vigia (NW) só sai da rede ao achar outra válida"}),
        _c("DC", "Opções de entrada na rede", BITS, "Ajustes de como o nó entra na rede. Só valem com CE = 0.", (0, 0xFFFF), 0, so="xb3",
           bits={0: "Usar o código de instalação como chave", 1: "Ignorar pedidos para sair da rede", 2: "Mostrar cada passo da entrada", 3: "Preferir o sinal mais forte",
                 5: "Roteador órfão tenta voltar sem sair da rede"}),
        _c("C8", "Compatibilidade com XBee antigo", BITS, "Ligue o bit 4 em redes que misturam XBee 3 com módulos anteriores, para a escolha das rotas ficar justa. Mudar este bit grava tudo e reinicia o módulo.",
           (0, 0x10), 0, bits={4: "Medir a qualidade do sinal como nos XBee antigos"}, so="xb3", rede=True),
    ]),
    ("Estado da rede", "Só leitura: em que situação o módulo está agora.", [
        _c("AI", "Situação da associação", LEITURA, "Diz se o módulo entrou na rede e, se não entrou, por quê.", (0, 0xFF), opcoes={
            0x00: "Na rede", 0x21: "Nenhuma rede encontrada", 0x22: "Nenhuma rede com este PAN ID nestes canais", 0x23: "Rede encontrada, mas fechada para novos nós",
            0x24: "Nenhuma rede aceitando nós", 0x25: "Estado inesperado", 0x27: "A tentativa de entrar falhou", 0x2A: "Falha ao iniciar o coordenador", 0x2B: "Procurando um coordenador que já exista",
            0x2C: "Falha ao sair da rede", 0x40: "Entrou, esperando a nova chave", 0x41: "Nova chave recebida", 0x44: "Não recebeu a nova chave", 0xAB: "O vizinho não respondeu",
            0xAC: "Chave de rede recebida sem proteção", 0xAD: "Não recebeu a chave de rede", 0xAF: "A chave do módulo não confere", 0xFF: "Iniciando ou procurando rede"}),
        _c("OP", "PAN ID em uso", LEITURA, "PAN ID de 64 bits da rede em que o módulo está.", (0, MAX64)),
        _c("OI", "PAN ID de 16 bits em uso", LEITURA, "Número curto da rede, sorteado quando ela se forma.", (0, 0xFFFF)),
        _c("CH", "Canal em uso", LEITURA, "Canal de rádio, de 11 a 26. 0 significa fora da rede.", (0, 0x1A), decimal=True),
        _c("MY", "Endereço de 16 bits", LEITURA, "Endereço curto, sorteado ao entrar na rede. O coordenador é sempre 0000. FFFE significa fora da rede.", (0, 0xFFFF)),
        _c("MP", "Endereço do pai", LEITURA, "Endereço curto do roteador que atende este end device. FFFE significa sem pai.", (0, 0xFFFF)),
        _c("NC", "Vagas para end devices", LEITURA, "Quantos end devices ainda podem se ligar a este módulo.", (0, 0xFF), decimal=True),
    ]),
    ("Endereçamento", "Quem é este módulo e para quem ele envia.", [
        _c("NI", "Nome do módulo", TEXTO, "Nome que aparece na pesquisa de nós. Até 20 letras ou números, sem vírgula nem acento.", (0, 20), " "),
        _c("SH", "Número de série, parte alta", LEITURA, "Metade alta do endereço único de 64 bits, gravado na fábrica.", (0, MAX32)),
        _c("SL", "Número de série, parte baixa", LEITURA, "Metade baixa do endereço único de 64 bits.", (0, MAX32)),
        _c("DH", "Destino, parte alta", NUM, "Com DL, forma o endereço para onde vão as amostras de entradas e sensores. DH = 0 e DL = 0 enviam ao coordenador.", (0, MAX32), 0),
        _c("DL", "Destino, parte baixa", NUM, "Metade baixa do endereço de destino. DH = 0 e DL = FFFF enviam a todos os módulos.", (0, MAX32), 0),
        _c("NH", "Máximo de saltos", NUM, "Define quanto tempo o módulo espera a confirmação de um envio: 50 × NH + 100 ms.", (0, 0xFF), 0x1E),
        _c("BH", "Saltos do broadcast", NUM, "Quantos saltos percorre uma mensagem enviada a todos. 0 usa o máximo.", (0, 0x1E), 0, especial={0: "Usa o máximo"}),
        _c("AR", "Anúncio de rota ao concentrador", NUM, "Intervalo entre anúncios que ensinam à rede o caminho até este módulo. Use em um só módulo, normalmente o coordenador. FF desliga.",
           (0, 0xFF), 0xFF, unidade="× 10 s", especial={0: "Um anúncio só", 0xFF: "Desligado"}),
        _c("DD", "Tipo de equipamento", NUM, "Número que identifica o tipo de equipamento na pesquisa de nós.", (0, MAX32), 0x120000, s2={"padrao": 0x30000}),
        _c("NT", "Tempo da pesquisa de nós", NUM, "Quanto tempo esperar pelas respostas da pesquisa (ND).", (0x20, 0xFF), 0x3C, unidade="× 100 ms"),
        _c("NO", "Opções da pesquisa de nós", BITS, "O que incluir na resposta da pesquisa.", (0, 3), 0, bits={0: "Incluir o tipo de equipamento (DD)", 1: "O próprio módulo também responde"}),
        _c("NP", "Tamanho máximo do pacote", LEITURA, "Quantos bytes de dados cabem em um envio.", (0, 0xFFFF), decimal=True, unidade="bytes"),
        _c("TO", "Opções de envio", BITS, "Usadas no modo transparente, ou quando o campo de opções do frame é 0.", (0, 0xFF), 0, so="xb3",
           bits={0: "Sem novas tentativas", 4: "Sessão segura", 5: "Criptografia de ponta a ponta", 6: "Espera estendida"}),
        _c("SE", "Endpoint de origem", NUM, "Só vale no modo transparente (AP = 0).", (0, 0xFF), 0xE8),
        _c("DE", "Endpoint de destino", NUM, "Só vale no modo transparente (AP = 0).", (0, 0xFF), 0xE8),
        _c("CI", "Cluster", NUM, "Só vale no modo transparente. 11 é o de dados; 12 devolve a mensagem a quem enviou, para teste.", (0, 0xFFFF), 0x11),
    ]),
    ("Segurança", "Criptografia da rede. Precisa ser igual em todos os módulos.", [
        _c("EE", "Criptografia", OPCOES, "Liga a criptografia AES de 128 bits. Todos os módulos da rede precisam do mesmo valor. Mudar em um só o deixa isolado.", None, 0, opcoes=LIGA, rede=True),
        _c("EO", "Opções da criptografia", BITS, "Só valem com EE = 1.", (0, 0xFF), 2, rede=True, s2={"padrao": 0},
           bits={0: "Aceitar chave de rede sem proteção (inseguro)", 1: "Central de confiança no coordenador", 2: "Chaves derivadas do endereço", 3: "Avisar entrada de nós",
                 4: "Aceitar a chave padrão conhecida (inseguro)"}),
        _c("KY", "Chave de acesso à rede", CHAVE, "Chave que o nó apresenta para entrar. Tem 32 dígitos hexadecimais e nunca é mostrada de volta.", rede=True, bytes=16),
        _c("NK", "Chave da rede", CHAVE, "Chave que cifra o tráfego. Só no coordenador. Em 0 ela é sorteada, que é o recomendado.", rede=True, bytes=16),
        _c("KT", "Validade do registro de um nó", NUM, "Por quanto tempo vale o registro da chave de um nó que vai entrar.", (0x1E, 0xFFFF), 0x12C, unidade="s", so="xb3"),
        _c("DM", "Recursos bloqueados", BITS, "Desliga recursos do módulo.", (0, 0x1C), 0, so="xb3",
           bits={2: "Sem atualização de firmware pelo ar", 3: "Sem senha SRP no lado cliente", 4: "Sem senha SRP no lado servidor"}),
        _c("SA", "Acesso protegido por senha", BITS, "Exige sessão segura para estas funções. Só tem efeito depois de criada uma senha no XCTU. Com o bit 1, o gateway deixa de configurar o nó à distância.",
           (0, 0xFFFF), 0, so="xb3", bits={1: "Comandos AT remotos", 2: "Dados da serial"}, risco="Com senha criada no módulo, o gateway pode perder o acesso remoto a ele."),
    ]),
    ("Rádio", "Potência e medições do sinal.", [
        _c("PL", "Potência de transmissão", OPCOES, "Potência do rádio. No XBee 3 comum vai de -5 a +8 dBm; no XBee 3 PRO, de -5 a +19 dBm.", None, 4,
           opcoes={0: "0, mínima (-5 dBm)", 1: "1 (-1 dBm; PRO +3)", 2: "2 (+2 dBm; PRO +8)", 3: "3 (+5 dBm; PRO +15)", 4: "4, máxima (+8 dBm; PRO +19)"}),
        _c("PM", "Modo reforçado", OPCOES, "Nos módulos S2, melhora a recepção em 1 dB e a transmissão em 2 dB.", None, 1, opcoes=LIGA, so="s2"),
        _c("PP", "Potência em uso", LEITURA, "Potência de saída com o canal e o PL atuais.", (0, 0xFF), decimal=True, sinal=True, unidade="dBm"),
        _c("DB", "Sinal do último pacote", LEITURA, "Força do último pacote recebido, só no último salto. Quanto mais perto de zero, melhor: -40 é forte e -90 é fraco.", (0, 0xFF), decimal=True, negativo=True, unidade="dBm"),
        _c("EA", "Falhas de confirmação", LEITURA, "Quantos envios ficaram sem confirmação do vizinho. Zera quando o módulo reinicia.", (0, 0xFFFF), decimal=True, so="xb3"),
    ]),
    ("Serial", "Comunicação do módulo com o que está ligado nele. No coordenador, estes comandos ficam bloqueados para o gateway não perder o contato.", [
        _c("BD", "Baud rate", OPCOES, "Velocidade da porta serial do módulo.", None, 3, serial=True, bytes=4,
           opcoes={0: "1200", 1: "2400", 2: "4800", 3: "9600", 4: "19200", 5: "38400", 6: "57600", 7: "115200", 8: "230400 (XBee 3)", 9: "460800 (XBee 3)", 10: "921600 (XBee 3)"}),
        _c("NB", "Paridade", OPCOES, "Conferência de erro da porta serial.", None, 0, serial=True, opcoes={0: "Nenhuma", 1: "Par", 2: "Ímpar", 3: "Marca (só S2)"}),
        _c("SB", "Bits de parada", OPCOES, "Bits de parada da porta serial.", None, 0, serial=True, opcoes={0: "1", 1: "2"}),
        _c("AP", "Modo API", OPCOES, "Como o módulo conversa pela serial. No coordenador do gateway precisa ser API. Nos nós com microcontrolador, depende do programa dele.",
           None, 0, serial=True, opcoes={0: "Transparente (sem API)", 1: "API", 2: "API com escape", 4: "MicroPython (XBee 3)"}, s2={"padrao": 1}),
        _c("AO", "Opções da API", BITS, "Formato dos pacotes recebidos que saem pela serial. O gateway usa 0.", (0, 0xFF), 0, serial=True,
           bits={0: "Usar o frame 0x91 no lugar do 0x90", 1: "Repassar pedidos ZDO não tratados", 2: "Repassar pedidos ZDO tratados", 3: "Repassar pedidos de vínculo"}),
        _c("RO", "Tempo para fechar o pacote", NUM, "No modo transparente, quantos caracteres de silêncio fecham um pacote.", (0, 0xFF), 3, unidade="caracteres"),
        _pino("D6", "Pino 16 (DIO6)", {1: "Controle de fluxo RTS", **_DIO}, serial=True),
        _pino("D7", "Pino 12 (DIO7)", {1: "Controle de fluxo CTS", **_DIO, 6: "RS-485, ativo em baixo", 7: "RS-485, ativo em alto"}, 1),
        _pino("P3", "Pino 2 (DIO13)", {1: "Saída serial DOUT", **_DIO}, 1, serial=True),
        _pino("P4", "Pino 3 (DIO14)", {1: "Entrada serial DIN", **_DIO}, 1, serial=True, so="xb3"),
    ]),
    ("Pinos", "Entradas, saídas e sensores. Para a BEESP MF, a tela Pinos da BEESP MF já faz isso com o nome de cada peça.", [
        _pino("D0", "Pino 20 (AD0)", {1: "Botão de comissionamento", 2: "Entrada analógica", **_DIO}, 1),
        _pino("D1", "Pino 19 (AD1)", {1: "SPI (só furo passante)", 2: "Entrada analógica", **_DIO}),
        _pino("D2", "Pino 18 (AD2)", {1: "SPI (só furo passante)", 2: "Entrada analógica", **_DIO}),
        _pino("D3", "Pino 17 (AD3)", {1: "SPI (só furo passante)", 2: "Entrada analógica", **_DIO}),
        _pino("D4", "Pino 11 (DIO4)", {1: "SPI (só furo passante)", **_DIO}),
        _pino("D5", "Pino 15 (DIO5)", {1: "LED Associate: pisca quando está na rede", **_DIO}, 1),
        _pino("D8", "Pino 9 (DIO8)", {1: "Pedido de sono (SLEEP_RQ)", **_DIO}, 1),
        _pino("D9", "Pino 13 (DIO9)", {1: "Indica acordado ou dormindo", **_DIO}, 1, so="xb3"),
        _pino("P0", "Pino 6 (DIO10)", {1: "Força do sinal (RSSI) em PWM", 2: "Saída PWM0 (XBee 3)", **_DIO}, 1),
        _pino("P1", "Pino 7 (DIO11)", {2: "Saída PWM1 (XBee 3)", **_DIO}),
        _pino("P2", "Pino 4 (DIO12)", {1: "SPI (só furo passante)", **_DIO}),
        *[_pino(f"P{i}", f"DIO{i + 10} (só SMT e Micro)", {1: "SPI", **_SPI}, so="xb3") for i in range(5, 10)],
        _c("M0", "Nível do PWM0", NUM, "Vai de 0 (apagado) a 3FF (100%). Precisa de P0 = 2.", (0, 0x3FF), 0, so="xb3", porcento=0x3FF),
        _c("M1", "Nível do PWM1", NUM, "Vai de 0 (apagado) a 3FF (100%). Precisa de P1 = 2.", (0, 0x3FF), 0, so="xb3", porcento=0x3FF),
        _c("PR", "Resistores internos", BITS, "Liga o resistor interno de cada pino. Vale para entradas digitais e pinos desligados.", (0, 0xFFFFF), 0xFFFF, bits=_PR, s2={"padrao": 0x1FFF}),
        _c("PD", "Direção dos resistores", BITS, "Bit ligado puxa o pino para cima (pull-up); desligado, para baixo (pull-down).", (0, 0xFFFFF), 0xFFFF, bits=_PR, so="xb3"),
        _c("LT", "Piscada do LED Associate", NUM, "Tempo aceso e apagado do LED. 0 usa o ritmo de fábrica; os outros valores começam em 0A.", (0, 0xFF), 0, unidade="× 10 ms", especial={0: "Ritmo de fábrica"}),
        _c("RP", "Duração do PWM de sinal", NUM, "Quanto tempo o pino 6 mostra a força do sinal depois de cada pacote. FF deixa sempre ligado.", (0, 0xFF), 0x28, unidade="× 100 ms", especial={0xFF: "Sempre ligado"}),
    ]),
    ("Amostras de entradas e sensores", "Quando o nó envia o estado dos pinos.", [
        _c("IR", "Intervalo entre amostras", NUM, "De quanto em quanto tempo o nó lê e envia todos os pinos ativos. 0 desliga; o mínimo é 32 (50 ms).", (0, 0xFFFF), 0, unidade="ms", especial={0: "Desligado"}),
        _c("IC", "Enviar quando mudar", BITS, "Entradas digitais que enviam na hora em que mudam de estado. O nó precisa estar acordado.", (0, 0xFFFF), 0, bits=_IC),
        _c("AV", "Referência das entradas analógicas", OPCOES, "Tensão que corresponde à leitura máxima (1023). Nos módulos S2 é fixa em 1,2 V.", None, 0,
           opcoes={0: "1,25 V", 1: "2,5 V", 2: "Alimentação (VDD)"}, so="xb3"),
        _c("V+", "Avisar tensão baixa", NUM, "Inclui a tensão de alimentação na amostra quando ela cai até este valor. 0 nunca inclui; no XBee 3, 1 sempre inclui.", (0, 0xFFFF), 0, unidade="mV", so_unidade="xb3", especial={0: "Nunca avisa"}),
        _c("%V", "Tensão de alimentação", LEITURA, "Tensão no pino de alimentação do módulo.", (0, 0xFFFF), decimal=True, unidade="mV", s2={"fator": 1200 / 1024}),
        _c("TP", "Temperatura do módulo", LEITURA, "Temperatura interna do rádio, não a do ambiente.", (0, 0xFFFF), decimal=True, sinal=True, unidade="°C"),
    ]),
    ("Sono", "Economia de bateria. Só em end devices.", [
        _c("SM", "Modo de sono", OPCOES, "Acima de 0, o módulo vira end device e dorme. Trocar entre roteador e end device faz o módulo sair da rede e entrar de novo.", None, 0,
           opcoes={0: "Sem sono (roteador)", 1: "Pelo pino 9", 4: "Cíclico", 5: "Cíclico, e o pino acorda", 6: "Pelo MicroPython (XBee 3)"}, rede=True,
           risco="Um nó que dorme só responde quando acorda."),
        _c("SP", "Tempo dormindo", NUM, "Duração de cada sono. No pai, é quanto tempo ele guarda a mensagem: use no pai o maior SP dos filhos.", (0x20, 0xAF0), 0x20, unidade="× 10 ms"),
        _c("ST", "Tempo acordado", NUM, "Quanto tempo fica acordado depois da última atividade.", (1, 0xFFFF), 0x1388, unidade="ms"),
        _c("SN", "Sonos até avisar o pino 13", NUM, "Quantos ciclos de sono passam até o pino ON/SLEEP acordar o equipamento ligado ao módulo.", (1, 0xFFFF), 1),
        _c("SO", "Opções de sono", BITS, "Ajustes do sono.", (0, 0xFF), 0, bits={1: "Ficar acordado o tempo ST inteiro", 2: "Dormir SN × SP de uma vez (pode perder dados)"}),
        _c("WH", "Espera ao acordar", NUM, "Atraso antes de enviar dados ao acordar, para o equipamento ligado ao módulo ter tempo de iniciar.", (0, 0xFFFF), 0, unidade="ms", especial={0: "Sem espera"}),
        _c("PO", "Ritmo de consulta ao pai", NUM, "De quanto em quanto tempo o end device acordado pergunta ao pai se há mensagens. 0 usa 100 ms.", (0, 0x1770), 0, unidade="× 10 ms", especial={0: "Ritmo de fábrica (100 ms)"}),
        _c("ET", "Validade do filho no pai", OPCOES, "Depois deste tempo sem contato, o pai esquece o end device.", None, 1, so="xb3",
           opcoes={0: "10 segundos", **{i: f"{2 ** i} minutos" for i in range(1, 15)}}),
    ]),
    ("Bluetooth e localização", "Recursos do XBee 3.", [
        _c("BT", "Bluetooth", OPCOES, "Liga o Bluetooth do módulo. Ligado, o módulo não dorme. Mudar reinicia o módulo.", None, 0, opcoes=LIGA, so="xb3", rede=True),
        _c("BI", "Nome no Bluetooth", TEXTO, "Nome que aparece no celular. Até 22 letras ou números.", (0, 22), " ", so="xb3"),
        _c("BL", "Endereço Bluetooth", LEITURA, "Endereço do rádio Bluetooth.", (0, 0xFFFFFFFFFFFF), so="xb3"),
        _c("PS", "Rodar MicroPython ao ligar", OPCOES, "Executa o programa gravado no módulo quando ele liga.", None, 0, opcoes=LIGA, so="xb3"),
        _c("LX", "Latitude", TEXTO, "Anotação da posição do nó. Até 15 caracteres.", (0, 15), " ", so="xb3"),
        _c("LY", "Longitude", TEXTO, "Anotação da posição do nó. Até 15 caracteres.", (0, 15), " ", so="xb3"),
        _c("LZ", "Altitude", TEXTO, "Anotação da posição do nó. Até 15 caracteres.", (0, 15), " ", so="xb3"),
    ]),
    ("Modo de comando", "Valem só para quem usa o +++ em um terminal serial.", [
        _c("CT", "Tempo para sair do modo", NUM, "Tempo sem comandos até o módulo sair do modo de comando.", (2, 0x28F), 0x64, unidade="× 100 ms"),
        _c("GT", "Silêncio antes e depois do +++", NUM, "Pausa exigida em volta do +++.", (1, 0xCE4), 0x3E8, unidade="ms"),
        _c("CC", "Caractere de comando", NUM, "Código do caractere que se repete três vezes. 2B é o sinal de mais.", (0, 0xFF), 0x2B),
    ]),
    ("Versões", "Só leitura: modelo e firmware.", [
        _c("VR", "Firmware", LEITURA, "Versão do firmware. No XBee 3 Zigbee começa com 1; nos S2 com firmware ZB, com 2.", (0, 0xFFFF)),
        _c("HV", "Hardware", LEITURA, "Modelo da placa. Começa com 19 no XBee S2, 1A no S2 PRO e 41, 42 ou 43 no XBee 3.", (0, 0xFFFF)),
        _c("VH", "Carregador de firmware", LEITURA, "Versão do bootloader.", (0, 0xFFFF), so="xb3"),
        _c("%C", "Compatibilidade de firmware", LEITURA, "Firmware com número menor que este não pode ser gravado no módulo.", (0, 0xFFFF), so="xb3"),
        _c("CK", "Assinatura da configuração", LEITURA, "Muda quando qualquer parâmetro muda. Serve para comparar dois módulos iguais.", (0, 0xFFFF), so="xb3"),
    ]),
    ("Ações", "Ordens imediatas.", [
        _c("WR", "Gravar na memória", ACAO, "Guarda os valores atuais para continuarem depois de desligar. A memória tem um número limitado de gravações.", local=True),
        _c("AC", "Aplicar mudanças", ACAO, "Põe em vigor os valores que estavam na fila.", local=True),
        _c("IS", "Ler os pinos agora", ACAO, "Pede uma amostra na hora. Dá erro se nenhum pino estiver como entrada ou saída.", local=True),
        _c("CB", "Botão de comissionamento", ACAO, "Imita o botão da placa.", param={1: "1 toque: identificar-se na rede", 2: "2 toques: abrir a rede por 1 minuto", 4: "4 toques: voltar ao padrão e sair da rede"},
           risco={4: "O módulo volta à configuração de fábrica e sai da rede."}),
        _c("SI", "Dormir agora", ACAO, "Faz um end device de sono cíclico dormir sem esperar o tempo ST."),
        _c("FR", "Reiniciar o módulo", ACAO, "Reinicia o módulo. O que não foi gravado com WR se perde.", risco="O módulo reinicia, e o que não foi gravado se perde."),
        _c("NR", "Reiniciar a rede", ACAO, "Apaga os dados de rede e procura ou forma a rede de novo.", param={0: "Só neste módulo", 1: "Em toda a rede"},
           risco="O módulo sai da rede e tenta entrar de novo. Em toda a rede, todos os nós param durante esse tempo."),
        _c("RE", "Restaurar o padrão", ACAO, "Volta todos os parâmetros ao padrão, ainda sem aplicar. Use AC para aplicar e WR para gravar.",
           risco="Todos os ajustes do módulo voltam ao padrão quando forem aplicados. O nó pode sair da rede e parar de responder."),
        _c("R1", "Restaurar o de fábrica", ACAO, "Como o RE, mas ignora padrões personalizados.", so="xb3",
           risco="Todos os ajustes do módulo voltam ao de fábrica quando forem aplicados. O nó pode sair da rede e parar de responder."),
    ]),
]
CATALOGO: Dict[str, dict] = {c["cmd"]: c for _, _, cs in GRUPOS for c in cs}
LOCAL = "local"
# restaurar ou reiniciar com o padrão tiraria o coordenador do modo API
PROIBIDOS_LOCAL = {c for c, d in CATALOGO.items() if d.get("serial")} | {"RE", "R1", "%P", "PY", "FS"}
MOTIVO_LOCAL = ("No XBee do gateway, o comando {} cortaria a conversa com o próprio gateway. Para mudá-lo, encaixe o módulo em um adaptador USB.")


# no XBee da USB o baud rate e o modo podem mudar (o gateway acompanha); estes não têm volta por aqui
PROIBIDOS_USB = {"NB", "SB", "P3", "P4"}
MOTIVO_USB = "O comando {} cortaria a conversa com este XBee pela USB. Para mudá-lo, use o XCTU."


FICHA_USB = {"NI", "ID", "AP", "BD", "CE", "SM", "JV", "SC", "ZS", "EE", "KY"}      # mudam o que a ficha mostra


def eh_usb(no: str) -> bool:
    return no.startswith("usb:")


def _tela(d: dict) -> dict:
    """Números em hexadecimal: é como a tela edita, e o JavaScript perde precisão com 64 bits."""
    out = {k: f"{v:X}" if k in ("min", "max", "padrao") and isinstance(v, int) and d["tipo"] != TEXTO else v for k, v in d.items()}
    if "s2" in d and "padrao" in d["s2"]:
        out["s2"] = {**d["s2"], "padrao": f"{d['s2']['padrao']:X}"}
    return out


def catalogo() -> list:
    return [{"nome": n, "desc": d, "comandos": [_tela(c) for c in cs]} for n, d, cs in GRUPOS]


def bloqueado_local(cmd: str, param: bytes) -> bool:
    """No coordenador, estes comandos derrubariam a serial do gateway. Ler é permitido."""
    acao = cmd in ("RE", "R1", "%P")
    return cmd in PROIBIDOS_LOCAL and (acao or bool(param)) or (cmd == "CB" and param[-1:] == b"\x04")


def codificar(cmd: str, valor) -> bytes:
    """Valor da tela (hexadecimal, ou texto nos nomes) -> bytes do parâmetro, conferindo a faixa."""
    d = CATALOGO.get(cmd)
    if not d or d["tipo"] in (LEITURA, ACAO):
        raise ErroNo(f"O comando {cmd} não aceita gravação.")
    v = str(valor)
    if d["tipo"] == TEXTO:
        v = v.strip() or " "
        if len(v) > d["max"] or any(not 0x20 <= ord(ch) <= 0x7E or ch == "," for ch in v):
            raise ErroNo(f"{d['nome']} ({cmd}): use até {d['max']} letras ou números, sem acento nem vírgula.")
        return v.encode("ascii")
    v = v.replace(" ", "")
    if not v or len(v) > 32 or any(ch not in "0123456789abcdefABCDEF" for ch in v):
        raise ErroNo(f"{d['nome']} ({cmd}): escreva um número hexadecimal, só com 0 a 9 e A a F.")
    n = int(v, 16)
    if d["tipo"] == CHAVE:
        return n.to_bytes(16, "big")
    if not d["min"] <= n <= d["max"] or (d["tipo"] == OPCOES and n not in d["opcoes"]):
        raise ErroNo(f"{d['nome']} ({cmd}): o valor precisa ficar entre {d['min']:X} e {d['max']:X}, em hexadecimal.")
    if cmd == "IR" and 0 < n < 0x32 or cmd == "LT" and 0 < n < 0x0A:
        raise ErroNo(f"{d['nome']} ({cmd}): use 0 ou a partir de {'32' if cmd == 'IR' else '0A'}, em hexadecimal.")
    return n.to_bytes(d["bytes"], "big")


def igual(cmd: str, lido: Optional[bytes], pedido: bytes) -> bool:
    if CATALOGO[cmd]["tipo"] == CHAVE:
        return True                                # o módulo nunca devolve a chave
    if lido is None:
        return False
    if CATALOGO[cmd]["tipo"] == TEXTO:
        return lido.strip() == pedido.strip()
    return int.from_bytes(lido, "big") == int.from_bytes(pedido, "big")


class ComandosAT:
    """Lê e grava comandos no coordenador ("local"), em um XBee na USB ("usb:...") ou em um nó, usando a mesma trava do Configurador."""

    def __init__(self, gw, configurador):
        self.gw, self.cfg = gw, configurador
        self.pausa_reinicio = 1.0
        self.espera_rede = 40.0       # segundos para o XBee voltar depois de mudar algo da rede

    def _exclusivo(self, no: str):
        """O XBee da USB tem serial própria: não depende do coordenador nem espera por ele."""
        if not eh_usb(no):
            return self.cfg._exclusivo()
        lock = self.gw.usb.aberto(no)["trava"]
        if not lock.acquire(timeout=15):                   # a leitura da ficha pelo +++ leva alguns segundos
            raise ErroNo("Outra configuração está em andamento. Aguarde terminar.")
        return lock

    def _manda(self, no: str, cmd: str, param: bytes = b"", fila: bool = False):
        """Devolve (status, valor); status None = não respondeu."""
        direto = no == LOCAL or eh_usb(no)
        link = self.gw.usb.aberto(no)["link"] if eh_usb(no) else self.gw.link
        if direto:
            r = link.at(cmd, param, timeout=3.0, fila=fila)
            r = r[0] if r else None
        else:
            r = link.remote_at_wait(no, cmd, param, apply=not fila, timeout=self.cfg.timeout)
        if r is None or (not direto and r.status == 4):
            return None, b""
        return r.status, r.value

    def ler(self, no: str, cmds) -> dict:
        if not isinstance(cmds, list) or not 0 < len(cmds) <= 16 or any(c not in CATALOGO or CATALOGO[c]["tipo"] == ACAO for c in cmds):
            raise ErroNo("Lista de comandos inválida.")
        lock = self._exclusivo(no)
        try:
            return {"valores": self._ler(no, cmds)}
        finally:
            lock.release()

    def _ler(self, no: str, cmds, espera: float = 0) -> dict:
        """`espera`: por quanto tempo insistir com um XBee que está voltando para a rede."""
        out, limite = {}, time.monotonic() + espera
        for c in cmds:
            st, v = self._manda(no, c)
            while st is None and time.monotonic() < limite:
                time.sleep(min(1.0, espera / 10))
                st, v = self._manda(no, c)
            if st is None:
                raise ErroNo("O XBee não respondeu. Confira se ele está ligado; se for um nó que dorme, tente de novo quando ele acordar.")
            out[c] = {"v": v.hex().upper()} if st == 0 else {"erro": STATUS.get(st, f"erro {st}"), "existe": st != 2}
        return out

    def gravar(self, no: str, valores: dict, gravar: bool) -> dict:
        if not isinstance(valores, dict) or not valores:
            raise ErroNo("Nenhuma mudança para gravar.")
        pedidos = {c: codificar(c, v) for c, v in valores.items()}
        if no == LOCAL:
            for c, p in pedidos.items():
                if bloqueado_local(c, p):
                    raise ErroNo(MOTIVO_LOCAL.format(c))
        elif eh_usb(no):
            for c in pedidos:
                if c in PROIBIDOS_USB:
                    raise ErroNo(MOTIVO_USB.format(c))
        # o que mexe com a rede vai por último
        ordem = sorted(pedidos, key=lambda c: bool(CATALOGO[c].get("rede")))
        lock = self._exclusivo(no)
        try:
            for i, c in enumerate(ordem):
                st, _ = self._manda(no, c, pedidos[c], fila=True)
                if st != 0:
                    motivo = "o XBee não respondeu" if st is None else STATUS.get(st, f"erro {st}")
                    fila = f" {', '.join(ordem[:i])} já ficou na fila do módulo e entra em vigor no próximo Aplicar (AC)." if i else ""
                    raise ErroNo(f"{CATALOGO[c]['nome']} ({c}): {motivo}. A gravação parou aqui.{fila}")
            rede = any(CATALOGO[c].get("rede") for c in ordem)
            fala = {c: int.from_bytes(pedidos[c], "big") for c in ("BD", "AP") if c in pedidos} if eh_usb(no) else {}
            # ao mudar a própria serial, a confirmação pode sair já na velocidade nova: quem confere é o religar
            st, _ = self._manda(no, "CN" if fala and self.gw.usb.aberto(no)["modo"] == "comando" else "AC")
            if fala and not self.gw.usb.religar(no, fala.get("BD"), fala.get("AP")):
                self.gw.usb.testar(self.gw.usb.aberto(no)["porta"])
                raise ErroNo("O XBee não respondeu com o baud rate ou o modo novo. Nada foi gravado na memória dele: desligar e ligar o adaptador "
                             "traz a configuração anterior. Estou procurando por ele de novo.")
            if st != 0 and not fala and not (rede and st is None):      # ao trocar de rede, o nó pode sair sem confirmar
                raise ErroNo("O XBee recebeu os valores, mas não confirmou a aplicação. Leia de novo antes de repetir.")
            conferir = [c for c in ordem if CATALOGO[c]["tipo"] != CHAVE] or ["AI"]
            try:
                lidos = self._ler(no, conferir, self.espera_rede if rede else 0)
            except ErroNo:
                if rede:
                    raise ErroNo("Os valores foram aplicados, mas o XBee parou de responder. Ele pode ter trocado de rede. Nada foi gravado na memória dele: "
                                 "desligar e ligar o módulo traz a configuração anterior.") from None
                raise
            ruins = [c for c, r in lidos.items() if c in pedidos and not igual(c, bytes.fromhex(r["v"]) if "v" in r else None, pedidos[c])]
            if ruins:
                raise ErroNo(f"O XBee respondeu, mas a conferência não bate em: {', '.join(ruins)}. Leia de novo.")
            if gravar and self._manda(no, "WR")[0] != 0:
                raise ErroNo("Os valores estão valendo, mas não ficaram gravados na memória do XBee. Tente gravar de novo.")
        except ErroNo:
            self.cfg.esquecer(no)
            raise
        finally:
            lock.release()
        self._mudou(no, ordem, lidos)
        return {"valores": lidos, "gravado": gravar}

    def _mudou(self, no: str, cmds, lidos: dict) -> None:
        """Outras telas guardam uma cópia destes valores."""
        if no == LOCAL:
            self.gw.identificar()
            return
        if eh_usb(no):
            if any(c in FICHA_USB for c in cmds):
                try:
                    self.gw.usb.ler_ficha(no)
                except (ErroNo, ConnectionError):
                    pass                                   # a gravação já foi conferida; a ficha se atualiza na próxima leitura
            if "NI" in lidos and "v" in lidos["NI"]:
                self.gw.bridge.trocar_nome(no.split(":", 1)[1], bytes.fromhex(lidos["NI"]["v"]).decode("ascii", "replace"))
            return
        self.cfg.gravados(no, {c: bytes.fromhex(r["v"]) for c, r in lidos.items() if "v" in r})
        if "NI" in cmds:
            st, v = self._manda(no, "NI")
            if st == 0:
                self.gw.bridge.trocar_nome(no, v.decode("ascii", "replace"))

    def executar(self, no: str, cmd: str, param) -> dict:
        d = CATALOGO.get(cmd)
        if not d or d["tipo"] != ACAO:
            raise ErroNo("Ação desconhecida.")
        p = b""
        if "param" in d:
            if isinstance(param, bool) or param not in d["param"]:
                raise ErroNo("Escolha uma das opções da ação.")
            p = bytes([param])
        if no == LOCAL and bloqueado_local(cmd, p):
            raise ErroNo(MOTIVO_LOCAL.format(cmd))
        lock = self._exclusivo(no)
        achado = True
        try:
            st, v = self._manda(no, cmd, p)
            if eh_usb(no) and st == 0 and cmd in ("AC", "RE", "R1", "FR", "NR", "CB"):
                time.sleep(self.pausa_reinicio if cmd in ("FR", "CB") else 0)
                achado = self.gw.usb.conferir(no)
        finally:
            lock.release()
        if st is None:
            raise ErroNo("O XBee não respondeu ao comando.")
        if st != 0:
            raise ErroNo(f"{d['nome']} ({cmd}): " + ("nenhum pino está como entrada ou saída." if cmd == "IS" else STATUS.get(st, f"erro {st}") + "."))
        if cmd not in ("WR", "IS"):
            self.cfg.esquecer(no)
        return {"valor": v.hex().upper(), "procurando": not achado}

    def frame(self, hexa: str) -> dict:
        """Console: envia um frame montado na tela (só o conteúdo, sem 7E, tamanho e checksum). A resposta chega pela janela Recebido."""
        try:
            p = bytes.fromhex(str(hexa))
        except ValueError:
            raise ErroNo("O frame tem caracteres que não são hexadecimais.") from None
        minimo = {xb.AT_COMMAND: 4, xb.AT_COMMAND_QUEUE: 4, xb.TRANSMIT_REQUEST: 15, xb.REMOTE_AT_COMMAND: 15}
        if not p or p[0] not in minimo:
            raise ErroNo("O console envia só os frames 08, 09, 10 e 17.")
        if not minimo[p[0]] <= len(p) <= 300:
            raise ErroNo("O frame está incompleto ou é grande demais.")
        local = p[2:4] if p[0] in (xb.AT_COMMAND, xb.AT_COMMAND_QUEUE) else b""
        proprio = str((self.gw.xbee or {}).get("ieee") or "")
        if p[0] == xb.REMOTE_AT_COMMAND and p[2:10].hex().upper() in ("0" * 16, proprio):
            local = p[13:15]
        if local:
            cmd = local.decode("ascii", "replace").upper()
            if bloqueado_local(cmd, p[4:] if p[0] != xb.REMOTE_AT_COMMAND else p[15:]):
                raise ErroNo(MOTIVO_LOCAL.format(cmd))
        self.gw.link.enviar(p)
        if p[0] == xb.REMOTE_AT_COMMAND and p[13:15].upper() == b"NI" and len(p) > 15:       # nome novo: confere no nó
            t = threading.Timer(2.0, self.gw.bridge.perguntar_nome, (p[2:10].hex(), True))
            t.daemon = True
            t.start()
        return {}
