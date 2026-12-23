'use strict';
// Douglas Desk — núcleo: junta configuração, celulares, servidor, ações, OBS, métricas e perfis.
// Não depende do Electron (a janela e a bandeja ficam em main.js), por isso dá para testar e rodar em Node puro.
const path = require('path');
const os = require('os');
const EventEmitter = require('events');
const { Store } = require('./store');
const { DeckServer } = require('./server');
const { AdbManager, APP_PACKAGE } = require('./adb');
const { Discovery } = require('./discovery');
const fs = require('fs');
const { ActionEngine } = require('./actions/engine');
const { Obs } = require('./obs');
const { Metrics } = require('./metrics');
const { Weather } = require('./weather');
const { Media } = require('./media');
const { ProfileWatcher } = require('./profiles');
const { createInput } = require('./platform');
const { Pin } = require('./secrets');

const PUBLIC_SETTINGS = ['cols', 'rows', 'theme', 'buttonStyle', 'shape', 'accent', 'showLabels', 'labelSize', 'haptics', 'adaptiveGrid', 'swipe', 'dimAfterSec', 'nightOn', 'nightFrom', 'nightTo', 'nightDim', 'rotateOn', 'rotateSec', 'rotateFx', 'weatherUnit', 'petOn', 'petName', 'petKind', 'petColor', 'petSize', 'petSound'];

class Desk extends EventEmitter {
  constructor({ dataDir, shell, secrets, input, adbCandidates, fetchFn, platform, selfProcess, version, apkPath, discoveryPort, encodeImage, mediaRun }) {
    super();
    this.dataDir = dataDir; this.platform = platform || process.platform; this.version = version || '0.0.0';
    this.apkPath = apkPath || '';
    this.pcName = (os.hostname() || 'PC').replace(/\.local$/, '').slice(0, 60);
    this.shell = shell || { openExternal: async () => {}, openPath: async () => '' };
    this.secrets = secrets || { available: () => false, has: () => false, get: () => '', set: () => false };
    this.pin = new Pin(this.secrets);
    this.store = new Store(path.join(dataDir, 'douglas-desk.json'));
    this.input = input || createInput({ dir: path.join(dataDir, 'tools'), platform: this.platform });
    this.obs = new Obs({ getConn: () => ({ host: this.store.settings().obsHost, port: this.store.settings().obsPort, password: this.secrets.get('obs', 'password') }) });
    this.metrics = new Metrics({ platform: this.platform });
    this.weather = new Weather({ fetchFn, getPlace: () => { const s = this.store.settings(); return { lat: s.weatherLat, lon: s.weatherLon, unit: s.weatherUnit, city: s.weatherCity }; } });
    this.media = new Media({ platform: this.platform, encodeImage, run: mediaRun });
    this.audioWanted = false;
    this.adb = new AdbManager({ candidates: adbCandidates || [] });
    this.log = [];
    this.toggles = new Map();    // estado das alternâncias sem vínculo (id do botão -> ligado?)
    this.sending = new Set();
    this.closing = null;
    this.actions = new ActionEngine({
      input: this.input, shell: this.shell, obs: this.obs, store: this.store, fetchFn, platform: this.platform, dir: path.join(dataDir, 'tools'),
      hooks: { deckOff: () => this.powerOff(), setProfile: (id) => this.setProfile(id, true), playSound: this.platform === 'win32' ? (file, vol) => (this.emit('sound', { file, vol }) ? { ok: true } : { ok: false, error: 'Som indisponível' }) : null },
      log: (e) => { this.log.unshift(e); if (this.log.length > 100) this.log.pop(); this.emit('log', e); }
    });
    this.server = null;
    this.watcher = new ProfileWatcher({ input: this.input, store: this.store, selfProcess });
    this.discovery = new Discovery({ port: discoveryPort, getInfo: () => this.info() });
  }

