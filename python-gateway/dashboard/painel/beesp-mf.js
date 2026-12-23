/* Tela "Tutorial BEESP MF": a placa, os jumpers, os módulos e as práticas.
   JavaScript puro, sem internet. Uso no painel: TutorialBeesp.html() devolve a tela pronta; os cliques já ficam ligados.
   Pinagem: "BEESP-MF IoT Pinout e Brochura V1.2". Onde os desenhos divergem, vale a serigrafia da placa e a do módulo
   (veja o capítulo "Diferenças entre os desenhos"). O mesmo mapa está em gongomesh/beesp.py. */
window.TutorialBeesp = (function () {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const el = (id) => document.getElementById(id);
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: segue */ } };
  const PASTA = 'painel/beesp-mf/';

  // ---------- peças ----------
  const tab = (cab, linhas) => `<div class="bm-moldura rolagem"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const nota = (t, aviso) => `<div class="bm-moldura bm-aviso ${aviso ? 'aviso' : ''}"><p>${t}</p></div>`;
  const irPara = (tela, texto) => `<button class="btn pequeno" data-ir="${tela}">${texto}</button>`;
  const cap = (k, texto) => `<button class="btn pequeno" data-bm-cap="${k}">${texto}</button>`;
  const codigo = (t) => `<pre class="bm-codigo" tabindex="0">${esc(t)}</pre>`;
  const foto = (arq, alt, legenda) => `<figure class="bm-moldura bm-fig"><img src="${PASTA}${arq}" alt="${alt}"><figcaption>${legenda}</figcaption></figure>`;

  // ---------- pinagem ----------
  // As quatro linhas compartilhadas por LED, relé e botão
  const LINHAS = {
    P1: { pino: 7, dio: 'DIO11', led: 'LED7', cor: 'amarelo', rele: 'HK1', pb: 'PB-1', jl: 'b', jb: 'f', jr: 'J2', esp: 'GPIO12', uno: 'D3', e01: 'GPIO0', bit: 11 },
    P0: { pino: 6, dio: 'DIO10', led: 'LED1', cor: 'vermelho', rele: 'HK2', pb: 'PB-2', jl: 'e', jb: 'g', jr: 'J3', esp: 'GPIO26', uno: 'D2', e01: 'GPIO2', bit: 10 },
    D7: { pino: 12, dio: 'DIO7', led: 'LED4', cor: 'verde', rele: 'HK3', pb: 'PB-4', jl: 'c', jb: 'h', esp: 'GPIO27', uno: 'D6', bit: 7 },
    D4: { pino: 11, dio: 'DIO4', led: 'LED2', cor: 'azul', rele: 'HK4', pb: 'PB-3', jl: 'd', jb: 'i', esp: 'GPIO14', uno: 'D10', bit: 4 },
  };
  const SENSORES = {
    D0: { pino: 20, nome: 'Potenciômetro 2', ad: 'AD0', j: 'o', esp: 'GPIO25', uno: 'A0' },
    D1: { pino: 19, nome: 'Potenciômetro 1', ad: 'AD1', j: 'n', esp: 'GPIO4', uno: 'A1' },
    D2: { pino: 18, nome: 'Luz (LDR)', ad: 'AD2', j: 'm', esp: 'GPIO2', uno: 'A2' },
    D3: { pino: 17, nome: 'Temperatura (TMP36)', ad: 'AD3', j: 'l', esp: 'GPIO15', uno: 'A3' },
  };
  // [XBee, WROOMBEE, o que há na placa]
  const SOQUETE = {
    1: ['VCC', '3V3', 'Alimentação de 3,3 V'], 2: ['DOUT', 'TX', 'Serial, jumper J4'], 3: ['DIN', 'RX', 'Serial, jumper J5'], 4: ['DIO12', 'GPIO33', 'RGB verde'],
    5: ['RESET', 'GPIO23', 'Reset ou buzzer, pela chave'], 6: ['DIO10 / PWM0', 'GPIO26', 'LED1, HK2, PB-2'], 7: ['DIO11 / PWM1', 'GPIO12', 'LED7, HK1, PB-1'], 8: ['Reservado', 'GPIO32', 'RGB azul'],
    9: ['DIO8', 'GPIO17', 'RGB vermelho'], 10: ['GND', 'GND', 'Terra'], 11: ['DIO4', 'GPIO14', 'LED2, HK4, PB-3'], 12: ['DIO7', 'GPIO27', 'LED4, HK3, PB-4'],
    13: ['On/Sleep', 'GPIO18', 'LED On/Sleep'], 14: ['VREF ou reservado', 'GPIO22', 'SCL do I2C'], 15: ['Associate / DIO5', 'GPIO19', 'LED Assoc'], 16: ['DIO6', 'GPIO21', 'SDA do I2C'],
    17: ['AD3 / DIO3', 'GPIO15', 'Temperatura (TMP36)'], 18: ['AD2 / DIO2', 'GPIO2', 'Luz (LDR)'], 19: ['AD1 / DIO1', 'GPIO4', 'Potenciômetro 1'], 20: ['AD0 / DIO0', 'GPIO25', 'Potenciômetro 2'],
  };

  // ---------- mapa da placa ----------
  // [nome, x, y, largura, altura, texto, {ficha}] em pixels da figura placa.png (829 x 520)
  const linha = (c) => { const p = LINHAS[c]; return { XBee: `pino ${p.pino}, ${p.dio}, comando ${c}`, WROOMBEE: p.esp, Arduino: p.uno, ...(p.e01 ? { 'ESP8266-01': p.e01 } : {}) }; };
  const sens = (c) => { const p = SENSORES[c]; return { XBee: `pino ${p.pino}, ${p.ad}, comando ${c}`, WROOMBEE: p.esp, Arduino: p.uno, Jumper: p.j }; };
  const MAPA = {
    soquete: ['Soquete XBee', 172, 333, 206, 236, 'Recebe os módulos no formato XBee: XBee da Digi, WROOMBEE, LORABOT e SIGBOT. A ponta chanfrada do módulo acompanha o desenho branco da placa.', { Veja: 'capítulo Soquete XBee' }],
    esp: ['Soquete ESP8266-01', 66, 65, 58, 98, 'Recebe o ESP-01, com a antena para fora da placa.', { Jumpers: 'FMR grava o firmware, J7 liga o GPIO0 e J8 liga o GPIO2' }],
    fmr: ['Jumper FMR', 117, 76, 28, 50, 'Coloca o ESP8266-01 em modo de gravação de firmware. Retire depois de gravar.', {}],
    j78: ['Jumpers J7 e J8', 88, 130, 90, 42, 'J7 liga o GPIO0 do ESP8266-01 à placa. J8 liga o GPIO2.', {}],
    tmp: ['Sensor de temperatura TMP36', 154, 72, 48, 58, 'Entrega 500 mV a 0 °C e mais 10 mV a cada grau. A 25 °C são 750 mV.', sens('D3')],
    ldr: ['Sensor de luz LDR', 148, 129, 54, 46, 'A resistência muda com a luz. No painel do gateway a leitura já aparece como porcentagem de luz. No XBee 3, use AV=2: na referência de fábrica ele pode ficar parado em 0 %.', sens('D2')],
    cp: ['Jumpers dos sensores (CP)', 201, 154, 52, 100, 'De cima para baixo: l temperatura, m luz, n potenciômetro 1 e o potenciômetro 2.', {}],
    onsleep: ['LED On/Sleep', 199, 76, 20, 34, 'Aceso com o XBee acordado. Apaga quando ele dorme.', { XBee: 'pino 13', WROOMBEE: 'GPIO18' }],
    pot1: ['Potenciômetro 1', 295, 100, 98, 98, 'Linear, de 5 kΩ.', sens('D1')],
    pot2: ['Potenciômetro 2', 399, 100, 98, 98, 'Linear, de 5 kΩ.', sens('D0')],
    assoc: ['LED Assoc', 22, 93, 24, 36, 'Mostra se o XBee entrou na rede: piscando, entrou; aceso direto, ainda procura.', { XBee: 'pino 15, comando D5=1', WROOMBEE: 'GPIO19' }],
    i2c: ['Conectores I2C e DHT', 108, 182, 116, 58, 'Para display OLED de 0,96" e sensores I2C. As duas fileiras têm ordem de pinos diferente, então confira antes de encaixar.', { 'I2C-1': 'GND, SDA, SCL, 3V3', 'I2C-2': '3V3, GND, SDA, SCL', WROOMBEE: 'SDA GPIO21, SCL GPIO22', Arduino: 'SDA A4, SCL A5' }],
    uart: ['Conector serial P1 (TIBEE/USB)', 102, 335, 30, 130, 'Liga o módulo do soquete ao computador pelo adaptador TIBEE/USB, para usar o XCTU ou gravar o WROOMBEE.', { 'Ordem': 'NC, TX, RX, GND, VCC de 3,3 V' }],
    buzzer: ['Microbuzzer', 196, 323, 44, 58, 'É do tipo sem oscilador: precisa receber um tom, perto de 4 kHz, e não só nível alto.', { WROOMBEE: 'GPIO23, com a chave em ubuzzer-on', Arduino: 'D13 ou D7, com o jumper a', 'ESP8266-01': 'GPIO2, com o jumper a' }],
    chave: ['Chave deslizante (buzzer)', 152, 387, 58, 64, 'Liga ou desliga o acesso ao pino 5 do soquete. Atenção: no XBee o pino 5 é o reset. Com a chave ligada, o XBee reinicia. Ligue só com o WROOMBEE.', { Soquete: 'pino 5', XBee: 'desligada (ubuzzer-off)', WROOMBEE: 'ligada (ubuzzer-on), para usar o buzzer no GPIO23' }],
    rgb: ['LED RGB 5050', 39, 442, 48, 52, 'Pensado para o WROOMBEE. Com XBee, os pinos 4 e 9 chegam ao verde e ao vermelho, mas o azul está em um pino reservado.', { WROOMBEE: 'verde GPIO33, azul GPIO32, vermelho GPIO17', XBee: 'verde pino 4 (P2), vermelho pino 9 (D8)' }],
    j45: ['Jumpers J4 e J5', 96, 484, 56, 52, 'Ligam a serial do módulo do soquete à plataforma embaixo do shield. J4 é o TX e J5 é o RX. Retire os dois para gravar o Arduino ou usar o adaptador USB.', {}],
    reset: ['Botão RESET', 151, 487, 40, 32, 'Reinicia a montagem.', {}],
    leds: ['LEDs das quatro linhas', 371, 300, 34, 196, 'De cima para baixo: LED2 azul (HK4), LED4 verde (HK3), LED1 vermelho (HK2) e LED7 amarelo (HK1).', { LED2: 'XBee pino 11, jumper d', LED4: 'XBee pino 12, jumper c', LED1: 'XBee pino 6, jumper e', LED7: 'XBee pino 7, jumper b' }],
    botoes: ['Botões PB-1 a PB-4', 439, 302, 38, 206, 'Na placa, de cima para baixo: B4, B3, B2 e B1. Apertado vale 0; solto vale 1.', { 'PB-4': 'XBee pino 12, jumper h', 'PB-3': 'XBee pino 11, jumper i', 'PB-2': 'XBee pino 6, jumper g', 'PB-1': 'XBee pino 7, jumper f' }],
    j1: ['Jumper J1 (a)', 347, 450, 24, 52, 'Liga o buzzer ao Arduino (D13 e D7) e ao GPIO2 do ESP8266-01.', {}],
    cl: ['Jumpers dos LEDs e relés (CL)', 410, 450, 98, 52, 'Da esquerda para a direita: b, c, d, e.', { b: 'LED7 e HK1', c: 'LED4 e HK3', d: 'LED2 e HK4', e: 'LED1 e HK2' }],
    cpb: ['Jumpers dos botões (CPB)', 516, 450, 98, 52, 'Da esquerda para a direita: f, g, h, i.', { f: 'PB-1', g: 'PB-2', h: 'PB-4', i: 'PB-3' }],
    j23: ['Jumpers J2 e J3', 592, 405, 32, 130, 'Ligam os relés HK1 e HK2. Sem eles, os LEDs dessas duas linhas funcionam sozinhos, o que é necessário para PWM.', { J2: 'HK1, pela brochura', J3: 'HK2, pela brochura' }],
    reles: ['Relés HK1 a HK4', 675, 325, 142, 322, 'Quatro relés com bobina de 5 V, contatos NA e NF. O limite da brochura é 2 A em 120 VCA ou 24 VCC. Não use em 220 V.', { HK1: 'XBee pino 7', HK2: 'XBee pino 6', HK3: 'XBee pino 12', HK4: 'XBee pino 11' }],
    bornes: ['Bornes dos relés', 787, 265, 62, 440, 'Cada relé tem três parafusos: NO, C e NC. Descubra qual borne é de qual relé com o teste do capítulo Alimentação e relés.', {}],
    jack: ['Entrada de energia', 634, 84, 94, 150, 'Conector redondo, positivo no centro. A brochura indica de 5 a 9 V.', {}],
    topo: ['Pinos digitais do Arduino', 298, 29, 394, 24, 'Encaixe padrão Arduino. A serigrafia marca H1 a H4 nos pinos que comandam os relés.', { D3: 'HK1', D2: 'HK2', D6: 'HK3', D10: 'HK4', 'D13 e D7': 'buzzer' }],
    base: ['Energia e analógicos do Arduino', 340, 490, 306, 26, 'Encaixe padrão Arduino, com 3,3 V, 5 V, GND, Vin e A0 a A5.', { 'A0 e A1': 'potenciômetros 2 e 1', A2: 'luz', A3: 'temperatura', 'A4 e A5': 'SDA e SCL' }],
  };
  const pos = (x, y, w, h) => `left:${(x / 8.29).toFixed(2)}%;top:${(y / 5.2).toFixed(2)}%;width:${(w / 8.29).toFixed(2)}%;height:${(h / 5.2).toFixed(2)}%`;

  // ---------- montador de jumpers ----------
  const JPOS = { a: [347, 450, 21, 46], b: [373, 450, 21, 46], c: [397, 450, 21, 46], d: [422, 450, 21, 46], e: [446, 450, 21, 46], f: [480, 450, 21, 46], g: [504, 450, 21, 46], h: [529, 450, 21, 46], i: [553, 450, 21, 46],
    l: [199, 117, 46, 21], m: [199, 141, 46, 21], n: [199, 166, 46, 21], o: [199, 190, 46, 21], J3: [592, 366, 25, 46], J2: [592, 443, 25, 46] };
  const PRONTOS = {
    reles: ['Quatro relés e sensores', { P1: 'rele', P0: 'rele', D7: 'rele', D4: 'rele' }, ['D0', 'D1', 'D2', 'D3']],
    botoes: ['Quatro botões', { P1: 'botao', P0: 'botao', D7: 'botao', D4: 'botao' }, []],
    misto: ['Dois botões e dois relés', { P1: 'botao', P0: 'botao', D7: 'rele', D4: 'rele' }, ['D2', 'D3']],
    pwm: ['Brilho dos LEDs (PWM)', { P1: 'pwm', P0: 'pwm', D7: 'livre', D4: 'livre' }, ['D0', 'D1']],
  };

  // ---------- estado ----------
  const E = { cap: ler('gm-beesp') || 'inicio', peca: 'soquete', uso: { ...PRONTOS.reles[1] }, sens: [...PRONTOS.reles[2]] };

  function wMapa() {
    const m = MAPA[E.peca];
    return `<div class="bm-controles"><label class="campo">Procurar uma peça<select data-bm-lista-peca>${Object.keys(MAPA).sort((a, b) => MAPA[a][0].localeCompare(MAPA[b][0], 'pt-BR')).map((k) => `<option value="${k}" ${k === E.peca ? 'selected' : ''}>${esc(MAPA[k][0])}</option>`).join('')}</select></label></div>
      <div class="rolagem"><div class="bm-mapa">${Object.entries(MAPA).map(([k, p]) => `<button class="bm-ponto" data-bm-peca="${k}" aria-pressed="${k === E.peca}" aria-label="${esc(p[0])}" title="${esc(p[0])}" style="${pos(p[1], p[2], p[3], p[4])}"></button>`).join('')}</div></div>
      <div class="bm-ficha" role="status"><h3>${esc(m[0])}</h3><p>${esc(m[5])}</p>${Object.keys(m[6]).length ? `<dl>${Object.entries(m[6]).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>` : ''}</div>`;
  }

  // Figura no desenho da "BEESP XBEE SOCKET": placa no centro, etiquetas e setas. As coordenadas são as da figura original.
  // Etiquetas da coluna da placa: [texto, cor], da mais distante para a mais próxima do pino
  const NA_PLACA = {
    1: [['3,3 V', 'vm']], 2: [['TX', 'vm']], 3: [['RX', 'rx']], 4: [['RGB verde', 'vd']], 5: [['uBuzzer', 'rs'], ['RESET', 'az']], 6: [['PB-2', 'pb'], ['HK-2', 'pt'], ['LED1', 'az']], 7: [['PB-1', 'pb'], ['HK-1', 'pt'], ['LED7', 'az']],
    8: [['RGB azul', 'az']], 9: [['RGB vermelho', 'vm']], 10: [['GND', 'gn']], 11: [['PB-3', 'pb'], ['HK-4', 'pt'], ['LED2', 'az']], 12: [['PB-4', 'pb'], ['HK-3', 'pt'], ['LED4', 'az']], 13: [['LED On/Sleep', 'vd']],
    14: [['SCL', 'lj']], 15: [['LED Assoc', 'vd']], 16: [['SDA', 'rs']], 17: [['TMP36', 'am']], 18: [['LDR', 'am']], 19: [['POT1', 'am']], 20: [['POT2', 'am']],
  };
  const CURTO = { 6: 'DIO10', 7: 'DIO11', 8: 'Reserv.', 14: 'VREF', 15: 'DIO5', 17: 'AD3', 18: 'AD2', 19: 'AD1', 20: 'AD0' };
  function wSoquete() {
    const L = 1494, etq = (x, y, w, t, cor) => `<g class="q-${cor}"><rect x="${x}" y="${y - 14}" width="${w}" height="28"/><path class="dobra" d="M${x + w} ${y + 1}v13h-13z"/><text x="${x + w / 2}" y="${y + 7}">${t}</text></g>`;
    const seta = (de, ate, y) => `<path class="fio" d="M${de} ${y}H${ate}" marker-end="url(#bm-s)"/>`;
    let s = '';
    for (let n = 1; n <= 20; n++) {
      const dir = n > 10, y = 369 + 32.75 * (dir ? 20 - n : n - 1), X = (x, w) => dir ? L - x - w : x, P = (x) => dir ? L - x : x;
      const f = NA_PLACA[n], w = f.length === 3 ? 66 : f.length === 2 ? 96 : f[0][0].length > 9 ? 152 : f[0][0].length > 6 ? 122 : 82;
      const ini = 488 - f.length * w - (f.length - 1) * 6;
      s += etq(X(30, 102), y, 102, CURTO[n] || SOQUETE[n][0], 'xb') + seta(P(132), P(152), y) + etq(X(154, 102), y, 102, SOQUETE[n][1], 'wr') + seta(P(256), P(ini - 2), y)
        + f.map(([t, c], i) => etq(X(ini + i * (w + 6), w), y, w, t, c)).join('') + seta(P(488), P(504), y)
        + `<g class="q-pino"><rect x="${X(506, 38)}" y="${y - 14}" width="38" height="28"/><text x="${X(506, 38) + 19}" y="${y + 7}">${n}</text></g>`;
    }
    const topo = (x, t, c) => etq(x, 322, 102, t, c);
    return `<div class="rolagem"><svg class="bm-soq" viewBox="24 248 1446 544" role="img" aria-label="Soquete XBee da BEESP MF com os 20 pinos. A tabela completa logo abaixo traz os mesmos dados">
      <defs><marker id="bm-s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path class="ponta" d="M0 0L10 5L0 10z"/></marker>
      <clipPath id="bm-c"><path d="M659 257H842L942 351V787H556V693L550 681V353L570 343H606V308z"/></clipPath></defs>
      <image href="${PASTA}soquete-placa.png" x="548" y="250" width="400" height="540" clip-path="url(#bm-c)"/>
      ${topo(30, 'XBee', 'xb')}${topo(154, 'WROOM', 'wr')}${topo(L - 132, 'XBee', 'xb')}${topo(L - 256, 'WROOM', 'wr')}
      <text class="tit" x="437" y="329">Na BEESP MF</text><text class="tit" x="${L - 437}" y="329">Na BEESP MF</text>${s}</svg></div>`;
  }

  // As duas posições da chave deslizante: desligada com XBee, ligada com WROOMBEE
  function wChave() {
    const lado = (x, liga, modulo, pino, fim) => `<text x="${x + 200}" y="24">${modulo}</text><text class="m" x="${x + 200}" y="44">chave ${liga ? 'ligada' : 'desligada'}</text>
      <rect class="pino5" x="${x + 10}" y="82" width="96" height="46" rx="6"/><text x="${x + 58}" y="102">pino 5</text><text x="${x + 58}" y="119" style="fill:#fff;font-size:12px">${pino}</text>
      <path class="${liga ? 'fio' : 'aberto'}" d="M${x + 108} 105H${x + 146}M${x + 254} 105H${x + 292}"/>
      <rect x="${x + 146}" y="78" width="108" height="54" rx="8" fill="#a9b0c4" stroke="#6b7186"/><rect x="${x + 158}" y="96" width="84" height="18" rx="4" fill="#5c6274"/><rect x="${liga ? x + 158 : x + 204}" y="90" width="38" height="30" rx="4" fill="${liga ? '#2e7d32' : '#33363f'}"/><text x="${x + 177}" y="152" class="m">ON</text>
      <rect class="cx" x="${x + 294}" y="82" width="96" height="46" rx="6"/><text x="${x + 342}" y="110">buzzer</text><text class="m" x="${x + 200}" y="184">${fim}</text>`;
    return `<div class="rolagem"><svg class="bm-chave" viewBox="0 0 860 200" role="img" aria-label="Com XBee, a chave fica desligada e o pino 5, que é o reset, fica livre. Com WROOMBEE, a chave fica ligada e o pino 5 chega ao buzzer">${lado(10, false, 'Com XBee', 'RESET', 'O reset fica livre, e o XBee trabalha.')}<path d="M430 14V190" stroke="var(--borda)"/>${lado(450, true, 'Com WROOMBEE', 'GPIO23', 'O GPIO23 toca o buzzer.')}</svg></div>`;
  }

  function montar(uso, sensores) {
    const poe = [], at = [], pinos = [], alertas = [];
    let ic = 0;
    Object.entries(LINHAS).forEach(([c, p]) => {
      const u = uso[c];
      if (u === 'rele') { poe.push(p.jl); if (p.jr) poe.push(p.jr); at.push([c + '=4', `${p.led} e ${p.rele} como saída, desligados. ${c}=5 liga.`]); }
      if (u === 'led') { poe.push(p.jl); at.push([c + '=4', `${p.led} como saída, desligado. ${c}=5 liga.`]); }
      if (u === 'pwm') { poe.push(p.jl); at.push([c + '=2', `${p.led} com PWM. O brilho vai de ${c === 'P0' ? 'M0' : 'M1'}=0 a ${c === 'P0' ? 'M0' : 'M1'}=3FF.`]); }
      if (u === 'botao') { poe.push(p.jb); at.push([c + '=3', `${p.pb} como entrada.`]); ic |= 1 << p.bit; }
      if (u === 'livre') at.push([c + '=0', `Pino ${p.pino} desligado.`]);
      if (u !== 'livre') pinos.push([u === 'botao' ? p.pb : u === 'rele' ? `${p.led} e ${p.rele}` : p.led, p.pino, p.esp, p.uno, p.e01 || 'Não chega']);
    });
    Object.entries(SENSORES).forEach(([c, p]) => {
      const usa = sensores.includes(c);
      if (usa) { poe.push(p.j); pinos.push([p.nome, p.pino, p.esp, p.uno, 'Não chega']); }
      at.push([c + (usa ? '=2' : '=0'), usa ? `${p.nome} como leitura analógica.` : `${p.nome} desligado.`]);
    });
    at.push(['IC=' + ic.toString(16).toUpperCase(), ic ? 'Avisa na hora quando um desses botões muda.' : 'Nenhum pino avisa mudança.']);
    if (sensores.includes('D2')) { at.push(['AV=2', 'Só no XBee 3: referência na alimentação, para o LDR responder.']); alertas.push('O AV vale para os quatro canais analógicos. Com AV=2, as contagens dos potenciômetros e da temperatura mudam de escala: na conta, use a tensão lida com %V no lugar de 1250 mV.'); }
    if (sensores.length) at.push(['IR=3E8', 'Envia uma leitura a cada 1000 ms.']);
    at.push(['AC', 'Aplica.'], ['WR', 'Grava para valer depois de desligar.']);
    if (Object.values(uso).includes('pwm')) alertas.push('PWM pelo XBee só funciona nesta placa com o XBee 3. Retire J2 e J3 mesmo que use PWM em um LED só: relé não pode receber PWM.');
    if ((uso.P1 === 'rele') !== (uso.P0 === 'rele')) alertas.push('Só um dos relés HK1 e HK2 vai ser usado. A brochura e a serigrafia não concordam sobre qual jumper, J2 ou J3, pertence a cada um. Confirme pelo clique do relé antes de ligar qualquer carga.');
    const semRele = uso.P1 === 'pwm' || uso.P0 === 'pwm';
    const fim = semRele ? poe.filter((j) => j !== 'J2' && j !== 'J3') : poe;
    if (semRele && poe.length !== fim.length) alertas.push('Por causa do PWM na linha vizinha, o relé escolhido aqui fica sem jumper e não aciona.');
    return { poe: fim, tira: Object.keys(JPOS).filter((j) => !fim.includes(j)), at, pinos, alertas };
  }

  function wMontador() {
    const r = montar(E.uso, E.sens);
    const ops = (c) => [['rele', 'LED e relé'], ...(LINHAS[c].jr ? [['led', 'Só o LED'], ['pwm', 'Brilho do LED (PWM)']] : []), ['botao', 'Botão'], ['livre', 'Não usar']];
    const chips = (l, k) => l.length ? `<div class="bm-chips">${l.map((j) => `<span class="${k}">${j}</span>`).join('')}</div>` : '<p>Nenhum.</p>';
    return `<div class="bm-controles">${Object.entries(PRONTOS).map(([k, p]) => `<button class="btn pequeno" data-bm-pronto="${k}">${p[0]}</button>`).join('')}</div>
      <div class="bm-linhas">${Object.entries(LINHAS).map(([c, p]) => `<label class="campo">Pino ${p.pino}: ${p.led}, ${p.rele}, ${p.pb}<select data-bm-uso="${c}">${ops(c).map(([v, t]) => `<option value="${v}" ${E.uso[c] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div>
      <fieldset class="bm-marcas"><legend>Sensores</legend>${Object.entries(SENSORES).map(([c, p]) => `<label><input type="checkbox" data-bm-sens="${c}" ${E.sens.includes(c) ? 'checked' : ''}>${p.nome}</label>`).join('')}</fieldset>
      <div class="rolagem"><div class="bm-mapa" role="img" aria-label="Placa com os jumpers: colocar ${r.poe.join(', ') || 'nenhum'}; retirar ${r.tira.join(', ')}">${Object.entries(JPOS).map(([j, p]) => `<span class="bm-jump ${r.poe.includes(j) ? 'poe' : 'tira'}" style="${pos(...p)}">${j}</span>`).join('')}</div></div>
      <div role="status"><div class="bm-result"><div><h3>Colocar</h3>${chips(r.poe, '')}</div><div><h3>Retirar</h3>${chips(r.tira, 'tira')}</div></div>
      ${r.alertas.map((a) => nota(a, true)).join('')}</div>
      <div class="bm-result"><div><h3>No XBee</h3><div class="rolagem"><table><tbody>${r.at.map(([a, b]) => `<tr><td><code>${a}</code></td><td>${b}</td></tr>`).join('')}</tbody></table></div></div>
      <div><h3>Em outra plataforma</h3>${r.pinos.length ? `<div class="rolagem"><table><thead><tr><th>Peça</th><th>WROOMBEE</th><th>Arduino</th><th>ESP-01</th></tr></thead><tbody>${r.pinos.map((p) => `<tr><td>${p[0]}</td><td>${p[2]}</td><td>${p[3]}</td><td>${p[4]}</td></tr>`).join('')}</tbody></table></div>` : '<p>Nenhuma peça escolhida.</p>'}</div></div>`;
  }

  const W = { mapa: wMapa, soquete: wSoquete, montador: wMontador };
  const jogo = (k) => `<div class="bm-moldura" id="bm-w-${k}">${W[k]()}</div>`;

  // ---------- capítulos ----------
  const CAPS = {
    inicio: ['Conhecer', 'O que é a BEESP MF', () => `
      <p>A BEESP MF é um super shield IoT multiprotocolos e multiplataformas, desenvolvido pela EngeBOT Tecnologia. Ela reúne relés, sensores, LEDs e botões em uma placa só e tem soquete para módulos no formato XBee. Por isso, dá para testar uma ideia sem protoboard e trocar de tecnologia de rádio trocando só o módulo.</p>
      ${foto('conexoes.png', 'Seis montagens da BEESP MF com módulos diferentes', 'A mesma placa em seis montagens. Em cima: WROOMBEE, ESP8266-01 e encaixada sobre um Arduino. Embaixo: três módulos no soquete XBee, o último deles um XBee-PRO.')}
      <h2>Três jeitos de usar</h2>
      <ul><li><strong>Com um módulo no soquete XBee.</strong> O próprio módulo comanda a placa: XBee da Digi, WROOMBEE, LORABOT ou SIGBOT.</li>
      <li><strong>Com um ESP8266-01</strong> no soquete dele.</li>
      <li><strong>Como shield</strong> sobre Arduino, chipKIT ou FRDM-K64F, ou ligada por cabos a um Raspberry Pi.</li></ul>
      <p>Ela foi projetada desde o início para redes Zigbee em modo API. É assim que este gateway conversa com ela: o coordenador envia comandos pelo rádio, e o XBee da placa aciona os relés e lê os sensores sem precisar de Arduino.</p>
      <h2>O que vem na placa</h2>
      ${tab(['Peça', 'Quantidade', 'Detalhe'], [['Relés', '4', 'Bobina de 5 V, contatos NA e NF, até 2 A em 120 VCA ou 24 VCC'], ['Potenciômetros', '2', 'Lineares, 5 kΩ'], ['Sensor de luz', '1', 'LDR de 3 mm'], ['Sensor de temperatura', '1', 'TMP36'], ['Botões', '4', 'PB-1 a PB-4, mais o de reset'], ['LEDs', '6 e 1 RGB', 'SMD 0805 e RGB 5050'], ['Microbuzzer', '1', 'CMT-4023S-SMT'], ['Conexões', '', 'I2C para OLED de 0,96", DHT11/22 e adaptador TIBEE/USB'], ['Alimentação', '', '5 a 9 V, consumo máximo de 700 mA'], ['Tamanho', '', '67,3 x 59,1 x 1,6 mm, com 3 furos de 2,5 mm']])}
      <h2>Onde ela já é usada</h2>
      <p>Em automação de lâmpadas e interruptores, em aquários e em sistemas de aquaponia. Nos três casos a receita é parecida: um sensor mede, um relé atua e a rede leva os dados até a plataforma.</p>
      <p>${cap('mapa', 'Ver o mapa da placa')} ${cap('montador', 'Montar os jumpers')} ${cap('primeiros', 'Ir direto à primeira montagem')}</p>`],

    mapa: ['Conhecer', 'Mapa da placa', () => `
      <p>Clique em uma peça da figura, ou procure pelo nome, para ver o que ela faz e em que pino está em cada plataforma.</p>
      ${jogo('mapa')}`],

    soquete: ['Conhecer', 'Soquete XBee', () => `
      <p>O soquete tem 20 pinos, na numeração padrão do XBee: 1 a 10 de um lado e 11 a 20 do outro. Siga a seta de fora para dentro: o nome do pino no XBee, no WROOMBEE (WROOM na figura) e o que ele aciona na BEESP MF.</p>
      ${jogo('soquete')}
      <p>Os pinos 6, 7, 11 e 12 atendem três peças cada um: LED, relé e botão. Os jumpers escolhem qual delas fica ligada, e cada pino faz <strong>uma função por vez</strong>. Os sensores usam pinos só deles e funcionam junto com qualquer escolha.</p>
      <h2>A chave deslizante e o pino 5</h2>
      <p>Ao lado do soquete, embaixo do conector P1, há uma chave pequena que desliza para os lados. Ela liga e desliga o acesso ao <strong>pino 5</strong> do soquete. Ligada, o pino 5 fica conectado ao microbuzzer. Desligada, ele fica livre.</p>
      <div class="bm-perigo" role="note"><span class="sinal-perigo" aria-hidden="true">!</span><div><p><strong>ATENÇÃO: com XBee no soquete, deixe a chave DESLIGADA.</strong></p><p>No padrão XBee, o pino 5 é o RESET. Se a chave estiver ligada (fechada), o módulo XBee é reiniciado. Ligue a chave apenas se for usar o WROOMBEE da SiriNEO Technologies.</p></div></div>
      <div class="bm-moldura">${wChave()}</div>
      ${tab(['Módulo no soquete', 'O que é o pino 5', 'Posição da chave', 'O que acontece'], [
        ['XBee, XBee 3 e outros do padrão XBee', 'RESET', '<strong>Desligada</strong> (ubuzzer-off)', 'O módulo funciona normalmente. O buzzer não toca.'],
        ['XBee, XBee 3 e outros do padrão XBee', 'RESET', 'Ligada (ubuzzer-on)', '<strong class="texto-erro">O módulo reinicia e pode não entrar na rede.</strong>'],
        ['WROOMBEE', 'GPIO23', '<strong>Ligada</strong> (ubuzzer-on)', 'O programa toca o buzzer com <code>tone(23, 4000)</code>.'],
        ['WROOMBEE, sem usar o buzzer', 'GPIO23', 'Desligada (ubuzzer-off)', 'O GPIO23 fica livre.']])}
      <p>A posição ligada é a do lado em que está impresso <strong>ON</strong> na placa. Troque o módulo e mexa na chave sempre com a placa desligada. Se o nó some da rede ou reinicia sozinho logo depois de encaixar o XBee, confira esta chave primeiro. ${cap('problemas', 'Ver outros problemas')}</p>
      <h2>A tabela completa</h2>
      ${tab(['Peça', 'XBee', 'WROOMBEE', 'Arduino', 'ESP-01', 'Jumper'], [
        ...Object.entries(LINHAS).map(([c, p]) => [`${p.led} (${p.cor}) e ${p.rele}<br>${p.pb}`, `pino ${p.pino}<br><code>${c}</code>, ${p.dio}`, p.esp, p.uno, p.e01 || '', `${p.jl}${p.jr ? ` e ${p.jr}` : ''}<br>${p.jb}`]),
        ...Object.entries(SENSORES).map(([c, p]) => [p.nome, `pino ${p.pino}<br><code>${c}</code>, ${p.ad}`, p.esp, p.uno, '', p.j]),
        ['RGB verde, azul, vermelho', 'pinos 4, 8, 9', 'GPIO33, GPIO32, GPIO17', '', '', ''], ['Buzzer', '', 'GPIO23, pela chave', 'D13, D7', 'GPIO2', 'a (J1)'], ['I2C: SDA, SCL', 'pinos 16, 14', 'GPIO21, GPIO22', 'A4, A5', '', '']])}
      ${nota('O I2C da placa não serve ao I2C do XBee 3. No XBee 3, SDA é o pino 7 e SCL é o pino 19 (Digi International, 2019a, p. 29-30), e na BEESP MF o barramento está nos pinos 16 e 14 (EngeBOT Tecnologia, 2019). Para usar o OLED, escolha o WROOMBEE ou o Arduino.')}`],

    montador: ['Preparar', 'Jumpers: monte a sua placa', () => `
      <p>Escolha o que quer usar. A figura mostra quais jumpers colocar (azul) e quais retirar (tracejado), e embaixo saem os comandos do XBee e os pinos das outras plataformas.</p>
      ${jogo('montador')}
      ${nota('<strong>Não deixe o jumper do botão em um pino que está como saída.</strong> Se alguém apertar o botão com a saída ligada, o pino pode ser ligado direto ao terra. Mexa nos jumpers sempre com a placa desligada.', true)}
      <h2>Os outros jumpers</h2>
      ${tab(['Jumper', 'O que faz', 'Quando colocar'], [['a (J1)', 'Liga o buzzer ao Arduino e ao GPIO2 do ESP-01', 'Só com Arduino ou ESP-01'], ['J4 e J5', 'Ligam o TX e o RX do módulo à plataforma embaixo', 'Quando o Arduino vai conversar com o módulo pela serial'], ['FMR', 'Modo de gravação do ESP-01', 'Só enquanto grava o firmware'], ['J7 e J8', 'Ligam o GPIO0 e o GPIO2 do ESP-01', 'Quando o ESP-01 vai comandar a placa']])}
      <p>No gateway, a tela de pinos aplica esses mesmos comandos no nó e confere o resultado. ${irPara('config', 'Pinos da BEESP MF')}</p>`],

    energia: ['Preparar', 'Alimentação e relés', () => `
      <h2>Alimentação</h2>
      <p>A brochura indica de 5 a 9 V no conector redondo, com o <strong>positivo no centro</strong>, e consumo de até 700 mA. Prefira uma fonte de <strong>7 a 9 V e pelo menos 1 A</strong>. O regulador de 5 V da placa perde até 1,3 V (Advanced Monolithic Systems, [s. d.]), então com 5 V na entrada as bobinas dos relés recebem menos de 4 V e podem não armar.</p>
      <p>O módulo do soquete trabalha em 3,3 V. O XBee 3 aceita de 2,1 a 3,6 V (Digi International, 2019a, p. 10). Nunca ligue 5 V em um pino do soquete.</p>
      <h2>O limite dos relés</h2>
      ${nota('<strong>Não ligue 220 V nos bornes.</strong> O limite dos relés é de 2 A em 120 VCA ou 24 VCC (EngeBOT Tecnologia, 2019), e a tensão máxima dos contatos do HK23F é de 125 VCA (Ever-way Industry, 2011). Onde a rede é de 220 V, ou para motor, bomba, aquecedor e outras cargas maiores, use o relé da placa para acionar a bobina de 24 VCC de um contator ou relé de potência. Trabalhe com a energia desligada no disjuntor e, na dúvida, chame um eletricista.', true)}
      <h2>Os três contatos</h2>
      ${tab(['Borne', 'Nome', 'Uso'], [['C', 'Comum', 'Entra a alimentação da carga'], ['NO', 'Normalmente aberto (NA)', 'A carga só liga quando o relé arma. É o caso mais comum'], ['NC', 'Normalmente fechado (NF)', 'A carga fica ligada e desliga quando o relé arma']])}
      <p>Se a placa perder a energia, a carga no NO desliga e a carga no NC liga. Em um aquário, por exemplo, a bomba de ar no NC continua funcionando se o módulo travar com o relé desarmado.</p>
      <h2>Descubra qual borne é de qual relé</h2>
      <p>Faça isto uma vez na sua placa, sem nada ligado nos bornes, porque os desenhos divergem nesse ponto. ${cap('diferencas', 'Ver a diferença')}</p>
      <ol><li>Coloque os jumpers b, c, d, e, J2 e J3 e configure os quatro pinos como saída.</li><li>Ponha o multímetro em continuidade entre C e NO do primeiro borne.</li><li>Ligue um relé de cada vez pela tela Saída digital. ${irPara('saida', 'Saída digital')}</li><li>Quando o multímetro apitar, escreva o nome do relé ao lado do borne.</li><li>Repita com os outros três. Depois tire só o J2 e veja qual relé, HK1 ou HK2, deixa de armar.</li></ol>`],

    primeiros: ['Preparar', 'Primeira montagem com XBee', () => `
      <p>No fim deste capítulo, a placa responde ao gateway pelo rádio. Você precisa da BEESP MF, de uma fonte, de um XBee com firmware Zigbee e do gateway ligado.</p>
      <ol><li>Com tudo desligado, coloque os jumpers <strong>b, c, d, e, J2, J3</strong> e <strong>l, m, n, o</strong>. Deixe os outros de fora.</li>
      <li>Ponha a chave deslizante em <strong>desligada</strong> (ubuzzer-off). <strong class="texto-erro">No XBee, o pino 5 é o reset: com a chave ligada, o módulo reinicia.</strong> ${cap('soquete', 'Ver a chave')}</li>
      <li>Encaixe o XBee no soquete com a ponta chanfrada acompanhando o desenho branco da placa. Confira se nenhum pino ficou de fora.</li>
      <li>Ligue a fonte. O LED de energia acende.</li>
      <li>Olhe o <strong>LED Assoc</strong>. Piscando, o XBee entrou em uma rede. Aceso direto, ele ainda procura.</li>
      <li>No gateway, abra Dispositivos e clique em <strong>Pesquisar nós</strong>. ${irPara('dispositivos', 'Dispositivos')}</li>
      <li>Abra Pinos da BEESP MF, escolha <strong>Saída digital</strong> e clique em <strong>Aplicar no nó</strong>. ${irPara('config', 'Pinos da BEESP MF')}</li></ol>
      <h2>Se o XBee ainda não foi preparado</h2>
      <p>Ele precisa do mesmo PAN ID do coordenador. Ligue o adaptador TIBEE/USB ao conector P1, com J4 e J5 retirados, e abra o módulo no XCTU:</p>
      ${tab(['Comando', 'Valor', 'Por quê'], [['<code>ID</code>', 'O mesmo do coordenador', 'É o PAN ID, a identificação da rede'], ['<code>CE</code>', '<code>0</code>', 'Só o coordenador usa 1. Nem todo módulo tem este comando'], ['<code>JV</code>', '<code>1</code>', 'Confere se o coordenador existe ao ligar'], ['<code>NI</code>', 'Um nome, como <code>BEESPMF1</code>', 'É o nome que aparece na pesquisa'], ['<code>WR</code>', '', 'Grava']])}
      <p>O adaptador precisa fornecer 3,3 V nesse conector. Depois disso, o resto pode ser feito pelo rádio.</p>`],

    praticas: ['Praticar', 'Práticas com XBee e gateway', () => `
      <p>Cinco práticas, em ordem. Todas usam a mesma montagem do capítulo anterior e mudam só os jumpers e a função dos pinos.</p>
      <h2>1. Ligar um relé</h2>
      <p>Jumpers b, c, d, e, J2 e J3. Em Pinos da BEESP MF, aplique Saída digital. Depois ligue o relé HK4 na tela Saída digital: o LED2 acende e o relé faz um clique. Por trás, o gateway enviou o comando remoto <code>D4=5</code>. Para desligar, <code>D4=4</code>.</p>
      <p>${irPara('saida', 'Saída digital')}</p>
      <h2>2. Ler os botões</h2>
      <p>Retire b, c, d, e, J2 e J3 e coloque f, g, h, i. Aplique Entrada digital. Cada pino fica em 3, e o <code>IC</code> passa a <code>C90</code>, que manda o XBee avisar assim que um botão muda. Apertado vale 0, porque o botão leva o pino ao terra e o resistor interno segura o 1 quando ele está solto.</p>
      <p>${irPara('entrada', 'Entrada digital')}</p>
      <h2>3. Medir luz e temperatura</h2>
      <p>Jumpers l e m. Aplique Leitura analógica e escolha um intervalo de envio. O XBee entrega uma contagem de 0 a 1023, e a conta até a temperatura é esta:</p>
      ${codigo('tensão em mV = contagem × referência ÷ 1023\ntemperatura  = (tensão em mV − 500) ÷ 10\n\nXBee 3, referência de fábrica de 1250 mV, contagem 614:\n614 × 1250 ÷ 1023 = 750 mV  →  25 °C')}
      <p>No XBee S2 a referência é de 1200 mV. Segure o TMP36 entre os dedos para ver a temperatura mudar.</p>
      <p>O <strong>LDR</strong> pede outra referência no XBee 3. Com a de fábrica (<code>AV=0</code>, 1,25 V), a tensão dele pode passar do limite: a contagem para em 1023 e a tela mostra 0 % de luz, até com uma lanterna em cima. Mude para <code>AV=2</code>, que usa a tensão de alimentação do módulo. ${irPara('xbee', 'Configurar XBee')}</p>
      ${nota('<strong>O AV vale para os quatro canais.</strong> Depois da troca, as contagens da temperatura e dos potenciômetros caem, embora nada tenha mudado na placa. Na conta, a referência passa a ser a alimentação real, lida com o comando <code>%V</code>, e não 3300 mV fixos.')}
      ${codigo('XBee 3 com AV=2 e %V de 3000 mV, contagem 256:\n256 × 3000 ÷ 1023 = 751 mV  →  25,1 °C\n\nA mesma contagem, supondo 3300 mV:\n256 × 3300 ÷ 1023 = 826 mV  →  32,6 °C, erro de 7,5 °C')}
      <p>A porcentagem de luz é relativa, não é medida em lux. Em um teste real com <code>AV=2</code>, a luz ambiente deu perto de 1 % e a lanterna levou a 66,6 %. Para acionar algo pela luz, veja os valores do seu local e escolha o limite a partir deles.</p>
      <p>${irPara('analogica', 'Leitura analógica')}</p>
      <h2>4. Ler os potenciômetros</h2>
      <p>Jumpers n e o. Gire devagar. Se a leitura chegar a 100 % antes do fim do giro, a tensão passou da referência do conversor. O <code>AV=2</code> da prática anterior também resolve isso. Em troca, cada passo da contagem vale mais milivolts, e a temperatura muda em degraus de cerca de 0,3 °C.</p>
      <h2>5. Variar o brilho de um LED</h2>
      <p>Só com XBee 3. Jumpers b e e, <strong>sem J2 e J3</strong>. Aplique Saída PWM e mova o controle do LED1 ou do LED7. O valor enviado em <code>M0</code> ou <code>M1</code> vai de <code>0</code> a <code>3FF</code>.</p>
      <p>${irPara('pwm', 'Saída PWM')}</p>
      <h2>Para continuar</h2>
      <p>Monte dois botões e dois relés na mesma placa e use uma segunda BEESP MF como sensor. Os frames por trás de cada comando estão explicados na Teoria Zigbee. ${irPara('teoria', 'Teoria Zigbee')}</p>`],

    wroombee: ['Praticar', 'WROOMBEE (ESP32)', () => `
      <p>O WROOMBEE é um ESP32 WROOM no formato XBee, com Wi-Fi e Bluetooth. Ele encaixa no mesmo soquete e acessa tudo da placa, inclusive o RGB, o buzzer e o I2C.</p>
      <ol><li>Coloque os jumpers como faria com o XBee.</li><li>Ligue o adaptador TIBEE/USB ao conector P1, com J4 e J5 retirados.</li><li>Ponha a chave do módulo em <strong>FWRITE</strong>, aperte RESET e grave o programa.</li><li>Volte a chave para <strong>WORK</strong> e aperte RESET.</li></ol>
      <h2>Primeiro programa</h2>
      <p>Lê a temperatura e a luz, e liga o relé HK4 quando passa de 30 °C. Use os jumpers d, l e m.</p>
      ${codigo(`// WROOMBEE na BEESP MF: placa "ESP32 Dev Module" na Arduino IDE
const int RELE_HK4 = 14;
const int LDR = 2;
const int TMP36 = 15;

void setup() {
  Serial.begin(115200);
  pinMode(RELE_HK4, OUTPUT);
  digitalWrite(RELE_HK4, LOW);
}

void loop() {
  float temperatura = (analogReadMilliVolts(TMP36) - 500) / 10.0;
  int luz = analogReadMilliVolts(LDR);

  if (temperatura > 30.0) digitalWrite(RELE_HK4, HIGH);
  if (temperatura < 28.0) digitalWrite(RELE_HK4, LOW);   // folga para o relé não ficar batendo

  Serial.printf("%.1f C, LDR %d mV\\n", temperatura, luz);
  delay(1000);
}`)}
      ${nota('<strong>Os quatro sensores ficam no ADC2 do ESP32, que o Wi-Fi também usa.</strong> GPIO25, GPIO4, GPIO2 e GPIO15 falham no <code>analogRead</code> depois que o Wi-Fi liga (Espressif Systems, [s. d.]). Leia os sensores antes de ligar o Wi-Fi, ou desligue-o com <code>WiFi.mode(WIFI_OFF)</code>, leia e conecte de novo para enviar.', true)}
      ${nota('<strong>Cuidado com o GPIO12 (PB-1, LED7 e HK1).</strong> O ESP32 lê esse pino ao ligar para escolher a tensão da memória. Se ele estiver em nível alto nesse momento, o módulo pode não iniciar. Se isso acontecer, ligue a placa sem os jumpers b e f e recoloque um por vez para achar a causa.', true)}
      <h2>Buzzer e RGB</h2>
      <p>Para o buzzer, ponha a chave da placa em ubuzzer-on e use <code>tone(23, 4000)</code>. Para calar, <code>noTone(23)</code>. As cores do RGB estão em GPIO33 (verde), GPIO32 (azul) e GPIO17 (vermelho).</p>`],

    esp01: ['Praticar', 'ESP8266-01', () => `
      <p>O ESP-01 tem só dois pinos livres, então ele comanda duas linhas da placa, com o Wi-Fi funcionando ao mesmo tempo.</p>
      ${tab(['Pino', 'Na BEESP MF', 'Jumpers'], [['GPIO0', 'LED7 e HK1, ou PB-1', 'J7, mais b e J2, ou f'], ['GPIO2', 'LED1 e HK2, ou PB-2, ou buzzer', 'J8, mais e e J3, ou g, ou a']])}
      <h2>Gravar o programa</h2>
      <ol><li>Desligue a placa e coloque o jumper <strong>FMR</strong>. Retire J7 e J8.</li><li>Ligue a placa e grave.</li><li>Desligue, retire o FMR, recoloque J7 e J8 e ligue de novo.</li></ol>
      ${codigo(`// ESP8266-01 na BEESP MF: placa "Generic ESP8266 Module"
const int RELE_HK2 = 2;

void setup() {
  digitalWrite(RELE_HK2, LOW);
  pinMode(RELE_HK2, OUTPUT);
}

void loop() {
  digitalWrite(RELE_HK2, HIGH);
  delay(2000);
  digitalWrite(RELE_HK2, LOW);
  delay(2000);
}`)}
      ${nota('GPIO0 e GPIO2 precisam estar em nível alto quando o ESP8266 liga. Por isso os relés podem dar um clique na partida, e um botão apertado nessa hora impede o programa de iniciar. Não ligue nesses relés uma carga que não possa acionar sozinha.', true)}`],

    arduino: ['Praticar', 'Arduino e outras placas', () => `
      <p>A BEESP MF encaixa por cima do Arduino. Neste uso, deixe o soquete XBee e o do ESP-01 vazios até conferir a questão da tensão, logo abaixo.</p>
      ${codigo(`// Arduino UNO com a BEESP MF: o botão PB-1 liga e desliga o relé HK3
// Jumpers: f (botão PB-1) e c (LED4 e HK3)
const int BOTAO_PB1 = 3;
const int RELE_HK3 = 6;
bool ligado = false;
bool anterior = HIGH;

void setup() {
  pinMode(BOTAO_PB1, INPUT_PULLUP);
  pinMode(RELE_HK3, OUTPUT);
}

void loop() {
  bool agora = digitalRead(BOTAO_PB1);
  if (anterior == HIGH && agora == LOW) {     // acabou de apertar
    ligado = !ligado;
    digitalWrite(RELE_HK3, ligado);
  }
  anterior = agora;
  delay(30);                                  // filtra a trepidação do botão
}`)}
      <p>Os sensores estão em A0 (potenciômetro 2), A1 (potenciômetro 1), A2 (luz) e A3 (temperatura). O buzzer responde a <code>tone(13, 4000)</code> com o jumper a.</p>
      ${nota('<strong>Arduino UNO trabalha em 5 V, e o XBee, em 3,3 V.</strong> Os pinos D2, D3, D6 e D10 chegam às mesmas linhas do soquete, e os desenhos da placa não mostram um conversor de nível entre os dois. Não use um módulo no soquete junto com um Arduino de 5 V sem confirmar isso no esquema elétrico.', true)}
      <p>Retire J4 e J5 para gravar o Arduino. Eles ligam o módulo à mesma serial que o computador usa.</p>
      <h2>Outras placas</h2>
      ${tab(['Placa', 'Como ligar', 'Atenção'], [['chipKIT e FRDM-K64F', 'Encaixe direto, no formato Arduino', 'Trabalham em 3,3 V. Confira o nome dos pinos na biblioteca de cada uma'], ['Raspberry Pi', 'Cabos para protoboard, com o GND em comum', 'Os pinos são de 3,3 V e ele não tem entrada analógica, então não lê os sensores sozinho'], ['LORABOT e SIGBOT', 'Soquete XBee', 'O SIGBOT tem pinos sem ligação (N/C). Confira o desenho do módulo antes de escolher os jumpers']])}`],

    plataformas: ['Praticar', 'Plataformas IoT', () => `
      <p>A placa não depende de plataforma. Quem conversa com a nuvem é o gateway, no caso do XBee, ou o próprio módulo, no caso do Wi-Fi.</p>
      ${tab(['Caminho', 'Como funciona'], [['XBee, gateway GongoMESH e SiriNEO Things', 'O nó mede e envia por Zigbee. O gateway converte e publica na plataforma. Cadastre o nó na tela Dispositivos'], ['WROOMBEE ou ESP8266-01 e plataforma', 'O programa do módulo conecta ao Wi-Fi e usa a biblioteca da plataforma, como Blynk, Ubidots ou RemoteXY'], ['Arduino com Ethernet Shield', 'O Arduino usa a rede cabeada. Confira se os dois shields não disputam o D10, que comanda o HK4 e também seleciona o Ethernet']])}
      <p>${irPara('dispositivos', 'Dispositivos')} ${irPara('admin', 'Administração')}</p>
      <h2>O que mudou desde a brochura</h2>
      <ul><li><strong>Cayenne:</strong> o fim do serviço foi anunciado para 18 de setembro de 2023 (myDevices, 2023). Não comece projeto novo nele.</li><li><strong>Blynk:</strong> a versão antiga foi encerrada. Use o Blynk atual, que tem outro aplicativo e outra biblioteca.</li><li><strong>Codebender:</strong> o codebender.cc foi encerrado. Use a Arduino IDE.</li></ul>`],

    problemas: ['Consultar', 'Quando algo não funciona', () => `
      ${tab(['O que acontece', 'O que conferir'], [
        ['O LED acende, mas o relé não arma', 'Em HK1 e HK2, faltam J2 e J3. Nos outros, meça a fonte: com 5 V na entrada, a bobina recebe pouco.'],
        ['Nem o LED acende', 'O jumper da linha (b, c, d ou e) e a função do pino, que precisa ser saída.'],
        ['O botão não responde', 'O jumper (f, g, h ou i), o pino em 3 e o bit dele no <code>IC</code>. Retire o jumper do LED da mesma linha.'],
        ['O relé vibra', 'O pino está em PWM com J2 ou J3 no lugar. Desligue e retire os dois.'],
        ['A temperatura vem absurda', 'O jumper l e a referência do conversor. Se o <code>AV</code> mudou, a conta precisa mudar junto: com <code>AV=2</code>, use a tensão do <code>%V</code>. O TMP36 está no AD3; no AD2 está o LDR.'],
        ['A luz fica em 0 %, até com lanterna', 'Veja a contagem. Se estiver parada em 1023 em um XBee 3 com <code>AV=0</code>, a tensão do LDR passou de 1,25 V. Mude para <code>AV=2</code>. Aconteceu em uma placa real, e a leitura passou a responder. Se continuar parada, confira o jumper m.'],
        ['A pesquisa não acha o nó', 'Primeiro a antena, nos dois lados, e o encaixe do módulo. Siga o roteiro abaixo.'],
        ['O XBee reinicia ou não liga', 'A chave deslizante está ligada? Com XBee ela deve ficar desligada (ubuzzer-off), porque o pino 5 é o reset. Confira também o encaixe no soquete.'],
        ['O WROOMBEE lê zero nos sensores', 'O Wi-Fi está ligado. Os quatro sensores usam o ADC2.'],
        ['O Arduino não grava', 'Retire J4 e J5.'],
        ['O buzzer só estala', 'Ele precisa de um tom. Use <code>tone()</code> perto de 4000 Hz.'],
      ])}
      <h2>O nó não aparece na pesquisa</h2>
      <p>Confira nesta ordem. Os primeiros itens são os mais rápidos de ver e não pedem nenhum comando.</p>
      <ol><li><strong>A antena.</strong> Nos módulos com conector, ela precisa estar conectada nos dois lados, no nó e no coordenador. Sem ela, o LED de energia acende e o módulo responde pela serial, mas a rede não funciona.</li>
      <li><strong>O encaixe.</strong> Desligue a placa e olhe o módulo de perto: é o módulo certo, a ponta chanfrada acompanha o desenho branco da placa, o pino 1 está no pino 1 e nenhum pino ficou de fora ou deslocado uma casa. Confira também o módulo do coordenador.</li>
      <li><strong>O LED Assoc do nó.</strong> Piscando, ele entrou em uma rede. Aceso direto, ainda procura. Apagado, desconfie da energia ou do encaixe.</li>
      <li><strong>A rede do nó.</strong> Com o adaptador TIBEE/USB, leia o <code>AI</code>: <code>0</code> quer dizer que entrou, e <code>21</code>, que não ouviu nenhuma rede. Depois compare <code>OP</code>, <code>OI</code> e <code>CH</code> com os do coordenador. Os três precisam ser iguais. ${irPara('xbee', 'Configurar XBee')}</li>
      <li><strong>A pesquisa.</strong> Só agora pesquise de novo. Se o nó dorme, espere ele acordar. ${irPara('dispositivos', 'Dispositivos')}</li></ol>
      ${nota('<strong>Um caso real.</strong> A pesquisa não achava nenhum nó. Uma mensagem direta para o endereço de um deles voltava com status <code>04</code>, de falha na transmissão, e o <code>AI</code> desse nó ficava em <code>21</code>. Parecia configuração, mas o coordenador estava sem antena. Assim que ela foi conectada, os dois nós da rede apareceram na pesquisa.')}
      <p>${irPara('config', 'Pinos da BEESP MF')} ${irPara('console', 'Console')} ${cap('montador', 'Montador de jumpers')}</p>`],

    diferencas: ['Consultar', 'Diferenças entre os desenhos', () => `
      <p>Os arquivos originais têm versões diferentes e não concordam em tudo. Esta tabela mostra o que o tutorial adotou e por quê.</p>
      ${tab(['Ponto', 'Divergência', 'Adotado aqui'], [
        ['HK3 e HK4', 'A figura do soquete põe HK3 no pino 11 e HK4 no 12. A brochura V1.2 põe HK3 no 12 e HK4 no 11.', 'HK3 no pino 12 (DIO7) e HK4 no 11 (DIO4). A serigrafia da placa confirma. O gateway usa o mesmo.'],
        ['LED2 e LED4', 'A página do soquete põe LED2 no pino 12 e LED4 no 11. A lista de jumpers diz o contrário.', 'LED2 no pino 11 e LED4 no 12, como na serigrafia.'],
        ['LED On/Sleep', 'GPIO15 na figura do soquete, GPIO18 na brochura.', 'GPIO18, como está impresso no WROOMBEE. O GPIO15 é o da temperatura.'],
        ['LED RGB', 'O diagrama geral troca os pinos 4, 8 e 9.', 'GPIO33 no pino 4, GPIO32 no 8 e GPIO17 no 9, como no WROOMBEE.'],
        ['I2C no XBee', 'A tabela analógica chama os pinos 16 e 14 de AD0.', 'No XBee, o AD0 é só o pino 20. O 16 é o DIO6 e o 14 é o VREF, reservado no XBee 3.'],
        ['Relés no Arduino', 'O diagrama escreve HK4 em D2, D3, D6 e D10.', 'D3 é HK1, D2 é HK2, D6 é HK3 e D10 é HK4, como na tabela de relés e na serigrafia.'],
        ['Entrada de energia', 'O diagrama escreve 3V3 no centro do conector.', 'É só a indicação do positivo. A entrada é de 5 a 9 V.'],
      ])}
      <h2>O que ainda precisa ser medido na placa</h2>
      <ul><li><strong>J2 e J3.</strong> A brochura diz que J2 liga o HK1 e J3 liga o HK2. Na serigrafia, o J2 traz a letra e, que é da linha do HK2, e o J3 traz a letra b, que é da linha do HK1.</li>
      <li><strong>Ordem dos bornes.</strong> A brochura lista, de cima para baixo, HK4, HK3, HK2 e HK1. As letras impressas ao lado dos relés sugerem HK3, HK4, HK1 e HK2.</li></ul>
      <p>O teste com multímetro resolve os dois pontos em poucos minutos. ${cap('energia', 'Ver o teste')}</p>`],

    arquivos: ['Consultar', 'Material original', () => `
      <p>Os arquivos da BEESP MF, como foram feitos. Clique para abrir em outra aba.</p>
      <div class="bm-arquivos">${[['brochura-v1.2.pdf', 'Pinout e brochura V1.2', 'PDF de 8 páginas: diagrama, soquete, dados técnicos e jumpers'], ['diagrama.png', 'Diagrama de pinos', 'Visão geral com relés, Arduino e conectores'], ['soquete-xbee.png', 'Soquete XBee', 'Versão anterior: HK3 e HK4 aparecem trocados'], ['placa.png', 'Placa BEESP MF 2019', 'Desenho da placa com a serigrafia'], ['conexoes.png', 'Conexões', 'Fotos com seis montagens']]
        .map(([a, n, d]) => `<a class="bm-moldura" href="${PASTA}${a}" target="_blank" rel="noopener">${a.endsWith('pdf') ? '<span class="pdf">PDF</span>' : `<img src="${PASTA}${a}" alt="" loading="lazy">`}<strong>${n}</strong>${d}</a>`).join('')}</div>
      <h2>Referências</h2>
      <ul class="bm-refs"><li>ADVANCED MONOLITHIC SYSTEMS. <strong>AMS1117</strong>: 1A low dropout voltage regulator. [S. l.]: AMS, [s. d.]. Disponível em: https://files.waveshare.com/upload/b/b8/AMS1117-datasheet.pdf. Acesso em: 22 dez. 2026.</li><li>DIGI INTERNATIONAL. <strong>XBee 3 RF Module</strong>: hardware reference manual. Rev. M. [S. l.]: Digi International, 2019a. (90001543).</li><li>DIGI INTERNATIONAL. <strong>XBee 3 Zigbee RF Module</strong>: user guide. Rev. F. [S. l.]: Digi International, 2019b. (90001539).</li><li>ENGEBOT TECNOLOGIA. <strong>BEESP-MF IoT</strong>: pinout e brochura. Versão 1.2. [S. l.]: EngeBOT Tecnologia, 2019.</li><li>ESPRESSIF SYSTEMS. <strong>Analog to Digital Converter (ADC)</strong>. ESP-IDF Programming Guide, v4.4. [S. l.]: Espressif Systems, [s. d.]. Disponível em: https://docs.espressif.com/projects/esp-idf/en/v4.4/esp32/api-reference/peripherals/adc.html. Acesso em: 22 dez. 2026.</li><li>EVER-WAY INDUSTRY COMPANY LIMITED. <strong>HK23F</strong>: subminiature high power relay. [S. l.]: Ever-way Industry, 2011. Disponível em: https://akademi.robolinkmarket.com/Data/EditorFiles/PDF/hk23f.PDF. Acesso em: 22 dez. 2026.</li><li>MYDEVICES. <strong>End-of-life announcement for Cayenne</strong>. [S. l.], 2023. Disponível em: https://community.mydevices.com/t/end-of-life-announcement-for-cayenne/18926. Acesso em: 22 dez. 2026.</li></ul>
      <p>A BEESP MF, o WROOMBEE, o LORABOT e o SIGBOT são projetos da EngeBOT Tecnologia. As outras marcas pertencem aos seus donos.</p>`],
  };
  const NOMES = Object.keys(CAPS);

  // ---------- desenho ----------
  function html() {
    if (!CAPS[E.cap]) E.cap = 'inicio';
    const i = NOMES.indexOf(E.cap), [, nome, corpo] = CAPS[E.cap], ant = NOMES[i - 1], prox = NOMES[i + 1];
    const grupos = [...new Set(NOMES.map((k) => CAPS[k][0]))];
    const doGrupo = (g) => NOMES.filter((k) => CAPS[k][0] === g);
    return `<div class="bm" id="bm"><nav class="bm-indice" aria-label="Capítulos">${grupos.map((g) => `<h2>${g}</h2>` + doGrupo(g).map((k) => `<button data-bm-cap="${k}" ${k === E.cap ? 'aria-current="page"' : ''}>${CAPS[k][1]}</button>`).join('')).join('')}</nav>
      <article class="bm-texto"><label class="campo bm-escolha">Capítulo ${i + 1} de ${NOMES.length}<select data-bm-lista>${grupos.map((g) => `<optgroup label="${g}">${doGrupo(g).map((k) => `<option value="${k}" ${k === E.cap ? 'selected' : ''}>${CAPS[k][1]}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <h1 tabindex="-1">${nome}</h1>${corpo()}
      <nav class="bm-passa" aria-label="Capítulo anterior e próximo">${ant ? `<button class="btn" data-bm-cap="${ant}">Anterior: ${CAPS[ant][1]}</button>` : '<span></span>'}${prox ? `<button class="btn principal" data-bm-cap="${prox}">Próximo: ${CAPS[prox][1]}</button>` : ''}</nav></article></div>`;
  }
  function redesenhar(k) {          // troca só o exercício mexido; mantém o foco e a rolagem lateral da figura
    const c = el('bm-w-' + k); if (!c) return;
    const f = document.activeElement, at = f && c.contains(f) ? [...f.attributes].find((a) => a.name.startsWith('data-bm-')) : null;
    const rol = c.querySelector('.rolagem'), x = rol ? rol.scrollLeft : 0;
    c.innerHTML = W[k]();
    if (rol) c.querySelector('.rolagem').scrollLeft = x;
    if (at) { const n = c.querySelector(`[${at.name}="${at.value}"]`); if (n) n.focus({ preventScroll: true }); }
  }
  function alinhar(suave) {           // o item escolhido fica na mesma altura do título da página
    const t = el('bm'), m = t && t.querySelector('.bm-indice'), a = m && m.querySelector('[aria-current]'), h = t && t.querySelector('h1');
    if (!a || !m.offsetHeight) return;
    const meio = (x) => { const c = x.getBoundingClientRect(); return c.top + c.height / 2; }, linha = h.getBoundingClientRect().top + parseFloat(getComputedStyle(h).lineHeight) / 2;
    m.scrollTo({ top: m.scrollTop + meio(a) - linha, behavior: suave && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'auto' });
  }
  function abrir(k) {
    E.cap = k; gravar('gm-beesp', k);
    const t = el('bm'); if (!t) return;
    const pag = t.closest('.pagina');
    const antes = t.querySelector('.bm-indice').scrollTop;
    t.outerHTML = html();
    if (pag) pag.scrollTop = 0;
    el('bm').querySelector('.bm-indice').scrollTop = antes; alinhar(true);
    el('bm').querySelector('h1').focus({ preventScroll: true });
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('#bm button'); if (!b) return;
    const d = b.dataset;
    if (d.bmCap) abrir(d.bmCap);
    else if (d.bmPeca) { E.peca = d.bmPeca; redesenhar('mapa'); }
    else if (d.bmPronto) { E.uso = { ...PRONTOS[d.bmPronto][1] }; E.sens = [...PRONTOS[d.bmPronto][2]]; redesenhar('montador'); }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target; if (!t.closest || !t.closest('#bm')) return;
    const d = t.dataset;
    if ('bmLista' in d) abrir(t.value);
    else if ('bmListaPeca' in d) { E.peca = t.value; redesenhar('mapa'); }
    else if (d.bmUso) { E.uso[d.bmUso] = t.value; redesenhar('montador'); }
    else if (d.bmSens) { E.sens = t.checked ? [...E.sens, d.bmSens] : E.sens.filter((s) => s !== d.bmSens); redesenhar('montador'); }
  });

  return { html, abrir, alinhar, montar, capitulos: NOMES, linhas: LINHAS, sensores: SENSORES };
})();
