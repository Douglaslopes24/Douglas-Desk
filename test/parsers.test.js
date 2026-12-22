'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseKeys } = require('../src/core/platform/keys');
const { parseDevices, parseBattery } = require('../src/core/adb');
const { parseNetstatE, parseProcNetDev } = require('../src/core/metrics');
const { matchProfile } = require('../src/core/profiles');
const { splitArgs } = require('../src/core/actions/engine');

test('teclas: modificadores primeiro, sequências e erros', () => {
  assert.deepStrictEqual(parseKeys('m+shift+ctrl').chords, [[16, 17, 77]]);
  assert.deepStrictEqual(parseKeys('ctrl+k ctrl+c').chords, [[17, 75], [17, 67]]);
  assert.deepStrictEqual(parseKeys('f13').chords, [[124]]);
  assert.ok(parseKeys('ctrl+banana').error.includes('banana'));
  assert.ok(parseKeys('').error);
  assert.strictEqual(parseKeys('win+d').chords[0][0] & 255, 91);
});

test('adb devices -l', () => {
  const out = 'List of devices attached\nR58N123 device usb:1-1 product:a15 model:SM_A155M device:a15 transport_id:3\nemulator-5554 unauthorized transport_id:1\n192.168.0.5:5555 device product:x model:Pixel_8 transport_id:4\n';
  const d = parseDevices(out);
  assert.strictEqual(d.length, 3);
  assert.deepStrictEqual([d[0].serial, d[0].state, d[0].model, d[0].transport, d[0].wifi], ['R58N123', 'device', 'SM A155M', '3', false]);
  assert.strictEqual(d[1].state, 'unauthorized');
  assert.strictEqual(d[2].wifi, true);
  assert.deepStrictEqual(parseBattery('  AC powered: false\n  USB powered: true\n  level: 87\n'), { level: 87, charging: true });
});

test('rede: netstat (Windows) e /proc/net/dev (Linux)', () => {
  assert.deepStrictEqual(parseNetstatE('Interface Statistics\n\n                           Received            Sent\n\nBytes                    1234567          89012\n'), { rx: 1234567, tx: 89012 });
  const proc = 'Inter-|   Receive |  Transmit\n face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed\n    lo: 100 1 0 0 0 0 0 0 100 1 0 0 0 0 0 0\n  eth0: 5000 10 0 0 0 0 0 0 700 5 0 0 0 0 0 0\n';
  assert.deepStrictEqual(parseProcNetDev(proc), { rx: 5000, tx: 700 });
});

test('perfil automático: por processo e por título', () => {
  const profiles = [{ id: 'd', match: [] }, { id: 'live', match: ['obs64.exe'] }, { id: 'yt', match: ['title:youtube'] }];
  assert.strictEqual(matchProfile(profiles, { process: 'OBS64.exe', title: '' }), 'live');
  assert.strictEqual(matchProfile(profiles, { process: 'obs64', title: '' }), 'live');
  assert.strictEqual(matchProfile(profiles, { process: 'chrome.exe', title: 'Música - YouTube' }), 'yt');
  assert.strictEqual(matchProfile(profiles, { process: 'code.exe', title: '' }), null);
});

test('argumentos com aspas', () => {
  assert.deepStrictEqual(splitArgs('--a "b c" d'), ['--a', 'b c', 'd']);
});
