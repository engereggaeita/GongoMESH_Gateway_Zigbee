"""Servidor web do gateway (stdlib): telas, eventos em tempo real e API JSON.

Exige login quando há usuário e senha na configuração.
"""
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
from . import samba
from . import comandos_at
from . import config as C
from . import provision
from .acesso import COOKIE, Acesso
from .nomes import CADASTRO

LOGO = os.path.join(C.BASE, "logo.png")
DASHBOARD_DIR = os.path.join(C.BASE, "dashboard")
CAMPOS = ("gateway_id", "nome_no", "pan_id", "channel", "sirineo_url")   # editáveis na Administração
# o que a tela de login precisa antes de alguém entrar; todo o resto exige sessão
PUBLICOS = {"/login.html", "/app/controllers/autenticacao.js", "/painel/painel.css", "/painel/logo.png",
            "/painel/icone.png", "/painel/inter.woff2", "/painel/fa-solid-900.woff2"}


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


def portas(gw) -> list:
    """Portas seriais que existem agora, mais a que está em uso. /dev/serial0 é um apelido: a porta real dele não se repete."""
    achadas = [gw.cfg["serial_port"]]
    if gw.demo:
        achadas += [a["porta"] for a in gw.usb.varrer()]
    else:
        achadas += [p for p in ("/dev/serial0",) if os.path.exists(p)]     # XBee nos pinos do Raspberry
        try:
            from serial.tools import list_ports
            achadas += sorted(p.device for p in list_ports.comports())
        except ImportError:
            pass
    reais = {}
    for p in achadas:
        reais.setdefault(os.path.realpath(p), p)
    return list(reais.values())


def situacao(gw) -> dict:
    """Estado do gateway com as portas; `usb` dá o nome de cada adaptador."""
    return {**gw.status(), "portas": portas(gw), "usb": {a["porta"]: a["nome"] for a in gw.usb.varrer()}}


def dados_admin(gw) -> dict:
    """Tudo que a tela Administração mostra. Os tokens saem mascarados."""
    cfg = gw.cfg
    return {"status": gw.status(),
            "config": {**{k: cfg[k] for k in (*CAMPOS, "comandos_ativo", "comandos_intervalo_s", "telemetria_v11")}, "token": mask(cfg["token"])},
            "dispositivos": [{"ieee": d["ieee"], "nome": d["nome"], "tipo": d["tipo"], "ativo": d["ativo"],
                              "leitura": gw.last_reading.get(d["ieee"], {})} for d in C.load_devices()],
            "nomes": gw.bridge.nomes.todos(),
            "descobertos": list(gw.discovered.values()), "eventos": list(gw.events)[:40]}


def salvar_config(gw, d: dict) -> None:
    cfg = C.load_config()
    for k in CAMPOS + ("token",):                  # campo vazio mantém o que já estava
        if str(d.get(k) or "").strip():
            cfg[k] = str(d[k]).strip()
    if "comandos_ativo" in d:
        cfg["comandos_ativo"] = str(d["comandos_ativo"]) == "1"
    if "telemetria_v11" in d:                      # desligado, todos os nós ou o endereço de um nó de teste
        v = str(d["telemetria_v11"])
        cfg["telemetria_v11"] = v == "1" if v in ("", "0", "1") else C.normalize_ieee(v)
    if str(d.get("comandos_intervalo_s") or "").strip():
        try:
            cfg["comandos_intervalo_s"] = int(str(d["comandos_intervalo_s"]))
        except ValueError:
            cfg["comandos_intervalo_s"] = 0
        if not 1 <= cfg["comandos_intervalo_s"] <= 3600:
            raise ValueError("O intervalo entre consultas deve ser um número inteiro de 1 a 3600 segundos.")
    provision.validate_name(cfg["nome_no"])
    provision.validate_pan(cfg["pan_id"])
    C.save_config(cfg)
    gw.reload_config()


def cadastrar(gw, d: dict) -> None:
    def texto(k, padrao=""):
        return str(d.get(k, padrao) or "").strip()

    devs = C.load_devices()
    ieee = C.normalize_ieee(texto("ieee"))
    if len(ieee) != 16 or not int(ieee, 16):
        raise ValueError("Endereço inválido. Use os 16 dígitos do endereço de 64 bits do nó.")
    if C.find_device(devs, ieee):
        raise ValueError("Este dispositivo já está cadastrado.")
    if not texto("nome") or not texto("token"):
        raise ValueError("Preencha o nome e o token do dispositivo.")
    try:
        intervalo = float(texto("min_interval_s", "0").replace(",", ".") or 0)
    except ValueError:
        raise ValueError("O intervalo mínimo deve ser um número de segundos.") from None
    dev = {**C.DEFAULT_DEVICE, "ieee": ieee, "nome": texto("nome"), "tipo": texto("tipo", "sensor"), "token": texto("token"),
           "ativo": True, "adc_temp": texto("adc_temp", "AD3").upper(), "adc_hum": texto("adc_hum").upper(),
           "min_interval_s": intervalo}
    ref = gw.bridge.config.referencia(ieee)
    if ref:
        dev["vref_mv"] = ref
    C.save_devices(devs + [dev])
    gw.bridge.nomear(ieee, dev["nome"], CADASTRO)
    gw.discovered.pop(ieee, None)


