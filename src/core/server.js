'use strict';
// Douglas Desk — servidor local do painel: entrega a página ao celular e conversa com ele por WebSocket.
// USB: o celular chega por "adb reverse" como localhost. Wi-Fi: precisa da chave (QR) e recebe um cookie assinado.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const EventEmitter = require('events');
const { WebSocketServer } = require('ws');

const ROOT = path.join(__dirname, '..', '..');
const STATIC = {
  '/deck.js': ['deck/deck.js', 'text/javascript; charset=utf-8'],
  '/deck.css': ['deck/deck.css', 'text/css; charset=utf-8'],
  '/glyphs.js': ['deck/glyphs.js', 'text/javascript; charset=utf-8'],
  '/scenes.js': ['deck/scenes.js', 'text/javascript; charset=utf-8'],
  '/scenes.css': ['deck/scenes.css', 'text/css; charset=utf-8'],
  '/widgets.js': ['deck/widgets.js', 'text/javascript; charset=utf-8'],
  '/pet.js': ['deck/pet.js', 'text/javascript; charset=utf-8'],
  '/pet.css': ['deck/pet.css', 'text/css; charset=utf-8'],
  '/sw.js': ['deck/sw.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['deck/manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['assets/icon.svg', 'image/svg+xml'],
  '/icon.png': ['assets/icon.png', 'image/png']
};
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors file:";
const isLoopback = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
const safeEq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function cookies(h) { const o = {}; String(h || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }

class DeckServer extends EventEmitter {
  constructor({ port, getLan, rootDir, getInfo, getApk, getCover }) {
    super();
    this.wantedPort = port || 8765; this.port = 0; this.host = '127.0.0.1';
    this.getLan = getLan || (() => ({ enabled: false, key: '' }));
    this.getInfo = getInfo || (() => ({ desk: '', name: '' }));
    this.getApk = getApk || (() => '');
    this.getCover = getCover || (() => null);
    this.root = rootDir || ROOT;
    this.token = crypto.randomBytes(18).toString('hex');      // vale enquanto o programa estiver aberto
    this.bootId = crypto.randomBytes(6).toString('hex');
    this.secret = crypto.randomBytes(32);                      // assina o cookie do Wi-Fi
    this.clients = new Map();                                  // ws -> { id, deviceId, name, lan, page, w, h, at }
    this.server = null; this.wss = null; this._ping = null; this._html = null;
    this.handlers = {};                                        // tipo de mensagem -> async (client, msg) => resposta
  }

  on_(type, fn) { this.handlers[type] = fn; return this; }
  get clientCount() { return this.clients.size; }
  list() { return Array.from(this.clients.values()).filter((c) => !c.preview).map((c) => ({ id: c.id, deviceId: c.deviceId, name: c.name, lan: c.lan, page: c.page, w: c.w, h: c.h, since: c.since })); }

  start() {
    return new Promise((resolve, reject) => {
      const lan = this.getLan(); this.host = lan.enabled ? '0.0.0.0' : '127.0.0.1';
      let tries = 0;
      const attempt = (port) => {
        const srv = http.createServer((req, res) => this._http(req, res).catch(() => { try { res.writeHead(500); res.end(); } catch (_) { /* */ } }));
        srv.on('error', (e) => { if (e.code === 'EADDRINUSE' && tries++ < 25) attempt(port + 1); else reject(e); });
        srv.listen(port, this.host, () => {
          this.server = srv; this.port = srv.address().port;
          this.wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
          srv.on('upgrade', (req, sock, head) => this._upgrade(req, sock, head));
          this._ping = setInterval(() => this._heartbeat(), 10000); if (this._ping.unref) this._ping.unref();
          resolve(this.port);
        });
      };
      attempt(this.port || this.wantedPort);
    });
  }

  async stop() {
    clearInterval(this._ping);
    for (const ws of this.clients.keys()) { try { ws.terminate(); } catch (_) { /* */ } }
    this.clients.clear();
    if (this.wss) { try { this.wss.close(); } catch (_) { /* */ } this.wss = null; }
    if (!this.server) return;
    const s = this.server; this.server = null;
    await new Promise((r) => { s.close(() => r()); if (s.closeAllConnections) s.closeAllConnections(); });
  }

  async restart() { await this.stop(); return this.start(); }

  // ---------- autenticação ----------
  _hostOk(req) { const h = String(req.headers.host || '').toLowerCase(); return h === 'localhost:' + this.port || h === '127.0.0.1:' + this.port || h === '[::1]:' + this.port; }
  _lanCookie() { const k = this.getLan().key; return crypto.createHmac('sha256', this.secret).update('lan:' + k).digest('hex'); }
  _auth(req) {
    if (isLoopback(req.socket.remoteAddress) && this._hostOk(req)) return { ok: true, lan: false };
    const lan = this.getLan();
    if (!lan.enabled || !lan.key) return { ok: false };
    const c = cookies(req.headers.cookie).dd_lan;
    if (c && safeEq(c, this._lanCookie())) return { ok: true, lan: true };
    return { ok: false };
  }

  _send(res, code, body, type, extra) {
    res.writeHead(code, Object.assign({ 'content-type': type || 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': CSP, 'cross-origin-opener-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' }, extra || {}));
    res.end(body);
  }

  async _http(req, res) {
    const url = new URL(req.url, 'http://x');
    if (req.method !== 'GET' && req.method !== 'HEAD') return this._send(res, 405, 'Método não permitido');
    if (url.pathname === '/dd-ping') { const i = this.getInfo(); return this._send(res, 200, JSON.stringify({ app: 'douglas-desk', id: this.bootId, desk: i.desk, name: i.name }), 'application/json'); }
    // o APK do app Android pode ser baixado sem a chave (é público) — só quando o acesso pela rede está ligado ou pelo USB
    if (url.pathname === '/app.apk') {
      const apk = this.getApk(); const local = isLoopback(req.socket.remoteAddress);
      if (!apk || !fs.existsSync(apk) || (!local && !this.getLan().enabled)) return this._send(res, 404, 'App não disponível');
      const st = fs.statSync(apk);
      res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': st.size, 'content-disposition': 'attachment; filename="DouglasDesk.apk"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      return fs.createReadStream(apk).pipe(res);
    }

    let auth = this._auth(req);
    // primeiro acesso pelo Wi-Fi: valida a chave da URL e troca por um cookie (a chave some do endereço)
    if (!auth.ok && url.pathname === '/' && url.searchParams.has('k')) {
      const lan = this.getLan();
      if (lan.enabled && lan.key && safeEq(url.searchParams.get('k'), lan.key)) {
        return this._send(res, 302, '', 'text/plain', { location: '/', 'set-cookie': 'dd_lan=' + this._lanCookie() + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000' });
      }
      this.emit('auth-failed', req.socket.remoteAddress);
    }
    if (!auth.ok) return this._send(res, 403, 'Acesso negado. Escaneie o QR code no Douglas Desk do PC.');

    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (!this._html) this._html = fs.readFileSync(path.join(this.root, 'deck', 'index.html'), 'utf8');
      return this._send(res, 200, this._html.replace('__TOKEN__', this.token).replace('__BOOT__', this.bootId), 'text/html; charset=utf-8');
    }
    if (url.pathname === '/media/cover') {
      const c = this.getCover();
      if (!c || (url.searchParams.get('v') && url.searchParams.get('v') !== c.id)) return this._send(res, 404, 'Sem capa');
      return this._send(res, 200, c.data, c.type, { 'cache-control': 'private, max-age=86400' });
    }
    const st = STATIC[url.pathname];
    if (st) {
      const file = path.join(this.root, st[0]);
      if (!fs.existsSync(file)) return this._send(res, 404, 'Não encontrado');
      const extra = url.pathname === '/sw.js' ? { 'service-worker-allowed': '/' } : {};
      return this._send(res, 200, fs.readFileSync(file), st[1], extra);
    }
    return this._send(res, 404, 'Não encontrado');
  }

  _upgrade(req, sock, head) {
    const url = new URL(req.url, 'http://x');
    const auth = this._auth(req);
    const origin = String(req.headers.origin || '');
    const originOk = !origin || origin === 'http://' + req.headers.host;   // bloqueia sites de terceiros abrindo o WebSocket
    if (url.pathname !== '/ws' || !auth.ok || !originOk || !safeEq(url.searchParams.get('t') || '', this.token)) {
      sock.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); sock.destroy(); return;
    }
    this.wss.handleUpgrade(req, sock, head, (ws) => this._connection(ws, auth, req));
  }

  _connection(ws, auth, req) {
    const client = { id: crypto.randomBytes(4).toString('hex'), deviceId: '', name: auth.lan ? 'Wi-Fi ' + req.socket.remoteAddress.replace('::ffff:', '') : 'USB', lan: auth.lan, page: '', w: 0, h: 0, since: Date.now(), alive: true, ws };
    this.clients.set(ws, client);
    ws.on('pong', () => { client.alive = true; });
    ws.on('message', async (raw) => {
      let msg; try { msg = JSON.parse(String(raw)); } catch (_) { return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'ping') return this.sendTo(client, { t: 'pong', at: msg.at });
      const h = this.handlers[msg.t]; if (!h) return;
      let reply;
      try { reply = await h(client, msg); } catch (e) { reply = { ok: false, error: String(e.message || e) }; }
      if (msg.rid != null && reply) this.sendTo(client, Object.assign({ t: 'reply', rid: msg.rid }, reply));
    });
    ws.on('close', () => { this.clients.delete(ws); this.emit('clients', this.list()); });
    ws.on('error', () => { /* */ });
    this.emit('clients', this.list());
  }

  _heartbeat() {
    for (const [ws, c] of this.clients) {
      if (!c.alive) { try { ws.terminate(); } catch (_) { /* */ } continue; }
      c.alive = false; try { ws.ping(); } catch (_) { /* */ }
    }
  }

  sendTo(client, obj) { try { if (client.ws.readyState === 1) client.ws.send(JSON.stringify(obj)); } catch (_) { /* */ } }
  broadcast(obj, filter) { const s = JSON.stringify(obj); for (const c of this.clients.values()) { if (filter && !filter(c)) continue; try { if (c.ws.readyState === 1) c.ws.send(s); } catch (_) { /* */ } } }
}

module.exports = { DeckServer };
