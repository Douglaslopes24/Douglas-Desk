'use strict';
// Roda o núcleo do Douglas Desk sem o Electron (para desenvolver o painel do celular no navegador do PC).
//   node scripts/dev-server.js [pasta-de-dados] [--demo]
// --demo: clima, música e som de mentira (para ver as páginas animadas sem internet nem player).
// As ações são simuladas (aparecem no terminal) em vez de apertar teclas de verdade.
const path = require('path');
const os = require('os');
const { Desk } = require('../src/core/desk');

const dataDir = process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(os.tmpdir(), 'douglas-desk-dev');
const fakeInput = {
  warm() {}, stop() {},
  async hotkey(k) { console.log('[tecla]', k); return { ok: true }; },
  async pressCodes(c) { console.log('[tecla vk]', c.join(',')); return { ok: true }; },
  async type(t) { console.log('[texto]', JSON.stringify(t)); return { ok: true }; },
  async foreground() { return { pid: 0, process: 'dev.exe', title: '' }; }
};
const shell = { openExternal: async (u) => console.log('[abrir]', u), openPath: async (p) => { console.log('[programa]', p); return ''; } };

const DEMO = process.argv.includes('--demo');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const demoFetch = async (url) => {
  const days = [...Array(7)].map((_, i) => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10));
  const codes = [2, 61, 0, 95, 3, 1, 80];
  const hours = [...Array(48)].map((_, i) => new Date(Date.now() + (i - 1) * 36e5).toISOString().slice(0, 13) + ':00');
  const body = /geocoding/.test(url) ? { results: [{ name: 'São Paulo', admin1: 'São Paulo', country: 'Brasil', latitude: -23.55, longitude: -46.63 }] } : {
    current: { time: hours[1], temperature_2m: 26.4, apparent_temperature: 28, relative_humidity_2m: 64, weather_code: Number(process.env.DD_SKY || 2), wind_speed_10m: 11, is_day: process.env.DD_NIGHT ? 0 : 1, precipitation: 0 },
    hourly: { time: hours, temperature_2m: hours.map((_, i) => 22 + Math.round(5 * Math.sin(i / 4))), weather_code: hours.map((_, i) => [1, 2, 3, 61, 80, 0][i % 6]), precipitation_probability: hours.map((_, i) => (i * 13) % 90), is_day: hours.map((_, i) => (i % 24 < 12 ? 1 : 0)) },
    daily: { time: days, weather_code: codes, temperature_2m_max: [29, 27, 31, 24, 26, 30, 28], temperature_2m_min: [19, 18, 20, 17, 18, 21, 19], precipitation_probability_max: [10, 80, 0, 95, 30, 5, 60], sunrise: days.map((d) => d + 'T05:20'), sunset: days.map((d) => d + 'T18:55') }
  };
  return { ok: true, status: 200, json: async () => body };
};
const demoMedia = DEMO ? (() => { let pos = 42; setInterval(() => { pos += 1; }, 1000); return async () => 'Playing\tspotify\tNoite de Verão (Versão Acústica)\tBanda Exemplo\tÁlbum Demo\t' + (pos * 1e6) + '\t214000000\tfile://' + path.join(__dirname, '..', 'assets', 'icon.png'); })() : undefined;

(async () => {
  const desk = new Desk({ dataDir: args[0] || dataDir, input: fakeInput, shell, version: require('../package.json').version, fetchFn: DEMO ? demoFetch : undefined, mediaRun: demoMedia, platform: DEMO ? 'linux' : undefined });
  if (DEMO) {
    let t = 0; setInterval(() => { t += 0.05; desk.pushAudio([...Array(48)].map((_, i) => Math.max(0, 200 * Math.abs(Math.sin(t * 3 + i * 0.35)) * Math.exp(-i / 30) + 40 * Math.random()))); }, 40);
  }
  desk.on('press', (e) => console.log('[botão]', e.button.label || e.button.id, e.long ? '(longo)' : '', e.result.ok ? 'ok' : 'erro: ' + e.result.error));
  const port = await desk.start({ adb: process.argv.includes('--adb'), watch: false });
  if (DEMO) desk.store.setSettings({ weatherCity: 'São Paulo', weatherLat: -23.55, weatherLon: -46.63 });
  // digite "l" + Enter no terminal para simular o PC bloqueando/desbloqueando
  if (process.stdin.isTTY || DEMO) process.stdin.on('data', (d) => { if (String(d).trim() === 'l') { desk.setLocked(!desk.locked); console.log('[PC]', desk.locked ? 'bloqueado' : 'desbloqueado'); } });
  console.log('Douglas Desk (dev) em http://localhost:' + port + '/  — dados em ' + dataDir);
  const bye = async () => { await desk.stop(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
})().catch((e) => { console.error(e); process.exit(1); });
