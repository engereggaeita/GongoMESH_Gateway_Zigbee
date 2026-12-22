/* Tela de login: quem confere usuário e senha é o gateway (POST /api/entrar), que devolve a sessão em um cookie. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let tema = null;
  try { tema = localStorage.getItem('gm-tema'); } catch (e) { /* sem armazenamento: fica o preto */ }
  if (tema === 'gray' || tema === 'light') document.body.className = tema + '-theme';

  // volta para a página pedida antes do login, desde que seja deste gateway
  function destino() {
    try {
      const u = new URL(new URLSearchParams(location.search).get('volta') || '/', location.origin);
      if (u.origin === location.origin && !['/', '/index.html', '/login.html'].includes(u.pathname)) return u.pathname + u.search + location.hash;
    } catch (e) { /* endereço inválido */ }
    return '/home.html' + location.hash;
  }
  function erro(texto) { $('erro').textContent = texto; $('erro').hidden = !texto; }

  fetch('/api/acesso').then((r) => r.json()).then((r) => {
    if (r.dentro) location.replace(destino());
    $('versao').textContent = 'v' + r.versao + ' |';
  }).catch(() => erro('O gateway não respondeu. Confira se ele está ligado e na rede.'));

  $('ver').onchange = (e) => { $('senha').type = e.target.checked ? 'text' : 'password'; };
  $('form').onsubmit = async (ev) => {
    ev.preventDefault();
    erro(''); $('entrar').disabled = true; $('entrar').textContent = 'Entrando…';
    let r;
    try {
      const resp = await fetch('/api/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: $('usuario').value.trim(), senha: $('senha').value, lembrar: $('lembrar').checked }) });
      r = await resp.json();
    } catch (e) { r = { ok: false, erro: 'O gateway não respondeu. Confira se ele está ligado e na rede.' }; }
    if (r.ok) { try { sessionStorage.removeItem('gm-splash'); } catch (e) { /* sem armazenamento */ } location.replace(destino()); return; }
    erro(r.erro); $('entrar').disabled = false; $('entrar').textContent = 'Entrar';
    $('senha').focus(); $('senha').select();
  };
})();
