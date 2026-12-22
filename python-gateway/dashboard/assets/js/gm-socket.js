/*
 * GongoMESH — substitui o socket.io do projeto Node.
 * Mantém a API usada pelo Dashboard: io.connect(url), socket.on(evento, fn),
 * socket.emit(evento, dados), socket.disconnect().
 * Servidor -> navegador: Server-Sent Events em /events.
 * Navegador -> servidor: POST em /socket/emit.
 */
(function(w) {
    'use strict';

    function Socket() {
        var self = this;
        this.handlers = {};
        this.ready = false;
        this.pending = [];
        this.es = new EventSource('/events');
        this.es.onopen = function() {
            self.ready = true;
            self._fire('connect');
            // envia o que foi pedido antes do canal abrir (ex.: 'conectar'), senão a resposta se perderia
            var fila = self.pending; self.pending = [];
            fila.forEach(function(item) { self._post(item[0], item[1]); });
        };
        this.es.onerror = function() { self._fire('disconnect'); }; // o EventSource reconecta sozinho
        this.es.onmessage = function(ev) {
            var msg;
            try { msg = JSON.parse(ev.data); } catch (e) { return; }
            self._fire(msg.e, msg.d);
        };
    }

    Socket.prototype._fire = function(evento, dados) {
        (this.handlers[evento] || []).forEach(function(fn) {
            try { fn(dados); } catch (e) { console.error('[gm-socket]', evento, e); }
        });
    };

    Socket.prototype.on = function(evento, fn) {
        (this.handlers[evento] = this.handlers[evento] || []).push(fn);
        return this;
    };

    Socket.prototype.emit = function(evento, dados) {
        if (!this.ready) { this.pending.push([evento, dados]); return this; }
        return this._post(evento, dados);
    };

    Socket.prototype._post = function(evento, dados) {
        var token = null;
        try { token = sessionStorage.getItem('token'); } catch (e) {}
        var headers = { 'Content-Type': 'application/json' };
        if (token) { headers['X-Auth-Token'] = token; }
        fetch('/socket/emit', { method: 'POST', headers: headers, body: JSON.stringify({ event: evento, data: dados }) })
            .catch(function(e) { console.error('[gm-socket] falha ao enviar', evento, e); });
        return this;
    };

    Socket.prototype.disconnect = function() {
        if (this.es) { this.es.close(); }
    };

    w.io = function() { return new Socket(); };
    w.io.connect = w.io;
})(window);
