'use strict';
// Douglas Desk — detecção de celulares por USB (vários ao mesmo tempo), túnel reverso e abertura do painel.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');

const PT_URL = {
  win32: 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip',
  darwin: 'https://dl.google.com/android/repository/platform-tools-latest-darwin.zip',
  linux: 'https://dl.google.com/android/repository/platform-tools-latest-linux.zip'
};
const BROWSERS = {
  chrome: 'com.android.chrome', samsung: 'com.sec.android.app.sbrowser', firefox: 'org.mozilla.firefox', edge: 'com.microsoft.emmx'
};
const APP_PACKAGE = 'com.douglaslopes.desk';
const KNOWN_BROWSERS = new Set(Object.values(BROWSERS).concat(['com.chrome.beta', 'com.opera.browser', 'com.brave.browser', 'com.kiwibrowser.browser', 'com.duckduckgo.mobile.android']));

function defaultExec(file, args, opts) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: (opts && opts.timeout) || 8000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || (err && err.message) || '') });
    });
  });
}

function parseDevices(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^(\S+)\s+(device|unauthorized|offline|recovery|sideload|bootloader|authorizing|no permissions)\b(.*)$/);
    if (!m) continue;
    const info = {};
    for (const kv of m[3].trim().split(/\s+/)) { const i = kv.indexOf(':'); if (i > 0) info[kv.slice(0, i)] = kv.slice(i + 1); }
    out.push({ serial: m[1], state: m[2] === 'authorizing' ? 'unauthorized' : m[2], model: (info.model || '').replace(/_/g, ' '), transport: info.transport_id || '', usb: info.usb || '', wifi: /:\d+$/.test(m[1]) || /^adb-.*_adb-tls-connect/.test(m[1]) });
  }
  return out;
}

const parseBattery = (s) => { const m = /level:\s*(\d+)/.exec(s); const c = /(AC|USB|Wireless) powered:\s*true/i.test(s); return m ? { level: Number(m[1]), charging: c } : null; };

class AdbManager extends EventEmitter {
  constructor({ candidates, exec, sleep } = {}) {
    super();
    this.candidates = candidates || [];
    this.exec = exec || defaultExec;
    this.sleep = sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.path = ''; this.timer = null; this.busy = false; this.status = 'searching'; this.error = '';
    this.devices = new Map();   // serial -> { serial, state, model, name, android, battery, transport, browsers }
    this.lastRestart = 0;
  }

  snapshot() { return { status: this.status, error: this.error, adbPath: this.path, devices: Array.from(this.devices.values()).map((d) => Object.assign({}, d)) }; }

  async resolve() {
    for (const c of this.candidates) { try { if (c && fs.existsSync(c)) { this.path = c; return c; } } catch (_) { /* */ } }
    const r = await this.exec('adb', ['version'], { timeout: 4000 });
    this.path = r.code === 0 && /Android Debug Bridge/i.test(r.stdout) ? 'adb' : '';
    return this.path;
  }

  run(args, opts) { return this.exec(this.path, opts && opts.serial ? ['-s', opts.serial].concat(args) : args, opts); }
  shell(serial, cmd, timeout) { return this.run(['shell', cmd], { serial, timeout: timeout || 6000 }); }

  start(interval) { this.stop(); this.timer = setInterval(() => this.poll(), interval || 2000); if (this.timer.unref) this.timer.unref(); return this.poll(); }
  stop() { clearInterval(this.timer); this.timer = null; }

  _status(s, err) { if (s !== this.status || (err || '') !== this.error) { this.status = s; this.error = err || ''; this.emit('change', this.snapshot()); } }

