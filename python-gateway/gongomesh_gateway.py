#!/usr/bin/env python3
"""Ponto de entrada único: serial + fila SiriNEO + painel web."""
import argparse
import logging
import logging.handlers
import os
import signal
import threading

from gongomesh import config as C
from gongomesh.service import Gateway
from gongomesh import web


def setup_logging(verbose: bool) -> None:
    os.makedirs(C.LOG_DIR, exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    root = logging.getLogger()
    root.setLevel(logging.DEBUG if verbose else logging.INFO)
    fh = logging.handlers.RotatingFileHandler(os.path.join(C.LOG_DIR, "gateway.log"), maxBytes=1_000_000, backupCount=3)
    sh = logging.StreamHandler()
    for h in (fh, sh):
        h.setFormatter(fmt)
        root.addHandler(h)


def main() -> None:
    ap = argparse.ArgumentParser(description="GongoMESH Zigbee Gateway")
    ap.add_argument("-v", "--verbose", action="store_true")
    ap.add_argument("--demo", action="store_true",
                    help="abre as telas com nós simulados, sem XBee e sem enviar nada à SiriNEO")
    args = ap.parse_args()
    setup_logging(args.verbose)

    if args.demo:
        from gongomesh import simulador
        gw = simulador.criar_gateway()
    else:
        gw = Gateway()
    gw.start()
    srv = web.serve(gw)
    logging.getLogger("gongomesh").info("Painel em http://%s:%s", gw.cfg["web_host"], gw.cfg["web_port"])

    done = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: done.set())
    done.wait()
    srv.shutdown()
    gw.stop()


if __name__ == "__main__":
    main()
