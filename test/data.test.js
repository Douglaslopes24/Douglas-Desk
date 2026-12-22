'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Weather, describe } = require('../src/core/weather');
const { Media, decodeBmp, appName, sniff } = require('../src/core/media');
const { parseNvidia } = require('../src/core/metrics');

const fakeFetch = (routes) => async (url) => {
  for (const [re, body] of routes) if (re.test(url)) return { ok: true, status: 200, json: async () => body };
  return { ok: false, status: 404, json: async () => ({}) };
};

test('clima: busca de cidade e previsão normalizada', async () => {
  const calls = [];
  const fetchFn = async (u, o) => { calls.push(u); return fakeFetch([
    [/geocoding/, { results: [{ name: 'Curitiba', admin1: 'Paraná', country: 'Brasil', latitude: -25.43, longitude: -49.27 }] }],
    [/forecast/, {
      current: { time: '2026-12-21T23:00', temperature_2m: 21.6, apparent_temperature: 22.1, relative_humidity_2m: 80, weather_code: 61, wind_speed_10m: 9.4, is_day: 0, precipitation: 0.4 },
      hourly: { time: ['2026-12-21T22:00', '2026-12-21T23:00', '2026-12-22T00:00'], temperature_2m: [22, 21.6, 20.2], weather_code: [3, 61, 95], precipitation_probability: [20, 70, 90], is_day: [0, 0, 0] },
      daily: { time: ['2026-12-21', '2026-12-22'], weather_code: [61, 0], temperature_2m_max: [27.4, 30], temperature_2m_min: [18.2, 19], precipitation_probability_max: [80, 5], sunrise: ['2026-12-21T05:30', ''], sunset: ['2026-12-21T19:20', ''] }
    }]])(u, o); };
  let place = { lat: null, lon: null, unit: 'c', city: '' };
  const w = new Weather({ fetchFn, getPlace: () => place });
  const found = await w.search('curi');
  assert.deepStrictEqual(found[0], { name: 'Curitiba', region: 'Paraná, Brasil', lat: -25.43, lon: -49.27 });
  assert.match((await w.refresh()).error, /Escolha a cidade/);
  place = { lat: -25.43, lon: -49.27, unit: 'f', city: 'Curitiba' };
  const { data } = await w.refresh();
  assert.ok(calls.pop().includes('temperature_unit=fahrenheit'));
  assert.deepStrictEqual([data.now.temp, data.now.kind, data.now.day, data.city], [22, 'rain', false, 'Curitiba']);
  assert.strictEqual(data.hours[0].t, '2026-12-21T23:00');            // começa na hora atual
  assert.deepStrictEqual(data.hours.map((h) => h.kind), ['rain', 'storm']);
  assert.deepStrictEqual([data.days[1].max, data.days[1].kind, data.days[1].text], [30, 'clear', 'Céu limpo']);
  assert.strictEqual(describe(45).kind, 'fog');
});

test('clima: falha de rede mantém o erro sem derrubar', async () => {
  const w = new Weather({ fetchFn: async () => { throw new Error('offline'); }, getPlace: () => ({ lat: 1, lon: 2, unit: 'c', city: 'X' }) });
  const s = await w.refresh();
  assert.strictEqual(s.data, null); assert.match(s.error, /offline/);
});

function bmp(w, h, bpp, px) {
  const stride = Math.ceil((w * bpp) / 32) * 4; const b = Buffer.alloc(54 + stride * h);
  b.write('BM', 0); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(bpp, 28);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [B, G, R] = px(x, h - 1 - y); const o = 54 + y * stride + x * (bpp / 8); b[o] = B; b[o + 1] = G; b[o + 2] = R; if (bpp === 32) b[o + 3] = 255; }
  return b;
}

test('capa BMP vira pixels BGRA de cima para baixo', () => {
  for (const bpp of [24, 32]) {
    const d = decodeBmp(bmp(3, 2, bpp, (x, y) => [x * 10, y * 100, 7]));
    assert.deepStrictEqual([d.width, d.height], [3, 2]);
    assert.deepStrictEqual(Array.from(d.bgra.subarray(0, 4)), [0, 0, 7, 255]);       // topo-esquerda
    assert.deepStrictEqual(Array.from(d.bgra.subarray(20, 24)), [20, 100, 7, 255]);   // y=1, x=2
  }
  assert.strictEqual(decodeBmp(Buffer.from('nao e bmp')), null);
  assert.strictEqual(sniff(Buffer.from([0xff, 0xd8, 0, 0])), 'image/jpeg');
  assert.strictEqual(appName('Spotify.exe'), 'Spotify'); assert.strictEqual(appName('308046B0AF4A39CB'), 'Firefox');
});

test('mídia no Linux (playerctl): título, estado e posição', async () => {
  let out = 'Playing\tspotify\tMúsica X\tArtista Y\tÁlbum Z\t61000000\t200000000\t';
  const m = new Media({ platform: 'linux', run: async () => out });
  const ups = []; m.on('update', (s) => ups.push(s));
  await m._pollLinux();
  assert.deepStrictEqual([ups[0].info.title, ups[0].info.artist, ups[0].info.status, ups[0].info.pos, ups[0].info.dur, ups[0].info.appName], ['Música X', 'Artista Y', 'playing', 61, 200, 'Spotify']);
  await m._pollLinux(); assert.strictEqual(ups.length, 1);   // nada mudou: sem aviso
  out = 'Paused\tspotify\tMúsica X\tArtista Y\tÁlbum Z\t61000000\t200000000\t'; await m._pollLinux();
  assert.strictEqual(ups[1].info.status, 'paused');
  out = ''; await m._pollLinux(); assert.strictEqual(ups[2].info, null);
});

test('GPU NVIDIA', () => {
  assert.deepStrictEqual(parseNvidia('NVIDIA GeForce RTX 3060, 37, 54, 2210, 12288\n'), { name: 'NVIDIA GeForce RTX 3060', load: 37, temp: 54, memUsed: 2210, memTotal: 12288 });
  assert.strictEqual(parseNvidia(''), null);
});