  // ---------- ciclo de vida ----------
  async start({ adb = true, watch = true } = {}) {
    this.store.load();
    const s = this.store.settings();
    this.server = new DeckServer({ port: s.port, getLan: () => ({ enabled: this.store.settings().lanEnabled, key: this.store.settings().lanKey }), getInfo: () => this.info(), getApk: () => this.apk(), getCover: () => this.media.cover });
    this._wireServer();
    await this.server.start();
    this.store.on('change', (what) => this._onStore(what));
    this.obs.on('state', () => { this._pushState(); this.emit('obs', this.obs.snapshot()); });
    this.metrics.on('sample', (m) => this.server.broadcast({ t: 'metrics', m }));
    this.weather.on('update', (w) => { this.server.broadcast({ t: 'weather', w }); this.emit('weather', w); });
    this.media.on('update', (m) => this.server.broadcast({ t: 'media', m }));
    this.watcher.on('switched', (id, fg) => this.emit('profile', id, fg));
    this.adb.on('connected', (d) => this._onPhone(d).catch(() => { /* */ }));
    this.adb.on('change', (snap) => this.emit('adb', snap));
    if (adb) this.adb.start(2000);
    if (watch) this.watcher.start();
    if (this.input.warm) this.input.warm();
    this._syncServices();
    await this._syncDiscovery();
    return this.server.port;
  }

  info() { return { desk: this.store.settings().deskId, name: this.pcName, port: this.server ? this.server.port : 0 }; }
  apk() { return this.apkPath && fs.existsSync(this.apkPath) ? this.apkPath : ''; }
  async _syncDiscovery() { if (this.store.settings().lanEnabled) await this.discovery.start(); else this.discovery.stop(); }

  async stop() {
    this.adb.stop(); this.watcher.stop(); this.discovery.stop(); this.metrics.stop(); this.weather.stop(); this.media.stop(); this.obs.want(false); this.actions.cancelAll();
    try { this.input.stop(); } catch (_) { /* */ }
    if (this.server) await this.server.stop();
    try { this.store.flush(); } catch (_) { /* */ }
  }

  // ---------- o que o celular recebe ----------
  profile() { return this.store.profile(); }

  publicConfig() {
    const cfg = this.store.get(); const prof = this.profile();
    const settings = {}; for (const k of PUBLIC_SETTINGS) settings[k] = cfg.settings[k];
    return {
      version: this.version, settings,
      profile: { id: prof.id, name: prof.name },
      profiles: cfg.profiles.map((p) => ({ id: p.id, name: p.name })),
      pages: prof.pages.map((pg) => {
        const base = { id: pg.id, name: pg.name, type: pg.type, hidden: pg.hidden, cols: pg.cols, rows: pg.rows };
        if (pg.type === 'dashboard') return Object.assign(base, { tiles: pg.tiles });
        if (pg.type !== 'buttons') return Object.assign(base, { style: pg.style, opts: pg.opts });
        // o celular nunca recebe o conteúdo das ações (caminhos, comandos, senhas de webhook...)
        return Object.assign(base, {
          buttons: pg.buttons.map((b) => b && {
            id: b.id, label: b.label, icon: b.icon, color: b.color, textColor: b.textColor, protect: b.protect, confirm: b.confirm,
            kind: b.action.type === 'page' ? 'nav' : b.action.type === 'counter' ? 'counter' : b.action.type === 'none' ? 'none' : 'run',
            long: b.longAction.type !== 'none',
            toggle: b.toggle.enabled ? { onLabel: b.toggle.onLabel, onIcon: b.toggle.onIcon, onColor: b.toggle.onColor } : null
          })
        });
      })
    };
  }

  buttonStates() {
    const out = {}; const counters = this.store.get().counters;
    for (const pg of this.profile().pages) {
      if (!pg.buttons) continue;
      for (const b of pg.buttons) {
        if (!b) continue;
        const st = {};
        if (b.toggle.enabled) st.on = b.toggle.bind ? this.obs.bindState(b.toggle.bind, b.toggle.bindArg) : !!this.toggles.get(b.id);
        if (b.action.type === 'counter') st.counter = Number(counters[b.id] || 0);
        if (this.actions.isRunning(b.id)) st.running = true;
        if (Object.keys(st).length) out[b.id] = st;
      }
    }
    return out;
  }

  _pushConfig() { if (this.server) this.server.broadcast({ t: 'config', config: this.publicConfig(), state: this.buttonStates() }); }
  _pushState() { if (this.server) this.server.broadcast({ t: 'state', state: this.buttonStates() }); }

  _onStore(what) {
    if (what === 'counters') return this._pushState();
    if (what === 'settings') {
      const lan = this.store.settings().lanEnabled; const want = lan ? '0.0.0.0' : '127.0.0.1';
      if (this.server && this.server.host !== want) this.server.restart().then(() => this._reverseAll()).catch(() => { /* */ });
      this._syncDiscovery().catch(() => { /* */ });
      const s = this.store.settings(); const wk = s.weatherLat + ',' + s.weatherLon + ',' + s.weatherUnit;
      if (wk !== this._weatherKey) { const first = this._weatherKey == null; this._weatherKey = wk; if (!first || this.weather.timer) this.weather.refresh().catch(() => { /* */ }); }
    }
    this._pushConfig(); this._syncServices();
    this.emit('config', what);
  }

