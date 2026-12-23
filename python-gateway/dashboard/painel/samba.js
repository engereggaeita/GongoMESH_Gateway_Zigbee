/* SAMBA BLACK: tela dos 16 relés (telaSamba) e tutorial da placa (TutorialSamba). JavaScript puro, sem internet.
   Pinagem: brochura "SAMBA BLACK - Diagrama V 1.0", página 2. A mesma pinagem está em gongomesh/samba.py: se uma mudar, mude a outra. */
window.TutorialSamba = (function () {
  'use strict';
  const el = (id) => document.getElementById(id);
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: segue */ } };
  const PASTA = 'painel/samba-black/';
  // relé: [pino do soquete, nome no XBee, comando AT, GPIO do WROOMBEE]
  const R = {
    1: [6, 'DIO10', 'P0', 26], 2: [16, 'DIO6', 'D6', 21], 3: [7, 'DIO11', 'P1', 12], 4: [15, 'DIO5', 'D5', 19],
    5: [8, 'reservado', '', 32], 6: [14, 'VREF', '', 22], 7: [9, 'DIO8', 'D8', 17], 8: [13, 'DIO9', 'D9', 18],
    9: [20, 'DIO0', 'D0', 25], 10: [12, 'DIO7', 'D7', 27], 11: [19, 'DIO1', 'D1', 4], 12: [11, 'DIO4', 'D4', 14],
    13: [18, 'DIO2', 'D2', 2], 14: [5, 'RESET', '', 23], 15: [17, 'DIO3', 'D3', 15], 16: [4, 'DIO12', 'P2', 33],
  };
  const MOD = { s2: 'XBee S2 ou PRO S2', xb3: 'XBee 3 ou ZigBOT', wr: 'WROOMBEE' };
  const PORQUE = { 5: 'O pino 8 é reservado no XBee e não tem saída.', 6: 'O pino 14 é VREF ou reservado no XBee e não tem saída.', 14: 'O pino 5 é o RESET. Acionar este canal reiniciaria o XBee.' };
  const S = { mod: MOD[ler('gm-samba-mod')] ? ler('gm-samba-mod') : 's2', cap: ler('gm-samba') || 'inicio', peca: 'j1' };
  const motivo = (r, m = S.mod) => m === 'wr' ? '' : PORQUE[r] || (m === 's2' && (+r === 7 || +r === 8) ? `O XBee S2 e o PRO S2 não acionam o ${R[r][1]}. No XBee 3 funciona.` : '');
  const cap = (k, t) => `<button class="btn pequeno" data-sb-cap="${k}">${t}</button>`;
  const irPara = (t, n) => `<button class="btn pequeno" data-ir="${t}">${n}</button>`;
  const escolhaModulo = () => `<div class="campo">Módulo no soquete<span class="modo" role="group" aria-label="Módulo no soquete">${Object.entries(MOD).map(([k, n]) => `<button data-sb-mod="${k}" aria-pressed="${k === S.mod}">${n}</button>`).join('')}</span></div>`;
  const tab = (cab, l) => `<div class="bm-moldura rolagem"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${l.map((x) => `<tr>${x.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // peça: [nome, x, y, largura, altura em pixels da figura 833x801, texto, ligações]
  const PECAS = {
    soq: ['Soquete XBee', 337, 264, 420, 470, 'Recebe o módulo sem fio: XBee, ZigBOT ou WROOMBEE. A ponta chanfrada do módulo acompanha o desenho branco da placa.', { Pinos: '20, numerados como no XBee' }],
    uart: ['Conector P (serial)', 208, 280, 58, 256, 'Liga o adaptador TIBEE/USB para configurar o módulo.', { Ordem: '3V3, GND, RX, TX e 5V' }],
    reles: ['Saída para o módulo de 16 relés', 529, 707, 512, 108, 'Conector de 20 vias que encaixa no módulo de relés. Os ímpares ficam na fileira de baixo e os pares na de cima.', { Sinais: 'R1 a R16', Energia: '5V de um lado e GND do outro' }],
    j1: ['Jumpers J1', 421, 588, 310, 62, 'Três pares que ligam ou soltam os relés que dividem pino com outra função.', { 'XBEE-R': 'R14 e pino 5', 'Rel-6': 'R6 e pino 14', 'Rel-2': 'R2 e pino 16' }],
    j2: ['Jumper J2', 797, 450, 60, 158, 'Escolhe quem usa o pino 18: o relé R13 ou o receptor infravermelho.', { 'Posição A': 'R13', 'Posição B': 'receptor IR' }],
    ir: ['Receptor infravermelho', 690, 594, 134, 112, 'Recebe o sinal de um controle remoto.', { Pino: '18, com o J2 na posição B' }],
    ir1: ['Emissor IR1', 503, 413, 102, 54, 'Entrada para um LED infravermelho.', { Pino: '16, o mesmo do R2' }],
    ir2: ['Emissor IR2', 506, 135, 102, 54, 'Entrada para um segundo LED infravermelho.', { Pino: '14, o mesmo do R6' }],
    i2c2: ['Conector I2C2', 710, 125, 66, 220, 'Liga sensores e displays I2C.', { SDA: 'pino 16', SCL: 'pino 14' }],
    i2c1: ['Conector I2C1', 710, 390, 66, 212, 'Segundo conector I2C, nos mesmos sinais.', { SDA: 'pino 16', SCL: 'pino 14' }],
    chave: ['Chave liga e desliga', 185, 710, 124, 150, 'Liga e desliga a energia da placa.', { Posições: 'ON e OFF, impressas na placa' }],
    reset: ['Botão Reset', 180, 586, 106, 62, 'Reinicia o módulo encaixado no soquete.', { Pino: '5' }],
  };
  const marca = (x, y, w, h) => `left:${x / 8.33}%;top:${y / 8.01}%;width:${w / 8.33}%;height:${h / 8.01}%`;
  function mapa() {
    const p = PECAS[S.peca];
    return `<div class="bm-moldura sb-duas"><div class="sb-mapa">${Object.entries(PECAS).map(([k, q]) => `<button class="bm-ponto" data-sb-peca="${k}" aria-label="${q[0]}" title="${q[0]}" aria-pressed="${k === S.peca}" style="${marca(q[1], q[2], q[3], q[4])}${k === 'soq' ? ';z-index:0' : ';z-index:1'}"></button>`).join('')}</div>
      <div class="bm-ficha"><h3 style="font-size:18px">${p[0]}</h3><p>${p[5]}</p><dl>${Object.entries(p[6]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div></div>`;
  }
  // soquete: esquerda pinos 1 a 10, direita 20 a 11
  const FIXO = { 1: ['3.3V', '3.3V', '3.3V'], 2: ['DOUT', 'TX', 'TX'], 3: ['DIN', 'RX', 'RX'], 10: ['GND', 'GND', 'GND'] };
  const EXTRA = { 5: 'RESET', 16: 'SDA / IR1', 14: 'SCL / IR2', 18: 'IR (J2)' };
  function soquete() {
    const W = 1100, wr = S.mod === 'wr'; let s = '';
    const cx = (x, y, w, t, c, tc = '') => `<rect x="${x}" y="${y - 12}" width="${w}" height="24" rx="3" class="${c}"/><text x="${x + w / 2}" y="${y + 5}" class="${tc}">${t}</text>`;
    for (let i = 0; i < 20; i++) {
      const esq = i < 10, pino = esq ? i + 1 : 30 - i, y = 163 + (i % 10) * 32, m = (x, w) => esq ? x : W - x - w;
      const r = Object.keys(R).find((k) => R[k][0] === pino), f = FIXO[pino], nao = r && motivo(r);
      s += `<path class="fio" d="M${esq ? 100 : W - 100} ${y}H${esq ? 345 : W - 345}"/>`;
      s += `<rect class="fundo" x="${m(8, 172)}" y="${y - 12}" width="172" height="24"/><path class="fio" d="M${esq ? 100 : W - 108} ${y}h8"/><g class="${wr ? 'apaga' : ''}">${cx(m(8, 92), y, 92, f ? f[0] : R[r][1], 'xb')}</g><g class="${wr ? '' : 'apaga'}">${cx(m(108, 72), y, 72, f ? f[1] : 'GPIO' + R[r][3], 'wr')}</g>`;
      if (EXTRA[pino]) s += cx(m(192, 78), y, 78, EXTRA[pino], 'ou');
      s += f ? cx(m(276, 46), y, 46, f[2], 'ou') : cx(m(276, 46), y, 46, 'R' + r, nao ? 'nao' : 're', nao ? 'naot' : '');
      s += cx(m(328, 26), y, 26, pino, 'pn');
    }
    return `<div class="bm-moldura rolagem"><svg class="sb-soq" viewBox="0 0 ${W} 560" role="img" aria-label="Soquete da SAMBA BLACK com os 20 pinos e o relé de cada um">
      <defs><clipPath id="sb-c"><path d="M473 42H626L738 142V560H358V142z"/></clipPath></defs>
      <image href="${PASTA}soquete.jpg" x="352" y="40" width="396" height="521" clip-path="url(#sb-c)"/>
      <text class="t" x="54" y="135">XBee</text><text class="t" x="144" y="135">WROOMBEE</text><text class="t" x="299" y="135">Relé</text><text class="t" x="${W - 54}" y="135">XBee</text><text class="t" x="${W - 144}" y="135">WROOMBEE</text><text class="t" x="${W - 299}" y="135">Relé</text>${s}</svg></div>`;
  }
  function jumpers() {
    const wr = S.mod === 'wr';
    // recorte da figura: x de 213 a 833, y de 367 a 697
    const c = (x, y, w, h, poe, t) => `<span class="bm-jump ${poe ? 'poe' : 'tira'}" style="left:${(x - 213) / 6.2}%;top:${(y - 367) / 3.3}%;width:${w / 6.2}%;height:${h / 3.3}%">${t}</span>`;
    return `<div class="bm-moldura"><div class="sb-jump">${c(317, 588, 98, 46, wr, 'R14')}${c(421, 588, 98, 46, wr, 'R6')}${c(525, 588, 98, 46, true, 'R2')}${c(797, 425, 50, 98, true, 'R13')}</div>
      <div class="sb-leg"><span><i></i>Colocar</span><span class="t"><i></i>Retirar</span></div></div>`;
  }
  const sim = '<span class="sb-ok">Sim</span>', nao = '<span class="sb-x">Não</span>';
  const CAPS = {
    inicio: ['Conhecer', 'O que é a SAMBA BLACK', () => `<p>A SAMBA BLACK é um shield da SiriNEO Technologies que encaixa em um módulo de 16 relés. O módulo sem fio fica no soquete XBee e aciona cada relé por um pino.</p>
      <figure class="bm-moldura bm-fig"><img class="sb-foto" src="${PASTA}placa.jpg" alt="SAMBA BLACK vista de cima"><figcaption>Vista de cima, da brochura V 1.0.</figcaption></figure>
      <h2>Quantos relés cada módulo aciona</h2>${tab(['Módulo no soquete', 'Canais', 'Quais faltam', 'Fala com o gateway'], [['XBee S2 ou PRO S2', '<strong>11 de 16</strong>', 'R5, R6, R7, R8 e R14', sim + ', por Zigbee'], ['XBee 3 ou ZigBOT', '<strong>13 de 16</strong>', 'R5, R6 e R14', sim + ', por Zigbee'], ['WROOMBEE (ESP32)', '<strong>16 de 16</strong>', 'Nenhum', nao + ', usa Wi-Fi ou BLE']])}
      <p>${cap('primeiro', 'Ir direto ao primeiro teste')} ${irPara('reles', 'Abrir os relés')}</p>`],
    mapa: ['Conhecer', 'Mapa da placa', () => '<p>Clique em uma peça para ver o que ela faz e em que pino está.</p>' + mapa()],
    soquete: ['Conhecer', 'Soquete e relés', () => `<p>Escolha o módulo. Os relés em azul funcionam com ele, e os tracejados em vermelho, não.</p>${escolhaModulo()}${soquete()}
      ${tab(['Relé', 'Pino', 'No XBee', 'Comando AT', 'WROOMBEE', 'XBee S2 e PRO S2', 'XBee 3'], Object.keys(R).map((r) => [`R${r}`, R[r][0], R[r][1], R[r][2] ? `<code>${R[r][2]}</code>` : 'não tem', 'GPIO' + R[r][3], motivo(r, 's2') ? nao : sim, motivo(r, 'xb3') ? nao : sim]))}`],
    jumpers: ['Preparar', 'Jumpers J1 e J2', () => `<p>Escolha o módulo para ver a posição dos jumpers. Mexa neles com a placa desligada.</p>${escolhaModulo()}${jumpers()}
      ${S.mod === 'wr' ? '' : '<div class="bm-perigo" role="note"><span class="sinal-perigo" aria-hidden="true">!</span><div><p><strong>ATENÇÃO: com XBee no soquete, retire o jumper XBEE-R.</strong></p><p>Ele liga o relé R14 ao pino 5, que é o RESET do XBee. Com o jumper colocado, o módulo pode reiniciar ou ficar parado.</p></div></div>'}
      ${tab(['Jumper', 'O que liga', 'Com XBee', 'Com WROOMBEE'], [['J1, XBEE-R', 'R14 ao pino 5', '<span class="sb-x">Retirar</span>', 'Colocar'], ['J1, Rel-6', 'R6 ao pino 14', '<span class="sb-x">Retirar</span>', 'Colocar, se não usar I2C nem IR2'], ['J1, Rel-2', 'R2 ao pino 16', 'Colocar', 'Colocar, se não usar I2C nem IR1'], ['J2', 'R13 (A) ou receptor IR (B) ao pino 18', 'A, para usar o relé', 'A, para usar o relé']])}
      <p>A posição dos jumpers foi lida no diagrama da brochura. Antes de ligar, confira com o multímetro.</p>`],
    primeiro: ['Preparar', 'Primeiro teste', () => `<p>Faça este teste sem nada ligado nos bornes dos relés.</p>
      <ol><li>Com tudo desligado, retire os jumpers <strong>XBEE-R</strong> e <strong>Rel-6</strong> e ponha o J2 na posição A. ${cap('jumpers', 'Ver os jumpers')}</li>
      <li>Encaixe o XBee no soquete, com a ponta chanfrada igual ao desenho branco. Deixe a SAMBA BLACK ainda <strong>fora</strong> do módulo de relés e alimente-a pelo conector P.</li>
      <li>Procure o nó em ${irPara('dispositivos', 'Dispositivos')} e prepare-o em ${irPara('reles', 'Relés (16 canais)')}. O preparo põe os pinos como saída e grava no XBee.</li>
      <li>Desligue, encaixe a SAMBA BLACK no módulo de relés e ligue de novo. Nenhum relé deve armar.</li>
      <li>Use <strong>Testar um por um</strong> e confira se o relé que bate é o mesmo que acende na tela.</li></ol>
      <h2>Se o resultado for outro</h2>
      ${tab(['O que acontece', 'O que fazer'], [['Os relés ligam quando a tela diz desligado', 'O módulo de relés usa o outro nível. Prepare de novo e troque o nível.'], ['O relé liga e não desliga mais', 'A saída de 3,3 V não basta para desligar a entrada de 5 V. Pare o teste e meça antes de insistir.'], ['O nó some ou reinicia', 'Confira o jumper XBEE-R e a fonte.'], ['Outro relé bate', 'Anote qual pedido acionou qual relé: a ordem do conector pode ser diferente da brochura.']])}`],
    config: ['Preparar', 'O que o preparo muda no XBee', () => `<p>De fábrica, alguns pinos do XBee já têm outra função. O D5 pisca o LED de associação, e o relé R4 ficaria batendo junto. O preparo muda todos para saída, no nível de desligado, e grava.</p>
      ${tab(['Relé', 'Comando', 'Função de fábrica'], [['R1', '<code>P0</code>', 'Indicador de sinal (RSSI)'], ['R4', '<code>D5</code>', 'LED de associação, piscando'], ['R9', '<code>D0</code>', 'Botão de comissionamento'], ['R10', '<code>D7</code>', 'CTS da serial'], ['R7, só no XBee 3', '<code>D8</code>', 'Pedido de sono'], ['R8, só no XBee 3', '<code>D9</code>', 'Indicador de acordado']])}
      <p>O valor <code>4</code> é nível baixo e o <code>5</code>, nível alto. O preparo também zera <code>IR</code> e <code>IC</code>, porque esta placa não envia leituras. Os acionamentos não são gravados: se faltar energia, o XBee volta com tudo desligado.</p>
      <p>Depois do preparo, as telas da BEESP MF deixam de aceitar este nó. Para usá-lo de novo na BEESP MF, escolha <strong>Não é mais SAMBA BLACK</strong> na tela dos relés.</p>`],
    bancada: ['Consultar', 'O que falta medir na placa', () => `<p>A brochura não responde estes pontos. Teste antes de ligar qualquer carga.</p>
      <ul><li><strong>Corrente por entrada.</strong> No XBee S2 e no PRO S2, cada pino aguenta 4 mA. O DIO10 (R1) e o DIO4 (R12) aguentam 8 mA. A soma de todos não pode passar de 40 mA. Há módulos de relé que pedem cerca de 5 mA por canal, então meça uma entrada antes de ligar todas.</li>
      <li><strong>Desligamento com 3,3 V.</strong> Se todos os relés desligam por completo com a saída do módulo em 3,3 V.</li>
      <li><strong>Pinos sem uso.</strong> No XBee S2 e no PRO S2, o pino 13 (R8) é o indicador de acordado e fica em nível alto. Em um módulo que liga com nível alto, o R8 ficaria armado.</li>
      <li><strong>Partida.</strong> Se algum relé bate ao ligar a energia.</li><li><strong>Fonte.</strong> Se ela aguenta todos os relés ligados ao mesmo tempo.</li></ul>
      <h2>Referências</h2><ul class="bm-refs"><li>DIGI INTERNATIONAL. <strong>XBee/XBee-PRO ZB RF modules</strong>: product manual. Limites de corrente na seção DC characteristics. Disponível em: https://nonprod.docs.rs-online.com/3dd4/0900766b80d0a898.pdf. Acesso em: 23 dez. 2026.</li>
      <li>TINYTRONICS. <strong>12V relay 16-channel low-active</strong>. Corrente de sinal por canal. Disponível em: https://www.tinytronics.nl/en/switches/relays/relay-modules/12v-relay-16-channel-low-active-with-lm2596-step-down-buck-converter. Acesso em: 23 dez. 2026.</li></ul>`],
  };
  function html() {
    const g = ler('gm-samba');          // o endereço da página também escolhe o capítulo, por esta chave
    if (CAPS[g]) S.cap = g; else if (!CAPS[S.cap]) S.cap = 'inicio';
    const ks = Object.keys(CAPS), i = ks.indexOf(S.cap), c = CAPS[S.cap], gr = [...new Set(ks.map((k) => CAPS[k][0]))];
    return `<div class="bm" id="bm"><nav class="bm-indice" aria-label="Capítulos">${gr.map((g) => `<h2>${g}</h2>` + ks.filter((k) => CAPS[k][0] === g).map((k) => `<button data-sb-cap="${k}" ${k === S.cap ? 'aria-current="page"' : ''}>${CAPS[k][1]}</button>`).join('')).join('')}</nav>
      <article class="bm-texto"><label class="campo bm-escolha">Capítulo ${i + 1} de ${ks.length}<select data-sb-lista>${ks.map((k) => `<option value="${k}" ${k === S.cap ? 'selected' : ''}>${CAPS[k][1]}</option>`).join('')}</select></label>
      <h1>${c[1]}</h1>${c[2]()}<nav class="bm-passa">${i ? `<button class="btn" data-sb-cap="${ks[i - 1]}">Anterior: ${CAPS[ks[i - 1]][1]}</button>` : '<span></span>'}${ks[i + 1] ? `<button class="btn principal" data-sb-cap="${ks[i + 1]}">Próximo: ${CAPS[ks[i + 1]][1]}</button>` : ''}</nav></article></div>`;
  }

  function abrir(k) {
    S.cap = CAPS[k] ? k : 'inicio'; gravar('gm-samba', S.cap);
    const t = el('bm'); if (!t) return;
    const pag = t.closest('.pagina'); t.outerHTML = html(); if (pag) pag.scrollTop = 0;
    alinhar(); el('bm').querySelector('h1').focus({ preventScroll: true });
  }
  function alinhar() {                 // o item escolhido fica na mesma altura do título da página
    const t = el('bm'), m = t && t.querySelector('.bm-indice'), a = m && m.querySelector('[aria-current]'), h = t && t.querySelector('h1');
    if (!a || !m.offsetHeight) return;
    const meio = (x) => { const c = x.getBoundingClientRect(); return c.top + c.height / 2; };
    m.scrollTop += meio(a) - h.getBoundingClientRect().top - parseFloat(getComputedStyle(h).lineHeight) / 2;
  }
  function redesenhar(b) {             // troca o módulo ou a peça sem mudar a rolagem nem o foco
    const at = [...b.attributes].find((a) => a.name.startsWith('data-sb-')), pag = b.closest('.pagina'), y = pag ? pag.scrollTop : 0;
    el('bm').outerHTML = html(); alinhar(); if (pag) pag.scrollTop = y;
    const n = el('bm').querySelector(`[${at.name}="${at.value}"]`); if (n) n.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b && b.dataset; if (!b || !b.closest('#bm')) return;
    if (d.sbCap) abrir(d.sbCap);
    else if (d.sbMod) { S.mod = d.sbMod; gravar('gm-samba-mod', S.mod); redesenhar(b); }
    else if (d.sbPeca) { S.peca = d.sbPeca; redesenhar(b); }
  });
  document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('#bm') && 'sbLista' in e.target.dataset) abrir(e.target.value); });
  return { html, abrir, alinhar, reles: R, motivo };
})();

