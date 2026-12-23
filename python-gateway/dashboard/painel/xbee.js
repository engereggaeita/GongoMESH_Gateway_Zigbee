/* Configurar XBee (todos os comandos AT) e Console de frames, no estilo do XCTU.
   Carregado antes de painel.js, que chama telasXBee(G) e passa as peças comuns do painel. */
window.telasXBee = function (G) {
  'use strict';
  const { S, $, ic, esc, avisar, pedir } = G;
  const LOCAL = 'local', LOTE = 8;
  const X = { grupos: null, cat: {}, no: LOCAL, grupo: 0, busca: '', vals: {}, form: {}, lendo: '', falha: {}, gravar: true, gravando: false, usb: [], cru: {} };
  const F = { frames: [], fmt: { 1: 'explicado', 2: 'explicado' }, pausa: false, semAmostras: false, campos: null, erros: {} };

  // ---------- comum ----------
  async function at(acao, dados) {
    let r;
    try {
      r = await (await pedir('/api/at/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) })).json();
    } catch (e) { r = { ok: false, erro: 'O gateway não respondeu. Confira se ele está ligado e na rede.' }; }
    if (!r.ok) avisar(r.erro, true);
    return r;
  }
  async function catalogo() {
    if (X.grupos) return true;
    try { X.grupos = (await (await pedir('/api/at')).json()).grupos; } catch (e) { avisar('Não consegui carregar a lista de comandos AT. Recarregue a página.', true); return false; }
    X.grupos.forEach((g) => g.comandos.forEach((c) => { X.cat[c.cmd] = c; }));
    return true;
  }
  function confirmar(titulo, texto, rotulo) {
    return new Promise((ok) => {
      const d = document.createElement('dialog');
      d.className = 'confirma';
      d.innerHTML = `<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="fim"><button class="btn" value="nao" autofocus>Cancelar</button><button class="btn perigo" value="sim">${esc(rotulo)}</button></div>`;
      d.onclick = (e) => { const b = e.target.closest('button'); if (b) d.close(b.value); };
      d.onclose = () => { d.remove(); ok(d.returnValue === 'sim'); };
      document.body.append(d); G.janela(d);
    });
  }
  const ehUsb = (no) => no.startsWith('usb:');
  const daUsb = (no) => (X.usb.find((p) => p.xbee && p.xbee.no === no) || {}).xbee;
  const nomeDe = (no) => (no === LOCAL ? S.coordenador || 'Coordenador' : ehUsb(no) ? ((daUsb(no) || {}).nome || 'XBee sem nome') + ' (USB)' : G.nomeNo(no));
  const opcoesNos = (sel) => `<option value="local" ${sel === LOCAL ? 'selected' : ''}>${esc(S.coordenador || 'Coordenador')} (XBee do gateway)</option>` +
    X.usb.filter((p) => p.xbee).map((p) => `<option value="${esc(p.xbee.no)}" ${p.xbee.no === sel ? 'selected' : ''}>${esc(p.xbee.nome || 'Sem nome')} (na USB, ${esc(p.xbee.ieee)})</option>`).join('') +
    [...Object.values(S.nos), ...(sel !== LOCAL && !ehUsb(sel) && !S.nos[sel] ? [{ endereco64: sel }] : [])].map((n) => `<option value="${esc(n.endereco64)}" ${n.endereco64 === sel ? 'selected' : ''}>${esc(G.nomeSalvo(n.endereco64) || 'Sem nome')} (${esc(n.endereco64.toUpperCase())})</option>`).join('');
  const bytesDe = (h) => (h.match(/../g) || []).map((b) => parseInt(b, 16));
  const hexDe = (bs) => [...bs].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const ascii = (bs) => [...bs].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('');
  const ehHex = (s) => /^[0-9a-f]+$/i.test(s);
  const norma = (h) => BigInt('0x' + (h || '0')).toString(16).toUpperCase();
  const baixar = (nome, texto) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' })); a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // ---------- Configurar XBee ----------
  const vals = () => (X.vals[X.no] ||= {});
  const form = () => (X.form[X.no] ||= {});
  const legivelPelaTela = (c) => c.tipo !== 'acao' && c.tipo !== 'chave';
  const antigo = () => { const h = vals().HV; return !!(h && h.v) && ![0x41, 0x42, 0x43].includes(parseInt(h.v.slice(0, 2), 16)); };
  const padrao = (c) => (antigo() && c.s2 && 'padrao' in c.s2 ? c.s2.padrao : c.padrao);
  const bloqueado = (c) => (X.no === LOCAL ? c.serial || c.cmd === 'RE' || c.cmd === 'R1' : ehUsb(X.no) && ['NB', 'SB', 'P3', 'P4'].includes(c.cmd));
  const travaDe = () => (X.no === LOCAL ? 'Bloqueado no XBee do gateway: mudar aqui cortaria a conversa com ele.' : 'Bloqueado pela USB: mudar aqui cortaria a conversa com este XBee.');
  const some = (c) => (vals()[c.cmd] || {}).existe === false || (antigo() ? c.so === 'xb3' : c.so === 's2');
  function doModulo(c) {                       // valor lido, no formato em que a tela edita
    const r = vals()[c.cmd];
    if (!r || r.v === undefined) return null;
    return c.tipo === 'texto' ? ascii(bytesDe(r.v)).trim() : norma(r.v);
  }
  const valor = (c) => (c.cmd in form() ? form()[c.cmd] : doModulo(c));
  // ---------- hexadecimal <-> valor na unidade de verdade ----------
  // o XBee guarda "quantas vezes 100 ms"; a pessoa lê e escreve em segundos
  function escala(c) {
    if (c.porcento) return { vezes: 100, por: c.porcento, casas: 1, un: '%' };
    const u = c.so_unidade === 'xb3' && antigo() ? '' : c.unidade || '', m = /^×\s*(\d+)\s*(\S+)$/.exec(u);
    if (u === 'mV' && c.tipo === 'num') return { vezes: 1, por: 1000, casas: 3, un: 'V' };
    if (!m) return { vezes: 1, por: 1, casas: 0, un: u };
    if (m[2] === 'ms' && +m[1] >= 100) return { vezes: +m[1], por: 1000, casas: 1, un: 's' };
    return { vezes: +m[1], por: 1, casas: 0, un: m[2] };
  }
  const especial = (c, h) => { const n = ehHex(h) && BigInt('0x' + h); return c.especial && n !== false && c.especial[n] || ''; };
  function paraReal(c, h) {                    // '' quando o valor não é um número (AR = FF é "desligado", não 2.550 s)
    if (!ehHex(h)) return '';
    const e = escala(c), n = BigInt('0x' + h);
    if (e.vezes === 1 && e.por === 1) return especial(c, h) && n ? '' : n.toString();
    return especial(c, h) && n ? '' : (+(Number(n) * e.vezes / e.por).toFixed(e.casas)).toString().replace('.', ',');
  }
  function paraHex(c, t) {                     // null quando não dá para entender
    const e = escala(c); let v = t.trim().replace(/\s/g, '');
    if (!e.casas && /^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');       // 5.000 ms
    if (e.vezes === 1 && e.por === 1) return /^\d{1,20}$/.test(v) ? BigInt(v).toString(16).toUpperCase() : null;
    v = v.replace(',', '.');
    if (!/^\d+(\.\d*)?$|^\.\d+$/.test(v) || +v > 1e9) return null;
    return Math.round(+v * e.por / e.vezes).toString(16).toUpperCase();
  }
  const comUnidade = (c, h) => { const e = escala(c), v = paraReal(c, h); return especial(c, h) || (v === '' ? h : `${/^\d{5,}$/.test(v) || e.un ? G.br(+v.replace(',', '.'), (v.split(',')[1] || '').length) : v} ${e.un}`.trim()); };
  const grande = (c) => c.max.length > 4;      // endereços: a faixa em decimal não ajuda ninguém
  function faixa(c) {
    let [a, b] = [c.min, c.max];
    if (especial(c, b)) b = (BigInt('0x' + b) - 1n).toString(16).toUpperCase();
    const e = escala(c), so = (h) => comUnidade({ ...c, especial: null }, h);
    return grande(c) ? `${a} a ${c.max} em hexadecimal` : `${e.un ? so(a).replace(/\s\S+$/, '') : so(a)} a ${so(b)} (${a} a ${c.max} em hexadecimal)`;
  }
  function erroDe(c, v) {
    if (c.tipo === 'texto') return v.length > +c.max || /[^\x20-\x7e]|,/.test(v) ? `Até ${c.max} letras ou números, sem acento nem vírgula.` : '';
    if (c.tipo === 'chave') return ehHex(v) && v.length <= 32 ? '' : 'Até 32 dígitos, só com 0 a 9 e A a F.';
    if (v === '!') return escala(c).casas ? 'Escreva um número, como 12 ou 2,5.' : 'Escreva um número inteiro, só com 0 a 9.';
    if (!ehHex(v)) return 'Em hexadecimal, só com 0 a 9 e A a F.';
    const n = BigInt('0x' + v);
    if (n < BigInt('0x' + c.min) || n > BigInt('0x' + c.max)) return `Use de ${c.tipo === 'opcoes' ? `${c.min} a ${c.max}` : faixa(c)}.`;
    if (c.cmd === 'IR' && n > 0n && n < 0x32n) return 'Use 0 para desligar, ou a partir de 50 ms (32 em hexadecimal).';
    if (c.cmd === 'LT' && n > 0n && n < 0x0an) return 'Use 0, ou a partir de 100 ms (A em hexadecimal).';
    return '';
  }
  const mudancas = () => Object.keys(form()).filter((k) => {
    const c = X.cat[k], v = form()[k];
    if (c.tipo === 'chave') return v !== '';
    return erroDe(c, v) || doModulo(c) !== (c.tipo === 'texto' ? v.trim() : norma(v));
  });
  function explica(c, bruto) {                 // hexadecimal -> o que ele quer dizer
    const n = BigInt('0x' + bruto), bits = BigInt(bruto.length * 4);
    if (c.opcoes && c.opcoes[n] !== undefined) return c.opcoes[n];
    if (especial(c, bruto)) return especial(c, bruto);
    if (c.cmd === 'CH' && n === 0n) return 'Fora da rede';
    let d = Number(n);
    if (c.sinal && n >> (bits - 1n)) d = Number(n - (1n << bits));
    if (c.negativo) d = -d;
    if (c.s2 && c.s2.fator && antigo()) d = Math.round(d * c.s2.fator);
    if (c.porcento) return `${Math.round(d / c.porcento * 100)}%`;
    const uni = /^×\s*(\d+)\s*(\S+)$/.exec(c.unidade || '');
    if (uni) { const t = d * +uni[1]; return uni[2] === 'ms' && t >= 1000 ? `${G.br(t / 1000, t % 1000 ? 1 : 0)} s` : `${G.br(t, 0)} ${uni[2]}`; }
    if (c.unidade || c.decimal) return `${G.br(d, 0)} ${c.unidade || ''}`.trim();
    return '';
  }
  function controle(c) {
    const v = valor(c), r = vals()[c.cmd], trava = bloqueado(c) ? 'disabled' : '', rot = `aria-label="${esc(c.nome)} (${c.cmd})"`;
    if (c.tipo === 'chave') return `<input type="text" data-at="${c.cmd}" ${rot} value="${esc(form()[c.cmd] || '')}" placeholder="Nunca é mostrada" maxlength="32" autocomplete="off" spellcheck="false">`;
    if (!r) return `<span class="at-espera">${X.falha[X.no] ? 'Não lido' : 'Lendo…'}</span>`;
    if (r.erro) return `<span class="texto-erro">${esc(r.erro)}</span>`;
    if (c.tipo === 'leitura') { const e = explica(c, r.v || '0'); return `<div class="at-lido"><strong>${esc(e || r.v)}</strong>${e ? `<code>${esc(r.v)}</code>` : ''}</div>`; }
    if (c.tipo === 'texto') return `<input type="text" data-at="${c.cmd}" ${rot} value="${esc(v)}" maxlength="${+c.max}" ${trava} autocomplete="off" spellcheck="false">`;
    if (c.tipo === 'opcoes') {
      const n = Number(BigInt('0x' + (v || '0'))), tem = n in c.opcoes;
      return `<select data-at="${c.cmd}" ${rot} ${trava}>${tem ? '' : `<option value="${esc(v)}" selected>Valor ${esc(v)}</option>`}${Object.entries(c.opcoes).map(([k, t]) => `<option value="${(+k).toString(16).toUpperCase()}" ${+k === n ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    }
    const e = escala(c), cru = X.cru[c.cmd], real = cru !== undefined && v === '!' ? cru : paraReal(c, v), un = e.un || 'decimal';
    const entrada = `<div class="at-num"><label><input type="text" inputmode="${e.casas ? 'decimal' : 'numeric'}" data-at-real="${c.cmd}" aria-label="${esc(c.nome)} (${c.cmd}) em ${un === 's' ? 'segundos' : esc(un)}" value="${esc(real)}" placeholder="${esc(especial(c, v))}" ${trava} autocomplete="off" spellcheck="false"><span>${esc(un)}</span></label>
      <i aria-hidden="true">=</i><label><input type="text" class="mono" data-at="${c.cmd}" aria-label="${esc(c.nome)} (${c.cmd}) em hexadecimal" value="${v === '!' ? '' : esc(v)}" ${trava} autocomplete="off" spellcheck="false"><span>HEX</span></label></div>
      ${c.especial ? `<div class="at-especiais">${Object.entries(c.especial).map(([k, t]) => `<button type="button" class="btn-chip" data-at-fixo="${(+k).toString(16).toUpperCase()}" data-de="${c.cmd}" ${trava}>${esc(t)}</button>`).join('')}</div>` : ''}`;
    if (c.tipo !== 'bits') return entrada;
    const n = ehHex(v) ? BigInt('0x' + v) : 0n;
    return entrada + `<details class="at-bits" data-at-bits="${c.cmd}" ${(X.aberto ||= {})[c.cmd] ? 'open' : ''}><summary>Escolher na lista</summary>${Object.entries(c.bits).map(([b, t]) => `<label class="check"><input type="checkbox" data-at-bit="${b}" data-de="${c.cmd}" ${n >> BigInt(b) & 1n ? 'checked' : ''} ${trava}>${esc(t)}</label>`).join('')}</details>`;
  }
  function rodapeComando(c) {
    const p = padrao(c), partes = [];
    if (['num', 'bits'].includes(c.tipo)) partes.push(`Faixa: ${esc(faixa(c))}`);
    if (p !== undefined && c.tipo !== 'texto') partes.push(`Padrão: ${c.tipo === 'opcoes' ? esc(c.opcoes[parseInt(p, 16)] || p) : grande(c) ? `${p} em hexadecimal` : `${esc(comUnidade(c, p))} (${p} em hexadecimal)`}`);
    if (c.so === 'xb3') partes.push('Só XBee 3');
    return partes.join('<span aria-hidden="true"> | </span>');
  }
  function linhaComando(c) {
    const pd = padrao(c), pode = pd !== undefined && c.tipo !== 'leitura' && vals()[c.cmd] && !vals()[c.cmd].erro && !bloqueado(c);
    return `<div class="at-linha" data-linha="${esc(c.cmd)}"><code class="at-cmd">${esc(c.cmd)}</code>
      <div class="at-texto"><h3>${esc(c.nome)}</h3><p>${esc(c.desc)}</p><small>${rodapeComando(c)}</small>${bloqueado(c) ? `<small class="at-trava">${travaDe()}</small>` : ''}</div>
      <div class="at-valor">${controle(c)}<small class="texto-erro" data-at-erro="${esc(c.cmd)}"></small>
        <div class="at-botoes">${pode ? `<button class="btn-texto" data-at-padrao="${esc(c.cmd)}">Usar o padrão</button>` : ''}<button class="btn-texto" data-at-desfaz="${esc(c.cmd)}" hidden>Desfazer</button></div></div></div>`;
  }
  function linhaAcao(c) {
    const trava = bloqueado(c), risco = typeof c.risco === 'string' ? c.risco : '';
    const ops = c.param ? `<select data-at-param="${c.cmd}" aria-label="Opção de ${esc(c.nome)}">${Object.entries(c.param).filter(([k]) => !(X.no === LOCAL && c.cmd === 'CB' && k === '4')).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select>` : '';
    return `<div class="at-linha"><code class="at-cmd">${c.cmd}</code><div class="at-texto"><h3>${esc(c.nome)}</h3><p>${esc(c.desc)}</p>${risco ? `<small>${esc(risco)}</small>` : ''}${trava ? '<small class="at-trava">Bloqueado no XBee do gateway: ele sairia do modo API.</small>' : ''}</div>
      <div class="at-valor">${ops}<button class="btn" data-at-acao="${c.cmd}" ${trava || X.lendo || X.gravando ? 'disabled' : ''}>Executar</button></div></div>`;
  }
  function visiveis() {
    const q = X.busca.trim().toLowerCase();
    if (!q) return X.grupos[X.grupo].comandos;
    const sem = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return X.grupos.flatMap((g) => g.comandos).filter((c) => c.cmd.toLowerCase() === q || sem(`${c.cmd} ${c.nome} ${c.desc}`).includes(sem(q)));
  }
  function telaXBee() {
    if (!X.grupos) return '<div class="card vazio"><p>Carregando os comandos AT…</p></div>';
    const g = X.grupos[X.grupo], lista = visiveis(), some_ = lista.filter(some).length, mostra = lista.filter((c) => !some(c)), ocupado = X.lendo || X.gravando;
    const h = vals().HV, v = vals().VR, busca = X.busca.trim();
    const contagem = (gr) => { const n = mudancas().filter((k) => gr.comandos.includes(X.cat[k])).length; return n ? `<b>${n}</b>` : ''; };
    return `<div id="usb-painel"></div><div class="barra"><label class="campo">XBee<select data-at-no ${S.fixos.xbee === X.no ? 'disabled' : ''}>${opcoesNos(X.no)}</select></label>${ehUsb(X.no) ? '' : G.botaoFixar('xbee', X.no)}
        <button class="btn" data-at-ler="grupo" ${ocupado ? 'disabled' : ''}>${ic('f2f1', X.lendo ? 'gira' : '')}${X.lendo ? esc(X.lendo) : 'Ler de novo'}</button>
        <button class="btn" data-at-ler="tudo" ${ocupado ? 'disabled' : ''}>Ler todos os grupos</button>
        <button class="btn" data-acao="pesquisar" ${S.pesquisando ? 'disabled' : ''}>${ic('f002')}${S.pesquisando ? 'Pesquisando…' : 'Pesquisar nós'}</button>
        ${ehUsb(X.no) ? `<button class="btn" data-usb-rede ${ocupado ? 'disabled' : ''}>${ic('f1eb')}Preparar para esta rede</button>` : ''}
        ${h && h.v ? `<span class="info">${antigo() ? 'XBee anterior ao 3' : 'XBee 3'}${v && v.v ? `, firmware ${esc(v.v)}` : ''}</span>` : ''}</div>
      ${X.falha[X.no] ? `<p class="nota erro">Este XBee não respondeu. Confira se ele está ligado e no alcance. Se for um nó que dorme, tente quando ele acordar.</p>` : ''}
      <div class="at-tela"><nav class="at-grupos" aria-label="Grupos de comandos">
          <input type="text" data-at-busca value="${esc(X.busca)}" placeholder="Buscar comando" aria-label="Buscar comando por letra ou nome" autocomplete="off" spellcheck="false">
          ${X.grupos.map((gr, i) => `<button data-at-grupo="${i}" ${i === X.grupo && !busca ? 'aria-current="true"' : ''}>${esc(gr.nome)}${contagem(gr)}</button>`).join('')}</nav>
        <div class="card at-lista"><header><h2>${busca ? `Resultado da busca por ${esc(busca)}` : esc(g.nome)}</h2><p class="sub">${busca ? '' : esc(g.desc)}</p>${g.nome === 'Pinos' && !busca ? '<button class="btn pequeno" data-ir="config">Abrir Pinos da BEESP MF</button>' : ''}</header>
          ${mostra.map((c) => (c.tipo === 'acao' ? linhaAcao(c) : linhaComando(c))).join('') || '<p class="sub">Nenhum comando encontrado.</p>'}
          ${some_ ? `<p class="sub at-some">${some_ === 1 ? '1 comando deste grupo não existe' : some_ + ' comandos deste grupo não existem'} neste modelo de XBee.</p>` : ''}</div></div>
      <div class="at-gravar" id="at-gravar"></div>
      <details class="at-perfil" data-at-dobra ${X.dobra ? 'open' : ''}><summary>Perfil e fontes</summary><p class="sub">O perfil guarda em um arquivo os valores deste XBee, para repetir em outro. Nome, tipo de equipamento, chaves e valores de leitura não entram.</p>
        <div class="fim"><button class="btn pequeno" data-at-perfil="salvar" ${ocupado ? 'disabled' : ''}>Salvar perfil</button><button class="btn pequeno" data-at-perfil="abrir" ${ocupado ? 'disabled' : ''}>Carregar perfil</button><input type="file" accept=".json" data-at-arquivo hidden></div>
        <p class="sub">Faixas e padrões: Digi XBee 3 Zigbee RF Module User Guide. Valores dos módulos S2: Digi, XBee Command Reference Tables, 2010.</p></details>`;
  }
  // ---------- XBee em adaptador USB ----------
  const lendoFicha = new Set();
  function ficha(q) {
    const meu = S.serial && S.serial.xbee && S.serial.xbee.pan_id, igual = meu && q.na_rede && norma(meu) === q.pan;
    return `<div class="ficha"><p class="ficha-rede"><strong>${esc(q.situacao)}</strong>${igual ? 'É a mesma rede do coordenador.' : meu && q.na_rede ? 'É outra rede: a do coordenador é a ' + esc(norma(meu)) + '.' : ''}</p>
      <dl>${q.ficha.map(([c, n, v, h]) => `<div><dt>${esc(n)} <code>${esc(c === 'SH' ? 'SH SL' : c)}</code></dt><dd>${esc(v)}${h && h !== v && h.padStart(4, '0') !== v ? ` <small>${esc(h)} em hexadecimal</small>` : ''}</dd></div>`).join('')}</dl></div>`;
  }
  async function lerFicha(no) {
    lendoFicha.add(no); mostrarUsb(); G.usbMudou();
    try {
      const r = await (await pedir('/api/usb/ler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ no }) })).json();
      if (r.ok) { avisar('Leitura do XBee atualizada.'); X.usb = r.portas; } else avisar(r.erro, true);
    } catch (e) { avisar('O gateway não respondeu. Confira se ele está ligado e na rede.', true); }
    lendoFicha.delete(no); mostrarUsb(); G.usbMudou();
  }
  const botaoLer = (q) => `<button type="button" class="btn pequeno" data-usb-ler="${esc(q.no)}" ${lendoFicha.has(q.no) ? 'disabled' : ''}>${ic('f2f1', lendoFicha.has(q.no) ? 'gira' : '')}${lendoFicha.has(q.no) ? 'Lendo…' : 'Ler de novo'}</button>`;
  function painelUsb() {
    const cartao = (p) => {
      const q = p.xbee, testando = p.fase === 'testando', onde = [p.porta, p.entrada && 'entrada ' + p.entrada, p.serie && 'nº de série ' + p.serie].filter(Boolean).join(', ');
      const corpo = p.coordenador ? '<p>Este adaptador é o coordenador do gateway.</p>'
        : q ? `<p>${esc(p.texto)}</p>${ficha(q)}`
          : p.texto ? `<p class="${testando ? '' : 'texto-erro'}">${testando ? ic('f2f1', 'gira') : ''}${esc(p.texto)}</p>` : '<p>Clique em Procurar XBee. O gateway testa as velocidades e os modos sozinho e não muda nada no módulo.</p>';
      const bot = p.coordenador ? '' : q ? `${q.no === X.no ? '<span class="info">Aberto abaixo</span>' : `<button class="btn principal pequeno" data-usb-abrir="${esc(q.no)}">Configurar</button>`}${botaoLer(q)}<button class="btn pequeno" data-usb="soltar" data-porta="${esc(p.porta)}">Soltar a porta</button>`
        : `<button class="btn pequeno${testando ? '' : ' principal'}" data-usb="testar" data-porta="${esc(p.porta)}" ${testando ? 'disabled' : ''}>${ic('f002')}${testando ? 'Procurando…' : p.texto ? 'Procurar de novo' : 'Procurar XBee'}</button>`;
      return `<div class="usb-item"><h3>${esc(p.nome)}</h3><small>${esc(onde)}</small>${corpo}<div class="fim">${bot}</div></div>`;
    };
    return `<section class="card usb"><header><h2>XBee na USB do Raspberry</h2><p class="sub">Para a primeira configuração de um módulo em um adaptador, como a TIBEE. O coordenador continua ligado.</p></header>
      ${X.usb.length ? `<div class="usb-lista">${X.usb.map(cartao).join('')}</div>` : '<p class="sub">Nenhum adaptador USB encontrado. Encaixe o adaptador em qualquer uma das 4 entradas: ele aparece aqui em alguns segundos.</p>'}</section>`;
  }
  const mostrarUsb = () => { const el = $('usb-painel'); if (!el) return; const h = painelUsb(); if (el.desenho !== h) { el.desenho = h; el.innerHTML = h; } };
  function usbChegou(l) {
    const antes = JSON.stringify(X.usb.map((p) => p.xbee)); X.usb = l;
    if (ehUsb(X.no) && !daUsb(X.no) && !l.some((p) => p.fase === 'testando')) { avisar('O XBee que estava aberto saiu da USB.', true); X.no = LOCAL; redesenhar(); lerSeFaltar(); }
    mostrarUsb(); G.usbMudou();
    if (antes !== JSON.stringify(l.map((p) => p.xbee))) { const s = $('pagina').querySelector('[data-at-no]'); if (s && document.activeElement !== s) s.innerHTML = opcoesNos(X.no); }
  }
  async function vigiarUsb() {                 // só com a tela aberta; mais rápido enquanto procura
    clearTimeout(X.relogio); if (!naTela() && !G.querUsb()) return;
    try { usbChegou((await (await pedir('/api/usb')).json()).portas || []); } catch (e) { /* o aviso de conexão já aparece no menu */ }
    clearTimeout(X.relogio); X.relogio = setTimeout(vigiarUsb, X.usb.some((p) => p.fase === 'testando') ? 700 : 4000);
  }
  async function usbPedir(acao, porta) {
    try {
      const r = await (await pedir('/api/usb/' + acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ porta }) })).json();
      if (!r.ok) return avisar(r.erro, true);
      if (acao === 'soltar' && ehUsb(X.no) && !r.portas.some((p) => p.xbee && p.xbee.no === X.no)) { X.no = LOCAL; X.usb = r.portas; redesenhar(); lerSeFaltar(); }
      usbChegou(r.portas); vigiarUsb();
    } catch (e) { avisar('O gateway não respondeu. Confira se ele está ligado e na rede.', true); }
  }
  async function prepararRede() {              // copia do coordenador o que precisa ser igual; nada é gravado ainda
    const r = await at('ler', { no: LOCAL, cmds: ['ID', 'ZS', 'EE', 'SC'] }); if (!r.ok) return;
    const no = X.no; if (!ehUsb(no)) return;
    if (!await ler(['ID', 'ZS', 'EE', 'SC', 'CE', 'JV'], 'Lendo')) return;
    Object.entries(r.valores).forEach(([k, x]) => { if (x.v && (vals()[k] || {}).v !== undefined) form()[k] = norma(x.v); });
    if ((vals().CE || {}).v !== undefined) form().CE = '0';
    form().JV = '1';
    Object.keys(form()).forEach((k) => { if (!mudancas().includes(k)) delete form()[k]; });
    X.grupo = 0; X.busca = ''; redesenhar(); lerSeFaltar();
    avisar(`${mudancas().length ? 'Preenchi com os valores do coordenador. Confira e clique em Gravar no XBee' : 'Este XBee já está com os valores da rede'}.${r.valores.EE && parseInt(r.valores.EE.v, 16) ? ' A rede usa criptografia: preencha também a chave KY, em Segurança.' : ''}`);
  }
  function atualizar() {                       // sem redesenhar: quem está digitando não perde o lugar
    if (!X.grupos || !$('at-gravar')) return;
    const mud = mudancas(), ruim = mud.some((k) => erroDe(X.cat[k], form()[k]));
    $('pagina').querySelectorAll('[data-linha]').forEach((l) => {
      const c = X.cat[l.dataset.linha], m = mud.includes(c.cmd), v = valor(c);
      l.classList.toggle('mudou', m);
      l.querySelector('[data-at-desfaz]').hidden = !m;
      l.querySelector('[data-at-erro]').textContent = m ? erroDe(c, form()[c.cmd]) : '';
      l.querySelectorAll('[data-at-real],[data-at]').forEach((i) => { if (i.closest('.at-num')) i.setAttribute('aria-invalid', m && !!erroDe(c, v || '')); });
      l.querySelectorAll('[data-at-fixo]').forEach((b) => b.setAttribute('aria-pressed', !!v && ehHex(v) && norma(v) === b.dataset.atFixo));
      l.querySelectorAll('[data-at-bit]').forEach((b) => { b.checked = !!v && ehHex(v) && !!(BigInt('0x' + v) >> BigInt(b.dataset.atBit) & 1n); });
    });
    const el = $('at-gravar'); el.hidden = !mud.length && !X.gravando;
    el.innerHTML = `<div><strong>${mud.length === 1 ? '1 mudança' : mud.length + ' mudanças'} em ${esc(nomeDe(X.no))}</strong><small>${mud.map(esc).join(', ')}</small></div>
      <label class="check"><input type="checkbox" data-at-wr ${X.gravar ? 'checked' : ''}>Manter depois de desligar</label>
      <button class="btn" data-at-descartar ${X.gravando ? 'disabled' : ''}>Descartar</button>
      <button class="btn principal" data-at-gravar ${ruim || X.gravando || X.lendo ? 'disabled' : ''}>${X.gravando ? ic('f2f1', 'gira') + 'Gravando e conferindo…' : ic('f0c7') + 'Gravar no XBee'}</button>`;
  }
  const naTela = () => G.tela() === 'xbee';
  const redesenhar = () => { if (naTela()) G.desenhar(); };
  // lê em lotes, para a tela mostrar o andamento; devolve false se o XBee parou de responder
  async function ler(cmds, rotulo) {
    if (X.lendo || !cmds.length) return true;
    const no = X.no; X.falha[no] = false;
    for (let i = 0; i < cmds.length; i += LOTE) {
      X.lendo = `${rotulo} ${Math.min(i + LOTE, cmds.length)} de ${cmds.length}`; redesenhar();
      const r = await at('ler', { no, cmds: cmds.slice(i, i + LOTE) });
      if (!r.ok) { X.lendo = ''; X.falha[no] = true; redesenhar(); return false; }
      Object.assign((X.vals[no] ||= {}), r.valores);
      if (X.no !== no) break;
    }
    X.lendo = ''; redesenhar();
    return true;
  }
  async function lerSeFaltar() {
    if (!X.grupos || X.falha[X.no] || X.lendo || !naTela()) return;
    const base = ['HV', 'VR'].filter((c) => !vals()[c]);
    if (base.length && !(await ler(base, 'Lendo'))) return;
    const falta = visiveis().filter((c) => legivelPelaTela(c) && !vals()[c.cmd] && !some(c)).map((c) => c.cmd);
    if (falta.length && await ler(falta, 'Lendo')) lerSeFaltar();         // o grupo pode ter mudado enquanto lia
    else if (!falta.length) redesenhar();
  }
  const todos = () => X.grupos.flatMap((g) => g.comandos).filter((c) => legivelPelaTela(c) && !some(c)).map((c) => c.cmd);
  // quem chega pelo botão Configurar de outra tela vê o nó que pediu; pelo menu, vê o fixado
  function abrirFixado() { if (!X.pedido && S.fixos.xbee && S.fixos.xbee !== X.no) { X.no = S.fixos.xbee; X.cru = {}; X.falha[X.no] = false; redesenhar(); } X.pedido = false; }
  function abrirNo(no) { X.pedido = !naTela(); X.no = no; X.cru = {}; X.falha[no] = false; if (no !== LOCAL && !ehUsb(no)) G.escolher(no); }

  async function gravar() {
    const mud = mudancas(), no = X.no, rede = mud.filter((k) => X.cat[k].rede), avisos = [];
    if (rede.length) avisos.push(no === LOCAL ? `${rede.join(', ')} mexe na rede inteira. Os nós que não tiverem o mesmo ajuste perdem o contato com o gateway.`
      : ehUsb(no) ? `${rede.join(', ')} muda a rede em que este XBee entra.` : `${rede.join(', ')} pode tirar este nó da rede. Se ele não voltar, encaixe o módulo em um adaptador USB para mudar por aqui.`);
    if (ehUsb(no) && mud.some((k) => ['BD', 'AP'].includes(k))) avisos.push('O jeito de conversar com este XBee vai mudar. O gateway acompanha a mudança e confere no final.');
    mud.forEach((k) => { if (typeof X.cat[k].risco === 'string') avisos.push(X.cat[k].risco); });
    if (avisos.length && !await confirmar(`Gravar em ${nomeDe(no)}?`, avisos.join(' '), 'Gravar mesmo assim')) return;
    X.gravando = true; atualizar();
    const r = await at('gravar', { no, valores: Object.fromEntries(mud.map((k) => [k, form()[k]])), gravar: X.gravar });
    X.gravando = false;
    if (r.ok) {
      Object.assign(X.vals[no], r.valores); mud.forEach((k) => delete X.form[no][k]);
      if (rede.length) X.grupos[1].comandos.forEach((c) => delete X.vals[no][c.cmd]);      // estado da rede mudou
      if (mud.includes('NI') && no === LOCAL) S.coordenador = ascii(bytesDe(r.valores.NI.v)).trim();
      avisar(`${nomeDe(no)}: ${mud.join(', ')} ${mud.length === 1 ? 'gravado e conferido' : 'gravados e conferidos'}${r.gravado ? '. Fica valendo depois de desligar' : ', só até desligar'}.`);
    }
    if (ehUsb(no)) vigiarUsb();
    redesenhar(); lerSeFaltar();
  }
  async function executar(cmd) {
    const c = X.cat[cmd], sel = $('pagina').querySelector(`[data-at-param="${cmd}"]`), p = sel ? +sel.value : null, no = X.no;
    const risco = typeof c.risco === 'string' ? c.risco : (c.risco || {})[p];
    if (risco && !await confirmar(`${c.nome} em ${nomeDe(no)}?`, risco + (no === LOCAL ? ' Este é o XBee do gateway: a rede toda sente.' : ''), 'Executar')) return;
    const r = await at('executar', { no, cmd, ...(p === null ? {} : { param: p }) });
    if (!r.ok) return;
    if (r.procurando) { avisar(`${c.nome}: feito. O XBee mudou de velocidade ou de modo, e estou procurando por ele de novo.`); X.vals[no] = {}; return vigiarUsb(); }
    avisar(`${c.nome}: ${nomeDe(no)} respondeu OK.${cmd === 'IS' ? ' Amostra recebida: ' + r.valor + '.' : ''}`);
    if (!['WR', 'IS', 'SI'].includes(cmd)) X.vals[no] = {};
  }
  async function perfil(acao, arquivo) {
    if (acao === 'abrir') return $('pagina').querySelector('[data-at-arquivo]').click();
    let dados;
    if (arquivo) {
      try { dados = JSON.parse(await arquivo.text()).comandos; if (!dados || typeof dados !== 'object') throw 0; } catch (e) { return avisar('Este arquivo não é um perfil do GongoMESH.', true); }
    }
    if (!await ler(todos().filter((k) => !vals()[k]), 'Lendo')) return;
    const vale = (c) => c && !['leitura', 'acao', 'chave'].includes(c.tipo) && !['NI', 'DD'].includes(c.cmd) && vals()[c.cmd] && vals()[c.cmd].v !== undefined;
    if (!arquivo) {
      const comandos = Object.fromEntries(Object.values(X.cat).filter(vale).map((c) => [c.cmd, doModulo(c)]));
      baixar(`perfil-${nomeDe(X.no).replace(/[^\w-]/g, '_')}.json`, JSON.stringify({ gerado_por: 'GongoMESH Gateway', xbee: nomeDe(X.no), comandos }, null, 1));
      return avisar('Perfil salvo na pasta de downloads.');
    }
    const fora = [];
    Object.entries(dados).forEach(([k, v]) => { const c = X.cat[k]; if (vale(c) && !bloqueado(c) && !erroDe(c, String(v))) form()[k] = String(v); else fora.push(k); });
    redesenhar();
    const n = mudancas().length;
    avisar(`Perfil carregado: ${n ? n + (n === 1 ? ' valor diferente' : ' valores diferentes') + '. Confira e clique em Gravar no XBee' : 'este XBee já está igual'}.${fora.length ? ` Ficaram de fora: ${fora.join(', ')}.` : ''}`);
  }

  // ---------- Console ----------
  const STATUS_AT = { 0: 'OK', 1: 'erro', 2: 'comando não existe', 3: 'valor inválido', 4: 'não chegou ao nó' };
  const MODEM = { 0: 'o XBee reiniciou', 1: 'reiniciado pelo watchdog', 2: 'entrou na rede', 3: 'saiu da rede', 6: 'coordenador iniciado', 7: 'chave da rede atualizada', 0x0d: 'tensão acima do limite', 0x11: 'configuração mudou durante a entrada na rede',
    0x3e: 'conflito de PAN ID detectado', 0x3f: 'PAN ID trocado por conflito', 0x40: 'PAN ID do roteador trocado pelo coordenador', 0x42: 'o vigia da rede venceu', 0x80: 'erro da pilha Zigbee' };
  const ENTREGA = { 0: 'entregue', 1: 'o vizinho não confirmou', 2: 'canal ocupado', 0x15: 'endpoint inválido', 0x21: 'a rede não confirmou', 0x22: 'fora da rede', 0x23: 'endereçado a si mesmo', 0x24: 'endereço não encontrado',
    0x25: 'rota não encontrada', 0x26: 'nenhum vizinho repetiu a mensagem', 0x2c: 'sem memória livre', 0x32: 'sem memória livre', 0x74: 'dados grandes demais', 0x75: 'mensagem não retirada a tempo' };
  const quem = (h) => { const id = h.toLowerCase(); return id === '000000000000ffff' ? 'todos os nós' : id === '0000000000000000' ? 'o coordenador' : S.nos[id] || S.nomes[id] ? G.nomeNo(id) : h; };
  /** De qual dispositivo é o frame: quem mandou, ou para quem vai. Os comandos locais são do coordenador. */
  function enderecoDe(p) { const em = { 0x10: 2, 0x17: 2, 0x97: 2, 0x90: 1, 0x92: 1, 0x95: 1 }[p[0]]; return em ? hexDe(p.slice(em, em + 8)) : ''; }
  function dono(h) {
    const p = semEscape(h).slice(3, -1), t = p[0], coord = S.coordenador || 'Coordenador', e64 = enderecoDe(p);
    if (e64) { const q = quem(e64); return q === 'o coordenador' ? coord : q === 'todos os nós' ? 'Todos os nós' : q; }
    if (t === 0x8b) { const my = hexDe(p.slice(2, 4)).toLowerCase(), n = Object.values(S.nos).find((x) => x.my === my); return my === '0000' ? coord : n ? quem(n.endereco64.toUpperCase()) : my === 'fffd' ? 'Destino desconhecido' : 'Nó ' + my.toUpperCase(); }
    return coord;
  }
  /** Cor sorteada pelo gateway para o dispositivo do frame, como estilo da linha ou do nome. */
  function corCss(h) {
    const p = semEscape(h).slice(3, -1), my = p[0] === 0x8b && hexDe(p.slice(2, 4)).toLowerCase(), n = my && Object.values(S.nos).find((x) => x.my === my);
    const e = n ? n.endereco64 : enderecoDe(p).toLowerCase(), c = S.cores[/[1-9a-f]/.test(e) ? e : 'coordenador'];
    return c ? '--cor:' + c : '';
  }
  const corDe = (h) => `style="${esc(corCss(h))}"`;
  // ---------- valores do frame, em etiquetas ----------
  const etiqueta = (k, v, cls, dica) => `<span class="val ${cls || ''}" ${dica ? `title="${esc(dica)}"` : ''}>${esc(k)}${v === '' ? '' : ` <b>${esc(v)}</b>`}</span>`;
  const bit = (k, v, dica, sinal) => etiqueta(k, (sinal || '') + v, v ? 'um' : 'zero', dica);
  const pinoDe = (dio) => Object.entries(S.pinos).find(([, p]) => p.dio === dio);
  function valoresPinos(bs, cfg) {
    const a = amostras(bs); if (!a) return '';
    const ordem = Object.entries(a.digitais).map(([dio, v]) => {
      const [c, p] = pinoDe(dio) || [], modo = c && cfg && cfg.pinos[c] && cfg.pinos[c].modo;
      if (modo === 'saida') return [p.rele, bit(p.rele, v, `Saída do pino ${p.pino} (${dio}): ${v ? 'ligada' : 'desligada'}`)];
      if (modo === 'entrada') return [dio, bit('Entrada ' + dio, v, `Botão ${p.botao}: ${v ? 'solto' : 'apertado'}`)];
      return [dio, bit(dio, v)];
    });
    if (cfg) ordem.sort(([x], [y]) => y.startsWith('HK') - x.startsWith('HK') || (x.startsWith('HK') ? x.localeCompare(y) : 0));
    return ordem.map(([, h]) => h).join('') + Object.entries(a.analogicas).map(([k, v]) => etiqueta(k === 'tensao_mv' ? 'Alimentação' : k, v, 'ana', ((pinoDe(k) || [])[1] || {}).sensor)).join('');
  }
  const MODO_PINO = { 0: 'desligado', 1: 'função de fábrica', 3: 'entrada' };
  function valorAt(cmd, v, cfg, sinal) {       // comando AT com valor: enviado (→) ou lido (=)
    const n = v.length <= 4 ? v.reduce((x, y) => x * 256 + y, 0) : null, p = S.pinos[cmd], s = sinal + ' ', dio = p ? p.dio : { D8: 'DIO8', P2: 'DIO12' }[cmd];
    if (cmd === 'M0' || cmd === 'M1') { const pct = Math.min(100, Math.round(n / 1023 * 100)); return `<span class="val pwm" title="Valor bruto de 0 a 1023">PWM${cmd[1]} ${sinal} <b>${pct}%</b><i><i style="width:${pct}%"></i></i><small>${n}</small></span>`; }
    if (dio && (n === 4 || n === 5)) return bit((p && p.rele) || dio, n - 4, `Pino ${dio}`, s);
    if (dio) return etiqueta(dio, s + (n === 2 ? (p && p.pwm ? 'PWM' : 'analógico') : MODO_PINO[n] || hexDe(v)));
    if (cmd === 'DB') return etiqueta('Sinal', `${sinal} -${n} dBm`);
    if (cmd === 'NI') return etiqueta('Nome', s + ascii(v).trim());
    if (cmd === 'ND') { const no = vizinho(v); return no ? etiqueta('Achou', no.nome || no.endereco_64) : ''; }
    return etiqueta(cmd, s + hexDe(v));
  }
  function nomeAt(cmd, cfg) {
    const p = S.pinos[cmd];
    if (cmd === 'M0' || cmd === 'M1') return 'PWM' + cmd[1];
    return p ? (cfg && cfg.pinos[cmd] && cfg.pinos[cmd].modo === 'saida' && p.rele) || p.dio : { D8: 'DIO8', P2: 'DIO12', DB: 'Sinal', NI: 'Nome', IS: 'Pinos', ND: 'Pesquisa' }[cmd] || cmd;
  }
  const CURTO = (bs) => { const t = conteudo(bs); return t.length > 40 ? t.slice(0, 39) + '…' : t; };
  /** O que o frame diz, em etiquetas para o lado direito da linha do Terminal. */
  function valores(h) {
    const p = semEscape(h).slice(3, -1), t = p[0], cfg = S.configs[enderecoDe(p).toLowerCase()];
    if (t === 0x92) return valoresPinos(p.slice(12), cfg);
    if (t === 0x90) return etiqueta('Dados', CURTO(p.slice(12)));
    if (t === 0x10) return etiqueta('Dados', CURTO(p.slice(14)));
    if (t === 0x8b) return etiqueta('Envio', ENTREGA[p[5]] || 'erro ' + hexDe([p[5]]), p[5] ? 'falha' : 'um');
    if (t === 0x8a) return etiqueta('Aviso', MODEM[p[1]] || 'código ' + hexDe([p[1]]));
    if (t === 0x95) return etiqueta('Entrou na rede', '');
    const em = { 0x08: 2, 0x09: 2, 0x17: 13, 0x88: 2, 0x97: 12 }[t]; if (!em) return '';
    const cmd = ascii(p.slice(em, em + 2)).toUpperCase(), nome = nomeAt(cmd, cfg);
    if (t === 0x88 || t === 0x97) {
      const st = p[em + 2], v = p.slice(em + 3);
      if (st) return etiqueta(nome, STATUS_AT[st] || 'erro ' + st, 'falha');
      if (!v.length) return etiqueta(nome, 'OK', 'um');
      return cmd === 'IS' ? valoresPinos(v, cfg) : valorAt(cmd, v, cfg, '=');
    }
    const v = p.slice(em + 2), acao = { WR: 'gravar na memória', AC: 'aplicar', FR: 'reiniciar', NR: 'reiniciar a rede', RE: 'valores de fábrica' }[cmd];
    if (v.length) return `<em>comando</em>${valorAt(cmd, v, cfg, '→')}`;
    return acao ? `<em>comando</em>${etiqueta(acao, '')}` : `<em>ler</em>${etiqueta(nome, '')}`;
  }
  const conteudo = (bs) => (bs.length && [...bs].every((b) => b >= 0x20 && b < 0x7f) ? `"${ascii(bs)}"` : hexDe(bs));
  function semEscape(h) {                      // no modo API 2, o que sai pela serial vem com 7D no meio
    const b = bytesDe(h);
    if (b.length === ((b[1] << 8) | b[2]) + 4) return b;
    const o = [b[0]];
    for (let i = 1; i < b.length; i++) o.push(b[i] === 0x7d && i + 1 < b.length ? b[++i] ^ 0x20 : b[i]);
    return o;
  }
  // [classe, nome do campo, bytes] de cada parte, e uma frase que resume o frame
  function abrir(h) {
    const b = semEscape(h), p = b.slice(3, -1), t = p[0], c = [['ini', 'Início', b.slice(0, 1)], ['tam', 'Tamanho', b.slice(1, 3)], ['tipo', 'Tipo', p.slice(0, 1)]];
    let i = 1, frase;
    const pega = (cls, nome, n) => { const s = n === undefined ? p.slice(i) : p.slice(i, i + n); i += s.length; if (s.length) c.push([cls, nome, s]); return s; };
    const fala = (cmd, v) => { const d = X.cat[cmd]; return cmd + (d ? ` (${d.nome})` : '') + (v.length ? ` = ${cmd === 'NI' || cmd === 'ND' ? conteudo(v) : hexDe(v)}` : ''); };
    if (t === 0x08 || t === 0x09) { pega('id', 'ID', 1); const k = ascii(pega('cmd', 'Comando', 2)), v = pega('dado', 'Parâmetro'); frase = `Comando local ${fala(k, v)}${t === 9 ? ', na fila' : ''}`; }
    else if (t === 0x88) { pega('id', 'ID', 1); const k = ascii(pega('cmd', 'Comando', 2)), s = pega('opt', 'Status', 1)[0], v = pega('dado', 'Valor'); frase = `Resposta local ${fala(k, v)}: ${STATUS_AT[s] || 'erro ' + s}`; }
    else if (t === 0x10) { pega('id', 'ID', 1); const q = hexDe(pega('end', 'Destino 64 bits', 8)); pega('end', 'Destino 16 bits', 2); pega('opt', 'Raio', 1); pega('opt', 'Opções', 1); frase = `Dados para ${quem(q)}: ${conteudo(pega('dado', 'Dados'))}`; }
    else if (t === 0x17) { pega('id', 'ID', 1); const q = hexDe(pega('end', 'Destino 64 bits', 8)); pega('end', 'Destino 16 bits', 2); pega('opt', 'Opções', 1); const k = ascii(pega('cmd', 'Comando', 2)); frase = `Comando remoto para ${quem(q)}: ${fala(k, pega('dado', 'Parâmetro'))}`; }
    else if (t === 0x97) { pega('id', 'ID', 1); const q = hexDe(pega('end', 'Origem 64 bits', 8)); pega('end', 'Origem 16 bits', 2); const k = ascii(pega('cmd', 'Comando', 2)), s = pega('opt', 'Status', 1)[0]; frase = `Resposta de ${quem(q)}: ${fala(k, pega('dado', 'Valor'))}: ${STATUS_AT[s] || 'erro ' + s}`; }
    else if (t === 0x8b) { pega('id', 'ID', 1); pega('end', 'Destino 16 bits', 2); const n = pega('opt', 'Tentativas', 1)[0], s = pega('opt', 'Entrega', 1)[0]; pega('opt', 'Descoberta', 1); frase = `Situação do envio: ${ENTREGA[s] || 'erro ' + hexDe([s])}${n ? `, com ${n} ${n === 1 ? 'nova tentativa' : 'novas tentativas'}` : ''}`; }
    else if (t === 0x90) { const q = hexDe(pega('end', 'Origem 64 bits', 8)); pega('end', 'Origem 16 bits', 2); const o = pega('opt', 'Opções', 1)[0]; frase = `Dados de ${quem(q)}${o & 2 ? ', para todos' : ''}: ${conteudo(pega('dado', 'Dados'))}`; }
    else if (t === 0x92) { const q = hexDe(pega('end', 'Origem 64 bits', 8)); pega('end', 'Origem 16 bits', 2); pega('opt', 'Opções', 1); pega('id', 'Nº de amostras', 1); pega('cmd', 'Máscara digital', 2); pega('cmd', 'Máscara analógica', 1); pega('dado', 'Valores'); frase = `Amostra dos pinos de ${quem(q)}`; }
    else if (t === 0x95) { const q = hexDe(pega('end', 'Origem 64 bits', 8)); pega('end', 'Origem 16 bits', 2); pega('opt', 'Opções', 1); pega('dado', 'Identificação'); frase = `${quem(q)} se apresentou na rede`; }
    else if (t === 0x8a) { const s = pega('opt', 'Status', 1)[0]; frase = `Aviso do coordenador: ${MODEM[s] || 'código ' + hexDe([s])}`; }
    else { pega('dado', 'Conteúdo'); frase = `Frame do tipo ${hexDe([t || 0])}`; }
    c.push(['chk', 'Checksum', b.slice(-1)]);
    return { campos: c, frase };
  }
  // bloco de amostras: as máscaras dizem quais pinos vieram, e na mesma ordem vêm os valores
  function amostras(b) {
    const dm = (b[1] << 8) | b[2], am = b[3], o = { digitais: {}, analogicas: {} }; let i = 4;
    if (b.length < 4) return null;
    if (dm) { const v = (b[i] << 8) | b[i + 1]; i += 2; for (let k = 0; k < 16; k++) if (dm >> k & 1) o.digitais['DIO' + k] = v >> k & 1; }
    for (let k = 0; k < 8; k++) if (am >> k & 1 && i + 1 < b.length) { o.analogicas[k === 7 ? 'tensao_mv' : 'AD' + k] = (b[i] << 8) | b[i + 1]; i += 2; }
    return o;
  }
  function vizinho(b) {                        // resposta do ND
    const fim = b.indexOf(0, 10); if (fim < 0) return null;
    return { endereco_16: hexDe(b.slice(0, 2)), endereco_64: hexDe(b.slice(2, 10)), nome: ascii(b.slice(10, fim)).trim(), pai: hexDe(b.slice(fim + 1, fim + 3)), tipo: ['Coordenador', 'Roteador', 'End device'][b[fim + 3]] || 'Desconhecido' };
  }
  const TIPOS = { 0x08: 'Comando AT local', 0x09: 'Comando AT local na fila', 0x10: 'Envio de dados', 0x17: 'Comando AT remoto', 0x88: 'Resposta de comando local', 0x8a: 'Aviso do módulo', 0x8b: 'Situação do envio', 0x90: 'Dados recebidos', 0x92: 'Amostra de pinos', 0x95: 'Identificação de nó', 0x97: 'Resposta de comando remoto' };
  function comoJson(f) {
    const b = semEscape(f.hex), a = abrir(f.hex), p = b.slice(3, -1), o = { hora: f.hora, sentido: f.dir === '1' ? 'enviado' : 'recebido', dispositivo: dono(f.hex), resumo: a.frase, inicio: '7E', tamanho: (b[1] << 8) | b[2], tipo: '0x' + hexDe([p[0]]), tipo_nome: TIPOS[p[0]] || 'Outro' };
    const chave = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    a.campos.slice(3, -1).forEach(([, n, v]) => { o[chave(n)] = n === 'Comando' ? ascii(v) : n === 'ID' || n === 'Tentativas' ? v[0] : hexDe(v); });
    if (o.status !== undefined) o.status_texto = p[0] === 0x8a ? MODEM[parseInt(o.status, 16)] || '' : STATUS_AT[parseInt(o.status, 16)] || '';
    const v = a.campos[a.campos.length - 2][2], texto = [...v].every((x) => x >= 0x20 && x < 0x7f) && v.length;
    const am = p[0] === 0x92 ? amostras(p.slice(12)) : o.comando === 'IS' && o.valor ? amostras(bytesDe(o.valor)) : null;
    if (am) o.pinos = am;
    if (o.comando === 'ND' && o.valor) { const n = vizinho(bytesDe(o.valor)); if (n) o.no = n; }
    if (o.dados !== undefined && texto) o.dados_texto = ascii(v);
    if (o.comando === 'NI' && o.valor && texto) o.valor_texto = ascii(v);
    o.checksum = hexDe(b.slice(-1)); o.checksum_ok = (p.reduce((x, y) => x + y, 0) + b[b.length - 1] & 0xff) === 0xff;
    o.frame = f.hex;
    return o;
  }
  const hexEspacado = (h) => bytesDe(h).map((x) => hexDe([x])).join(' ');
  function texto(f, ver) {
    if (ver === 'hex') return hexEspacado(f.hex);
    if (ver === 'json') return JSON.stringify(comoJson(f), null, 2);
    const a = abrir(f.hex); return a.frase + '\n' + a.campos.map(([, n, v]) => `${n}: ${hexDe(v)}`).join('\n');
  }
  function detalhe(f, ver) {
    const nome = `<strong class="dono" ${corDe(f.hex)}>${esc(dono(f.hex))}</strong>`;
    if (ver === 'hex') return `<pre>${nome}  ${esc(texto(f, ver))}</pre>`;
    if (ver !== 'partes') return `<pre>${esc(texto(f, ver))}</pre>`;
    const a = abrir(f.hex), j = comoJson(f), extra = j.pinos ? Object.entries({ ...j.pinos.digitais, ...j.pinos.analogicas }).map(([k, v]) => `<span><b>${k}</b> = ${v}</span>`).join('') : '';
    return `<p>${nome}  ${esc(a.frase)}</p><div class="fr-linha">${blocos(a.campos)}</div>${extra ? `<div class="pinos-lidos">${extra}</div>` : ''}`;
  }
  const blocos = (campos) => campos.map(([k, n, bs]) => `<span class="fr c-${k}" title="${esc(n)}">${bs.length > 1 && bs.length <= 2 && k === 'cmd' && n === 'Comando' ? esc(ascii(bs)) : esc(hexDe(bs))}<small>${esc(n)}</small></span>`).join('');
  function comoTexto(f, fmt) {
    const b = semEscape(f.hex);
    if (fmt === 'hex') return bytesDe(f.hex).map((x) => hexDe([x])).join(' ');
    if (fmt === 'ascii') return ascii(b);
    if (fmt === 'dec') return b.join(' ');
    return abrir(f.hex).frase;
  }
  const passa = (f) => !(F.semAmostras && f.dir === '2' && bytesDe(f.hex)[3] === 0x92);
  function itemFrame(f) {
    const fmt = F.fmt[f.dir], nome = `<strong class="dono" ${corDe(f.hex)}>${esc(dono(f.hex))}</strong>`;
    if (fmt !== 'explicado') return `<div class="quadro"><time>${f.hora}</time><span ${f.dir === '2' ? corDe(f.hex) : ''}>${nome} <span class="mono">${esc(comoTexto(f, fmt))}</span></span></div>`;
    const a = abrir(f.hex);
    return `<div class="quadro"><time>${f.hora}</time><div><p>${nome} ${esc(a.frase)}</p><div class="fr-linha">${blocos(a.campos)}</div></div></div>`;
  }
  const janelaDe = (dir) => $('jan-' + dir);
  function encher(dir) {
    const el = janelaDe(dir); if (!el) return;
    const l = F.frames.filter((f) => f.dir === dir && passa(f)).slice(-200);
    el.innerHTML = l.map(itemFrame).join('') || `<p class="sub">${dir === '1' ? 'O que for enviado aparece aqui.' : 'O que chegar dos XBee aparece aqui.'}</p>`;
    el.scrollTop = el.scrollHeight;
  }
  function chegou(d) {                         // chamado a cada frame, com qualquer tela aberta
    if (d.tpEvento !== '1' && d.tpEvento !== '2') return;
    const f = { dir: d.tpEvento, hora: d.hora.split(' ').pop(), hex: d.texto };
    F.frames.push(f); if (F.frames.length > 1000) F.frames.shift();
    const el = janelaDe(f.dir);
    if (!el || F.pausa || !passa(f)) return;
    if (!el.querySelector('.quadro')) el.textContent = '';
    const fim = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    el.insertAdjacentHTML('beforeend', itemFrame(f)); while (el.childElementCount > 200) el.firstChild.remove();
    if (fim) el.scrollTop = el.scrollHeight;
  }

  // linhas de montagem: [campo, rótulo, classe, tamanho em bytes]
  const MONTA = {
    10: { nome: 'Enviar dados', botao: 'Enviar', partes: [['id', 'ID', 'id', 1], ['e64', 'Destino 64 bits', 'end', 8], ['e16', 'Destino 16 bits', 'end', 2], ['raio', 'Raio', 'opt', 1], ['op', 'Opções', 'opt', 1]], dado: 'Dados' },
    17: { nome: 'Comando AT remoto', botao: 'Remoto', partes: [['id', 'ID', 'id', 1], ['e64', 'Destino 64 bits', 'end', 8], ['e16', 'Destino 16 bits', 'end', 2], ['op', 'Opções', 'opt', 1], ['cmd', 'Comando', 'cmd', 0]], dado: 'Parâmetro' },
    '08': { nome: 'Comando AT local', botao: 'Local', partes: [['id', 'ID', 'id', 1], ['cmd', 'Comando', 'cmd', 0]], dado: 'Parâmetro' },
  };
  function iniciais() {
    if (F.campos) return;
    const e64 = (S.nos[S.no] ? S.no : Object.keys(S.nos)[0] || '000000000000ffff').toUpperCase();
    F.campos = { 10: { id: '01', e64, e16: 'FFFE', raio: '00', op: '00', dado: 'Teste GongoMESH', fmt: 'asc' }, 17: { id: '01', e64, e16: 'FFFE', op: '02', cmd: '%V', dado: '', fmt: 'hex' }, '08': { id: '01', cmd: 'NI', dado: '', fmt: 'hex' } };
  }
  function montar(t) {                         // { hex do conteúdo } ou { erro, campo }
    const c = F.campos[t]; let h = t;
    for (const [k, rot, , n] of MONTA[t].partes) {
      if (k === 'cmd') { if (!/^[\x21-\x7e]{2}$/.test(c.cmd)) return { campo: k, erro: 'O comando tem 2 caracteres.' }; h += hexDe(new TextEncoder().encode(c.cmd.toUpperCase())); continue; }
      const v = c[k].replace(/\s/g, ''); if (!ehHex(v) || v.length > n * 2) return { campo: k, erro: `${rot}: use até ${n * 2} dígitos, de 0 a 9 e A a F.` };
      h += v.padStart(n * 2, '0');
    }
    let d = c.dado;
    if (c.fmt === 'asc') d = hexDe(new TextEncoder().encode(d));
    else { d = d.replace(/\s/g, ''); if (d && !ehHex(d)) return { campo: 'dado', erro: `${MONTA[t].dado}: em HEX, use só 0 a 9 e A a F.` }; if (d.length % 2) d = '0' + d; }
    if (t === '10' && !d) return { campo: 'dado', erro: 'Escreva os dados a enviar.' };
    return { hex: (h + d).toUpperCase() };
  }
  const caixa = (t, k, rot, cls, dica, larg) => `<label class="fr c-${cls}"><input type="text" class="mono" data-fr="${t}" data-campo="${k}" value="${esc(F.campos[t][k])}" style="width:${larg}ch" ${k === 'cmd' ? 'list="lista-at" maxlength="2"' : ''} autocomplete="off" spellcheck="false" ${dica || ''}><small>${rot}</small></label>`;
  function linhaMonta(t) {
    const m = MONTA[t], f = F.campos[t].fmt;
    return `<form class="monta" data-monta="${t}"><h3>${m.nome} <small>frame 0x${t}</small></h3><div class="fr-linha"><span class="fr c-ini">7E<small>Início</small></span><span class="fr c-tam"><span data-tam></span><small>Tamanho</small></span><span class="fr c-tipo">${t}<small>Tipo</small></span>
      ${m.partes.map(([k, rot, cls, n]) => caixa(t, k, rot, cls, '', k === 'cmd' ? 6 : n * 2 + 3)).join('')}
      <label class="fr c-dado largo"><input type="text" class="mono" data-fr="${t}" data-campo="dado" value="${esc(F.campos[t].dado)}" autocomplete="off" spellcheck="false" placeholder="${t === '10' ? '' : 'vazio = ler'}"><small>${m.dado}</small></label>
      <span class="modo mini" role="group" aria-label="Formato do campo ${m.dado}">${['hex', 'asc'].map((x) => `<button type="button" data-fr-fmt="${x}" aria-pressed="${f === x}">${x.toUpperCase()}</button>`).join('')}</span>
      <span class="fr c-chk"><span data-chk></span><small>Checksum</small></span><button class="btn principal" data-enviar>${m.botao}</button></div><p class="sub" data-ajuda role="status"></p></form>`;
  }
  const FMTS = [['explicado', 'Explicado'], ['hex', 'HEX'], ['ascii', 'ASCII'], ['dec', 'Decimal']];
  function telaConsole() {
    iniciais();
    const dest = Object.values(S.nos).map((n) => `<option value="${esc(n.endereco64.toUpperCase())}">${esc(G.nomeNo(n.endereco64))}</option>`).join('');
    const jan = (dir, nome) => `<section class="card janela-fr"><header><h2>${nome}</h2><span class="modo mini" role="group" aria-label="Formato de ${nome}">${FMTS.map(([k, n]) => `<button data-fmt="${k}" data-dir="${dir}" aria-pressed="${F.fmt[dir] === k}">${n}</button>`).join('')}</span></header><div class="frames" id="jan-${dir}" tabindex="0" aria-label="Frames: ${nome}"></div></section>`;
    return `<div class="barra"><label class="campo">Preencher o destino com<select data-destino><option value="">Escolha um XBee</option>${dest}<option value="0000000000000000">Coordenador</option><option value="000000000000FFFF">Todos os nós</option></select></label>
        <button class="btn" data-acao="pesquisar" ${S.pesquisando ? 'disabled' : ''}>${ic('f002')}${S.pesquisando ? 'Pesquisando…' : 'Pesquisar nós'}</button></div>
      <datalist id="lista-at">${Object.values(X.cat).map((c) => `<option value="${esc(c.cmd)}">${esc(c.nome)}</option>`).join('')}</datalist>
      <div class="card montagem">${['10', '17', '08'].map(linhaMonta).join('')}</div>
      <div class="barra janelas-barra"><button class="btn pequeno" data-console="pausa">${F.pausa ? 'Continuar' : 'Pausar'}</button><button class="btn pequeno" data-console="limpar">${ic('f2ed')}Limpar janelas</button><button class="btn pequeno" data-console="salvar">${ic('f0c7')}Salvar em arquivo</button>
        <label class="check"><input type="checkbox" data-sem-amostras ${F.semAmostras ? 'checked' : ''}>Esconder amostras automáticas</label></div>
      <div class="janelas">${jan('1', 'Enviados')}${jan('2', 'Recebidos')}</div>`;
  }
  const valeNoConsole = (t, c) => { const f = F.campos[t], h = f.dado.replace(/\s/g, ''); return f.fmt === 'hex' && h && ['num', 'bits', 'opcoes'].includes(c.tipo) ? (c.opcoes ? c.opcoes[parseInt(h, 16)] : comUnidade(c, norma(h))) : ''; };
  function conferir() {
    $('pagina').querySelectorAll('[data-monta]').forEach((el) => {
      const t = el.dataset.monta, r = montar(t), c = X.cat[(F.campos[t].cmd || '').toUpperCase()], b = r.hex ? bytesDe(r.hex) : [];
      el.querySelector('[data-tam]').textContent = r.hex ? b.length.toString(16).padStart(4, '0').toUpperCase() : '----';
      el.querySelector('[data-chk]').textContent = r.hex ? hexDe([0xff - (b.reduce((x, y) => x + y, 0) & 0xff)]) : '--';
      el.querySelector('[data-enviar]').disabled = !r.hex;
      el.querySelectorAll('[data-campo]').forEach((i) => i.setAttribute('aria-invalid', i.dataset.campo === r.campo));
      const a = el.querySelector('[data-ajuda]'); a.classList.toggle('texto-erro', !!r.erro);
      a.textContent = r.erro || (c ? `${c.nome}: ${c.desc}${['num', 'bits'].includes(c.tipo) ? ` Faixa: ${faixa(c)}.` : ''}${valeNoConsole(t, c) ? ` O que você escreveu vale ${valeNoConsole(t, c)}.` : ''}` : t === '10' ? 'Sai pela porta serial do XBee de destino.' : '');
    });
  }
  async function enviar(t) {
    const r = montar(t); if (!r.hex) return;
    const f = F.campos[t], c = t !== '10' && X.cat[f.cmd.toUpperCase()], grava = f.dado !== '';
    const risco = c && (typeof c.risco === 'string' ? c.risco : c.cmd === 'CB' && /4$/.test(f.dado) ? c.risco[4] : c.rede && grava ? 'Este comando mexe na rede. O XBee pode perder o contato com o gateway.' : '');
    if (risco && !await confirmar(`Enviar ${c.cmd} (${c.nome})?`, risco, 'Enviar')) return;
    if ((await at('frame', { hex: r.hex })).ok && c && (grava || c.tipo === 'acao')) X.vals = {};       // o que estava lido pode ter mudado
  }

  // ---------- eventos ----------
  const pg = $('pagina');
  const irmao = (el, q) => { const n = el.closest('.at-num'); return n && n.querySelector(q); };
  function poe(cmd, h) {                       // valor escolhido por botão ou caixa: atualiza os dois campos
    form()[cmd] = h; const c = X.cat[cmd], hx = pg.querySelector(`[data-at="${CSS.escape(cmd)}"]`), re = irmao(hx, '[data-at-real]');
    hx.value = h; if (re) { re.value = paraReal(c, h); re.placeholder = especial(c, h); }
    atualizar();
  }
  pg.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.atGrupo) { X.grupo = +d.atGrupo; X.busca = ''; G.desenhar(); if (pg.scrollTop > 200) pg.scrollTop = 0; lerSeFaltar(); }
    else if (d.atLer) {
      X.falha[X.no] = false;
      if (await ler(d.atLer === 'tudo' ? todos() : visiveis().filter((c) => legivelPelaTela(c) && !some(c)).map((c) => c.cmd), 'Lendo')) lerSeFaltar();
    } else if (d.atFixo) poe(d.de, d.atFixo);
    else if (d.usb) usbPedir(d.usb, d.porta);
    else if (d.usbLer) lerFicha(d.usbLer);
    else if (d.usbAbrir) { abrirNo(d.usbAbrir); G.desenhar(); lerSeFaltar(); }
    else if ('usbRede' in d) prepararRede();
    else if (d.atPadrao) { form()[d.atPadrao] = String(padrao(X.cat[d.atPadrao])).trim(); G.desenhar(); }
    else if (d.atDesfaz) { delete form()[d.atDesfaz]; G.desenhar(); }
    else if ('atDescartar' in d) { X.form[X.no] = {}; G.desenhar(); }
    else if ('atGravar' in d) gravar();
    else if (d.atAcao) executar(d.atAcao);
    else if (d.atPerfil) perfil(d.atPerfil);
    else if (d.frFmt) {
      const c = F.campos[b.closest('form').dataset.monta]; if (c.fmt === d.frFmt) return;
      if (d.frFmt === 'hex') c.dado = hexDe(new TextEncoder().encode(c.dado));
      else { const h = c.dado.replace(/\s/g, ''); if (ehHex(h) && h.length % 2 === 0) { const t = bytesDe(h); if (t.every((x) => x >= 0x20 && x < 0x7f)) c.dado = ascii(t); else c.dado = ''; } }
      c.fmt = d.frFmt; G.desenhar();
    } else if (d.fmt) { F.fmt[d.dir] = d.fmt; b.parentNode.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); encher(d.dir); }
    else if (d.console === 'pausa') { F.pausa = !F.pausa; b.textContent = F.pausa ? 'Continuar' : 'Pausar'; if (!F.pausa) { encher('1'); encher('2'); } }
    else if (d.console === 'limpar') { F.frames = []; encher('1'); encher('2'); }
    else if (d.console === 'salvar') {
      if (!F.frames.length) return avisar('Ainda não há frames para salvar.');
      baixar('console-gongomesh.txt', F.frames.filter(passa).map((f) => `[${f.hora}] ${f.dir === '1' ? 'Enviado ' : 'Recebido'} ${dono(f.hex)}: ${comoTexto(f, 'hex')}  | ${abrir(f.hex).frase}`).join('\r\n') + '\r\n');
    }
  });
  pg.addEventListener('submit', (e) => { const t = e.target.dataset.monta; if (t) { e.preventDefault(); enviar(t); } });
  pg.addEventListener('input', (e) => {
    const t = e.target, d = t.dataset;
    if (d.atReal) {
      const c = X.cat[d.atReal], h = paraHex(c, t.value), hx = irmao(t, '[data-at]');
      X.cru[c.cmd] = t.value; form()[c.cmd] = h === null ? '!' : h; hx.value = h === null ? '' : h; atualizar();
    } else if (d.at) {
      form()[d.at] = t.value; const re = irmao(t, '[data-at-real]');
      if (re) { re.value = paraReal(X.cat[d.at], t.value); re.placeholder = especial(X.cat[d.at], t.value); }
      atualizar();
    }
    else if ('atBusca' in d) { X.busca = t.value; const p = t.selectionStart; G.desenhar(); const n = pg.querySelector('[data-at-busca]'); n.focus(); n.setSelectionRange(p, p); clearTimeout(X.espera); X.espera = setTimeout(lerSeFaltar, 600); }
    else if (d.fr) { F.campos[d.fr][d.campo] = t.value; conferir(); }
  });
  pg.addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if ('atNo' in d) { abrirNo(t.value); t.blur(); G.desenhar(); lerSeFaltar(); }
    else if (d.atBit) {
      const c = X.cat[d.de], v = valor(c), n = v && ehHex(v) ? BigInt('0x' + v) : 0n, m = 1n << BigInt(d.atBit);
      poe(d.de, (t.checked ? n | m : n & ~m).toString(16).toUpperCase());
    } else if (d.atReal) {                     // ao sair do campo, mostra o valor que o módulo aceita de verdade
      const c = X.cat[d.atReal], h = form()[c.cmd];
      if (h && !erroDe(c, h)) {
        const v = paraReal(c, h), num = (x) => +x.replace(',', '.'), quis = num(t.value);
        t.value = v; t.placeholder = especial(c, h);
        if (v && quis !== num(v) && escala(c).vezes !== 1) avisar(`${c.cmd}: ajustado para ${comUnidade(c, h)}, o valor mais próximo que o XBee aceita.`);
      }
    } else if ('atWr' in d) X.gravar = t.checked;
    else if ('atArquivo' in d) { if (t.files[0]) perfil('ler', t.files[0]); }
    else if ('destino' in d) { if (t.value) { ['10', '17'].forEach((k) => { F.campos[k].e64 = t.value; F.campos[k].e16 = 'FFFE'; }); t.blur(); G.desenhar(); } }
    else if ('semAmostras' in d) { F.semAmostras = t.checked; encher('2'); }
  });
  pg.addEventListener('toggle', (e) => { const k = e.target.dataset.atBits; if (k) X.aberto[k] = e.target.open; else if ('atDobra' in e.target.dataset) X.dobra = e.target.open; }, true);

  return {
    chegou, usb: { ver: vigiarUsb, ficha, botaoLer, ler: lerFicha, procurar: (porta) => usbPedir('testar', porta), item: (porta) => X.usb.find((p) => p.porta === porta) },
    abrirNo, detalhe, texto, hexEspacado, dono, enderecoDe: (h) => enderecoDe(semEscape(h).slice(3, -1)).toLowerCase(), corDe, corCss, valores,
    telas: {
      xbee: { nome: 'Configurar XBee', grupo: 'Configuração', icone: 'f1de', html: telaXBee, ouve: [], pronto: () => { mostrarUsb(); atualizar(); }, aoAbrir: async () => { abrirFixado(); vigiarUsb(); if (await catalogo()) { redesenhar(); lerSeFaltar(); } } },
      console: { nome: 'Console', grupo: 'Configuração', icone: 'f120', html: telaConsole, ouve: [], pronto: () => { conferir(); encher('1'); encher('2'); }, aoAbrir: async () => { if (!X.grupos && await catalogo() && G.tela() === 'console') G.desenhar(); } },
    },
    nos() {
      if (!F.pausa) { encher('1'); encher('2'); }        // o nome recém-descoberto vale para os frames já listados
      // nós novos entram nas listas sem apagar o que está sendo digitado
      const s = pg.querySelector('[data-at-no]'); if (s && document.activeElement !== s) s.innerHTML = opcoesNos(X.no);
      const b = pg.querySelector('.barra [data-acao=pesquisar]'); if ((s || G.tela() === 'console') && b && !S.pesquisando && b.disabled) G.desenhar();
    },
  };
};
