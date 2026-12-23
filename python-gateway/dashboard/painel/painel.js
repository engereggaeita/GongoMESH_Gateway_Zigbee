/* Painel do gateway GongoMESH: JavaScript puro, sem dependências nem internet.
   Lê o estado em /api/painel, recebe mudanças por /events e comanda os nós em /api/no/<ação>. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const ic = (cod, cls) => `<i class="ic ${cls || ''}" aria-hidden="true">&#x${cod};</i>`;
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: segue */ } };
  const lembrar = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const hora = (ts) => new Date(ts).toLocaleTimeString('pt-BR');
  const br = (n, casas) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

  const S = { samba: {}, nos: {}, nomes: {}, sinais: {}, amostras: {}, configs: {}, cores: {}, pinos: {}, cadastrados: [], historico: {}, eventos: [], linhas: [],
    no: lembrar('gm-no') || '', vista: lembrar('gm-vista') || 'gauges', canais: JSON.parse(lembrar('gm-canais') || '{}'), fixos: {}, livre: lembrar('gm-no') || '', lendo: {}, pesquisando: false, coordenador: '', form: null };
  const MODOS = { desligado: 'Desligado', saida: 'Saída digital', entrada: 'Entrada digital', analogico: 'Leitura analógica', pwm: 'Saída PWM', outro: 'Função de fábrica' };
  const DIGITAIS = () => Object.keys(S.pinos).filter((c) => S.pinos[c].rele);
  const ANALOGICOS = () => Object.keys(S.pinos).filter((c) => S.pinos[c].sensor);
  const cfg = () => S.configs[S.no];
  // o nome vem do banco do gateway. Sem nenhum nome salvo, o final do endereço diz qual nó é
  const nomeSalvo = (id) => (S.nos[id] && S.nos[id].ni) || S.nomes[id] || '';
  // nó fixado: cada tela pode abrir sempre no mesmo nó. S.livre é o escolhido na lista, usado pelas telas sem nó fixado
  try { S.fixos = JSON.parse(lembrar('gm-fixos')) || {}; } catch (e) { /* valor estragado: começa sem nenhum */ }
  const fixo = () => (TELAS[atual].usaNo && S.fixos[atual]) || '';
  const noDaTela = () => { S.no = fixo() || S.livre; };
  function botaoFixar(t, id) {
    const f = !!id && S.fixos[t] === id;
    return `<button class="btn fixar" data-fixar="${t}" data-id="${esc(id)}" aria-pressed="${f}" ${id ? '' : 'disabled'} title="${f ? 'Esta tela abre sempre neste nó. Clique para soltar e escolher outro' : 'Abrir esta tela sempre neste nó'}">${ic('f08d')}${f ? 'Fixado' : 'Fixar'}</button>`;
  }
  function fixar(t, id) {
    if (S.fixos[t] === id) delete S.fixos[t]; else S.fixos[t] = id;
    guardar('gm-fixos', JSON.stringify(S.fixos));
    if (TELAS[t].usaNo) escolher(id);
    desenhar();
  }
  const nomeNo = (id) => nomeSalvo(id) || (id ? `Sem nome (${id.slice(-4).toUpperCase()})` : '');

  // ---------- comunicação ----------
  // sessão terminada: volta à tela de login e, depois dela, a esta mesma tela
  async function pedir(url, op) {
    const resp = await fetch(url, op);
    if (resp.status === 401) { location.replace('/login.html?volta=%2Fhome.html' + location.hash); return new Promise(() => {}); }
    return resp;
  }
  async function no(acao, dados) {
    let r;
    try {
      const resp = await pedir('/api/no/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ no: S.no, ...dados }) });
      r = await resp.json();
    } catch (e) { r = { ok: false, erro: 'O gateway não respondeu. Confira se ele está ligado e na rede.' }; }
    if (!r.ok) avisar(r.erro, true);
    return r;
  }
  function avisar(texto, erro) {
    const d = document.createElement('div');
    d.className = 'aviso' + (erro ? ' erro' : '');
    d.innerHTML = ic(erro ? 'f071' : 'f058') + `<span>${esc(texto)}</span><button aria-label="Fechar aviso">${ic('f00d')}</button>`;
    d.querySelector('button').onclick = () => d.remove();
    $('avisos').append(d);
    setTimeout(() => d.remove(), erro ? 12000 : 5000);
  }
  async function lerNo() {
    const id = S.no;
    if (!id || S.lendo[id]) return;
    S.lendo[id] = true; desenhar();
    const r = await no('ler');
    S.lendo[id] = false;
    if (r.ok) { S.configs[id] = r.config; S.form = null; }
    else S.lendo[id] = 'falhou';
    desenhar();
  }

  // ---------- peças comuns ----------
  function vazio(icone, titulo, texto, botao) {
    return `<div class="card vazio">${ic(icone)}<h2>${titulo}</h2><p>${texto}</p>${botao || ''}</div>`;
  }
  const botaoPesquisar = () => `<button class="btn principal" data-acao="pesquisar" ${S.pesquisando ? 'disabled' : ''}>${S.pesquisando ? ic('f2f1', 'gira') + 'Pesquisando…' : ic('f002') + 'Pesquisar nós'}</button>`;
  function barraNo(extra) {
    const ausente = fixo() && !S.nos[S.no] ? [{ endereco64: S.no }] : [];      // fixado que ainda não apareceu na rede
    const ops = [...Object.values(S.nos), ...ausente].map((n) => `<option value="${esc(n.endereco64)}" ${n.endereco64 === S.no ? 'selected' : ''}>${esc(nomeNo(n.endereco64))}</option>`).join('');
    const c = cfg(), lendo = S.lendo[S.no] === true;
    return `<div class="barra"><label class="campo">Nó com a BEESP MF<select data-acao="escolher" ${fixo() ? 'disabled' : ''}>${S.no && (S.nos[S.no] || fixo()) ? '' : '<option value="">Selecione o nó</option>'}${ops}</select></label>${botaoFixar(atual, S.nos[S.no] || fixo() ? S.no : '')}
      <button class="btn" data-acao="ler" ${!S.no || lendo ? 'disabled' : ''}>${ic('f2f1', lendo ? 'gira' : '')}${lendo ? 'Lendo o nó…' : 'Ler configuração'}</button>${extra || ''}
      ${c && c.hardware ? `<span class="info">${esc(c.hardware)}${c.dorme ? ', nó que dorme: responde quando acorda' : ''}</span>` : ''}</div>`;
  }
  // devolve o aviso que impede a tela de funcionar, ou null se está tudo pronto
  function impedimento() {
    if (!fixo() && !Object.keys(S.nos).length) return vazio('f1eb', 'Nenhum nó encontrado ainda', 'Pesquise a rede para o gateway localizar as placas BEESP MF ligadas.', botaoPesquisar());
    if (!fixo() && (!S.no || !S.nos[S.no])) return vazio('f2db', 'Escolha um nó', 'Selecione acima a placa que você quer usar.');
    if (S.samba[S.no]) return vazio('f0e7', 'Este nó está na SAMBA BLACK', 'Os relés dele são acionados na tela Relés (16 canais).', '<button class="btn" data-ir="reles">Abrir os relés</button>');
    if (!cfg()) {
      return S.lendo[S.no] === 'falhou'
        ? vazio('f071', 'Não consegui ler este nó', 'Confira se ele está ligado e no alcance da rede.', '<button class="btn" data-acao="ler">Tentar de novo</button>')
        : vazio('f2f1', 'Lendo a configuração do nó', 'Isso leva alguns segundos.');
    }
    return null;
  }
  const foraDoModo = (c) => `<div class="fora"><span>Agora: ${MODOS[cfg().pinos[c].modo].toLowerCase()}.</span><button class="btn pequeno" data-ir="config">Mudar em Pinos da BEESP MF</button></div>`;

  // telas de comandos AT e console, em xbee.js
  const XB = window.telasXBee({ S, botaoFixar, $, ic, esc, br, avisar, pedir, nomeNo, nomeSalvo, escolher: (id) => escolher(id), desenhar: () => desenhar(), tela: () => atual, janela: (d) => abrirDialogo(d), querUsb: () => $('splash').open && ehAdaptador(), usbMudou: () => { if (S.serial) janela(); } });

  const SB = window.telaSamba({ S, botaoFixar, $, ic, esc, avisar, pedir, nomeNo, botaoPesquisar, desenhar: () => desenhar(), tela: () => atual, janela: (d) => abrirDialogo(d), ir: (t) => ir(t) });

  // ---------- telas ----------
  const TELAS = {
    dispositivos: { nome: 'Dispositivos', grupo: 'Rede', icone: 'f1eb', html: telaDispositivos, ouve: ['nos', 'amostra', 'sinal'], aoAbrir: () => medirSinais() },
    saida: { nome: 'Saída digital', grupo: 'BEESP MF', icone: 'f205', html: telaSaida, ouve: ['nos', 'config'], usaNo: true },
    entrada: { nome: 'Entrada digital', grupo: 'BEESP MF', icone: 'f25a', html: telaEntrada, ouve: ['nos', 'config', 'amostra'], usaNo: true },
    analogica: { nome: 'Leitura analógica', grupo: 'BEESP MF', icone: 'f625', html: telaAnalogica, ouve: ['nos', 'config', 'amostra'], usaNo: true },
    pwm: { nome: 'Saída PWM', grupo: 'BEESP MF', icone: 'f83e', html: telaPwm, ouve: ['nos', 'config'], usaNo: true },
    reles: SB.tela,
    ...XB.telas,
    config: { nome: 'Pinos da BEESP MF', grupo: 'Configuração', icone: 'f2db', html: telaConfig, ouve: ['nos', 'config'], usaNo: true },
    admin: { nome: 'Administração', grupo: 'Configuração', icone: 'f013', html: telaAdmin, ouve: [] },
    teoria: { nome: 'Teoria Zigbee', grupo: 'Aprender', icone: 'f19d', html: () => window.TeoriaZigbee.html(), ouve: [] },
    tutorial: { nome: 'Tutorial BEESP MF', grupo: 'Aprender', icone: 'f02d', html: () => window.TutorialBeesp.html(), ouve: [] },
    samba: { nome: 'Tutorial SAMBA BLACK', grupo: 'Aprender', icone: 'f02d', html: () => window.TutorialSamba.html(), ouve: [] },
  };
  let atual = 'dispositivos';

  // O sinal vem do comando DB, lido no próprio nó: vale só para o último trecho de rádio. As faixas são nossas, não da Digi.
  const FORCA = [[-65, 4, 'Forte'], [-80, 3, 'Bom'], [-90, 2, 'Fraco'], [-999, 1, 'Muito fraco']];
  function sinal(n) {
    const s = S.sinais[n.endereco64];
    if (!s) return '<span class="sinal vago">Medindo…</span>';
    if (s.dbm === null) return `<span class="sinal vago">${s.respondeu ? 'Sem medida' : 'Sem resposta'}</span>`;
    const [, barras, nome] = FORCA.find(([min]) => s.dbm >= min);
    const pai = n.device_type !== 2 ? '' : n.parent === '0000' ? 'com o coordenador' : nomeSalvo((Object.values(S.nos).find((p) => p.my === n.parent) || {}).endereco64);
    const via = !pai ? '' : pai.startsWith('com o ') ? pai : 'com ' + pai;
    return `<span class="sinal f${barras}${s.velho ? ' velho' : ''}" title="Medido às ${hora(s.ts)}"><span class="barras" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span><strong>${nome}</strong> <span class="num">${s.dbm} dBm</span><small>${s.velho ? 'às ' + hora(s.ts) : esc(via)}</small></span></span>`;
  }
  let medindo = false, medirDepois = 0;
  /** Um nó por vez, só com esta tela aberta, e de novo a cada minuto. */
  async function medirSinais() {
    clearTimeout(medirDepois);
    if (medindo) return;
    medindo = true;
    let espera = 60000;
    for (const id of Object.keys(S.nos)) {
      if (atual !== 'dispositivos' || document.hidden) break;
      const s = S.sinais[id];
      if (s && Date.now() - s.tentou < 50000) continue;
      if (S.pesquisando) { espera = 3000; break; }
      let r;
      try { r = await (await pedir('/api/no/sinal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ no: id }) })).json(); } catch (e) { break; }
      if (!r.ok || r.ocupado) { espera = 5000; continue; }
      const tentou = Date.now();
      S.sinais[id] = r.dbm === null && s && s.dbm !== null ? { ...s, tentou, velho: true } : { dbm: r.dbm, respondeu: r.respondeu, ts: tentou, tentou };
      mudou('sinal');
    }
    medindo = false;
    if (atual === 'dispositivos') medirDepois = setTimeout(medirSinais, espera);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && atual === 'dispositivos') medirSinais(); });
  async function copiar(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {       // sem HTTPS o navegador não libera a área de transferência
      const x = document.createElement('textarea'); x.value = t; x.className = 'so-copia'; document.body.append(x); x.select();
      const ok = document.execCommand('copy'); x.remove(); return ok;
    }
  }

  function telaDispositivos() {
    const nos = Object.values(S.nos);
    const cab = `<div class="barra">${botaoPesquisar()}<span class="info">${nos.length === 1 ? '1 dispositivo na rede' : nos.length + ' dispositivos na rede'}</span></div>`;
    if (!nos.length) return cab + vazio('f1eb', 'Nenhum nó encontrado ainda', 'A pesquisa leva cerca de 8 segundos. Um XBee só aparece se estiver ligado e com o PAN ID em 0 ou igual ao do coordenador.');
    const linhas = nos.map((n) => {
      const a = S.amostras[n.endereco64], cad = S.cadastrados.includes(n.endereco64);
      return `<tr><td><strong>${esc(nomeSalvo(n.endereco64) || 'Sem nome')}</strong></td><td><span class="endereco"><span class="mono">${esc(n.endereco64.toUpperCase())}</span><button class="btn pequeno" data-copiar="${esc(n.endereco64.toUpperCase())}" aria-label="Copiar o endereço de ${esc(nomeSalvo(n.endereco64) || 'nó sem nome')}">${S.copiado === n.endereco64.toUpperCase() ? ic('f00c') + 'Copiado' : ic('f0c5') + 'Copiar'}</button></span></td><td class="mono">${esc((n.my || '').toUpperCase())}</td>
        <td>${esc(n.device_type_text || 'Não informado')}</td><td>${sinal(n)}</td><td class="num">${a && a.ts ? hora(a.ts) : 'Nenhuma'}</td>
        <td>${cad ? '<span class="selo ok">Cadastrado</span>' : `<button class="btn pequeno" data-cadastrar="${esc(n.endereco64)}">Cadastrar</button>`}</td>
        <td><button class="btn pequeno" data-config="${esc(n.endereco64)}">${ic('f1de')}Configurar</button></td></tr>`;
    }).join('');
    const filhos = {};
    nos.forEach((n) => {
      const pai = nos.find((p) => p !== n && p.my === n.parent);
      (filhos[pai ? pai.my : '0000'] ||= []).push(n);
    });
    const ramo = (id, visto) => (filhos[id] || []).filter((n) => !visto.includes(n.my)).map((n) => `<li><span class="folha">${ic(n.device_type === 1 ? 'f6ff' : 'f2db')}<span>${esc(nomeNo(n.endereco64))}<br><small>${esc(n.device_type_text)}</small></span></span>${(filhos[n.my] || []).length ? '<ul>' + ramo(n.my, [...visto, n.my]) + '</ul>' : ''}</li>`).join('');
    return cab + `<div class="card rolagem dispositivos"><table><thead><tr><th>Nome</th><th>Endereço 64 bits</th><th>MY</th><th>Tipo</th><th>Sinal</th><th>Última leitura</th><th>SiriNEO Things</th><th></th></tr></thead><tbody>${linhas}</tbody></table><p class="sub rodape-tabela">O sinal é medido pelo próprio nó e vale só para o último trecho de rádio. Se a mensagem passa por um roteador, é o sinal entre o nó e esse roteador.</p></div>
      <div class="card"><h2>Topologia da rede</h2><ul class="arvore"><li><span class="folha">${ic('f1eb')}<span>${esc(S.coordenador || 'Coordenador')}<br><small>Coordenador</small></span></span><ul>${ramo('0000', [])}</ul></li></ul></div>`;
  }

  function telaSaida() {
    const imp = impedimento();
    if (imp) return barraNo() + imp;
    return barraNo() + '<div class="grade quatro">' + DIGITAIS().map((c) => {
      const p = S.pinos[c], v = cfg().pinos[c], ok = v.modo === 'saida', on = ok && v.valor === 5;
      return `<div class="card pino ${on ? 'ligado' : ''}"><div class="pino-topo"><div><h2>Relé ${p.rele} e ${p.led}</h2><div class="sub">Pino ${p.pino}, ${p.dio}</div></div>
        ${ok ? `<button class="chave" role="switch" aria-checked="${on}" aria-label="Relé ${p.rele}" data-saida="${c}"></button>` : ''}</div>
        ${ok ? `<div class="estado"><span class="luz"></span>${on ? 'Ligado' : 'Desligado'}</div>` : foraDoModo(c)}</div>`;
    }).join('') + '</div>';
  }

  function telaEntrada() {
    const imp = impedimento();
    if (imp) return barraNo() + imp;
    const dig = (S.amostras[S.no] || {}).digitalPorts || {};
    const evs = S.eventos.filter((e) => e.no === S.no);
    return barraNo() + '<div class="grade quatro">' + DIGITAIS().map((c) => {
      const p = S.pinos[c], ok = cfg().pinos[c].modo === 'entrada', v = dig[p.dio], on = ok && v === 0;
      return `<div class="card pino ${on ? 'ligado' : ''}"><div class="pino-topo"><div><h2>Botão ${p.botao}</h2><div class="sub">Pino ${p.pino}, ${p.dio}</div></div>${ok ? `<div class="tecla">${ic('f25a')}</div>` : ''}</div>
        ${ok ? `<div class="estado"><span class="luz"></span>${v === undefined ? 'Aguardando o primeiro aperto' : on ? 'Pressionado' : 'Solto'}</div>` : foraDoModo(c)}</div>`;
    }).join('') + `</div><div class="card"><h2>Últimas mudanças</h2>${evs.length ? `<div class="rolagem"><table><thead><tr><th>Horário</th><th>Botão</th><th>Pino</th><th>Mudou para</th></tr></thead><tbody>${evs.slice(0, 12).map((e) => `<tr><td class="num">${hora(e.ts)}</td><td>${S.pinos[e.c].botao}</td><td>${S.pinos[e.c].pino} (${S.pinos[e.c].dio})</td><td>${e.on ? 'Pressionado' : 'Solto'}</td></tr>`).join('')}</tbody></table></div><button class="btn pequeno" data-acao="limpar-eventos" style="margin-top:12px">${ic('f2ed')}Limpar</button>` : '<p class="sub">Aperte um botão da placa. Cada mudança aparece aqui na hora.</p>'}</div>`;
  }

  function grafico(c) {
    const h = ((S.historico[S.no] || {})[c] || []);
    if (h.length < 2) return '<div class="graf"></div><div class="faixa"><span>O gráfico aparece a partir da segunda leitura</span></div>';
    const { min, max } = escala(h);
    const pts = h.map((q, i) => `${(i / (h.length - 1) * 100).toFixed(2)},${(38 - (q.v - min) / (max - min) * 36).toFixed(2)}`);
    return `<div class="graf" data-graf="${c}"><svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Histórico de ${esc(S.pinos[c].sensor)}"><path class="base" d="M0,40H100"/><path d="M${pts.join('L')}"/></svg></div>
      <div class="faixa num"><span>${hora(h[0].ts)}</span><span>${br(min, 1)} a ${br(max, 1)} ${h[0].u}</span><span>${hora(h[h.length - 1].ts)}</span></div>`;
  }
  function escala(h) {
    let min = Math.min(...h.map((q) => q.v)), max = Math.max(...h.map((q) => q.v));
    if (max - min < 1) { min -= 0.5; max += 0.5; }
    return { min, max };
  }
  // ---------- gauges (os mesmos da tela antiga, com a biblioteca canvas-gauges) ----------
  const FAIXA = (de, ate, cor) => ({ from: de, to: ate, color: cor });
  const AZ1 = 'rgba(129,212,250,.8)', AZ2 = 'rgba(2,136,209,.75)', VM = 'rgba(200,50,50,.75)';
  const POT = { minValue: 0, maxValue: 1023, majorTicks: [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1023], highlights: [FAIXA(200, 600, AZ1), FAIXA(600, 800, AZ2), FAIXA(800, 1023, VM)], valueInt: 4, valueDec: 0 };
  const PCT = { minValue: 0, maxValue: 100, majorTicks: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], units: '%', valueInt: 3, valueDec: 1 };
  const cores = (plate, c) => ({ colorPlate: plate, colorTitle: c, colorMajorTicks: c, colorMinorTicks: c, colorNumbers: c, colorUnits: c });
  const GAUGES = {
    pot1: { nome: 'Potenciômetro 1', canal: 'D1', campo: 'contagem', op: POT },
    pot2: { nome: 'Potenciômetro 2', canal: 'D0', campo: 'contagem', op: POT },
    umidade: { nome: 'Umidade relativa', campo: 'umidade', op: { ...PCT, highlights: [], ...cores('#52B3D9', '#fff') } },
    luz: { nome: 'Luminosidade', canal: 'D2', campo: 'valor', op: { ...PCT, highlights: [FAIXA(0, 25, 'rgba(44,45,45,.75)'), FAIXA(25, 60, 'rgba(108,109,109,.75)'), FAIXA(60, 100, 'rgba(255,255,255,.75)')], ...cores('#B3E5FC', '#333') } },
    temp: { nome: 'Temperatura', canal: 'D3', campo: 'valor', linear: true, op: { minValue: -20, maxValue: 100, majorTicks: [-20, 0, 20, 40, 60, 80, 100], units: '°C', valueInt: 2, valueDec: 1, highlights: [FAIXA(60, 100, VM)] } },
    chuva: { nome: 'Índice pluviométrico', campo: 'pct' },
  };
  const pecas = {};                 // canvas reaproveitado: assim o ponteiro anda em vez de recomeçar do zero
  function peca(k) {
    if (pecas[k]) return pecas[k];
    const d = GAUGES[k], cv = document.createElement('canvas');
    const base = { renderTo: cv, title: false, minorTicks: 2, strokeTicks: false, valueBox: true, animationRule: 'linear', animationDuration: 400, fontValue: 'Consolas', value: d.op.minValue, ...d.op };
    const g = d.linear
      ? new LinearGauge({ ...base, width: 130, height: 260, borders: false, borderShadowWidth: 0, colorPlate: '#fff', barWidth: 10, needleType: 'arrow', needleWidth: 2, tickSide: 'left', numberSide: 'left', needleSide: 'left' })
      : new RadialGauge({ ...base, width: 250, height: 250 });
    g.draw();
    return (pecas[k] = { cv, g });
  }
  const canalDe = (k) => GAUGES[k].canal || (S.canais[S.no] || {})[k] || '';
  function valorGauge(k, b) {       // { v } com leitura, ou { motivo } sem inventar número
    const c = canalDe(k);
    if (!c) return { motivo: 'Sem sensor ligado' };
    if (GAUGES[k].canal) {
      const outro = ['umidade', 'chuva'].find((x) => canalDe(x) === c);
      if (outro) return { motivo: `Canal ${S.pinos[c].dio} em uso por ${GAUGES[outro].nome.toLowerCase()}` };
    }
    if (cfg().pinos[c].modo !== 'analogico') return { motivo: `Pino ${S.pinos[c].pino} fora da leitura analógica`, config: true };
    const r = b[c];
    if (!r) return { motivo: 'Aguardando a primeira leitura' };
    return { v: GAUGES[k].campo === 'pct' ? r.contagem / 1023 * 100 : r[GAUGES[k].campo], mv: r.mv };
  }
  function telaGauges(b) {
    return '<div class="grade gauges">' + Object.entries(GAUGES).map(([k, d]) => {
      const q = valorGauge(k, b), tem = q.v !== undefined, c = canalDe(k);
      const palco = k === 'chuva' ? `<div class="chuva"><i style="height:${tem ? q.v : 0}%"></i><b class="num">${tem ? br(q.v, 1) + '%' : 'N/D'}</b></div>` : '';
      const escolha = d.canal ? '' : `<select data-canal="${k}" aria-label="Canal do sensor de ${d.nome.toLowerCase()}"><option value="">Sem sensor ligado</option>${ANALOGICOS().map((x) => `<option value="${x}" ${x === c ? 'selected' : ''}>${S.pinos[x].dio}, no lugar de ${esc(S.pinos[x].sensor)}</option>`).join('')}</select>`;
      return `<div class="card g ${tem ? '' : 'sem'}"><h2>${d.nome}</h2><div class="palco" data-gauge="${k}" role="img" aria-label="${d.nome}: ${tem ? br(q.v, 1) : esc(q.motivo)}">${palco}</div>
        <div class="legenda num">${tem ? `Pino ${S.pinos[c].pino}, ${S.pinos[c].dio}, ${br(q.mv, 0)} mV${parado(c) ? '<br><b class="texto-erro">Parado no máximo</b>' : ''}` : !c && !d.canal ? '' : esc(q.motivo)}</div>${q.config ? '<button class="btn pequeno" data-ir="config">Mudar em Pinos da BEESP MF</button>' : ''}${escolha}</div>`;
    }).join('') + '</div>';
  }
  function encaixarGauges() {
    const b = (S.amostras[S.no] || {}).beesp || {};
    $('pagina').querySelectorAll('[data-gauge]').forEach((el) => {
      const k = el.dataset.gauge; if (k === 'chuva') return;
      const { cv, g } = peca(k), q = valorGauge(k, b);
      el.append(cv);
      g.update({ valueBox: q.v !== undefined });
      g.value = q.v !== undefined ? q.v : g.options.minValue;
    });
    if (S.cheia) medirCheia(); else { medirGauges(); medirCartoes(); }
  }
  // os seis cabem na tela: 3 x 2 quando há altura, ou todos em uma linha; no celular, 2 por linha
  function medirGauges() {
    const el = $('pagina').querySelector('.gauges'); if (!el || S.cheia) return;
    const pg = $('pagina'), W = el.clientWidth, H = pg.clientHeight - (el.getBoundingClientRect().top - pg.getBoundingClientRect().top + pg.scrollTop) - 20, VAO = 12, LADOS = 32, RESTO = 126;
    const lado = (col) => Math.min((W - VAO * (col - 1)) / col - LADOS, (H - VAO * (6 / col - 1)) / (6 / col) - RESTO, 250);
    let col = 3; if (W < 700) col = 2; else if (lado(3) < 180 && lado(6) > lado(3)) col = 6;
    const t = W < 700 ? Math.min((W - VAO) / 2 - LADOS, 250) : Math.max(lado(col), 110);
    el.style.setProperty('--colunas', col); el.style.setProperty('--lado', Math.floor(t) + 'px');
    el.classList.toggle('juntos', col === 6);
    const sobra = pg.scrollHeight - pg.clientHeight;      // legenda em duas linhas ou botão a mais: desconta do desenho
    if (W >= 700 && sobra > 0) el.style.setProperty('--lado', Math.max(110, Math.floor(t - sobra / (6 / col))) + 'px');
  }
  new ResizeObserver(() => medirGauges()).observe($('pagina'));

  // três leituras seguidas no máximo: o conversor não enxerga acima da referência, e o número deixa de valer
  const parado = (c) => { const h = ((S.historico[S.no] || {})[c] || []).slice(-3); return h.length === 3 && h.every((q) => q.n >= 1022); };
  const COR = { D0: 'v1', D1: 'v2', D2: 'v3', D3: 'v4' };         // a cor é da variável: a mesma no cartão, no gráfico e na tabela
  function avisoParado(c, r) {
    const ref = r.mv / r.contagem * 1023, av = [0, 1].includes(cfg().av);
    return `<div class="parado">${ic('f071')}<span><strong>Parado no máximo (1023).</strong> O pino chegou ao limite de ${br(ref / 1000, 2)} V, e o valor pode não valer. Confira o jumper ${esc(S.pinos[c].jumper_sensor)} e o sensor${av ? ', ou aumente a referência (AV) em Configurar XBee' : ''}.</span></div>`;
  }
  // os cartões ocupam a tela toda: 2 x 2 quando há altura, ou todos em uma linha; no celular, um por linha
  function medirCartoes() {
    const el = $('pagina').querySelector('.leituras'); if (!el || S.cheia) return;
    const pg = $('pagina'), W = el.clientWidth, VAO = 12, n = el.children.length, tab = el.nextElementSibling, det = tab && tab.querySelector('details');
    const resto = !tab ? 0 : 16 + tab.offsetHeight - (det && det.open ? det.offsetHeight - det.querySelector('summary').offsetHeight : 0);
    const H = pg.clientHeight - (el.getBoundingClientRect().top - pg.getBoundingClientRect().top + pg.scrollTop) - resto - 33, alt = (H - VAO) / 2;
    const col = W < 700 ? 1 : alt < 205 && W >= 900 ? n : Math.min(n, 2);
    el.style.setProperty('--colunas', col); el.style.minHeight = W < 700 ? '' : Math.floor(H) + 'px';
  }
  new ResizeObserver(() => { medirCartoes(); if (CURSO[atual]) CURSO[atual][1]().alinhar(); }).observe($('pagina'));

  function telaAnalogica() {
    const imp = impedimento();
    const ler = imp ? '' : `<button class="btn principal" data-acao="amostrar">${ic('f625')}Ler agora</button>`;
    if (imp) return barraNo() + imp;
    const a = S.amostras[S.no] || {}, b = a.beesp || {}, ms = cfg().ir_ms;
    const ativos = ANALOGICOS().filter((c) => cfg().pinos[c].modo === 'analogico');
    const nota = !ativos.length ? '' : `<span class="info">${ms ? `Leitura a cada ${br(ms / 1000, ms % 1000 ? 1 : 0)} s.` : 'O envio automático está desligado neste nó. Use Ler agora ou escolha um intervalo em Pinos da BEESP MF.'}</span>`;
    const lidos = ativos.map((c) => b[c]).filter(Boolean), limite = lidos.length > 1 && lidos.every((r) => r.contagem >= 1022)
      ? '<p class="nota alerta">Todas as entradas estão no valor máximo (1023). Confira se este XBee está na BEESP MF: sem os sensores ligados, os valores não valem.</p>' : '';
    const vista = `<div class="modo" role="group" aria-label="Forma de exibição">${[['gauges', 'Gauges'], ['cartoes', 'Cartões e gráfico']].map(([v, n]) => `<button data-vista="${v}" aria-pressed="${S.vista === v}">${n}</button>`).join('')}</div>`;
    const cheia = `<button class="btn cheia-botao" data-cheia="${S.cheia ? '' : '1'}">${ic(S.cheia ? 'f066' : 'f065')}${S.cheia ? 'Sair da tela inteira' : 'Tela inteira'}</button>`;
    if (S.cheia) {
      return `<div class="cheia-topo"><img src="painel/logo.png" alt="SiriNEO Things"><strong>${esc(nomeNo(S.no))}</strong>${vista}${ler}${cheia}</div><div class="cheia-corpo">${S.vista === 'gauges' ? telaGauges(b) : cartoes(b)}${ativos.length ? `<div class="card cheia-tabela">${lidas(ativos, 5)}</div>` : ''}</div>`;
    }
    if (S.vista === 'gauges') return barraNo(ler + vista + nota + cheia) + limite + telaGauges(b);
    return barraNo(ler + vista + nota + cheia) + limite + cartoes(b) + (ativos.length ? `<div class="card"><details ${S.tabela ? 'open' : ''} data-tabela><summary>Ver as leituras em tabela</summary><div class="rolagem">${lidas(ativos)}</div></details></div>` : '');
  }
  const CURTO = { D0: 'Pot. 2', D1: 'Pot. 1', D2: 'Luz', D3: 'Temp.' };   // cabeçalho em tela pequena
  const lidas = (cs, linhas) => `<table class="lidas"><thead><tr><th>Horário</th>${cs.map((c) => `<th class="${COR[c]}"><span class="longo">${S.pinos[c].sensor}</span><span class="curto">${CURTO[c]}</span></th>`).join('')}</tr></thead><tbody>${tabela(cs, linhas)}</tbody></table>`;
  function cartoes(b) {
    return '<div class="grade leituras">' + ANALOGICOS().map((c) => {
      const p = S.pinos[c], r = b[c], ok = cfg().pinos[c].modo === 'analogico', max = ok && r && parado(c);
      return `<div class="card pino ${COR[c]}"><div class="pino-topo"><div><h2>${p.sensor}</h2><div class="sub">Pino ${p.pino}, ${p.dio}</div></div>${ok && r ? `<div class="valor ${max ? 'duvida' : ''}">${br(r.valor, 1)}<small>${r.unidade}</small></div>` : ''}</div>${!ok ? foraDoModo(c) : !r ? '<div class="sub">Aguardando a primeira leitura</div>'
        : `${max ? avisoParado(c, r) : (r.unidade === '%' ? `<div class="medidor"><i style="width:${Math.max(0, Math.min(100, r.valor))}%"></i></div>` : '') + `<div class="sub num">${br(r.mv, 0)} mV, contagem ${r.contagem} de 1023</div>${grafico(c)}`}`}</div>`;
    }).join('') + '</div>';
  }
  // tela inteira: esconde menu e barras e reparte a tela entre as leituras e a tabela, sem rolagem.
  // No iPhone o navegador não libera a tela inteira para a página; lá só as barras do painel somem.
  function telaCheia(liga) {
    S.cheia = liga; document.body.classList.toggle('cheia', liga);
    const d = document.documentElement;
    if (liga && d.requestFullscreen) d.requestFullscreen().catch(() => {});
    if (!liga && document.fullscreenElement) document.exitFullscreen();
    if (atual === 'analogica') desenhar();
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.cheia) telaCheia(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.cheia) telaCheia(false); });
  function medirCheia() {
    const corpo = $('pagina').querySelector('.cheia-corpo'); if (!corpo) return;
    const W = corpo.clientWidth, H = corpo.clientHeight, aoLado = H < 520 && W > H;
    corpo.classList.toggle('ao-lado', aoLado); corpo.classList.toggle('compacta', W < 700 || H < 520);
    const el = corpo.querySelector('.grade'), w = el.clientWidth, h = el.clientHeight, n = el.children.length, VAO = 10;
    if (el.classList.contains('leituras')) { el.style.setProperty('--colunas', Math.min(n, 2)); return; }
    const pequena = corpo.classList.contains('compacta'), LADOS = pequena ? 16 : 30, FOLGA = pequena ? 34 : 56;   // bordas e espaços do cartão
    const lado = (col) => {
      el.style.setProperty('--colunas', col);
      const lin = Math.ceil(n / col), textos = Math.max(...[...el.children].map((c) => c.querySelector('h2').offsetHeight + c.querySelector('.legenda').offsetHeight));
      return Math.min((w - VAO * (col - 1)) / col - LADOS, (h - VAO * (lin - 1)) / lin - textos - FOLGA);
    };
    const [col, maior] = [2, 3, 6].map((c) => [c, lado(c)]).reduce((a, c) => (c[1] > a[1] ? c : a));
    el.style.setProperty('--colunas', col); el.style.setProperty('--lado', Math.max(48, Math.floor(maior)) + 'px');
  }
  new ResizeObserver(medirCheia).observe($('pagina'));

  function tabela(cs, linhas = 20) {
    const h = S.historico[S.no] || {}, ts = [...new Set(cs.flatMap((c) => (h[c] || []).map((q) => q.ts)))].sort((x, y) => y - x).slice(0, linhas);
    return ts.map((t) => `<tr class="num"><td>${hora(t)}</td>${cs.map((c) => { const q = (h[c] || []).find((x) => x.ts === t); return `<td class="${COR[c]}">${q ? br(q.v, 1) + ' ' + q.u : ''}</td>`; }).join('')}</tr>`).join('');
  }

  function telaPwm() {
    const imp = impedimento();
    if (imp) return barraNo() + imp;
    if (cfg().aceita_pwm === false) return barraNo() + vazio('f83e', 'Este módulo não tem saída PWM', `O nó usa um ${esc(cfg().hardware)}. Para controlar o brilho por PWM, coloque um XBee 3 na placa.`);
    return barraNo() + '<p class="nota">Retire os jumpers J2 e J3 antes de usar o PWM. Eles ligam os relés HK1 e HK2 a estes mesmos pinos, e relé não deve ser acionado por PWM.</p><div class="grade dupla">'
      + DIGITAIS().filter((c) => S.pinos[c].pwm).map((c) => {
        const p = S.pinos[c], ok = cfg().pinos[c].modo === 'pwm', v = cfg().pwm[c];
        return `<div class="card pino"><div class="pino-topo"><div><h2>Brilho do ${p.led}</h2><div class="sub">Pino ${p.pino}, ${c === 'P0' ? 'PWM0' : 'PWM1'}</div></div>${ok ? `<div class="valor num"><span data-pct="${c}">${v}</span><small>%</small></div>` : ''}</div>
          ${ok ? `<input type="range" min="0" max="100" value="${v}" data-pwm="${c}" aria-label="Brilho do ${p.led} em porcentagem"><div class="atalhos">${[0, 25, 50, 75, 100].map((x) => `<button class="btn" data-pwm-atalho="${c}" data-v="${x}">${x}%</button>`).join('')}</div>` : foraDoModo(c)}</div>`;
      }).join('') + '</div>';
  }

  // soquete XBee da BEESP MF: pinos que esta tela não configura (brochura V1.2)
  const FIXOS = { 1: '3,3 V', 2: 'DOUT (TX)', 3: 'DIN (RX)', 4: 'RGB verde', 5: 'Reset', 8: 'RGB azul', 9: 'RGB vermelho', 10: 'GND', 13: 'LED On/Sleep', 14: 'SCL', 15: 'LED Assoc', 16: 'SDA' };
  const FUNCOES = [['saida', 'Saída digital', 'f205'], ['entrada', 'Entrada digital', 'f25a'], ['analogico', 'Leitura analógica', 'f625'], ['pwm', 'Saída PWM', 'f83e']];
  function montarForm() {
    if (S.form && S.form.no === S.no) return S.form;
    const c = cfg();
    S.form = { no: S.no, ir: c.ir_ms || 0, gravar: true, pinos: Object.fromEntries(Object.keys(S.pinos).map((k) => [k, c.pinos[k].modo])) };
    return S.form;
  }
  function jumper(p, m) {
    if (m === 'entrada') return `Jumper ${p.jumper_botao}`;
    if (m === 'analogico') return `Jumper ${p.jumper_sensor}`;
    if (m === 'pwm') return `Jumper ${p.jumper_saida}, sem J2 e J3`;
    if (m === 'saida') return `Jumper ${p.jumper_saida}` + (p.pwm ? ', com J2 e J3' : '');
    return '';
  }
  function telaConfig() {
    const imp = impedimento();
    if (imp) return barraNo() + imp;
    const f = montarForm(), c = cfg(), semPwm = c.aceita_pwm === false;
    const mud = Object.keys(f.pinos).filter((k) => f.pinos[k] !== c.pinos[k].modo);
    const irMudou = f.ir !== (c.ir_ms || 0);
    const linhas = Object.keys(S.pinos).map((k) => {
      const p = S.pinos[k], m = f.pinos[k];
      const ops = (c.pinos[k].modo === 'outro' ? ['outro'] : []).concat(p.modos).map((o) => `<option value="${o}" ${o === m ? 'selected' : ''} ${o === 'pwm' && semPwm ? 'disabled' : ''}>${MODOS[o]}${o === 'pwm' && semPwm ? ' (só XBee 3)' : ''}</option>`).join('');
      return `<tr class="${mud.includes(k) ? 'mudou' : ''}"><td><strong>Pino ${p.pino}</strong><br><small>${p.dio}</small></td><td>${p.sensor || `${p.led}, ${p.rele}, ${p.botao}`}</td><td><select data-modo="${k}" aria-label="Modo do pino ${p.pino}">${ops}</select></td><td><small>${jumper(p, m)}</small></td></tr>`;
    }).join('');
    const porPino = Object.fromEntries(Object.entries(S.pinos).map(([k, p]) => [p.pino, k]));
    const perna = (n, lado, linha) => {
      const k = porPino[n], m = k && f.pinos[k], usado = k && !['desligado', 'outro'].includes(m);
      const nome = !k ? FIXOS[n] : S.pinos[k].sensor ? { D0: 'Pot. 2', D1: 'Pot. 1', D2: 'LDR', D3: 'TMP36' }[k] : m === 'entrada' ? S.pinos[k].botao : m === 'pwm' ? `${S.pinos[k].led} PWM` : `${S.pinos[k].led}, ${S.pinos[k].rele}`;
      const b = `<b>${n}</b>`;
      return `<div class="perna ${lado} ${usado ? 'usado' : ''}" style="grid-row:${linha}">${lado === 'esq' ? `<span>${nome}</span>${b}` : `${b}<span>${nome}</span>`}</div>`;
    };
    let soq = '';
    for (let i = 0; i < 10; i++) soq += perna(i + 1, 'esq', i + 1) + perna(20 - i, 'dir', i + 1);
    const irs = [0, 1000, 5000, 10000, 30000, 60000];
    if (!irs.includes(f.ir)) irs.push(f.ir);
    const temAna = ANALOGICOS().some((k) => f.pinos[k] === 'analogico');
    const resumo = mud.map((k) => `<li>Pino ${S.pinos[k].pino}: de ${MODOS[c.pinos[k].modo].toLowerCase()} para ${MODOS[f.pinos[k]].toLowerCase()}</li>`).join('') + (irMudou ? `<li>Envio automático: ${f.ir ? 'a cada ' + f.ir / 1000 + ' s' : 'desligado'}</li>` : '');
    return barraNo() + `<div class="funcoes">${FUNCOES.map(([m, n, i]) => `<button class="btn" data-funcao="${m}" ${m === 'pwm' && semPwm ? 'disabled title="Só o XBee 3 tem saída PWM"' : ''}>${ic(i)}${n}</button>`).join('')}</div>
      <p class="nota">Escolha uma função para preencher os pinos ou ajuste um por um. Os pinos 6, 7, 11 e 12 servem ao LED, ao relé e ao botão ao mesmo tempo, então cada um faz uma função por vez. A leitura analógica usa outros pinos e funciona junto com qualquer uma.</p>
      <div class="config"><div class="card"><h2>Pinos da BEESP MF</h2><table class="tabela-pinos"><thead><tr><th>Pino</th><th>Na placa</th><th>Função</th><th>Jumper na placa</th></tr></thead><tbody>${linhas}</tbody></table>
        <div class="rodape-form"><label class="campo">Envio automático de leituras<select data-ir-ms>${irs.map((v) => `<option value="${v}" ${v === f.ir ? 'selected' : ''}>${v ? `A cada ${br(v / 1000, v % 1000 ? 1 : 0)} s` : 'Desligado'}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-gravar ${f.gravar ? 'checked' : ''}>Manter depois de desligar o nó</label>
        <button class="btn principal" data-acao="aplicar" ${S.aplicando || !(resumo || f.gravar) ? 'disabled' : ''}>${S.aplicando ? ic('f2f1', 'gira') + 'Aplicando…' : ic('f0c7') + 'Aplicar no nó'}</button></div>
        <div class="resumo">${resumo ? `O que vai mudar:<ul>${resumo}</ul>` : 'Nenhuma mudança em relação ao que está no nó.'}${temAna && !f.ir ? '<p>Com o envio desligado, as leituras só chegam pelo botão Ler agora.</p>' : ''}</div></div>
      <div class="card"><h2>Soquete XBee</h2><div class="soquete"><div class="corpo">XBee</div>${soq}</div></div></div>`;
  }

  // ---------- administração ----------
  // Três passos para colocar o gateway para funcionar; o resto fica em Opções avançadas.
  // Os formulários são desenhados uma vez só; depois apenas as partes que mudam (data-adm) são atualizadas,
  // para nunca apagar o que alguém está digitando.
  const TIPOS = { temperature: 'Temperatura/Umidade', button: 'Botão', sensor: 'Sensor', actuator: 'Atuador' };
  const INFO = { ieee: 'Endereço 64 bits', nome: 'Nome', pan_id: 'PAN ID', canal: 'Canal', associacao: 'Associação', firmware: 'Firmware', api_mode: 'Modo API', coordenador: 'Coordenador', join_time: 'Tempo de entrada', scan_channels: 'Canais de busca', my: 'MY' };
  const LEITURAS = { temperature: ['Temperatura', ' °C'], humidity: ['Umidade', ' %'], luminosity_pct: ['Luz', ' %'], pot1_pct: ['Potenciômetro 1', ' %'], pot2_pct: ['Potenciômetro 2', ' %'], battery_pct: ['Bateria', ' %'], button: ['Botão', ''], texto: ['Texto', ''] };
  const pares = (l) => `<dl class="pares">${l.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const texto = (n, rotulo, valor, extra) => `<label class="campo">${rotulo}<input type="text" name="${n}" value="${esc(valor)}" autocomplete="off" spellcheck="false" ${extra || ''}></label>`;
  const quando = (ts) => ts ? new Date(ts * 1000).toLocaleString('pt-BR') : 'Nenhum desde que ligou';
  const falha = (f) => f ? `${quando(f[0])}. ${esc(f[1])}` : 'Nenhuma desde que ligou';
  const escolha = (n, rotulo, valor, opcoes) => `<label class="campo">${rotulo}<select name="${n}">${opcoes.map(([v, t]) => `<option value="${esc(v)}" ${v === valor ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const acao = (nome, icone, rotulo, cls) => `<button type="button" class="btn ${cls || ''}" data-admin="${nome}" ${S.admAcao ? 'disabled' : ''}>${S.admAcao === nome ? ic('f2f1', 'gira') + 'Aguarde…' : ic(icone) + rotulo}</button>`;
  const selo = (ok, sim, nao) => `<span class="selo ${ok ? 'ok' : 'ruim'}">${ok ? ic('f00c') + sim : nao}</span>`;
  const temToken = (a) => a.config.token !== '(vazio)';
  const ADM = {
    seloToken: (a) => selo(temToken(a), 'Token salvo', 'Falta o token'),
    seloCadastro: (a) => selo(a.dispositivos.length, a.dispositivos.length === 1 ? '1 cadastrado' : a.dispositivos.length + ' cadastrados', 'Nenhum cadastrado'),
    envio(a) {
      if (!temToken(a)) return '';
      const o = a.status.sirineo, cod = o.ultimo_http;
      const r = !cod && !o.erro ? 'Nada foi enviado ainda.' : cod >= 200 && cod < 300 ? 'O último envio foi aceito pela SiriNEO Things.' : `<span class="texto-erro">O último envio falhou${cod ? ` (HTTP ${esc(cod)})` : ''}. ${esc(o.erro)}</span>`;
      return `${acao('heartbeat', 'f1d8', 'Testar envio')}<span>${r}${o.pendentes ? ` ${o.pendentes} na fila.` : ''}</span>${a.status.comandos.erro ? `<span class="texto-erro">A última consulta de comandos falhou: ${esc(a.status.comandos.erro)}.</span>` : ''}`;
    },
    procurar: () => acao('discover', 'f002', 'Procurar nós', 'principal') + (S.admAcao === 'discover' ? '<span>Leva cerca de 8 segundos.</span>' : ''),
    achados(a) {
      if (!a.descobertos.length) return '';
      return `<h3>Encontrados</h3><ul class="lista">${a.descobertos.map((d) => `<li><div><strong>${esc(d.nome || 'Nó sem nome')}</strong><small class="mono">${esc(d.ieee)}</small></div><button type="button" class="btn pequeno" data-cadastrar="${esc(d.ieee)}">Cadastrar</button></li>`).join('')}</ul>`;
    },
    cadastrados(a) {
      if (!a.dispositivos.length) return '';
      return `<h3>Cadastrados</h3><ul class="lista">${a.dispositivos.map((d) => {
        const l = Object.keys(LEITURAS).filter((k) => k in d.leitura).map((k) => `${LEITURAS[k][0]}: ${esc(d.leitura[k])}${LEITURAS[k][1]}`).join(', ');
        const botoes = S.excluir === d.ieee ? `<button type="button" class="btn pequeno perigo" data-excluir-sim="${esc(d.ieee)}">Excluir mesmo</button><button type="button" class="btn pequeno" data-excluir="">Cancelar</button>` : `<button type="button" class="btn pequeno" data-excluir="${esc(d.ieee)}">Excluir</button>`;
        return `<li><div><strong>${esc(d.nome)}</strong><small>${esc(TIPOS[d.tipo] || d.tipo)}, <span class="mono">${esc(d.ieee)}</span>${d.ativo ? '' : ', inativo'}</small></div><div class="leitura">${l ? `${l}<small>às ${esc(d.leitura.ts)}</small>` : '<small>Nenhuma leitura ainda</small>'}</div><div class="acoes">${botoes}</div></li>`;
      }).join('')}</ul>`;
    },
    status(a) {
      const x = a.status.serial, o = a.status.sirineo, u = a.status.uptime_s;
      return pares([['Gateway ligado há', `${Math.floor(u / 3600)} h ${Math.floor(u / 60) % 60} min`], ['Frames recebidos', br(x.frames_rx, 0)],
        ['Envios à SiriNEO', `${o.enviados_ok} aceitos, ${o.falhas} falhas, ${o.descartados} descartados, ${o.pendentes} na fila`],
        ['Último envio aceito', quando(o.ultimo_ok)], ['Última falha de envio', falha(o.falha)], ['Última falha nos comandos', falha(a.status.comandos.falha)]]);
    },
    comandos(a) {
      const c = a.status.comandos;
      if (!c.ativo) return `<p class="sub">Comandos desligados. ${temToken(a) ? 'Para a SiriNEO Things acionar os nós, escolha Ligado e salve.' : 'Salve primeiro o token do gateway.'}</p>`;
      const st = { consultando: 'Consultando', parado: 'Parado, tenta de novo a cada 5 minutos', tentando: 'Tentando de novo' }[c.situacao] || 'Começando';
      return pares([['Busca de comandos', st], ['Comandos', `${c.executados} executados, ${c.recusados} não executados, ${c.na_fila} na fila`], ['Confirmações a entregar', c.confirmar]]) + (c.erro ? `<p class="texto-erro">Erro: ${esc(c.erro)}.</p>` : '');
    },
    manutencao: () => acao('info', 'f05a', 'Ler dados do XBee') + acao('enable_api', 'f120', 'Colocar em modo API (AP=1)'),
    resultado: () => S.admResultado || '',
    eventos: (a) => a.eventos.length ? `<div class="eventos" tabindex="0" aria-label="Eventos do gateway">${a.eventos.map((e) => `<div class="${e.level === 'info' ? '' : 'texto-erro'}"><span class="num">${esc(e.ts)}</span> ${esc(e.msg)}</div>`).join('')}</div>` : '<p class="sub">Sem eventos.</p>',
  };
  const responde = () => !!S.serial.xbee || S.serial.serial.frames_rx > 0;
  const passo = (n, nomeSelo, titulo, ajuda, corpo) => `<section class="card passo"><div class="numero" aria-hidden="true">${n}</div><div class="corpo-passo"><header><h2>${titulo}</h2><span data-adm="${nomeSelo}"></span></header><p class="sub">${ajuda}</p>${corpo}</div></section>`;
  const dicaToken = (t) => t === '(vazio)' ? 'sneo_gw_...' : t + '  (já salvo; cole outro para trocar)';
  function telaAdmin() {
    const a = S.adm;
    if (!a) return vazio('f2f1', 'Carregando a administração', 'Só um instante.');
    const c = a.config;
    return `<div id="adm">
      ${passo(1, 'seloToken', 'Informe o token do gateway', 'Ele identifica este gateway na SiriNEO Things. Copie da plataforma, no cadastro do gateway, e cole aqui.',
    `<form class="linha-form" data-form="config" data-aviso="Token salvo.">${texto('token', 'Token do gateway', '', `required placeholder="${esc(dicaToken(c.token))}"`)}<button class="btn principal">Salvar</button></form><div class="aviso-passo" data-adm="envio"></div>`)}
      ${passo(2, 'seloCadastro', 'Cadastre os nós', 'Procure os nós ligados na rede e cadastre cada um com o token dele. Só os cadastrados enviam leituras à SiriNEO Things.',
    `<div class="aviso-passo" data-adm="procurar"></div><div data-adm="achados"></div>
      <form class="cadastro" data-form="cadastrar" hidden><h3>Cadastrar nó</h3>
        <div class="dois">${texto('ieee', 'Endereço 64 bits', '', 'required placeholder="0013A20040581A1E"')}${texto('nome', 'Nome', '', 'required')}</div>
        <div class="dois">${texto('token', 'Token do dispositivo', '', 'required placeholder="sneo_dev_..."')}<label class="campo">Tipo<select name="tipo">${Object.entries(TIPOS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>
        <details><summary>Ajustes do sensor</summary><div class="dois">${texto('adc_temp', 'Canal da temperatura', 'AD3')}${texto('adc_hum', 'Canal da umidade', '', 'placeholder="Sem sensor"')}${texto('min_interval_s', 'Segundos entre envios (0 envia todos)', '0', 'inputmode="decimal"')}</div></details>
        <div class="fim"><button class="btn principal">Salvar nó</button><button type="button" class="btn" data-fechar-cadastro>Cancelar</button></div></form>
      <button type="button" class="btn-texto" data-cadastrar-manual>Cadastrar digitando o endereço</button>
      <div data-adm="cadastrados"></div>`)}
      <details class="card avancado"><summary>Opções avançadas</summary>
        <div class="grade dupla">
          <form class="form" data-form="config" data-depois="apply"><h3>Rede Zigbee</h3><p class="sub">Os nós só entram na rede se usarem o mesmo PAN ID. Mude apenas se for necessário.</p>
            <div class="dois">${texto('nome_no', 'Nome do coordenador', c.nome_no, 'required maxlength="20" pattern="[A-Za-z0-9]+" title="Até 20 letras e números, sem espaços"')}${texto('pan_id', 'PAN ID (hexadecimal)', c.pan_id, 'required')}</div>
            <div class="fim"><button class="btn">Salvar e gravar no XBee</button></div></form>
          <form class="form" data-form="config" data-aviso="Configuração salva."><h3>Gateway</h3>
            <div class="dois">${texto('gateway_id', 'Identificação do gateway', c.gateway_id, 'required')}${texto('channel', 'Canal Zigbee (só informativo)', c.channel, 'required')}</div>
            ${texto('sirineo_url', 'Endereço da SiriNEO Things', c.sirineo_url, 'required')}
            <div class="fim"><button class="btn">Salvar</button></div></form>
          <form class="form" data-form="config" data-aviso="Configuração salva."><h3>Comandos da SiriNEO Things</h3><p class="sub">Permite acionar relés, PWM e LED RGB dos nós cadastrados pela plataforma.</p>
            <div class="dois">${escolha('comandos_ativo', 'Receber comandos', c.comandos_ativo ? '1' : '0', [['0', 'Desligado'], ['1', 'Ligado']])}${texto('comandos_intervalo_s', 'Segundos entre as consultas', c.comandos_intervalo_s, 'required inputmode="numeric"')}</div>
            ${escolha('telemetria_v11', 'Campos novos da telemetria', c.telemetria_v11 === true ? '1' : c.telemetria_v11 || '0', [['0', 'Desligado'], ...a.dispositivos.map((d) => [d.ieee, 'Só ' + d.nome]), ['1', 'Todos os nós']])}
            <div class="fim"><button class="btn">Salvar</button></div><div data-adm="comandos"></div></form>
          <div class="form"><h3>Manutenção</h3><div class="fim" data-adm="manutencao"></div><div data-adm="resultado" role="status"></div><div data-adm="status"></div></div>
          <div class="form"><h3>Eventos</h3><div data-adm="eventos"></div></div>
        </div></details></div>`;
  }
  function abrirCadastro(ieee) {
    const f = $('pagina').querySelector('[data-form=cadastrar]'), nome = ieee && nomeSalvo(ieee.toLowerCase());
    f.reset(); f.hidden = false;
    f.elements.ieee.value = (ieee || '').toUpperCase(); if (nome) f.elements.nome.value = nome;
    f.scrollIntoView({ block: 'center' });
    f.elements[!ieee ? 'ieee' : nome ? 'token' : 'nome'].focus({ preventScroll: true });
  }
  function atualizarAdmin(novo) {
    if (novo) { S.adm = novo; S.cadastrados = novo.dispositivos.map((d) => d.ieee.toLowerCase()); S.nomes = novo.nomes; }
    if (atual === 'admin' && S.adm && !$('adm')) $('pagina').innerHTML = telaAdmin();
    if (!$('adm')) return;
    $('pagina').querySelectorAll('[data-adm]').forEach((el) => {
      const h = ADM[el.dataset.adm](S.adm);
      if (el.desenho === h) return;       // igual ao que está na tela: não mexe em foco nem rolagem
      el.desenho = h; el.innerHTML = h;
    });
    if (S.adotar && atual === 'admin') { const x = S.adotar; S.adotar = ''; abrirCadastro(x); }
  }
  async function carregarAdmin() {
    try { atualizarAdmin(await (await pedir('/api/admin')).json()); } catch (e) { status(null); }
  }
  async function admin(acao, dados) {
    let r;
    try { r = await (await pedir('/api/admin/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) })).json(); } catch (e) { r = { ok: false, erro: 'O gateway não respondeu. Confira se ele está ligado e na rede.' }; }
    if (r.admin) atualizarAdmin(r.admin);
    if (r.erro) avisar(r.erro, true);
    return r;
  }
  async function acaoAdmin(nome) {
    S.admAcao = nome; S.admResultado = ''; atualizarAdmin(); if (S.serial) janela();
    const r = await admin('acao', { nome });
    S.admAcao = '';
    if (r.info) {
      const l = Object.entries(INFO).filter(([k]) => r.info[k]);
      S.admResultado = l.length ? pares(l.map(([k, n]) => [n, esc(r.info[k])])) : '<p class="texto-erro">O XBee não informou os dados. Confira a conexão no alto do menu.</p>';
    } else if (nome === 'apply' && !r.erro) {
      const falhas = Object.keys(r).filter((k) => k !== 'ok' && k !== 'admin' && r[k] !== 'OK');
      if (r.ok) avisar('Rede salva e gravada no XBee.'); else avisar('A configuração foi salva, mas o XBee não confirmou: ' + falhas.join(', ') + '. Confira a conexão e tente de novo.', true);
    } else if (nome === 'enable_api' && !r.erro) avisar(r.ok ? 'XBee em modo API.' : 'O XBee não confirmou a mudança. Tente de novo.', !r.ok);
    else if (nome === 'heartbeat' && r.ok) { avisar('Teste enviado. A resposta aparece ao lado do botão.'); setTimeout(carregarAdmin, 2500); }
    else if (nome === 'discover' && r.ok) avisar(!r.nos ? 'Nenhum nó respondeu. Confira se estão ligados e no mesmo PAN ID.' : r.nos === 1 ? '1 nó respondeu.' : `${r.nos} nós responderam.`, !r.nos);
    atualizarAdmin(); if (S.serial) janela();
    setTimeout(async () => { try { status(await (await pedir('/api/status')).json()); } catch (e) { status(null); } }, nome === 'enable_api' ? 3000 : 0);
  }
  $('pagina').addEventListener('submit', async (e) => {
    const f = e.target; e.preventDefault();
    if (!f.dataset.form) return;
    const b = f.querySelector('button.principal') || f.querySelector('button'); b.disabled = true;
    const r = await admin(f.dataset.form, Object.fromEntries(new FormData(f)));
    b.disabled = false;
    if (!r.ok) return;
    if (f.dataset.form === 'cadastrar') { f.reset(); f.hidden = true; avisar('Nó cadastrado.'); return; }
    S.coordenador = r.admin.config.nome_no; S.pan = r.admin.config.pan_id;
    if (f.elements.token) { f.elements.token.value = ''; f.elements.token.placeholder = dicaToken(r.admin.config.token); }
    if (f.dataset.depois) return acaoAdmin(f.dataset.depois);
    avisar(f.dataset.aviso);
  });

  // ---------- reiniciar ----------
  const espera = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  function abrirReiniciar() {
    const d = document.createElement('dialog');
    const mostrar = (titulo, texto, botoes) => { d.innerHTML = `<h2>${titulo}</h2><p role="status">${texto}</p><div class="fim">${botoes || ''}</div>`; };
    let ocupado = false;
    d.className = 'confirma';
    d.innerHTML = `<h2>O que você quer reiniciar?</h2><p>Se uma gravação estiver em andamento, espere ela terminar.</p><div class="reinicio">
      <button data-reiniciar="app">${ic('f2f1')}<strong>Aplicação do gateway</strong><small>Fecha e abre o programa. Leva alguns segundos, e a tela volta sozinha.</small></button>
      <button data-reiniciar="radio">${ic('f1eb')}<strong>Só o rádio do coordenador</strong><small>Ajuda quando os nós não respondem. O que não foi gravado no XBee se perde.</small></button></div>
      <div class="fim"><button class="btn" data-sai autofocus>Cancelar</button></div>`;
    d.oncancel = (e) => { if (ocupado) e.preventDefault(); };
    d.onclose = () => d.remove();
    const voltou = async (antes) => {
      for (let i = 0; i < 60; i++) {
        await espera(1000);
        try {
          const r = await (await fetch('/api/acesso', { cache: 'no-store', signal: AbortSignal.timeout(3000) })).json();
          if (r.instancia && r.instancia !== antes) return true;
        } catch (e) { /* ainda fechado */ }
      }
      return false;
    };
    const app = async () => {
      mostrar(ic('f2f1', 'gira') + ' Reiniciando a aplicação', 'Não feche esta página. Ela volta sozinha.');
      const r = await admin('reiniciar', {});
      if (!r.ok) { d.close(); return; }
      if (await voltou(r.instancia)) { location.reload(); return; }
      ocupado = false;
      mostrar('O gateway ainda não voltou', 'Passou 1 minuto sem resposta. Confira se o Raspberry está ligado e na rede.', '<button class="btn" data-sai>Fechar</button><button class="btn principal" data-recarregar>Recarregar a página</button>');
    };
    const radio = async () => {
      mostrar(ic('f1eb') + ' Reiniciando o rádio', 'O XBee do gateway está ligando de novo. Leva até 15 segundos.');
      const r = await admin('acao', { nome: 'reiniciar_radio' });
      ocupado = false;
      if (!r.ok) { d.close(); return; }
      if (r.rede) { d.close(); avisar('Rádio reiniciado, e a rede está no ar. Agora pesquise os nós.'); return; }
      mostrar(r.voltou ? 'O rádio voltou, mas sem rede' : 'O rádio não respondeu', r.voltou ? 'O XBee responde, mas ainda não formou a rede. Espere um minuto e pesquise os nós.' : 'Confira a conexão no alto do menu. Se o modo API não estava gravado no XBee, use Colocar em modo API.', '<button class="btn principal" data-sai>Entendi</button>');
    };
    d.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if ('sai' in b.dataset) d.close();
      if ('recarregar' in b.dataset) location.reload();
      if (b.dataset.reiniciar) { ocupado = true; (b.dataset.reiniciar === 'app' ? app : radio)(); }
    };
    document.body.append(d); abrirDialogo(d);
  }
  $('btn-reiniciar').onclick = abrirReiniciar;

  // ---------- desenho ----------
  function desenhar() {
    if ($('adm')) return atualizarAdmin();
    const pg = $('pagina'), foco = document.activeElement, sel = foco && pg.contains(foco) ? seletor(foco) : null;
    pg.innerHTML = TELAS[atual].html();
    encaixarGauges();
    if (CURSO[atual]) CURSO[atual][1]().alinhar();
    if (TELAS[atual].pronto) TELAS[atual].pronto();
    if (sel) { const n = pg.querySelector(sel); if (n) n.focus({ preventScroll: true }); }
  }
  function seletor(el) {       // refaz o foco depois de redesenhar
    const at = [...el.attributes].filter((a) => a.name.startsWith('data-'));
    return at.length ? el.tagName.toLowerCase() + at.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : null;
  }
  let apertado = false, redesenharAoSoltar = '';
  $('pagina').addEventListener('pointerdown', () => { apertado = true; });
  ['pointerup', 'pointercancel'].forEach((e) => addEventListener(e, () => {
    apertado = false;
    setTimeout(() => { const t = redesenharAoSoltar; redesenharAoSoltar = ''; if (t && !apertado) mudou(t); });
  }));
  function mudou(tipo) {
    if (tipo === 'config') nomearLinhas();
    if (tipo === 'nos') { XB.nos(); nomearLinhas(); if (atual === 'dispositivos') { clearTimeout(medirDepois); medirDepois = setTimeout(medirSinais, 1500); } }
    if (apertado) { redesenharAoSoltar = tipo; return; }         // trocar o botão no meio do clique faria o clique se perder
    const el = document.activeElement;
    // não troca a tela debaixo de quem está com uma lista aberta ou arrastando o controle
    if (TELAS[atual].ouve.includes(tipo) && !(el && $('pagina').contains(el) && el.matches('select,input[type=range],[data-sb-nome]'))) desenhar();
  }
  // ---------- navegação: histórico do navegador, barra do alto e janelas ----------
  const CURSO = { teoria: ['gm-teoria', () => window.TeoriaZigbee, 'data-tz-cap'], tutorial: ['gm-beesp', () => window.TutorialBeesp, 'data-bm-cap'], samba: ['gm-samba', () => window.TutorialSamba, 'data-sb-cap'] };
  const N = { capitulo: '' };
  const capituloDe = (t) => (CURSO[t] ? lembrar(CURSO[t][0]) || '' : '');
  const enderecoDe = (t) => '#' + t + (capituloDe(t) ? '/' + capituloDe(t) : '');
  const fundo = () => (history.state && history.state.n) || 0;
  /** modo: '' cria um passo no histórico, 'troca' substitui o atual, 'volta' só mostra o que o navegador já trouxe. */
  function anotar(modo) {
    const url = enderecoDe(atual); N.capitulo = capituloDe(atual);
    if (modo === 'volta' || (!modo && location.hash === url && history.state)) return;
    if (modo === 'troca') history.replaceState({ n: fundo() }, '', url); else history.pushState({ n: fundo() + 1 }, '', url);
  }
  function abrirDialogo(d) {                   // com a janela aberta, o Voltar do navegador só fecha a janela
    d.showModal(); history.pushState({ n: fundo() + 1, janela: true }, '', location.hash);
    d.addEventListener('close', () => { if (history.state && history.state.janela) history.back(); }, { once: true });
  }
  addEventListener('popstate', () => {
    const j = [...document.querySelectorAll('dialog[open]')].pop();
    if (j && !(history.state && history.state.janela)) { j.close(); }
    const [t, cap] = location.hash.slice(1).split('/');
    if (CURSO[t] && cap && cap !== capituloDe(t)) { try { localStorage.setItem(CURSO[t][0], cap); } catch (e) { /* sem armazenamento */ } if (t === atual) CURSO[t][1]().abrir(cap); }
    if (t !== atual) ir(t, 'volta'); else { N.capitulo = capituloDe(t); barra(); }
  });
  const mudouCapitulo = () => { if (CURSO[atual] && capituloDe(atual) !== N.capitulo) { anotar(''); barra(); } };
  document.addEventListener('click', mudouCapitulo); document.addEventListener('change', mudouCapitulo);
  function nomeCapitulo() {
    const c = CURSO[atual] && $('pagina').querySelector('h1'); return c ? c.textContent : '';
  }
  function barra() {
    const cap = nomeCapitulo(), volta = `<button class="nav-volta" data-nav="voltar" ${fundo() ? '' : 'disabled'}>${ic('f060')}Voltar</button>`;
    const t = TELAS[atual], sep = '<i class="nav-sep" aria-hidden="true">›</i>';
    $('navega').innerHTML = volta + `<div class="nav-trilha"><button data-ir="dispositivos">Início</button>${atual === 'dispositivos' ? '' : `${sep}<span>${t.grupo}</span>${sep}${cap ? `<span>${esc(t.nome)}</span>${sep}<strong>${esc(cap)}</strong>` : `<strong>${esc(t.nome)}</strong>`}`}</div>` +
      (atual === 'dispositivos' ? '' : `<button class="nav-fecha" data-nav="fechar">${ic('f00d')}Fechar</button>`);
  }
  $('navega').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ir) ir(b.dataset.ir); else if (b.dataset.nav === 'voltar') history.back(); else ir('dispositivos');
  };
  function ir(t, modo = '') {
    if (!TELAS[t]) t = 'dispositivos';
    if (S.cheia && t !== 'analogica') telaCheia(false);
    atual = t; noDaTela();
    document.body.classList.remove('menu-aberto');
    $('titulo').textContent = TELAS[t].nome; $('trilha').textContent = TELAS[t].grupo;
    document.title = TELAS[t].nome + ' | GongoMESH Gateway';
    document.querySelectorAll('.item[data-ir]').forEach((b) => { const a = b.dataset.ir === t; b.classList.toggle('ativo', a); a ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    $('pagina').textContent = ''; $('pagina').scrollTop = 0; S.excluir = S.admResultado = '';
    desenhar(); lerSeFaltar(); atualizarAdmin();
    if (t === 'admin') carregarAdmin();
    if (TELAS[t].aoAbrir) TELAS[t].aoAbrir();
    $('terminal').hidden = t === 'console';
    anotar(modo); barra();
  }
  function lerSeFaltar() { if (TELAS[atual].usaNo && (S.nos[S.no] || fixo()) && !S.samba[S.no] && !cfg() && !S.lendo[S.no]) lerNo(); }
  function escolher(id) { S.no = S.livre = id; S.form = null; guardar('gm-no', id); if (S.lendo[id] === 'falhou') S.lendo[id] = false; }

  // ---------- ações ----------
  async function pesquisar() {
    S.pesquisando = true; desenhar();
    let r;
    try { r = await (await pedir('/socket/emit', { method: 'POST', body: JSON.stringify({ event: 'atCommand', data: { comando: 'ATND' } }) })).json(); } catch (e) { r = { ok: false, erro: 'o gateway não respondeu' }; }
    if (!r.ok) { S.pesquisando = false; avisar('Não foi possível pesquisar: ' + r.erro + '.', true); desenhar(); return; }
    setTimeout(() => { if (S.pesquisando) { S.pesquisando = false; mudou('nos'); } }, 35000);
  }
  async function aplicar() {
    const f = S.form, id = S.no;
    const pinos = Object.fromEntries(Object.entries(f.pinos).filter(([, m]) => m !== 'outro'));
    S.aplicando = true; desenhar();
    const r = await no('configurar', { pinos, ir_ms: f.ir, gravar: f.gravar });
    S.aplicando = false;
    if (r.ok) {
      S.configs[id] = r.config; if (S.no === id) S.form = null;
      avisar(`${nomeNo(id)} configurado e conferido${r.gravado ? '. A configuração fica gravada no nó' : ''}.`);
    }
    desenhar();
  }
  async function mandarPwm(c, v) {
    const conf = cfg(), r = await no('pwm', { pino: c, pct: v });
    if (r.ok && conf) conf.pwm[c] = r.pct;
    desenhar();
  }
  $('pagina').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.ir) return ir(d.ir);
    if (d.copiar) {
      if (!await copiar(d.copiar)) return avisar('O navegador não deixou copiar. Selecione o endereço e use Ctrl+C.', true);
      S.copiado = d.copiar; if (atual === 'dispositivos') desenhar();
      clearTimeout(S.copiadoAte); S.copiadoAte = setTimeout(() => { S.copiado = ''; if (atual === 'dispositivos') desenhar(); }, 2500);
      return;
    }
    if (d.config) { XB.abrirNo(d.config); return ir('xbee'); }
    if (d.cadastrar) { S.adotar = d.cadastrar; return atual === 'admin' ? atualizarAdmin() : ir('admin'); }
    if ('cadastrarManual' in d) return abrirCadastro('');
    if ('fecharCadastro' in d) { b.closest('form').hidden = true; return; }
    if (d.admin) return acaoAdmin(d.admin);
    if ('excluir' in d) { S.excluir = d.excluir; return atualizarAdmin(); }
    if (d.excluirSim) { S.excluir = ''; if ((await admin('excluir', { ieee: d.excluirSim })).ok) avisar('Dispositivo excluído.'); return; }
    if ('cheia' in d) return telaCheia(!!d.cheia);
    if (d.vista) { S.vista = d.vista; guardar('gm-vista', d.vista); return desenhar(); }
    if (d.saida) {
      b.disabled = true;
      const conf = cfg(), liga = b.getAttribute('aria-checked') !== 'true', r = await no('saida', { pino: d.saida, ligar: liga });
      if (r.ok && conf) conf.pinos[d.saida].valor = liga ? 5 : 4;
      return desenhar();
    }
    if (d.pwmAtalho) return mandarPwm(d.pwmAtalho, +d.v);
    if (d.funcao) {
      const alvo = Object.keys(S.pinos).filter((k) => S.pinos[k].modos.includes(d.funcao));
      alvo.forEach((k) => { S.form.pinos[k] = d.funcao; });
      if (d.funcao === 'analogico' && !S.form.ir) S.form.ir = 5000;
      return desenhar();
    }
    if (d.fixar) return fixar(d.fixar, d.id);
    if (d.acao === 'pesquisar') return pesquisar();
    if (d.acao === 'ler') return lerNo();
    if (d.acao === 'aplicar') return aplicar();
    if (d.acao === 'limpar-eventos') { S.eventos = S.eventos.filter((x) => x.no !== S.no); return desenhar(); }
    if (d.acao === 'amostrar') { b.disabled = true; await no('amostrar'); desenhar(); }
  });
  $('pagina').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.acao === 'escolher') { escolher(t.value); desenhar(); lerSeFaltar(); }
    else if (d.canal) {
      const m = (S.canais[S.no] ||= {}), v = t.value;
      Object.keys(m).forEach((k) => { if (m[k] === v) delete m[k]; });
      m[d.canal] = v; guardar('gm-canais', JSON.stringify(S.canais)); t.blur(); desenhar();
    } else if (d.modo) { S.form.pinos[d.modo] = t.value; desenhar(); }
    else if ('irMs' in d) { S.form.ir = +t.value; desenhar(); }
    else if ('gravar' in d) { S.form.gravar = t.checked; desenhar(); }
    else if (d.pwm) { t.blur(); mandarPwm(d.pwm, +t.value); }
  });
  $('pagina').addEventListener('input', (e) => { const c = e.target.dataset.pwm; if (c) $('pagina').querySelector(`[data-pct="${c}"]`).textContent = e.target.value; });
  $('pagina').addEventListener('toggle', (e) => { if ('tabela' in e.target.dataset) S.tabela = e.target.open; }, true);
  $('pagina').addEventListener('pointermove', (e) => {
    const g = e.target.closest('[data-graf]');
    document.querySelectorAll('.guia,.dica').forEach((x) => x.remove());
    if (!g) return;
    const h = S.historico[S.no][g.dataset.graf], r = g.getBoundingClientRect();
    const i = Math.max(0, Math.min(h.length - 1, Math.round((e.clientX - r.left) / r.width * (h.length - 1)))), x = i / (h.length - 1) * 100;
    g.insertAdjacentHTML('beforeend', `<span class="guia" style="left:${x}%"></span><span class="dica num" style="left:${Math.max(20, Math.min(80, x))}%">${br(h[i].v, 1)} ${h[i].u} às ${hora(h[i].ts)}</span>`);
  });

  // ---------- eventos do gateway ----------
  function amostra(f) {
    const id = f.endereco64, antes = (S.amostras[id] || {}).digitalPorts || {}, ts = f.ts || Date.now();
    S.amostras[id] = f;
    if (!S.nos[id]) S.nos[id] = { ni: f.ni, my: f.endereco16, endereco64: id, device_type: -1, device_type_text: '', parent: 'fffe' };
    DIGITAIS().forEach((c) => {
      const dio = S.pinos[c].dio, v = (f.digitalPorts || {})[dio], k = S.configs[id];
      if (v !== undefined && v !== antes[dio] && k && k.pinos[c].modo === 'entrada' && (antes[dio] !== undefined || v === 0)) S.eventos.unshift({ no: id, c, on: v === 0, ts });
    });
    S.eventos.length = Math.min(S.eventos.length, 200);
    const h = (S.historico[id] ||= {});
    Object.entries(f.beesp || {}).forEach(([c, r]) => { const l = (h[c] ||= []); l.push({ ts, v: r.valor, u: r.unidade, n: r.contagem }); if (l.length > 120) l.shift(); });
    mudou('amostra');
  }
  // terminal: a lista em cima e, embaixo, o frame escolhido (ou o último que chegou) em HEX, por partes ou em JSON
  const T = { fixo: false, linha: null, ver: ['hex', 'partes', 'json'].includes(lembrar('gm-ver')) ? lembrar('gm-ver') : 'partes' };
  function verFrame(p) {
    if (T.linha) T.linha.removeAttribute('aria-selected');
    T.linha = p; if (p) p.setAttribute('aria-selected', 'true');
    detalhe();
  }
  function detalhe() {
    document.querySelectorAll('[data-ver]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ver === T.ver));
    const f = T.linha && T.linha.frame; $('btn-copiar').hidden = !f; $('btn-seguir').hidden = !T.fixo;
    if (!$('terminal').classList.contains('aberto')) return;
    $('terminal-qual').textContent = f ? `${f.dir === '1' ? 'Enviado para' : 'Recebido de'} ${XB.dono(f.hex)} às ${f.hora.split(' ').pop()}${T.fixo ? '' : ', o mais recente'}` : '';
    $('terminal-detalhe').innerHTML = f ? XB.detalhe(f, T.ver) : '<p class="sub">Quando um frame chegar, ele aparece aqui.</p>';
  }
  function valoresDe(p) {                      // o nome da saída (HK1) só se sabe com os pinos do nó já lidos
    p.frame.pinos = !!S.configs[XB.enderecoDe(p.frame.hex)]; p.querySelector('.vals').innerHTML = XB.valores(p.frame.hex);
  }
  function nomearLinhas() {                   // um nó acabou de dizer o nome: vale também para o que já está na lista
    [...$('terminal-linhas').children].forEach((p) => { if (p.frame) { const n = XB.dono(p.frame.hex), b = p.querySelector('.dono'); if (b.textContent !== n) b.textContent = b.title = n; b.style.cssText = XB.corCss(p.frame.hex); if (!p.frame.pinos) valoresDe(p); } });
    detalhe();
  }
  function linha(d) {
    if (d.cor && S.cores[d.origem] !== d.cor) { S.cores[d.origem] = d.cor; nomearLinhas(); }
    XB.chegou(d);
    const rot = { 1: 'Enviado', 2: 'Recebido' }[d.tpEvento], el = $('terminal-linhas'), txt = `[${d.hora}] ${rot ? rot + ': ' : ''}${rot ? XB.hexEspacado(d.texto) : d.texto}`;
    const p = document.createElement('div'); p.className = 't' + d.tpEvento; if (!rot) p.textContent = txt;
    const dono = rot ? XB.dono(d.texto) : '';
    if (rot) {
      p.innerHTML = `<b class="dono" title="${esc(dono)}" ${XB.corDe(d.texto)}>${esc(dono)}</b> <span class="corpo" ${d.tpEvento === '2' ? XB.corDe(d.texto) : ''}><span>${esc(txt)}</span> <span class="vals"></span></span>`;
      p.frame = { dir: d.tpEvento, hora: d.hora, hex: d.texto }; valoresDe(p);
      p.setAttribute('role', 'option'); if (!T.fixo) verFrame(p);
    }
    const fim = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    el.append(p); while (el.childElementCount > 400) el.firstChild.remove();
    if (fim || !T.fixo) el.scrollTop = el.scrollHeight;
    $('terminal-ultima').textContent = (dono ? dono + ' ' : '') + txt;
    if (d.tpEvento === '3' && /^(Pesquisa concluída|Erro na pesquisa)/.test(d.texto)) { S.pesquisando = false; mudou('nos'); }
  }
  function status(s) {
    if (s) S.serial = s;
    const aberta = s && s.serial.conectada, ok = aberta && responde();
    $('serial-ponto').className = 'ponto ' + (ok ? 'ok' : 'ruim');
    $('serial-texto').textContent = !s ? 'Sem contato com o gateway' : ok ? 'XBee conectado' : aberta ? 'XBee não responde' : 'XBee desconectado';
    $('serial-detalhe').textContent = s ? `${s.serial.porta}, ${s.serial.baudrate} bps` : '';
    if (s) conexao();
  }
  // ---------- porta serial (menu lateral) ----------
  const BAUDS = [1200, 2400, 4800, 9600, 14400, 19200, 38400, 57600, 115200];
  const bauds = (b) => [...new Set([...BAUDS, b])].sort((x, y) => x - y);
  const campo = (n) => $('conexao').elements[n];
  const escolhaIgual = () => campo('porta').value === S.serial.serial.porta && campo('baud').value === String(S.serial.serial.baudrate);
  const naUsb = (porta) => (S.serial.usb || {})[porta];
  // adaptador USB com o coordenador na placa: a janela procura o XBee dele, sem mexer na conexão do gateway
  function ehAdaptador() {
    if (!S.serial) return false;
    const p = campo('porta').value, s = S.serial.serial;
    return !!naUsb(p) && (S.serial.portas || []).some((x) => !naUsb(x)) && !(p === s.porta && s.conectada && responde());
  }
  function estadoUsb() {
    const p = XB.usb.item(campo('porta').value) || {}, q = p.xbee, s = S.serial.serial, coord = !naUsb(s.porta);
    const linha = coord ? `<p class="sub">O coordenador continua em ${esc(s.porta)}${s.conectada && responde() ? ', conectado' : ', mas não respondeu ainda'}.</p>` : '';
    if (q) return `${XB.usb.ficha(q)}<div class="splash-botoes"><button type="button" class="btn principal" data-usb-configurar="${esc(q.no)}">${ic('f1de')}Configurar este XBee</button>${XB.usb.botaoLer(q)}</div>${linha}`;
    if (p.fase === 'testando') return `<p>${ic('f2f1', 'gira')} ${esc(p.texto)}</p><p class="sub">Pode levar até 1 minuto.</p>`;
    if (p.texto) return `<p class="texto-erro">${esc(p.texto)}</p>${linha}`;
    return `<p>Este é um adaptador USB. O gateway descobre sozinho o baud rate e o modo do XBee encaixado nele, sem mudar nada no módulo.</p>${linha}`;
  }
  function estadoSerial() {
    if (!S.serial) return '';
    if (ehAdaptador()) return estadoUsb();
    const x = S.serial.serial, q = S.serial.xbee;
    if (!x.conectada) return `<p class="texto-erro">A porta ${esc(x.porta)} não abriu${x.erro ? ': ' + esc(x.erro) : '.'}</p>`;
    if (!responde()) return `<p class="texto-erro">A porta abriu, mas o XBee não respondeu. Tente outro baud rate. Se o módulo for novo, ele pode estar fora do modo API.</p>${acao('enable_api', 'f120', 'Colocar em modo API')}`;
    if (!q) return '';
    const coord = parseInt(q.coordenador, 16) === 1 || q.my === '0000';
    return `<div class="encaixado"><div><small>XBee encaixado</small><strong>${esc(q.nome || 'Sem nome')}</strong></div><div><small>Função</small>${coord ? 'Coordenador da rede' : '<span class="texto-erro">Não é coordenador</span>'}</div><div><small>PAN ID</small>${esc((q.pan_id || '').replace(/^0+(?=.)/, '') || 'Não informado')}</div><div><small>Endereço 64 bits</small><span class="mono">${esc(q.ieee || 'Não informado')}</span></div></div>
      ${coord ? '' : `<p class="texto-erro">Sem um coordenador aqui, o gateway não acessa a rede. Se este é o XBee do gateway, transforme-o em coordenador.</p>${acao('apply', 'f1eb', 'Tornar coordenador')}`}`;
  }
  function conexao() {
    const s = S.serial.serial;
    // só volta ao que está em uso quando ninguém está escolhendo outra porta ou velocidade
    const lista = (el, itens, uso, rotulo) => {
      if (document.activeElement === el && el.value) return;
      const antes = el.value, mexeu = antes && antes !== el.dataset.uso, h = itens.map((x) => `<option value="${esc(x)}">${esc(rotulo ? rotulo(x) : x)}</option>`).join('');
      if (el.desenho !== h) { el.desenho = h; el.innerHTML = h; }
      el.value = (mexeu || antes === S.usbEscolhida) && itens.map(String).includes(antes) ? antes : uso; el.dataset.uso = uso;
    };
    lista(campo('porta'), S.serial.portas || [s.porta], s.porta, (x) => (x === '/dev/serial0' ? x + ' (placa GongoMESH)' : naUsb(x) ? `${x} (USB: ${naUsb(x)})` : x)); lista(campo('baud'), bauds(s.baudrate), s.baudrate);
    janela();
  }
  function janela() {
    const s = S.serial.serial, igual = escolhaIgual(), ok = s.conectada && responde(), b = $('conexao').querySelector('button'), c = $('splash-continuar');
    const usb = ehAdaptador(), item = usb && XB.usb.item(campo('porta').value) || {}, procura = item.fase === 'testando';
    campo('baud').closest('label').hidden = usb; $('conexao').classList.toggle('so-porta', usb);
    b.disabled = !!S.conectando || procura; b.classList.toggle('principal', !ok || !igual);
    b.innerHTML = S.conectando ? ic('f2f1', 'gira') + 'Conectando…' : ic('f1e6') + (ok && igual ? 'Reconectar' : 'Conectar');
    if (usb) { b.classList.toggle('principal', !item.xbee); b.innerHTML = procura ? ic('f2f1', 'gira') + 'Procurando…' : ic('f002') + (item.texto ? 'Procurar de novo' : 'Procurar o XBee da USB'); }
    c.classList.toggle('principal', ok && igual && !usb); c.textContent = ok ? 'Continuar' : 'Continuar sem conectar';
    const h = S.conectando ? '' : estadoSerial();
    if ($('splash-estado').desenho !== h) { $('splash-estado').desenho = h; $('splash-estado').innerHTML = h; }
  }
  // A janela abre a cada entrada no painel, e sempre que alguém clicar na conexão do menu.
  function abrirJanela() {
    if ($('splash').open) return;
    $('splash').append($('avisos'));            // a janela fica acima de tudo: os avisos vão junto
    abrirDialogo($('splash')); XB.usb.ver(); $('splash-continuar').focus();
  }
  $('btn-serial').onclick = () => { document.body.classList.remove('menu-aberto'); abrirJanela(); };
  $('splash-continuar').onclick = $('splash-x').onclick = () => $('splash').close();
  $('splash').onclose = () => { document.body.append($('avisos')); try { sessionStorage.setItem('gm-splash', '1'); } catch (e) { /* abre de novo na próxima */ } };
  $('splash-estado').onclick = (e) => { const b = e.target.closest('[data-admin]'); if (b) acaoAdmin(b.dataset.admin);
    const l = e.target.closest('[data-usb-ler]'); if (l) XB.usb.ler(l.dataset.usbLer);
    const u = e.target.closest('[data-usb-configurar]'); if (u) { XB.abrirNo(u.dataset.usbConfigurar); ir('xbee', history.state && history.state.janela ? 'troca' : ''); $('splash').close(); } };
  $('conexao').onchange = () => { const p = campo('porta').value; S.usbEscolhida = naUsb(p) ? p : ''; janela(); if (S.usbEscolhida) XB.usb.ver(); };
  $('conexao').onsubmit = async (e) => {
    e.preventDefault(); if (!S.serial || S.conectando) return;
    if (ehAdaptador()) {
      S.usbEscolhida = campo('porta').value; await XB.usb.procurar(S.usbEscolhida);
      return;
    }
    S.conectando = true; janela();
    const porta = campo('porta').value, r = await admin('conectar', { porta, baudrate: +campo('baud').value });
    S.conectando = false;
    if (r.ok) {
      ['porta', 'baud'].forEach((n) => { campo(n).dataset.uso = campo(n).value; });
      if (r.respondeu) avisar(`Conectado em ${porta}.`);
    }
    try { status(await (await pedir('/api/status')).json()); } catch (x) { status(null); }
  };
  async function carregar() {
    const r = await (await pedir('/api/painel')).json();
    S.pinos = r.pinos; S.cadastrados = r.cadastrados; S.nomes = r.nomes || {}; S.configs = r.configs; S.samba = r.samba || {}; S.cores = r.cores || {}; S.coordenador = r.coordenador; S.pan = r.pan_id;
    S.nos = Object.fromEntries(r.nos.map((n) => [n.endereco64, n]));
    Object.values(r.amostras).forEach((f) => { if (!S.amostras[f.endereco64] || S.amostras[f.endereco64].ts !== f.ts) amostra(f); });
    if (!S.nos[S.livre] && Object.keys(S.nos).length === 1) S.livre = Object.keys(S.nos)[0];
    noDaTela();
    $('versao').textContent = 'v' + r.versao; $('demo').hidden = !r.demo; $('btn-sair').hidden = !r.login;
    status(r.status);
  }
  function ouvir() {
    const es = new EventSource('/events');
    let caiu = false;
    es.onmessage = (m) => {
      const { e, d } = JSON.parse(m.data);
      if (e === 'update') linha(d);
      else if (e === 'updateTable') {
        if (!S.nos[d.row.endereco64] && S.lendo[d.row.endereco64] === 'falhou') S.lendo[d.row.endereco64] = false;      // apareceu agora: vale tentar de novo
        S.nos[d.row.endereco64] = d.row; if (d.row.ni) S.nomes[d.row.endereco64] = d.row.ni;
        if (!S.no) escolher(d.row.endereco64);
        mudou('nos'); lerSeFaltar();
      } else if (e === 'nome') {
        if (d.nome) S.nomes[d.endereco64] = d.nome; else delete S.nomes[d.endereco64];
        if (S.nos[d.endereco64]) S.nos[d.endereco64].ni = d.nome;
        mudou('nos');
      } else if (e === 'updateSamples') amostra(d.frame);
      else if (e === 'samba') SB.chegou(d.endereco64, d.placa);
      else if (e === 'nodeConfig') { if (d.config) S.configs[d.endereco64] = d.config; else delete S.configs[d.endereco64]; mudou('config'); lerSeFaltar(); }
    };
    es.onerror = () => { caiu = true; status(null); };
    es.onopen = () => { if (caiu) { caiu = false; carregar().then(() => mudou('nos')).catch(() => status(null)); } };
  }

  // ---------- moldura ----------
  function tema(t) {
    if (!['dark', 'gray', 'light'].includes(t)) t = 'dark';
    document.body.classList.remove('dark-theme', 'gray-theme', 'light-theme');
    document.body.classList.add(t + '-theme');
    $('tema').value = t;
    guardar('gm-tema', t);
  }
  let grupo = '';
  $('menu').innerHTML = Object.entries(TELAS).map(([k, t]) => { const g = t.grupo !== grupo ? `<h2>${t.grupo}</h2>` : ''; grupo = t.grupo; return g + `<button class="item" data-ir="${k}">${ic(t.icone)}${t.nome}</button>`; }).join('');
  $('menu').onclick = (e) => { const b = e.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); };
  $('btn-menu').onclick = () => {
    if (matchMedia('(max-width:1024px)').matches) document.body.classList.toggle('menu-aberto');
    else guardar('gm-menu', document.body.classList.toggle('menu-oculto') ? '0' : '1');
  };
  $('backdrop').onclick = () => document.body.classList.remove('menu-aberto');
  addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('menu-aberto'); });
  $('tema').onchange = (e) => tema(e.target.value);
  $('btn-sair').onclick = async () => { try { await fetch('/sair', { method: 'POST' }); } catch (e) { /* o login avisa se o gateway sumiu */ } location.replace('/login.html'); };
  $('btn-terminal').onclick = () => {
    const a = $('terminal').classList.toggle('aberto'); $('btn-terminal').setAttribute('aria-expanded', a);
    document.body.classList.toggle('com-terminal', a); detalhe();
    if (a) $('terminal-linhas').scrollTop = $('terminal-linhas').scrollHeight;
  };
  $('terminal-linhas').onclick = (e) => { const p = e.target.closest('div'); if (p && p.frame) { T.fixo = true; verFrame(p); } };
  $('terminal-linhas').onkeydown = (e) => {
    if (!['ArrowUp', 'ArrowDown'].includes(e.key) || !T.linha) return;
    e.preventDefault(); let p = T.linha;
    do p = e.key === 'ArrowUp' ? p.previousElementSibling : p.nextElementSibling; while (p && !p.frame);
    if (p) { T.fixo = true; verFrame(p); p.scrollIntoView({ block: 'nearest' }); }
  };
  document.querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => { T.ver = b.dataset.ver; guardar('gm-ver', T.ver); detalhe(); }; });
  $('btn-seguir').onclick = () => {
    const el = $('terminal-linhas'), l = [...el.children].filter((p) => p.frame);
    T.fixo = false; verFrame(l[l.length - 1] || null); el.scrollTop = el.scrollHeight;
  };
  $('btn-copiar').onclick = async () => {
    const ok = await copiar(XB.texto(T.linha.frame, T.ver));
    avisar(ok ? 'Copiado.' : 'O navegador não deixou copiar.', !ok);
  };
  $('btn-limpar').onclick = () => { $('terminal-linhas').textContent = ''; $('terminal-ultima').textContent = ''; T.fixo = false; verFrame(null); };

  tema(lembrar('gm-tema'));
  if (lembrar('gm-menu') === '0') document.body.classList.add('menu-oculto');
  carregar().catch(() => { status(null); avisar('Não consegui falar com o gateway. Recarregue a página em alguns segundos.', true); })
    .then(() => {
      const [t0, c0] = location.hash.slice(1).split('/');
      if (CURSO[t0] && c0) { try { localStorage.setItem(CURSO[t0][0], c0); } catch (e) { /* sem armazenamento */ } }
      ir(t0, 'troca'); ouvir();
      let vista = null; try { vista = sessionStorage.getItem('gm-splash'); } catch (e) { /* sem armazenamento: mostra */ }
      if (S.serial && !(vista && S.serial.serial.conectada)) abrirJanela();
    });
  setInterval(() => { if (atual === 'admin' && !S.admAcao) carregarAdmin(); }, 5000);
  setInterval(async () => { try { status(await (await pedir('/api/status')).json()); } catch (e) { status(null); } }, 10000);
})();
