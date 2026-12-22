'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ActionEngine } = require('../src/core/actions/engine');

function make(settings) {
  const calls = [];
  const counters = {};
  const store = { settings: () => Object.assign({ allowCommands: false }, settings), get: () => ({ counters }), setCounter: (k, v) => { counters[k] = v; } };
  const input = { hotkey: async (k) => { calls.push('key:' + k); return { ok: true }; }, type: async (t) => { calls.push('text:' + t); return { ok: true }; }, pressCodes: async (c) => { calls.push('vk:' + c); return { ok: true }; } };
  const shell = { openExternal: async (u) => { calls.push('url:' + u); }, openPath: async () => '' };
  const eng = new ActionEngine({ input, shell, store, platform: 'win32', spawnFn: () => { throw new Error('não deveria abrir processo'); } });
  return { eng, calls, counters };
}

test('macro executa em ordem com espera e devolve navegação', async () => {
  const { eng, calls } = make();
  const t0 = Date.now();
  const r = await eng.run({ type: 'macro', steps: [{ type: 'hotkey', keys: 'ctrl+c' }, { type: 'delay', ms: 120 }, { type: 'text', text: 'oi', enter: true }, { type: 'page', target: 'p2' }] }, { key: 'b1' });
  assert.ok(r.ok); assert.deepStrictEqual(r.nav, { page: 'p2' });
  assert.deepStrictEqual(calls, ['key:ctrl+c', 'text:oi', 'key:enter']);
  assert.ok(Date.now() - t0 >= 110);
});

test('apertar de novo cancela a macro em andamento', async () => {
  const { eng, calls } = make();
  const first = eng.run({ type: 'macro', steps: [{ type: 'delay', ms: 5000 }, { type: 'hotkey', keys: 'a' }] }, { key: 'b1' });
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(eng.isRunning('b1'));
  const second = await eng.run({ type: 'macro', steps: [] }, { key: 'b1' });
  assert.ok(second.cancelled);
  const r = await first;
  assert.ok(r.cancelled); assert.deepStrictEqual(calls, []);
});

test('macro para no primeiro erro', async () => {
  const { eng } = make();
  const r = await eng.run({ type: 'macro', steps: [{ type: 'hotkey', keys: '' }, { type: 'hotkey', keys: 'a' }] }, {});
  assert.strictEqual(r.ok, false); assert.match(r.error, /passo 1/);
});

test('contador respeita limites', async () => {
  const { eng, counters } = make();
  for (let i = 0; i < 5; i++) await eng.run({ type: 'counter', step: 2, min: 0, max: 6 }, { key: 'c' });
  assert.strictEqual(counters.c, 6);
  await eng.run({ type: 'counter', step: -10, min: 0, max: 6 }, { key: 'c' });
  assert.strictEqual(counters.c, 0);
});

test('comandos bloqueados por padrão e links só com esquemas permitidos', async () => {
  const { eng, calls } = make();
  assert.match((await eng.run({ type: 'command', cmd: 'calc' })).error, /desativados/);
  assert.strictEqual((await eng.run({ type: 'url', url: 'file:///C:/Windows/System32/calc.exe' })).ok, false);
  assert.ok((await eng.run({ type: 'url', url: 'https://exemplo.com' })).ok);
  assert.deepStrictEqual(calls, ['url:https://exemplo.com']);
});

test('mídia no Windows usa tecla virtual', async () => {
  const { eng, calls } = make();
  await eng.run({ type: 'media', key: 'playpause' });
  assert.deepStrictEqual(calls, ['vk:' + (179 + 256)]);
});

test('webhook envia corpo JSON com content-type', async () => {
  const { eng } = make(); let seen;
  eng.fetchFn = async (u, o) => { seen = { u, o }; return { ok: true, status: 204 }; };
  const r = await eng.run({ type: 'http', method: 'POST', url: 'https://hook.exemplo/x', body: '{"a":1}', headers: {} });
  assert.ok(r.ok); assert.strictEqual(seen.o.headers['content-type'], 'application/json');
});
