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

  const S = { nos: {}, amostras: {}, configs: {}, pinos: {}, cadastrados: [], historico: {}, eventos: [], linhas: [],
    no: lembrar('gm-no') || '', vista: lembrar('gm-vista') || 'gauges', canais: JSON.parse(lembrar('gm-canais') || '{}'), lendo: {}, pesquisando: false, coordenador: '', form: null };
  const MODOS = { desligado: 'Desligado', saida: 'Saída digital', entrada: 'Entrada digital', analogico: 'Leitura analógica', pwm: 'Saída PWM', outro: 'Função de fábrica' };
  const DIGITAIS = () => Object.keys(S.pinos).filter((c) => S.pinos[c].rele);
  const ANALOGICOS = () => Object.keys(S.pinos).filter((c) => S.pinos[c].sensor);
  const cfg = () => S.configs[S.no];
  const nomeNo = (id) => (S.nos[id] && S.nos[id].ni) || (id || '').toUpperCase();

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
    const ops = Object.values(S.nos).map((n) => `<option value="${esc(n.endereco64)}" ${n.endereco64 === S.no ? 'selected' : ''}>${esc(n.ni || n.endereco64.toUpperCase())}</option>`).join('');
    const c = cfg(), lendo = S.lendo[S.no] === true;
    return `<div class="barra"><label class="campo">Nó com a BEESP MF<select data-acao="escolher">${S.no && S.nos[S.no] ? '' : '<option value="">Selecione o nó</option>'}${ops}</select></label>
      <button class="btn" data-acao="ler" ${!S.no || lendo ? 'disabled' : ''}>${ic('f2f1', lendo ? 'gira' : '')}${lendo ? 'Lendo o nó…' : 'Ler configuração'}</button>${extra || ''}
      ${c && c.hardware ? `<span class="info">${esc(c.hardware)}${c.dorme ? ', nó que dorme: responde quando acorda' : ''}</span>` : ''}</div>`;
  }
  // devolve o aviso que impede a tela de funcionar, ou null se está tudo pronto
  function impedimento() {
    if (!Object.keys(S.nos).length) return vazio('f1eb', 'Nenhum nó encontrado ainda', 'Pesquise a rede para o gateway localizar as placas BEESP MF ligadas.', botaoPesquisar());
    if (!S.no || !S.nos[S.no]) return vazio('f2db', 'Escolha um nó', 'Selecione acima a placa que você quer usar.');
    if (!cfg()) {
      return S.lendo[S.no] === 'falhou'
        ? vazio('f071', 'Não consegui ler este nó', 'Confira se ele está ligado e no alcance da rede.', '<button class="btn" data-acao="ler">Tentar de novo</button>')
        : vazio('f2f1', 'Lendo a configuração do nó', 'Isso leva alguns segundos.');
    }
    return null;
  }
  const foraDoModo = (c) => `<div class="fora"><span>Agora: ${MODOS[cfg().pinos[c].modo].toLowerCase()}.</span><button class="btn pequeno" data-ir="config">Mudar em Configurar XBee</button></div>`;

  // ---------- telas ----------
  const TELAS = {
    dispositivos: { nome: 'Dispositivos', grupo: 'Rede', icone: 'f1eb', html: telaDispositivos, ouve: ['nos', 'amostra'] },
    saida: { nome: 'Saída digital', grupo: 'BEESP MF', icone: 'f205', html: telaSaida, ouve: ['nos', 'config'], usaNo: true },
    entrada: { nome: 'Entrada digital', grupo: 'BEESP MF', icone: 'f25a', html: telaEntrada, ouve: ['nos', 'config', 'amostra'], usaNo: true },
    analogica: { nome: 'Leitura analógica', grupo: 'BEESP MF', icone: 'f625', html: telaAnalogica, ouve: ['nos', 'config', 'amostra'], usaNo: true },
    pwm: { nome: 'Saída PWM', grupo: 'BEESP MF', icone: 'f83e', html: telaPwm, ouve: ['nos', 'config'], usaNo: true },
    config: { nome: 'Configurar XBee', grupo: 'Configuração', icone: 'f1de', html: telaConfig, ouve: ['nos', 'config'], usaNo: true },
  };
  let atual = 'dispositivos';

  function telaDispositivos() {
    const nos = Object.values(S.nos);
    const cab = `<div class="barra">${botaoPesquisar()}<span class="info">${nos.length === 1 ? '1 dispositivo na rede' : nos.length + ' dispositivos na rede'}</span></div>`;
    if (!nos.length) return cab + vazio('f1eb', 'Nenhum nó encontrado ainda', 'A pesquisa leva cerca de 8 segundos. Cada nó aparece assim que responde.');
    const linhas = nos.map((n) => {
      const a = S.amostras[n.endereco64], cad = S.cadastrados.includes(n.endereco64);
      return `<tr><td><strong>${esc(n.ni || 'Sem nome')}</strong></td><td class="mono">${esc(n.endereco64.toUpperCase())}</td><td class="mono">${esc((n.my || '').toUpperCase())}</td>
        <td>${esc(n.device_type_text || 'Não informado')}</td><td class="num">${a && a.ts ? hora(a.ts) : 'Nenhuma'}</td>
        <td>${cad ? '<span class="selo ok">Cadastrado</span>' : `<a class="btn pequeno" href="/admin?adopt=${encodeURIComponent(n.endereco64)}">Cadastrar</a>`}</td>
        <td><button class="btn pequeno" data-config="${esc(n.endereco64)}">${ic('f1de')}Configurar</button></td></tr>`;
    }).join('');
    const filhos = {};
    nos.forEach((n) => {
      const pai = nos.find((p) => p !== n && p.my === n.parent);
      (filhos[pai ? pai.my : '0000'] ||= []).push(n);
    });
    const ramo = (id, visto) => (filhos[id] || []).filter((n) => !visto.includes(n.my)).map((n) => `<li><span class="folha">${ic(n.device_type === 1 ? 'f6ff' : 'f2db')}<span>${esc(n.ni || n.endereco64.toUpperCase())}<br><small>${esc(n.device_type_text)}</small></span></span>${(filhos[n.my] || []).length ? '<ul>' + ramo(n.my, [...visto, n.my]) + '</ul>' : ''}</li>`).join('');
    return cab + `<div class="card rolagem"><table><thead><tr><th>Nome</th><th>Endereço 64 bits</th><th>MY</th><th>Tipo</th><th>Última leitura</th><th>SiriNEO Things</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>
      <div class="card"><h2>Topologia da rede</h2><ul class="arvore"><li><span class="folha">${ic('f1eb')}<span>${esc(S.coordenador || 'Coordenador')}<br><small>Coordenador</small></span></span><ul>${ramo('0000', [])}</ul></li></ul></div>`;
  }

  function telaSaida() {
    const imp = impedimento();
    if (imp) return barraNo() + imp;
    return barraNo() + '<div class="grade">' + DIGITAIS().map((c) => {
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
    return barraNo() + '<div class="grade">' + DIGITAIS().map((c) => {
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
      const escolha = d.canal ? '' : `<label class="campo">Canal do sensor<select data-canal="${k}"><option value="">Sem sensor</option>${ANALOGICOS().map((x) => `<option value="${x}" ${x === c ? 'selected' : ''}>${S.pinos[x].dio}, no lugar de ${esc(S.pinos[x].sensor)}</option>`).join('')}</select></label>`;
      return `<div class="card g ${tem ? '' : 'sem'}"><h2>${d.nome}</h2><div class="palco" data-gauge="${k}" role="img" aria-label="${d.nome}: ${tem ? br(q.v, 1) : esc(q.motivo)}">${palco}</div>
        <div class="legenda num">${tem ? `Pino ${S.pinos[c].pino}, ${S.pinos[c].dio}, ${br(q.mv, 0)} mV` : esc(q.motivo)}</div>${q.config ? '<button class="btn pequeno" data-ir="config">Mudar em Configurar XBee</button>' : ''}${escolha}</div>`;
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
  }

  function telaAnalogica() {
    const imp = impedimento();
    const ler = imp ? '' : `<button class="btn principal" data-acao="amostrar">${ic('f625')}Ler agora</button>`;
    if (imp) return barraNo() + imp;
    const a = S.amostras[S.no] || {}, b = a.beesp || {}, ms = cfg().ir_ms;
    const ativos = ANALOGICOS().filter((c) => cfg().pinos[c].modo === 'analogico');
    const nota = !ativos.length ? '' : `<p class="nota">${ms ? `O nó envia uma leitura a cada ${br(ms / 1000, ms % 1000 ? 1 : 0)} s.` : 'O envio automático está desligado neste nó. Use Ler agora ou escolha um intervalo em Configurar XBee.'}</p>`;
    const vista = `<div class="modo" role="group" aria-label="Forma de exibição">${[['gauges', 'Gauges'], ['cartoes', 'Cartões e gráfico']].map(([v, n]) => `<button data-vista="${v}" aria-pressed="${S.vista === v}">${n}</button>`).join('')}</div>`;
    if (S.vista === 'gauges') return barraNo(ler + vista) + nota + telaGauges(b);
    return barraNo(ler + vista) + nota + '<div class="grade dupla">' + ANALOGICOS().map((c) => {
      const p = S.pinos[c], r = b[c], ok = cfg().pinos[c].modo === 'analogico';
      return `<div class="card pino"><div><h2>${p.sensor}</h2><div class="sub">Pino ${p.pino}, ${p.dio}</div></div>${!ok ? foraDoModo(c) : !r ? '<div class="sub">Aguardando a primeira leitura</div>'
        : `<div class="valor">${br(r.valor, 1)}<small>${r.unidade}</small></div>${r.unidade === '%' ? `<div class="medidor"><i style="width:${Math.max(0, Math.min(100, r.valor))}%"></i></div>` : ''}<div class="sub num">${br(r.mv, 0)} mV, contagem ${r.contagem} de 1023</div>${grafico(c)}`}</div>`;
    }).join('') + '</div>' + (ativos.length ? `<div class="card"><details ${S.tabela ? 'open' : ''} data-tabela><summary>Ver as leituras em tabela</summary><div class="rolagem"><table><thead><tr><th>Horário</th>${ativos.map((c) => `<th>${S.pinos[c].sensor}</th>`).join('')}</tr></thead><tbody>${tabela(ativos)}</tbody></table></div></details></div>` : '');
  }
  function tabela(cs) {
    const h = S.historico[S.no] || {}, ts = [...new Set(cs.flatMap((c) => (h[c] || []).map((q) => q.ts)))].sort((x, y) => y - x).slice(0, 20);
    return ts.map((t) => `<tr class="num"><td>${hora(t)}</td>${cs.map((c) => { const q = (h[c] || []).find((x) => x.ts === t); return `<td>${q ? br(q.v, 1) + ' ' + q.u : ''}</td>`; }).join('')}</tr>`).join('');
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

  // ---------- desenho ----------
  function desenhar() {
    const pg = $('pagina'), foco = document.activeElement, sel = foco && pg.contains(foco) ? seletor(foco) : null;
    pg.innerHTML = TELAS[atual].html();
    encaixarGauges();
    if (sel) { const n = pg.querySelector(sel); if (n) n.focus({ preventScroll: true }); }
  }
  function seletor(el) {       // refaz o foco depois de redesenhar
    const at = [...el.attributes].filter((a) => a.name.startsWith('data-'));
    return at.length ? el.tagName.toLowerCase() + at.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('') : null;
  }
  function mudou(tipo) {
    const el = document.activeElement;
    // não troca a tela debaixo de quem está com uma lista aberta ou arrastando o controle
    if (TELAS[atual].ouve.includes(tipo) && !(el && $('pagina').contains(el) && el.matches('select,input[type=range]'))) desenhar();
  }
  function ir(t) {
    if (!TELAS[t]) t = 'dispositivos';
    atual = t;
    document.body.classList.remove('menu-aberto');
    $('titulo').textContent = TELAS[t].nome; $('trilha').textContent = TELAS[t].grupo;
    document.title = TELAS[t].nome + ' | GongoMESH Gateway';
    document.querySelectorAll('.item[data-ir]').forEach((b) => { const a = b.dataset.ir === t; b.classList.toggle('ativo', a); a ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
    if (location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
    $('pagina').scrollTop = 0;
    desenhar(); lerSeFaltar();
  }
  function lerSeFaltar() { if (TELAS[atual].usaNo && S.nos[S.no] && !cfg() && !S.lendo[S.no]) lerNo(); }
  function escolher(id) { S.no = id; S.form = null; guardar('gm-no', id); if (S.lendo[id] === 'falhou') S.lendo[id] = false; }

  // ---------- ações ----------
  async function pesquisar() {
    S.pesquisando = true; desenhar();
    let r;
    try { r = await (await pedir('/socket/emit', { method: 'POST', body: JSON.stringify({ event: 'atCommand', data: { comando: 'ATND' } }) })).json(); } catch (e) { r = { ok: false, erro: 'o gateway não respondeu' }; }
    if (!r.ok) { S.pesquisando = false; avisar('Não foi possível pesquisar: ' + r.erro + '.', true); desenhar(); return; }
    setTimeout(() => { if (S.pesquisando) { S.pesquisando = false; mudou('nos'); } }, 15000);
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
    const r = await no('pwm', { pino: c, pct: v });
    if (r.ok && cfg()) cfg().pwm[c] = r.pct;
    desenhar();
  }
  $('pagina').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.ir) return ir(d.ir);
    if (d.config) { escolher(d.config); return ir('config'); }
    if (d.vista) { S.vista = d.vista; guardar('gm-vista', d.vista); return desenhar(); }
    if (d.saida) {
      b.disabled = true;
      const liga = b.getAttribute('aria-checked') !== 'true', r = await no('saida', { pino: d.saida, ligar: liga });
      if (r.ok && cfg()) cfg().pinos[d.saida].valor = liga ? 5 : 4;
      return desenhar();
    }
    if (d.pwmAtalho) return mandarPwm(d.pwmAtalho, +d.v);
    if (d.funcao) {
      const alvo = Object.keys(S.pinos).filter((k) => S.pinos[k].modos.includes(d.funcao));
      alvo.forEach((k) => { S.form.pinos[k] = d.funcao; });
      if (d.funcao === 'analogico' && !S.form.ir) S.form.ir = 5000;
      return desenhar();
    }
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
    Object.entries(f.beesp || {}).forEach(([c, r]) => { const l = (h[c] ||= []); l.push({ ts, v: r.valor, u: r.unidade }); if (l.length > 120) l.shift(); });
    mudou('amostra');
  }
  function linha(d) {
    const rot = { 1: 'Enviado', 2: 'Recebido' }[d.tpEvento], el = $('terminal-linhas'), txt = `[${d.hora}] ${rot ? rot + ': ' : ''}${d.texto}`;
    const p = document.createElement('div'); p.className = 't' + d.tpEvento; p.textContent = txt;
    const fim = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    el.append(p); while (el.childElementCount > 400) el.firstChild.remove();
    if (fim) el.scrollTop = el.scrollHeight;
    $('terminal-ultima').textContent = txt;
    if (d.tpEvento === '3' && /^(Pesquisa concluída|Erro na pesquisa)/.test(d.texto)) { S.pesquisando = false; mudou('nos'); }
  }
  function status(s) {
    const ok = s && s.serial.conectada;
    $('serial-ponto').className = 'ponto ' + (ok ? 'ok' : 'ruim');
    $('serial-texto').textContent = !s ? 'Sem contato com o gateway' : ok ? 'XBee conectado' : 'XBee desconectado';
    $('serial-detalhe').textContent = s ? `${s.serial.porta}, PAN ${S.pan}` : '';
  }
  async function carregar() {
    const r = await (await pedir('/api/painel')).json();
    S.pinos = r.pinos; S.cadastrados = r.cadastrados; S.configs = r.configs; S.coordenador = r.coordenador; S.pan = r.pan_id;
    S.nos = Object.fromEntries(r.nos.map((n) => [n.endereco64, n]));
    Object.values(r.amostras).forEach((f) => { if (!S.amostras[f.endereco64] || S.amostras[f.endereco64].ts !== f.ts) amostra(f); });
    if (!S.nos[S.no]) S.no = Object.keys(S.nos).length === 1 ? Object.keys(S.nos)[0] : S.no;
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
        S.nos[d.row.endereco64] = d.row;
        if (!S.no) escolher(d.row.endereco64);
        mudou('nos'); lerSeFaltar();
      } else if (e === 'updateSamples') amostra(d.frame);
      else if (e === 'nodeConfig') { S.configs[d.endereco64] = d.config; mudou('config'); }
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
  $('menu').innerHTML = Object.entries(TELAS).map(([k, t]) => { const g = t.grupo !== grupo ? `<h2>${t.grupo}</h2>` : ''; grupo = t.grupo; return g + `<button class="item" data-ir="${k}">${ic(t.icone)}${t.nome}</button>`; }).join('')
    + `<a class="item" href="/admin">${ic('f013')}Administração</a>`;
  $('menu').onclick = (e) => { const b = e.target.closest('[data-ir]'); if (b) ir(b.dataset.ir); };
  $('btn-menu').onclick = () => {
    if (matchMedia('(max-width:1024px)').matches) document.body.classList.toggle('menu-aberto');
    else guardar('gm-menu', document.body.classList.toggle('menu-oculto') ? '0' : '1');
  };
  $('backdrop').onclick = () => document.body.classList.remove('menu-aberto');
  addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('menu-aberto'); });
  addEventListener('hashchange', () => ir(location.hash.slice(1)));
  $('tema').onchange = (e) => tema(e.target.value);
  $('btn-sair').onclick = async () => { try { await fetch('/sair', { method: 'POST' }); } catch (e) { /* o login avisa se o gateway sumiu */ } location.replace('/login.html'); };
  $('btn-terminal').onclick = () => {
    const a = $('terminal').classList.toggle('aberto'); $('btn-terminal').setAttribute('aria-expanded', a);
    if (a) $('terminal-linhas').scrollTop = $('terminal-linhas').scrollHeight;
  };
  $('btn-limpar').onclick = () => { $('terminal-linhas').textContent = ''; $('terminal-ultima').textContent = ''; };

  tema(lembrar('gm-tema'));
  if (lembrar('gm-menu') === '0') document.body.classList.add('menu-oculto');
  carregar().catch(() => { status(null); avisar('Não consegui falar com o gateway. Recarregue a página em alguns segundos.', true); })
    .then(() => { ir(location.hash.slice(1)); ouvir(); });
  setInterval(async () => { try { status(await (await pedir('/api/status')).json()); } catch (e) { status(null); } }, 10000);
})();