  async poll() {
    if (this.busy) return; this.busy = true;
    try {
      if (!this.path) await this.resolve();
      if (!this.path) { this._drop(); return this._status('no-adb'); }
      const r = await this.run(['devices', '-l'], { timeout: 12000 });
      if (r.code !== 0) {
        if (Date.now() - this.lastRestart > 15000) { this.lastRestart = Date.now(); await this.run(['start-server'], { timeout: 15000 }); }
        return this._status('adb-error', r.stderr.slice(0, 200));
      }
      const list = parseDevices(r.stdout);
      const seen = new Set();
      let changed = false;
      for (const d of list) {
        seen.add(d.serial);
        const prev = this.devices.get(d.serial);
        const reconnected = prev && prev.state === 'device' && d.transport && prev.transport && prev.transport !== d.transport;
        if (!prev || prev.state !== d.state || reconnected) {
          const dev = Object.assign({}, prev || {}, d, { name: (prev && prev.name) || d.model || d.serial });
          if (d.state === 'device') Object.assign(dev, await this.info(d.serial, d.model));
          this.devices.set(d.serial, dev); changed = true;
          if (d.state === 'device') this.emit('connected', Object.assign({}, dev));
        }
      }
      for (const s of Array.from(this.devices.keys())) if (!seen.has(s)) { const d = this.devices.get(s); this.devices.delete(s); changed = true; this.emit('disconnected', d); }
      // bateria a cada ~30 s
      if (Date.now() - (this._batAt || 0) > 30000) { this._batAt = Date.now(); for (const d of this.devices.values()) if (d.state === 'device') { const b = parseBattery((await this.shell(d.serial, 'dumpsys battery', 4000)).stdout); if (b) { d.battery = b; changed = true; } } }
      const anyReady = Array.from(this.devices.values()).some((d) => d.state === 'device');
      const anyUnauth = Array.from(this.devices.values()).some((d) => d.state === 'unauthorized');
      this._status(anyReady ? 'connected' : anyUnauth ? 'unauthorized' : this.devices.size ? 'offline' : 'searching');
      if (changed) this.emit('change', this.snapshot());
    } finally { this.busy = false; }
  }

  _drop() { for (const d of this.devices.values()) this.emit('disconnected', d); if (this.devices.size) { this.devices.clear(); this.emit('change', this.snapshot()); } }

  async info(serial, model) {
    const r = await this.shell(serial, 'getprop ro.product.marketname; getprop ro.product.model; getprop ro.build.version.release; getprop ro.product.manufacturer; pm list packages', 8000);
    const lines = r.stdout.split(/\r?\n/);
    const [market, mdl, android, maker] = lines.slice(0, 4).map((s) => s.trim());
    const pkgs = new Set(lines.filter((l) => l.startsWith('package:')).map((l) => l.slice(8).trim()));
    const browsers = Array.from(KNOWN_BROWSERS).filter((p) => pkgs.has(p));
    const app = pkgs.has(APP_PACKAGE) ? await this.appVersion(serial) : '';
    const name = market || ((maker && mdl && !mdl.toLowerCase().startsWith(maker.toLowerCase())) ? maker.charAt(0).toUpperCase() + maker.slice(1) + ' ' + mdl : mdl) || model || serial;
    return { name, android: android || '', browsers, app };
  }

  async appVersion(serial) {
    const r = await this.shell(serial, 'dumpsys package ' + APP_PACKAGE + ' | grep -m1 versionName');
    const m = /versionName=([\w.-]+)/.exec(r.stdout); return m ? m[1] : '?';
  }

