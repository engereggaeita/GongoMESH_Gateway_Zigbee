/* Tela "Teoria Zigbee": curso de redes Zigbee e módulos XBee, com figuras e exercícios próprios.
   JavaScript puro, sem internet. Uso no painel: TeoriaZigbee.html() devolve a tela pronta; os cliques já ficam ligados.
   Texto e figuras da SiriNEO Technologies. As fontes consultadas estão na lista REFS e aparecem no fim do curso. */
window.TeoriaZigbee = (function () {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const hex = (n, casas) => n.toString(16).toUpperCase().padStart(casas || 2, '0');
  const bin = (n, casas) => n.toString(2).padStart(casas, '0').replace(/(?=(.{4})+$)(?!^)/g, ' ');
  const num = (n, casas) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0 });
  const el = (id) => document.getElementById(id);
  const ler = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: segue */ } };

  // ---------- referências ----------
  const REFS = {
    faludi: ['FALUDI, Robert. <em>Building Wireless Sensor Networks</em>. O\'Reilly, 2011. ISBN 978-0-596-80773-3.', 'O livro de referência mundial sobre redes de sensores com XBee. Usa a Série 2.'],
    rogercom: ['ROGERCOM. <em>Apostila sobre ZigBee e os módulos XBee/XBee-Pro</em>. www.rogercom.com.', 'Referência em português na época da Série 1 e da Série 2, e origem do programa RCOM-MeshBee.'],
    titus: ['TITUS, Jonathan A. <em>The Hands-on XBee Lab Manual</em>. Newnes/Elsevier, 2012. ISBN 978-0-12-391404-0.', 'Manual de laboratório com 22 experimentos. Usa a Série 1 (802.15.4).'],
    mascara: ['DIGI INTERNATIONAL. Base de conhecimento, artigo 3522, sobre leitura de entradas digitais e analógicas no XBee.', 'O material das máscaras de bits (bitfield) usado neste curso.'],
    zb3: ['DIGI INTERNATIONAL. <em>XBee 3 Zigbee RF Module User Guide</em>, 90001539, rev. F, set. 2019.', 'Manual do firmware Zigbee do XBee 3.'],
    hw3: ['DIGI INTERNATIONAL. <em>XBee 3 RF Module Hardware Reference Manual</em>, 90001543, rev. M, maio 2019.', 'Pinos, tensões, consumo e antenas do XBee 3.'],
    mpy: ['DIGI INTERNATIONAL. <em>Digi MicroPython Programming Guide</em>, 90002219, rev. R, nov. 2019.', 'Programação em MicroPython dentro do módulo.'],
    m802: ['DIGI INTERNATIONAL. <em>XBee 3 802.15.4 RF Module User Guide</em>, 90002273, rev. E, set. 2019.', 'Manual do firmware 802.15.4 do XBee 3.'],
    dm: ['DIGI INTERNATIONAL. <em>XBee 3 DigiMesh 2.4 RF Module User Guide</em>, 90002277, rev. D, set. 2019.', 'Manual do firmware DigiMesh do XBee 3.'],
    s1: ['DIGI INTERNATIONAL. <em>XBee/XBee-PRO RF Modules, 802.15.4, v1.xEx</em>, set. 2009.', 'Manual da Série 1.'],
    at: ['DIGI INTERNATIONAL. <em>XBee ZB ZigBee AT Commands</em>.', 'Tabela dos comandos AT da Série 2.'],
    univasf: ['SOARES, Sérgio A. F.; SILVA, Bruno S. P. da. <em>Minicurso: Introdução ao XBee</em>. UNIVASF, ago. 2012.', 'Curso em português, com exemplos em Java.'],
    albacore: ['ALBACORE. <em>Treinamento ZigBee: trabalhando com APIs</em>, rev. 01.', 'Frames de API explicados byte a byte, em português.'],
    foster: ['FOSTER, John. <em>XBee Cookbook</em>, issue 1.4, abr. 2011.', 'Receitas para a Série 1 com firmware 802.15.4.'],
    kurniawan: ['KURNIAWAN, Agus. <em>XBee ZigBee Development Workshop</em>. 1. ed., 2017.', 'Oficina com XCTU, Python e Arduino.'],
    rnd: ['RNDWAREHOUSE. <em>How to configure and control remote XBee RF modules</em>, rev. 041710, 2010.', 'Controle remoto de pinos e PWM pela API, na Série 1.'],
    migra: ['DIGI INTERNATIONAL. <em>Migration Guide: XBee 3 Zigbee RF Module</em>, 90002259.', 'O que muda do S2C para o XBee 3. docs.digi.com, consulta em dez. 2026.'],
    csa21: ['CONNECTIVITY STANDARDS ALLIANCE. Anúncio da mudança de nome da Zigbee Alliance, 11 maio 2021.', 'csa-iot.org, consulta em dez. 2026.'],
    z4: ['CONNECTIVITY STANDARDS ALLIANCE. Anúncio do Zigbee 4.0 e do Suzi, 18 nov. 2025.', 'csa-iot.org, consulta em dez. 2026.'],
    suzi: ['CONNECTIVITY STANDARDS ALLIANCE. <em>Suzi Product Certification is Now Open</em>, 2 set. 2026.', 'csa-iot.org, consulta em dez. 2026.'],
    fast: ['CONNECTIVITY STANDARDS ALLIANCE. <em>Zigbee Fast Track Recertification Program</em>, nov. 2026.', 'csa-iot.org, consulta em dez. 2026.'],
    beesp: ['<em>BEESP-MF IoT Pinout e Brochura</em>, V1.2.', 'Pinagem da placa de sensores usada com este gateway.'],
  };
  const ORDEM = Object.keys(REFS);
  const R = (k, onde) => `<button class="tz-ref" data-tz-ref="${k}" aria-label="Ver a referência ${ORDEM.indexOf(k) + 1}">[${ORDEM.indexOf(k) + 1}${onde ? ', ' + onde : ''}]</button>`;

  // ---------- peças ----------
  const fig = (svg, legenda, depois) => `<figure class="tz-fig"><div class="rolagem">${svg}</div>${depois || ''}<figcaption>${legenda}</figcaption></figure>`;
  const tab = (cab, linhas) => `<div class="card rolagem"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const nota = (t) => `<p class="nota">${t}</p>`;
  const pergunta = (p, r) => `<details><summary>${p}</summary><p>${r}</p></details>`;
  const irPara = (tela, texto) => `<button class="btn pequeno" data-ir="${tela}">${texto}</button>`;
  const caixa = (x, y, w, h, t, s) => `<rect class="cx" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/><text class="c" x="${x + w / 2}" y="${y + (s ? h / 2 - 3 : h / 2 + 5)}">${t}</text>${s ? `<text class="c m" x="${x + w / 2}" y="${y + h / 2 + 15}">${s}</text>` : ''}`;
  const SETA = '<defs><marker id="tz-s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(--mudo)"/></marker></defs>';
  const seta = (x1, y1, x2, y2, extra) => `<line class="ln ${extra || ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#tz-s)"/>`;

  // ---------- estado dos exercícios ----------
  const E = { cap: ler('gm-teoria') || 'inicio', topo: 'malha', off: {}, sc: 0x7FFF, canal: 22, mask: 'ic', bits: { ic: 0x28, dig: 0x0018, ana: 0x03, pr: 0xFFFF },
    adc: 614, vref: 1250, intervalo: 60, frame: '7E 00 16 92 00 13 A2 00 40 4C 0E BE 61 59 01 01 00 18 03 00 10 02 2F 01 FE 49', campo: 0, ref: '' };

  // ---------- topologias ----------
  // nó: [tipo, x, y]; lig: caminhos de rádio; o sensor E1 sempre tenta falar com o coordenador C
  const TOPO = {
    par: { nome: 'Par', nos: { C: ['c', 230, 130], E1: ['e', 470, 130] }, lig: ['C-E1'], texto: 'Dois rádios bastam. Um precisa ser o coordenador, para a rede existir.' },
    estrela: { nome: 'Estrela', nos: { C: ['c', 350, 130], E1: ['e', 150, 60], E2: ['e', 150, 205], E3: ['e', 550, 60], E4: ['e', 550, 205] }, lig: ['C-E1', 'C-E2', 'C-E3', 'C-E4'], texto: 'Tudo passa pelo coordenador. É simples, mas o alcance é o de um único salto.' },
    arvore: { nome: 'Árvore', nos: { C: ['c', 350, 45], R1: ['r', 200, 125], R2: ['r', 500, 125], E1: ['e', 110, 220], E2: ['e', 290, 220], E3: ['e', 500, 220] }, lig: ['C-R1', 'C-R2', 'R1-E1', 'R1-E2', 'R2-E3'], texto: 'Os roteadores formam a espinha da rede e os nós finais ficam em volta deles. Neste desenho, cada ramo tem um só caminho.' },
    malha: { nome: 'Malha', nos: { C: ['c', 590, 130], R1: ['r', 240, 60], R2: ['r', 240, 205], R3: ['r', 415, 60], R4: ['r', 415, 205], E1: ['e', 80, 130] }, lig: ['E1-R1', 'E1-R2', 'R1-R2', 'R1-R3', 'R2-R4', 'R3-R4', 'R1-R4', 'R3-C', 'R4-C'], texto: 'Há mais de um caminho entre os roteadores. Se um deles cai, a rede procura outro.' },
  };
  function caminho(t) {
    const viz = {};
    t.lig.forEach((l) => { const [a, b] = l.split('-'); (viz[a] ||= []).push(b); (viz[b] ||= []).push(a); });
    const fila = [['E1']], visto = { E1: 1 };
    while (fila.length) {
      const c = fila.shift(), u = c[c.length - 1];
      if (u === 'C') return c;
      if (u !== 'E1' && t.nos[u][0] === 'e') continue;                    // nó final não repassa mensagem
      for (const v of viz[u] || []) if (!visto[v] && !E.off[v]) { visto[v] = 1; fila.push([...c, v]); }
    }
    return null;
  }
  function wTopo() {
    const t = TOPO[E.topo], via = caminho(t), pares = new Set();
    if (via) via.slice(1).forEach((n, i) => { pares.add(via[i] + '-' + n); pares.add(n + '-' + via[i]); });
    const linhas = t.lig.map((l) => {
      const [a, b] = l.split('-'), A = t.nos[a], B = t.nos[b], morto = E.off[a] || E.off[b];
      return `<line class="${pares.has(l) ? 'via' : 'ln' + (morto ? ' pont' : '')}" ${morto ? 'opacity=".35"' : ''} x1="${A[1]}" y1="${A[2]}" x2="${B[1]}" y2="${B[2]}"/>`;
    }).join('');
    const nos = Object.entries(t.nos).map(([n, [tp, x, y]]) => `<circle class="${E.off[n] ? 'fora' : { c: 'coord', r: 'rot', e: 'fim' }[tp]}" cx="${x}" cy="${y}" r="${tp === 'c' ? 26 : 21}"/><text class="c no" x="${x}" y="${y + 5}">${n}</text>`).join('');
    const rot = Object.keys(t.nos).filter((n) => t.nos[n][0] === 'r');
    const msg = via ? `<b>Caminho da mensagem:</b> ${via.join(' → ')} (${via.length - 1} ${via.length === 2 ? 'salto' : 'saltos'}).` : '<b>Sem caminho:</b> o sensor E1 não alcança o coordenador.' + (E.topo === 'arvore' ? ' O único ramo dele passava por R1.' : '');
    return `<div class="tz-controles"><div class="modo" role="group" aria-label="Topologia">${Object.entries(TOPO).map(([k, v]) => `<button data-tz-topo="${k}" aria-pressed="${k === E.topo}">${v.nome}</button>`).join('')}</div></div>
      <div class="rolagem"><svg viewBox="0 0 700 260" role="img" aria-label="Rede em ${t.nome.toLowerCase()}. ${via ? 'Mensagem passa por ' + via.join(', ') : 'Sem caminho'}">${linhas}${nos}</svg></div>
      <div class="tz-legenda"><span style="--cor:#2e7d32">C, coordenador</span><span style="--cor:#0277bd">R, roteador</span><span style="--cor:#8a5a00">E, nó final</span></div>
      <div class="tz-saida" role="status">${msg}</div><p style="font-size:14px;margin-bottom:12px">${t.texto}</p>
      ${rot.length ? `<div class="tz-controles" style="margin:0">${rot.map((n) => `<button class="btn pequeno" data-tz-off="${n}" aria-pressed="${!!E.off[n]}">${E.off[n] ? 'Ligar' : 'Desligar'} ${n}</button>`).join('')}</div>` : ''}`;
  }

  // ---------- canais ----------
  const X = (mhz) => 20 + (mhz - 2398) * 8;
  function wCanais() {
    const c = E.canal, b = c - 11;
    const wifi = [[1, 2412], [6, 2437], [11, 2462]].map(([n, f]) => `<rect class="wifi" x="${X(f - 11)}" y="22" width="${22 * 8}" height="52" rx="8"/><text class="c" x="${X(f)}" y="44">Wi-Fi ${n}</text><text class="c m" x="${X(f)}" y="62">${f} MHz</text>`).join('');
    const zb = Array.from({ length: 16 }, (_, i) => { const x = X(2405 + 5 * i); return `<rect class="canal ${E.sc >> i & 1 ? 'on' : ''}" x="${x - 8}" y="96" width="16" height="58" rx="4"/><text class="c" x="${x}" y="174" ${11 + i === c ? 'style="fill:var(--marca);font-weight:700"' : ''}>${11 + i}</text>`; }).join('');
    return `<div class="rolagem"><svg viewBox="0 0 700 186" role="img" aria-label="Canais Zigbee 11 a 26 e canais Wi-Fi 1, 6 e 11 na faixa de 2,4 GHz">${wifi}${zb}</svg></div>
      <div class="tz-bits" role="group" aria-label="Canais permitidos no comando SC" style="margin-top:14px">${Array.from({ length: 16 }, (_, i) => `<button data-tz-canal="${11 + i}" aria-pressed="${!!(E.sc >> i & 1)}">${11 + i}<small>0x${hex(11 + i)}</small></button>`).join('')}</div>
      <div class="tz-saida" role="status"><span class="tz-grande">SC = ${hex(E.sc, 4)}</span><br>Canal ${c}: o comando <code>CH</code> mostra <b>${hex(c)}</b>, a frequência é ${num(2405 + 5 * b)} MHz e o bit no SC é o ${b} (valor ${hex(1 << b, 4)}).</div>`;
  }

  // ---------- intervalo de sono ----------
  function wSono() {
    const s = Math.max(1, Math.min(604800, Math.round(+E.intervalo || 0)));
    const longo = s > 28, sn = longo ? Math.ceil(s / 28) : 1, sp = Math.round(s * 100 / sn / 25) * 25, real = sp * sn / 100;
    return `<div class="tz-saida" role="status"><span class="tz-grande">SM=4&nbsp; SP=${hex(sp, 1)}&nbsp; SN=${hex(sn, 1)}&nbsp; SO=${longo ? 6 : 0}</span><br>
      Dorme ${sn > 1 ? `${sn} períodos de ${num(sp / 100, 2)} s, ` : ''}${num(real, real % 1 ? 2 : 0)} s no total. ${longo ? 'Passa de 28 s, então precisa do sono estendido. <b>O pai só guarda mensagens por até 30 s</b>: para mandar um comando, espere o nó acordar.' : 'Cabe em um período. O pai guarda as mensagens até o nó acordar, desde que o SP dele seja igual ou maior.'}</div>`;
  }

  // ---------- conversor analógico ----------
  function wAdc() {
    const n = E.adc, mv = n * E.vref / 1023, t = (mv - 500) / 10;
    return `<div class="tz-saida" role="status"><span class="tz-grande">${num(mv, 1)} mV</span><br>Contagem ${n} (0x${hex(n, 4)}): ${n} ÷ 1023 × ${num(E.vref)} mV. Se o sensor for o TMP36 da BEESP MF, a temperatura é (${num(mv, 1)} − 500) ÷ 10 = <b>${num(t, 1)} °C</b>.</div>`;
  }

  // ---------- máscaras de bits ----------
  const DIO = Array.from({ length: 15 }, (_, i) => 'DIO' + i);
  const PR = [4, 3, 2, 1, 0, 6, 8, 14, 5, 9, 12, 10, 11, 7, 13, 15].map((n) => 'DIO' + n);
  const PLACA = { DIO11: 'PB-1', DIO10: 'PB-2', DIO4: 'PB-3', DIO7: 'PB-4' };
  const SENSOR = { AD0: 'Pot. 2', AD1: 'Pot. 1', AD2: 'Luz', AD3: 'Temp.' };
  const MASCARAS = {
    ic: { nome: 'IC', bits: DIO, tam: 16, lig: 'O nó avisa na hora quando estes pinos mudam: ', nada: 'Nenhum pino é vigiado.', ex: [['Exemplo da Digi', 0x28], ['Exemplo do Rogercom', 0x1C9F], ['Botões da BEESP MF', 0x0C90]] },
    dig: { nome: 'Canais digitais', bits: DIO, tam: 16, lig: 'A leitura traz o estado destes pinos: ', nada: 'Sem pinos digitais. O frame omite os 2 bytes de leitura digital.', ex: [['0x92 da Digi', 0x18], ['0x97 da Digi', 0x1810], ['Manual do XBee 3', 0x2F]] },
    ana: { nome: 'Canais analógicos', bits: ['AD0', 'AD1', 'AD2', 'AD3', '', '', '', 'VCC'], tam: 8, lig: 'O frame traz 2 bytes para cada um, nesta ordem: ', nada: 'Sem leitura analógica.', ex: [['0x92 da Digi', 0x03], ['0x97 da Digi', 0x0E], ['BEESP MF completa', 0x0F]] },
    pr: { nome: 'PR', bits: PR, tam: 16, lig: 'Resistor interno ligado em: ', nada: 'Todos os resistores internos desligados.', ex: [['Padrão de fábrica', 0xFFFF], ['Botões da BEESP MF e DIN', 0x3881]] },
  };
  function wBits() {
    const m = MASCARAS[E.mask], v = E.bits[E.mask], on = m.bits.map((n, i) => [n, i]).filter(([n, i]) => n && v >> i & 1);
    const botoes = Array.from({ length: m.tam }, (_, k) => {
      const i = m.tam - 1 - k, n = m.bits[i], extra = PLACA[n] || SENSOR[n];
      return `<button data-tz-bit="${i}" aria-pressed="${!!(v >> i & 1)}" ${n ? '' : 'disabled'} aria-label="Bit ${i}${n ? ', ' + n : ', sem uso'}">bit ${i}<b>${v >> i & 1}</b>${n || 'sem uso'}<small>${extra || '&nbsp;'}</small></button>`;
    }).join('');
    return `<div class="tz-controles"><div class="modo" role="group" aria-label="Máscara">${Object.entries(MASCARAS).map(([k, x]) => `<button data-tz-mask="${k}" aria-pressed="${k === E.mask}">${x.nome}</button>`).join('')}</div></div>
      <div class="tz-bits" role="group" aria-label="Bits, do mais alto para o mais baixo">${botoes}</div>
      <div class="tz-saida" role="status"><span class="tz-grande">0x${hex(v, m.tam / 4)}</span> &nbsp; <span class="mono">${bin(v, m.tam)}</span><br>${on.length ? m.lig + '<b>' + on.map(([n]) => n + (PLACA[n] || SENSOR[n] ? ` (${PLACA[n] || SENSOR[n]})` : '')).join(', ') + '</b>.' : m.nada}</div>
      <div class="tz-controles" style="margin:14px 0 0"><label class="campo">Digite em hexadecimal<input type="text" data-tz-hex value="${hex(v, m.tam / 4)}" maxlength="6" spellcheck="false" autocomplete="off"></label>${m.ex.map(([n, x]) => `<button class="btn" data-tz-valor="${x}">${n}</button>`).join('')}</div>`;
  }

  // ---------- frame de API ----------
  const TIPOS = { 0x08: 'Comando AT local', 0x09: 'Comando AT local, na fila', 0x10: 'Envio de dados', 0x11: 'Envio de dados com endpoint e cluster', 0x17: 'Comando AT remoto', 0x88: 'Resposta do comando AT local', 0x8A: 'Estado do módulo', 0x8B: 'Resultado do envio', 0x90: 'Dados recebidos', 0x91: 'Dados recebidos com endpoint e cluster', 0x92: 'Leitura de entradas (I/O)', 0x95: 'Identificação de nó', 0x97: 'Resposta do comando AT remoto' };
  const ST_AT = ['OK', 'erro', 'comando inválido', 'parâmetro inválido', 'falha de transmissão'];
  const ST_MODEM = { 0: 'módulo reiniciado', 1: 'reinício pelo watchdog', 2: 'entrou na rede', 3: 'saiu da rede', 6: 'coordenador iniciou a rede', 7: 'chave de rede atualizada', 0x0D: 'tensão de alimentação acima do limite', 0x3E: 'conflito de PAN ID detectado', 0x3F: 'PAN ID trocado por conflito' };
  const ST_TX = { 0: 'entregue', 1: 'sem confirmação do vizinho', 2: 'canal ocupado', 0x21: 'sem confirmação do destino', 0x22: 'fora da rede', 0x24: 'endereço não encontrado', 0x25: 'rota não encontrada', 0x74: 'dados longos demais' };
  const soma = (dados) => 0xFF - (dados.reduce((a, b) => a + b, 0) & 0xFF);
  const montar = (dados) => [0x7E, dados.length >> 8, dados.length & 0xFF, ...dados, soma(dados)];
  const emHex = (bs) => bs.map((b) => hex(b)).join(' ');
  const asc = (bs) => bs.map((b) => (b > 31 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  const deHex = (s) => s.match(/../g).map((x) => parseInt(x, 16));
  const EX = [
    ['Leitura de entradas (0x92)', deHex('7E0016920013A200404C0EBE615901010018030010022F01FE49')],
    ['Resposta do IS (0x97)', montar(deHex('97010013A20040331CF979054953000118100E0800005A01AE020C'))],
    ['Pesquisar nós (0x08)', montar([0x08, 1, 0x4E, 0x44])],
    ['Nó encontrado (0x88)', montar(deHex('88014E4400574A0013A2004000000153454E534F52310000000200C105101E'))],
    ['Ligar a saída D4 (0x17)', montar(deHex('17010013A20040000001FFFE02443405'))],
    ['Dados recebidos (0x90)', montar(deHex('900013A20040522BAA7D8401527844617461'))],
    ['Envio para todos (0x10)', montar(deHex('1001000000000000FFFFFFFE000031'))],
    ['Resultado do envio (0x8B)', montar(deHex('8B017D84000001'))],
    ['Coordenador iniciou (0x8A)', montar([0x8A, 6])],
  ];
  // Devolve { campos: [{ n: nome, b: bytes, t: explicação, ruim }], erro }
  function abrirFrame(texto) {
    const limpo = String(texto).replace(/0x/gi, '').replace(/[\s,;:\-\[\]]/g, '');
    if (!limpo) return { campos: [], erro: 'Cole um frame em hexadecimal ou escolha um exemplo.' };
    if (/[^0-9a-f]/i.test(limpo)) return { campos: [], erro: 'Há um caractere que não é hexadecimal. Use só 0 a 9 e A a F.' };
    if (limpo.length % 2) return { campos: [], erro: 'Falta um dígito: cada byte tem dois dígitos hexadecimais.' };
    const b = deHex(limpo);
    if (b[0] !== 0x7E) return { campos: [{ n: 'Início', b: [b[0]], t: 'Deveria ser 7E.', ruim: true }], erro: 'Todo frame começa com 7E.' };
    if (b.length < 5) return { campos: [], erro: 'O frame está curto demais: faltam bytes.' };
    const tam = b[1] << 8 | b[2], dados = b.slice(3, -1), chk = b[b.length - 1], certo = soma(dados);
    const campos = [], erros = [];
    let p = 0;
    const põe = (n, q, t) => { const x = dados.slice(p, p + q); p += q; if (x.length) campos.push({ n, b: x, t: typeof t === 'function' ? t(x) : t }); return x; };
    campos.push({ n: 'Início', b: [0x7E], t: 'Marca o começo de todo frame.' });
    campos.push({ n: 'Tamanho', b: [b[1], b[2]], ruim: tam !== dados.length, t: tam === dados.length ? `${tam} bytes, contados do tipo até antes do checksum.` : `Informa ${tam} bytes, mas o frame tem ${dados.length}.` });
    if (tam !== dados.length) erros.push('o tamanho não confere');
    const tipo = põe('Tipo do frame', 1, (x) => TIPOS[x[0]] || 'Tipo que este curso não detalha.')[0];
    const id = () => põe('Número do frame', 1, (x) => x[0] ? 'A resposta volta com o mesmo número.' : 'Zero: o módulo não responde.');
    const e64 = (n) => põe(n || 'Endereço de 64 bits', 8, (x) => { const h = hex(x[0]) + x.slice(1).map((y) => hex(y)).join(''); return h === '000000000000FFFF' ? 'Destino especial: todos os nós (broadcast).' : /^0+$/.test(h) ? 'Destino especial: o coordenador.' : h.startsWith('0013A2') ? 'Número de série do módulo. O começo 0013A2 identifica a Digi.' : 'Número de série do módulo.'; });
    const e16 = (n) => põe(n || 'Endereço de 16 bits', 2, (x) => { const v = x[0] << 8 | x[1]; return v === 0xFFFE ? 'Desconhecido, ou use o de 64 bits.' : v === 0 ? 'O coordenador.' : 'Endereço de rede, que pode mudar.'; });
    const rx = () => põe('Opções de recepção', 1, (x) => [x[0] & 1 && 'confirmado (ACK)', x[0] & 2 && 'enviado a todos', x[0] & 0x20 && 'criptografado na APS', x[0] & 0x40 && 'veio de um nó final'].filter(Boolean).join(', ') || 'Nenhuma.');
    const cmd = () => asc(põe('Comando AT', 2, (x) => `"${asc(x)}" em ASCII.`));
    const st = () => põe('Resultado', 1, (x) => ST_AT[x[0]] || 'código ' + hex(x[0]));
    const leitura = () => {
      põe('Quantidade de leituras', 1, 'Sempre uma por frame.');
      const lista = (v, ns) => ns.filter((n, i) => n && v >> i & 1);
      const d = põe('Máscara digital', 2, (x) => { const v = x[0] << 8 | x[1]; return `${bin(v, 16)}: ${lista(v, DIO).join(', ') || 'nenhum pino'}.`; }), md = d[0] << 8 | d[1];
      const ma = põe('Máscara analógica', 1, (x) => `${bin(x[0], 8)}: ${lista(x[0], MASCARAS.ana.bits).join(', ') || 'nenhum canal'}.`)[0];
      if (md) põe('Leitura digital', 2, (x) => { const v = x[0] << 8 | x[1]; return lista(md, DIO).map((n) => `${n} em nível ${v >> +n.slice(3) & 1 ? 'alto' : 'baixo'}`).join(', ') + '.'; });
      ['AD0', 'AD1', 'AD2', 'AD3'].forEach((n, i) => { if (ma >> i & 1) põe('Analógica ' + n, 2, (x) => { const v = x[0] << 8 | x[1]; return `Contagem ${v}: ${num(v * 1200 / 1023)} mV na Série 2, ou ${num(v * 1250 / 1023)} mV no XBee 3 de fábrica.`; }); });
      if (ma & 0x80) põe('Tensão de alimentação', 2, (x) => `Contagem ${x[0] << 8 | x[1]}.`);
    };
    if (tipo === 0x08 || tipo === 0x09) { id(); cmd(); põe('Valor', dados.length - p, 'Valor a gravar. Sem este campo, o comando só lê.'); }
    else if (tipo === 0x88) {
      id(); const c = cmd(); st();
      if (c === 'ND' && dados.length - p > 10) {
        e16('Endereço de 16 bits do nó'); e64('Endereço de 64 bits do nó');
        const z = dados.indexOf(0, p); põe('Nome (NI)', (z < 0 ? dados.length : z + 1) - p, (x) => `"${asc(x.slice(0, -1))}", terminado em 00.`);
        põe('Pai', 2, (x) => x[0] === 0xFF ? 'Sem pai: é roteador ou coordenador.' : 'Endereço de 16 bits do pai deste nó.');
        põe('Papel', 1, (x) => ['coordenador', 'roteador', 'nó final'][x[0]] || '?'); põe('Situação', 1, 'Reservado.');
        põe('Perfil', 2, 'C105 é o perfil da Digi.'); põe('Fabricante', 2, '101E é a Digi.');
      } else if (c === 'IS' && dados.length > p) leitura();
      else põe('Valor lido', dados.length - p, (x) => `Em decimal: ${x.reduce((a, y) => a * 256 + y, 0)}.`);
    } else if (tipo === 0x10 || tipo === 0x11) {
      id(); e64('Destino de 64 bits'); e16('Destino de 16 bits');
      if (tipo === 0x11) { põe('Endpoint de origem', 1, 'Aplicação que envia.'); põe('Endpoint de destino', 1, 'Aplicação que recebe.'); põe('Cluster', 2, 'Tipo da mensagem.'); põe('Perfil', 2, 'C105 é o da Digi, 0104 é automação residencial.'); }
      põe('Raio', 1, (x) => x[0] ? `No máximo ${x[0]} saltos.` : 'Máximo que a rede permite.'); põe('Opções de envio', 1, 'Zero é o normal.'); põe('Dados', dados.length - p, (x) => `"${asc(x)}" em ASCII.`);
    } else if (tipo === 0x17) { id(); e64('Destino de 64 bits'); e16('Destino de 16 bits'); põe('Opções', 1, (x) => x[0] & 2 ? 'Aplica a mudança na hora.' : 'Só vale depois de um comando AC.'); cmd(); põe('Valor', dados.length - p, 'Valor a gravar no nó remoto. Sem este campo, o comando só lê.'); }
    else if (tipo === 0x97) { id(); e64('Nó que respondeu, 64 bits'); e16('Nó que respondeu, 16 bits'); const c = cmd(), s = st(); if (c === 'IS' && s[0] === 0 && dados.length > p) leitura(); else põe('Valor lido', dados.length - p, (x) => `Em decimal: ${x.reduce((a, y) => a * 256 + y, 0)}.`); }
    else if (tipo === 0x8A) põe('Estado', 1, (x) => ST_MODEM[x[0]] || 'código ' + hex(x[0]));
    else if (tipo === 0x8B) { id(); e16('Destino de 16 bits'); põe('Novas tentativas', 1, (x) => String(x[0])); põe('Entrega', 1, (x) => ST_TX[x[0]] || 'código ' + hex(x[0])); põe('Descoberta', 1, (x) => ['não precisou', 'procurou o endereço', 'procurou a rota', 'procurou endereço e rota'][x[0]] || 'código ' + hex(x[0])); }
    else if (tipo === 0x90) { e64('Origem de 64 bits'); e16('Origem de 16 bits'); rx(); põe('Dados', dados.length - p, (x) => `"${asc(x)}" em ASCII.`); }
    else if (tipo === 0x91) { e64('Origem de 64 bits'); e16('Origem de 16 bits'); põe('Endpoint de origem', 1, 'Aplicação que enviou.'); põe('Endpoint de destino', 1, 'Aplicação que recebe.'); põe('Cluster', 2, 'Tipo da mensagem.'); põe('Perfil', 2, 'C105 é o da Digi.'); rx(); põe('Dados', dados.length - p, (x) => `"${asc(x)}" em ASCII.`); }
    else if (tipo === 0x92) { e64('Origem de 64 bits'); e16('Origem de 16 bits'); rx(); leitura(); }
    if (p < dados.length) põe('Restante', dados.length - p, 'Bytes não detalhados aqui.');
    campos.push({ n: 'Checksum', b: [chk], ruim: chk !== certo, t: chk === certo ? 'Confere: FF menos a soma dos bytes do tipo em diante.' : `Não confere. O certo é ${hex(certo)}.` });
    if (chk !== certo) erros.push('o checksum não confere');
    return { campos, dados, erro: erros.length ? 'Um XBee descartaria este frame: ' + erros.join(' e ') + '.' : '' };
  }
  function wFrame() {
    const f = abrirFrame(E.frame), k = Math.min(E.campo, f.campos.length - 1);
    return `${f.erro ? `<p class="nota erro" role="status">${f.erro}</p>` : ''}${f.dados && f.erro ? '<button class="btn pequeno" data-tz-corrigir>Corrigir tamanho e checksum</button>' : ''}
      <div class="tz-bytes">${f.campos.map((c, i) => `<button data-tz-campo="${i}" aria-pressed="${i === k}" class="${c.ruim ? 'ruim' : ''}" aria-label="${c.n}: ${emHex(c.b)}">${emHex(c.b)}</button>`).join('')}</div>
      ${f.campos.length ? `<div class="rolagem"><table class="tz-campos"><thead><tr><th>Campo</th><th>Bytes</th><th>O que diz</th></tr></thead><tbody>${f.campos.map((c, i) => `<tr data-tz-campo="${i}" class="${i === k ? 'sel' : ''}"><td>${c.n}</td><td>${emHex(c.b)}</td><td class="${c.ruim ? 'texto-erro' : ''}">${esc(c.t)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }

  const W = { topo: wTopo, canais: wCanais, sono: wSono, adc: wAdc, bits: wBits, frame: wFrame };
  const vivo = (k) => `<div id="tz-w-${k}">${W[k]()}</div>`;

  // ---------- capítulos ----------
  const CAPS = {
    inicio: ['Fundamentos', 'O que é Zigbee', () => `
      <p>Zigbee é um padrão aberto para ligar por rádio muitos aparelhos pequenos: sensores, botões, relés, lâmpadas. Ele troca velocidade por economia. A taxa no ar é de 250 kbps, pouco para vídeo e de sobra para uma leitura de temperatura, e um nó pode passar quase todo o tempo dormindo, com pilha. ${R('zb3', 'p. 74')} ${R('rogercom')}</p>
      <p>A apostila do Rogercom explica o nome pelo zigue-zague das abelhas, que levam informação umas às outras até a colmeia inteira saber onde está o alimento. Uma rede em malha faz parecido: a mensagem passa de nó em nó até chegar. ${R('rogercom')}</p>
      <h2>XBee não é sinônimo de Zigbee</h2>
      <p>Esta é a confusão mais comum. O minicurso da UNIVASF separa bem as três coisas: ${R('univasf', 'p. 7')}</p>
      ${tab(['Nome', 'O que é'], [['IEEE 802.15.4', 'A norma do rádio. Define como dois vizinhos trocam bytes.'], ['Zigbee', 'O protocolo por cima do rádio. Cria a rede, acha caminhos e cuida da segurança.'], ['XBee', 'A família de módulos da Digi. O mesmo XBee 3 pode rodar Zigbee, 802.15.4 ou DigiMesh, conforme o firmware.']])}
      <p>Por isso dois XBee podem não se falar. Um com firmware 802.15.4 e outro com firmware Zigbee usam a mesma frequência, mas linguagens diferentes. ${R('m802', 'p. 14')} ${R('faludi', 'p. 3')}</p>
      <h2>O que o Zigbee acrescenta ao rádio</h2>
      <p>Robert Faludi resume em três pontos: <strong>roteamento</strong>, para a mensagem atravessar vários rádios; <strong>criação automática da rede</strong>, sem alguém montar nó por nó; e <strong>malha que se recupera</strong>, trocando de caminho quando um rádio some. ${R('faludi', 'p. 26')}</p>
      ${nota('Para um único par de rádios, o próprio Faludi recomenda considerar o 802.15.4, mais simples. O Zigbee compensa quando a rede cresce. ' + R('faludi', 'p. 27'))}
      ${pergunta('Comprei dois XBee 3 iguais e eles não conversam. O que conferir primeiro?', 'O firmware dos dois. Se um estiver com Zigbee e o outro com 802.15.4 ou DigiMesh, não há configuração que resolva: grave o mesmo protocolo em ambos.')}`],

    camadas: ['Fundamentos', 'As camadas da rede', () => `
      <p>A rede é dividida em camadas, e cada uma resolve um problema. Faludi compara com um carro: os pneus cuidam do contato com o asfalto ou com a terra, e o resto do carro nem fica sabendo. ${R('faludi', 'p. 25')}</p>
      ${fig(`<svg viewBox="0 0 700 330" role="img" aria-label="Pilha Zigbee, de cima para baixo: aplicação, ZDO, APS, rede, MAC e física">
        ${caixa(150, 12, 260, 52, 'Aplicação', 'sensor, lâmpada, seu programa')}${caixa(420, 12, 130, 52, 'ZDO', 'gestão do nó')}
        ${caixa(150, 74, 400, 52, 'APS', 'perfis, clusters e endpoints')}${caixa(150, 136, 400, 52, 'Rede (NWK)', 'caminhos, endereços de 16 bits, segurança')}
        ${caixa(150, 210, 400, 52, 'MAC', 'entrega ao vizinho, confirmação, vez de falar')}${caixa(150, 272, 400, 52, 'Física (PHY)', '2,4 GHz, 16 canais, 250 kbps')}
        <path class="ln" d="M140 12H128V188H140M140 210H128V324H140"/><text class="c" x="68" y="97">Zigbee</text><text class="c m" x="68" y="115">a norma da rede</text><text class="c" x="64" y="264">802.15.4</text><text class="c m" x="64" y="282">a norma do rádio</text>
        ${SETA}${seta(600, 40, 600, 300)}<text class="c m" x="645" y="150">ao enviar,</text><text class="c m" x="645" y="167">o dado desce</text></svg>`,
        'Figura 1. A pilha Zigbee. As duas camadas de baixo vêm do IEEE 802.15.4 e as de cima, do Zigbee. Desenho próprio, a partir de ' + R('zb3', 'p. 74 e 75') + '.')}
      <h2>Perfil, cluster e endpoint</h2>
      <p>Esses três nomes aparecem na camada APS e importam quando o XBee precisa falar com produtos de outras marcas. ${R('zb3', 'p. 78 e 79')}</p>
      <ul><li><strong>Perfil</strong> diz o assunto geral, como automação residencial. O perfil próprio da Digi é o <code>C105</code>.</li>
      <li><strong>Cluster</strong> diz o tipo de mensagem: ligar e desligar, nível, cor.</li>
      <li><strong>Endpoint</strong> diz qual aplicação do nó recebe. Funciona como a porta em uma rede TCP/IP e vai de 1 a 240. O endpoint 0 é o ZDO, que responde perguntas sobre o próprio nó.</li></ul>
      <p>Entre módulos da Digi, você não precisa mexer em nada disso: o firmware preenche com os valores dela.</p>
      ${pergunta('Em qual camada mora o caminho da mensagem?', 'Na camada de rede (NWK), que é do Zigbee. A camada MAC só sabe entregar ao vizinho.')}`],

    papeis: ['Fundamentos', 'Papéis e topologias', () => `
      <p>Todo nó Zigbee tem um de três papéis. ${R('zb3', 'p. 75 e 76')} ${R('faludi', 'p. 26 e 27')}</p>
      ${tab(['Papel', 'O que faz', 'Pode dormir?', 'No XBee 3'], [
        ['Coordenador', 'Escolhe canal e PAN ID, cria a rede e autoriza as entradas. Só existe um por rede. Neste gateway, é o XBee da placa GongoMESH.', 'Não', '<code>CE=1</code>, <code>SM=0</code>'],
        ['Roteador', 'Mede, aciona e também repassa mensagens dos outros. Guarda as mensagens dos filhos que dormem.', 'Não', '<code>CE=0</code>, <code>SM=0</code>'],
        ['Nó final', 'Mede e aciona, mas não repassa. Fala só com o pai, que é um roteador ou o coordenador.', 'Sim', '<code>CE=0</code>, <code>SM</code> diferente de 0']])}
      <p>Na apostila do Rogercom, esses papéis aparecem como ZC, ZR e ZED. Lá também estão FFD, o aparelho completo, que pode ter qualquer papel, e RFD, o reduzido, que só pode ser nó final. ${R('rogercom')}</p>
      ${nota('<strong>Mudou no XBee 3:</strong> na Série 2 o papel vinha do firmware gravado (coordenador, roteador ou nó final). No XBee 3 o firmware é um só e o papel sai dos comandos <code>CE</code> e <code>SM</code>. ' + R('zb3', 'p. 76') + ' ' + R('faludi', 'p. 3'))}
      <h2>Desligue um roteador e veja o que acontece</h2>
      <p>O sensor E1 quer falar com o coordenador C. Comece na malha e desligue um roteador de cada vez. Depois repita na árvore.</p>
      <div class="tz-fig">${vivo('topo')}</div>
      <p>Na rede real a recuperação não é instantânea. O nó percebe que a entrega falhou, tenta de novo e só então procura outra rota. E o nó final que perde o pai precisa achar outro: ele desiste do pai antigo depois de três perguntas sem resposta. ${R('zb3', 'p. 92')}</p>
      ${pergunta('Tenho só um coordenador e dez sensores a pilha. Isso é uma malha?', 'Não, é uma estrela. Nó final não repassa mensagem. Para ter malha é preciso haver roteadores, que ficam sempre alimentados.')}`],

    enderecos: ['Fundamentos', 'Endereços e PAN ID', () => `
      <p>Cada rádio tem mais de um endereço, como uma pessoa tem CPF, apelido e ramal. ${R('faludi', 'p. 28 e 29')} ${R('zb3', 'p. 96')}</p>
      ${tab(['Endereço', 'Exemplo', 'Muda?', 'Comando'], [
        ['64 bits', '<code>0013A200 40000001</code>', 'Nunca. Vem gravado de fábrica, é único no mundo e, nos XBee, começa com <code>0013A2</code>.', '<code>SH</code> e <code>SL</code>'],
        ['16 bits', '<code>574A</code>', 'Sim. O nó recebe ao entrar na rede e pode receber outro se sair e voltar. O do coordenador é sempre <code>0000</code>.', '<code>MY</code>'],
        ['Nome', '<code>SENSOR1</code>', 'Quando você quiser. Nada impede dois nós com o mesmo nome.', '<code>NI</code>']])}
      ${nota('Cadastre sempre pelo endereço de 64 bits. É por isso que este gateway usa o IEEE de cada nó, e não o endereço curto. ' + irPara('dispositivos', 'Ver os nós da rede'))}
      <h2>Dois destinos especiais</h2>
      <ul><li><code>00000000 00000000</code> é o coordenador, qualquer que seja o número de série dele. É o valor de fábrica de <code>DH</code> e <code>DL</code> e faz as leituras chegarem ao gateway.</li>
      <li><code>00000000 0000FFFF</code> é a rede inteira (broadcast). Use pouco: cada mensagem dessas é repetida pelos roteadores.</li></ul>
      <h2>O PAN ID é o nome da rede</h2>
      <p>Duas redes Zigbee podem viver no mesmo prédio. O que separa uma da outra é o PAN ID, e ele também existe em dois tamanhos. ${R('zb3', 'p. 77')}</p>
      <ul><li><strong>64 bits</strong>, no comando <code>ID</code>. É o que você configura. Com <code>ID=0</code>, o coordenador sorteia um, e os outros nós entram em qualquer rede aberta.</li>
      <li><strong>16 bits</strong>, lido em <code>OI</code>. Quem escolhe é o coordenador, e ele pode trocar se houver conflito com a rede vizinha.</li></ul>
      <p>Na Série 1, com 802.15.4, a regra era outra: o PAN ID tinha só 16 bits e o endereço curto era escrito à mão em <code>MY</code>. ${R('s1')} Exemplos antigos que mandam configurar <code>MY</code> não valem para Zigbee.</p>
      ${pergunta('O endereço de 16 bits do meu nó mudou de um dia para o outro. É defeito?', 'Não. Ele saiu e entrou de novo na rede, por exemplo depois de faltar energia, e recebeu outro. O de 64 bits continua o mesmo.')}`],

    canais: ['Fundamentos', 'Canais e Wi-Fi', () => `
      <p>Em 2,4 GHz há 16 canais, numerados de 11 a 26. A rede inteira usa um só, escolhido pelo coordenador depois de medir a energia de cada canal permitido. ${R('zb3', 'p. 77 e 80')}</p>
      <p>O Wi-Fi ocupa a mesma faixa com canais bem mais largos. Clique nos canais para montar o <code>SC</code>, a máscara que diz onde o coordenador pode criar a rede.</p>
      <div class="tz-fig">${vivo('canais')}
        <div class="tz-controles" style="margin:14px 0 0"><button class="btn pequeno" data-tz-sc="32767">Todos, menos o 26</button><button class="btn pequeno" data-tz-sc="16912">Só 15, 20 e 25</button><button class="btn pequeno" data-tz-sc="65535">Todos</button></div>
        <figcaption>Figura 2. Canais Zigbee e os canais Wi-Fi 1, 6 e 11 com 22 MHz de largura. Desenho próprio, calculado pelas frequências centrais: 2405 + 5 × (canal − 11) MHz no Zigbee.</figcaption></div>
      <p>Os canais 15, 20 e 25 caem nos vãos entre os Wi-Fi 1, 6 e 11, e o 26 fica acima deles. Só que no 26 a norma dos Estados Unidos limita a potência, e o alcance cai. ${R('zb3', 'p. 77')} Meça o Wi-Fi do local antes de decidir, porque nem todo roteador usa 1, 6 ou 11.</p>
      ${nota('<strong>Cuidado com o hexadecimal.</strong> O comando <code>CH</code> responde em hexadecimal. <code>CH=16</code> é o canal 22, e não o 16. O canal 16 aparece como <code>10</code>.')}
      <p>Mudar o <code>SC</code> do coordenador para uma máscara sem o canal atual derruba a rede: ele sai e cria outra. Os nós que não tiverem o canal novo no <code>SC</code> deles ficam de fora. ${R('zb3', 'p. 83')}</p>
      ${pergunta('O coordenador tem SC=7FFF e o nó tem SC=1FFE, o padrão da Série 2. Eles sempre se encontram?', 'Nem sempre. 1FFE cobre só os canais 12 a 23. Se o coordenador escolher o 11, o 24 ou o 25, esse nó nunca acha a rede. Use a mesma máscara em todos.')}`],

    formacao: ['A rede funcionando', 'Como a rede nasce', () => `
      <p>Antes de qualquer leitura, o coordenador cria a rede e cada nó pede para entrar. ${R('zb3', 'p. 80 a 92')}</p>
      ${fig(`<svg viewBox="0 0 700 372" role="img" aria-label="Sequência: o coordenador mede os canais e cria a rede; o nó pergunta quem está aí; o coordenador responde com o farol; o nó pede para entrar e recebe o endereço de 16 bits">
        ${SETA}<circle class="coord" cx="180" cy="34" r="24"/><text class="c no" x="180" y="39">C</text><text class="c" x="180" y="78">Coordenador</text><circle class="rot" cx="520" cy="34" r="24"/><text class="c no" x="520" y="39">N</text><text class="c" x="520" y="78">Nó que quer entrar</text>
        <path class="ln pont" d="M180 90V360M520 90V360"/>
        ${caixa(20, 98, 320, 34, '1. Mede os canais e procura redes vizinhas')}${caixa(20, 140, 320, 34, '2. Escolhe canal e PAN ID, e abre a entrada')}
        ${seta(510, 206, 190, 206)}<text class="c" x="350" y="198">3. "Há alguma rede aqui?"</text><text class="c m" x="350" y="222">beacon request, um canal por vez</text>
        ${seta(190, 254, 510, 254)}<text class="c" x="350" y="246">4. "Sim, esta, e está aberta"</text><text class="c m" x="350" y="270">beacon, com o PAN ID</text>
        ${seta(510, 302, 190, 302)}<text class="c" x="350" y="294">5. "Posso entrar?"</text><text class="c m" x="350" y="318">association request</text>
        ${seta(190, 350, 510, 350)}<text class="c" x="350" y="342">6. "Pode. Seu endereço é 574A"</text><text class="c m" x="350" y="366">association response</text></svg>`,
        'Figura 3. A criação da rede e a entrada de um nó. Um roteador que já entrou também pode responder e receber o novato. Desenho próprio, a partir de ' + R('zb3', 'p. 80, 85 e 90') + '.')}
      <h2>A porta de entrada: NJ</h2>
      <p>O comando <code>NJ</code> diz por quantos segundos a rede aceita gente nova. No XBee 3 o padrão é <code>FE</code>, 254 segundos. Depois disso a rede fecha, e um nó novo recebe o código 23. Para abrir de novo, aperte duas vezes o botão de comissionamento ou envie <code>CB2</code>. ${R('zb3', 'p. 82 e 178')}</p>
      ${nota('<strong>NJ=FF deixa a rede aberta para sempre.</strong> É prático na bancada, mas fica fora do padrão Zigbee 3.0, e qualquer um pode entrar. Em campo, feche. ' + R('zb3', 'p. 82 e 124'))}
      <h2>O nó não entra. O que o AI diz?</h2>
      <p>O comando <code>AI</code> guarda o resultado da última tentativa. ${R('zb3', 'p. 183')}</p>
      ${tab(['AI', 'Significa', 'O que fazer'], [
        ['<code>00</code>', 'Entrou, ou criou a rede.', 'Nada.'],
        ['<code>21</code>', 'Não ouviu nenhuma rede.', 'Conferir se o coordenador está ligado, a distância e o <code>SC</code>.'],
        ['<code>22</code>', 'Ouviu redes, mas nenhuma serve.', 'Conferir o <code>ID</code> e o <code>SC</code>. O <code>ZS</code> também precisa ser igual em todos.'],
        ['<code>23</code>', 'Achou a rede, mas ela está fechada.', 'Abrir a entrada com <code>CB2</code>.'],
        ['<code>AF</code>', 'A rede exige uma chave.', 'Conferir <code>EE</code> e <code>KY</code>.'],
        ['<code>FF</code>', 'Ainda está iniciando.', 'Esperar alguns segundos.']])}
      <p>Mudou <code>ID</code>, <code>SC</code>, <code>ZS</code> ou a segurança? O nó sai da rede e tenta de novo com os valores novos. Grave com <code>WR</code>, senão tudo volta ao que era na próxima queda de energia. ${R('zb3', 'p. 88 e 89')}</p>
      ${pergunta('Por que a rede some se eu trocar o módulo do coordenador por outro novo?', 'O módulo novo cria outra rede, com outro PAN ID de 16 bits. Em rede sem segurança dá para copiar OP, OI, CH e ZS do antigo para ID, II, SC e ZS do novo, com o antigo desligado. Com segurança ligada, esse atalho não serve.')}`],

    rotas: ['A rede funcionando', 'Rotas e confirmações', () => `
      <p>Quando o destino está longe, a mensagem viaja aos saltos. O Zigbee tem três formas de achar o caminho. ${R('zb3', 'p. 103')}</p>
      ${tab(['Método', 'Como funciona', 'Quando usar'], [
        ['Malha AODV', 'Quem quer enviar pergunta pela rede: "alguém sabe chegar em X?". A resposta volta pelo melhor caminho, e cada nó guarda só o próximo salto.', 'Redes de até uns 40 nós.'],
        ['Muitos para um', 'O gateway envia um aviso, e todos aprendem o caminho até ele de uma vez.', 'Muitos sensores enviando para um gateway só.'],
        ['Rota na origem', 'A mensagem já leva a lista completa dos saltos.', 'Redes com mais de 40 nós.']])}
      ${fig(`<svg viewBox="0 0 700 226" role="img" aria-label="A pergunta de rota se espalha por todos os roteadores e a resposta volta por um só caminho">
        ${SETA}<text x="20" y="20">A pergunta se espalha</text><text x="372" y="20">A resposta volta por um caminho</text>
        ${[0, 352].map((d) => `<path class="ln" d="M${50 + d} 120L${150 + d} 65L${240 + d} 65L${310 + d} 120M${50 + d} 120L${150 + d} 180L${240 + d} 180L${310 + d} 120M${150 + d} 65L${240 + d} 180"/>`).join('')}
        <path class="via" d="M662 120L592 65L502 65L402 120"/>
        <text class="c m" x="86" y="78">?</text><text class="c m" x="86" y="164">?</text><text class="c m" x="195" y="56">?</text><text class="c m" x="195" y="197">?</text><text class="c m" x="290" y="84">?</text><text class="c m" x="290" y="162">?</text>
        ${[0, 352].map((d) => [['A', 50, 120], ['R1', 150, 65], ['R2', 240, 65], ['R3', 150, 180], ['R4', 240, 180], ['B', 310, 120]].map(([n, x, y]) => `<circle class="${n === 'B' ? 'coord' : 'rot'}" cx="${x + d}" cy="${y}" r="19"/><text class="c no" x="${x + d}" y="${y + 5}">${n}</text>`).join('')).join('')}</svg>`,
        'Figura 4. Descoberta de rota: A procura B, todos repassam a pergunta, e B responde pelo caminho de menor custo. Desenho próprio, a partir de ' + R('zb3', 'p. 105 e 106') + '.')}
      <h2>Duas confirmações diferentes</h2>
      <ul><li><strong>Do vizinho (MAC):</strong> cada salto é confirmado. Sem resposta, o rádio repete até quatro vezes.</li>
      <li><strong>Do destino (APS):</strong> quem enviou espera a confirmação do destino final. Sem ela, repete até duas vezes.</li></ul>
      <p>Por isso o frame <code>8B</code>, com o resultado do envio, vale mais que "eu mandei". O código <code>00</code> quer dizer que o destino confirmou. Em broadcast ninguém confirma, e o resultado é sempre <code>00</code>. ${R('zb3', 'p. 106 e 285')}</p>
      ${nota('<strong>Link que só funciona para um lado.</strong> Um módulo PRO alcança longe, mas pode não ouvir a resposta de um módulo comum. Os roteadores trocam avisos periódicos para medir os dois sentidos e evitar esse caminho. ' + R('zb3', 'p. 103 e 104'))}
      <h2>Quanto cabe em uma mensagem</h2>
      <p>No XBee 3 em modo API, até 255 bytes para um destino e 84 bytes em broadcast. O módulo divide a mensagem grande em até cinco pedaços e remonta no destino. ${R('zb3', 'p. 112')}</p>
      ${pergunta('Recebi 8B com entrega 21. O que houve?', 'O destino final não confirmou. Ele pode estar desligado, fora do alcance ou dormindo por mais tempo do que a mensagem espera.')}`],

    sono: ['A rede funcionando', 'Nós que dormem', () => `
      <p>Um XBee 3 comum gasta cerca de 17 mA ouvindo, 40 mA transmitindo em potência máxima e 2 µA dormindo. ${R('hw3', 'p. 13')} Quem decide a vida da pilha é o tempo acordado.</p>
      ${fig(`<svg viewBox="0 0 700 196" role="img" aria-label="Linha do tempo: o nó dorme, acorda, pergunta ao pai se há mensagem, recebe e volta a dormir">
        ${SETA}<text x="14" y="52">Nó final</text><text x="14" y="152">Pai</text>
        <path class="ln" style="stroke:var(--marca);stroke-width:2.5" d="M90 66H200V30H310V66H510V30H570V66H680"/><path class="ln" d="M90 156H680"/>
        <text class="c m" x="145" y="58">dorme (SP)</text><text class="c m" x="255" y="22">acordado (ST)</text><text class="c m" x="410" y="58">dorme</text><text class="c m" x="540" y="22">acordado</text>
        ${seta(212, 70, 212, 150)}<text class="m" x="120" y="102">"Tem algo</text><text class="m" x="120" y="118">para mim?"</text>
        ${seta(262, 150, 262, 70)}<text class="m" x="272" y="112">"Tenho, tome"</text>
        ${seta(430, 190, 430, 162)}<text class="m" x="312" y="184">chega um comando</text><text class="m" x="440" y="146">o pai guarda</text>${seta(545, 150, 545, 70)}<text class="m" x="555" y="112">entrega</text></svg>`,
        'Figura 5. O pai guarda as mensagens enquanto o filho dorme. Acordado, o filho pergunta a cada 100 ms. Desenho próprio, a partir de ' + R('zb3', 'p. 149 e 154') + '.')}
      ${tab(['Comando', 'O que define', 'Faixa no XBee 3'], [
        ['<code>SM</code>', 'O modo: 0 não dorme, 1 dorme pelo pino, 4 dorme por ciclo, 5 por ciclo e acorda pelo pino, 6 controlado por MicroPython.', '0, 1, 4, 5, 6'],
        ['<code>SP</code>', 'O tempo de cada período, em unidades de 10 ms.', '<code>20</code> a <code>AF0</code> (0,32 a 28 s)'],
        ['<code>SN</code>', 'Quantos períodos juntar no sono estendido.', '<code>1</code> a <code>FFFF</code>'],
        ['<code>ST</code>', 'Quanto tempo fica acordado depois de receber algo, em ms.', '<code>1</code> a <code>FFFF</code>'],
        ['<code>SO</code>', 'Opções: 2 fica acordado o <code>ST</code> inteiro, 4 liga o sono estendido.', 'soma dos bits']])}
      <p>${R('zb3', 'p. 157 a 159 e 210')}</p>
      <h2>Calcule os comandos</h2>
      <div class="card"><div class="tz-controles"><label class="campo">Acordar a cada (segundos)<input type="number" min="1" max="604800" data-tz-intervalo value="${E.intervalo}"></label>${[10, 60, 300, 3600].map((s) => `<button class="btn" data-tz-seg="${s}">${s < 60 ? s + ' s' : s < 3600 ? s / 60 + ' min' : '1 h'}</button>`).join('')}</div>${vivo('sono')}</div>
      ${nota('Ajuste o <code>SP</code> do coordenador e dos roteadores para o maior <code>SP</code> dos nós que dormem. É ele que diz por quanto tempo o pai guarda as mensagens. ' + R('zb3', 'p. 159'))}
      <p>Um texto da própria Digi usa <code>SP=1770</code> para dormir 60 segundos. Esse valor serve para outros XBee, mas passa do limite de <code>AF0</code> do Zigbee. Aqui, 60 segundos pedem <code>SP</code> e <code>SN</code> juntos. ${R('mascara')} ${R('zb3', 'p. 158')}</p>
      ${pergunta('Coloquei um botão com IC em um nó que dorme e alguns apertos se perdem. Por quê?', 'A detecção de mudança só funciona com o nó acordado. Se o botão for apertado e solto durante o sono, ninguém vê. Use um nó sempre alimentado, ou o SM=5 com o botão ligado ao pino que acorda o módulo.')}`],

    seguranca: ['A rede funcionando', 'Segurança', () => `
      <p>De fábrica, o XBee 3 cria uma rede <strong>sem criptografia</strong>. A Digi avisa que isso serve para desenvolver, e não para o produto instalado. ${R('zb3', 'p. 122')} Com o gateway ligado à internet, uma rede de rádio aberta vira porta de entrada.</p>
      <h2>Duas chaves, duas funções</h2>
      ${tab(['Chave', 'Para que serve', 'Comando'], [
        ['Chave de rede', 'Cifra tudo o que passa no ar. É a mesma em todos os nós.', '<code>NK</code>, só no coordenador. Deixe em 0 para ele sortear.'],
        ['Chave de link', 'Protege a entrega da chave de rede a quem está entrando.', '<code>KY</code>, igual em todos os nós.']])}
      <p>As duas usam AES de 128 bits. No modelo com central de confiança, o coordenador guarda as chaves e decide quem entra. ${R('zb3', 'p. 122 a 124')}</p>
      <h2>Receita para uma rede protegida</h2>
      ${tab(['Comando', 'Coordenador', 'Demais nós', 'Motivo'], [
        ['<code>EE</code>', '1', '1', 'Liga a criptografia.'],
        ['<code>EO</code>', '2', '2', 'Usa o coordenador como central de confiança.'],
        ['<code>KY</code>', 'uma chave sua', 'a mesma chave', 'Só entra quem a conhece.'],
        ['<code>NK</code>', '0', 'não se aplica', 'Chave de rede sorteada, que ninguém lê.'],
        ['<code>NJ</code>', '0, ou menos que FF', '0', 'Fecha a entrada. Abra com <code>CB2</code> só ao instalar.']])}
      <p>${R('zb3', 'p. 125 a 127')}</p>
      ${nota('<strong>Planeje antes de aplicar.</strong> Mudar a segurança derruba a rede inteira até todos os nós terem a mesma configuração. Comece pelos nós mais distantes e deixe o coordenador por último. Módulos S2 e S2B têm limitações em rede com central de confiança: teste um antes. ' + R('migra'))}
      <h2>O que o Zigbee 3.0 trouxe</h2>
      <p>Cada módulo sai de fábrica com um <strong>código de instalação</strong>, lido em <code>I?</code>. Quem instala informa esse código ao coordenador, por fora do rádio, e a chave de entrada passa a ser única para aquele nó. É a forma mais segura de entrar na rede. ${R('zb3', 'p. 123')}</p>
      ${pergunta('Posso anotar o KY lendo de um módulo já configurado?', 'Não. O KY só aceita gravação, e o módulo não o mostra. Guarde a chave em lugar seguro quando criar a rede.')}`],

    modulos: ['Módulos da Digi', 'Da Série 1 ao XBee 3', () => `
      <p>Na versão com pinos, os módulos são parecidos por fora e usam o mesmo encaixe de 20 pinos, mas mudaram muito por dentro. Saber qual você tem evita horas de teste. ${R('faludi', 'p. 3')} ${R('hw3', 'p. 9 a 14')} ${R('s1', 'p. 5')}</p>
      ${tab(['', 'Série 1', 'Série 2 (S2, S2B, S2C)', 'XBee 3'], [
        ['Protocolo', '802.15.4 ou DigiMesh', 'Zigbee (ZNet 2.5, depois ZB). O S2C também aceita os outros', 'Zigbee, 802.15.4 ou DigiMesh, à escolha'],
        ['Fala Zigbee?', 'Não', 'Sim', 'Sim, Zigbee 3.0'],
        ['Papel na rede', 'Um firmware só', 'Na S2, um firmware por papel', 'Um firmware só, papel em <code>CE</code> e <code>SM</code>'],
        ['Entradas analógicas', 'Até 7, referência no pino VREF', '4, de 0 a 1,2 V', '4, de 0 a 1,25 V, 2,5 V ou VCC, pelo <code>AV</code>'],
        ['Saída PWM', '2', 'Nenhuma na S2', '2'],
        ['Programa no módulo', 'Não', 'Só na versão programável', 'MicroPython'],
        ['Bluetooth', 'Não', 'Não', 'Sim, para configurar pelo celular'],
        ['Potência, comum e PRO', '1 mW e 63 mW', 'varia com a versão', '6,3 mW e 79 mW'],
        ['Consumo dormindo', 'menos de 10 µA', 'varia com a versão', '2 µA']])}
      ${nota('<strong>Série 1 e Série 2 não conversam entre si.</strong> O encaixe é igual, mas o protocolo é outro. ' + R('faludi', 'p. 3') + ' Já o XBee 3 com firmware 802.15.4 fala com a Série 1. ' + R('m802', 'p. 13'))}
      <h2>Do S2C para o XBee 3: o que conferir</h2>
      <p>O XBee 3 encaixa no lugar do S2C, mas quatro detalhes mudam. ${R('migra')}</p>
      <ul><li><strong>Leitura analógica:</strong> a referência de fábrica passou de 1,2 V para 1,25 V. A mesma tensão dá uma contagem uns 4% menor. Quem usa a fórmula antiga lê errado.</li>
      <li><strong>Entrada na rede:</strong> <code>NJ</code> fecha depois de 254 segundos.</li>
      <li><strong>Segurança:</strong> o padrão de <code>EO</code> agora é central de confiança.</li>
      <li><strong>Sono pelo pino:</strong> só funciona com <code>D8=1</code>.</li></ul>
      <p>Este gateway lê o <code>AV</code> de cada nó e corrige a conta sozinho.</p>
      <h2>Zigbee ou DigiMesh?</h2>
      <p>O DigiMesh é a malha própria da Digi. Todos os nós são iguais, não há coordenador nem pai e filho, e a rede inteira pode dormir e acordar junto. Em troca, só fala com módulos da Digi. O Zigbee é padrão aberto, conversa com outras marcas e é o que este gateway usa. ${R('dm', 'p. 91 e 106')}</p>
      <h2>Formatos e antenas</h2>
      <p>O XBee 3 existe com pinos (o que encaixa na BEESP MF), para solda em superfície e na versão micro. A antena pode ser impressa na placa, de chip ou por conector U.FL ou RPSMA. ${R('hw3', 'p. 9')} Dentro de caixa metálica, use conector e antena externa.</p>
      ${pergunta('Tenho módulos S2 funcionando. Preciso trocar tudo por XBee 3?', 'Não de uma vez. Eles convivem na mesma rede Zigbee. O manual manda ligar o bit 4 do C8 nos XBee 3 quando a rede for mista, para o cálculo das rotas não dar preferência aos módulos antigos. ' + R('zb3', 'p. 181'))}`],

    modos: ['Módulos da Digi', 'Modo transparente e API', () => `
      <p>O XBee conversa com o Raspberry, o Arduino ou o PC pela serial. O comando <code>AP</code> escolhe o jeito. ${R('zb3', 'p. 68 e 200')}</p>
      ${tab(['AP', 'Modo', 'Como é'], [
        ['0', 'Transparente', 'O que entra na serial sai no rádio. Parece um cabo sem fio. Para configurar, digite <code>+++</code>, espere <code>OK</code> e envie comandos como <code>ATID</code>.'],
        ['1', 'API', 'Tudo vai em pacotes, os frames. Cada um diz o tipo, quem enviou e se está íntegro.'],
        ['2', 'API com escape', 'Igual ao 1, mas protege os bytes especiais <code>7E</code>, <code>7D</code>, <code>11</code> e <code>13</code>.'],
        ['4', 'MicroPython', 'A serial vira o terminal do Python. Só no XBee 3.']])}
      <h2>Por que o gateway usa API</h2>
      <p>No modo transparente, o texto "24,5" chega sem dizer de qual sensor veio. Na API, o frame traz o endereço de quem enviou. Ela também permite configurar um nó à distância, saber se a mensagem foi entregue e receber leituras de pinos, que só saem na serial de quem está em modo API. ${R('univasf', 'p. 16')} ${R('zb3', 'p. 168')}</p>
      ${nota('Só o coordenador precisa estar em API. Os nós de sensores podem ficar em qualquer modo e, mesmo assim, enviam leituras e aceitam comandos remotos. ' + R('mascara'))}
      <h2>O escape do AP=2</h2>
      <p>Para mandar um byte especial, o módulo coloca <code>7D</code> na frente e troca o byte por ele mesmo XOR <code>20</code>. Assim, <code>13</code> vira <code>7D 33</code>. O tamanho e o checksum continuam calculados com os bytes originais. A Digi recomenda o <code>AP=1</code> para a maioria dos casos. ${R('zb3', 'p. 235 a 237')}</p>
      ${pergunta('Em AP=1, digitei +++ e nada aconteceu. O módulo travou?', 'Provavelmente não. No firmware usado neste gateway, o +++ é ignorado em modo API. Configure por frames, como faz a tela Configurar XBee.')}`],

    frame: ['O frame por dentro', 'Leia um frame byte a byte', () => `
      <p>Um frame é um envelope. Tem um aviso de início, o tamanho, o conteúdo e uma conferência no fim. Faludi chega a essa estrutura passo a passo, a partir do problema de separar um número do outro. ${R('faludi', 'p. 114 a 118')}</p>
      ${fig(`<svg viewBox="0 0 700 106" role="img" aria-label="Estrutura: início 7E, tamanho em 2 bytes, tipo, dados e checksum">
        ${caixa(6, 12, 84, 52, '7E', 'início')}${caixa(98, 12, 110, 52, '2 bytes', 'tamanho')}${caixa(216, 12, 100, 52, '1 byte', 'tipo')}${caixa(324, 12, 260, 52, 'depende do tipo', 'conteúdo')}${caixa(592, 12, 102, 52, '1 byte', 'checksum')}
        <path class="ln" d="M216 74V84H584V74"/><text class="c m" x="400" y="101">o tamanho e o checksum contam só esta parte</text></svg>`,
        'Figura 6. A estrutura de todo frame de API. Desenho próprio, a partir de ' + R('zb3', 'p. 235') + '.')}
      <h2>Abra um frame</h2>
      <p>Escolha um exemplo ou cole um frame copiado do Console ou do Terminal deste painel. Clique em um grupo de bytes para achar a linha dele. Troque um dígito e veja o checksum acusar.</p>
      <div class="card"><div class="tz-controles"><label class="campo" style="flex:1 1 260px">Exemplo<select data-tz-exemplo style="width:100%"><option value="">Frame digitado</option>${EX.map(([n, b], i) => `<option value="${i}" ${emHex(b) === E.frame ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <label class="campo">Frame em hexadecimal<textarea class="tz-frame-in" data-tz-frame spellcheck="false" autocomplete="off">${esc(E.frame)}</textarea></label>${vivo('frame')}</div>
      <p>Os dois primeiros exemplos são da Digi e estão explicados no material de máscaras. O segundo foi corrigido: lá o checksum aparece como <code>BB</code>, mas a soma dá <code>BA</code>. ${R('mascara')} O treinamento da Albacore traz outros, também em português. ${R('albacore')}</p>
      <h2>Como se calcula o checksum</h2>
      <ol><li>Some todos os bytes do tipo em diante. Deixe de fora o <code>7E</code> e o tamanho.</li><li>Fique só com os dois últimos dígitos hexadecimais da soma.</li><li>Subtraia de <code>FF</code>.</li></ol>
      <p>Para a pesquisa de nós: 08 + 01 + 4E + 44 = 9B, e FF − 9B = <code>64</code>. O manual de laboratório de Titus dedica um apêndice a essa conta. ${R('titus', 'apêndice B')} ${R('zb3', 'p. 237')}</p>
      <h2>Os tipos que você mais vai ver</h2>
      ${tab(['Você envia', 'O XBee responde ou avisa'], [
        ['<code>08</code> comando AT local', '<code>88</code> resposta do comando'], ['<code>17</code> comando AT em outro nó', '<code>97</code> resposta do outro nó'], ['<code>10</code> dados para um nó', '<code>8B</code> se foi entregue'],
        ['', '<code>90</code> dados que chegaram'], ['', '<code>92</code> leitura de pinos que chegou'], ['', '<code>95</code> um nó se apresentou'], ['', '<code>8A</code> mudança no próprio módulo']])}
      ${nota('Em exemplos da Série 1 as leituras chegam em frames <code>82</code> ou <code>83</code>, com outra ordem de bits. Não use a tabela deles para ler um <code>92</code>. ' + R('mascara'))}
      ${pergunta('Os bytes 4E 44 aparecem no meio do frame de pesquisa. O que são?', 'As letras N e D em ASCII, do comando ND, que pesquisa os nós da rede. Todo comando AT viaja assim, com uma letra por byte.')}`],

    mascaras: ['O frame por dentro', 'Máscaras de bits', () => `
      <p>Como dizer, em só dois bytes, quais de 15 pinos estão em uso? Dando um bit a cada pino. O bit 0 é o DIO0, o bit 1 é o DIO1, e assim por diante. Bit em 1 quer dizer "este sim". Isso é uma máscara de bits, ou bitfield. ${R('mascara')} ${R('zb3', 'p. 169 e 170')}</p>
      <h2>Do bit ao hexadecimal</h2>
      <p>Cada dígito hexadecimal vale quatro bits, com pesos 8, 4, 2 e 1. Para vigiar DIO3 e DIO5:</p>
      ${fig(`<svg viewBox="0 0 700 176" role="img" aria-label="Bits 0010 1000, pesos 8 4 2 1 em cada metade: 2 e 8, resultado 0x28">
        ${[0, 0, 1, 0, 1, 0, 0, 0].map((v, k) => { const x = 80 + k * 66 + (k > 3 ? 24 : 0), i = 7 - k; return `<text class="c m" x="${x + 28}" y="16">DIO${i}</text><rect class="cx" ${v ? 'style="fill:var(--azul)"' : ''} x="${x}" y="24" width="56" height="44" rx="6"/><text class="c" ${v ? 'style="fill:#04202e;font-weight:700;font-size:20px"' : 'style="font-size:20px"'} x="${x + 28}" y="53">${v}</text><text class="c m" x="${x + 28}" y="86">${[8, 4, 2, 1][k % 4]}</text>`; }).join('')}
        <text class="m" x="14" y="86">pesos</text><path class="ln" d="M80 96V104H334V96M368 96V104H622V96"/><text class="c" x="207" y="126">só o peso 2</text><text class="c" x="495" y="126">só o peso 8</text><text class="c" style="font-size:22px;font-weight:700" x="207" y="156">2</text><text class="c" style="font-size:22px;font-weight:700" x="495" y="156">8</text><text class="c" style="font-size:22px;font-weight:700" x="351" y="156">0x28</text></svg>`,
        'Figura 7. A máscara dos pinos DIO3 e DIO5. Desenho próprio, com o exemplo de ' + R('mascara') + '.')}
      ${nota('<strong>Correção ao material original.</strong> Nesse exemplo o texto da Digi escreve <code>IC=0x40</code>, mas mostra o binário 0010 1000. O valor certo é <code>0x28</code>. Com <code>0x40</code>, o módulo vigiaria o DIO6.')}
      <h2>Monte a sua máscara</h2>
      <p>Clique nos bits. Os nomes PB-1 a PB-4 e os sensores são os da placa BEESP MF. ${R('beesp')}</p>
      <div class="card">${vivo('bits')}</div>
      <ul><li><strong>IC</strong>: pinos que fazem o nó avisar assim que mudam. O exemplo do Rogercom vigia nove entradas de uma vez. ${R('rogercom')}</li>
      <li><strong>Canais digitais e analógicos</strong>: vêm dentro do frame <code>92</code> e dizem o que há na leitura.</li>
      <li><strong>PR</strong>: resistores internos dos pinos. <strong>A ordem dos bits é outra</strong>: o bit 0 é o DIO4, e não o DIO0. Copiar o valor do <code>IC</code> para o <code>PR</code> liga os resistores errados. Mantenha sempre o bit 7 em 1: ele é o pino DIN, e solto ele pode jogar o módulo em modo de comando ao acordar. ${R('zb3', 'p. 220 e 221')} ${R('mascara')}</li></ul>
      <h2>Lendo a leitura digital</h2>
      <p>O frame traz duas máscaras iguais no formato. A primeira diz quais pinos olhar, e a segunda, como cada um está. Com máscara <code>0018</code> e leitura <code>0010</code>, só valem DIO3 e DIO4: DIO4 está em nível alto e DIO3, em nível baixo. Os zeros dos outros pinos não querem dizer nada. ${R('mascara')}</p>
      ${pergunta('A máscara analógica veio 0E. Quantos bytes de leitura analógica vêm depois, e de quais canais?', '0E é 1110: AD1, AD2 e AD3. São três canais com 2 bytes cada, 6 bytes, nesta ordem. O AD0 não aparece, então o primeiro valor é do AD1.')}`],

    entradas: ['O frame por dentro', 'Sensores, botões e saídas', () => `
      <p>Um XBee lê sensores e aciona cargas sem microcontrolador. Cada pino tem um comando com o seu nome, e o número diz a função. ${R('zb3', 'p. 167')} ${R('faludi', 'cap. 4')}</p>
      ${tab(['Valor', 'Função', 'Na BEESP MF'], [['<code>0</code>', 'Desligado', ''], ['<code>2</code>', 'Entrada analógica em D0 a D3, ou PWM em P0 e P1', 'Potenciômetros, luz e temperatura'], ['<code>3</code>', 'Entrada digital', 'Botões PB-1 a PB-4'], ['<code>4</code>', 'Saída em nível baixo', 'LED ou relé desligado'], ['<code>5</code>', 'Saída em nível alto', 'LED ou relé ligado']])}
      <h2>Três formas de receber uma leitura</h2>
      ${tab(['Comando', 'Quando o nó envia', 'Bom para'], [
        ['<code>IR</code>', 'De tempos em tempos. Em milissegundos, de <code>32</code> (50 ms) a <code>FFFF</code>. Zero desliga.', 'Temperatura, umidade, nível'],
        ['<code>IC</code>', 'Na hora em que um pino digital muda.', 'Botões, portas, alarmes'],
        ['<code>IS</code>', 'Quando alguém pede.', 'Teste e leitura sob demanda']])}
      <p>As três podem ser usadas juntas. As leituras de <code>IR</code> e <code>IC</code> vão para o endereço em <code>DH</code> e <code>DL</code>. ${R('zb3', 'p. 168 a 173 e 223')}</p>
      <p>${irPara('config', 'Pinos da BEESP MF')} ${irPara('xbee', 'Configurar XBee')} ${irPara('entrada', 'Ver os botões')} ${irPara('saida', 'Acionar as saídas')}</p>
      <h2>Da contagem à tensão</h2>
      <p>O conversor tem 10 bits. Ele divide a referência em 1023 degraus e devolve a contagem. A referência depende do módulo, e trocar uma pela outra é o erro mais comum. ${R('zb3', 'p. 168')} ${R('mascara')}</p>
      <div class="card"><div class="tz-controles"><label class="campo">Referência<select data-tz-vref>${[[1200, 'Série 2: 1,2 V'], [1250, 'XBee 3, AV=0: 1,25 V'], [2500, 'XBee 3, AV=1: 2,5 V'], [3300, 'XBee 3, AV=2: VCC de 3,3 V']].map(([v, n]) => `<option value="${v}" ${v === E.vref ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <label class="campo">Contagem lida, de 0 a 1023<input type="range" min="0" max="1023" value="${E.adc}" data-tz-adc></label>${vivo('adc')}</div>
      ${nota('<strong>Não passe da tensão do módulo em nenhum pino.</strong> Acima da referência a leitura fica presa em 1023. Acima da alimentação o módulo pode queimar. Se o sensor entrega até 3,3 V, use um divisor de tensão. ' + R('mascara') + ' ' + R('faludi', 'cap. 4'))}
      <p>${irPara('analogica', 'Ver a leitura analógica ao vivo')}</p>
      <h2>PWM</h2>
      <p>P0 e P1 geram PWM no XBee 3, com <code>M0</code> e <code>M1</code> de 0 a <code>3FF</code>. O valor <code>1FF</code> dá 50%. Serve para brilho de LED, mas não para relé. ${R('zb3', 'p. 222')} O roteiro da RnDWarehouse mostra o mesmo controle à distância na Série 1. ${R('rnd')}</p>
      ${pergunta('Troquei um S2C por um XBee 3 e a temperatura caiu uns 2 ou 3 graus. O sensor estragou?', 'Não. Com a referência de 1,25 V a contagem sai menor. Se o programa ainda multiplicar por 1200, o resultado fica baixo. Use 1250 na conta.')}`],

    micropython: ['XBee na era do IoT', 'MicroPython no XBee 3', () => `
      <p>O XBee 3 roda um programa em Python dentro do próprio módulo. O nó pode filtrar, converter e decidir antes de gastar rádio, sem Arduino ao lado. ${R('zb3', 'p. 26')} ${R('mpy')}</p>
      <h2>Primeiro contato</h2>
      <ol><li>No XCTU, ponha <code>AP=4</code> e <code>BD=7</code> (115200).</li><li>Abra o MicroPython Terminal, no menu Tools.</li><li>No sinal <code>&gt;&gt;&gt;</code>, digite <code>print("Olá")</code>.</li></ol>
      <h2>Um sensor que envia a cada minuto</h2>
      <div class="tz-codigo" tabindex="0" role="region" aria-label="Exemplo de código">${esc(`import time
import xbee
from machine import ADC

xbee.atcmd("AV", 0)            # referência de 1,25 V
sensor = ADC("D3")             # TMP36 na BEESP MF

while True:
    mv = sensor.read() * 1250 / 4095      # aqui são 12 bits
    graus = int((mv - 500) / 10)
    try:
        xbee.transmit(xbee.ADDR_COORDINATOR, "T=%d" % graus)
    except OSError:
        print("sem rede, tento na próxima")
    time.sleep(60)`)}</div>
      <p>Exemplo próprio, montado com as funções do guia da Digi. Teste em um nó de bancada antes de levar a campo. ${R('mpy', 'p. 82, 83 e 110')} Neste gateway, o texto chega em um frame <code>90</code>.</p>
      ${nota('<strong>Atenção à conta:</strong> dentro do MicroPython o conversor tem 12 bits, de 0 a 4095. No frame <code>92</code> são 10 bits, de 0 a 1023. ' + R('mpy', 'p. 82'))}
      <h2>Ligar sozinho</h2>
      <p>Salve o programa como <code>main.py</code> no módulo e use <code>PS=1</code> para ele rodar ao ligar. ${R('mpy')} ${R('zb3', 'p. 204')}</p>
      <h2>Dormir pelo programa</h2>
      <p>Com <code>SM=6</code>, o programa decide quando dormir: <code>xbee.XBee().sleep_now(60000)</code> dorme um minuto. ${R('mpy', 'p. 53')}</p>
      <h2>Onde não usar</h2>
      <ul><li><strong>No coordenador deste gateway.</strong> Ele precisa ficar em modo API. Além disso, o MicroPython guarda só 4 mensagens recebidas por vez. ${R('zb3', 'p. 29')}</li><li><strong>Quando o <code>IR</code> resolve.</strong> Enviar uma leitura simples a cada minuto não pede programa.</li></ul>
      ${pergunta('Preciso avisar só quando a temperatura passar de 30 °C. IC resolve?', 'Não, o IC só vê mudança em pino digital. Este é um bom caso para MicroPython: leia sempre e transmita só quando passar do limite.')}`],

    iot: ['XBee na era do IoT', 'Do rádio à nuvem', () => `
      <p>O livro do Faludi e a apostila do Rogercom são de uma época em que o destino da leitura era um PC. Hoje ela segue até a nuvem. O rádio é o mesmo, e o que mudou foi o que vem depois dele.</p>
      ${fig(`<svg viewBox="0 0 700 150" role="img" aria-label="Sensor, roteador, coordenador, gateway GongoMESH e plataforma SiriNEO Things">
        ${SETA}${caixa(6, 34, 104, 56, 'Sensor', 'nó final')}${caixa(142, 34, 104, 56, 'Roteador', 'repassa')}${caixa(278, 34, 116, 56, 'Coordenador', 'XBee do HAT')}${caixa(426, 34, 116, 56, 'Gateway', 'GongoMESH')}${caixa(574, 34, 120, 56, 'SiriNEO Things', 'plataforma')}
        ${seta(112, 62, 140, 62)}${seta(248, 62, 276, 62)}${seta(396, 62, 424, 62)}${seta(544, 62, 572, 62)}
        <path class="ln" d="M6 100V108H336V100M340 100V108H480V100M488 100V108H694V100"/><text class="c m" x="171" y="126">Zigbee, 2,4 GHz</text><text class="c m" x="410" y="126">serial, frames</text><text class="c m" x="591" y="126">internet, HTTPS</text></svg>`,
        'Figura 8. O caminho de uma leitura. Desenho próprio.')}
      <p>O gateway faz a tradução. Ele abre o frame, transforma a contagem em temperatura, junta o nome e o token do nó e envia à plataforma. Se a internet cair, as leituras esperam em uma fila gravada em disco.</p>
      <h2>O que mudou no Zigbee desde aqueles livros</h2>
      ${tab(['Quando', 'O quê'], [
        ['2015', 'Zigbee 3.0. Junta os perfis em um padrão só e exige que cada aparelho tenha um código de instalação. É o do XBee 3. ' + R('zb3', 'p. 123')],
        ['Maio de 2021', 'A Zigbee Alliance passa a se chamar Connectivity Standards Alliance (CSA) e lança a marca Matter. A marca Zigbee continua. ' + R('csa21')],
        ['Novembro de 2025', 'Zigbee 4.0, compatível com o 3.0. Reforça a segurança e permite instalar vários aparelhos de uma vez, ou pelo Bluetooth do celular. ' + R('z4')],
        ['Setembro de 2026', 'Abre a certificação do Suzi, o Zigbee abaixo de 1 GHz, com mais alcance e melhor passagem por paredes. Usa 800 MHz na Europa e 900 MHz na América do Norte. ' + R('suzi')],
        ['30 de junho de 2027', 'Último dia para certificar produto novo em Zigbee 3.0. ' + R('fast')]])}
      ${nota('<strong>O que isso muda para você?</strong> A rede que já funciona continua funcionando. O prazo de 2027 importa para quem vai certificar um produto novo com o selo Zigbee. Para usar Suzi é preciso outro rádio, porque o XBee 3 trabalha em 2,4 GHz, e a faixa permitida no Brasil deve ser conferida na Anatel.')}
      <h2>Zigbee, Thread e Matter</h2>
      <p>Os três nomes aparecem juntos e não são concorrentes diretos. <strong>Zigbee</strong> é a rede e também a linguagem dos aparelhos. <strong>Thread</strong> é só a rede, com o mesmo rádio 802.15.4, mas com endereços IPv6. <strong>Matter</strong> é só a linguagem, e roda sobre Thread, Wi-Fi ou cabo. Um aparelho Zigbee entra em um sistema Matter por meio de uma ponte.</p>
      ${pergunta('Meu sensor XBee precisa ter internet?', 'Não. Ele só fala Zigbee. Quem tem internet é o gateway, e por isso a segurança dele e da rede de rádio andam juntas.')}`],

    pratica: ['XBee na era do IoT', 'Roteiro de laboratório', () => `
      <p>Seis práticas, da mais simples à mais completa, com o gateway e uma placa BEESP MF. A coluna da direita diz onde o assunto aparece no manual de laboratório de Titus, que traz 22 experimentos. ${R('titus')}</p>
      ${tab(['Prática', 'O que fazer', 'O que observar', 'Em Titus'], [
        ['1. Achar os nós', 'Pesquise a rede e abra o Terminal.<br>' + irPara('dispositivos', 'Dispositivos'), 'O frame <code>08</code> que sai e um <code>88</code> por nó. Cole um deles em Leia um frame.', 'Exp. 18'],
        ['2. Acionar um LED', 'Ponha o pino como saída e ligue.<br>' + irPara('saida', 'Saída digital'), 'O <code>17</code> com valor <code>05</code> e o <code>97</code> com resultado <code>00</code>.', 'Exp. 4 e 12'],
        ['3. Botão que avisa', 'Ponha o pino como entrada e aperte.<br>' + irPara('entrada', 'Entrada digital'), 'Um <code>92</code> ao apertar e outro ao soltar. Pressionado é nível baixo.', 'Exp. 7'],
        ['4. Ler um sensor', 'Gire o potenciômetro.<br>' + irPara('analogica', 'Leitura analógica'), 'A contagem no frame e a tensão na tela. Refaça a conta à mão.', 'Exp. 5 e 8'],
        ['5. Brilho por PWM', 'Só com XBee 3, sem os jumpers J2 e J3.<br>' + irPara('pwm', 'Saída PWM'), 'O <code>M0</code> de <code>0</code> a <code>3FF</code>.', 'Exp. 13'],
        ['6. Nó a pilha', 'Calcule <code>SP</code> e <code>SN</code> no capítulo Nós que dormem.', 'O tempo entre leituras e a demora de um comando até o nó acordar.', 'Exp. 9 e 22']])}
      ${nota('Os experimentos do livro usam a <strong>Série 1</strong>. A eletrônica e o raciocínio valem, mas os frames de leitura, os endereços e parte dos comandos são outros. Siga a coluna do meio para o que aparece no Zigbee.')}
      <p>Quer seguir com Arduino? O livro do Faludi monta uma campainha sem fio, um sensor de luz e uma rede completa de sensores, todos com a Série 2. ${R('faludi', 'cap. 3 a 5')} Para Python no PC, veja a oficina de Kurniawan. ${R('kurniawan')} Para receitas curtas da Série 1, o XBee Cookbook. ${R('foster')}</p>
      <h2>Quando não funciona</h2>
      <ol><li>Leia o <code>AI</code>. Diferente de 0, o problema é entrar na rede.</li><li>Confira <code>ID</code>, <code>SC</code>, <code>ZS</code>, <code>EE</code> e <code>KY</code> nos dois lados.</li><li>Confira <code>DH</code> e <code>DL</code> do nó: com zero, ele envia ao coordenador.</li><li>Entrou, mas não envia leitura? Veja se há pino configurado e se <code>IR</code> ou <code>IC</code> não estão em 0.</li><li>Funcionava e parou depois de faltar energia? Faltou o <code>WR</code>.</li></ol>`],

    glossario: ['Consulta', 'Glossário', () => `<dl class="tz-gloss">${[
      ['ACK', 'Confirmação de que a mensagem chegou.'], ['API', 'Modo em que a serial fala por frames. <code>AP=1</code> ou <code>AP=2</code>.'], ['APS', 'Camada que entrega a mensagem à aplicação certa do nó.'],
      ['Associação', 'O pedido de entrada na rede e a resposta.'], ['Beacon', 'Farol. Resposta de um nó que diz qual é a rede dele e se ela está aberta.'], ['Broadcast', 'Mensagem para todos os nós.'],
      ['Checksum', 'Byte no fim do frame que revela erro na serial.'], ['Cluster', 'Tipo de mensagem dentro de um perfil.'], ['Coordenador', 'O nó que cria a rede. Há só um.'], ['DigiMesh', 'Malha própria da Digi, sem coordenador.'],
      ['Endpoint', 'Número da aplicação dentro do nó.'], ['Frame', 'Pacote trocado entre o XBee e o Raspberry.'], ['IEEE 802.15.4', 'Norma do rádio, base do Zigbee.'], ['Malha', 'Rede com mais de um caminho possível.'],
      ['Máscara de bits', 'Número em que cada bit liga ou desliga um item.'], ['Nó final', 'Nó que não repassa mensagens e pode dormir.'], ['PAN ID', 'Identificação da rede.'], ['Pai', 'Roteador ou coordenador que guarda as mensagens de um nó final.'],
      ['Roteador', 'Nó sempre ligado que repassa mensagens.'], ['RSSI', 'Força do sinal recebido. O comando <code>DB</code> mostra a do último salto.'], ['Salto', 'Cada trecho de rádio entre dois nós.'], ['Unicast', 'Mensagem para um único nó.'], ['XCTU', 'Programa da Digi para configurar XBee no PC. O sucessor é o XBee Studio.'], ['ZDO', 'Parte do nó que responde perguntas sobre ele mesmo. Fica no endpoint 0.'],
    ].map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`],

    refs: ['Consulta', 'Referências', () => `
      <p>O texto, as figuras e os exercícios deste curso são da SiriNEO Technologies. Eles foram escritos a partir das obras abaixo, que merecem ser lidas no original. Onde duas fontes divergem, vale o manual do XBee 3. Os números de página são os impressos em cada obra.</p>
      <ol class="tz-lista-ref">${ORDEM.map((k, i) => `<li id="tz-ref-${k}" class="${E.ref === k ? 'sel' : ''}"><span>[${i + 1}]</span><div>${REFS[k][0]}<small>${REFS[k][1]}</small></div></li>`).join('')}</ol>
      <p style="margin-top:20px">Digi, XBee, XCTU e DigiMesh são marcas da Digi International. Zigbee e Matter são marcas da Connectivity Standards Alliance.</p>`],
  };
  const NOMES = Object.keys(CAPS);

  // ---------- desenho ----------
  function html() {
    if (!CAPS[E.cap]) E.cap = 'inicio';
    const i = NOMES.indexOf(E.cap), [grupo, nome, corpo] = CAPS[E.cap], ant = NOMES[i - 1], prox = NOMES[i + 1];
    let g = '';
    const grupos = NOMES.map((k) => { const h = CAPS[k][0] !== g ? `<h2>${CAPS[k][0]}</h2>` : ''; g = CAPS[k][0]; return h + `<button data-tz-cap="${k}" ${k === E.cap ? 'aria-current="page"' : ''}>${CAPS[k][1]}</button>`; }).join('');
    return `<div class="tz" id="tz"><nav class="tz-indice" aria-label="Capítulos">${grupos}</nav>
      <article class="tz-texto"><label class="campo tz-escolha">Capítulo ${i + 1} de ${NOMES.length}<select data-tz-lista>${[...new Set(NOMES.map((k) => CAPS[k][0]))].map((x) => `<optgroup label="${x}">${NOMES.filter((k) => CAPS[k][0] === x).map((k) => `<option value="${k}" ${k === E.cap ? 'selected' : ''}>${CAPS[k][1]}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <h1 tabindex="-1">${nome}</h1>${corpo()}
      <nav class="tz-passa" aria-label="Capítulo anterior e próximo">${ant ? `<button class="btn" data-tz-cap="${ant}">Anterior: ${CAPS[ant][1]}</button>` : '<span></span>'}${prox ? `<button class="btn principal" data-tz-cap="${prox}">Próximo: ${CAPS[prox][1]}</button>` : ''}</nav></article></div>`;
  }
  function redesenhar(k) {          // troca só o exercício mexido e devolve o foco ao mesmo botão
    const c = el('tz-w-' + k); if (!c) return;
    const f = document.activeElement, at = f && c.contains(f) ? [...f.attributes].find((a) => a.name.startsWith('data-tz-')) : null;
    c.innerHTML = W[k]();
    if (at) { const n = c.querySelector(`${f.tagName.toLowerCase()}[${at.name}="${at.value}"]`); if (n) n.focus({ preventScroll: true }); }
  }
  function abrir(cap, ref) {
    E.cap = cap; E.ref = ref || ''; gravar('gm-teoria', cap);
    const t = el('tz'); if (!t) return;
    const pag = t.closest('.pagina');
    t.outerHTML = html();
    if (pag) pag.scrollTop = 0;
    const alvo = ref ? el('tz-ref-' + ref) : null;
    if (alvo) alvo.scrollIntoView({ block: 'center' }); else el('tz').querySelector('h1').focus({ preventScroll: true });
  }
  function novoFrame(texto) {
    E.frame = texto; E.campo = 0;
    const t = document.querySelector('[data-tz-frame]'); if (t) t.value = texto;
    redesenhar('frame');
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('#tz button, #tz tr[data-tz-campo]'); if (!b) return;
    const d = b.dataset;
    if (d.tzCap) abrir(d.tzCap);
    else if (d.tzRef) abrir('refs', d.tzRef);
    else if (d.tzTopo) { E.topo = d.tzTopo; E.off = {}; redesenhar('topo'); }
    else if (d.tzOff) { E.off[d.tzOff] = !E.off[d.tzOff]; redesenhar('topo'); }
    else if (d.tzCanal) { E.canal = +d.tzCanal; E.sc ^= 1 << (E.canal - 11); redesenhar('canais'); }
    else if (d.tzSc) { E.sc = +d.tzSc; redesenhar('canais'); }
    else if (d.tzSeg) { E.intervalo = +d.tzSeg; document.querySelector('[data-tz-intervalo]').value = d.tzSeg; redesenhar('sono'); }
    else if (d.tzMask) { E.mask = d.tzMask; redesenhar('bits'); }
    else if (d.tzBit) { E.bits[E.mask] ^= 1 << +d.tzBit; redesenhar('bits'); }
    else if (d.tzValor) { E.bits[E.mask] = +d.tzValor; redesenhar('bits'); }
    else if (d.tzCampo) { E.campo = +d.tzCampo; redesenhar('frame'); }
    else if ('tzCorrigir' in d) { const f = abrirFrame(E.frame); if (f.dados) novoFrame(emHex(montar(f.dados))); }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target; if (!t.closest || !t.closest('#tz')) return;
    const d = t.dataset;
    if ('tzFrame' in d) { E.frame = t.value; E.campo = 0; const s = document.querySelector('[data-tz-exemplo]'); if (s) s.value = ''; redesenhar('frame'); }
    else if ('tzAdc' in d) { E.adc = +t.value; redesenhar('adc'); }
    else if ('tzIntervalo' in d) { E.intervalo = t.value; redesenhar('sono'); }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target; if (!t.closest || !t.closest('#tz')) return;
    const d = t.dataset;
    if ('tzLista' in d) abrir(t.value);
    else if ('tzExemplo' in d) { if (t.value !== '') novoFrame(emHex(EX[+t.value][1])); }
    else if ('tzVref' in d) { E.vref = +t.value; redesenhar('adc'); }
    else if ('tzHex' in d) {
      const m = MASCARAS[E.mask], v = parseInt(t.value.replace(/^0x/i, ''), 16), usados = m.bits.reduce((a, n, i) => n ? a | 1 << i : a, 0);
      if (/^(0x)?[0-9a-f]+$/i.test(t.value.trim())) E.bits[E.mask] = v & usados;
      redesenhar('bits');
    }
  });

  return { html, abrir, abrirFrame, capitulos: NOMES };
})();
