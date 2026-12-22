'use strict';
// Douglas Desk — cliente do OBS Studio (obs-websocket v5) com conexão persistente, eventos e reconexão automática.
const crypto = require('crypto');
const EventEmitter = require('events');
const WebSocket = require('ws');

const sha256b64 = (s) => crypto.createHash('sha256').update(s).digest('base64');
function authString(password, salt, challenge) { return sha256b64(sha256b64(password + salt) + challenge); }

const SUBS = 4 | 8 | 64 | 1024; // Scenes | Inputs | Outputs | Ui

class Obs extends EventEmitter {
  constructor({ getConn, WS }) {
    super();
    this.getConn = getConn; this.WS = WS || WebSocket;
    this.ws = null; this.ready = false; this.pending = new Map(); this.seq = 0;
    this.wanted = false; this.retry = 0; this.timer = null;
    this.state = { connected: false, record: false, stream: false, replay: false, virtualcam: false, studiomode: false, scene: '', muted: {}, error: '' };
  }

  snapshot() { return JSON.parse(JSON.stringify(this.state)); }
  _set(patch) { Object.assign(this.state, patch); this.emit('state', this.snapshot()); }

  // liga/desliga a conexão (só fica conectado quando algum botão precisa)
  want(on) {
    this.wanted = !!on;
    if (on && !this.ws) this._connect();
    if (!on) this.close();
  }

  close() {
    clearTimeout(this.timer); this.timer = null;
    if (this.ws) { try { this.ws.terminate(); } catch (_) { /* */ } }
    this.ws = null; this.ready = false;
    for (const p of this.pending.values()) p.resolve({ ok: false, error: 'Conexão com o OBS fechada' });
    this.pending.clear();
    if (this.state.connected) this._set({ connected: false });
  }