  // instala (ou atualiza) o app Android pelo cabo
  async installApp(serial, apkPath) {
    if (!apkPath || !fs.existsSync(apkPath)) return { ok: false, error: 'O APK do app não veio com esta versão' };
    const r = await this.run(['install', '-r', apkPath], { serial, timeout: 180000 });
    const out = (r.stdout + r.stderr).trim();
    if (!/Success/.test(out)) {
      if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(out)) return { ok: false, error: 'Já existe outra versão do app assinada com outra chave. Desinstale o Douglas Desk do celular e tente de novo.' };
      if (/INSTALL_FAILED_USER_RESTRICTED|USER_RESTRICTED/.test(out)) return { ok: false, error: 'O celular bloqueou: ative “Instalar via USB” nas Opções do desenvolvedor (Xiaomi/Redmi) e tente de novo.' };
      return { ok: false, error: out.split('\n').pop().slice(0, 200) || 'Falhou' };
    }
    const dev = this.devices.get(serial); if (dev) { dev.app = await this.appVersion(serial); this.emit('change', this.snapshot()); }
    return { ok: true };
  }

  // abre o app Douglas Desk já apontando para o PC pelo túnel USB
  async launchApp(serial, port) {
    const r = await this.run(['shell', 'am', 'start', '-n', APP_PACKAGE + '/.MainActivity', '-a', 'android.intent.action.VIEW', '-d', "'douglasdesk://usb?p=" + Number(port) + "'"], { serial, timeout: 8000 });
    return { ok: r.code === 0 && !/Error/i.test(r.stdout + r.stderr), pkg: APP_PACKAGE, app: true };
  }

  async ensureReverse(serial, port) {
    const r = await this.run(['reverse', 'tcp:' + port, 'tcp:' + port], { serial, timeout: 6000 });
    return r.code === 0;
  }
  wake(serial) { return this.shell(serial, 'input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); }
  stayAwake(serial, on) { return this.shell(serial, 'svc power stayon ' + (on ? 'usb' : 'false')); }
  screenOff(serial) { return this.shell(serial, 'input keyevent KEYCODE_SLEEP'); }
  home(serial) { return this.shell(serial, 'input keyevent KEYCODE_HOME'); }
  forceStop(serial, pkg) { return /^[a-z0-9_.]+$/i.test(pkg) ? this.shell(serial, 'am force-stop ' + pkg) : null; }
  async foregroundPackage(serial) {
    const r = await this.shell(serial, "dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | head -n 1");
    const m = /\s([a-z0-9_.]+)\/[^\s}]+/i.exec(r.stdout); return m ? m[1] : '';
  }
  // toca no meio da tela: navegadores só entram em tela cheia depois de um toque
  async tapCenter(serial) {
    const r = await this.shell(serial, 'wm size');
    const m = /(\d+)x(\d+)\s*$/m.exec(r.stdout); if (!m) return;
    await this.shell(serial, 'input tap ' + Math.round(m[1] / 2) + ' ' + Math.round(m[2] / 2));
  }

  pickBrowser(dev, pref) {
    if (pref && pref !== 'auto' && BROWSERS[pref] && (!dev.browsers || dev.browsers.includes(BROWSERS[pref]))) return BROWSERS[pref];
    const list = dev.browsers || [];
    return list.find((p) => p === BROWSERS.chrome) || list[0] || '';
  }

  async launch(serial, url, pref) {
    const dev = this.devices.get(serial) || {};
    const pkg = this.pickBrowser(dev, pref);
    const safeUrl = String(url).replace(/[^a-zA-Z0-9:/?&=._~%-]/g, '');
    const args = ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', "'" + safeUrl + "'"].concat(pkg ? ['-p', pkg] : []);
    const r = await this.run(args, { serial, timeout: 8000 });
    return { ok: r.code === 0 && !/Error/i.test(r.stdout + r.stderr), pkg };
  }

  // conectar por Wi-Fi (adb pair/connect, Android 11+)
  async pair(hostPort, code) { if (!/^[\w.:-]+:\d+$/.test(hostPort) || !/^\d{6}$/.test(code)) return { ok: false, error: 'Endereço ou código inválido' }; const r = await this.run(['pair', hostPort, code], { timeout: 15000 }); return { ok: /Successfully/i.test(r.stdout), error: r.stdout.trim() || r.stderr.trim() }; }
  async connect(hostPort) { if (!/^[\w.:-]+:\d+$/.test(hostPort)) return { ok: false, error: 'Endereço inválido' }; const r = await this.run(['connect', hostPort], { timeout: 10000 }); return { ok: /connected/i.test(r.stdout) && !/fail|unable/i.test(r.stdout), error: r.stdout.trim() }; }

  async restartServer() { await this.run(['kill-server'], { timeout: 8000 }); await this.sleep(500); await this.run(['start-server'], { timeout: 15000 }); this._drop(); return this.poll(); }
}

// Baixa as platform-tools do Google e extrai só o necessário
async function downloadPlatformTools(destDir, { fetchFn, platform } = {}) {
  const plat = platform || process.platform;
  const url = PT_URL[plat]; if (!url) throw new Error('Sistema não suportado');
  fs.mkdirSync(destDir, { recursive: true });
  const zip = path.join(destDir, 'platform-tools.zip');
  const r = await (fetchFn || fetch)(url);
  if (!r.ok) throw new Error('Download falhou: HTTP ' + r.status);
  fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  const q = (s) => "'" + s.replace(/'/g, "''") + "'";   // aspas do PowerShell
  if (plat === 'win32') await defaultExec('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -Force -LiteralPath ' + q(zip) + ' -DestinationPath ' + q(destDir)], { timeout: 120000 });
  else await defaultExec('unzip', ['-o', zip, '-d', destDir], { timeout: 120000 });
  try { fs.unlinkSync(zip); } catch (_) { /* */ }
  const exe = path.join(destDir, 'platform-tools', plat === 'win32' ? 'adb.exe' : 'adb');
  if (!fs.existsSync(exe)) throw new Error('Não encontrei o adb depois de extrair');
  if (plat !== 'win32') fs.chmodSync(exe, 0o755);
  return exe;
}

module.exports = { APP_PACKAGE, AdbManager, parseDevices, parseBattery, downloadPlatformTools, KNOWN_BROWSERS, BROWSERS };
