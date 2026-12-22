"""Painel web do gateway (stdlib) + API JSON. Escapa todo HTML e exige login quando há usuário e senha na configuração."""
import html
import json
import mimetypes
import os
import queue
import threading
import urllib.parse
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import __version__
from . import beesp
from . import config as C
from . import provision
from .acesso import COOKIE, Acesso

esc = html.escape
LOGO = os.path.join(C.BASE, "logo.png")
DASHBOARD_DIR = os.path.join(C.BASE, "dashboard")
# o que a tela de login precisa antes de alguém entrar; todo o resto exige sessão
PUBLICOS = {"/login.html", "/app/controllers/autenticacao.js", "/painel/painel.css", "/painel/logo.png",
            "/painel/icone.png", "/painel/inter.woff2", "/painel/fa-solid-900.woff2"}

CSS = """
:root{--bg:#0a0c10;--p:#12161f;--p2:#181e2a;--b:#232c3d;--g:#00c853;--gd:#009624;--y:#4fc3f7;--t:#e6edf3;--m:#8b949e}
*{box-sizing:border-box}body{margin:0;font-family:'Segoe UI',Roboto,Arial,sans-serif;background:var(--bg);color:var(--t)}
.top{display:flex;align-items:center;justify-content:space-between;padding:12px 24px;background:#07090d;border-bottom:1px solid var(--b);flex-wrap:wrap;gap:10px}
.top h1{font-size:18px;margin:0}.top h1 span{color:var(--g)}.top img{height:34px;margin-right:12px;vertical-align:middle}
.wrap{max-width:1200px;margin:22px auto;padding:0 16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:900px){.grid{grid-template-columns:1fr}}
.card{background:var(--p);border:1px solid var(--b);border-radius:12px;padding:16px;margin-bottom:16px}
.card h2{margin:0 0 12px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:var(--y)}
label{display:block;margin-top:10px;font-size:12px;color:var(--m);font-weight:600}
input,select{width:100%;padding:9px 10px;margin-top:4px;background:var(--p2);color:var(--t);border:1px solid var(--b);border-radius:8px}
button{background:linear-gradient(135deg,var(--g),var(--gd));color:#03130a;border:0;padding:9px 14px;margin-top:12px;border-radius:8px;font-weight:800;cursor:pointer}
button.s{background:var(--p2);color:var(--t);border:1px solid var(--b)}button.d{background:#b71c1c;color:#fff}button.y{background:var(--y);color:#1a1200}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--b)}
th{color:var(--m);font-size:11px;text-transform:uppercase}code{color:#9fe8b7}
.pill{padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700}.on{background:rgba(0,200,83,.18);color:var(--g)}.off{background:rgba(255,82,82,.18);color:#ff5252}
.kv{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13px}.kv b{color:var(--m);font-weight:600}
pre{background:#05070a;border:1px solid var(--b);border-radius:8px;padding:12px;overflow:auto;max-height:240px;font-size:12px;color:#9fe8b7}
.row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.warn{color:var(--y)}.err{color:#ff5252}.ok{color:var(--g)}
form.inline{display:inline}
"""


def _find_ignorecase(root: str, rel: str):
    """Resolve `rel` dentro de `root` sem diferenciar maiúsculas/minúsculas (Linux x Windows)."""
    cur = root
    for part in rel.replace("\\", "/").split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            return None
        try:
            names = os.listdir(cur)
        except OSError:
            return None
        match = next((n for n in names if n.lower() == part.lower()), None)
        if match is None:
            return None
        cur = os.path.join(cur, match)
    cur = os.path.realpath(cur)
    return cur if (cur == root or cur.startswith(root + os.sep)) else None


def mask(tok: str) -> str:
    return (tok[:10] + "…" + tok[-4:]) if tok and len(tok) > 16 else ("(vazio)" if not tok else "***")