  // OBS e métricas só ligam quando há quem use
  _syncServices() {
    const prof = this.profile(); const clients = this.server ? this.server.clientCount : 0;
    const buttons = prof.pages.flatMap((p) => p.buttons || []).filter(Boolean);
    const needObs = buttons.some((b) => b.action.type === 'obs' || (b.toggle.enabled && b.toggle.bind.startsWith('obs.')) || (b.action.type === 'macro' && b.action.steps.some((s) => s.type === 'obs')));
    this.obs.want(needObs && clients > 0);
    const has = (fn) => clients > 0 && prof.pages.some(fn);
    const tiles = (p, types) => p.type === 'dashboard' && p.tiles.some((t) => types.includes(t.type));
    const needMetrics = has((p) => p.type === 'hardware' || tiles(p, ['cpu', 'ram', 'net', 'uptime', 'disk', 'gpu']));
    const petOn = clients > 0 && this.store.settings().petOn;
    if (needMetrics && !this.metrics.running()) this.metrics.start(); else if (!needMetrics && this.metrics.running()) this.metrics.stop();
    this.weather.want(has((p) => p.type === 'weather' || p.type === 'forecast' || tiles(p, ['weather', 'forecast'])));
    const needMedia = petOn || has((p) => p.type === 'media' || tiles(p, ['media']));   // o bichinho dança quando toca música
    if (needMedia && !this.media.running()) this.media.start(); else if (!needMedia && this.media.running()) this.media.stop();
    // som do PC para o visualizador: só enquanto alguém está olhando essa página
    const vis = this._audioPages();
    const wantAudio = !!this.server && vis.size > 0 && Array.from(this.server.clients.values()).some((c) => vis.has(c.page));
    if (wantAudio !== this.audioWanted) { this.audioWanted = wantAudio; this.emit('audio-want', wantAudio); }
  }

  _audioPages() { return new Set(this.profile().pages.filter((p) => p.type === 'visualizer' || (p.type === 'dashboard' && p.tiles.some((t) => t.type === 'visualizer'))).map((p) => p.id)); }

  // PC bloqueado: o bichinho do painel vai dormir
  setLocked(on) { on = !!on; if (on === this.locked) return; this.locked = on; if (this.server) this.server.broadcast({ t: 'pc', locked: on }); }

  // ---------- mensagens do celular ----------
  _wireServer() {
    const srv = this.server;
    srv.on('clients', (list) => { this._syncServices(); this.emit('clients', list); });
    srv.on_('hello', (c, m) => {
      c.deviceId = typeof m.deviceId === 'string' ? m.deviceId.slice(0, 40) : '';
      if (typeof m.name === 'string' && m.name.trim()) c.name = m.name.trim().slice(0, 40);
      c.w = Number(m.w) || 0; c.h = Number(m.h) || 0; c.preview = !!m.preview;
      this.emit('clients', srv.list());
      const off = this.store.settings().deckOff;
      return { ok: true, config: this.publicConfig(), state: this.buttonStates(), metrics: this.metrics.latest, weather: this.weather.snapshot(), media: this.media.snapshot(), locked: !!this.locked, off: !!off && !c.preview, pin: this.pin.has() };
    });
    srv.on_('page', (c, m) => { c.page = typeof m.page === 'string' ? m.page.slice(0, 40) : ''; this._syncServices(); this.emit('clients', srv.list()); return null; });
    // controles da página "Tocando agora"
    srv.on_('mkey', async (c, m) => {
      if (!['playpause', 'next', 'prev', 'volup', 'voldown', 'mute', 'stop'].includes(m.key)) return { ok: false, error: 'Tecla inválida' };
      const r = await this.actions.run({ type: 'media', key: m.key }, { key: 'media', deviceId: c.deviceId });
      return { ok: !!r.ok, error: r.error || '' };
    });
    srv.on_('press', (c, m) => this.press(c, m));
    srv.on_('profile', (c, m) => this.setProfile(String(m.id || ''), true));
    srv.on_('cancelOff', () => this.cancelPowerOff());
  }