def executar(gw, acao: str) -> dict:
    """Botões de manutenção do coordenador."""
    if acao == "heartbeat":
        if not gw.cfg["token"] or gw.cfg["token"].startswith("COLE_AQUI"):
            raise ValueError("Cole primeiro o token do gateway (sneo_gw_...) em Configuração.")
        gw.send_heartbeat()
        return {"ok": True}
    if acao == "enable_api":
        gw.link.stop()  # libera a porta para o modo comando
        try:
            return provision.enable_api_mode(gw.cfg["serial_port"], gw.cfg["baudrate"], 2 if gw.cfg["api_escaped"] else 1)
        finally:
            gw.link.start()
            gw.primeiro_contato()
    if not gw.link.connected:
        raise ValueError("O XBee do gateway está desconectado. Confira o módulo e a porta serial.")
    if acao == "reiniciar_radio":
        return gw.reiniciar_radio()
    if acao == "info":
        gw.identificar()
        return {"ok": True, "info": gw.xbee or {}}
    if acao == "discover":
        return {"ok": True, "nos": len(gw.link.discover_nodes(on_node=gw.bridge.achou))}
    if acao == "apply":
        res = provision.apply_network(gw.link, gw.cfg)
        gw.identificar()
        return res
    raise ValueError("Ação desconhecida.")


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
            volta = urllib.parse.quote(self.path, safe="")
            return self._send(303, "", headers={"Location": f"/login.html?volta={volta}"})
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
        """POST /api/no/<ação>, /api/at/<ação> e /api/usb/<ação>: comandos da tela para um XBee. Exige JSON (um formulário de outro site não consegue)."""
        if "application/json" not in self.headers.get("Content-Type", ""):
            return self._json(415, {"ok": False, "erro": "Envie JSON."})
        try:
            d = json.loads(raw_body or "{}")
            if self.path == "/api/at/frame":
                return self._json(200, {"ok": True, **self.gw.bridge.at.frame(d["hex"])})
            if self.path in ("/api/usb/testar", "/api/usb/soltar"):
                usb = self.gw.usb
                (usb.testar if self.path.endswith("testar") else usb.soltar)(str(d["porta"]))
                return self._json(200, {"ok": True, "portas": usb.lista()})
            ieee = str(d["no"]).lower()
            if self.path == "/api/usb/ler":
                self.gw.usb.ler_ficha(ieee)
                return self._json(200, {"ok": True, "portas": self.gw.usb.lista()})
            if self.path.startswith("/api/at/") and ieee == comandos_at.LOCAL:
                pass
            elif self.path.startswith("/api/at/") and comandos_at.eh_usb(ieee):
                self.gw.usb.aberto(ieee)
            elif len(ieee) != 16 or any(c not in "0123456789abcdef" for c in ieee):
                raise beesp.ErroNo("Endereço do nó inválido.")
            cfg = self.gw.bridge.config
            acao = self.path.rsplit("/", 1)[-1]
            if self.path.startswith("/api/at/"):
                at = self.gw.bridge.at
                if acao == "ler":
                    res = at.ler(ieee, d.get("cmds"))
                elif acao == "gravar":
                    res = at.gravar(ieee, d.get("valores"), d.get("gravar") is True)
                elif acao == "executar":
                    res = at.executar(ieee, str(d.get("cmd")), d.get("param"))
                else:
                    return self._json(404, {"ok": False, "erro": "Ação desconhecida."})
            elif acao == "ler":
                res = {"config": cfg.ler(ieee)}
            elif acao == "configurar":
                res = cfg.configurar(ieee, d)
            elif acao == "saida":
                res = cfg.saida(ieee, d.get("pino"), d.get("ligar") is True)
            elif acao == "pwm":
                res = cfg.pwm(ieee, d.get("pino"), d.get("pct"))
            elif acao == "sinal":
                res = cfg.sinal(ieee)
            elif acao.startswith("samba-"):
                sb = self.gw.bridge.samba
                if acao == "samba-ler":
                    res = {"placa": sb.ler(ieee)}
                elif acao == "samba-preparar":
                    res = {"placa": sb.preparar(ieee, d.get("nivel"))}
                elif acao == "samba-soltar":
                    sb.soltar(ieee)
                    res = {"placa": None}
                elif acao == "samba-nome":
                    res = {"placa": sb.nomear(ieee, d.get("rele"), d.get("nome"))}
                elif acao == "samba-rele" and isinstance(d.get("ligar"), bool):
                    res = {"placa": sb.rele(ieee, d.get("rele"), d["ligar"])}
                elif acao == "samba-todos" and isinstance(d.get("ligar"), bool):
                    res = {"placa": sb.todos(ieee, d["ligar"])}
                else:
                    return self._json(400, {"ok": False, "erro": "Pedido inválido."})
            elif acao == "amostrar":
                res = cfg.amostrar(ieee)
            else:
                return self._json(404, {"ok": False, "erro": "Ação desconhecida."})
            return self._json(200, {"ok": True, **res})
        except (beesp.ErroNo, ConnectionError) as e:
            return self._json(200, {"ok": False, "erro": str(e)})
        except (KeyError, TypeError, ValueError, AttributeError):
            return self._json(400, {"ok": False, "erro": "Pedido inválido."})

    def _admin_api(self, raw_body: str):
        """POST /api/admin/<ação>. Exige JSON, como /api/no."""
        if "application/json" not in self.headers.get("Content-Type", ""):
            return self._json(415, {"ok": False, "erro": "Envie JSON."})
        gw, acao = self.gw, self.path.rsplit("/", 1)[-1]
        try:
            d = json.loads(raw_body or "{}")
            if not isinstance(d, dict):
                raise ValueError("Pedido inválido.")
            res = {"ok": True}
            if acao == "config":
                salvar_config(gw, d)
            elif acao == "conectar":
                res = gw.conectar(d.get("porta"), d.get("baudrate") or 0)
            elif acao == "cadastrar":
                cadastrar(gw, d)
            elif acao == "excluir":
                ieee = C.normalize_ieee(d.get("ieee", ""))
                C.save_devices([x for x in C.load_devices() if x["ieee"] != ieee])
            elif acao == "reiniciar":
                gw.reiniciar()
                return self._json(200, {"ok": True, "instancia": gw.instancia})
            elif acao == "acao":
                res = executar(gw, str(d.get("nome", "")))
            else:
                return self._json(404, {"ok": False, "erro": "Ação desconhecida."})
            return self._json(200, {**res, "admin": dados_admin(gw)})
        except json.JSONDecodeError:
            return self._json(400, {"ok": False, "erro": "Pedido inválido."})
        except Exception as e:
            return self._json(200, {"ok": False, "erro": str(e)})

    # ---- GET ----
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path in PUBLICOS:
            return self._static(u.path)
        if u.path == "/api/acesso":
            return self._json(200, {"dentro": self._authorized(), "versao": __version__, "instancia": self.gw.instancia})
        if not self._authorized():
            return self._deny()
        gw = self.gw
        if u.path == "/logo.png" and os.path.exists(LOGO):
            return self._send(200, open(LOGO, "rb").read(), "image/png")
        if u.path == "/api/status":
            return self._send(200, json.dumps({**situacao(gw), "leituras": gw.last_reading,
                                               "descobertos": list(gw.discovered.values())}, ensure_ascii=False),
                              "application/json")
        if u.path == "/api/devices":
            devs = [{**d, "token": mask(d["token"])} for d in C.load_devices()]
            return self._send(200, json.dumps(devs, ensure_ascii=False), "application/json")
        if u.path == "/api/painel":
            cadastrados = [d["ieee"].lower() for d in C.load_devices()]
            return self._json(200, {**gw.bridge.estado(), "pinos": beesp.PINOS, "reles_samba": samba.RELES, "cadastrados": cadastrados, "nomes": gw.bridge.nomes.todos(),
                                    "versao": __version__, "coordenador": gw.cfg["nome_no"], "pan_id": gw.cfg["pan_id"],
                                    "demo": gw.demo, "login": self.acesso.exigido(), "status": situacao(gw)})
        if u.path == "/api/at":
            return self._json(200, {"grupos": comandos_at.catalogo()})
        if u.path == "/api/usb":
            return self._json(200, {"portas": gw.usb.lista()})
        if u.path == "/healthz":
            ok = gw.link.connected
            return self._send(200 if ok else 503, "ok" if ok else "serial desconectada", "text/plain")
        if u.path == "/portas":
            return self._send(200, json.dumps({"portas": portas(gw)}), "application/json")
        if u.path == "/events":
            return self._sse()
        if u.path == "/admin":
            return self._send(303, "", headers={"Location": "/home.html#admin"})
        if u.path == "/api/admin":
            return self._json(200, dados_admin(gw))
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
        if self.path.startswith(("/api/no/", "/api/at/", "/api/usb/")):
            return self._node_api(raw_body)
        if self.path.startswith("/api/admin/"):
            return self._admin_api(raw_body)
        if self.path == "/socket/emit":
            try:
                msg = json.loads(raw_body or "{}")
                res = gw.bridge.handle(str(msg.get("event", "")), msg.get("data"))
            except Exception as e:
                res = {"ok": False, "erro": str(e)}
            return self._send(200, json.dumps(res), "application/json")
        self._send(404, "Not found")

    def log_message(self, *a):
        pass


def serve(gw) -> ThreadingHTTPServer:
    Handler.gw = gw
    Handler.acesso = Acesso(lambda: gw.cfg)
    srv = ThreadingHTTPServer((gw.cfg["web_host"], gw.cfg["web_port"]), Handler)
    threading.Thread(target=srv.serve_forever, name="web", daemon=True).start()
    return srv
