'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const dgram = require('dgram');
const { Desk } = require('../src/core/desk');
const S = require('../src/core/schema');

async function boot(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-app-'));
  const apk = path.join(dir, 'DouglasDesk.apk'); fs.writeFileSync(apk, Buffer.from('PK\x03\x04fake-apk'));
  const input = { warm() {}, stop() {}, hotkey: async () => ({ ok: true }), type: async () => ({ ok: true }), foreground: async () => null };
  const cfg = S.defaultConfig(); Object.assign(cfg.settings, { port: 0, autoProfiles: false }, extra || {});
  fs.writeFileSync(path.join(dir, 'douglas-desk.json'), JSON.stringify(cfg));
  const desk = new Desk({ dataDir: dir, input, version: 't', apkPath: apk, discoveryPort: 0 });
  await desk.start({ adb: false, watch: false });
  return desk;
}
const get = (port, p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p, headers: { host: 'localhost:' + port } }, (r) => { const b = []; r.on('data', (c) => b.push(c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', rej));

test('id fixo do PC: gerado uma vez e mantido', () => {
  const a = S.sanitizeSettings({});
  assert.match(a.deskId, /^[0-9a-f]{12}$/);
  assert.strictEqual(S.sanitizeSettings(a).deskId, a.deskId);
  assert.strictEqual(S.sanitizeSettings({ phoneClient: 'xyz' }).phoneClient, 'auto');
});

test('QR do app tem id, nome, porta, chave e IPs; ping identifica o PC', async (t) => {
  const desk = await boot({ lanEnabled: true }); t.after(() => desk.stop());
  const u = new URL(desk.appPairUrl());
  assert.strictEqual(u.protocol, 'douglasdesk:');
  assert.strictEqual(u.hostname || u.pathname.replace(/^\/\//, '').split('?')[0], 'pair');
  const q = u.searchParams; const s = desk.store.settings();
  assert.strictEqual(q.get('id'), s.deskId); assert.strictEqual(q.get('k'), s.lanKey);
  assert.strictEqual(Number(q.get('p')), desk.server.port);
  assert.ok(q.get('n'));
  for (const h of q.get('h').split(',').filter(Boolean)) assert.match(h, /^\d+\.\d+\.\d+\.\d+$/);
  const ping = JSON.parse((await get(desk.server.port, '/dd-ping')).body);
  assert.deepStrictEqual([ping.app, ping.desk], ['douglas-desk', s.deskId]);
  assert.strictEqual(ping.k, undefined);
});

test('descoberta UDP responde sem revelar a chave', async (t) => {
  const desk = await boot({ lanEnabled: true }); t.after(() => desk.stop());
  assert.ok(desk.discovery.running());
  const sock = dgram.createSocket('udp4'); t.after(() => sock.close());
  const reply = new Promise((res) => sock.on('message', (m) => res(JSON.parse(m))));
  sock.send(Buffer.from('DDDISCOVER 1'), desk.discovery.port, '127.0.0.1');
  const r = await reply;
  assert.deepStrictEqual([r.app, r.desk, r.port], ['douglas-desk', desk.store.settings().deskId, desk.server.port]);
  assert.ok(!JSON.stringify(r).includes(desk.store.settings().lanKey));
  // desligar o Wi-Fi desliga a descoberta
  desk.store.setSettings({ lanEnabled: false });
  await new Promise((r2) => setTimeout(r2, 300));
  assert.strictEqual(desk.discovery.running(), false);
});

test('download do APK e lista de celulares com o app', async (t) => {
  const desk = await boot(); t.after(() => desk.stop());
  const r = await get(desk.server.port, '/app.apk');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['content-type'], 'application/vnd.android.package-archive');
  assert.strictEqual(r.body.toString(), 'PK\x03\x04fake-apk');
  assert.strictEqual(desk.state().apk, true);
});

test('USB: abre o app quando instalado, o navegador quando não', async (t) => {
  const desk = await boot(); t.after(() => desk.stop());
  const calls = [];
  desk.adb.run = async (args) => { calls.push(args.join(' ')); return { code: 0, stdout: '', stderr: '' }; };
  desk.adb.devices.set('A', { serial: 'A', state: 'device', app: '2.0.0', browsers: ['com.android.chrome'] });
  desk.adb.devices.set('B', { serial: 'B', state: 'device', app: '', browsers: ['com.android.chrome'] });
  desk.store.setSettings({ autoFullscreenTap: false });
  await desk.sendToPhone('A'); await desk.sendToPhone('B');
  assert.ok(calls.some((c) => c.includes('com.douglaslopes.desk/.MainActivity') && c.includes("douglasdesk://usb?p=" + desk.server.port)));
  assert.ok(calls.some((c) => c.includes('-p com.android.chrome')));
  desk.store.setSettings({ phoneClient: 'app' });
  const r = await desk.sendToPhone('B');
  assert.strictEqual(r.ok, false); assert.match(r.error, /não está instalado/);
});
