'use strict';
// Douglas Desk — troca de perfil automática conforme o programa em primeiro plano (ex.: abriu o OBS → perfil "Live").
const EventEmitter = require('events');

// devolve o id do perfil que casa com o processo, ou null
function matchProfile(profiles, fg) {
  if (!fg || !fg.process) return null;
  const proc = fg.process.toLowerCase(); const base = proc.replace(/\.exe$/, ''); const title = (fg.title || '').toLowerCase();
  for (const p of profiles) {
    for (const m of p.match || []) {
      const mm = m.replace(/\.exe$/, '');
      if (mm === base || m === proc) return p.id;
      if (m.startsWith('title:') && title.includes(m.slice(6).trim())) return p.id;
    }
  }
  return null;
}

class ProfileWatcher extends EventEmitter {
  constructor({ input, store, intervalMs = 1200, selfProcess }) {
    super(); this.input = input; this.store = store; this.intervalMs = intervalMs;
    this.selfProcess = (selfProcess || '').toLowerCase();
    this.timer = null; this.last = null; this.fallback = null; this.busy = false; this.manualUntil = 0;
  }
  start() { if (this.timer) return; this.timer = setInterval(() => this.tick(), this.intervalMs); if (this.timer.unref) this.timer.unref(); }
  stop() { clearInterval(this.timer); this.timer = null; }
  // quem trocou na mão ganha prioridade por um tempo
  manual(ms) { this.manualUntil = Date.now() + (ms || 60000); }

  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      const cfg = this.store.get();
      if (!cfg.settings.autoProfiles || !cfg.profiles.some((p) => p.match.length)) return;
      const fg = await this.input.foreground();
      if (!fg || !fg.process) return;
      if (this.selfProcess && fg.process === this.selfProcess) return;   // a própria janela do Douglas Desk não conta
      if (this.last && this.last.process === fg.process) return;
      this.last = fg; this.emit('foreground', fg);
      if (Date.now() < this.manualUntil) return;
      const hit = matchProfile(cfg.profiles, fg);
      const unmatched = cfg.profiles.find((p) => !p.match.length);
      if (hit) {
        if (!this.fallback && cfg.activeProfile !== hit && !(cfg.profiles.find((p) => p.id === cfg.activeProfile) || {}).match.length) this.fallback = cfg.activeProfile;
        if (this.store.setActiveProfile(hit)) this.emit('switched', hit, fg);
      } else if (this.fallback || unmatched) {
        // saiu do programa: volta para o perfil de antes
        const back = this.fallback || unmatched.id; this.fallback = null;
        const cur = cfg.profiles.find((p) => p.id === cfg.activeProfile);
        if (cur && cur.match.length && this.store.setActiveProfile(back)) this.emit('switched', back, fg);
      }
    } catch (_) { /* */ } finally { this.busy = false; }
  }
}

module.exports = { ProfileWatcher, matchProfile };