/* Tela dos relés. painel.js chama telaSamba(G) e passa as peças comuns. */
window.telaSamba = function (G) {
  'use strict';
  const { S, $, ic, esc, avisar, pedir, nomeNo } = G, T = window.TutorialSamba, R = T.reles, TODOS = Object.keys(R);
  const lembrar = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const M = { no: lembrar('gm-samba-no') || '', espera: {}, geral: '', falha: {}, nivel: 'baixo', refazer: false, parar: false };
  const placa = () => S.samba[M.no];
  const estado = () => (placa() && placa().estado) || null;

  async function mandar(acao, dados, no = M.no) {
    let r;
    try {
      r = await (await pedir('/api/no/samba-' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ no, ...dados }) })).json();
    } catch (e) { r = { ok: false, erro: 'O gateway não respondeu. Confira se ele está ligado e na rede.' }; }
    if (r.ok) guardar(no, r.placa); else avisar(r.erro, true);
    return r;
  }
  const guardar = (no, p) => { if (p) S.samba[no] = p; else delete S.samba[no]; };
  function confirmar(titulo, texto, rotulo) {
    return new Promise((ok) => {
      const d = document.createElement('dialog'); d.className = 'confirma';
      d.innerHTML = `<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="fim linha"><button class="btn" value="nao" autofocus>Cancelar</button><button class="btn principal" value="sim">${esc(rotulo)}</button></div>`;
      d.onclick = (e) => { const b = e.target.closest('button'); if (b) d.close(b.value); };
      d.addEventListener('close', () => { ok(d.returnValue === 'sim'); d.remove(); });
      document.body.append(d); G.janela(d);
    });
  }

  // ---------- desenho ----------
  const CONTATO = `<svg viewBox="0 0 190 122" aria-hidden="true"><g stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"><path d="M10 45H50M140 45H180"/><circle cx="55" cy="45" r="5"/><circle cx="135" cy="45" r="5"/><path class="sb-braco" d="M60 45H130"/><path d="M95 54V84" stroke-width="1.5" stroke-dasharray="3 5"/><rect class="sb-bobina" x="70" y="88" width="50" height="24" rx="3"/><path d="M82 112L108 88" stroke-width="2"/><path d="M50 100H70M120 100H140"/></g><text x="10" y="70">COM</text><text x="180" y="70" text-anchor="end">NA</text></svg>`;
  const DIZ = { ligado: 'Ligado', desligado: 'Desligado', outra: 'Prepare de novo', vago: 'Sem leitura' };
  function situacao(r) {
    const e = estado(), v = e.reles[r] || 'vago', w = M.espera[r];
    return { v, tecla: w === undefined ? v === 'ligado' : w, espera: w !== undefined, texto: w !== undefined ? 'Aguardando o nó…' : DIZ[v] };
  }
  const classe = (s) => `card sb-rele ${s.v} ${s.tecla ? 'tecla-i' : ''} ${s.espera ? 'espera' : ''}`;
  function cartao(r) {
    const [pino, dio, at] = R[r], tem = r in estado().reles, topo = `<div class="sb-topo" title="Pino ${pino}, ${dio}${tem ? `, comando ${at}` : ''}"><span class="sb-num">R${r}</span><span class="sub">Pino ${pino}<span class="sb-dio">, ${dio}</span>${tem ? `, ${at}` : ''}</span></div>`;
    if (!tem) return `<div class="card sb-rele sem" title="${T.motivo(r, 's2')}">${topo}<span class="sb-sw"><span class="sb-key"><span>O</span><span>I</span></span></span>${CONTATO}<p class="sb-st">Sem saída neste XBee</p></div>`;
    const s = situacao(r);
    return `<div class="${classe(s)}" data-sb-cartao="${r}">${topo}<button class="sb-sw" role="switch" aria-checked="${s.v === 'ligado'}" aria-label="Relé ${r}" data-sb-rele="${r}"><span class="sb-key"><span>O</span><span>I</span></span></button>${CONTATO}
      <p class="sb-st" aria-live="polite">${s.texto}</p><input class="sb-nome" type="text" maxlength="40" data-sb-nome="${r}" value="${esc(placa().nomes[r] || '')}" placeholder="Nome do relé" aria-label="Nome do relé ${r}"></div>`;
  }
  function pintar() {                  // muda só as classes, para o interruptor e o contato se moverem em vez de pular
    const g = $('sb-reles'); if (!g || !estado()) return;
    let n = 0;
    g.querySelectorAll('[data-sb-cartao]').forEach((c) => {
      const r = c.dataset.sbCartao, s = situacao(r), b = c.querySelector('button'), t = c.querySelector('.sb-st'), i = c.querySelector('input');
      c.className = classe(s); b.setAttribute('aria-checked', s.v === 'ligado'); b.disabled = s.espera || !!M.geral;
      if (t.textContent !== s.texto) t.textContent = s.texto;
      if (i !== document.activeElement) i.value = placa().nomes[r] || '';
      if (s.v === 'ligado') n++;
    });
    $('sb-quantos').textContent = `${n} ${n === 1 ? 'ligado' : 'ligados'}`; $('sb-quantos').className = 'selo ' + (n ? 'ok' : '');
    document.querySelectorAll('[data-sb-faz]').forEach((b) => { b.disabled = !!M.geral && !(M.geral === 'teste' && b.dataset.sbFaz === 'teste') || M.parar; });
    const t = document.querySelector('[data-sb-faz=teste]'); t.innerHTML = M.geral === 'teste' ? ic('f04d') + 'Parar o teste' : ic('f04b') + 'Testar um por um';
  }
  function barra(acoes = '') {
    const nos = Object.values(S.nos), cad = [...new Set([...Object.keys(S.samba), S.fixos.reles])].filter((k) => k && !S.nos[k]).map((k) => ({ endereco64: k }));
    const ops = [...nos, ...cad].sort((a, b) => (b.endereco64 in S.samba) - (a.endereco64 in S.samba)).map((n) => `<option value="${esc(n.endereco64)}" ${n.endereco64 === M.no ? 'selected' : ''}>${esc(nomeNo(n.endereco64))}${n.endereco64 in S.samba ? '' : ' (não preparado)'}</option>`).join('');
    return `<div class="barra"><label class="campo">Nó com a SAMBA BLACK<select data-sb-no ${S.fixos.reles ? 'disabled' : ''}>${M.no ? '' : '<option value="">Selecione o nó</option>'}${ops}</select></label>
      ${G.botaoFixar('reles', M.no)}${acoes}</div>`;
  }
  const preparo = () => `<div class="card sb-preparo"><h2>Preparar ${esc(nomeNo(M.no))} para a SAMBA BLACK</h2>
      <ol><li>Com a placa desligada, retire os jumpers <strong>XBEE-R</strong> e <strong>Rel-6</strong>. O XBEE-R liga o relé R14 ao RESET do XBee. <button class="btn pequeno" data-sb-ver="jumpers">Ver os jumpers</button></li>
      <li>No primeiro teste, deixe os bornes dos relés sem nada ligado. <button class="btn pequeno" data-sb-ver="primeiro">Ver o passo a passo</button></li>
      <li>Escolha o nível que liga o relé. A maioria dos módulos de 16 canais usa nível baixo.</li></ol>
      <div class="barra"><label class="campo">Relé liga com nível<select data-sb-nivel><option value="baixo" ${M.nivel === 'baixo' ? 'selected' : ''}>Baixo (0 V)</option><option value="alto" ${M.nivel === 'alto' ? 'selected' : ''}>Alto (3,3 V)</option></select></label>
      <button class="btn principal" data-sb-faz="preparar" ${M.geral ? 'disabled' : ''}>${M.geral === 'preparar' ? ic('f2f1', 'gira') + 'Preparando…' : 'Preparar o nó'}</button>${M.refazer ? '<button class="btn" data-sb-faz="cancelar">Cancelar</button>' : ''}</div>
      <p class="sub">Isto muda os pinos do XBee para saída, com tudo desligado, e grava. A configuração anterior desses pinos é substituída.</p></div>`;
  const vazio = (i, t, x, b) => `<div class="card vazio">${ic(i)}<h2>${t}</h2><p>${x}</p>${b || ''}</div>`;
  function html() {
    if (S.fixos.reles) M.no = S.fixos.reles;
    else if (!M.no || (!S.nos[M.no] && !placa())) M.no = Object.keys(S.samba)[0] || '';
    if (!M.no && !Object.keys(S.nos).length) return vazio('f1eb', 'Nenhum nó encontrado ainda', 'Pesquise a rede para o gateway localizar o XBee da SAMBA BLACK.', G.botaoPesquisar());
    if (!M.no) return barra() + vazio('f2db', 'Escolha um nó', 'Selecione acima o XBee que está na SAMBA BLACK.');
    if (!placa() || M.refazer) return barra() + preparo();
    if (!estado()) {
      return barra() + (M.falha[M.no] ? vazio('f071', 'Não consegui ler este nó', 'Confira se ele está ligado e no alcance da rede.', '<button class="btn" data-sb-faz="ler">Tentar de novo</button>')
        : vazio('f2f1', 'Lendo os relés', 'Isso leva alguns segundos.'));
    }
    const u = Object.keys(estado().reles), faltam = TODOS.filter((r) => !u.includes(r)).map((r) => 'R' + r);
    return `${barra(`<button class="btn principal" data-sb-faz="tudo">${ic('f0e7')}Ligar todos</button><button class="btn" data-sb-faz="nada">${ic('f011')}Desligar todos</button><button class="btn" data-sb-faz="teste">${ic('f04b')}Testar um por um</button>
      <span class="info sb-conta"><span class="selo" id="sb-quantos"></span><span class="sb-canais">${u.length} de 16 canais</span></span>
      <details class="sb-mais"><summary class="btn">Mais</summary><div class="card"><p>${esc(estado().hardware)}, liga com nível ${placa().nivel}. Usa ${u.length} dos 16 canais: não aciona ${faltam.slice(0, -1).join(', ')} e ${faltam.slice(-1)}.</p><button class="btn" data-sb-faz="ler">${ic('f2f1')}Ler os relés</button><button class="btn" data-sb-ver="jumpers">Ver os jumpers</button><button class="btn" data-sb-faz="refazer">Preparar de novo</button><button class="btn" data-sb-faz="soltar">Não é mais SAMBA BLACK</button></div></details>`)}
      <div class="grade sb-reles" id="sb-reles">${TODOS.map(cartao).join('')}</div>`;
  }

  // o menu "Mais" fecha ao clicar fora, ao escolher um item e com Esc
  const fecharMais = (e) => { const d = document.querySelector('.sb-mais[open]'); if (d && !e.target.closest('.sb-mais summary, .sb-mais p')) d.open = false; };
  document.addEventListener('click', fecharMais);
  document.addEventListener('keydown', (e) => { const d = document.querySelector('.sb-mais[open]'); if (e.key === 'Escape' && d) { d.open = false; d.querySelector('summary').focus(); } });

  // ---------- ações ----------
  async function ler() {
    const no = M.no; if (!no || !S.samba[no] || M.geral) return;
    M.geral = 'ler'; M.falha[no] = false; pintar();
    const r = await mandar('ler', {}, no);
    M.geral = ''; M.falha[no] = !r.ok; redesenhar();
  }
  const redesenhar = () => { if (G.tela() === 'reles') G.desenhar(); };
  async function rele(r, ligar) {
    M.espera[r] = ligar; pintar();
    const x = await mandar('rele', { rele: +r, ligar });
    delete M.espera[r]; pintar();
    return x.ok;
  }
  async function todos(ligar) {
    M.geral = 'todos'; pintar();
    const r = await mandar('todos', { ligar });
    M.geral = ''; pintar();
    if (r.ok) avisar(ligar ? 'Todos os relés confirmaram: ligados.' : 'Todos os relés confirmaram: desligados.');
  }
  async function teste() {
    const no = M.no; M.geral = 'teste'; M.parar = false; pintar();
    let ok = (await mandar('todos', { ligar: false })).ok;
    for (const r of Object.keys(estado().reles)) {
      if (!ok || M.parar || M.no !== no || G.tela() !== 'reles') break;
      ok = await rele(r, true);
      await new Promise((f) => setTimeout(f, 900));
      ok = await rele(r, false) && ok;      // desliga mesmo se o ligar falhou
    }
    const fim = ok && !M.parar; M.geral = ''; M.parar = false; pintar();
    if (fim && G.tela() === 'reles') avisar('Teste terminado. Todos os relés testados estão desligados.');
  }
  async function faz(a) {
    if (a === 'ler') return ler();
    if (a === 'teste') { if (M.geral === 'teste') { M.parar = true; return pintar(); } return await confirmar('Testar um por um', 'Primeiro todos os relés são desligados. Depois cada um liga por cerca de um segundo. Confira antes se é seguro acionar o que estiver ligado neles.', 'Começar o teste') && teste(); }
    if (a === 'tudo') return await confirmar('Ligar todos os relés', `Os ${Object.keys(estado().reles).length} relés vão ligar, um de cada vez. Confira antes se a fonte aguenta e se é seguro acionar o que estiver ligado neles.`, 'Ligar todos') && todos(true);
    if (a === 'nada') return todos(false);
    if (a === 'refazer') { M.refazer = true; M.nivel = placa().nivel; return redesenhar(); }
    if (a === 'cancelar') { M.refazer = false; return redesenhar(); }
    if (a === 'soltar') {
      if (!await confirmar('Não é mais SAMBA BLACK', 'Os pinos do XBee ficam como estão, mas o nó volta a aparecer nas telas da BEESP MF. Os nomes dos relés são apagados.', 'Confirmar')) return;
      await mandar('soltar', {}); return redesenhar();
    }
    if (a === 'preparar') {
      if (!await confirmar('Preparar o nó', `Os pinos do XBee ${nomeNo(M.no)} vão mudar para saída, com os relés desligados. Os jumpers XBEE-R e Rel-6 já foram retirados?`, 'Sim, preparar')) return;
      M.geral = 'preparar'; redesenhar();
      const r = await mandar('preparar', { nivel: M.nivel }); M.geral = '';
      if (r.ok) { M.refazer = false; avisar('Nó preparado, com todos os relés desligados.'); }
      redesenhar();
    }
  }
  $('pagina').addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b && b.dataset; if (!b) return;
    if (d.sbFaz) faz(d.sbFaz);
    else if (d.sbRele && !M.geral && M.espera[d.sbRele] === undefined) rele(d.sbRele, estado().reles[d.sbRele] !== 'ligado');
    else if (d.sbVer) { T.abrir(d.sbVer); G.ir('samba'); }
  });
  $('pagina').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if ('sbNo' in d) { M.no = t.value; M.espera = {}; M.refazer = false; try { localStorage.setItem('gm-samba-no', M.no); } catch (x) { /* sem armazenamento */ } t.blur(); redesenhar(); aoAbrir(); }
    else if ('sbNivel' in d) M.nivel = t.value;
    else if (d.sbNome) mandar('nome', { rele: +d.sbNome, nome: t.value });
  });
  function aoAbrir() { if (placa() && !estado() && !M.falha[M.no]) ler(); }
  /** Evento do gateway: outra tela, ou outro computador, mexeu na placa. */
  function chegou(no, p) {
    const antes = S.samba[no]; guardar(no, p);
    if (G.tela() !== 'reles' || no !== M.no || M.geral === 'preparar') return;
    if (!antes !== !p || !(antes && antes.estado) !== !(p && p.estado)) redesenhar(); else pintar();
  }
  return { tela: { nome: 'Relés (16 canais)', grupo: 'SAMBA BLACK', icone: 'f0e7', html, ouve: ['nos'], pronto: pintar, aoAbrir }, chegou };
};
