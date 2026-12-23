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

  // ---------- referências (NBR 6023) e citações autor-data (NBR 10520) ----------
  // chave: { a: autor como aparece no texto, ano, r: referência com {ANO}, n: para que serve }
  // A ordem alfabética e as letras 2019a, 2019b… são calculadas a partir desta lista.
  const DIGI = 'Digi International', CSA = 'Connectivity Standards Alliance';
  const na = (url) => ` Disponível em: <span class="tz-url">${url}</span>. Acesso em: 22 dez. 2026.`;
  const REFS = {
    faludi: { a: 'Faludi', ano: '2011', r: 'FALUDI, Robert. <strong>Building wireless sensor networks</strong>. Sebastopol: O\'Reilly, {ANO}.', n: 'Livro de referência mundial sobre redes de sensores com XBee. Usa a Série 2.' },
    rogercom: { a: 'Rogercom', ano: '[ca. 2010]', r: 'ROGERCOM. <strong>[Apostila sobre ZigBee e os módulos XBee e XBee-Pro]</strong>. [<em>S. l.</em>]: Rogercom, {ANO}.', n: 'Referência em português na época da Série 1 e da Série 2.' },
    titus: { a: 'Titus', ano: '2012', r: 'TITUS, Jonathan A. <strong>The hands-on XBee lab manual</strong>: experiments that teach you XBee wireless communications. Waltham: Newnes, {ANO}.', n: 'Manual de laboratório com 22 experimentos. Usa a Série 1 (802.15.4).' },
    mascara: { a: DIGI, ano: '[201-]', r: 'DIGI INTERNATIONAL. <strong>[Leitura de entradas digitais e analógicas no XBee]</strong>. [<em>S. l.</em>]: Digi International, {ANO}. Base de conhecimento, artigo 3522.', n: 'Material das máscaras de bits (<em>bitfield</em>).' },
    zb3: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Digi XBee 3 Zigbee RF module</strong>: user guide. Rev. F. [<em>S. l.</em>]: Digi International, set. {ANO}. Documento 90001539.', n: 'Manual do firmware Zigbee do XBee 3.' },
    hw3: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Digi XBee 3 RF module</strong>: hardware reference manual. Rev. M. [<em>S. l.</em>]: Digi International, maio {ANO}. Documento 90001543.', n: 'Pinos, tensões, consumo e antenas do XBee 3.' },
    mpy: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Digi MicroPython programming guide</strong>. Rev. R. [<em>S. l.</em>]: Digi International, nov. {ANO}. Documento 90002219.', n: 'Programação em MicroPython dentro do módulo.' },
    m802: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Digi XBee 3 802.15.4 RF module</strong>: user guide. Rev. E. [<em>S. l.</em>]: Digi International, set. {ANO}. Documento 90002273.', n: 'Manual do firmware 802.15.4 do XBee 3.' },
    dm: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Digi XBee 3 DigiMesh 2.4 RF module</strong>: user guide. Rev. D. [<em>S. l.</em>]: Digi International, set. {ANO}. Documento 90002277.', n: 'Manual do firmware DigiMesh do XBee 3.' },
    s1: { a: DIGI, ano: '2009', r: 'DIGI INTERNATIONAL. <strong>XBee/XBee-PRO RF modules</strong>: 802.15.4, v1.xEx. Minnetonka: Digi International, set. {ANO}.', n: 'Manual da Série 1.' },
    edge: { a: DIGI, ano: '[202-]', r: 'DIGI INTERNATIONAL. <strong>MicroPython examples for edge computing part 3</strong>: bandwidth management. [<em>S. l.</em>]: Digi International, {ANO}.' + na('https://www.digi.com/resources/examples-guides/micropython-examples-for-edge-computing-part-3'), n: 'Como o nó decide o que vale a pena transmitir.' },
    blog: { a: DIGI, ano: '2019', r: 'DIGI INTERNATIONAL. <strong>Employing wireless edge intelligence with Digi XBee MicroPython</strong>. [<em>S. l.</em>]: Digi International, 19 abr. {ANO}.' + na('https://www.digi.com/blog/post/employing-wireless-edge-intelligence-with-digi-xbe'), n: 'Inteligência de borda dentro do módulo.' },
    migra: { a: DIGI, ano: '2017', r: 'DIGI INTERNATIONAL. <strong>Digi XBee3 Zigbee migration guide</strong>. Rev. A. [<em>S. l.</em>]: Digi International, nov. {ANO}. Documento 90002259.' + na('https://lv.mouser.com/pdfDocs/DigiXBee3MigrationGuide.pdf'), n: 'O que muda do S2C para o XBee 3.' },
    univasf: { a: 'Soares; Silva', em: 'Soares e Silva', ano: '2012', r: 'SOARES, Sérgio Aurélio Ferreira; SILVA, Bruno Sampaio Pinho da. <strong>Minicurso</strong>: introdução ao XBee. [<em>S. l.</em>]: Universidade Federal do Vale do São Francisco, ago. {ANO}.', n: 'Curso em português, com exemplos em Java.' },
    albacore: { a: 'Albacore', ano: '[ca. 2009]', r: 'ALBACORE. <strong>Treinamento ZigBee</strong>: trabalhando com APIs. Rev. 01. [<em>S. l.</em>]: Albacore, {ANO}.', n: 'Frames de API explicados byte a byte, em português.' },
    foster: { a: 'Foster', ano: '2011', r: 'FOSTER, John. <strong>XBee cookbook</strong>. Issue 1.4. [<em>S. l.: s. n.</em>], abr. {ANO}.', n: 'Receitas para a Série 1 com firmware 802.15.4.' },
    kurniawan: { a: 'Kurniawan', ano: '2017', r: 'KURNIAWAN, Agus. <strong>XBee ZigBee development workshop</strong>. [<em>S. l.: s. n.</em>], {ANO}.', n: 'Oficina com XCTU, Python e Arduino.' },
    rnd: { a: 'RnDWarehouse', ano: '2010', r: 'RNDWAREHOUSE. <strong>How to configure and control remote XBee RF modules</strong>. Rev. 041710. [<em>S. l.</em>]: RnDWarehouse, {ANO}.', n: 'Controle remoto de pinos e PWM pela API, na Série 1.' },
    csa21: { a: CSA, ano: '2021', r: 'CONNECTIVITY STANDARDS ALLIANCE. <strong>The Zigbee Alliance rebrands as Connectivity Standards Alliance</strong>. Davis, 11 maio {ANO}.' + na('https://csa-iot.org/newsroom/connectivity-standards-alliance/'), n: 'Mudança de nome da Zigbee Alliance.' },
    z4: { a: CSA, ano: '2025', r: 'CONNECTIVITY STANDARDS ALLIANCE. <strong>The Connectivity Standards Alliance announces Zigbee 4.0 and Suzi</strong>. Davis, 18 nov. {ANO}.' + na('https://csa-iot.org/newsroom/the-connectivity-standards-alliance-announces-zigbee-4-0-and-suzi-empowering-the-next-generation-of-secure-interoperable-iot-devices/'), n: 'Anúncio do Zigbee 4.0 e do Suzi.' },
    suzi: { a: CSA, ano: '2026', r: 'CONNECTIVITY STANDARDS ALLIANCE. <strong>Suzi product certification is now open</strong>. [<em>S. l.</em>], 2 set. {ANO}.' + na('https://csa-iot.org/newsroom/suzi-product-certification-is-now-open/'), n: 'Início da certificação do Zigbee abaixo de 1 GHz.' },
    fast: { a: CSA, ano: '2026', r: 'CONNECTIVITY STANDARDS ALLIANCE. <strong>Zigbee Fast Track recertification program</strong>. [<em>S. l.</em>], nov. {ANO}.' + na('https://csa-iot.org/wp-content/uploads/2026/11/Zigbee-Fast-Track-One-Pager.pdf'), n: 'Prazos da certificação.' },
    ieee: { a: 'Institute of Electrical and Electronics Engineers', ano: '2006', r: 'INSTITUTE OF ELECTRICAL AND ELECTRONICS ENGINEERS. <strong>IEEE Std 802.15.4-2006</strong>: wireless medium access control (MAC) and physical layer (PHY) specifications for low-rate wireless personal area networks (WPANs). New York: IEEE, {ANO}.' + na('https://people.ece.ubc.ca/~edc/7860/data/802.15.4-2006.pdf'), n: 'A norma do rádio usado pelo Zigbee.' },
    anatel: { a: 'Agência Nacional de Telecomunicações', ano: '2017', r: 'AGÊNCIA NACIONAL DE TELECOMUNICAÇÕES (Brasil). <strong>Ato nº 14.448, de 4 de dezembro de {ANO}</strong>. Aprova os requisitos técnicos para a avaliação da conformidade de equipamentos de radiocomunicação de radiação restrita. Brasília, DF: Anatel, 2017.' + na('https://www.thethingsnetwork.org/forum/forum/uploads/default/original/2X/e/e75d7b1471333df4ddc7f8d4eff114e5a126b59c.pdf'), n: 'Faixas livres e limites de potência no Brasil. Confira no site da Anatel se houve alteração.' },
    beesp: { a: 'BEESP-MF', ano: '[ca. 2019]', r: 'BEESP-MF IoT: pinout e brochura. V. 1.2. [<em>S. l.: s. n.</em>], {ANO}.', n: 'Pinagem da placa de sensores usada com este gateway.' },
    ashton: { a: 'Ashton', ano: '2009', r: 'ASHTON, Kevin. That \'Internet of Things\' thing. <strong>RFID Journal</strong>, [<em>s. l.</em>], 22 jun. {ANO}.' + na('https://www.rfidjournal.com/that-internet-of-things-thing'), n: 'Artigo do criador do termo Internet das Coisas.' },
    brasil: { a: 'Brasil', ano: '2019', r: 'BRASIL. <strong>Decreto nº 9.854, de 25 de junho de {ANO}</strong>. Institui o Plano Nacional de Internet das Coisas [...]. Brasília, DF: Presidência da República, 2019.' + na('https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2019/decreto/d9854.htm'), n: 'Definição legal de Internet das Coisas no Brasil.' },
    itu: { a: 'International Telecommunication Union', ano: '2012', r: 'INTERNATIONAL TELECOMMUNICATION UNION. <strong>Recommendation ITU-T Y.4000/Y.2060</strong>: overview of the Internet of things. Geneva: ITU, jun. {ANO}.' + na('https://www.itu.int/ITU-T/recommendations/rec.aspx?rec=y.2060'), n: 'Recomendação internacional que descreve a Internet das Coisas.' },
    froiz: { a: 'Froiz-Míguez <em>et al.</em>', ano: '2018', r: 'FROIZ-MÍGUEZ, Iván <em>et al.</em> Design, implementation and practical evaluation of an IoT home automation system for fog computing applications based on MQTT and ZigBee-WiFi sensor nodes. <strong>Sensors</strong>, Basel, v. 18, n. 8, art. 2660, {ANO}. DOI: 10.3390/s18082660.' + na('https://pmc.ncbi.nlm.nih.gov/articles/PMC6111259'), n: 'Sistema com XBee, Raspberry Pi e MQTT, parecido com o deste gateway.' },
    madsen: { a: 'Madsen <em>et al.</em>', ano: '2024', r: 'MADSEN, Simon Soele <em>et al.</em> <strong>A cost-effective edge computing gateway for smart buildings</strong>. [<em>S. l.</em>]: arXiv, {ANO}. arXiv:2409.03770.' + na('https://arxiv.org/abs/2409.03770'), n: 'Gateway de borda que leva Zigbee para MQTT.' },
    ribeiro: { a: 'Ribeiro', ano: '2019', r: 'RIBEIRO, Matheus dos Santos Teles. <strong>Análise de desempenho energético e de rede de protocolos de comunicação para Internet das Coisas em um cenário de varejo inteligente</strong>. {ANO}. Trabalho de Conclusão de Curso (Graduação em Engenharia de Computação) – Centro Federal de Educação Tecnológica de Minas Gerais, Timóteo, 2019.' + na('https://www.eng-computacao.timoteo.cefetmg.br/wp-content/uploads/sites/197/2025/01/TCC_083.pdf'), n: 'Comparação de MQTT e HTTP com XBee e Raspberry Pi.' },
    oasis: { a: 'Oasis', ano: '2014', r: 'OASIS. <strong>MQTT version 3.1.1</strong>: OASIS standard. Edição: Andrew Banks; Rahul Gupta. [<em>S. l.</em>]: Oasis, 29 out. {ANO}.' + na('http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html'), n: 'A norma do MQTT.' },
    etsi: { a: 'European Telecommunications Standards Institute', ano: '2020', r: 'EUROPEAN TELECOMMUNICATIONS STANDARDS INSTITUTE. <strong>ETSI EN 303 645</strong>: cyber security for consumer Internet of Things. V. 2.1.1. [<em>S. l.</em>]: ETSI, jun. {ANO}.' + na('https://orrick.com/-/media/public/files/insights/2024/en_303645v020101p.pdf'), n: 'Requisitos básicos de segurança para dispositivos conectados.' },
    google: { a: 'Google', ano: '2022', r: 'GOOGLE. <strong>What is Matter?</strong> [<em>S. l.</em>]: Google Home Developers, 13 jul. {ANO}.' + na('https://developers.home.google.com/matter/primer'), n: 'Como o Matter se relaciona com Thread, Wi-Fi e Zigbee.' },
  };
  const semTags = (x) => x.replace(/<[^>]*>/g, '').replace(/^\[/, '');
  const ORDEM = Object.keys(REFS).sort((a, b) => semTags(REFS[a].r).replace(/\[/g, '').localeCompare(semTags(REFS[b].r).replace(/\[/g, ''), 'pt'));
  ORDEM.forEach((k) => {
    const iguais = ORDEM.filter((x) => REFS[x].a === REFS[k].a && REFS[x].ano === REFS[k].ano);
    REFS[k].data = REFS[k].ano + (iguais.length > 1 ? 'abcdefgh'[iguais.indexOf(k)] : '');
  });
  const onde = (p) => (p ? ', ' + p.replace(/ a (?=\d)/g, '-').replace(/(\d+)(,| e) (?=(\d+))/g, (m, a, s, b) => a + (+b === +a + 1 && !p.includes(a - 1) ? '-' : ', ')) : '');
  const elo = (k, t) => `<a class="tz-ref" href="#teoria" data-tz-ref="${k}" title="Ver a referência completa">${t}</a>`;
  // C('zb3|p. 74', 'faludi') = (Digi International, 2019e, p. 74; Faludi, 2011)      T('faludi', 'p. 26') = Faludi (2011, p. 26)
  const C = (...itens) => '(' + itens.map((x) => x.split('|')).sort((x, y) => ORDEM.indexOf(x[0]) - ORDEM.indexOf(y[0])).map(([k, p]) => elo(k, `${REFS[k].a}, ${REFS[k].data}${onde(p)}`)).join('; ') + ')';
  const T = (k, p) => elo(k, `${REFS[k].em || REFS[k].a} (${REFS[k].data}${onde(p)})`);

  // ---------- peças ----------
  // Figuras e quadros seguem a ABNT: número e título em cima, fonte embaixo. A numeração é contada na carga.
  const conta = { fig: 0, qua: 0 };
  const lista = (fontes) => fontes.length < 2 ? fontes.join('') : fontes.slice(0, -1).join(', ') + ' e ' + fontes[fontes.length - 1];
  const fonte = (fontes) => `Fonte: elaboração própria (2026)${fontes.length ? ', com base em ' + lista(fontes) : ''}.`;
  const fig = (titulo, svg, ...fontes) => `<figure class="tz-fig"><div class="tz-titulo">Figura ${++conta.fig} – ${titulo}</div><div class="rolagem">${svg}</div><figcaption>${fonte(fontes)}</figcaption></figure>`;
  const figViva = (titulo, corpo, ...fontes) => `<div class="tz-fig"><div class="tz-titulo">Figura ${++conta.fig} – ${titulo}</div>${corpo}<div class="tz-fonte">${fonte(fontes)}</div></div>`;
  const tab = (titulo, cab, linhas, ...fontes) => `<div class="card"><div class="tz-titulo">Quadro ${++conta.qua} – ${titulo}</div><div class="rolagem${cab.length > 3 ? ' larga' : ''}"><table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="tz-fonte">${fonte(fontes)}</div></div>`;
  const codigo = (rotulo, texto) => `<div class="tz-codigo" tabindex="0" role="region" aria-label="${rotulo}">${esc(texto)}</div>`;
  const nota = (t) => `<p class="nota">${t}</p>`;
  const pergunta = (p, r) => `<details><summary>${p}</summary><p>${r}</p></details>`;
  const irPara = (tela, texto) => `<button class="btn pequeno" data-ir="${tela}">${texto}</button>`;
  const caixa = (x, y, w, h, t, s) => `<rect class="cx" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/><text class="c" x="${x + w / 2}" y="${y + (s ? h / 2 - 3 : h / 2 + 5)}">${t}</text>${s ? `<text class="c m" x="${x + w / 2}" y="${y + h / 2 + 15}">${s}</text>` : ''}`;
  const SETA = '<defs><marker id="tz-s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(--mudo)"/></marker></defs>';
  const seta = (x1, y1, x2, y2, extra) => `<line class="ln ${extra || ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#tz-s)"/>`;

  // fila de caixas ligadas por setas; cada item é [título, legenda]
  const trilho = (itens, rotulo) => {
    const v = 26, w = (700 - v * (itens.length - 1)) / itens.length;
    return `<svg viewBox="0 0 700 84" role="img" aria-label="${rotulo}">${SETA}${itens.map(([a, b], i) => caixa(i * (w + v) + 2, 10, w - 4, 62, a, b) + (i ? seta(i * (w + v) - v + 2, 41, i * (w + v), 41) : '')).join('')}</svg>`;
  };
  const ir = (cap, texto) => `<button class="btn pequeno" data-tz-cap="${cap}">${texto}</button>`;

  // ---------- estado dos exercícios ----------
  const E = { cap: ler('gm-teoria') || 'p1', topo: 'malha', off: {}, sc: 0x7FFF, canal: 22, mask: 'ana', bits: { ic: 0x0C90, dig: 0x0C90, ana: 0x0F, pr: 0xFFFF },
    adc: 614, vref: 1250, av2: false, vdd: 3300, intervalo: 60, frame: '', campo: 0, passo: 0, ref: '' };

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
  const RELES = { DIO11: 'HK1', DIO10: 'HK2', DIO7: 'HK3', DIO4: 'HK4' };
  const SENSOR = { AD0: 'Pot. 2', AD1: 'Pot. 1', AD2: 'Luz', AD3: 'Temp.' };
  const MASCARAS = {
    ana: { nome: 'Canais analógicos', bits: ['AD0', 'AD1', 'AD2', 'AD3', '', '', '', 'VCC'], tam: 8, lig: 'O frame traz 2 bytes para cada um, nesta ordem: ', nada: 'Sem leitura analógica.', ex: [['BEESP MF completa', 0x0F], ['Sem o potenciômetro 1', 0x0D], ['Só a temperatura', 0x08]] },
    ic: { nome: 'IC', bits: DIO, tam: 16, lig: 'O nó avisa na hora quando estes pinos mudam: ', nada: 'Nenhum pino é vigiado.', ex: [['Botões da BEESP MF', 0x0C90], ['Só DIO3 e DIO5', 0x28], ['Nove entradas', 0x1C9F]] },
    dig: { nome: 'Canais digitais', bits: DIO, tam: 16, lig: 'A leitura traz o estado destes pinos: ', nada: 'Sem pinos digitais. O frame omite os 2 bytes de leitura digital.', ex: [['Botões da BEESP MF', 0x0C90], ['Só DIO3 e DIO4', 0x18], ['DIO0 a DIO3 e DIO5', 0x2F]] },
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
  // Frames de uma placa BEESP MF com endereços fictícios
  const NO = '0013A20040000001574A0101';
  const BEESP = montar(deHex('92' + NO + '00000F020002FF01330266'));
  // 'ligados' e 'ana' chegaram de nós reais, com o número de série trocado; os outros seguem o mesmo formato
  const RELE = '0013A200400000029DA3', ANA = '0013A20040000003F019';
  const REAL = {
    ligados: montar(deHex('92' + RELE + '01010C90000C90')), manda: montar(deHex('17010013A20040000002FFFE02503004')), ok: montar(deHex('9701' + RELE + '503000')),
    hk2: montar(deHex('92' + RELE + '01010C90000890')), ana: montar(deHex('92' + ANA + '010100000F0304004503FF011A')),
  };
  const EX = [
    ['BEESP MF: os quatro sensores (0x92)', BEESP],
    ['BEESP MF: botão PB-3 apertado (0x92)', montar(deHex('92' + NO + '0C90000C80'))],
    ['BEESP MF: botões e sensores juntos (0x92)', montar(deHex('92' + NO + '0C900F0C90020002FF01330266'))],
    ['BEESP MF: sem o potenciômetro 1 (0x92)', montar(deHex('92' + NO + '00000D020001330266'))],
    ['BEESP MF: ligar a saída D4 (0x17)', montar(deHex('17010013A20040000001FFFE02443405'))],
    ['BEESP MF: a saída D4 respondeu (0x97)', montar(deHex('97010013A20040000001574A443400'))],
    ['Frame real: os quatro relés ligados (0x92)', REAL.ligados],
    ['Relés: desligar o HK2 (0x17)', REAL.manda],
    ['Relés: o nó respondeu (0x97)', REAL.ok],
    ['Relés: leitura com o HK2 desligado (0x92)', REAL.hk2],
    ['Frame real: sensores com um canal no máximo (0x92)', REAL.ana],
    ['Pesquisar nós (0x08)', montar([0x08, 1, 0x4E, 0x44])],
    ['Nó encontrado (0x88)', montar(deHex('88014E4400574A0013A2004000000153454E534F52310000000200C105101E'))],
    ['Dados recebidos (0x90)', montar(deHex('900013A20040522BAA7D8401527844617461'))],
    ['Envio para todos (0x10)', montar(deHex('1001000000000000FFFFFFFE000031'))],
    ['Resultado do envio (0x8B)', montar(deHex('8B017D84000001'))],
    ['Coordenador iniciou (0x8A)', montar([0x8A, 6])],
    ['Resposta do IS (0x97)', montar(deHex('97010013A20040331CF979054953000118100E0800005A01AE020C'))],
  ];
  E.frame = emHex(BEESP);
  // Devolve { campos: [{ n: nome, b: bytes, t: explicação, ruim }], erro }
  // Valor de cada canal com os sensores da BEESP MF, igual à conta do gateway
  const naPlaca = (i, v) => [`potenciômetro 2 em ${num(v / 10.23, 1)} %`, `potenciômetro 1 em ${num(v / 10.23, 1)} %`, `luz em ${num(100 - v / 10.23, 1)} %`, `temperatura de ${num((v * E.vref / 1023 - 500) / 10, 1)} °C`][i];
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
      if (md) põe('Leitura digital', 2, (x) => { const v = x[0] << 8 | x[1]; return lista(md, DIO).map((n) => { const alto = v >> +n.slice(3) & 1; return `${n} em nível ${alto ? 'alto' : 'baixo'}${PLACA[n] ? ` (saída ${RELES[n]}: ${alto ? 'ligada' : 'desligada'}; botão ${PLACA[n]}: ${alto ? 'solto' : 'apertado'})` : ''}`; }).join(', ') + '.'; });
      ['AD0', 'AD1', 'AD2', 'AD3'].forEach((n, i) => { if (ma >> i & 1) põe('Analógica ' + n, 2, (x) => { const v = x[0] << 8 | x[1]; return `${x[0]} × 256 + ${x[1]} = ${v}, que são ${num(v * E.vref / 1023, 1)} mV. Na BEESP MF: ${naPlaca(i, v)}.${v === 1023 ? ' Está no máximo da escala: confira o aviso sobre 1023 neste capítulo.' : ''}`; }); });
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

  // ---------- o frame da BEESP MF, um grupo de bytes por vez ----------
  // [primeiro byte, último byte, nome, explicação]; a contagem começa em 0, como no manual da Digi
  const PASSOS = [
    [0, 0, 'Início', 'Todo frame começa com 7E. É a placa de "comece a ler aqui".'],
    [1, 2, 'Tamanho', '00 18 em hexadecimal são 24 em decimal: 1 × 16 + 8. Quer dizer que há 24 bytes entre este campo e o checksum.'],
    [3, 3, 'Tipo do frame', '92 quer dizer "chegou uma leitura de pinos". É este byte que diz como ler todo o resto.'],
    [4, 11, 'Quem enviou, 64 bits', '00 13 A2 00 40 00 00 01 é o número de série do rádio. É por ele que o gateway sabe que a leitura é desta placa, e não de outra.'],
    [12, 13, 'Quem enviou, 16 bits', '57 4A é o endereço curto que o nó recebeu ao entrar na rede. Pode mudar, por isso não serve de cadastro.'],
    [14, 14, 'Opções de recepção', '01 quer dizer que o rádio confirmou o recebimento.'],
    [15, 15, 'Quantidade de leituras', 'É sempre 01: uma leitura por frame.'],
    [16, 17, 'Máscara digital', '00 00: nenhum pino digital nesta leitura. Por isso os 2 bytes de leitura digital nem aparecem no frame.'],
    [18, 18, 'Máscara analógica', '0F em binário é 0000 1111. Os quatro bits ligados são AD0, AD1, AD2 e AD3: vêm quatro valores a seguir, nesta ordem.'],
    [19, 20, 'AD0, potenciômetro 2', '02 00: multiplique o primeiro byte por 256 e some o segundo. 2 × 256 + 0 = 512. De 1023 possíveis, é 50,0 % do giro.'],
    [21, 22, 'AD1, potenciômetro 1', '02 FF: 2 × 256 + 255 = 767, ou 75,0 % do giro.'],
    [23, 24, 'AD2, sensor de luz (LDR)', '01 33: 1 × 256 + 51 = 307, ou 30,0 % da escala. Nesta placa a tensão cai quando a luz aumenta, então a luz é 100 − 30,0 = 70,0 %.'],
    [25, 26, 'AD3, temperatura (TMP36)', '02 66: 2 × 256 + 102 = 614. Com a referência de 1250 mV são 750,2 mV, e (750,2 − 500) ÷ 10 = 25,0 °C.'],
    [27, 27, 'Checksum', '26 confere se nada se perdeu na serial. A soma dos 24 bytes termina em D9, e FF − D9 = 26.'],
  ];
  function wPassos() {
    const [de, ate, nome, texto] = PASSOS[E.passo];
    return `<div class="tz-regua">${BEESP.map((b, i) => `<span class="${i >= de && i <= ate ? 'agora' : i < de ? 'lido' : ''}"><small>${i}</small>${hex(b)}</span>`).join('')}</div>
      <div class="tz-saida" role="status"><b>Passo ${E.passo + 1} de ${PASSOS.length}. ${nome}</b><br>${texto}</div>
      <div class="tz-controles" style="margin:14px 0 0"><button class="btn" data-tz-anda="-1">Voltar</button><button class="btn principal" data-tz-anda="1">${E.passo === PASSOS.length - 1 ? 'Recomeçar' : 'Avançar'}</button></div>`;
  }

  const W = { passos: wPassos, topo: wTopo, canais: wCanais, sono: wSono, adc: wAdc, bits: wBits, frame: wFrame };
  const vivo = (k) => `<div id="tz-w-${k}">${W[k]()}</div>`;

  // máscara de quatro bits; cada item é [canal, nome na placa, ligado]
  const bitsSvg = (itens, conta4, rotulo) => `<svg viewBox="0 0 700 150" role="img" aria-label="${rotulo}">${itens.map(([a, b, v], k) => { const x = 126 + k * 116; return `<text class="c" x="${x + 50}" y="16">${a}</text><text class="c m" x="${x + 50}" y="32">${b}</text><rect class="cx" ${v ? 'style="fill:var(--azul)"' : ''} x="${x}" y="40" width="100" height="44" rx="6"/><text class="c" style="font-size:20px${v ? ';fill:#04202e;font-weight:700' : ''}" x="${x + 50}" y="69">${v}</text><text class="c m" x="${x + 50}" y="102">peso ${[8, 4, 2, 1][k]}</text>`; }).join('')}<text class="c" style="font-size:16px;font-weight:600" x="350" y="136">${conta4}</text></svg>`;
  const campoVdd = () => `<label class="campo" ${E.av2 ? '' : 'hidden'}>Alimentação lida com %V, em mV<input type="number" min="1700" max="3900" step="1" inputmode="numeric" value="${E.vdd}" data-tz-vdd></label>`;
  const opVref = () => [[1200, 'Série 2: 1,2 V'], [1250, 'XBee 3, AV=0: 1,25 V'], [2500, 'XBee 3, AV=1: 2,5 V'], ['vdd', 'XBee 3, AV=2: alimentação']].map(([v, n]) => `<option value="${v}" ${v === (E.av2 ? 'vdd' : E.vref) ? 'selected' : ''}>${n}</option>`).join('');
  const RESUMO = {
    inicio: 'O que é o padrão, o que é o módulo e por que não são a mesma coisa.', camadas: 'Quem cuida do rádio, do caminho e do conteúdo.', papeis: 'Coordenador, roteador e nó final, com um exercício de desligar roteadores.',
    enderecos: 'O endereço que nunca muda, o que muda e o nome da rede.', freq: 'A faixa de 2,4 GHz, os 16 canais, a potência, o alcance e as regras no Brasil.', canais: 'Como ficar longe do Wi-Fi e montar o comando SC.',
    formacao: 'O coordenador cria a rede e os nós pedem para entrar. O que fazer quando não entram.', rotas: 'Como a mensagem acha o caminho, como saber se chegou e o que o sinal em dBm diz.', sono: 'Como a pilha dura anos e uma calculadora de SP e SN.', seguranca: 'As chaves da rede e uma receita para fechar a entrada.',
    modulos: 'As diferenças entre as gerações e o que conferir na troca.', modos: 'As duas formas de conversar pela serial, e por que o gateway usa API.',
    frame: 'Um frame da BEESP MF lido passo a passo e dois frames reais da bancada.', mascaras: 'Como saber quais sensores, botões e relés vieram no frame.', entradas: 'Configurar os pinos, receber leituras, o estado periódico e acionar saídas.',
    iotbase: 'Conceito, camadas e computação de borda, com os produtos da SiriNEO.', micropython: 'Um programa dentro do próprio rádio.', iot: 'A leitura do nó até a plataforma, e o comando da plataforma até o relé.', mqtt: 'Como o MQTT funciona e como será a ligação com o gateway.', evolucao: 'O que há de novo e o que muda para a sua rede.', pratica: 'Oito experimentos com o gateway e a BEESP MF.',
  };

  // ---------- capítulos ----------
  const CAPS = {
    p1: ['Fundamentos', 'Fundamentos', () => `
      <p>Esta parte responde às primeiras perguntas de quem nunca montou uma rede sem fio: o que é Zigbee, o que é XBee, quem faz o quê na rede e como um rádio encontra o outro. Não é preciso saber programar.</p>
      ${fig('Do rádio à rede', trilho([['Rádio', 'dois se escutam'], ['Papéis', 'quem cria, quem repassa'], ['Endereços', 'quem é quem'], ['Canal', 'onde conversam']], 'Rádio, papéis, endereços e canal'))}
      <p>A ideia central é simples. Um rádio pequeno, com pouca energia, não alcança longe. O Zigbee resolve isso fazendo os rádios se ajudarem: cada um repassa a mensagem do vizinho até ela chegar ao destino ${C('faludi|p. 26')}.</p>
      ${sumario()}
      <h2>Ao terminar esta parte, você saberá</h2>
      <ul><li>dizer por que dois XBee iguais podem não conversar;</li><li>escolher onde usar coordenador, roteador e nó final;</li><li>ler o endereço de 64 bits de um nó e o PAN ID da rede;</li><li>escolher um canal longe do Wi-Fi.</li></ul>`],

    inicio: ['Fundamentos', 'O que é Zigbee', () => `
      <p>Zigbee é um padrão aberto para ligar por rádio muitos aparelhos pequenos: sensores, botões, relés, lâmpadas. Ele troca velocidade por economia. A taxa no ar é de 250 kbps, pouco para vídeo e de sobra para uma leitura de temperatura, e um nó pode passar quase todo o tempo dormindo, com pilha ${C('zb3|p. 74', 'rogercom')}.</p>
      <p>O nome vem do zigue-zague das abelhas, que levam informação umas às outras até a colmeia inteira saber onde está o alimento ${C('rogercom')}. Uma rede em malha faz algo parecido: a mensagem passa de nó em nó até chegar.</p>
      <h2>XBee não é sinônimo de Zigbee</h2>
      <p>Esta é a confusão mais comum. São três coisas diferentes, uma por cima da outra ${C('univasf|p. 7')}.</p>
      ${tab('Rádio, protocolo e módulo', ['Nome', 'O que é'], [['IEEE 802.15.4', 'A norma do rádio. Define como dois vizinhos trocam bytes.'], ['Zigbee', 'O protocolo por cima do rádio. Cria a rede, acha caminhos e cuida da segurança.'], ['XBee', 'A família de módulos da Digi. O mesmo XBee 3 pode rodar Zigbee, 802.15.4 ou DigiMesh, conforme o firmware.']], T('univasf', 'p. 7'), T('m802', 'p. 14'))}
      <p>Por isso dois XBee podem não se falar. Um com firmware 802.15.4 e outro com firmware Zigbee usam a mesma frequência, mas linguagens diferentes ${C('m802|p. 14', 'faludi|p. 3')}.</p>
      <h2>O que o Zigbee acrescenta ao rádio</h2>
      <p>O Zigbee acrescenta três coisas ao rádio: <strong>roteamento</strong>, para a mensagem atravessar vários rádios; <strong>criação automática da rede</strong>, sem alguém montar nó por nó; e <strong>malha que se recupera</strong>, trocando de caminho quando um rádio some ${C('faludi|p. 26')}.</p>
      ${nota('Para um único par de rádios, vale considerar o 802.15.4, que é mais simples. O Zigbee compensa quando a rede cresce ' + C('faludi|p. 27') + '.')}
      ${pergunta('Comprei dois XBee 3 iguais e eles não conversam. O que conferir primeiro?', 'O firmware dos dois. Se um estiver com Zigbee e o outro com 802.15.4 ou DigiMesh, não há configuração que resolva: grave o mesmo protocolo em ambos.')}`],

    camadas: ['Fundamentos', 'As camadas da rede', () => `
      <p>A rede é dividida em camadas, e cada uma resolve um problema. É como em um carro: os pneus cuidam do contato com o asfalto ou com a terra, e o resto do carro nem fica sabendo ${C('faludi|p. 25')}.</p>
      ${fig('A pilha Zigbee', `<svg viewBox="0 0 700 330" role="img" aria-label="Pilha Zigbee, de cima para baixo: aplicação, ZDO, APS, rede, MAC e física">
        ${caixa(150, 12, 260, 52, 'Aplicação', 'sensor, lâmpada, seu programa')}${caixa(420, 12, 130, 52, 'ZDO', 'gestão do nó')}
        ${caixa(150, 74, 400, 52, 'APS', 'perfis, clusters e endpoints')}${caixa(150, 136, 400, 52, 'Rede (NWK)', 'caminhos, endereços de 16 bits, segurança')}
        ${caixa(150, 210, 400, 52, 'MAC', 'entrega ao vizinho, confirmação, vez de falar')}${caixa(150, 272, 400, 52, 'Física (PHY)', '2,4 GHz, 16 canais, 250 kbps')}
        <path class="ln" d="M140 12H128V188H140M140 210H128V324H140"/><text class="c" x="68" y="97">Zigbee</text><text class="c m" x="68" y="115">a norma da rede</text><text class="c" x="64" y="264">802.15.4</text><text class="c m" x="64" y="282">a norma do rádio</text>
        ${SETA}${seta(600, 40, 600, 300)}<text class="c m" x="645" y="150">ao enviar,</text><text class="c m" x="645" y="167">o dado desce</text></svg>`, T('zb3', 'p. 74 e 75'))}
      <p>As duas camadas de baixo vêm do IEEE 802.15.4, e as de cima, do Zigbee.</p>
      <h2>Perfil, cluster e endpoint</h2>
      <p>Esses três nomes aparecem na camada APS e importam quando o XBee precisa falar com produtos de outras marcas ${C('zb3|p. 78 e 79')}.</p>
      <ul><li><strong>Perfil</strong> diz o assunto geral, como automação residencial. O perfil próprio da Digi é o <code>C105</code>.</li>
      <li><strong>Cluster</strong> diz o tipo de mensagem: ligar e desligar, nível, cor.</li>
      <li><strong>Endpoint</strong> diz qual aplicação do nó recebe. Funciona como a porta em uma rede TCP/IP e vai de 1 a 240. O endpoint 0 é o ZDO, que responde perguntas sobre o próprio nó.</li></ul>
      <p>Entre módulos da Digi, você não precisa mexer em nada disso: o firmware preenche com os valores dela.</p>
      ${pergunta('Em qual camada mora o caminho da mensagem?', 'Na camada de rede (NWK), que é do Zigbee. A camada MAC só sabe entregar ao vizinho.')}`],

    papeis: ['Fundamentos', 'Papéis e topologias', () => `
      <p>Todo nó Zigbee tem um de três papéis: coordenador, roteador ou nó final ${C('zb3|p. 75 e 76', 'faludi|p. 26 e 27')}.</p>
      ${tab('Os três papéis de um nó Zigbee', ['Papel', 'O que faz', 'Pode dormir?', 'No XBee 3'], [
        ['Coordenador', 'Escolhe canal e PAN ID, cria a rede e autoriza as entradas. Só existe um por rede. Neste gateway, é o XBee da placa GongoMESH.', 'Não', '<code>CE=1</code>, <code>SM=0</code>'],
        ['Roteador', 'Mede, aciona e também repassa mensagens dos outros. Guarda as mensagens dos filhos que dormem.', 'Não', '<code>CE=0</code>, <code>SM=0</code>'],
        ['Nó final', 'Mede e aciona, mas não repassa. Fala só com o pai, que é um roteador ou o coordenador.', 'Sim', '<code>CE=0</code>, <code>SM</code> diferente de 0']], T('zb3', 'p. 75 e 76'), T('faludi', 'p. 26 e 27'))}
      <p>Na literatura, esses papéis também são chamados de ZC (<em>ZigBee Coordinator</em>), ZR (<em>ZigBee Router</em>) e ZED (<em>ZigBee End Device</em>). Quanto à capacidade, o dispositivo de funções completas (FFD) pode assumir qualquer papel, enquanto o de funções reduzidas (RFD) só pode ser nó final ${C('rogercom')}.</p>
      ${nota('<strong>Mudou no XBee 3:</strong> na Série 2 o papel vinha do firmware gravado (coordenador, roteador ou nó final). No XBee 3 o firmware é um só e o papel sai dos comandos <code>CE</code> e <code>SM</code> ' + C('zb3|p. 76', 'faludi|p. 3') + '.')}
      <h2>Desligue um roteador e veja o que acontece</h2>
      <p>O sensor E1 quer falar com o coordenador C. Comece na malha e desligue um roteador de cada vez. Depois repita na árvore.</p>
      ${figViva('Caminhos da mensagem em quatro topologias', vivo('topo'), T('faludi', 'p. 26 e 27'), T('zb3', 'p. 75 e 76'))}
      <p>Na rede real a recuperação não é instantânea. O nó percebe que a entrega falhou, tenta de novo e só então procura outra rota. E o nó final que perde o pai precisa achar outro: ele desiste do pai antigo depois de três perguntas sem resposta ${C('zb3|p. 92')}.</p>
      ${pergunta('Tenho só um coordenador e dez sensores a pilha. Isso é uma malha?', 'Não, é uma estrela. Nó final não repassa mensagem. Para ter malha é preciso haver roteadores, que ficam sempre alimentados.')}`],

    enderecos: ['Fundamentos', 'Endereços e PAN ID', () => `
      <p>Cada rádio tem mais de um endereço, como uma pessoa tem CPF, apelido e ramal ${C('faludi|p. 28 e 29', 'zb3|p. 96')}.</p>
      ${tab('Os endereços de um nó', ['Endereço', 'Exemplo', 'Muda?', 'Comando'], [
        ['64 bits', '<code>0013A200 40000001</code>', 'Nunca. Vem gravado de fábrica, é único no mundo e, nos XBee, começa com <code>0013A2</code>.', '<code>SH</code> e <code>SL</code>'],
        ['16 bits', '<code>574A</code>', 'Sim. O nó recebe ao entrar na rede e pode receber outro se sair e voltar. O do coordenador é sempre <code>0000</code>.', '<code>MY</code>'],
        ['Nome', '<code>SENSOR1</code>', 'Quando você quiser. Nada impede dois nós com o mesmo nome.', '<code>NI</code>']], T('faludi', 'p. 28 e 29'), T('zb3', 'p. 96'))}
      ${nota('Cadastre sempre pelo endereço de 64 bits. É por isso que este gateway usa o IEEE de cada nó, e não o endereço curto. ' + irPara('dispositivos', 'Ver os nós da rede'))}
      <h2>Dois destinos especiais</h2>
      <ul><li><code>00000000 00000000</code> é o coordenador, qualquer que seja o número de série dele. É o valor de fábrica de <code>DH</code> e <code>DL</code> e faz as leituras chegarem ao gateway.</li>
      <li><code>00000000 0000FFFF</code> é a rede inteira (broadcast). Use pouco: cada mensagem dessas é repetida pelos roteadores.</li></ul>
      <h2>O PAN ID é o nome da rede</h2>
      <p>Duas redes Zigbee podem viver no mesmo prédio. O que separa uma da outra é o PAN ID, e ele também existe em dois tamanhos ${C('zb3|p. 77')}.</p>
      <ul><li><strong>64 bits</strong>, no comando <code>ID</code>. É o que você configura. Com <code>ID=0</code>, o coordenador sorteia um, e os outros nós entram em qualquer rede aberta.</li>
      <li><strong>16 bits</strong>, lido em <code>OI</code>. Quem escolhe é o coordenador, e ele pode trocar se houver conflito com a rede vizinha.</li></ul>
      <p>Na Série 1, com 802.15.4, a regra era outra: o PAN ID tinha só 16 bits, e o endereço curto era escrito à mão em <code>MY</code> ${C('s1')}. Exemplos antigos que mandam configurar <code>MY</code> não valem para Zigbee.</p>
      ${nota('<strong>Caso da nossa bancada.</strong> Um nó com quatro relés obedecia aos comandos, mas o estado dele nunca aparecia no gateway. O motivo: <code>DH</code> e <code>DL</code> guardavam o endereço de outro XBee, e as leituras iam para lá. Com <code>DH=0</code> e <code>DL=0</code>, passaram a chegar. Obedecer não prova que o destino está certo, porque a resposta de um comando sempre volta para quem perguntou. ' + ir('entradas', 'Ver o envio automático'))}
      ${pergunta('O endereço de 16 bits do meu nó mudou de um dia para o outro. É defeito?', 'Não. Ele saiu e entrou de novo na rede, por exemplo depois de faltar energia, e recebeu outro. O de 64 bits continua o mesmo.')}`],

    freq: ['Fundamentos', 'Frequências de trabalho e operação', () => `
      <p>Todo rádio trabalha em uma <strong>frequência</strong>, que é o número de vezes que a onda oscila por segundo. A unidade é o hertz. O XBee 3 opera de 2,4 a 2,4835 GHz ${C('hw3|p. 9')}. Em 2,4 GHz a onda oscila 2,4 bilhões de vezes por segundo.</p>
      <p>Essa faixa é chamada de <strong>ISM</strong>, sigla em inglês para industrial, científica e médica. Ela pode ser usada sem licença, e por isso é dividida com Wi-Fi, Bluetooth e muitos outros aparelhos.</p>
      <h2>As faixas do IEEE 802.15.4</h2>
      <p>O Zigbee usa o rádio definido na norma IEEE 802.15.4. A norma prevê três faixas, e cada região do mundo usa as que a sua lei permite:</p>
      ${tab('Faixas de frequência do IEEE 802.15.4', ['Faixa', 'Onde se usa', 'Canais', 'Taxa no ar'], [
        ['868 a 868,6 MHz', 'Europa', '1 (canal 0)', '20 kb/s'], ['902 a 928 MHz', 'América do Norte e outros', '10 (canais 1 a 10)', '40 kb/s'], ['<b>2400 a 2483,5 MHz</b>', '<b>Mundo todo</b>', '<b>16 (canais 11 a 26)</b>', '<b>250 kb/s</b>']], T('rogercom'), T('ieee', 'p. iv e 17'))}
      <p>A edição de 2006 da norma acrescentou canais e taxas às faixas abaixo de 1 GHz ${C('ieee|p. iv e 13')}. Todos os módulos XBee Zigbee tratados aqui, da Série 2 ao XBee 3, trabalham na última linha: <strong>2,4 GHz</strong>. É ela que permite usar o mesmo módulo em qualquer país.</p>
      <h2>Os 16 canais, um por um</h2>
      <p>A faixa de 2,4 GHz é dividida em 16 canais. O centro de um fica a 5 MHz do centro do próximo, e cada um ocupa cerca de 2 MHz, então sobra espaço entre vizinhos.</p>
      ${fig('Os 16 canais do Zigbee em 2,4 GHz', `<svg viewBox="0 0 700 150" role="img" aria-label="Dezesseis canais, do 11 em 2405 megahertz ao 26 em 2480 megahertz, com 5 megahertz entre os centros">
        <path class="ln" d="M20 104H690"/>${Array.from({ length: 16 }, (_, i) => { const x = 46 + i * 40.5; return `<path d="M${x - 15} 104C${x - 7} 104 ${x - 9} 44 ${x} 44S${x + 7} 104 ${x + 15} 104Z" fill="var(--marca)" fill-opacity="${i === 15 ? '.35' : '.8'}"/><text class="c" x="${x}" y="122">${11 + i}</text><text class="c m" style="font-size:10px" x="${x}" y="138">${2405 + 5 * i}</text>`; }).join('')}
        <path class="ln" d="M46 34V26H86.5V34"/><text class="c m" x="66" y="18">5 MHz</text><text class="m" x="690" y="30" style="text-anchor:end">26: menos potência</text></svg>`, T('zb3', 'p. 77'), T('ieee'))}
      <p>Para achar a frequência de um canal, use a conta <strong>2405 + 5 × (canal − 11)</strong>, em MHz ${C('foster')}. O canal 20, por exemplo, fica em 2405 + 5 × 9 = 2450 MHz.</p>
      ${tab('Canais, comando CH e frequência central', ['Canal', 'CH', 'Frequência', 'Canal', 'CH', 'Frequência'], Array.from({ length: 8 }, (_, i) => [0, 8].flatMap((d) => [`<b>${11 + i + d}</b>`, `<code>${hex(11 + i + d)}</code>`, `${num(2405 + 5 * (i + d))} MHz`])), T('zb3', 'p. 77'), T('foster'))}
      <p>O rádio não fica trocando de canal. A rede inteira trabalha em um canal fixo, escolhido quando o coordenador a cria ${C('zb3|p. 77 e 80')}. Se houver interferência forte, é preciso mudar o canal da rede. ${ir('canais', 'Ver como escolher o canal')}</p>
      <h2>Como os bits viram onda</h2>
      <ul><li><strong>Modulação:</strong> O-QPSK. O rádio representa os bits mudando a fase da onda ${C('univasf|p. 12', 'ieee|p. iv')}.</li>
      <li><strong>Espalhamento:</strong> DSSS, ou sequência direta. Cada grupo de 4 bits é enviado como uma sequência de 32 pedacinhos, chamados <em>chips</em> ${C('ieee|seção 6.5')}. Se uma interferência estraga alguns, o receptor ainda reconhece a sequência.</li>
      <li><strong>Taxa no ar:</strong> 250 mil bits por segundo ${C('hw3|p. 13')}. A taxa útil é bem menor, porque há endereços, confirmações, espera pelo canal livre e repetição a cada salto.</li>
      <li><strong>Ouvir antes de falar:</strong> o rádio mede o canal e só transmite se ele estiver livre. A técnica se chama CSMA-CA ${C('ieee', 'univasf|p. 9')}.</li></ul>
      <h2>Dados de operação dos módulos</h2>
      ${tab('Condições de operação, conforme os manuais', ['', 'Série 1', 'Série 1 PRO', 'XBee 3', 'XBee 3 PRO'], [
        ['Faixa', '2,4 GHz', '2,4 GHz', '2,4 GHz', '2,4 GHz'], ['Canais', '16', '12', '16', '16'],
        ['Potência máxima', '1 mW (0 dBm)', '63 mW (18 dBm)', '6,3 mW (8 dBm)', '79 mW (19 dBm)'], ['Sensibilidade', '−92 dBm', '−100 dBm', '−103 dBm', '−103 dBm'],
        ['Alcance interno', 'até 30 m', 'até 90 m', 'até 60 m', 'até 90 m'], ['Alcance com visada', 'até 90 m', 'até 1600 m', 'até 1200 m', 'até 3200 m'],
        ['Corrente ao transmitir', '45 mA', '250 mA', '40 mA', '135 mA'], ['Corrente ao receber', '50 mA', '55 mA', '17 mA', '17 mA'],
        ['Alimentação', '2,8 a 3,4 V', '2,8 a 3,4 V', '2,1 a 3,6 V', '2,1 a 3,6 V'], ['Temperatura', '−40 a 85 °C', '−40 a 85 °C', '−40 a 85 °C', '−40 a 85 °C']], T('s1', 'p. 5'), T('hw3', 'p. 9 e 13'))}
      <p><strong>Sensibilidade</strong> é o sinal mais fraco que o módulo consegue entender. Quanto mais negativo, melhor. O alcance do manual foi estimado em campo aberto, com pouca interferência ${C('hw3|p. 13')}. Com paredes, árvores e máquinas ele cai muito.</p>
      <h2>A potência pode ser ajustada: comando PL</h2>
      ${tab('Níveis do comando PL no XBee 3', ['PL', 'XBee 3', 'XBee 3 PRO'], [['<code>0</code>', '−5 dBm', '−5 dBm'], ['<code>1</code>', '−1 dBm', '+3 dBm'], ['<code>2</code>', '+2 dBm', '+8 dBm'], ['<code>3</code>', '+5 dBm', '+15 dBm'], ['<code>4</code>', '+8 dBm', '+19 dBm']], T('zb3', 'p. 195'))}
      <p>Na bancada, com os nós lado a lado, um valor baixo é suficiente. Em campo, comece em 4. No canal 26 a potência fica limitada a 8 dBm, qualquer que seja o <code>PL</code> ${C('zb3|p. 195')}.</p>
      <h2>Quanto sinal sobra com a distância</h2>
      <p>Mesmo sem obstáculos, a onda enfraquece. Em espaço livre, a perda em dB é 32,4 + 20 × log(distância em km) + 20 × log(frequência em MHz). Veja a conta para 2450 MHz, com um XBee 3 comum transmitindo a 8 dBm e antenas sem ganho:</p>
      ${tab('Sinal recebido em espaço livre, a 2450 MHz', ['Distância', 'Perda', 'Sinal que chega', 'Folga até −103 dBm'], [10, 100, 300, 1200].map((m) => { const p = 32.44 + 20 * Math.log10(m / 1000) + 20 * Math.log10(2450); return [`${num(m)} m`, `${num(p, 1)} dB`, `${num(8 - p, 1).replace('-', '−')} dBm`, `${num(111 - p, 1)} dB`]; }), T('hw3', 'p. 13'))}
      <p>Cada vez que a distância dobra, o sinal cai 6 dB. Paredes e pessoas tiram mais. Por isso se deixa uma folga de pelo menos 10 a 20 dB no projeto, e quando ela acaba se coloca um roteador no caminho. ${ir('rotas', 'Ver o sinal em dBm')}</p>
      <h2>Frequência e antena</h2>
      <p>O comprimento da onda é a velocidade da luz dividida pela frequência. Em 2450 MHz são 300 ÷ 2450 = 0,122 m, ou <strong>12,2 cm</strong>. A antena de fio dos módulos tem perto de um quarto disso, cerca de 3 cm. É por isso que uma antena feita para 900 MHz não serve em 2,4 GHz, e que um módulo sem antena quase não fala nem escuta.</p>
      <ul><li><strong>Metal</strong> reflete e bloqueia. Não feche o módulo em caixa metálica com a antena dentro.</li><li><strong>Água</strong> absorve bem em 2,4 GHz. Tanques, plantas e pessoas contam como obstáculo.</li><li><strong>Forno de micro-ondas e Wi-Fi</strong> usam a mesma faixa. Afaste o coordenador deles.</li></ul>
      <h2>No Brasil</h2>
      <p>O uso é livre de licença, mas o equipamento precisa seguir as regras de radiação restrita da Anatel. Elas incluem as faixas de 902 a 907,5 MHz, de 915 a 928 MHz e de 2400 a 2483,5 MHz, com limite de 1 W na saída para sistemas de sequência direta ${C('anatel|itens 10.1 e 10.3.2')}. O XBee 3 fica bem abaixo disso.</p>
      <p>O módulo XBee 3 é homologado pela Anatel. O produto que leva o módulo dentro também está sujeito a ensaio ${C('hw3|p. 54 e 55')}. E, por ser faixa livre, não há proteção: o equipamento tem de aceitar a interferência dos outros e não pode atrapalhar serviços autorizados ${C('hw3|p. 55')}.</p>
      <h2>2,4 GHz ou abaixo de 1 GHz?</h2>
      ${tab('Comparação entre as duas faixas', ['', '2,4 GHz', 'Abaixo de 1 GHz'], [['Alcance e paredes', 'Menor', 'Maior, a onda contorna melhor os obstáculos'], ['Taxa', '250 kb/s', 'Menor nos rádios de 2006: 20 e 40 kb/s'], ['Canais', '16', 'Poucos'], ['Antena', 'Pequena, cerca de 3 cm', 'Maior, cerca de 8 cm'], ['Vale no mundo todo', 'Sim', 'Não, muda com o país']], T('ieee'), T('rogercom'))}
      ${nota('<strong>As duas faixas não se falam.</strong> Um módulo de 900 MHz não conversa com um de 2,4 GHz, mesmo com a mesma configuração. ' + ir('evolucao', 'Ver o Zigbee abaixo de 1 GHz'))}
      ${pergunta('O comando CH do meu nó respondeu 14. Em que frequência ele trabalha?', '14 está em hexadecimal: 1 × 16 + 4 = 20. O canal 20 fica em 2405 + 5 × 9 = 2450 MHz.')}
      ${pergunta('Troquei o XBee comum por um PRO só no gateway. O alcance dobra?', 'Só na ida. O PRO fala mais alto, mas o nó comum continua respondendo com 8 dBm. Como os dois ouvem até −103 dBm, a volta limita o enlace. Para ganhar nos dois sentidos, troque também o nó ou use um roteador.')}`],

    canais: ['Fundamentos', 'Canais e Wi-Fi', () => `
      <p>Em 2,4 GHz há 16 canais, numerados de 11 a 26. A rede inteira usa um só, escolhido pelo coordenador depois de medir a energia de cada canal permitido ${C('zb3|p. 77 e 80')}.</p>
      <p>O Wi-Fi ocupa a mesma faixa com canais bem mais largos. Clique nos canais para montar o <code>SC</code>, a máscara que diz onde o coordenador pode criar a rede.</p>
      ${figViva('Canais Zigbee e Wi-Fi na faixa de 2,4 GHz', vivo('canais') + `<div class="tz-controles" style="margin:14px 0 0"><button class="btn pequeno" data-tz-sc="32767">Todos, menos o 26</button><button class="btn pequeno" data-tz-sc="16912">Só 15, 20 e 25</button><button class="btn pequeno" data-tz-sc="65535">Todos</button></div>`, T('zb3', 'p. 77 e 80'))}
      <p>A frequência central de cada canal Zigbee é 2405 + 5 × (canal − 11) MHz. Os canais Wi-Fi 1, 6 e 11 aparecem com 22 MHz de largura.</p>
      <p>Os canais 15, 20 e 25 caem nos vãos entre os Wi-Fi 1, 6 e 11, e o 26 fica acima deles. Só que no 26 a norma dos Estados Unidos limita a potência, e o alcance cai ${C('zb3|p. 77')}. Meça o Wi-Fi do local antes de decidir, porque nem todo roteador usa 1, 6 ou 11.</p>
      ${nota('<strong>Cuidado com o hexadecimal.</strong> O comando <code>CH</code> responde em hexadecimal. <code>CH=16</code> é o canal 22, e não o 16. O canal 16 aparece como <code>10</code>.')}
      <p>Mudar o <code>SC</code> do coordenador para uma máscara sem o canal atual derruba a rede: ele sai e cria outra. Os nós que não tiverem o canal novo no <code>SC</code> deles ficam de fora ${C('zb3|p. 83')}.</p>
      ${pergunta('O coordenador tem SC=7FFF e o nó tem SC=1FFE, o padrão da Série 2. Eles sempre se encontram?', 'Nem sempre. 1FFE cobre só os canais 12 a 23. Se o coordenador escolher o 11, o 24 ou o 25, esse nó nunca acha a rede. Use a mesma máscara em todos.')}`],

    p2: ['A rede funcionando', 'A rede funcionando', () => `
      <p>A parte anterior apresentou as peças. Esta mostra as peças em movimento: o que acontece desde o momento em que o coordenador é ligado até a leitura de um sensor distante chegar, com o nó dormindo quase o tempo todo e a rede protegida.</p>
      ${fig('A vida de uma rede Zigbee', trilho([['1. Nasce', 'o coordenador cria'], ['2. Cresce', 'os nós entram'], ['3. Trabalha', 'mensagens e rotas'], ['4. Descansa', 'nós que dormem']], 'A rede nasce, cresce, trabalha e descansa'))}
      <p>Tudo isso acontece sozinho, dentro do firmware do rádio. O coordenador escolhe o canal e abre a rede, os nós pedem para entrar e recebem um endereço curto, e as rotas são descobertas quando alguém precisa enviar ${C('zb3|p. 80 a 92 e 103')}. O seu trabalho é configurar poucos comandos e saber o que olhar quando algo não funciona.</p>
      ${sumario()}
      <h2>Os comandos que mandam em cada fase</h2>
      ${tab('Comandos principais de cada fase da rede', ['Fase', 'Comandos', 'Pergunta que respondem'], [
        ['Nascer e entrar', '<code>ID</code>, <code>SC</code>, <code>NJ</code>, <code>AI</code>', 'Qual é a rede? Ela está aberta? O nó entrou?'],
        ['Enviar', '<code>DH</code>, <code>DL</code>', 'Para quem vai a leitura?'],
        ['Dormir', '<code>SM</code>, <code>SP</code>, <code>SN</code>, <code>ST</code>', 'Quanto tempo o nó dorme e quanto fica acordado?'],
        ['Proteger', '<code>EE</code>, <code>KY</code>, <code>NK</code>, <code>EO</code>', 'Quem pode entrar e quem consegue ler?']], T('zb3'))}
      ${nota('<strong>Exemplo com a BEESP MF.</strong> A placa é ligada, o rádio dela procura a rede com o PAN ID configurado, entra, recebe um endereço como <code>574A</code> e passa a enviar os sensores ao gateway. Se nada aparecer na tela, o comando <code>AI</code> diz em qual fase ela parou. ' + ir('formacao', 'Ver os códigos do AI'))}`],

    formacao: ['A rede funcionando', 'Como a rede nasce', () => `
      <p>Antes de qualquer leitura, o coordenador cria a rede e cada nó pede para entrar ${C('zb3|p. 80 a 92')}.</p>
      ${fig('A criação da rede e a entrada de um nó', `<svg viewBox="0 0 700 372" role="img" aria-label="Sequência: o coordenador mede os canais e cria a rede; o nó pergunta quem está aí; o coordenador responde com o farol; o nó pede para entrar e recebe o endereço de 16 bits">
        ${SETA}<circle class="coord" cx="180" cy="34" r="24"/><text class="c no" x="180" y="39">C</text><text class="c" x="180" y="78">Coordenador</text><circle class="rot" cx="520" cy="34" r="24"/><text class="c no" x="520" y="39">N</text><text class="c" x="520" y="78">Nó que quer entrar</text>
        <path class="ln pont" d="M180 90V360M520 90V360"/>
        ${caixa(20, 98, 320, 34, '1. Mede os canais e procura redes vizinhas')}${caixa(20, 140, 320, 34, '2. Escolhe canal e PAN ID, e abre a entrada')}
        ${seta(510, 206, 190, 206)}<text class="c" x="350" y="198">3. "Há alguma rede aqui?"</text><text class="c m" x="350" y="222">beacon request, um canal por vez</text>
        ${seta(190, 254, 510, 254)}<text class="c" x="350" y="246">4. "Sim, esta, e está aberta"</text><text class="c m" x="350" y="270">beacon, com o PAN ID</text>
        ${seta(510, 302, 190, 302)}<text class="c" x="350" y="294">5. "Posso entrar?"</text><text class="c m" x="350" y="318">association request</text>
        ${seta(190, 350, 510, 350)}<text class="c" x="350" y="342">6. "Pode. Seu endereço é 574A"</text><text class="c m" x="350" y="366">association response</text></svg>`, T('zb3', 'p. 80, 85 e 90'))}
      <p>Um roteador que já entrou também pode responder e receber o novato.</p>
      <h2>A porta de entrada: NJ</h2>
      <p>O comando <code>NJ</code> diz por quantos segundos a rede aceita gente nova. No XBee 3 o padrão é <code>FE</code>, 254 segundos. Depois disso a rede fecha, e um nó novo recebe o código 23. Para abrir de novo, aperte duas vezes o botão de comissionamento ou envie <code>CB2</code> ${C('zb3|p. 82 e 178')}.</p>
      ${nota('<strong>NJ=FF deixa a rede aberta para sempre.</strong> É prático na bancada, mas fica fora do padrão Zigbee 3.0, e qualquer um pode entrar. Em campo, feche ' + C('zb3|p. 82 e 124') + '.')}
      <h2>O nó não entra. O que o AI diz?</h2>
      <p>O comando <code>AI</code> guarda o resultado da última tentativa ${C('zb3|p. 183')}.</p>
      ${tab('Respostas do comando AI', ['AI', 'Significa', 'O que fazer'], [
        ['<code>00</code>', 'Entrou, ou criou a rede.', 'Nada.'],
        ['<code>21</code>', 'Não ouviu nenhuma rede.', 'Conferir se o coordenador está ligado, a distância e o <code>SC</code>.'],
        ['<code>22</code>', 'Ouviu redes, mas nenhuma serve.', 'Conferir o <code>ID</code> e o <code>SC</code>. O <code>ZS</code> também precisa ser igual em todos.'],
        ['<code>23</code>', 'Achou a rede, mas ela está fechada.', 'Abrir a entrada com <code>CB2</code>.'],
        ['<code>AF</code>', 'A rede exige uma chave.', 'Conferir <code>EE</code> e <code>KY</code>.'],
        ['<code>FF</code>', 'Ainda está iniciando.', 'Esperar alguns segundos.']], T('zb3', 'p. 183'))}
      ${nota('<strong>Caso da nossa bancada.</strong> Um nó respondia <code>AI=21</code> mesmo ao lado do gateway, e a pesquisa não achava ninguém. O coordenador estava <strong>sem antena</strong>. Antes de mexer na configuração, confira a antena dos dois rádios e se o módulo está bem encaixado no soquete.')}
      <p>Mudou <code>ID</code>, <code>SC</code>, <code>ZS</code> ou a segurança? O nó sai da rede e tenta de novo com os valores novos. Grave com <code>WR</code>, senão tudo volta ao que era na próxima queda de energia ${C('zb3|p. 88 e 89')}.</p>
      ${pergunta('Por que a rede some se eu trocar o módulo do coordenador por outro novo?', 'O módulo novo cria outra rede, com outro PAN ID de 16 bits. Em rede sem segurança dá para copiar OP, OI, CH e ZS do antigo para ID, II, SC e ZS do novo, com o antigo desligado. Com segurança ligada, esse atalho não serve.')}`],

    rotas: ['A rede funcionando', 'Rotas e confirmações', () => `
      <p>Quando o destino está longe, a mensagem viaja aos saltos. O Zigbee tem três formas de achar o caminho ${C('zb3|p. 103')}.</p>
      ${tab('Formas de encontrar o caminho', ['Método', 'Como funciona', 'Quando usar'], [
        ['Malha AODV', 'Quem quer enviar pergunta pela rede: "alguém sabe chegar em X?". A resposta volta pelo melhor caminho, e cada nó guarda só o próximo salto.', 'Redes de até uns 40 nós.'],
        ['Muitos para um', 'O gateway envia um aviso, e todos aprendem o caminho até ele de uma vez.', 'Muitos sensores enviando para um gateway só.'],
        ['Rota na origem', 'A mensagem já leva a lista completa dos saltos.', 'Redes com mais de 40 nós.']], T('zb3', 'p. 103'))}
      ${fig('Descoberta de rota entre os nós A e B', `<svg viewBox="0 0 700 226" role="img" aria-label="A pergunta de rota se espalha por todos os roteadores e a resposta volta por um só caminho">
        ${SETA}<text x="20" y="20">A pergunta se espalha</text><text x="372" y="20">A resposta volta por um caminho</text>
        ${[0, 352].map((d) => `<path class="ln" d="M${50 + d} 120L${150 + d} 65L${240 + d} 65L${310 + d} 120M${50 + d} 120L${150 + d} 180L${240 + d} 180L${310 + d} 120M${150 + d} 65L${240 + d} 180"/>`).join('')}
        <path class="via" d="M662 120L592 65L502 65L402 120"/>
        <text class="c m" x="86" y="78">?</text><text class="c m" x="86" y="164">?</text><text class="c m" x="195" y="56">?</text><text class="c m" x="195" y="197">?</text><text class="c m" x="290" y="84">?</text><text class="c m" x="290" y="162">?</text>
        ${[0, 352].map((d) => [['A', 50, 120], ['R1', 150, 65], ['R2', 240, 65], ['R3', 150, 180], ['R4', 240, 180], ['B', 310, 120]].map(([n, x, y]) => `<circle class="${n === 'B' ? 'coord' : 'rot'}" cx="${x + d}" cy="${y}" r="19"/><text class="c no" x="${x + d}" y="${y + 5}">${n}</text>`).join('')).join('')}</svg>`, T('zb3', 'p. 105 e 106'))}
      <p>O nó A procura o B. Todos repassam a pergunta, e a resposta volta pelo caminho de menor custo.</p>
      <h2>Duas confirmações diferentes</h2>
      <ul><li><strong>Do vizinho (MAC):</strong> cada salto é confirmado. Sem resposta, o rádio repete até quatro vezes.</li>
      <li><strong>Do destino (APS):</strong> quem enviou espera a confirmação do destino final. Sem ela, repete até duas vezes.</li></ul>
      <p>Por isso o frame <code>8B</code>, com o resultado do envio, vale mais que "eu mandei". O código <code>00</code> quer dizer que o destino confirmou. Em broadcast ninguém confirma, e o resultado é sempre <code>00</code> ${C('zb3|p. 106 e 285')}.</p>
      ${nota('<strong>Link que só funciona para um lado.</strong> Um módulo PRO alcança longe, mas pode não ouvir a resposta de um módulo comum. Os roteadores trocam avisos periódicos para medir os dois sentidos e evitar esse caminho ' + C('zb3|p. 103 e 104') + '.')}
      <h2>Quanto cabe em uma mensagem</h2>
      <p>No XBee 3 em modo API, até 255 bytes para um destino e 84 bytes em broadcast. O módulo divide a mensagem grande em até cinco pedaços e remonta no destino ${C('zb3|p. 112')}.</p>
      <h2>A força do sinal, em dBm</h2>
      <p>O comando <code>DB</code> diz com que força chegou o último pacote. A resposta vem em hexadecimal e sem o sinal de menos: <code>50</code> vale 80, ou seja, −80 dBm ${C('zb3|p. 198')}. O número é sempre negativo, e quanto mais perto de zero, mais forte.</p>
      <p>A tela ${irPara('dispositivos', 'Dispositivos')} lê esse valor de cada nó, a cada minuto, enquanto está aberta. As faixas abaixo foram escolhidas para este gateway. Não são uma norma.</p>
      ${tab('Como o gateway classifica o sinal', ['Faixa', 'Na tela', 'Exemplo da bancada'], [
        ['de 0 a −65 dBm', 'Forte', '−62 dBm (<code>DB=3E</code>)'], ['de −66 a −80 dBm', 'Bom', '−80 dBm (<code>DB=50</code>)'], ['de −81 a −90 dBm', 'Fraco', ''], ['abaixo de −90 dBm', 'Muito fraco', '']], T('zb3', 'p. 198'))}
      <p>Dá para comparar os dois exemplos. Cada 10 dBm a menos significa dez vezes menos potência recebida. De −62 para −80 são 18 dBm, ou cerca de 63 vezes menos, e ainda assim os dois nós funcionavam.</p>
      ${fig('O DB mede só o último salto', `<svg viewBox="0 0 700 132" role="img" aria-label="O nó passa por um roteador até o coordenador. O valor lido no nó é o do trecho entre ele e o roteador">
        ${caixa(6, 40, 150, 52, 'Coordenador', 'gateway')}${caixa(276, 40, 150, 52, 'Roteador', 'repassa')}${caixa(544, 40, 150, 52, 'Nó', 'aqui se lê o DB')}
        <path class="ln pont" d="M158 66H274"/><path class="via" d="M428 66H542"/><text class="c m" x="216" y="112">este trecho não aparece</text><text class="c" x="485" y="30">−62 dBm</text><text class="c m" x="485" y="112">só este é medido</text></svg>`, T('zb3', 'p. 198'))}
      ${nota('<strong>Sinal forte não garante o caminho inteiro.</strong> Se a mensagem passa por um roteador, o valor é o do trecho entre o nó e esse roteador. O resto do caminho pode estar ruim ' + C('zb3|p. 198') + '.')}
      ${pergunta('Recebi 8B com entrega 21. O que houve?', 'O destino final não confirmou. Ele pode estar desligado, fora do alcance ou dormindo por mais tempo do que a mensagem espera.')}`],

    sono: ['A rede funcionando', 'Nós que dormem', () => `
      <p>Um XBee 3 comum gasta cerca de 17 mA ouvindo, 40 mA transmitindo em potência máxima e 2 µA dormindo ${C('hw3|p. 13')}. Quem decide a vida da pilha é o tempo acordado.</p>
      ${fig('O pai guarda as mensagens enquanto o filho dorme', `<svg viewBox="0 0 700 196" role="img" aria-label="Linha do tempo: o nó dorme, acorda, pergunta ao pai se há mensagem, recebe e volta a dormir">
        ${SETA}<text x="14" y="52">Nó final</text><text x="14" y="152">Pai</text>
        <path class="ln" style="stroke:var(--marca);stroke-width:2.5" d="M90 66H200V30H310V66H510V30H570V66H680"/><path class="ln" d="M90 156H680"/>
        <text class="c m" x="145" y="58">dorme (SP)</text><text class="c m" x="255" y="22">acordado (ST)</text><text class="c m" x="410" y="58">dorme</text><text class="c m" x="540" y="22">acordado</text>
        ${seta(212, 70, 212, 150)}<text class="m" x="120" y="102">"Tem algo</text><text class="m" x="120" y="118">para mim?"</text>
        ${seta(262, 150, 262, 70)}<text class="m" x="272" y="112">"Tenho, tome"</text>
        ${seta(430, 190, 430, 162)}<text class="m" x="312" y="184">chega um comando</text><text class="m" x="440" y="146">o pai guarda</text>${seta(545, 150, 545, 70)}<text class="m" x="555" y="112">entrega</text></svg>`, T('zb3', 'p. 149 e 154'))}
      ${tab('Comandos de sono', ['Comando', 'O que define', 'Faixa no XBee 3'], [
        ['<code>SM</code>', 'O modo: 0 não dorme, 1 dorme pelo pino, 4 dorme por ciclo, 5 por ciclo e acorda pelo pino, 6 controlado por MicroPython.', '0, 1, 4, 5, 6'],
        ['<code>SP</code>', 'O tempo de cada período, em unidades de 10 ms.', '<code>20</code> a <code>AF0</code> (0,32 a 28 s)'],
        ['<code>SN</code>', 'Quantos períodos juntar no sono estendido.', '<code>1</code> a <code>FFFF</code>'],
        ['<code>ST</code>', 'Quanto tempo fica acordado depois de receber algo, em ms.', '<code>1</code> a <code>FFFF</code>'],
        ['<code>SO</code>', 'Opções: 2 fica acordado o <code>ST</code> inteiro, 4 liga o sono estendido.', 'soma dos bits']], T('zb3', 'p. 157 a 159 e 210'))}
      <h2>Calcule os comandos</h2>
      <div class="card"><div class="tz-controles"><label class="campo">Acordar a cada (segundos)<input type="number" min="1" max="604800" data-tz-intervalo value="${E.intervalo}"></label>${[10, 60, 300, 3600].map((s) => `<button class="btn" data-tz-seg="${s}">${s < 60 ? s + ' s' : s < 3600 ? s / 60 + ' min' : '1 h'}</button>`).join('')}</div>${vivo('sono')}</div>
      ${nota('Ajuste o <code>SP</code> do coordenador e dos roteadores para o maior <code>SP</code> dos nós que dormem. É ele que diz por quanto tempo o pai guarda as mensagens ' + C('zb3|p. 159') + '.')}
      <p>Há exemplos com <code>SP=1770</code> para dormir 60 segundos ${C('mascara')}. Esse valor serve para outros XBee, mas passa do limite do Zigbee, que é <code>AF0</code> ${C('zb3|p. 158')}. Aqui, 60 segundos pedem <code>SP</code> e <code>SN</code> juntos.</p>
      ${pergunta('Coloquei um botão com IC em um nó que dorme e alguns apertos se perdem. Por quê?', 'A detecção de mudança só funciona com o nó acordado. Se o botão for apertado e solto durante o sono, ninguém vê. Use um nó sempre alimentado, ou o SM=5 com o botão ligado ao pino que acorda o módulo.')}`],

    seguranca: ['A rede funcionando', 'Segurança', () => `
      <p>De fábrica, o XBee 3 cria uma rede <strong>sem criptografia</strong>, opção que serve para desenvolver, e não para o produto instalado ${C('zb3|p. 122')}. Com o gateway ligado à internet, uma rede de rádio aberta vira porta de entrada.</p>
      <h2>Duas chaves, duas funções</h2>
      ${tab('As duas chaves da rede', ['Chave', 'Para que serve', 'Comando'], [
        ['Chave de rede', 'Cifra tudo o que passa no ar. É a mesma em todos os nós.', '<code>NK</code>, só no coordenador. Deixe em 0 para ele sortear.'],
        ['Chave de link', 'Protege a entrega da chave de rede a quem está entrando.', '<code>KY</code>, igual em todos os nós.']], T('zb3', 'p. 122 a 124'))}
      <p>As duas usam AES de 128 bits. No modelo com central de confiança, o coordenador guarda as chaves e decide quem entra ${C('zb3|p. 122 a 124')}.</p>
      <h2>Receita para uma rede protegida</h2>
      ${tab('Configuração de uma rede protegida', ['Comando', 'Coordenador', 'Demais nós', 'Motivo'], [
        ['<code>EE</code>', '1', '1', 'Liga a criptografia.'],
        ['<code>EO</code>', '2', '2', 'Usa o coordenador como central de confiança.'],
        ['<code>KY</code>', 'uma chave sua', 'a mesma chave', 'Só entra quem a conhece.'],
        ['<code>NK</code>', '0', 'não se aplica', 'Chave de rede sorteada, que ninguém lê.'],
        ['<code>NJ</code>', '0, ou menos que FF', '0', 'Fecha a entrada. Abra com <code>CB2</code> só ao instalar.']], T('zb3', 'p. 125 a 127'))}
      ${nota('<strong>Planeje antes de aplicar.</strong> Mudar a segurança derruba a rede inteira até todos os nós terem a mesma configuração. Comece pelos nós mais distantes e deixe o coordenador por último. Módulos S2 e S2B têm limitações em rede com central de confiança: teste um antes ' + C('migra') + '.')}
      <h2>O que o Zigbee 3.0 trouxe</h2>
      <p>Cada módulo sai de fábrica com um <strong>código de instalação</strong>, lido em <code>I?</code>. Quem instala informa esse código ao coordenador, por fora do rádio, e a chave de entrada passa a ser única para aquele nó. É a forma mais segura de entrar na rede ${C('zb3|p. 123')}.</p>
      ${pergunta('Posso anotar o KY lendo de um módulo já configurado?', 'Não. O KY só aceita gravação, e o módulo não o mostra. Guarde a chave em lugar seguro quando criar a rede.')}`],

    p3: ['Módulos da Digi', 'Módulos da Digi', () => `
      <p>XBee é o nome de uma família de módulos de rádio da Digi International. Por fora, as gerações com pinos são quase iguais e usam o mesmo soquete, mas por dentro mudaram muito ${C('faludi|p. 3', 'hw3|p. 9 a 14')}. Esta parte ajuda a reconhecer o módulo que está na sua mão e a escolher como ele vai conversar com o Raspberry, o Arduino ou o PC.</p>
      ${fig('As três escolhas de um módulo XBee', trilho([['1. O módulo', 'Série 1, S2C, XBee 3'], ['2. O firmware', 'Zigbee ou outro'], ['3. O modo', 'transparente ou API']], 'Escolha do módulo, do firmware e do modo'))}
      <p>Para dois módulos conversarem pelo ar, o firmware precisa ser do mesmo protocolo. O modo da serial é outra escolha, e cada módulo pode ter o seu: neste gateway, só o coordenador precisa estar em modo API ${C('zb3|p. 170')}.</p>
      ${sumario()}
      <h2>Qual módulo usar em cada lugar</h2>
      ${tab('Sugestão de módulo para este gateway', ['Onde', 'Módulo', 'Configuração'], [
        ['Placa GongoMESH (coordenador)', 'XBee 3 ou S2C com firmware Zigbee', '<code>CE=1</code>, <code>AP=1</code>, <code>SM=0</code>'],
        ['BEESP MF com botões, relés e PWM', 'XBee 3 com firmware Zigbee', '<code>CE=0</code>, <code>SM=0</code>. Funciona também como roteador'],
        ['BEESP MF com pilha, só sensores', 'XBee 3 com firmware Zigbee', '<code>CE=0</code>, <code>SM=4</code>'],
        ['Projetos antigos com Série 1', 'Série 1', 'Não entra nesta rede: o protocolo é outro']], T('zb3', 'p. 76'), T('faludi', 'p. 3'))}
      <p>Os nós da rede são configurados pelas telas ${irPara('xbee', 'Configurar XBee')} e ${irPara('config', 'Pinos da BEESP MF')}.</p>`],

    modulos: ['Módulos da Digi', 'Da Série 1 ao XBee 3', () => `
      <p>Na versão com pinos, os módulos são parecidos por fora e usam o mesmo encaixe de 20 pinos, mas mudaram muito por dentro. Saber qual você tem evita horas de teste ${C('faludi|p. 3', 'hw3|p. 9 a 14', 's1|p. 5')}.</p>
      ${tab('Comparação entre as gerações de XBee', ['', 'Série 1', 'Série 2 (S2, S2B, S2C)', 'XBee 3'], [
        ['Protocolo', '802.15.4 ou DigiMesh', 'Zigbee (ZNet 2.5, depois ZB). O S2C também aceita os outros', 'Zigbee, 802.15.4 ou DigiMesh, à escolha'],
        ['Fala Zigbee?', 'Não', 'Sim', 'Sim, Zigbee 3.0'],
        ['Papel na rede', 'Um firmware só', 'Na S2, um firmware por papel', 'Um firmware só, papel em <code>CE</code> e <code>SM</code>'],
        ['Entradas analógicas', 'Até 7, referência no pino VREF', '4, de 0 a 1,2 V', '4, de 0 a 1,25 V, 2,5 V ou VCC, pelo <code>AV</code>'],
        ['Saída PWM', '2', 'Nenhuma na S2', '2'],
        ['Programa no módulo', 'Não', 'Só na versão programável', 'MicroPython'],
        ['Bluetooth', 'Não', 'Não', 'Sim, para configurar pelo celular'],
        ['Potência, comum e PRO', '1 mW e 63 mW', 'varia com a versão', '6,3 mW e 79 mW'],
        ['Consumo dormindo', 'menos de 10 µA', 'varia com a versão', '2 µA']], T('s1', 'p. 5'), T('hw3', 'p. 9 a 14'), T('faludi', 'p. 3'))}
      ${nota('<strong>Série 1 e Série 2 não conversam entre si.</strong> O encaixe é igual, mas o protocolo é outro ' + C('faludi|p. 3') + '. Já o XBee 3 com firmware 802.15.4 fala com a Série 1 ' + C('m802|p. 13') + '.')}
      <h2>Do S2C para o XBee 3: o que conferir</h2>
      <p>O XBee 3 encaixa no lugar do S2C, mas quatro detalhes mudam ${C('migra', 'zb3|p. 216')}.</p>
      <ul><li><strong>Leitura analógica:</strong> a referência de fábrica passou de 1,2 V para 1,25 V. A mesma tensão dá uma contagem uns 4% menor. Quem usa a fórmula antiga lê errado.</li>
      <li><strong>Entrada na rede:</strong> <code>NJ</code> fecha depois de 254 segundos.</li>
      <li><strong>Segurança:</strong> o padrão de <code>EO</code> agora é central de confiança.</li>
      <li><strong>Sono pelo pino:</strong> só funciona com <code>D8=1</code>.</li></ul>
      <p>Este gateway lê o <code>AV</code> de cada nó e corrige a conta sozinho.</p>
      <h2>Zigbee ou DigiMesh?</h2>
      <p>O DigiMesh é a malha própria da Digi. Todos os nós são iguais, não há coordenador nem pai e filho, e a rede inteira pode dormir e acordar junto. Em troca, só fala com módulos da Digi. O Zigbee é padrão aberto, conversa com outras marcas e é o que este gateway usa ${C('dm|p. 91 e 106')}.</p>
      <h2>Formatos e antenas</h2>
      <p>O XBee 3 existe com pinos (o que encaixa na BEESP MF), para solda em superfície e na versão micro. A antena pode ser impressa na placa, de chip ou por conector U.FL ou RPSMA ${C('hw3|p. 9')}. Dentro de caixa metálica, use conector e antena externa.</p>
      ${pergunta('Tenho módulos S2 funcionando. Preciso trocar tudo por XBee 3?', 'Não de uma vez. Eles convivem na mesma rede Zigbee. Em rede mista, deve-se ligar o bit 4 do C8 nos XBee 3, para o cálculo das rotas não dar preferência aos módulos antigos ' + C('zb3|p. 181') + '.')}`],

    modos: ['Módulos da Digi', 'Modo transparente e API', () => `
      <p>O XBee conversa com o Raspberry, o Arduino ou o PC pela serial. O comando <code>AP</code> escolhe o jeito ${C('zb3|p. 68 e 200')}.</p>
      ${tab('Modos da porta serial', ['AP', 'Modo', 'Como é'], [
        ['0', 'Transparente', 'O que entra na serial sai no rádio. Parece um cabo sem fio. Para configurar, digite <code>+++</code>, espere <code>OK</code> e envie comandos como <code>ATID</code>.'],
        ['1', 'API', 'Tudo vai em pacotes, os frames. Cada um diz o tipo, quem enviou e se está íntegro.'],
        ['2', 'API com escape', 'Igual ao 1, mas protege os bytes especiais <code>7E</code>, <code>7D</code>, <code>11</code> e <code>13</code>.'],
        ['4', 'MicroPython', 'A serial vira o terminal do Python. Só no XBee 3.']], T('zb3', 'p. 68 e 200'))}
      <h2>Por que o gateway usa API</h2>
      <p>No modo transparente, o texto "24,5" chega sem dizer de qual sensor veio. Na API, o frame traz o endereço de quem enviou. Ela também permite configurar um nó à distância, saber se a mensagem foi entregue e receber leituras de pinos, que só saem na serial de quem está em modo API ${C('univasf|p. 16', 'zb3|p. 168')}.</p>
      ${nota('Só o coordenador precisa estar em API. Os nós de sensores podem ficar em qualquer modo e, mesmo assim, enviam leituras e aceitam comandos remotos ' + C('mascara') + '.')}
      <h2>O escape do AP=2</h2>
      <p>Para mandar um byte especial, o módulo coloca <code>7D</code> na frente e troca o byte por ele mesmo XOR <code>20</code>. Assim, <code>13</code> vira <code>7D 33</code>. O tamanho e o checksum continuam calculados com os bytes originais. O <code>AP=1</code> é o recomendado para a maioria dos casos ${C('zb3|p. 235 a 237')}.</p>
      ${pergunta('Em AP=1, digitei +++ e nada aconteceu. O módulo travou?', 'Provavelmente não. No firmware usado neste gateway, o +++ é ignorado em modo API. Configure por frames, como faz a tela Configurar XBee.')}`],

    p4: ['O frame por dentro', 'O frame por dentro', () => `
      <p>Quando um botão da BEESP MF é apertado ou um sensor é lido, o que chega ao gateway não é "temperatura 25". Chega uma fila de bytes, chamada <strong>frame</strong>. Esta parte ensina a ler essa fila com calma, um pedaço por vez, até você olhar para os números e enxergar o sensor. Os exemplos vêm da BEESP MF, e alguns foram capturados na bancada da SiriNEO.</p>
      ${fig('Do sensor à tela', trilho([['Sensor', 'temperatura, luz'], ['Contagem', '0 a 1023'], ['Frame', 'bytes no ar'], ['Gateway', 'abre e converte'], ['Tela', '25,0 °C']], 'Sensor, contagem, frame, gateway e tela'))}
      <p>São só três ideias, e cada capítulo cuida de uma. O <strong>frame</strong> é o envelope. A <strong>máscara de bits</strong> é a lista do que há dentro dele. A <strong>conversão</strong> transforma a contagem em volts, graus ou porcentagem ${C('zb3|p. 168 a 170 e 235')}.</p>
      ${sumario()}
      <h2>Um pouco de hexadecimal antes de começar</h2>
      <p>Os bytes são escritos em hexadecimal, uma forma curta de contar que usa 16 símbolos: de 0 a 9 e depois A, B, C, D, E e F, que valem de 10 a 15. Cada byte tem dois símbolos. O da esquerda vale 16 vezes mais que o da direita.</p>
      ${tab('Como converter um byte para decimal', ['Byte', 'Conta', 'Decimal'], [['<code>0F</code>', '0 × 16 + 15', '15'], ['<code>18</code>', '1 × 16 + 8', '24'], ['<code>66</code>', '6 × 16 + 6', '102'], ['<code>FF</code>', '15 × 16 + 15', '255']])}
      <p>Quando um valor ocupa dois bytes, o primeiro vale 256 vezes mais. Assim, <code>02 66</code> é 2 × 256 + 102 = 614. É só essa conta que você vai usar nos próximos capítulos.</p>`],


    frame: ['O frame por dentro', 'Leia um frame byte a byte', () => `
      <p>Um frame é como uma carta em um envelope. Tem um aviso de início, o tamanho, o conteúdo e uma conferência no fim. Sem isso, quem recebe não saberia onde termina um valor e começa o outro ${C('faludi|p. 114 a 118')}.</p>
      ${fig('A estrutura de todo frame de API', `<svg viewBox="0 0 700 106" role="img" aria-label="Estrutura: início 7E, tamanho em 2 bytes, tipo, dados e checksum">
        ${caixa(6, 12, 84, 52, '7E', 'início')}${caixa(98, 12, 110, 52, '2 bytes', 'tamanho')}${caixa(216, 12, 100, 52, '1 byte', 'tipo')}${caixa(324, 12, 260, 52, 'depende do tipo', 'conteúdo')}${caixa(592, 12, 102, 52, '1 byte', 'checksum')}
        <path class="ln" d="M216 74V84H584V74"/><text class="c m" x="400" y="101">o tamanho e o checksum contam só esta parte</text></svg>`, T('zb3', 'p. 235'))}
      <h2>Passo a passo com a BEESP MF</h2>
      <p>Uma BEESP MF com os quatro sensores ligados enviou o frame abaixo. São 28 bytes. O número pequeno em cima é a posição de cada um, contada a partir de zero. Clique em Avançar e leia um pedaço por vez.</p>
      ${figViva('Leitura guiada de um frame da BEESP MF', vivo('passos'), T('zb3', 'p. 293 a 295'), T('beesp'))}
      <h2>Os quatro valores analógicos, lado a lado</h2>
      <p>Os sensores chegam sempre na ordem AD0, AD1, AD2, AD3, com dois bytes cada ${C('zb3|p. 170')}. A primeira conta é igual para todos: primeiro byte × 256 + segundo byte. Depois, cada sensor tem a sua.</p>
      ${tab('Os sensores da BEESP MF dentro do frame', ['Canal e sensor', 'Bytes', 'Contagem', 'Tensão', 'Valor final'], [
        ['AD0, potenciômetro 2', '<code>02 00</code>', '2 × 256 + 0 = <b>512</b>', '625,6 mV', '512 ÷ 1023 = <b>50,0 %</b>'],
        ['AD1, potenciômetro 1', '<code>02 FF</code>', '2 × 256 + 255 = <b>767</b>', '937,2 mV', '767 ÷ 1023 = <b>75,0 %</b>'],
        ['AD2, luz (LDR)', '<code>01 33</code>', '1 × 256 + 51 = <b>307</b>', '375,1 mV', '100 − 30,0 = <b>70,0 %</b>'],
        ['AD3, temperatura (TMP36)', '<code>02 66</code>', '2 × 256 + 102 = <b>614</b>', '750,2 mV', '(750,2 − 500) ÷ 10 = <b>25,0 °C</b>']], T('zb3', 'p. 168 a 170'), T('beesp'))}
      <p>A tensão sai de contagem ÷ 1023 × referência. No quadro a referência é 1250 mV, a de fábrica do XBee 3 ${C('zb3|p. 168')}.</p>
      ${nota('<strong>A referência muda o resultado.</strong> Na Série 2 ela é 1200 mV ' + C('mascara') + '. A mesma contagem 614 vira 720,2 mV, e a temperatura cai para 22,0 °C. Os potenciômetros e a luz não mudam, porque são porcentagem da escala. O gateway já usa a referência certa de cada nó.')}
      <p>${irPara('analogica', 'Comparar com a leitura ao vivo')}</p>
      <h2>Quando um botão é apertado</h2>
      <p>Os botões da BEESP MF são digitais: só existem dois estados, e não há contagem. O frame fica mais curto, com 22 bytes:</p>
      ${codigo('Frame do botão PB-3', '7E 00 12 92 00 13 A2 00 40 00 00 01 57 4A 01 01 0C 90 00 0C 80 AC')}
      ${tab('O que muda no frame de um botão', ['Bytes', 'Campo', 'Leitura'], [
        ['<code>0C 90</code>', 'Máscara digital', 'Os quatro botões estão nesta leitura: DIO11, DIO10, DIO7 e DIO4.'],
        ['<code>00</code>', 'Máscara analógica', 'Nenhum sensor. Não há valores analógicos no fim.'],
        ['<code>0C 80</code>', 'Leitura digital', 'Só o DIO4 está em 0. Ele é o PB-3, e nesta placa apertado é nível baixo.'],
        ['<code>AC</code>', 'Checksum', 'Confere.']], T('zb3', 'p. 293 e 294'), T('beesp'))}
      <p>Compare <code>0C 90</code> com <code>0C 80</code>: a diferença é um único bit, o do botão apertado. O próximo capítulo mostra como achar esse bit. ${ir('mascaras', 'Ir para Máscaras de bits')}</p>
      <h2>Frame real 1: quatro relés ligados</h2>
      <p>Este frame chegou de um nó da bancada com quatro relés. O número de série foi trocado, e por isso o checksum também mudou:</p>
      ${codigo('Frame dos quatro relés ligados', emHex(REAL.ligados))}
      <p>A máscara é a mesma dos botões, <code>0C 90</code>. A diferença é que aqui os pinos estão configurados como <strong>saída</strong>. O XBee também lê os pinos de saída e conta em que estado eles estão ${C('zb3|p. 223')}. Se o relé HK2 for desligado, a leitura seguinte muda só em um bit:</p>
      ${tab('O estado dos relés antes e depois de desligar o HK2', ['Leitura digital', 'HK1 (DIO11)', 'HK2 (DIO10)', 'HK3 (DIO7)', 'HK4 (DIO4)'], [
        ['<code>0C 90</code>, antes', 'ligado', 'ligado', 'ligado', 'ligado'], ['<code>08 90</code>, depois', 'ligado', '<b>desligado</b>', 'ligado', 'ligado']], T('zb3', 'p. 294'), T('beesp'))}
      ${nota('<strong>Mesmo pino, sentido contrário.</strong> Na BEESP MF, o relé e o botão dividem o pino. Na saída, 1 é relé ligado. Na entrada, 1 é botão solto. O frame <code>92</code> não diz se o pino é entrada ou saída, e por isso o gateway lê antes a configuração do nó. Repare também que a ordem não é igual: o DIO7 é o relé HK3 e o botão PB-4, e o DIO4 é o relé HK4 e o botão PB-3.')}
      <h2>Frame real 2: um sensor parado no máximo</h2>
      <p>Outro nó da bancada enviou os quatro canais analógicos:</p>
      ${codigo('Frame com os quatro canais analógicos', emHex(REAL.ana))}
      ${tab('Leitura dos quatro canais do frame real', ['Canal e sensor', 'Bytes', 'Contagem', 'O que dizer'], [
        ['AD0, potenciômetro 2', '<code>03 04</code>', '3 × 256 + 4 = <b>772</b>', '75,5 % do giro'],
        ['AD1, potenciômetro 1', '<code>00 45</code>', '0 × 256 + 69 = <b>69</b>', '6,7 % do giro'],
        ['AD2, luz (LDR)', '<code>03 FF</code>', '3 × 256 + 255 = <b>1023</b>', 'No máximo. A conta dá luz de 0 %, mas é preciso desconfiar.'],
        ['AD3, temperatura (TMP36)', '<code>01 1A</code>', '1 × 256 + 26 = <b>282</b>', 'Depende da referência, veja abaixo.']], T('zb3', 'p. 168 a 170'), T('beesp'))}
      <p><strong>Contagem 1023</strong> quer dizer "daqui para cima não consigo medir". Pode ser escuro de verdade, mas também jumper fora do lugar, sensor desligado ou tensão acima da referência. Faça um teste: ilumine o LDR. Se o número não se mexer, confira o jumper e o <code>AV</code>.</p>
      <p><strong>Contagem 282</strong> só vira temperatura quando se sabe a referência do nó. Veja a mesma contagem com quatro referências:</p>
      ${tab('A contagem 282 com cada referência', ['Referência', 'Tensão', 'Temperatura', 'Faz sentido?'], [
        ['Série 2, 1200 mV', '330,8 mV', '−16,9 °C', 'Não'], ['XBee 3 com <code>AV=0</code>, 1250 mV', '344,6 mV', '−15,5 °C', 'Não'],
        ['XBee 3 com <code>AV=1</code>, 2500 mV', '689,1 mV', '18,9 °C', 'Possível'], ['XBee 3 com <code>AV=2</code>, alimentação de 3000 mV', '827,0 mV', '<b>32,7 °C</b>', '<b>Sim</b>']], T('zb3', 'p. 168'))}
      <p>Isso aconteceu na bancada: o <code>AV</code> foi mudado para 2, o programa continuou usando 1200 mV, e a tela caiu de 32 °C para −17 °C. O sensor estava bom. Com <code>AV=2</code> a referência é a alimentação do módulo, que se lê com o comando <code>%V</code>. Hoje o gateway lê os dois valores e faz a conta certa.</p>
      ${nota('<strong>O valor do PWM não vem no frame 92.</strong> Ele traz só estados digitais e contagens analógicas ' + C('zb3|p. 293 a 295') + '. Para saber o brilho de um LED, o gateway pergunta o <code>M0</code> ou o <code>M1</code> ao nó.')}
      <h2>Abra um frame seu</h2>
      <p>Escolha um exemplo ou copie um frame do <strong>Terminal</strong>, no rodapé do painel. Lá cada dispositivo tem uma cor fixa, o nome aparece antes do frame e os valores já lidos ficam à direita. Clique na linha, depois em <strong>Copiar</strong>, e cole aqui para conferir. O ${irPara('console', 'Console')} também serve. Clique em um grupo de bytes para achar a linha dele. Troque um dígito e veja o checksum acusar.</p>
      <div class="card"><div class="tz-controles"><label class="campo" style="flex:1 1 260px">Exemplo<select data-tz-exemplo style="width:100%"><option value="">Frame digitado</option>${EX.map(([n, b], i) => `<option value="${i}" ${emHex(b) === E.frame ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="campo">Referência do módulo<select data-tz-vref>${opVref()}</select></label>${campoVdd()}</div>
        <label class="campo">Frame em hexadecimal<textarea class="tz-frame-in" data-tz-frame spellcheck="false" autocomplete="off">${esc(E.frame)}</textarea></label>${vivo('frame')}</div>
      <h2>Como se calcula o checksum</h2>
      <ol><li>Some todos os bytes do tipo em diante. Deixe de fora o <code>7E</code> e o tamanho.</li><li>Fique só com os dois últimos dígitos hexadecimais da soma.</li><li>Subtraia de <code>FF</code> ${C('zb3|p. 237', 'titus|apêndice B')}.</li></ol>
      <p>Um exemplo curto é o frame que pesquisa os nós da rede, <code>7E 00 04 08 01 4E 44 64</code>. A soma é 08 + 01 + 4E + 44 = 9B, e FF − 9B = <code>64</code>.</p>
      <h2>Os tipos que você mais vai ver</h2>
      ${tab('Tipos de frame mais comuns', ['Você envia', 'O XBee responde ou avisa'], [
        ['<code>08</code> comando AT local', '<code>88</code> resposta do comando'], ['<code>17</code> comando AT em outro nó', '<code>97</code> resposta do outro nó'], ['<code>10</code> dados para um nó', '<code>8B</code> se foi entregue'],
        ['', '<code>90</code> dados que chegaram'], ['', '<code>92</code> leitura de pinos que chegou'], ['', '<code>95</code> um nó se apresentou'], ['', '<code>8A</code> mudança no próprio módulo']], T('zb3'), T('albacore'))}
      ${nota('Em exemplos da Série 1 as leituras chegam em frames <code>82</code> ou <code>83</code>, com outra ordem de bits. Não use a tabela deles para ler um <code>92</code> ' + C('mascara') + '.')}
      ${pergunta('Os bytes da temperatura chegaram como 02 7B, de um XBee 3. Quantos graus são?', '02 7B é 2 × 256 + 123 = 635. A tensão é 635 ÷ 1023 × 1250 = 775,9 mV, e (775,9 − 500) ÷ 10 = 27,6 °C.')}
      ${pergunta('Em qual posição começa o primeiro sensor?', 'Depende da máscara digital. Se ela for 00 00, o primeiro sensor está nas posições 19 e 20. Se houver algum pino digital, a leitura digital ocupa essas duas posições, e o primeiro sensor vai para 21 e 22.')}`],


    mascaras: ['O frame por dentro', 'Máscaras de bits', () => `
      <p>Imagine uma ficha com quatro quadradinhos, um para cada sensor da BEESP MF. Você marca um X nos que estão ligados. Uma <strong>máscara de bits</strong> é essa ficha: cada quadradinho é um bit, 1 quer dizer "marcado" e 0, "em branco". Em inglês ela se chama <em>bitfield</em> ${C('mascara', 'zb3|p. 169 e 170')}.</p>
      <p>A vantagem é o tamanho. Um único byte guarda a resposta de oito perguntas de sim ou não.</p>
      <h2>Primeiro exemplo: os quatro sensores</h2>
      <p>No frame da BEESP MF, a máscara analógica é <code>0F</code>. Para ler, some os pesos dos bits ligados. Os pesos são sempre 8, 4, 2 e 1.</p>
      ${fig('A máscara analógica 0F da BEESP MF', bitsSvg([['AD3', 'Temp.', 1], ['AD2', 'Luz', 1], ['AD1', 'Pot. 1', 1], ['AD0', 'Pot. 2', 1]], '8 + 4 + 2 + 1 = 15, que em hexadecimal é F', 'Quatro bits ligados com pesos 8, 4, 2 e 1 somam 15, ou F'), T('zb3', 'p. 170'), T('beesp'))}
      <p>O zero da esquerda, em <code>0F</code>, são os outros quatro bits, todos desligados.</p>
      <h2>Por que a máscara é tão importante</h2>
      <p>O frame não escreve o nome do sensor. Ele traz só os valores dos canais marcados, em fila ${C('zb3|p. 170')}. Se você desligar o potenciômetro 1, o valor dele some e os outros <strong>andam uma casa</strong>:</p>
      ${fig('O mesmo frame com e sem o potenciômetro 1', `<svg viewBox="0 0 700 176" role="img" aria-label="Com máscara 0F chegam quatro valores. Com máscara 0D chegam três, e o segundo passa a ser a luz">
        <text x="8" y="44">0F</text><text class="m" x="8" y="62">0000 1111</text>${[['02 00', 'Pot. 2'], ['02 FF', 'Pot. 1'], ['01 33', 'Luz'], ['02 66', 'Temp.']].map(([a, b], i) => caixa(100 + i * 148, 18, 136, 54, a, b)).join('')}
        <text x="8" y="130">0D</text><text class="m" x="8" y="148">0000 1101</text>${[['02 00', 'Pot. 2'], ['01 33', 'Luz'], ['02 66', 'Temp.']].map(([a, b], i) => caixa(100 + i * 148, 104, 136, 54, a, b)).join('')}</svg>`)}
      <p>Quem lê sem olhar a máscara diria que <code>01 33</code> é o potenciômetro 1. É a luz. Por isso a ordem certa é: primeiro a máscara, depois os valores.</p>
      <h2>Segundo exemplo: os quatro botões</h2>
      <p>Para os pinos digitais a máscara tem dois bytes, porque há mais pinos. O bit 0 é o DIO0, o bit 1 é o DIO1, e assim por diante. Os botões da BEESP MF estão em DIO11, DIO10, DIO7 e DIO4 ${C('beesp')}. Separe em grupos de quatro bits e some os pesos de cada grupo:</p>
      ${fig('A máscara 0C90 dos botões da BEESP MF', `<svg viewBox="0 0 700 168" role="img" aria-label="Bits 11, 10, 7 e 4 ligados: grupos 0, C, 9 e 0">
        ${Array.from({ length: 16 }, (_, k) => { const i = 15 - k, v = 0x0C90 >> i & 1, x = 10 + k * 42 + Math.floor(k / 4) * 10; return `<text class="c m" x="${x + 18}" y="14">${i}</text><rect class="cx" ${v ? 'style="fill:var(--azul)"' : ''} x="${x}" y="22" width="36" height="40" rx="6"/><text class="c" style="font-size:18px${v ? ';fill:#04202e;font-weight:700' : ''}" x="${x + 18}" y="49">${v}</text><text class="c m" x="${x + 18}" y="80">${[8, 4, 2, 1][k % 4]}</text>${v ? `<text class="c" style="font-size:12px" x="${x + 18}" y="98">${PLACA['DIO' + i]}</text>` : ''}`; }).join('')}
        ${[['nada', '0'], ['8 + 4 = 12', 'C'], ['8 + 1 = 9', '9'], ['nada', '0']].map(([a, b], g) => `<text class="c m" x="${91 + g * 178}" y="122">${a}</text><text class="c" style="font-size:24px;font-weight:700" x="${91 + g * 178}" y="154">${b}</text>`).join('')}</svg>`, T('beesp'), T('zb3', 'p. 169'))}
      <p>Escreva <code>IC=0C90</code> no nó, e ele avisa o gateway na hora em que qualquer um dos quatro botões mudar ${C('zb3|p. 173 e 223')}.</p>
      <h2>Qual botão foi apertado?</h2>
      <p>O frame traz duas fichas iguais no formato. A <strong>máscara digital</strong> diz quais pinos olhar. A <strong>leitura digital</strong> diz como cada um está. Coloque uma embaixo da outra:</p>
      ${tab('Máscara 0C90 e leitura 0C80, bit a bit', ['', 'PB-1 (DIO11)', 'PB-2 (DIO10)', 'PB-4 (DIO7)', 'PB-3 (DIO4)'], [
        ['Máscara <code>0C90</code>', '1', '1', '1', '1'], ['Leitura <code>0C80</code>', '1', '1', '1', '<b>0</b>'], ['O que quer dizer', 'solto', 'solto', 'solto', '<b>apertado</b>']], T('beesp'))}
      <p>Os outros pinos também aparecem como 0 na leitura, mas não querem dizer nada, porque a máscara deles é 0 ${C('zb3|p. 294')}.</p>
      <h2>A mesma ficha serve para os relés</h2>
      <p>Troque os botões por relés e a máscara continua <code>0C90</code>, porque os pinos são os mesmos. Só o significado muda: em um pino de saída, 1 é ligado. Com o HK2 desligado, a leitura <code>0C90</code> vira <code>0890</code>: o segundo dígito passa de C (8 + 4) para 8. O peso 4 some, e ele é o DIO10, o relé HK2. ${ir('frame', 'Ver o frame completo')}</p>
      <h2>Monte a sua máscara</h2>
      <p>Clique nos bits e veja o número mudar. Comece pela máscara analógica: desligue o AD1 e confira se aparece <code>0D</code>.</p>
      <div class="card">${vivo('bits')}</div>
      ${tab('Onde cada máscara é usada', ['Máscara', 'Onde aparece', 'Para que serve'], [
        ['Canais analógicos', 'No frame <code>92</code>', 'Diz quais sensores vieram.'], ['Canais digitais', 'No frame <code>92</code>', 'Diz quais botões e saídas vieram.'],
        ['<code>IC</code>', 'Comando gravado no nó', 'Escolhe os pinos que avisam assim que mudam.'], ['<code>PR</code>', 'Comando gravado no nó', 'Liga os resistores internos dos pinos.']], T('zb3', 'p. 169, 170, 220 e 223'))}
      ${nota('<strong>No PR a ordem dos bits é outra.</strong> O bit 0 é o DIO4, e não o DIO0. Copiar o valor do <code>IC</code> para o <code>PR</code> liga os resistores errados. Mantenha sempre o bit 7 em 1: ele é o pino DIN, e solto ele pode jogar o módulo em modo de comando ao acordar ' + C('zb3|p. 220 e 221', 'mascara') + '.')}
      ${nota('<strong>Correção de um exemplo conhecido.</strong> Para vigiar DIO3 e DIO5, o binário é 0010 1000 e o valor certo é <code>IC=28</code>. O material original traz <code>0x40</code> ' + C('mascara') + ', que vigiaria o DIO6.')}
      ${pergunta('A máscara analógica veio 0C. Quantos valores vêm depois, e de quais sensores?', '0C é 1100: só os pesos 8 e 4. São dois valores, com 2 bytes cada. O primeiro é a luz (AD2) e o segundo, a temperatura (AD3).')}
      ${pergunta('A leitura digital veio 0410 com máscara 0C90. Quais botões estão apertados?', '0410 tem ligados os bits 10 e 4, então PB-2 e PB-3 estão soltos. Os bits 11 e 7 estão em 0: PB-1 e PB-4 estão apertados.')}`],

    entradas: ['O frame por dentro', 'Sensores, botões e saídas', () => `
      <p>Um XBee lê sensores e aciona cargas sem microcontrolador. Cada pino tem um comando com o seu nome, e o número diz a função ${C('zb3|p. 167', 'faludi|cap. 4')}.</p>
      ${tab('Funções de um pino', ['Valor', 'Função', 'Na BEESP MF'], [['<code>0</code>', 'Desligado', ''], ['<code>2</code>', 'Entrada analógica em D0 a D3, ou PWM em P0 e P1', 'Potenciômetros, luz e temperatura'], ['<code>3</code>', 'Entrada digital', 'Botões PB-1 a PB-4'], ['<code>4</code>', 'Saída em nível baixo', 'LED ou relé desligado'], ['<code>5</code>', 'Saída em nível alto', 'LED ou relé ligado']], T('zb3', 'p. 167'), T('beesp'))}
      <p>Quatro pinos da placa são divididos entre um relé e um botão. Cada pino faz uma coisa por vez, a que estiver configurada:</p>
      ${tab('Pinos divididos entre relé e botão', ['Pino', 'Comando', 'Como saída', 'Como entrada', 'Como PWM'], [
        ['DIO11', '<code>P1</code>', 'Relé HK1', 'Botão PB-1', 'PWM1, valor em <code>M1</code>'], ['DIO10', '<code>P0</code>', 'Relé HK2', 'Botão PB-2', 'PWM0, valor em <code>M0</code>'], ['DIO7', '<code>D7</code>', 'Relé HK3', 'Botão PB-4', 'Não tem'], ['DIO4', '<code>D4</code>', 'Relé HK4', 'Botão PB-3', 'Não tem']], T('zb3', 'p. 167'), T('beesp'))}
      <h2>Três formas de receber uma leitura</h2>
      ${tab('Três formas de receber uma leitura', ['Comando', 'Quando o nó envia', 'Bom para'], [
        ['<code>IR</code>', 'De tempos em tempos. Em milissegundos, de <code>32</code> (50 ms) a <code>FFFF</code>. Zero desliga.', 'Temperatura, umidade, nível'],
        ['<code>IC</code>', 'Na hora em que um pino digital muda.', 'Botões, portas, alarmes'],
        ['<code>IS</code>', 'Quando alguém pede.', 'Teste e leitura sob demanda']], T('zb3', 'p. 168 a 173 e 223'))}
      <p>As três podem ser usadas juntas. As leituras de <code>IR</code> e <code>IC</code> vão para o endereço em <code>DH</code> e <code>DL</code> ${C('zb3|p. 168 a 173 e 223')}. O gateway também usa o <code>IS</code> por conta própria: depois de acionar uma saída, ele pede uma leitura para confirmar como o nó ficou.</p>
      <h2>O IR como aviso periódico de estado</h2>
      <p>O <code>IR</code> não serve só para sensores. Ele envia também o estado das saídas, desde que o pino esteja em <code>4</code> ou <code>5</code> ${C('zb3|p. 223')}. Um nó que só tem relés, com <code>IR</code> ligado, conta sozinho, de tempos em tempos, quais estão ligados. Assim a tela se corrige mesmo que alguém acione o relé por outro caminho.</p>
      <p>O valor é escrito em <strong>hexadecimal</strong> e em <strong>milissegundos</strong>. Para achar, multiplique os segundos por 1000 e converta:</p>
      ${tab('Valores prontos para o comando IR', ['Tempo', 'Em milissegundos', 'O que escrever', 'Uso'], [
        ['1 segundo', '1000', '<code>3E8</code>', 'Teste na bancada'], ['3 segundos', '3000', '<code>BB8</code>', 'Teste na bancada'], ['30 segundos', '30000', '<code>7530</code>', 'Estado de relés'], ['60 segundos', '60000', '<code>EA60</code>', 'Temperatura'], ['65,5 segundos', '65535', '<code>FFFF</code>', 'O maior valor possível']], T('zb3', 'p. 223'))}
      ${nota('<strong>Escrever 30 não dá 30 segundos.</strong> <code>30</code> em hexadecimal é 48 em decimal, menos que o mínimo de 50 ms. E um valor muito curto enche o rádio e a internet: a cada 3 segundos são 28.800 leituras por dia, e a cada 30 segundos, 2.880.')}
      <h2>O nó obedece, mas a leitura não chega</h2>
      <p>Foi o caso do nó de relés da nossa bancada. Confira nesta ordem:</p>
      <ol><li><code>DH</code> e <code>DL</code> do nó devem estar em <code>0</code>, que é o coordenador. No caso real, apontavam para outro XBee.</li><li><code>IR</code> diferente de 0, para o envio periódico, ou <code>IC</code> com os pinos que devem avisar.</li><li>Pinos em <code>2</code> (analógico), <code>3</code>, <code>4</code> ou <code>5</code>. Um pino em 0 não entra na leitura.</li><li><code>WR</code> no fim, para não perder tudo na próxima queda de energia.</li></ol>
      <p>${irPara('config', 'Pinos da BEESP MF')} ${irPara('xbee', 'Configurar XBee')} ${irPara('entrada', 'Ver os botões')} ${irPara('saida', 'Acionar as saídas')}</p>
      <h2>Da contagem à tensão</h2>
      <p>O conversor tem 10 bits. Ele divide a referência em 1023 degraus e devolve a contagem. A referência depende do módulo, e trocar uma pela outra é o erro mais comum ${C('zb3|p. 168', 'mascara')}.</p>
      <div class="card"><div class="tz-controles"><label class="campo">Referência<select data-tz-vref>${opVref()}</select></label>${campoVdd()}</div>
        <label class="campo">Contagem lida, de 0 a 1023<input type="range" min="0" max="1023" value="${E.adc}" data-tz-adc></label>${vivo('adc')}</div>
      ${nota('<strong>Não passe da tensão do módulo em nenhum pino.</strong> Acima da referência a leitura fica presa em 1023. Acima da alimentação o módulo pode queimar. Se o sensor entrega até 3,3 V, use um divisor de tensão ' + C('mascara', 'faludi|cap. 4') + '.')}
      <p>${irPara('analogica', 'Ver a leitura analógica ao vivo')}</p>
      <h2>PWM</h2>
      <p>P0 e P1 geram PWM no XBee 3, com <code>M0</code> e <code>M1</code> de 0 a <code>3FF</code>. O valor <code>1FF</code> dá 50%. Serve para brilho de LED, mas não para relé ${C('zb3|p. 222')}. O mesmo controle à distância já era possível na Série 1 ${C('rnd')}.</p>
      ${pergunta('Troquei um S2C por um XBee 3 e a temperatura caiu uns 2 ou 3 graus. O sensor estragou?', 'Não. Com a referência de 1,25 V a contagem sai menor. Se o programa ainda multiplicar por 1200, o resultado fica baixo. Use 1250 na conta.')}`],

    p5: ['XBee na era do IoT', 'XBee na era do IoT', () => `
      <p>Quando os primeiros livros sobre XBee foram escritos, a leitura do sensor terminava na tela de um computador. Hoje ela segue pela internet até uma plataforma, que guarda o histórico, mostra em painéis e avisa quando algo sai do normal. O rádio continua o mesmo. O que mudou foi tudo o que vem depois dele.</p>
      ${fig('A SiriNEO na era da Internet das Coisas', trilho([['BEESP MF', 'sente e aciona'], ['Rede Zigbee', 'leva pelo ar'], ['GongoMESH', 'traduz e guarda'], ['SiriNEO Things', 'histórico e painéis']], 'BEESP MF, rede Zigbee, gateway GongoMESH e plataforma SiriNEO Things'))}
      <p>O Zigbee não fala diretamente com a internet, porque não usa os endereços dela. É preciso um equipamento no meio que entenda os dois lados, chamado <em>gateway</em> ${C('froiz')}. Neste projeto, esse equipamento é o GongoMESH.</p>
      ${sumario()}
      <h2>O que ainda vale dos livros clássicos</h2>
      ${tab('O que permanece e o que mudou', ['Assunto', 'Antes', 'Agora'], [
        ['Rádio, papéis e endereços', 'Base do Zigbee', 'Iguais. As Partes 1 e 2 continuam valendo.'],
        ['Destino da leitura', 'Um programa no PC', 'Um gateway e uma plataforma na internet.'],
        ['Acionar à distância', 'Um botão no mesmo prédio', 'Um clique na plataforma, com confirmação de volta. ' + ir('iot', 'Ver como')],
        ['Inteligência do nó', 'Um Arduino ao lado do rádio', 'Um programa em MicroPython dentro do XBee 3 ' + C('mpy', 'blog') + '.'],
        ['Segurança', 'Quase sempre desligada', 'Obrigatória, no rádio e na internet.']], T('faludi'), T('rogercom'))}`],


    iotbase: ['XBee na era do IoT', 'O que é Internet das Coisas', () => `
      <p>O termo <em>Internet of Things</em> nasceu em 1999, como título de uma apresentação. A ideia era que os computadores deixassem de depender de pessoas digitando dados e passassem a perceber o mundo por conta própria, com sensores ${C('ashton')}.</p>
      <p>No Brasil há uma definição em decreto: Internet das Coisas é a infraestrutura que integra serviços de valor adicionado com a conexão física ou virtual de coisas, por meio de dispositivos que se comunicam ${C('brasil|art. 2')}. Saúde, cidades, indústria e meio rural são os ambientes prioritários ${C('brasil|art. 4')}. A União Internacional de Telecomunicações também tem uma recomendação só para o assunto ${C('itu')}.</p>
      <h2>As cinco camadas, com os produtos da SiriNEO</h2>
      ${tab('Camadas de um sistema de IoT', ['Camada', 'O que faz', 'Neste projeto'], [
        ['1. Coisa', 'Mede e aciona.', 'BEESP MF: sensores, botões e relés'],
        ['2. Rede local', 'Leva os dados sem fio, com pouca energia.', 'XBee com Zigbee'],
        ['3. Borda', 'Traduz, filtra e guarda se faltar internet.', 'Gateway GongoMESH'],
        ['4. Plataforma', 'Recebe, confere quem enviou e grava.', 'SiriNEO Things'],
        ['5. Aplicação', 'Mostra, avisa e ajuda a decidir.', 'Painéis e alertas para o cliente']])}
      <h2>Por que não ligar cada sensor direto no Wi-Fi?</h2>
      <p>Daria certo com poucos sensores, em lugar com boa cobertura e tomada. O Zigbee ganha quando há muitos pontos, pilha e distância:</p>
      <ul><li>o nó pode passar quase todo o tempo dormindo e gastar 2 µA ${C('hw3|p. 13')};</li><li>um nó repassa a mensagem do outro, sem instalar mais roteadores Wi-Fi;</li><li>os sensores não ficam expostos na internet. Só o gateway fica.</li></ul>
      <p>As duas redes dividem a mesma faixa de 2,4 GHz, e essa interferência deve ser levada a sério na instalação ${C('froiz')}. ${ir('canais', 'Ver como escolher o canal')}</p>
      <h2>Computação de borda</h2>
      <p>Decidir perto do sensor, sem esperar a resposta da nuvem, chama-se computação de borda. Um sistema de automação residencial com módulos XBee, um Raspberry Pi e MQTT, muito parecido com este, mostrou que o serviço local responde várias vezes mais rápido que as nuvens avaliadas ${C('froiz')}. Outra vantagem é não perder dados: um gateway de borda pode guardar as mensagens durante a queda da internet e entregar depois ${C('madsen')}. O GongoMESH faz isso com uma fila gravada em disco.</p>
      <h2>Enviar menos também é inteligência</h2>
      <p>Transmitir gasta pilha, ocupa o canal e enche o banco de dados. Com um programa no XBee 3, o próprio nó decide o que merece ser enviado ${C('edge')}:</p>
      ${tab('Três formas de reduzir mensagens', ['Técnica', 'Como funciona', 'Exemplo com a BEESP MF'], [
        ['Sinal de vida', 'Envia de tempos em tempos, mesmo sem novidade.', 'Uma leitura a cada 15 minutos'],
        ['Limite', 'Envia na hora se o valor sair da faixa segura.', 'Temperatura abaixo de 18 °C ou acima de 27 °C'],
        ['Só se mudou', 'Não repete valores quase iguais.', 'Ignora mudança menor que 1 °C']], T('edge'))}
      ${pergunta('Meu sensor XBee precisa ter internet?', 'Não. Ele só fala Zigbee. Quem tem internet é o gateway, e por isso a segurança dele e a da rede de rádio andam juntas.')}`],

    micropython: ['XBee na era do IoT', 'MicroPython no XBee 3', () => `
      <p>O XBee 3 roda um programa em Python dentro do próprio módulo. O nó pode filtrar, converter e decidir antes de gastar rádio, sem Arduino ao lado ${C('zb3|p. 26', 'mpy')}.</p>
      <h2>Primeiro contato</h2>
      <ol><li>No XCTU, ponha <code>AP=4</code> e <code>BD=7</code> (115200).</li><li>Abra o MicroPython Terminal, no menu Tools.</li><li>No sinal <code>&gt;&gt;&gt;</code>, digite <code>print("Olá")</code>.</li></ol>
      <h2>Um sensor que envia a cada minuto</h2>
      ${codigo('Exemplo de código', `import time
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
    time.sleep(60)`)}
      <p>Exemplo de elaboração própria, com as funções documentadas para o módulo ${C('mpy|p. 82, 83 e 110')}. Teste em um nó de bancada antes de levar a campo. Neste gateway, o texto chega em um frame <code>90</code>.</p>
      ${nota('<strong>Atenção à conta:</strong> dentro do MicroPython o conversor tem 12 bits, de 0 a 4095. No frame <code>92</code> são 10 bits, de 0 a 1023 ' + C('mpy|p. 82') + '.')}
      <h2>Ligar sozinho</h2>
      <p>Salve o programa como <code>main.py</code> no módulo e use <code>PS=1</code> para ele rodar ao ligar ${C('mpy', 'zb3|p. 204')}.</p>
      <h2>Dormir pelo programa</h2>
      <p>Com <code>SM=6</code>, o programa decide quando dormir: <code>xbee.XBee().sleep_now(60000)</code> dorme um minuto ${C('mpy|p. 53')}.</p>
      <h2>Onde não usar</h2>
      <ul><li><strong>No coordenador deste gateway.</strong> Ele precisa ficar em modo API. Além disso, o MicroPython guarda só 4 mensagens recebidas por vez ${C('zb3|p. 29')}.</li><li><strong>Quando o <code>IR</code> resolve.</strong> Enviar uma leitura simples a cada minuto não pede programa.</li></ul>
      ${pergunta('Preciso avisar só quando a temperatura passar de 30 °C. IC resolve?', 'Não, o IC só vê mudança em pino digital. Este é um bom caso para MicroPython: leia sempre e transmita só quando passar do limite.')}`],

    iot: ['XBee na era do IoT', 'Do rádio à nuvem', () => `
      <p>Este capítulo segue dois caminhos. Na ida, uma leitura sai do sensor da BEESP MF e chega ao painel da SiriNEO Things. Na volta, um clique na plataforma liga um relé na placa. Tudo aqui é o que o programa deste gateway faz <strong>hoje</strong>. O que ainda falta está separado, no fim.</p>
      ${fig('O caminho de uma leitura até a nuvem', `<svg viewBox="0 0 700 290" role="img" aria-label="O nó XBee envia por Zigbee ao coordenador, que entrega ao gateway pela serial. O gateway guarda na fila e envia por HTTPS à plataforma, que confere o token, grava no banco e mostra no painel">
        ${SETA}<text class="m" x="6" y="16">No local da instalação</text>
        ${caixa(6, 26, 150, 60, 'BEESP MF', 'nó XBee, sensores')}${caixa(236, 26, 150, 60, 'Coordenador', 'XBee da placa')}${caixa(466, 26, 226, 60, 'Gateway GongoMESH', 'Raspberry Pi')}
        ${seta(158, 56, 234, 56)}<text class="c m" x="196" y="48">Zigbee</text>${seta(388, 56, 464, 56)}<text class="c m" x="426" y="48">serial</text>
        ${caixa(466, 112, 226, 48, 'Fila em disco', 'espera se faltar internet')}${seta(579, 88, 579, 110)}
        <path class="ln pont" d="M6 180H694"/><text class="m" x="6" y="200">Na internet: plataforma SiriNEO Things</text>
        ${seta(579, 162, 579, 212)}<text class="m" x="588" y="200">HTTPS</text>
        ${caixa(466, 214, 226, 60, 'Entrada de telemetria', 'confere o token')}${caixa(236, 214, 150, 60, 'Banco de dados', 'grava o histórico')}${caixa(6, 214, 150, 60, 'Painel', 'gráficos e alertas')}
        ${seta(464, 244, 388, 244)}${seta(234, 244, 158, 244)}</svg>`)}
      <h2>Quem faz o quê</h2>
      ${tab('Papel de cada equipamento', ['Equipamento', 'O que ele conhece', 'O que ele faz'], [
        ['Nó XBee na BEESP MF', 'Só a rede Zigbee. Não sabe o que é internet nem token.', 'Lê os pinos e envia o frame <code>92</code> ao coordenador.'],
        ['Coordenador', 'Os endereços da rede Zigbee.', 'Recebe pelo ar e entrega o frame ao Raspberry pela serial.'],
        ['Gateway GongoMESH', 'O cadastro: qual endereço de 64 bits tem qual nome e qual token.', 'Abre o frame, converte em graus, junta o token, guarda na fila e envia.'],
        ['SiriNEO Things', 'Quais tokens existem e de quem são.', 'Confere o token, grava e mostra.']])}
      <p>Essa divisão é comum em sistemas com Zigbee, porque o rádio não usa os protocolos da internet e precisa de um nó que faça a ponte ${C('froiz')}.</p>
      <h2>O que é o token</h2>
      <p>O token é o <strong>crachá</strong> do equipamento. A plataforma recebe mensagens de muitos clientes ao mesmo tempo, e é pelo token que ela sabe de quem é cada uma. Existem dois tipos:</p>
      ${tab('Os dois tokens', ['Token', 'Começa com', 'De quem é', 'Onde você cola'], [
        ['Do gateway', '<code>sneo_gw_</code>', 'Do GongoMESH. Um por gateway.', 'Administração, passo 1'],
        ['Do dispositivo', '<code>sneo_dev_</code>', 'De cada nó. Dez placas, dez tokens.', 'Administração, passo 2, ao cadastrar o nó']])}
      ${nota('<strong>O token vale como senha.</strong> Quem tem o token consegue enviar dados no lugar do seu equipamento. Não mande por mensagem, não publique em foto e não coloque em código compartilhado. Os tokens deste capítulo são inventados. No gateway, o token salvo aparece escondido e fica em um arquivo que só o sistema lê.')}
      <h2>Colocando um nó na nuvem, passo a passo</h2>
      <ol><li>Na SiriNEO Things, cadastre o gateway e copie o token dele.</li>
      <li>Em ${irPara('admin', 'Administração')}, passo 1, cole o token e salve. Clique em <strong>Testar envio</strong>.</li>
      <li>Na plataforma, cadastre a BEESP MF como dispositivo e copie o token. Ele só aparece uma vez.</li>
      <li>Em Administração, passo 2, clique em <strong>Procurar nós</strong>. A placa ligada aparece em Encontrados.</li>
      <li>Clique em <strong>Cadastrar</strong>, dê um nome, como <code>SalaTemp</code>, e cole o token do dispositivo.</li>
      <li>Confira em Ajustes do sensor se o canal da temperatura é <code>AD3</code>, o do TMP36 na BEESP MF.</li>
      <li>Espere a próxima leitura. Na plataforma, o dispositivo sai de Aguardando e passa a Online.</li></ol>
      <p>Um nó que envia sem estar cadastrado não vai para a nuvem. Ele fica na lista de encontrados, à espera de cadastro.</p>
      <h2>Uma leitura do começo ao fim</h2>
      <p>O sensor está a 25 °C. Veja o que acontece com esse valor em cada etapa:</p>
      ${tab('A temperatura de 25 °C em cada etapa', ['Etapa', 'Onde', 'Como o valor está'], [
        ['1. Sensor', 'TMP36 na BEESP MF', '750 mV no pino AD3'],
        ['2. Conversor', 'XBee do nó', 'contagem 614, em hexadecimal <code>02 66</code>'],
        ['3. Rádio', 'Rede Zigbee', '<code>02 66</code> dentro da leitura de pinos'],
        ['4. Serial', 'Coordenador para o Raspberry', 'frame <code>92</code>, com o endereço <code>0013A20040000001</code>'],
        ['5. Conversão', 'Gateway', '614 ÷ 1023 × 1250 = 750,2 mV, ou <b>25,0 °C</b>'],
        ['6. Cadastro', 'Gateway', 'esse endereço é o <code>SalaTemp</code>, e o token dele é <code>sneo_dev_...</code>'],
        ['7. Pacote', 'Gateway', 'texto em JSON, mostrado abaixo'],
        ['8. Fila', 'Disco do Raspberry', 'gravado antes de enviar'],
        ['9. Envio', 'Internet', '<code>POST /api/telemetria</code>, por HTTPS'],
        ['10. Conferência', 'SiriNEO Things', 'token conhecido: aceita e responde 200'],
        ['11. Histórico', 'Banco de dados', '25,0 com data e hora']])}
      <p>JSON é um jeito de escrever dados com nome e valor. Este é o pacote da etapa 7, no formato exato que o gateway monta hoje:</p>
      ${codigo('Pacote enviado à plataforma', `{
  "token": "sneo_dev_0123456789abcdef01234567",
  "gateway": "gongomesh-01",
  "zigbee_ieee": "0013A20040000001",
  "nome": "SalaTemp",
  "pan_id": "2026",
  "temperature": 25.0,
  "luminosity_pct": 70.0,
  "pot1_pct": 75.0,
  "pot2_pct": 50.0
}`)}
      <p>São os mesmos quatro sensores do capítulo do frame. O nome dos campos fica em inglês, e cada um só aparece quando há leitura:</p>
      ${tab('Campos que a BEESP MF envia à plataforma', ['Campo', 'O que é', 'Valor'], [
        ['<code>temperature</code>', 'Temperatura', 'graus Celsius'], ['<code>luminosity_pct</code>', 'Luz', '0 a 100, relativo. Não é lux.'], ['<code>pot1_pct</code> e <code>pot2_pct</code>', 'Potenciômetros', '0 a 100'],
        ['<code>relay1</code> a <code>relay4</code>', 'Relés HK1 a HK4', '1 ligado, 0 desligado'], ['<code>button1</code> a <code>button4</code>', 'Botões PB-1 a PB-4', '1 apertado, 0 solto']])}
      <p>Dois detalhes evitam confusão. No campo do botão, 1 é apertado: o gateway já inverteu o nível baixo do pino. E um mesmo pino envia o relé <strong>ou</strong> o botão, nunca os dois. Botão apertado e relé acionado seguem na hora, sem esperar o próximo envio periódico.</p>
      <p>Em Administração, Opções avançadas, a opção <strong>Campos novos da telemetria</strong> acrescenta a hora exata em que o frame chegou (<code>ts_ms</code>), um número de ordem para a plataforma descartar repetidas (<code>seq</code>), o motivo do envio (<code>origem</code>), o modo de cada pino e o valor do PWM. Ela pode ser ligada em um nó só, para testar.</p>
      <p>${ir('frame', 'Rever como o frame é lido')}</p>
      <h2>E se a internet cair?</h2>
      <p>Toda leitura é gravada em uma fila no disco antes de sair, e só é apagada quando a plataforma confirma. A fila guarda até 5.000 mensagens e não se perde se faltar energia. A mensagem que sai com mais de 30 segundos de atraso leva também a hora em que foi medida, no campo <code>medido_em</code>.</p>
      ${tab('O que o gateway faz com cada resposta', ['Resposta', 'Significa', 'O que o gateway faz'], [
        ['200', 'Aceito', 'Apaga da fila.'],
        ['400 ou 401', 'Falta o token, ou ele não existe', 'Descarta. Corrija o token no cadastro.'],
        ['404', 'Endereço ou dispositivo não encontrado', 'Tenta de novo por até 24 horas.'],
        ['403', 'Limite de mensagens atingido', 'Espera e tenta de novo. Segura só aquele nó.'],
        ['500 ou mais', 'Problema na plataforma', 'Espera cada vez mais, até 5 minutos entre tentativas.'],
        ['Nenhuma', 'Sem internet', 'Segura a fila inteira e tenta de novo em até 1 minuto.']])}
      <h2>O gateway também avisa que está vivo</h2>
      <p>A cada 60 segundos o GongoMESH envia um sinal de vida com o token dele, o tempo ligado e quantas mensagens esperam na fila. Assim dá para separar dois problemas: se o sinal do gateway chega e o do sensor não, o defeito está na rede Zigbee ou no nó. Se nenhum chega, olhe a internet ou a energia do gateway.</p>
      <h2>Da nuvem até o relé</h2>
      <p>Um clique na plataforma faz o caminho contrário. A plataforma não consegue chamar o gateway, porque ele fica atrás do roteador da internet do local. Então é o gateway que pergunta, a cada segundo: "há algum comando para mim?".</p>
      ${fig('Um comando da plataforma até o relé e a confirmação', `<svg viewBox="0 0 700 420" role="img" aria-label="O gateway pergunta à plataforma se há comando, recebe ligar o relé 2, envia o frame 17 ao nó, recebe o 97, lê o pino de volta e confirma à plataforma">
        ${SETA}${caixa(6, 6, 170, 48, 'SiriNEO Things', 'plataforma')}${caixa(265, 6, 170, 48, 'GongoMESH', 'gateway')}${caixa(524, 6, 170, 48, 'Nó com relés', 'XBee')}
        <path class="ln pont" d="M91 54V414M350 54V414M609 54V414"/>
        ${seta(344, 98, 97, 98)}<text class="c" x="220" y="90">1. "Há comando?"</text><text class="c m" x="220" y="114">a cada 1 segundo</text>
        ${seta(97, 150, 344, 150)}<text class="c" x="220" y="142">2. "relay2 = 1"</text><text class="c m" x="220" y="166">com prazo de validade</text>
        ${seta(356, 202, 603, 202)}<text class="c" x="480" y="194">3. frame 17: P0 = 5</text><text class="c m" x="480" y="218">comando AT remoto</text>
        ${seta(603, 254, 356, 254)}<text class="c" x="480" y="246">4. frame 97: OK</text>
        ${seta(356, 306, 603, 306)}<text class="c" x="480" y="298">5. "Como ficou o P0?"</text>
        ${seta(603, 346, 356, 346)}<text class="c" x="480" y="338">6. "5, ligado"</text>
        ${seta(344, 392, 97, 392)}<text class="c" x="220" y="384">7. "Feito, estado 1"</text><text class="c m" x="220" y="408">confirmação</text></svg>`)}
      <p>Este caminho já funcionou com o relé HK2 de uma placa real. No rádio, desligar esse relé fica assim, com um endereço fictício:</p>
      ${codigo('Frames para desligar o relé HK2', 'Enviado:   ' + emHex(REAL.manda) + '\nRecebido:  ' + emHex(REAL.ok))}
      <p><code>50 30</code> são as letras P e 0, o pino do HK2. O valor <code>04</code> desliga, e <code>05</code> ligaria. No <code>97</code>, o <code>00</code> depois de P0 é "OK". Os dois frames estão nos exemplos do leitor. ${ir('frame', 'Abrir o leitor de frames')}</p>
      ${tab('O que a plataforma pode acionar', ['Saída', 'Pino na BEESP MF', 'Valor'], [
        ['<code>relay1</code> a <code>relay4</code>', '<code>P1</code>, <code>P0</code>, <code>D7</code> e <code>D4</code>', '0 ou 1'], ['<code>pwm0</code> e <code>pwm1</code>', '<code>P0</code> e <code>P1</code>, em modo PWM', '0 a 100'], ['<code>rgb_r</code> e <code>rgb_g</code>', '<code>D8</code> e <code>P2</code>', '0 ou 1']], T('beesp'))}
      <h2>Quatro cuidados com um comando à distância</h2>
      <ul><li><strong>Validade.</strong> Um comando atrasado não é executado. Ninguém quer um portão abrindo dez minutos depois do clique.</li>
      <li><strong>Uma vez só.</strong> O gateway anota em disco o que já executou. Se o mesmo comando voltar, ele repete a confirmação, e não o acionamento.</li>
      <li><strong>O último vale.</strong> Se chegarem dois comandos para a mesma saída antes de o primeiro sair da fila, só o mais novo é executado.</li>
      <li><strong>Valor certo, não "inverter".</strong> O comando diz ligar ou desligar. Se ele chegar em dobro, o resultado é o mesmo.</li></ul>
      ${tab('Respostas do gateway quando o comando não é executado', ['Motivo', 'O que houve', 'O que fazer'], [
        ['<code>pino_em_outro_modo</code>', 'O pino está como botão, PWM ou desligado.', 'Pôr o pino como saída em Pinos da BEESP MF.'],
        ['<code>timeout_radio</code>', 'O nó não respondeu em 5 segundos, nem na segunda tentativa.', 'Ver se o nó está ligado e com sinal. Ele pode ter executado, e só a resposta ter se perdido.'],
        ['<code>erro_radio</code>', 'O rádio não conseguiu entregar.', 'Conferir a rede e o coordenador.'],
        ['<code>no_desconhecido</code>', 'O nó não está cadastrado neste gateway.', 'Cadastrar em Administração.'],
        ['<code>expirado</code>', 'O prazo acabou antes.', 'Enviar de novo.'],
        ['<code>substituido</code>', 'Chegou um comando mais novo para a mesma saída.', 'Nada.']])}
      ${nota('<strong>O gateway confirma o pino, não a carga.</strong> O valor lido de volta é o do pino do XBee. Se o relé estiver sem alimentação ou com o contato gasto, o pino diz "ligado" e a lâmpada continua apagada. Quando isso for crítico, use um sensor na própria carga.')}
      <p>Os comandos vêm <strong>desligados</strong>. Para usar, abra ${irPara('admin', 'Administração')}, depois Opções avançadas, <strong>Comandos da SiriNEO Things</strong>, e ponha <strong>Receber comandos</strong> em Ligado. O nó precisa estar cadastrado, com o pino como saída.</p>
      <h2>O que funciona hoje e o que falta</h2>
      ${tab('Situação da integração nesta versão do gateway', ['Item', 'Hoje', 'Falta fazer'], [
        ['Temperatura', 'Vai para a nuvem.', 'Nada.'],
        ['Umidade', 'Vai, se houver um sensor analógico e o canal for informado no cadastro.', 'Nada.'],
        ['Tensão do nó', 'Vai, se o nó enviar essa medida.', 'Nada.'],
        ['Texto enviado por MicroPython', 'Vai no campo <code>texto</code>.', 'Separar em campos com nome.'],
        ['Luz e potenciômetros', 'Vão, em porcentagem.', 'Nada.'],
        ['Botões da BEESP MF', 'Vão na hora em que mudam.', 'Nada.'],
        ['Relés', 'O estado vai no envio periódico e logo depois de cada acionamento.', 'Nada.'],
        ['Comando da nuvem', 'Aciona relés, PWM e LED RGB (vermelho e verde), com confirmação. Vem desligado.', 'O azul do RGB, que ainda não tem pino definido.'],
        ['PWM e modo dos pinos', 'Vão, com os campos novos ligados.', 'Nada.'],
        ['Força do sinal', 'Aparece na tela Dispositivos.', 'Incluir no pacote enviado à plataforma.'],
        ['MQTT', 'O gateway usa HTTPS.', 'Ligar o envio por MQTT. ' + ir('mqtt', 'Ver como será')]])}
      <h2>Segurança de ponta a ponta</h2>
      <p>Três cuidados básicos para produtos conectados são não usar senha padrão, guardar bem os segredos e proteger a comunicação ${C('etsi|p. 13, 18 e 19')}. Aqui eles viram uma lista curta:</p>
      <ul><li><strong>No ar:</strong> ligue a criptografia do Zigbee e feche a entrada da rede. ${ir('seguranca', 'Ver como')}</li><li><strong>Na internet:</strong> o envio já usa HTTPS, que cifra o pacote com o token dentro.</li><li><strong>No gateway:</strong> use uma senha forte e não abra o painel para a internet.</li><li><strong>Nos comandos:</strong> deixe ligado só se for usar. Quem entra na conta da plataforma passa a poder acionar os relés.</li><li><strong>No cadastro:</strong> um token para cada nó. Se um vazar, só ele precisa ser trocado.</li></ul>
      ${pergunta('Cliquei em ligar na plataforma e o relé não ligou. Por onde começo?', 'Pelo motivo que o gateway respondeu. Ele aparece em Administração, Opções avançadas, Eventos. Se não houver nenhum registro, o comando não chegou: confira se Receber comandos está ligado e se há internet. Se aparecer pino_em_outro_modo, o pino não está como saída.')}
      ${pergunta('A temperatura aparece na tela do gateway, mas não na plataforma. O que conferir?', 'Primeiro, se o nó está cadastrado em Administração com o token do dispositivo, e não com o do gateway. Depois, clique em Testar envio e veja a resposta. Se for 401, o token está errado. Se não houver resposta, falta internet no gateway.')}
      ${pergunta('Troquei o XBee da placa por outro. Por que parou de chegar na nuvem?', 'O cadastro liga o token ao endereço de 64 bits, e o rádio novo tem outro endereço. Cadastre o rádio novo com o mesmo token e exclua o antigo.')}`],


    mqtt: ['XBee na era do IoT', 'MQTT na SiriNEO Things', () => `
      <p>MQTT é um protocolo leve para trocar mensagens entre máquinas, no modelo de publicar e assinar ${C('oasis')}. É o mais lembrado quando se fala em IoT, e a SiriNEO Things já tem uma entrada para ele. <strong>O gateway ainda não usa: hoje ele envia por HTTPS.</strong> Este capítulo explica como o MQTT funciona e como será a ligação.</p>
      <h2>Um mural de avisos</h2>
      <p>No MQTT ninguém fala direto com ninguém. No meio há um servidor, o <strong>broker</strong>, que funciona como um mural. Quem tem uma informação <strong>publica</strong> em um assunto, e quem se interessa <strong>assina</strong> esse assunto e recebe uma cópia.</p>
      ${fig('Publicar e assinar com a SiriNEO Things', `<svg viewBox="0 0 700 196" role="img" aria-label="O gateway publica no broker. O serviço de gravação assina, confere o token e grava no banco, que alimenta o painel">
        ${SETA}${caixa(6, 66, 140, 60, 'GongoMESH', 'publica')}${caixa(266, 66, 140, 60, 'Broker MQTT', 'o mural')}${caixa(526, 66, 168, 60, 'Serviço de gravação', 'assina')}
        ${seta(148, 96, 264, 96)}<text class="c m" x="206" y="86">leitura</text>${seta(408, 96, 524, 96)}<text class="c m" x="466" y="86">cópia</text>
        ${caixa(526, 146, 168, 44, 'Banco e painel')}${seta(610, 128, 610, 144)}
        ${caixa(226, 4, 220, 40, 'Outro sistema do cliente')}<path class="ln pont" d="M336 64V46"/><text class="m" x="346" y="60">também pode assinar</text></svg>`, T('oasis'))}
      <h2>O tópico é o endereço da mensagem</h2>
      <p>O assunto se chama <strong>tópico</strong> e tem partes separadas por barra. Na SiriNEO Things, cada dispositivo tem o seu, e o token faz parte dele:</p>
      ${fig('As partes do tópico da plataforma', `<svg viewBox="0 0 700 120" role="img" aria-label="Tópico: sirineo, barra, token do dispositivo, barra, uplink">
        ${caixa(6, 10, 130, 46, 'sirineo')}<text class="c" style="font-size:22px" x="152" y="40">/</text>${caixa(168, 10, 350, 46, 'sneo_dev_0123456789abcdef01234567')}<text class="c" style="font-size:22px" x="534" y="40">/</text>${caixa(550, 10, 144, 46, 'uplink')}
        <text class="c m" x="71" y="80">a plataforma</text><text class="c m" x="343" y="80">o token: de quem é a mensagem</text><text class="c m" x="622" y="80">sentido: do campo</text><text class="c m" x="622" y="97">para a nuvem</text></svg>`)}
      <p>O conteúdo publicado é o mesmo pacote JSON do capítulo anterior. ${ir('iot', 'Rever o pacote')}</p>
      <h2>O que a plataforma confere</h2>
      <ol><li><strong>Na conexão:</strong> o usuário é o token do dispositivo, com a senha dele. Conexão sem usuário é recusada.</li>
      <li><strong>Na publicação:</strong> cada dispositivo só pode usar os tópicos que levam o próprio token. Um sensor não consegue publicar no lugar de outro.</li>
      <li><strong>Na gravação:</strong> o serviço que assina os tópicos confere o token outra vez no banco. Se estiver certo, grava a leitura e marca o dispositivo como Online.</li></ol>
      <h2>QoS: o quanto insistir na entrega</h2>
      ${tab('Os três níveis de entrega do MQTT', ['QoS', 'Garantia', 'Uso'], [
        ['0', 'No máximo uma vez. Pode se perder.', 'Leitura que se repete a cada segundo'],
        ['<b>1</b>', '<b>Pelo menos uma vez.</b> Repete até confirmar, e por isso pode chegar em dobro.', '<b>O usado pela SiriNEO Things</b>'],
        ['2', 'Exatamente uma vez. Mais lento.', 'Cobrança, contagem que não pode dobrar']], T('oasis', 'seção 4.3'))}
      <h2>HTTPS ou MQTT?</h2>
      ${tab('Comparação dos dois caminhos', ['', 'HTTPS (hoje)', 'MQTT (próxima etapa)'], [
        ['Conexão', 'Abre, envia, recebe a resposta e fecha.', 'Fica aberta, e cada mensagem é pequena.'],
        ['Resposta', 'Vem na hora, com o código do erro.', 'O broker só confirma que recebeu. Token errado aparece como conexão recusada.'],
        ['Comando da nuvem para o nó', 'Funciona hoje: o gateway pergunta a cada segundo.', 'Chega na hora, pela conexão aberta.'],
        ['Rede da empresa', 'Quase sempre liberado.', 'Pode precisar liberar a porta no firewall.'],
        ['Melhor para', 'Poucas leituras por minuto', 'Muitos nós, leituras frequentes e comandos']])}
      <p>Em um teste com XBee, Raspberry Pi e o broker Mosquitto, o MQTT deu cerca de 22% mais vida à bateria que o HTTP e gerou menos tráfego ${C('ribeiro|p. 35')}. O resultado vale para aquele cenário. Aqui o ganho de bateria não se aplica ao sensor, porque quem fala com a internet é o gateway, ligado na tomada. O ganho será na rapidez e em não precisar mais perguntar a cada segundo se há comando.</p>
      <h2>Como será no GongoMESH</h2>
      <ol><li>A leitura chega e é convertida, igual a hoje.</li><li>O pacote entra na mesma fila em disco, para não se perder.</li><li>O gateway mantém uma conexão cifrada com o broker.</li><li>Cada leitura é publicada no tópico do dispositivo, com QoS 1.</li><li>Só depois da confirmação do broker ela sai da fila.</li><li>Se o MQTT não conectar, o envio por HTTPS continua como reserva.</li></ol>
      <p>O trecho abaixo mostra a publicação em Python. É um exemplo para estudo e <strong>não faz parte do gateway atual</strong>. O endereço, a porta e a senha são informados pela plataforma:</p>
      ${codigo('Exemplo de publicação em MQTT', `import json
import paho.mqtt.client as mqtt

BROKER = "endereco-informado-pela-plataforma"
PORTA = 8883                       # MQTT com TLS
TOKEN = "sneo_dev_0123456789abcdef01234567"
SENHA = "senha-do-dispositivo"

pacote = {"token": TOKEN, "nome": "SalaTemp", "temperature": 25.0}

cliente = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
cliente.username_pw_set(TOKEN, SENHA)
cliente.tls_set()                  # cifra a conexão
cliente.connect(BROKER, PORTA)
cliente.loop_start()

envio = cliente.publish("sirineo/" + TOKEN + "/uplink", json.dumps(pacote), qos=1)
envio.wait_for_publish(10)         # espera a confirmação do broker

cliente.disconnect()
cliente.loop_stop()`)}
      <h2>O que precisa ser decidido antes</h2>
      ${tab('Pendências para ligar o MQTT', ['Assunto', 'Por que importa', 'Caminho sugerido'], [
        ['Endereço e porta do broker', 'O gateway precisa saber onde conectar.', 'Confirmar os valores de produção na plataforma.'],
        ['Conexão cifrada (TLS)', 'O token viaja na conexão e no tópico. Sem TLS, quem escuta a rede o lê.', 'Usar MQTT só com TLS.'],
        ['Um gateway, muitos nós', 'Cada credencial só publica no próprio tópico. Com dez nós, seriam dez conexões.', 'Criar uma permissão para o gateway publicar pelos nós cadastrados nele.'],
        ['Mensagem em dobro', 'O QoS 1 pode repetir.', 'Usar o número de ordem <code>seq</code>, que o gateway já sabe enviar, para a plataforma ignorar a repetida.'],
        ['Comando da nuvem', 'Hoje ele já funciona por HTTPS, com validade e confirmação.', 'Criar um tópico de descida e manter as mesmas regras do capítulo anterior.']])}
      ${nota('Existem projetos abertos em que o gateway já entrega o Zigbee em MQTT, com um broker local que guarda as mensagens quando a rede cai ' + C('madsen') + '. O caminho do GongoMESH é o mesmo, com o destino sendo a SiriNEO Things.')}
      ${pergunta('O XBee vai falar MQTT?', 'Não. O XBee Zigbee continua enviando frames pelo rádio. Quem fala MQTT é o gateway. Só os módulos XBee com internet própria, como os celulares, usam MQTT direto ' + C('mpy|p. 76') + '.')}
      ${pergunta('Dois sensores podem usar o mesmo token?', 'Não devem. As leituras dos dois se misturariam em um dispositivo só, e não daria para saber qual enviou.')}`],


    evolucao: ['XBee na era do IoT', 'Zigbee 4.0, Matter e Thread', () => `
      <p>O padrão continua evoluindo, e nomes novos aparecem todo ano. Este capítulo diz o que cada um é e o que muda para quem já tem uma rede funcionando.</p>
      ${tab('O Zigbee depois dos livros clássicos', ['Quando', 'O quê'], [
        ['Zigbee 3.0', 'Junta os perfis em um padrão só e usa um código de instalação em cada aparelho. É o do XBee 3 ' + C('zb3|p. 123') + '.'],
        ['Maio de 2021', 'A Zigbee Alliance passa a se chamar Connectivity Standards Alliance ' + C('csa21') + '.'],
        ['Novembro de 2025', 'Zigbee 4.0, compatível com o 3.0. Reforça a segurança e permite instalar vários aparelhos de uma vez, ou pelo Bluetooth do celular ' + C('z4') + '.'],
        ['Setembro de 2026', 'Abre a certificação do Suzi, o Zigbee abaixo de 1 GHz, com mais alcance. Usa 800 MHz na Europa e 900 MHz na América do Norte ' + C('suzi') + '.'],
        ['30 de junho de 2027', 'Último dia para certificar produto novo em Zigbee 3.0 ' + C('fast') + '.']], T('zb3'), T('csa21'), T('z4'), T('suzi'), T('fast'))}
      ${nota('<strong>O que isso muda para você?</strong> A rede que já funciona continua funcionando. O prazo de 2027 importa para quem vai certificar um produto novo com o selo Zigbee. Para usar Suzi é preciso outro rádio, porque o XBee 3 trabalha em 2,4 GHz, e a faixa permitida no Brasil deve ser conferida na Anatel.')}
      <h2>Zigbee, Thread e Matter</h2>
      <p>Os três nomes aparecem juntos, mas não são a mesma coisa. O Matter cuida das camadas de cima e funciona sobre redes com IPv6, como Thread e Wi-Fi. Um aparelho Zigbee entra em um sistema Matter por meio de uma ponte ${C('google')}.</p>
      ${tab('Três nomes, três funções', ['Nome', 'É a rede?', 'É a linguagem dos aparelhos?', 'Fala com a internet?'], [
        ['Zigbee', 'Sim', 'Sim', 'Só por um gateway'], ['Thread', 'Sim, com IPv6', 'Não', 'Por um roteador de borda'], ['Matter', 'Não. Usa Thread, Wi-Fi ou cabo', 'Sim', 'Depende da rede usada']], T('google'))}
      <p>Para sensores e relés próprios, com uma plataforma própria, o Zigbee com XBee continua sendo uma boa escolha. O Matter passa a interessar quando o produto precisa aparecer em sistemas de casa inteligente de outras marcas.</p>
      ${pergunta('Preciso trocar meus XBee 3 por causa do Zigbee 4.0?', 'Não. O Zigbee 4.0 foi anunciado como compatível com o 3.0, e os aparelhos já instalados continuam na rede.')}`],

    pratica: ['XBee na era do IoT', 'Roteiro de laboratório', () => `
      <p>Oito práticas, da mais simples à mais completa, com o gateway e uma placa BEESP MF. A coluna da direita indica o experimento equivalente entre os 22 do manual de laboratório de ${T('titus')}.</p>
      ${tab('Práticas com o gateway e a BEESP MF', ['Prática', 'O que fazer', 'O que observar', 'Titus (2012)'], [
        ['1. Achar os nós', 'Pesquise a rede e abra o Terminal.<br>' + irPara('dispositivos', 'Dispositivos'), 'O frame <code>08</code> que sai e um <code>88</code> por nó. Cole um deles no capítulo Leia um frame byte a byte.', 'Exp. 18'],
        ['2. Acionar um LED', 'Ponha o pino como saída e ligue.<br>' + irPara('saida', 'Saída digital'), 'O <code>17</code> com valor <code>05</code> e o <code>97</code> com resultado <code>00</code>.', 'Exp. 4 e 12'],
        ['3. Botão que avisa', 'Ponha o pino como entrada e aperte.<br>' + irPara('entrada', 'Entrada digital'), 'Um <code>92</code> ao apertar e outro ao soltar. Pressionado é nível baixo.', 'Exp. 7'],
        ['4. Ler um sensor', 'Gire o potenciômetro.<br>' + irPara('analogica', 'Leitura analógica'), 'A contagem no frame e a tensão na tela. Refaça a conta à mão.', 'Exp. 5 e 8'],
        ['5. Brilho por PWM', 'Só com XBee 3, sem os jumpers J2 e J3.<br>' + irPara('pwm', 'Saída PWM'), 'O <code>M0</code> de <code>0</code> a <code>3FF</code>.', 'Exp. 13'],
        ['6. Nó a pilha', 'Calcule <code>SP</code> e <code>SN</code> no capítulo Nós que dormem.', 'O tempo entre leituras e a demora de um comando até o nó acordar.', 'Exp. 9 e 22'],
        ['7. Estado periódico', 'Em um nó com relés, grave <code>IR=7530</code>, <code>DH=0</code> e <code>DL=0</code>.<br>' + irPara('xbee', 'Configurar XBee'), 'Um <code>92</code> a cada 30 segundos no Terminal. Ligue um relé e compare a leitura digital.', 'Não há'],
        ['8. Relé pela nuvem', 'Ligue Receber comandos e acione pela plataforma.<br>' + irPara('admin', 'Administração'), 'O <code>17</code>, o <code>97</code> e a confirmação na plataforma. Repita com o pino como entrada e veja a recusa.', 'Não há']], T('titus'))}
      ${nota('Os experimentos de Titus (2012) usam a <strong>Série 1</strong>. A eletrônica e o raciocínio valem, mas os frames de leitura, os endereços e parte dos comandos são outros. Siga a coluna do meio para o que aparece no Zigbee.')}
      <p>Para seguir com Arduino, há montagens de campainha sem fio, sensor de luz e rede completa de sensores com a Série 2 ${C('faludi|cap. 3 a 5')}. Há também exemplos em Python para o PC ${C('kurniawan')} e receitas curtas para a Série 1 ${C('foster')}.</p>
      <h2>Quando não funciona</h2>
      <ol><li>Confira a antena do coordenador e do nó, e o encaixe do módulo.</li><li>Leia o <code>AI</code>. Diferente de 0, o problema é entrar na rede.</li><li>Confira <code>ID</code>, <code>SC</code>, <code>ZS</code>, <code>EE</code> e <code>KY</code> nos dois lados.</li><li>Obedece, mas não envia leitura? Confira <code>DH</code> e <code>DL</code> do nó: com zero, ele envia ao coordenador.</li><li>Ainda não envia? Veja se há pino configurado e se <code>IR</code> ou <code>IC</code> não estão em 0.</li><li>Contagem parada em 1023, ou temperatura absurda? Confira o jumper e o <code>AV</code>.</li><li>Funcionava e parou depois de faltar energia? Faltou o <code>WR</code>.</li></ol>`],

    glossario: ['Consulta', 'Glossário', () => `<dl class="tz-gloss">${[
      ['ACK', 'Confirmação de que a mensagem chegou.'], ['API', 'Modo em que a serial fala por frames. <code>AP=1</code> ou <code>AP=2</code>.'], ['APS', 'Camada que entrega a mensagem à aplicação certa do nó.'],
      ['AV', 'Comando que escolhe a referência do conversor analógico no XBee 3.'], ['Associação', 'O pedido de entrada na rede e a resposta.'], ['Beacon', 'Farol. Resposta de um nó que diz qual é a rede dele e se ela está aberta.'], ['Broadcast', 'Mensagem para todos os nós.'],
      ['Checksum', 'Byte no fim do frame que revela erro na serial.'], ['Cluster', 'Tipo de mensagem dentro de um perfil.'], ['Coordenador', 'O nó que cria a rede. Há só um.'], ['dBm', 'Unidade da potência recebida. É negativa: −62 é mais forte que −80.'], ['DigiMesh', 'Malha própria da Digi, sem coordenador.'],
      ['Endpoint', 'Número da aplicação dentro do nó.'], ['Frame', 'Pacote trocado entre o XBee e o Raspberry.'], ['IEEE 802.15.4', 'Norma do rádio, base do Zigbee.'], ['Malha', 'Rede com mais de um caminho possível.'],
      ['Máscara de bits', 'Número em que cada bit liga ou desliga um item.'], ['Nó final', 'Nó que não repassa mensagens e pode dormir.'], ['PAN ID', 'Identificação da rede.'], ['Pai', 'Roteador ou coordenador que guarda as mensagens de um nó final.'],
      ['Referência', 'Tensão que corresponde à contagem 1023.'], ['Roteador', 'Nó sempre ligado que repassa mensagens.'], ['RSSI', 'Força do sinal recebido. O comando <code>DB</code> mostra a do último salto.'], ['Salto', 'Cada trecho de rádio entre dois nós.'], ['Telemetria', 'O envio das leituras à distância, do nó até a plataforma.'], ['Unicast', 'Mensagem para um único nó.'], ['XCTU', 'Programa da Digi para configurar XBee no PC. O sucessor é o XBee Studio.'], ['ZDO', 'Parte do nó que responde perguntas sobre ele mesmo. Fica no endpoint 0.'],
    ].map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`],

    refs: ['Consulta', 'Referências', () => `
      <p>As citações deste curso seguem o sistema autor-data da ABNT NBR 10520:2023, e a lista abaixo segue a NBR 6023, em ordem alfabética. Clique em uma citação no texto para chegar à obra. As letras em 2019a, 2019b e seguintes separam obras do mesmo autor e ano. Datas entre colchetes são estimadas, porque a obra não informa. A abreviatura <em>ca.</em> quer dizer “cerca de”, e [201-] indica a década.</p>
      <ul class="tz-lista-ref">${ORDEM.map((k) => `<li id="tz-ref-${k}" class="${E.ref === k ? 'sel' : ''}"><div>${REFS[k].r.replace('{ANO}', REFS[k].data)}<small>${REFS[k].n}</small></div></li>`).join('')}</ul>
      <p style="margin-top:20px">O texto, as figuras e os exercícios são da SiriNEO Technologies. Onde duas fontes divergem, foi adotado o manual do XBee 3. Os números de página são os impressos em cada obra.</p>
      <p>Digi, XBee, XCTU e DigiMesh são marcas da Digi International. Zigbee e Matter são marcas da Connectivity Standards Alliance.</p>`],
  };
  const NOMES = Object.keys(CAPS);
  const ABERTURAS = { p1: 1, p2: 2, p3: 3, p4: 4, p5: 5 };
  // "4. O frame por dentro" para a abertura e "4.1 Leia um frame" para o capítulo; a Consulta não leva número
  const NUMERO = {};
  { let p = 0, c = 0; NOMES.forEach((k) => { if (ABERTURAS[k]) { p = ABERTURAS[k]; c = 0; NUMERO[k] = `Parte ${p}.`; } else NUMERO[k] = CAPS[k][0] === 'Consulta' ? '' : `${p}.${++c}`; }); }
  const titulo = (k) => `${NUMERO[k]} ${CAPS[k][1]}`.trim();
  // lista dos capítulos de uma abertura
  function sumario() {
    const g = CAPS[E.cap][0];
    return `<h2>Capítulos desta parte</h2><div class="tz-sumario">${NOMES.filter((k) => CAPS[k][0] === g && !ABERTURAS[k]).map((k) => `<button data-tz-cap="${k}"><b>${titulo(k)}</b><span>${RESUMO[k]}</span></button>`).join('')}</div>`;
  }
  // figuras e quadros anteriores a cada capítulo, para a numeração correr pelo curso inteiro
  const ANTES = {}, capSalvo = E.cap;
  NOMES.forEach((k) => { ANTES[k] = { ...conta }; E.cap = k; CAPS[k][2](); });
  E.cap = capSalvo;

  // ---------- desenho ----------
  function html() {
    if (!CAPS[E.cap]) E.cap = 'p1';
    Object.assign(conta, ANTES[E.cap]);
    const i = NOMES.indexOf(E.cap), ant = NOMES[i - 1], prox = NOMES[i + 1];
    const aqui = (k) => (k === E.cap ? 'aria-current="page"' : '');
    const menu = NOMES.map((k) => (ABERTURAS[k] ? `<button class="tz-parte" data-tz-cap="${k}" ${aqui(k)}><small>Parte ${ABERTURAS[k]}</small>${CAPS[k][1]}</button>` : `<button class="${NUMERO[k] ? '' : 'tz-solto'}" data-tz-cap="${k}" ${aqui(k)}>${titulo(k)}</button>`)).join('');
    const opcoes = [...new Set(NOMES.map((k) => CAPS[k][0]))].map((g) => `<optgroup label="${g}">${NOMES.filter((k) => CAPS[k][0] === g).map((k) => `<option value="${k}" ${k === E.cap ? 'selected' : ''}>${ABERTURAS[k] ? 'Abertura da parte ' + ABERTURAS[k] : titulo(k)}</option>`).join('')}</optgroup>`).join('');
    return `<div class="tz" id="tz"><nav class="tz-indice" aria-label="Partes e capítulos">${menu}</nav>
      <article class="tz-texto"><label class="campo tz-escolha">Parte ou capítulo<select data-tz-lista>${opcoes}</select></label>
      <h1 tabindex="-1">${titulo(E.cap)}</h1>${CAPS[E.cap][2]()}
      <nav class="tz-passa" aria-label="Anterior e próximo">${ant ? `<button class="btn" data-tz-cap="${ant}">Anterior: ${CAPS[ant][1]}</button>` : '<span></span>'}${prox ? `<button class="btn principal" data-tz-cap="${prox}">Próximo: ${CAPS[prox][1]}</button>` : ''}</nav></article></div>`;
  }
  function redesenhar(k) {          // troca só o exercício mexido e devolve o foco ao mesmo botão
    const c = el('tz-w-' + k); if (!c) return;
    const f = document.activeElement, at = f && c.contains(f) ? [...f.attributes].find((a) => a.name.startsWith('data-tz-')) : null;
    c.innerHTML = W[k]();
    if (at) { const n = c.querySelector(`${f.tagName.toLowerCase()}[${at.name}="${at.value}"]`); if (n) n.focus({ preventScroll: true }); }
  }
  function alinhar(suave) {           // o item escolhido fica na mesma altura do título da página
    const t = el('tz'), m = t && t.querySelector('.tz-indice'), a = m && m.querySelector('[aria-current]'), h = t && t.querySelector('h1');
    if (!a || !m.offsetHeight) return;
    const meio = (x) => { const c = x.getBoundingClientRect(); return c.top + c.height / 2; }, linha = h.getBoundingClientRect().top + parseFloat(getComputedStyle(h).lineHeight) / 2;
    m.scrollTo({ top: m.scrollTop + meio(a) - linha, behavior: suave && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'auto' });
  }
  function abrir(cap, ref) {
    E.cap = cap; E.ref = ref || ''; gravar('gm-teoria', cap);
    const t = el('tz'); if (!t) return;
    const pag = t.closest('.pagina');
    const antes = t.querySelector('.tz-indice').scrollTop;
    t.outerHTML = html();
    if (pag) pag.scrollTop = 0;
    el('tz').querySelector('.tz-indice').scrollTop = antes; alinhar(true);
    const alvo = ref ? el('tz-ref-' + ref) : null;
    if (alvo) alvo.scrollIntoView({ block: 'center' }); else el('tz').querySelector('h1').focus({ preventScroll: true });
  }
  function novoFrame(texto) {
    E.frame = texto; E.campo = 0;
    const t = document.querySelector('[data-tz-frame]'); if (t) t.value = texto;
    redesenhar('frame');
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('#tz button, #tz a.tz-ref, #tz tr[data-tz-campo]'); if (!b) return;
    if (b.tagName === 'A') ev.preventDefault();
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
    else if (d.tzAnda) { E.passo = (E.passo + +d.tzAnda + PASSOS.length) % PASSOS.length; redesenhar('passos'); }
    else if (d.tzCampo) { E.campo = +d.tzCampo; redesenhar('frame'); }
    else if ('tzCorrigir' in d) { const f = abrirFrame(E.frame); if (f.dados) novoFrame(emHex(montar(f.dados))); }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target; if (!t.closest || !t.closest('#tz')) return;
    const d = t.dataset;
    if ('tzFrame' in d) { E.frame = t.value; E.campo = 0; const s = document.querySelector('[data-tz-exemplo]'); if (s) s.value = ''; redesenhar('frame'); }
    else if ('tzAdc' in d) { E.adc = +t.value; redesenhar('adc'); }
    else if ('tzVdd' in d) { if (!t.checkValidity() || !t.value) return; E.vdd = E.vref = +t.value; redesenhar('adc'); redesenhar('frame'); }
    else if ('tzIntervalo' in d) { E.intervalo = t.value; redesenhar('sono'); }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target; if (!t.closest || !t.closest('#tz')) return;
    const d = t.dataset;
    if ('tzLista' in d) abrir(t.value);
    else if ('tzExemplo' in d) { if (t.value !== '') novoFrame(emHex(EX[+t.value][1])); }
    else if ('tzVref' in d) { E.av2 = t.value === 'vdd'; E.vref = E.av2 ? E.vdd : +t.value; document.querySelectorAll('[data-tz-vdd]').forEach((x) => { x.closest('label').hidden = !E.av2; }); redesenhar('adc'); redesenhar('frame'); }
    else if ('tzHex' in d) {
      const m = MASCARAS[E.mask], v = parseInt(t.value.replace(/^0x/i, ''), 16), usados = m.bits.reduce((a, n, i) => n ? a | 1 << i : a, 0);
      if (/^(0x)?[0-9a-f]+$/i.test(t.value.trim())) E.bits[E.mask] = v & usados;
      redesenhar('bits');
    }
  });

  return { html, abrir, alinhar, abrirFrame, capitulos: NOMES };
})();
