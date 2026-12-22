'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');
const { Desk } = require('../src/core/desk');

const get = (port, p, headers) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, headers: Object.assign({ host: 'localhost:' + port }, headers || {}) }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', reject);
});

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-test-'));
  const typed = [];
  const input = { warm() {}, stop() {}, hotkey: async (k) => { typed.push(k); return { ok: true }; }, type: async () => ({ ok: true }), pressCodes: async () => ({ ok: true }), foreground: async () => null };
  const desk = new Desk({ dataDir: dir, input, version: 't' });
  desk.store.file = path.join(dir, 'douglas-desk.json');
  const S = require('../src/core/schema');
  const cfg = S.defaultConfig(); cfg.settings.port = 0; cfg.settings.autoProfiles = false;
  fs.writeFileSync(desk.store.file, JSON.stringify(cfg));
  const port = await desk.start({ adb: false, watch: false });
  return { desk, port, typed, dir };
}

function wsConnect(port, token, headers) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://localhost:' + port + '/ws?t=' + token, { headers });
    const pend = new Map(); let rid = 0;
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'reply' && pend.has(m.rid)) { pend.get(m.rid)(m); pend.delete(m.rid); } });
    ws.req = (t, data) => new Promise((res) => { const id = ++rid; pend.set(id, res); ws.send(JSON.stringify(Object.assign({ t, rid: id }, data))); });
    ws.on('open', () => resolve(ws)); ws.on('error', reject); ws.on('unexpected-response', (_q, r) => reject(new Error('HTTP ' + r.statusCode)));
  });
}

test('servidor: página, token, Wi-Fi com chave e botões', async (t) => {
  const { desk, port, typed } = await boot();
  t.after(() => desk.stop());

  const home = await get(port, '/');
  assert.strictEqual(home.status, 200);
  assert.match(home.headers['content-security-policy'], /default-src 'none'/);
  const token = /name="dd-token" content="([0-9a-f]+)"/.exec(home.body)[1];

  // host estranho (DNS rebinding) é recusado
  assert.strictEqual((await get(port, '/', { host: 'evil.example:' + port })).status, 403);
  // WebSocket: token errado e origem de outro site são recusados
  await assert.rejects(wsConnect(port, 'errado'));
  await assert.rejects(wsConnect(port, token, { origin: 'https://evil.example' }));

  const ws = await wsConnect(port, token);
  const hello = await ws.req('hello', { deviceId: 'dev1', w: 1080, h: 2340 });
  assert.ok(hello.ok);
  // o celular nunca recebe os detalhes das ações
  const pg = hello.config.pages[0]; const b = pg.buttons.find((x) => x.label === 'Copiar');
  assert.strictEqual(b.action, undefined); assert.strictEqual(b.kind, 'run');

  const r = await ws.req('press', { page: pg.id, button: b.id });
  assert.ok(r.ok); assert.deepStrictEqual(typed, ['ctrl+c']);

  const nav = pg.buttons.find((x) => x.kind === 'nav');
  assert.deepStrictEqual((await ws.req('press', { page: pg.id, button: nav.id })).nav, { page: 'next' });

  // PIN
  const bid = pg.buttons[0].id;
  desk.store.get().profiles[0].pages[0].buttons[0].protect = true;
  const needPin = await ws.req('press', { page: pg.id, button: bid });
  assert.ok(/PIN/.test(needPin.error));
  ws.close();
});

test('Wi-Fi: chave na URL vira cookie; sem cookie é negado', async (t) => {
  const { desk, port } = await boot();
  t.after(() => desk.stop());
  desk.store.setSettings({ lanEnabled: true });
  await new Promise((r) => setTimeout(r, 300));     // servidor reinicia em 0.0.0.0
  const p2 = desk.server.port;
  const key = desk.store.settings().lanKey;
  const ip = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
  if (!ip) return t.skip('sem interface de rede');
  const lanGet = (p, headers) => new Promise((resolve, reject) => http.get({ host: ip.address, port: p2, path: p, headers }, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', reject));
  assert.strictEqual((await lanGet('/')).status, 403);
  assert.strictEqual((await lanGet('/?k=000000000000')).status, 403);
  const ok = await lanGet('/?k=' + key);
  assert.strictEqual(ok.status, 302);
  const cookie = ok.headers['set-cookie'][0].split(';')[0];
  assert.match(ok.headers['set-cookie'][0], /HttpOnly/);
  assert.strictEqual((await lanGet('/', { cookie })).status, 200);
  // nova chave derruba o cookie antigo
  desk.store.setSettings({ lanKey: '' });
  assert.strictEqual((await lanGet('/', { cookie })).status, 403);
  assert.ok(port);
});
