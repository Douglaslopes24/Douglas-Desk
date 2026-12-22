'use strict';
// Douglas Desk — executa as ações dos botões. Cada tipo é um "handler" registrado; macros encadeiam ações.
const path = require('path');
const { spawn } = require('child_process');
const { MEDIA_VK } = require('../platform/keys');

const SYSTEM_WIN = {
  lock: { exe: 'rundll32.exe', args: ['user32.dll,LockWorkStation'], label: 'Bloquear o PC' },
  sleep: { exe: 'rundll32.exe', args: ['powrprof.dll,SetSuspendState', '0,1,0'], label: 'Suspender' },
  shutdown: { exe: 'shutdown.exe', args: ['/s', '/t', '15'], label: 'Desligar (15 s)' },
  restart: { exe: 'shutdown.exe', args: ['/r', '/t', '15'], label: 'Reiniciar (15 s)' },
  cancelshutdown: { exe: 'shutdown.exe', args: ['/a'], label: 'Cancelar desligamento' },
  logoff: { exe: 'shutdown.exe', args: ['/l'], label: 'Sair da conta' },
  taskmgr: { start: 'taskmgr.exe', label: 'Gerenciador de Tarefas' },
  explorer: { start: 'explorer.exe', label: 'Explorador de Arquivos' },
  calc: { start: 'calc.exe', label: 'Calculadora' },
  notepad: { start: 'notepad.exe', label: 'Bloco de Notas' },
  settings: { start: 'ms-settings:', label: 'Configurações do Windows' },
  sound: { start: 'ms-settings:sound', label: 'Configurações de som' },
  terminal: { start: 'wt.exe', label: 'Terminal' },
  screenshot: { keys: 'win+shift+s', label: 'Captura de tela' },
  desktop: { keys: 'win+d', label: 'Mostrar área de trabalho' },
  runbox: { keys: 'win+r', label: 'Executar (Win+R)' },
  taskview: { keys: 'win+tab', label: 'Visão de tarefas' },
  emoji: { keys: 'win+.', label: 'Painel de emojis' },
  clipboard: { keys: 'win+v', label: 'Histórico da área de transferência' },
  micmute: { keys: 'win+alt+k', label: 'Microfone mudo (chamadas)' },
  recordclip: { keys: 'win+alt+r', label: 'Gravar clipe (Xbox Game Bar)' },
  deckoff: { hook: 'deckOff', label: 'Desligar o painel do celular' }
};
const SYSTEM_LABELS = Object.fromEntries(Object.entries(SYSTEM_WIN).map(([k, v]) => [k, v.label]));

const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal && signal.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

function splitArgs(s) {
  const out = []; const re = /"([^"]*)"|(\S+)/g; let m;
  while ((m = re.exec(String(s || '')))) out.push(m[1] != null ? m[1] : m[2]);
  return out;
}

class ActionEngine {
  constructor({ input, shell, obs, store, fetchFn, hooks, spawnFn, platform, dir, log }) {
    this.input = input; this.shell = shell; this.obs = obs; this.store = store;
    this.fetchFn = fetchFn || ((u, o) => fetch(u, o));
    this.hooks = hooks || {}; this.spawnFn = spawnFn || spawn; this.platform = platform || process.platform;
    this.dir = dir; this.log = log || (() => {});
    this.running = new Map();   // macros em andamento (chave do botão -> AbortController)
    this.handlers = {};
    this._registerBuiltins();
  }

  register(type, fn) { this.handlers[type] = fn; }

  // ctx: { key (id do botão), deviceId, pageId } — devolve { ok, error?, nav?, counter? }
  async run(action, ctx) {
    ctx = ctx || {};
    if (!action || action.type === 'none') return { ok: true };
    const h = this.handlers[action.type];
    if (!h) return { ok: false, error: 'Ação desconhecida: ' + action.type };
    const t0 = Date.now();
    let r;
    try { r = (await h(action, ctx)) || { ok: true }; } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    this.log({ at: t0, ms: Date.now() - t0, type: action.type, ok: r.ok, error: r.error || '', device: ctx.deviceId || '' });
    return r;
  }

