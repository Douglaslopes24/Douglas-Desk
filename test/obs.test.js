'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { WebSocketServer } = require('ws');
const { Obs, authString } = require('../src/core/obs');

// OBS falso que fala o protocolo obs-websocket v5
function fakeObs(password) {
  const wss = new WebSocketServer({ port: 0 });
  const st = { record: false, scene: 'Cena A', requests: [] };
  wss.on('connection', (ws) => {
    const salt = 's4lt'; const challenge = 'ch4l';
    ws.send(JSON.stringify({ op: 0, d: { rpcVersion: 1, authentication: password ? { salt, challenge } : undefined } }));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.op === 1) {
        if (password && m.d.authentication !== authString(password, salt, challenge)) return ws.close(4009);
        return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
      }
      if (m.op === 6) {
        const { requestType: t, requestId } = m.d; st.requests.push(t); let data = {};
        if (t === 'GetRecordStatus') data = { outputActive: st.record };
        if (t === 'GetCurrentProgramScene') data = { currentProgramSceneName: st.scene };
        if (t === 'ToggleRecord') { st.record = !st.record; ws.send(JSON.stringify({ op: 5, d: { eventType: 'RecordStateChanged', eventData: { outputActive: st.record } } })); }
        ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: true, code: 100 }, responseData: data } }));
      }
    });
  });
  return new Promise((r) => wss.on('listening', () => r({ wss, st, port: wss.address().port })));
}

test('OBS: autentica, sincroniza estado e recebe eventos', async (t) => {
  const f = await fakeObs('segredo');
  const obs = new Obs({ getConn: () => ({ host: '127.0.0.1', port: f.port, password: 'segredo' }) });
  t.after(() => { obs.want(false); f.wss.close(); });
  obs.want(true);
  assert.ok(await obs.waitReady(3000));
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(obs.state.scene, 'Cena A');
  assert.strictEqual(obs.bindState('obs.record'), false);
  const r = await obs.command('record');
  assert.ok(r.ok);
  await new Promise((res) => setTimeout(res, 50));
  assert.strictEqual(obs.bindState('obs.record'), true);
  assert.strictEqual(obs.bindState('obs.scene', 'Cena A'), true);
});

test('OBS: senha errada não fica tentando para sempre', async (t) => {
  const f = await fakeObs('certa');
  const obs = new Obs({ getConn: () => ({ host: '127.0.0.1', port: f.port, password: 'errada' }) });
  t.after(() => { obs.want(false); f.wss.close(); });
  const r = await obs.request('GetVersion');
  assert.strictEqual(r.ok, false);
  await new Promise((res) => setTimeout(res, 100));
  assert.match(obs.state.error, /incorreta/);
  assert.strictEqual(obs.wanted, false);
});
