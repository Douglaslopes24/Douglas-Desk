'use strict';
// Páginas animadas: relógio, clima, previsão, monitor do PC, tocando agora e visualizador.
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const WebSocket = require('ws');
const { Desk } = require('../src/core/desk');
const S = require('../src/core/schema');

const get = (port, p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p, headers: { host: 'localhost:' + port } }, (r) => { const b = []; r.on('data', (c) => b.push(c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', rej));

function wsConnect(port, token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://localhost:' + port + '/ws?t=' + token);
    const pend = new Map(); let rid = 0; ws.got = [];
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'reply' && pend.has(m.rid)) { pend.get(m.rid)(m); pend.delete(m.rid); } else ws.got.push(m); });
    ws.req = (t, data) => new Promise((res) => { const id = ++rid; pend.set(id, res); ws.send(JSON.stringify(Object.assign({ t, rid: id }, data))); });
    ws.on('open', () => resolve(ws)); ws.on('error', reject);
  });
}

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-pages-'));
  const keys = [];
  const input = { warm() {}, stop() {}, hotkey: async (k) => { keys.push(k); return { ok: true }; }, pressCodes: async (c) => { keys.push(c.join(',')); return { ok: true }; }, type: async () => ({ ok: true }), foreground: async () => null };
  const cfg = S.defaultConfig(); Object.assign(cfg.settings, { port: 0, autoProfiles: false });
  const p = cfg.profiles[0];
  p.pages.push({ id: 'vis', name: 'Som', type: 'visualizer', style: 'ring', opts: { sens: 150 } });
  fs.writeFileSync(path.join(dir, 'douglas-desk.json'), JSON.stringify(cfg));
  const desk = new Desk({ dataDir: dir, input, version: 't', discoveryPort: 0, mediaRun: async () => '' , platform: 'linux' });
  desk.actions.platform = 'win32';   // teclas de mídia pelo SendInput (simulado)
  const port = await desk.start({ adb: false, watch: false });
  const home = await get(port, '/');
  const token = /name="dd-token" content="([0-9a-f]+)"/.exec(home.body)[1];
  return { desk, port, token, keys };
}

test('schema: tipos de página, estilos e opções saneados', () => {
  const pg = S.sanitizePage({ type: 'clock', style: 'flip', opts: { seconds: false, days: 9, sens: 999, color: 'red' } }, 0);
  assert.strictEqual(pg.type, 'clock'); assert.strictEqual(pg.style, 'flip');
  assert.strictEqual(pg.opts.seconds, false); assert.strictEqual(pg.opts.days, 5); assert.strictEqual(pg.opts.sens, 300); assert.strictEqual(pg.opts.color, '');
  assert.strictEqual(S.sanitizePage({ type: 'media', style: 'nada' }, 0).style, 'cover');
  assert.strictEqual(S.sanitizePage({ type: 'qualquer' }, 0).type, 'buttons');
  for (const [t, styles] of Object.entries(S.PAGE_STYLES)) for (const st of styles) assert.strictEqual(S.sanitizePage({ type: t, style: st }, 0).style, st);
  const s = S.sanitizeSettings({ rotateSec: 1, rotateFx: 'x', weatherUnit: 'k', buttonStyle: 'retro' });
  assert.strictEqual(s.rotateSec, 5); assert.strictEqual(s.rotateFx, 'fade'); assert.strictEqual(s.weatherUnit, 'c'); assert.strictEqual(s.buttonStyle, 'retro');
});

