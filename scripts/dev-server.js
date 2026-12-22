'use strict';
// Roda o núcleo do Douglas Desk sem o Electron (para desenvolver o painel do celular no navegador do PC).
//   node scripts/dev-server.js [pasta-de-dados]
// As ações são simuladas (aparecem no terminal) em vez de apertar teclas de verdade.
const path = require('path');
const os = require('os');
const { Desk } = require('../src/core/desk');

const dataDir = process.argv[2] || path.join(os.tmpdir(), 'douglas-desk-dev');
const fakeInput = {
  warm() {}, stop() {},
  async hotkey(k) { console.log('[tecla]', k); return { ok: true }; },
  async pressCodes(c) { console.log('[tecla vk]', c.join(',')); return { ok: true }; },
  async type(t) { console.log('[texto]', JSON.stringify(t)); return { ok: true }; },
  async foreground() { return { pid: 0, process: 'dev.exe', title: '' }; }
};
const shell = { openExternal: async (u) => console.log('[abrir]', u), openPath: async (p) => { console.log('[programa]', p); return ''; } };

(async () => {
  const desk = new Desk({ dataDir, input: fakeInput, shell, version: require('../package.json').version });
  desk.on('press', (e) => console.log('[botão]', e.button.label || e.button.id, e.long ? '(longo)' : '', e.result.ok ? 'ok' : 'erro: ' + e.result.error));
  const port = await desk.start({ adb: process.argv.includes('--adb'), watch: false });
  console.log('Douglas Desk (dev) em http://localhost:' + port + '/  — dados em ' + dataDir);
  const bye = async () => { await desk.stop(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
})().catch((e) => { console.error(e); process.exit(1); });