# Atualiza a página sozinha, mas nunca enquanto alguém preenche um formulário ou lê o resultado de uma ação.
AUTO_REFRESH = """<script>
let editando = location.pathname !== "/admin" || location.search.includes("adopt");
document.addEventListener("input", () => { editando = true; });
setInterval(() => { if (!editando) location.reload(); }, 15000);
</script>"""


SAIR = ('<form class="inline" method="POST" action="/sair"><button class="s" style="margin:0 0 0 14px;padding:5px 12px">'
        'Sair</button></form>')


def page(gw, body: str, msg: str = "") -> str:
    logo = '<img src="/logo.png" alt="">' if os.path.exists(LOGO) else ""
    return f"""<!DOCTYPE html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>GongoMESH Gateway</title><style>{CSS}</style></head><body>
<div class="top"><div>{logo}<h1 style="display:inline">GongoMESH <span>Zigbee Gateway</span> <small style="color:var(--m)">v{__version__}</small></h1></div>
<div><a href="/home.html" style="color:var(--g);margin-right:14px">← Dashboard</a><span class="pill on">PAN {esc(gw.cfg['pan_id'])} • CH {esc(str(gw.cfg['channel']))}</span>{SAIR if gw.cfg.get('web_user') else ''}</div></div>
<div class="wrap">{('<div class="card">' + msg + '</div>') if msg else ''}{body}</div>{AUTO_REFRESH}</body></html>"""