test('painel: páginas animadas chegam ao celular, controles de mídia e som só no visualizador', async (t) => {
  const { desk, port, token, keys } = await boot(); t.after(() => desk.stop());
  for (const f of ['/scenes.js', '/scenes.css']) assert.strictEqual((await get(port, f)).status, 200);

  const a = await wsConnect(port, token); const b = await wsConnect(port, token); const pv = await wsConnect(port, token);
  t.after(() => { a.close(); b.close(); pv.close(); });
  const r = await a.req('hello', { deviceId: 'a', w: 1, h: 1 });
  assert.ok(r.ok);
  const vis = r.config.pages.find((p) => p.id === 'vis');
  assert.deepStrictEqual([vis.type, vis.style, vis.opts.sens], ['visualizer', 'ring', 150]);
  assert.ok(r.config.pages.some((p) => p.type === 'media' && p.style));
  assert.ok('weather' in r && 'media' in r);
  await b.req('hello', { deviceId: 'b', w: 1, h: 1 });
  await pv.req('hello', { deviceId: 'preview', preview: true, w: 1, h: 1 });
  assert.strictEqual(desk.server.list().length, 2, 'a prévia do editor não conta como celular');

  // som: ligado só quando alguém abre o visualizador, e só ele recebe as bandas
  assert.strictEqual(desk.audioWanted, false);
  const wants = []; desk.on('audio-want', (on) => wants.push(on));
  a.send(JSON.stringify({ t: 'page', page: 'vis' })); await new Promise((r2) => setTimeout(r2, 80));
  assert.strictEqual(desk.audioWanted, true); assert.deepStrictEqual(wants, [true]);
  desk.pushAudio([10, 300, -5, 'x']); await new Promise((r2) => setTimeout(r2, 80));
  const au = a.got.find((m) => m.t === 'audio');
  assert.deepStrictEqual(au.b, [10, 255, 0, 0]);
  assert.ok(!b.got.some((m) => m.t === 'audio'));
  a.send(JSON.stringify({ t: 'page', page: r.config.pages[0].id })); await new Promise((r2) => setTimeout(r2, 80));
  assert.strictEqual(desk.audioWanted, false);

  // controles de mídia
  assert.ok((await a.req('mkey', { key: 'next' })).ok);
  assert.ok(keys.length >= 1);
  assert.strictEqual((await a.req('mkey', { key: 'rm -rf' })).ok, false);

  // capa: 404 sem música; com capa, devolve a imagem
  assert.strictEqual((await get(port, '/media/cover?v=1')).status, 404);
  desk.media.cover = { id: 'x', type: 'image/png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) };
  const c = await get(port, '/media/cover?v=x');
  assert.strictEqual(c.status, 200); assert.strictEqual(c.headers['content-type'], 'image/png');
});

test('widgets novos, estilos por bloco e ajustes do bichinho', () => {
  const t = S.sanitizePage({ type: 'dashboard', tiles: [
    { type: 'worldclock', tz: 'Asia/Tokyo', style: 'analog', label: 'Tóquio' },
    { type: 'timer', mins: 9999 }, { type: 'cpu', style: 'gauge' }, { type: 'cpu', style: 'nada' },
    { type: 'worldclock', tz: '../../etc/passwd' }, { type: 'quote', text: 'a\nb' }, { type: 'inexistente' }
  ] }, 0).tiles;
  assert.deepStrictEqual([t[0].type, t[0].tz, t[0].style, t[0].label], ['worldclock', 'Asia/Tokyo', 'analog', 'Tóquio']);
  assert.strictEqual(t[1].mins, 600);
  assert.strictEqual(t[2].style, 'gauge'); assert.strictEqual(t[3].style, 'spark');
  assert.strictEqual(t[4].tz, '');
  assert.strictEqual(t[5].text, 'a\nb');
  assert.strictEqual(t[6].type, 'clock');
  const s = S.sanitizeSettings({ petKind: 'dragao', petColor: 'azul', petSize: 'xl', petName: '' });
  assert.deepStrictEqual([s.petOn, s.petKind, s.petColor, s.petSize, s.petName], [true, 'cat', '#FFB224', 'm', 'Pipo']);
  assert.strictEqual(S.sanitizeSettings({ petOn: false, petKind: 'robot' }).petKind, 'robot');
});

test('painel: PC bloqueado avisa o celular (bichinho hiberna) e arquivos do bichinho são servidos', async (t) => {
  const { desk, port, token } = await boot(); t.after(() => desk.stop());
  for (const f of ['/pet.js', '/pet.css', '/widgets.js']) assert.strictEqual((await get(port, f)).status, 200, f);
  const a = await wsConnect(port, token); t.after(() => a.close());
  const r = await a.req('hello', { deviceId: 'a', w: 1, h: 1 });
  assert.strictEqual(r.locked, false);
  assert.strictEqual(r.config.settings.petOn, true); assert.ok(r.config.settings.petKind);
  desk.setLocked(true); desk.setLocked(true); await new Promise((r2) => setTimeout(r2, 80));
  assert.deepStrictEqual(a.got.filter((m) => m.t === 'pc').map((m) => m.locked), [true], 'avisa uma vez só');
  desk.setLocked(false); await new Promise((r2) => setTimeout(r2, 80));
  assert.strictEqual(a.got.filter((m) => m.t === 'pc').pop().locked, false);
});