  // bandas de áudio (0..255) vindas da janela do PC; vão só para quem está no visualizador
  pushAudio(bands) {
    if (!this.server || !this.audioWanted || !Array.isArray(bands)) return;
    const b = bands.slice(0, 64).map((v) => Math.max(0, Math.min(255, v | 0)));
    const vis = this._audioPages();
    this.server.broadcast({ t: 'audio', b }, (c) => vis.has(c.page));
  }

  async press(client, m) {
    const pageId = String(m.page || ''); const btnId = String(m.button || '');
    const b = this.store.findButton(pageId, btnId);
    if (!b) return { ok: false, error: 'Botão não encontrado (a configuração mudou?)' };
    if (b.protect) {
      if (!this.pin.has()) return { ok: false, error: 'Defina um PIN em Ajustes › Segurança' };
      if (!m.pin) return { ok: false, needPin: true };
      const chk = this.pin.check(m.pin);
      if (!chk.ok) return { ok: false, needPin: true, wrong: true, error: chk.locked ? 'Muitas tentativas. Aguarde ' + chk.locked + ' s' : 'PIN incorreto' };
    }
    const long = !!m.long && b.longAction.type !== 'none';
    let action = long ? b.longAction : b.action;
    const tg = b.toggle;
    let flipTo = null;
    if (!long && tg.enabled && !tg.bind) {
      const on = !!this.toggles.get(b.id);
      if (on && tg.offAction.type !== 'none') action = tg.offAction;
      flipTo = !on;
    }
    const ctx = { key: b.id, long, deviceId: client.deviceId, pageId };
    const p = this.actions.run(action, ctx);
    if (action.type === 'macro') setTimeout(() => this._pushState(), 20);   // mostra "rodando"
    const r = await p;
    if (flipTo !== null && r.ok) { this.toggles.set(b.id, flipTo); }
    if (flipTo !== null || action.type === 'macro') this._pushState();
    this.emit('press', { button: b, long, result: r, device: client.name });
    return { ok: !!r.ok, error: r.error || '', nav: r.nav || null, counter: r.counter, cancelled: !!r.cancelled };
  }

  setProfile(id, manual) {
    if (!this.store.get().profiles.some((p) => p.id === id)) return { ok: false, error: 'Perfil não encontrado' };
    if (manual) this.watcher.manual(90000);
    this.store.setActiveProfile(id);
    return { ok: true };
  }

  // ---------- celular conectado por USB ----------
  async _reverseAll() { for (const d of this.adb.devices.values()) if (d.state === 'device') await this.adb.ensureReverse(d.serial, this.server.port); }

  async _onPhone(dev) {
    const s = this.store.settings();
    await this.adb.ensureReverse(dev.serial, this.server.port);
    if (s.deckOff) return;
    if (s.keepScreenOn) await this.adb.stayAwake(dev.serial, true);
    if (!s.autoOpenOnPhone) return;
    await new Promise((r) => setTimeout(r, 2500));      // se o painel já estava aberto, ele reconecta sozinho pelo túnel
    const usbClients = this.server.list().filter((c) => !c.lan).length;
    const usbPhones = Array.from(this.adb.devices.values()).filter((d) => d.state === 'device').length;
    if (usbClients < usbPhones) await this.sendToPhone(dev.serial);
  }

  async sendToPhone(serial) {
    const list = serial ? [serial] : Array.from(this.adb.devices.values()).filter((d) => d.state === 'device').map((d) => d.serial);
    if (!list.length) return { ok: false, error: 'Nenhum celular conectado por USB' };
    const results = [];
    for (const sr of list) {
      if (this.sending.has(sr)) continue;
      this.sending.add(sr);
      try {
        await this.adb.ensureReverse(sr, this.server.port);
        await this.adb.wake(sr);
        const before = this.server.clientCount;
        const dev = this.adb.devices.get(sr) || {}; const mode = this.store.settings().phoneClient;
        const useApp = mode !== 'browser' && !!dev.app;
        if (mode === 'app' && !dev.app) { results.push({ serial: sr, ok: false, error: 'O app Douglas Desk não está instalado neste celular' }); continue; }
        const r = useApp ? await this.adb.launchApp(sr, this.server.port) : await this.adb.launch(sr, 'http://localhost:' + this.server.port + '/', this.store.settings().phoneBrowser);
        if (r.ok && !useApp && this.store.settings().autoFullscreenTap) {
          const t0 = Date.now(); while (Date.now() - t0 < 12000 && this.server.clientCount <= before) await new Promise((res) => setTimeout(res, 250));
          if (this.server.clientCount > before) { await new Promise((res) => setTimeout(res, 700)); await this.adb.tapCenter(sr); }
        }
        results.push(Object.assign({ serial: sr }, r));
      } finally { this.sending.delete(sr); }
    }
    const ok = results.some((r) => r.ok);
    return ok ? { ok: true, results } : { ok: false, error: (results.find((r) => r.error) || {}).error || 'Não consegui abrir o painel no celular', results };
  }