  _spawn(exe, args, opts) {
    return new Promise((resolve) => {
      let child;
      try { child = this.spawnFn(exe, args, Object.assign({ detached: true, stdio: 'ignore', windowsHide: true }, opts)); } catch (e) { return resolve({ ok: false, error: String(e.message || e) }); }
      let done = false;
      child.on('error', (e) => { if (!done) { done = true; resolve({ ok: false, error: e.code === 'ENOENT' ? 'Programa não encontrado: ' + exe : String(e.message || e) }); } });
      child.on('spawn', () => { if (!done) { done = true; try { child.unref(); } catch (_) { /* */ } resolve({ ok: true }); } });
    });
  }

  _start(target) {
    if (this.platform === 'win32') return this._spawn('cmd.exe', ['/c', 'start', '""', target]);
    if (this.platform === 'darwin') return this._spawn('open', [target]);
    return this._spawn('xdg-open', [target]);
  }

  _registerBuiltins() {
    this.register('hotkey', (a) => (a.keys ? this.input.hotkey(a.keys) : { ok: false, error: 'Sem teclas configuradas' }));

    this.register('text', async (a) => {
      if (!a.text) return { ok: false, error: 'Texto vazio' };
      const r = await this.input.type(a.text);
      if (r.ok && a.enter) await this.input.hotkey('enter');
      return r;
    });

    this.register('media', (a) => {
      if (this.platform === 'win32' && this.input.pressCodes) return this.input.pressCodes([MEDIA_VK[a.key]]);
      const map = { playpause: 'XF86AudioPlay', next: 'XF86AudioNext', prev: 'XF86AudioPrev', stop: 'XF86AudioStop', volup: 'XF86AudioRaiseVolume', voldown: 'XF86AudioLowerVolume', mute: 'XF86AudioMute' };
      return this.platform === 'linux' ? this._spawn('xdotool', ['key', map[a.key]], { detached: false }) : { ok: false, error: 'Teclas de mídia só no Windows/Linux' };
    });

    this.register('url', (a) => {
      if (!a.url) return { ok: false, error: 'Endereço vazio' };
      if (!/^(https?|mailto|tel|steam|spotify|discord|ms-settings|obsidian|vscode|zoommtg|slack|msteams):/i.test(a.url)) return { ok: false, error: 'Tipo de link não permitido' };
      return this.shell.openExternal(a.url).then(() => ({ ok: true }), (e) => ({ ok: false, error: String(e.message || e) }));
    });

    this.register('app', async (a) => {
      if (!a.path) return { ok: false, error: 'Escolha o programa' };
      if (/\.(lnk|url)$/i.test(a.path) || !a.args) {
        const err = await this.shell.openPath(a.path);
        return err ? { ok: false, error: err } : { ok: true };
      }
      return this._spawn(a.path, splitArgs(a.args), { cwd: path.dirname(a.path) });
    });

    this.register('system', async (a) => {
      const s = SYSTEM_WIN[a.cmd];
      if (!s) return { ok: false, error: 'Comando de sistema desconhecido' };
      if (s.hook) return this.hooks[s.hook] ? this.hooks[s.hook]() : { ok: false, error: 'Indisponível' };
      if (s.keys) return this.input.hotkey(s.keys);
      if (this.platform !== 'win32') return { ok: false, error: 'Comando disponível só no Windows' };
      if (s.start) return this._start(s.start);
      return this._spawn(s.exe, s.args);
    });

    this.register('command', (a) => {
      if (!this.store.settings().allowCommands) return { ok: false, error: 'Comandos estão desativados (Ajustes › Segurança)' };
      if (!a.cmd) return { ok: false, error: 'Comando vazio' };
      if (this.platform === 'win32') return this._spawn('cmd.exe', ['/d', '/s', '/c', a.cmd], { windowsHide: a.hidden !== false, shell: false, windowsVerbatimArguments: true });
      return this._spawn('/bin/sh', ['-c', a.cmd]);
    });

    this.register('http', async (a) => {
      if (!a.url) return { ok: false, error: 'URL vazia' };
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
      try {
        const opts = { method: a.method, headers: Object.assign({}, a.headers), signal: ctl.signal };
        if (a.body && a.method !== 'GET') { opts.body = a.body; if (!Object.keys(opts.headers).some((k) => k.toLowerCase() === 'content-type')) opts.headers['content-type'] = /^\s*[[{]/.test(a.body) ? 'application/json' : 'text/plain'; }
        const r = await this.fetchFn(a.url, opts);
        return r.ok ? { ok: true, status: r.status } : { ok: false, error: 'Resposta HTTP ' + r.status };
      } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'Tempo esgotado' : String(e.message || e) }; } finally { clearTimeout(t); }
    });

    this.register('obs', (a) => (this.obs ? this.obs.command(a.cmd, a.arg) : { ok: false, error: 'OBS indisponível' }));

    this.register('sound', (a) => {
      if (!a.file) return { ok: false, error: 'Escolha o arquivo de som' };
      if (this.platform === 'win32') {
        const ps = "Add-Type -AssemblyName PresentationCore; $p = New-Object System.Windows.Media.MediaPlayer; $p.Open([uri]$env:DD_SND); $p.Volume = [double]$env:DD_VOL; $p.Play(); Start-Sleep -Milliseconds 400; while ($p.NaturalDuration.HasTimeSpan -eq $false) { Start-Sleep -Milliseconds 100 }; Start-Sleep -Seconds ([math]::Ceiling($p.NaturalDuration.TimeSpan.TotalSeconds))";
        return this._spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: Object.assign({}, process.env, { DD_SND: a.file, DD_VOL: String((a.volume == null ? 100 : a.volume) / 100) }) });
      }
      return this.platform === 'darwin' ? this._spawn('afplay', ['-v', String((a.volume == null ? 100 : a.volume) / 100), a.file]) : this._spawn('paplay', [a.file]);
    });

    this.register('delay', async (a, ctx) => { await sleep(a.ms, ctx.signal); return { ok: true }; });

    // navegação é resolvida no celular que apertou
    this.register('page', (a) => ({ ok: true, nav: { page: a.target } }));
    this.register('profile', (a) => (this.hooks.setProfile ? this.hooks.setProfile(a.target) : { ok: false, error: 'Indisponível' }));

    this.register('counter', (a, ctx) => {
      const key = ctx.key || 'global'; const cur = Number(this.store.get().counters[key] || 0);
      const next = Math.max(a.min, Math.min(a.max, cur + a.step));
      this.store.setCounter(key, next);
      return { ok: true, counter: next };
    });

    // macro: passos em sequência (ou todos juntos). Apertar de novo enquanto roda = cancelar.
    this.register('macro', async (a, ctx) => {
      const key = ctx.key ? ctx.key + (ctx.long ? ':long' : '') : null;
      if (key && this.running.has(key)) { this.running.get(key).abort(); this.running.delete(key); return { ok: true, cancelled: true }; }
      const ctl = new AbortController();
      if (key) this.running.set(key, ctl);
      const sub = Object.assign({}, ctx, { signal: ctl.signal, key: undefined });
      let nav = null; const errors = [];
      try {
        if (a.parallel) {
          const rs = await Promise.all(a.steps.map((s) => this.run(s, sub)));
          rs.forEach((r, i) => { if (!r.ok) errors.push((i + 1) + ': ' + r.error); if (r.nav) nav = r.nav; });
        } else {
          for (let i = 0; i < a.steps.length; i++) {
            if (ctl.signal.aborted) break;
            const r = await this.run(a.steps[i], sub);
            if (r.nav) nav = r.nav;
            if (!r.ok) { errors.push('passo ' + (i + 1) + ': ' + r.error); break; }
            if (i < a.steps.length - 1 && a.steps[i + 1].type !== 'delay') await sleep(30, ctl.signal);   // dá tempo do sistema processar
          }
        }
      } finally { if (key && this.running.get(key) === ctl) this.running.delete(key); }
      if (ctl.signal.aborted) return { ok: true, cancelled: true };
      return errors.length ? { ok: false, error: 'Macro parou no ' + errors[0], nav } : { ok: true, nav };
    });
  }

  isRunning(key) { return this.running.has(key); }
  cancelAll() { for (const c of this.running.values()) c.abort(); this.running.clear(); }
}

module.exports = { ActionEngine, SYSTEM_LABELS, SYSTEM_WIN, splitArgs };
