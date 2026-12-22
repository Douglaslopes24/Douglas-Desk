'use strict';
// Douglas Desk — responde ao app Android que procura o PC na rede (UDP 8766), para reconectar mesmo se o IP mudar.
// A resposta só diz quem é (nome, id fixo e porta). A chave de acesso nunca vai junto: ela vem do QR code.
const dgram = require('dgram');

const DISCOVERY_PORT = 8766;

class Discovery {
  constructor({ getInfo, port }) {
    this.getInfo = getInfo; this.listenPort = port == null ? DISCOVERY_PORT : port;
    this.sock = null; this.hits = new Map();
  }
  running() { return !!this.sock; }

  start() {
    if (this.sock) return Promise.resolve(this.port);
    return new Promise((resolve) => {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      s.on('error', () => { try { s.close(); } catch (_) { /* */ } if (this.sock === s) this.sock = null; resolve(0); });
      s.on('message', (msg, rinfo) => this._message(s, msg, rinfo));
      s.bind(this.listenPort, '0.0.0.0', () => { this.sock = s; this.port = s.address().port; resolve(this.port); });
    });
  }

  stop() { if (this.sock) { try { this.sock.close(); } catch (_) { /* */ } this.sock = null; } }

  _message(s, msg, rinfo) {
    if (msg.length > 64 || !/^DDDISCOVER\b/.test(msg.toString('utf8'))) return;
    // no máximo 10 respostas por segundo para o mesmo endereço
    const now = Date.now(); const h = this.hits.get(rinfo.address) || { t: now, n: 0 };
    if (now - h.t > 1000) { h.t = now; h.n = 0; }
    if (++h.n > 10) return;
    this.hits.set(rinfo.address, h); if (this.hits.size > 500) this.hits.clear();
    const i = this.getInfo();
    const reply = Buffer.from(JSON.stringify({ app: 'douglas-desk', v: 1, desk: i.desk, name: i.name, port: i.port }));
    s.send(reply, rinfo.port, rinfo.address, () => { /* */ });
  }
}

module.exports = { Discovery, DISCOVERY_PORT };