  // ---------- liga/desliga o painel ----------
  powerState() { return { off: !!this.store.settings().deckOff, closing: !!this.closing }; }

  powerOff() {
    if (this.closing) return { ok: true };
    const sec = this.store.settings().offSeconds;
    this.store.setSettings({ deckOff: true });
    this.server.broadcast({ t: 'bye', sec });
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        this.closing = null;
        for (const d of this.adb.devices.values()) {
          if (d.state !== 'device') continue;
          try {
            await this.adb.stayAwake(d.serial, false);
            const fg = await this.adb.foregroundPackage(d.serial);
            if (fg && ((d.browsers || []).includes(fg) || fg === APP_PACKAGE)) await this.adb.forceStop(d.serial, fg);
            await this.adb.home(d.serial); await this.adb.screenOff(d.serial);
          } catch (_) { /* */ }
        }
        this.emit('power', this.powerState()); resolve({ ok: true });
      }, sec * 1000 + 300);
      this.closing = { timer, resolve };
      this.emit('power', this.powerState());
    });
  }

  cancelPowerOff() {
    if (!this.closing) return { ok: false };
    clearTimeout(this.closing.timer); this.closing.resolve({ ok: false, cancelled: true }); this.closing = null;
    this.store.setSettings({ deckOff: false }); this.server.broadcast({ t: 'byecancel' });
    this.emit('power', this.powerState());
    return { ok: true };
  }

  async powerOn() {
    this.store.setSettings({ deckOff: false });
    for (const d of this.adb.devices.values()) if (d.state === 'device' && this.store.settings().keepScreenOn) await this.adb.stayAwake(d.serial, true);
    this.emit('power', this.powerState());
    return this.sendToPhone();
  }

  async togglePower() {
    const st = this.powerState();
    if (st.closing) return this.cancelPowerOff();
    if (st.off) return this.powerOn();
    return this.powerOff();
  }

  // ---------- Wi-Fi ----------
  lanUrls() {
    const s = this.store.settings(); const out = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list || []) {
      if (i.family !== 'IPv4' || i.internal) continue;
      let score = /virtual|vmware|vbox|vethernet|wsl|hyper-v|docker|bluetooth|tailscale|zerotier|vpn|tap/i.test(name) ? 100 : 0;
      if (/wi-?fi|wlan|wireless|sem fio/i.test(name)) score -= 5;
      if (i.address.startsWith('169.254.')) score += 50; else if (!i.address.startsWith('192.168.')) score += 2;
      out.push({ name, score, url: 'http://' + i.address + ':' + this.server.port + '/?k=' + s.lanKey });
    }
    return out.sort((a, b) => a.score - b.score).map(({ name, url }) => ({ name, url }));
  }

  // conteúdo do QR code lido pelo app Android
  appPairUrl() {
    const s = this.store.settings();
    const hosts = this.lanUrls().map((u) => new URL(u.url).hostname).slice(0, 6);
    return 'douglasdesk://pair?v=1&id=' + s.deskId + '&n=' + encodeURIComponent(this.pcName) + '&p=' + this.server.port + '&k=' + s.lanKey + '&h=' + hosts.join(',');
  }

  async installApp(serial) {
    const list = serial ? [serial] : Array.from(this.adb.devices.values()).filter((d) => d.state === 'device').map((d) => d.serial);
    if (!list.length) return { ok: false, error: 'Nenhum celular conectado por USB' };
    if (!this.apk()) return { ok: false, error: 'O APK do app não veio com esta versão' };
    for (const sr of list) { const r = await this.adb.installApp(sr, this.apk()); if (!r.ok) return r; }
    return { ok: true };
  }

  state() {
    return {
      version: this.version, platform: this.platform, port: this.server ? this.server.port : 0,
      adb: this.adb.snapshot(), clients: this.server ? this.server.list() : [], power: this.powerState(),
      obs: this.obs.snapshot(), activeProfile: this.store.get().activeProfile, lastForeground: this.watcher.last,
      pin: this.pin.has(), secure: this.secrets.available(), apk: !!this.apk(), pcName: this.pcName
    };
  }
}

module.exports = { Desk, PUBLIC_SETTINGS };