def render_home(gw, msg: str = "", adopt: str = "") -> str:
    st = gw.status()
    devs = C.load_devices()
    s, o = st["serial"], st["sirineo"]
    serial_pill = '<span class="pill on">conectada</span>' if s["conectada"] else '<span class="pill off">desconectada</span>'
    rows = ""
    for i, d in enumerate(devs):
        lr = gw.last_reading.get(d["ieee"], {})
        vals = " ".join(f"{k}={esc(str(lr[k]))}" for k in ("temperature", "humidity", "battery_pct", "button", "texto") if k in lr) or "—"
        pill = '<span class="pill on">ativo</span>' if d["ativo"] else '<span class="pill off">inativo</span>'
        rows += (f"<tr><td><code>{esc(d['ieee'])}</code></td><td>{esc(d['nome'])}</td><td>{esc(d['tipo'])}</td>"
                 f"<td>{vals}<br><small style='color:var(--m)'>{esc(lr.get('ts', ''))}</small></td><td>{pill}</td>"
                 f"<td><form class='inline' method='POST' action='/device_delete'><input type='hidden' name='idx' value='{i}'>"
                 f"<button class='d' style='margin:0;padding:5px 9px'>Excluir</button></form></td></tr>")
    rows = rows or "<tr><td colspan=6>Nenhum dispositivo cadastrado.</td></tr>"
    disc = ""
    for d in list(gw.discovered.values()):
        disc += (f"<tr><td><code>{esc(d['ieee'])}</code></td><td>{esc(d['nome'])}</td><td>{esc(d['visto'])}</td>"
                 f"<td><form class='inline' method='GET' action='/admin'><button class='s' style='margin:0;padding:5px 9px' "
                 f"name='adopt' value='{esc(d['ieee'])}'>Cadastrar</button></form></td></tr>")
    disc = disc or "<tr><td colspan=4>Nenhum nó novo visto. Use “Descobrir nós”.</td></tr>"
    ev = "\n".join(f"{e['ts']} [{e['level']}] {esc(e['msg'])}" for e in list(gw.events)[:40])
    cfg = gw.cfg
    adopt = esc(adopt)
    body = f"""
<div class="grid">
 <div class="card"><h2>Status</h2><div class="kv">
  <b>Serial</b><span>{serial_pill} {esc(s['porta'])} — frames: {s['frames_rx']}</span>
  <b>Erro serial</b><span class="err">{esc(s['erro'] or '—')}</span>
  <b>Fila SiriNEO</b><span>{o['pendentes']} pendente(s) • ok {o['enviados_ok']} • falhas {o['falhas']} • descartados {o['descartados']}</span>
  <b>Último HTTP</b><span>{esc(str(o['ultimo_http']))} {esc(o['erro'])}</span>
  <b>Token gateway</b><span><code>{esc(mask(cfg['token']))}</code></span>
  <b>Uptime</b><span>{st['uptime_s']//3600}h {(st['uptime_s']//60)%60}min</span></div>
  <form method="POST" action="/action"><div class="row">
   <button name="a" value="info" class="s">Status do XBee</button><button name="a" value="discover" class="s">Descobrir nós (ND)</button>
   <button name="a" value="apply" class="y">Aplicar PAN/Nome</button><button name="a" value="heartbeat">Enviar heartbeat</button></div>
   <button name="a" value="enable_api" class="s">Colocar coordenador em modo API (AP=1)</button></form></div>
 <div class="card"><h2>Configuração</h2><form method="POST" action="/save">
  <div class="row"><div><label>Gateway ID</label><input name="gateway_id" value="{esc(cfg['gateway_id'])}"></div>
  <div><label>Nome do coordenador (alfanum., ≤20)</label><input name="nome_no" value="{esc(cfg['nome_no'])}"></div></div>
  <div class="row"><div><label>PAN ID (hex)</label><input name="pan_id" value="{esc(cfg['pan_id'])}"></div>
  <div><label>Canal (informativo)</label><input name="channel" value="{esc(str(cfg['channel']))}"></div></div>
  <label>Token do gateway (deixe vazio para manter)</label><input name="token" placeholder="{esc(mask(cfg['token']))}">
  <label>URL SiriNEO</label><input name="sirineo_url" value="{esc(cfg['sirineo_url'])}">
  <div class="row"><div><label>Porta serial</label><input name="serial_port" value="{esc(cfg['serial_port'])}"></div>
  <div><label>Baudrate</label><select name="baudrate">{''.join(f'<option {"selected" if cfg["baudrate"]==b else ""}>{b}</option>' for b in (9600,57600,115200))}</select></div></div>
  <button>Salvar</button> <small class="warn">Porta/baud/modo: reinicie o serviço para aplicar.</small></form></div>
</div>
<div class="card"><h2>Dispositivos ({len(devs)})</h2><table><tr><th>IEEE</th><th>Nome</th><th>Tipo</th><th>Última leitura</th><th>Status</th><th></th></tr>{rows}</table></div>
<div class="grid">
 <div class="card"><h2>Cadastrar dispositivo</h2><form method="POST" action="/device_add">
  <label>IEEE (64 bits)</label><input name="ieee" required value="{adopt}" placeholder="0013A2004058 1A1E">
  <div class="row"><div><label>Nome</label><input name="nome" required></div>
  <div><label>Tipo</label><select name="tipo"><option value="temperature">Temperatura/Umidade</option><option value="button">Botão</option><option value="sensor">Sensor</option><option value="actuator">Atuador</option></select></div></div>
  <label>Token do dispositivo (sneo_dev_…)</label><input name="token" required>
  <div class="row"><div><label>Canal ADC temperatura</label><input name="adc_temp" value="AD3"></div><div><label>Canal ADC umidade (vazio = sem sensor)</label><input name="adc_hum" value=""></div></div>
  <label>Intervalo mínimo entre envios (s, 0 = todos)</label><input name="min_interval_s" value="0">
  <button>Adicionar</button></form></div>
 <div class="card"><h2>Nós descobertos (não cadastrados)</h2><table><tr><th>IEEE</th><th>Nome</th><th>Visto</th><th></th></tr>{disc}</table></div>
</div>
<div class="card"><h2>Eventos</h2><pre>{ev or 'sem eventos'}</pre></div>"""
    return page(gw, body, msg)