  _schedule() {
    if (!this.wanted || this.timer) return;
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.retry++, 5));
    this.timer = setTimeout(() => { this.timer = null; this._connect(); }, delay);
    if (this.timer.unref) this.timer.unref();
  }

  _connect() {
    const { host, port, password } = this.getConn();
    let ws;
    try { ws = new this.WS('ws://' + (host || '127.0.0.1') + ':' + (port || 4455), { handshakeTimeout: 4000 }); } catch (e) { this._set({ error: String(e.message || e) }); return this._schedule(); }
    this.ws = ws;
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch (_) { return; }
      if (m.op === 0) {
        const d = { rpcVersion: 1, eventSubscriptions: SUBS };
        const a = m.d && m.d.authentication;
        if (a) {
          if (!password) { this._set({ error: 'O OBS pede senha: informe em Ajustes › OBS' }); this.wanted = false; return this.close(); }
          d.authentication = authString(password, a.salt, a.challenge);
        }
        ws.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) {
        this.ready = true; this.retry = 0;
        this._set({ connected: true, error: '' });
        this._syncAll().catch(() => { /* */ });
        this.emit('ready');
      } else if (m.op === 5) this._event(m.d.eventType, m.d.eventData || {});
      else if (m.op === 7) {
        const p = this.pending.get(m.d.requestId); if (!p) return;
        this.pending.delete(m.d.requestId); clearTimeout(p.t);
        const st = m.d.requestStatus || {};
        p.resolve(st.result ? { ok: true, data: m.d.responseData || {} } : { ok: false, error: st.comment || ('Erro do OBS ' + st.code) });
      }
    });
    ws.on('close', (code) => {
      if (this.ws !== ws) return;
      this.ws = null; this.ready = false;
      if (code === 4009) { this._set({ connected: false, error: 'Senha do OBS incorreta' }); this.wanted = false; return; }
      this._set({ connected: false });
      this._schedule();
    });
    ws.on('error', (e) => { if (this.ws === ws) this._set({ error: e && e.code === 'ECONNREFUSED' ? 'OBS fechado ou WebSocket desligado (Ferramentas › Configurações do WebSocket)' : String(e && e.message || e) }); });
  }

  _event(type, d) {
    switch (type) {
      case 'RecordStateChanged': return this._set({ record: !!d.outputActive });
      case 'StreamStateChanged': return this._set({ stream: !!d.outputActive });
      case 'ReplayBufferStateChanged': return this._set({ replay: !!d.outputActive });
      case 'VirtualcamStateChanged': return this._set({ virtualcam: !!d.outputActive });
      case 'StudioModeStateChanged': return this._set({ studiomode: !!d.studioModeEnabled });
      case 'CurrentProgramSceneChanged': return this._set({ scene: d.sceneName || '' });
      case 'InputMuteStateChanged': return this._set({ muted: Object.assign({}, this.state.muted, { [d.inputName]: !!d.inputMuted }) });
      case 'ExitStarted': return this.close();
      default: return undefined;
    }
  }

  async _syncAll() {
    const [rec, str, rep, vc, sc, sm] = await Promise.all(['GetRecordStatus', 'GetStreamStatus', 'GetReplayBufferStatus', 'GetVirtualCamStatus', 'GetCurrentProgramScene', 'GetStudioModeEnabled'].map((t) => this.request(t)));
    this._set({
      record: !!(rec.ok && rec.data.outputActive), stream: !!(str.ok && str.data.outputActive), replay: !!(rep.ok && rep.data.outputActive),
      virtualcam: !!(vc.ok && vc.data.outputActive), scene: sc.ok ? (sc.data.currentProgramSceneName || sc.data.sceneName || '') : '', studiomode: !!(sm.ok && sm.data.studioModeEnabled)
    });
  }

  waitReady(ms) {
    if (this.ready) return Promise.resolve(true);
    this.wanted = true; if (!this.ws) { clearTimeout(this.timer); this.timer = null; this._connect(); }
    return new Promise((res) => { const t = setTimeout(() => { this.removeListener('ready', on); res(false); }, ms); const on = () => { clearTimeout(t); res(true); }; this.once('ready', on); });
  }

  async request(requestType, requestData) {
    if (!this.ready && !(await this.waitReady(4000))) return { ok: false, error: this.state.error || 'Não consegui falar com o OBS' };
    const requestId = 'dd' + (++this.seq);
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.pending.delete(requestId); resolve({ ok: false, error: 'O OBS não respondeu' }); }, 5000);
      this.pending.set(requestId, { resolve, t });
      try { this.ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } })); } catch (e) { clearTimeout(t); this.pending.delete(requestId); resolve({ ok: false, error: String(e.message || e) }); }
    });
  }

  async command(cmd, arg) {
    switch (cmd) {
      case 'record': return this.request('ToggleRecord');
      case 'stream': return this.request('ToggleStream');
      case 'replay': return this.request('ToggleReplayBuffer');
      case 'replaysave': return this.request('SaveReplayBuffer');
      case 'virtualcam': return this.request('ToggleVirtualCam');
      case 'studiomode': return this.request('SetStudioModeEnabled', { studioModeEnabled: !this.state.studiomode });
      case 'scene': return arg ? this.request('SetCurrentProgramScene', { sceneName: arg }) : { ok: false, error: 'Informe o nome da cena' };
      case 'mute': return arg ? this.request('ToggleInputMute', { inputName: arg }) : { ok: false, error: 'Informe o nome da fonte de áudio' };
      default: return { ok: false, error: 'Comando do OBS desconhecido' };
    }
  }

  // estado de um "bind" de botão (obs.record, obs.scene com argumento, ...)
  bindState(bind, arg) {
    const s = this.state; if (!s.connected) return false;
    switch (bind) {
      case 'obs.record': return s.record; case 'obs.stream': return s.stream; case 'obs.replay': return s.replay;
      case 'obs.virtualcam': return s.virtualcam; case 'obs.studiomode': return s.studiomode;
      case 'obs.scene': return !!arg && s.scene === arg; case 'obs.mute': return !!s.muted[arg];
      default: return false;
    }
  }
}

module.exports = { Obs, authString };