class Handler(BaseHTTPRequestHandler):
    gw = None  # definidos em serve()
    acesso = None

    # ---- util ----
    def _codigo(self) -> str:
        try:
            m = SimpleCookie(self.headers.get("Cookie", "")).get(COOKIE)
        except CookieError:
            m = None
        return m.value if m else ""

    def _authorized(self) -> bool:
        return self.acesso.valida(self._codigo())

    def _send(self, code, body, ctype="text/html; charset=utf-8", headers=None):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        for k, v in {"Cache-Control": "no-store", **(headers or {})}.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _deny(self):
        """Sem sessão: página vai para a tela de login; dados respondem 401 (sem abrir a janela do navegador)."""
        caminho = urllib.parse.urlparse(self.path).path
        if caminho in ("/", "/admin") or caminho.lower().endswith(".html"):
            volta = urllib.parse.quote(self.path if self.command == "GET" else "/admin", safe="")
            return self._send(303, "", headers={"Location": f"/login.html?volta={volta}"})
        if self.command == "POST" and caminho in ("/save", "/device_add", "/device_delete", "/action"):
            return self._send(303, "", headers={"Location": "/login.html?volta=%2Fadmin"})
        self._json(401, {"ok": False, "erro": "Sua sessão terminou. Entre de novo."})

    def _entrar(self, raw_body: str):
        if "application/json" not in self.headers.get("Content-Type", ""):
            return self._json(415, {"ok": False, "erro": "Envie JSON."})
        ip = self.client_address[0]
        espera = self.acesso.espera(ip)
        if espera:
            return self._json(429, {"ok": False, "erro": f"Muitas tentativas. Espere {espera} segundos e tente de novo."})
        try:
            d = json.loads(raw_body or "{}")
            res = self.acesso.entrar(str(d["usuario"]), str(d["senha"]), d.get("lembrar") is True, ip)
        except (KeyError, TypeError, ValueError):
            return self._json(400, {"ok": False, "erro": "Pedido inválido."})
        if not res:
            return self._json(401, {"ok": False, "erro": "Usuário ou senha incorretos."})
        codigo, dura = res
        validade = f"; Max-Age={dura}" if d.get("lembrar") is True else ""
        self._send(200, '{"ok": true}', "application/json",
                   {"Set-Cookie": f"{COOKIE}={codigo}; Path=/; HttpOnly; SameSite=Lax{validade}"})

    def _sair(self):
        self.acesso.sair(self._codigo())
        self._send(303, "", headers={"Location": "/login.html",
                                     "Set-Cookie": f"{COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"})

    def _json(self, code, obj):
        self._send(code, json.dumps(obj, ensure_ascii=False), "application/json")

    def _node_api(self, raw_body: str):
        """POST /api/no/<ação>: comandos da tela para um nó. Exige JSON (um formulário de outro site não consegue)."""
        if "application/json" not in self.headers.get("Content-Type", ""):
            return self._json(415, {"ok": False, "erro": "Envie JSON."})
        try:
            d = json.loads(raw_body or "{}")
            ieee = str(d["no"]).lower()
            if len(ieee) != 16 or any(c not in "0123456789abcdef" for c in ieee):
                raise beesp.ErroNo("Endereço do nó inválido.")
            cfg = self.gw.bridge.config
            acao = self.path.rsplit("/", 1)[-1]
            if acao == "ler":
                res = {"config": cfg.ler(ieee)}
            elif acao == "configurar":
                res = cfg.configurar(ieee, d)
            elif acao == "saida":
                res = cfg.saida(ieee, d.get("pino"), d.get("ligar") is True)
            elif acao == "pwm":
                res = cfg.pwm(ieee, d.get("pino"), d.get("pct"))
            elif acao == "amostrar":
                res = cfg.amostrar(ieee)
            else:
                return self._json(404, {"ok": False, "erro": "Ação desconhecida."})
            return self._json(200, {"ok": True, **res})
        except (beesp.ErroNo, ConnectionError) as e:
            return self._json(200, {"ok": False, "erro": str(e)})
        except (KeyError, TypeError, ValueError, AttributeError):
            return self._json(400, {"ok": False, "erro": "Pedido inválido."})

    def _redirect(self):
        self._send(303, "", headers={"Location": "/admin"})

    # ---- GET ----
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path in PUBLICOS:
            return self._static(u.path)
        if u.path == "/api/acesso":
            return self._json(200, {"dentro": self._authorized(), "versao": __version__})
        if not self._authorized():
            return self._deny()
        gw = self.gw
        q = urllib.parse.parse_qs(u.query)
        if u.path == "/logo.png" and os.path.exists(LOGO):
            return self._send(200, open(LOGO, "rb").read(), "image/png")
        if u.path == "/api/status":
            return self._send(200, json.dumps({**gw.status(), "leituras": gw.last_reading,
                                               "descobertos": list(gw.discovered.values())}, ensure_ascii=False),
                              "application/json")
        if u.path == "/api/devices":
            devs = [{**d, "token": mask(d["token"])} for d in C.load_devices()]
            return self._send(200, json.dumps(devs, ensure_ascii=False), "application/json")
        if u.path == "/api/painel":
            cadastrados = [d["ieee"].lower() for d in C.load_devices()]
            return self._json(200, {**gw.bridge.estado(), "pinos": beesp.PINOS, "cadastrados": cadastrados,
                                    "versao": __version__, "coordenador": gw.cfg["nome_no"], "pan_id": gw.cfg["pan_id"],
                                    "demo": gw.demo, "login": self.acesso.exigido(), "status": gw.status()})
        if u.path == "/healthz":
            ok = gw.link.connected
            return self._send(200 if ok else 503, "ok" if ok else "serial desconectada", "text/plain")
        if u.path == "/portas":   # o Dashboard lista as portas daqui; o gateway só tem a sua
            return self._send(200, json.dumps({"portas": [gw.cfg["serial_port"]]}), "application/json")
        if u.path == "/events":
            return self._sse()
        if u.path == "/admin":
            adopt = C.normalize_ieee(q["adopt"][0]) if "adopt" in q else ""
            return self._send(200, render_home(gw, adopt=adopt))
        return self._static(u.path)

    # ---- Dashboard: arquivos estáticos e eventos em tempo real ----
    def _static(self, url_path: str):
        root = os.path.realpath(self.gw.cfg.get("dashboard_dir") or DASHBOARD_DIR)
        rel = urllib.parse.unquote(url_path).lstrip("/") or "index.html"
        full = os.path.realpath(os.path.join(root, rel))
        if not os.path.isfile(full):
            full = _find_ignorecase(root, rel) or full   # o Dashboard foi feito no Windows: logo.png == logo.PNG
        if not (full == root or full.startswith(root + os.sep)) or not os.path.isfile(full):
            return self._send(404, "Não encontrado", "text/plain; charset=utf-8")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        with open(full, "rb") as f:
            self._send(200, f.read(), ctype, {"Cache-Control": "no-cache"})

    def _sse(self):
        hub = self.gw.bridge.hub
        q = hub.subscribe()
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            self.wfile.write(b"retry: 3000\n\n")
            while True:
                try:
                    event, data = q.get(timeout=15)
                    payload = json.dumps({"e": event, "d": data}, ensure_ascii=False)
                    self.wfile.write(f"data: {payload}\n\n".encode("utf-8"))
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")   # mantém a conexão viva e detecta cliente que saiu
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            hub.unsubscribe(q)

    # ---- POST ----
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0) or 0)
        raw_body = self.rfile.read(min(n, 65536)).decode("utf-8", "replace")
        if self.path == "/api/entrar":
            return self._entrar(raw_body)
        if self.path == "/sair":
            return self._sair()
        if not self._authorized():
            return self._deny()
        gw = self.gw
        if self.path.startswith("/api/no/"):
            return self._node_api(raw_body)
        if self.path == "/socket/emit":
            try:
                msg = json.loads(raw_body or "{}")
                res = gw.bridge.handle(str(msg.get("event", "")), msg.get("data"))
            except Exception as e:
                res = {"ok": False, "erro": str(e)}
            return self._send(200, json.dumps(res), "application/json")
        p = {k: v[0] for k, v in urllib.parse.parse_qs(raw_body).items()}
        try:
            if self.path == "/save":
                cfg = C.load_config()
                for k in ("gateway_id", "nome_no", "pan_id", "channel", "sirineo_url", "serial_port"):
                    if p.get(k, "").strip():
                        cfg[k] = p[k].strip()
                if p.get("token", "").strip():
                    cfg["token"] = p["token"].strip()
                if p.get("baudrate"):
                    cfg["baudrate"] = int(p["baudrate"])
                provision.validate_name(cfg["nome_no"])
                provision.validate_pan(cfg["pan_id"])
                C.save_config(cfg)
                gw.reload_config()
                return self._send(200, render_home(gw, "<span class='ok'>Configuração salva.</span>"))

            if self.path == "/device_add":
                devs = C.load_devices()
                ieee = C.normalize_ieee(p.get("ieee", ""))
                if len(ieee) != 16:
                    raise ValueError("IEEE inválido (16 dígitos hex).")
                if C.find_device(devs, ieee):
                    raise ValueError("Dispositivo já cadastrado.")
                dev = {**C.DEFAULT_DEVICE, "ieee": ieee, "nome": p.get("nome", "").strip(),
                       "tipo": p.get("tipo", "sensor"), "token": p.get("token", "").strip(), "ativo": True,
                       "adc_temp": p.get("adc_temp", "AD3").strip().upper(),
                       "adc_hum": p.get("adc_hum", "").strip().upper(),
                       "min_interval_s": float(p.get("min_interval_s", 0) or 0)}
                lido = gw.bridge.config.configs.get(ieee.lower())
                if lido:
                    dev["vref_mv"] = lido["vref_mv"]
                devs.append(dev)
                C.save_devices(devs)
                gw.discovered.pop(ieee, None)
                return self._send(200, render_home(gw, "<span class='ok'>Dispositivo cadastrado.</span>"))

            if self.path == "/device_delete":
                devs = C.load_devices()
                i = int(p.get("idx", -1))
                if 0 <= i < len(devs):
                    devs.pop(i)
                    C.save_devices(devs)
                return self._redirect()

            if self.path == "/action":
                a = p.get("a", "")
                if a == "heartbeat":
                    gw.send_heartbeat()
                    res = {"ok": True, "msg": "heartbeat enfileirado"}
                elif a == "enable_api":
                    gw.link.stop()  # libera a porta para o modo comando
                    try:
                        res = provision.enable_api_mode(gw.cfg["serial_port"], gw.cfg["baudrate"], 2 if gw.cfg["api_escaped"] else 1)
                    finally:
                        gw.link.start()
                elif not gw.link.connected:
                    res = {"ok": False, "erro": "Serial desconectada."}
                elif a == "info":
                    res = gw.link.info()
                elif a == "discover":
                    nodes = gw.link.discover_nodes()
                    for nd in nodes:
                        gw._seen(nd["ieee"], nd["nome"])
                    res = {"nos": nodes}
                elif a == "apply":
                    res = provision.apply_network(gw.link, gw.cfg)
                else:
                    res = {"erro": "ação desconhecida"}
                return self._send(200, render_home(gw, f"<h2>{esc(a)}</h2><pre>{esc(json.dumps(res, indent=2, ensure_ascii=False))}</pre>"))
        except Exception as e:
            return self._send(200, render_home(gw, f"<span class='err'>Erro: {esc(str(e))}</span>"))
        self._send(404, "Not found")

    def log_message(self, *a):
        pass


def serve(gw) -> ThreadingHTTPServer:
    Handler.gw = gw
    Handler.acesso = Acesso(lambda: gw.cfg)
    srv = ThreadingHTTPServer((gw.cfg["web_host"], gw.cfg["web_port"]), Handler)
    threading.Thread(target=srv.serve_forever, name="web", daemon=True).start()
    return srv
