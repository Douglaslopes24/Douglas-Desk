'use strict';
// Douglas Desk — guarda a configuração em disco: gravação atômica, backup rotativo e eventos de mudança.
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const S = require('./schema');

class Store extends EventEmitter {
  constructor(file, { debounceMs = 250, backups = 5 } = {}) {
    super();
    this.file = file; this.debounceMs = debounceMs; this.backups = backups;
    this.data = S.defaultConfig(); this._t = null;
  }

  load() {
    for (const f of [this.file, this.file + '.bak']) {
      try {
        if (!fs.existsSync(f)) continue;
        this.data = S.sanitizeConfig(JSON.parse(fs.readFileSync(f, 'utf8')));
        return this.data;
      } catch (_) { /* arquivo corrompido: tenta o backup */ }
    }
    this.data = S.defaultConfig();
    this.flush();
    return this.data;
  }

  get() { return this.data; }
  settings() { return this.data.settings; }
  profile(id) { return this.data.profiles.find((p) => p.id === (id || this.data.activeProfile)) || this.data.profiles[0]; }
  findPage(pageId, profileId) { return this.profile(profileId).pages.find((p) => p.id === pageId) || null; }
  findButton(pageId, buttonId, profileId) {
    const pg = this.findPage(pageId, profileId);
    return pg && pg.buttons ? pg.buttons.find((b) => b && b.id === buttonId) || null : null;
  }

  _commit(next, what) {
    this.data = S.sanitizeConfig(next);
    this._schedule();
    this.emit('change', what, this.data);
    return this.data;
  }

  setSettings(patch) { return this._commit(Object.assign({}, this.data, { settings: Object.assign({}, this.data.settings, patch) }), 'settings'); }
  setProfiles(profiles, activeProfile) { return this._commit(Object.assign({}, this.data, { profiles, activeProfile: activeProfile || this.data.activeProfile }), 'profiles'); }
  setActiveProfile(id) {
    if (id === this.data.activeProfile || !this.data.profiles.some((p) => p.id === id)) return false;
    this._commit(Object.assign({}, this.data, { activeProfile: id }), 'activeProfile');
    return true;
  }
  setCounter(key, value) { this.data.counters[key] = value; this._schedule(); this.emit('change', 'counters', this.data); }
  replace(raw) { return this._commit(raw, 'all'); }

  _schedule() { clearTimeout(this._t); this._t = setTimeout(() => this.flush(), this.debounceMs); if (this._t.unref) this._t.unref(); }

  // grava num arquivo temporário e troca: nunca deixa a configuração pela metade se o PC desligar no meio
  flush() {
    clearTimeout(this._t); this._t = null;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    try { if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak'); } catch (_) { /* */ }
    fs.renameSync(tmp, this.file);
    this._rotate();
  }

  // um backup por dia, guardando os últimos N
  _rotate() {
    try {
      const dir = path.join(path.dirname(this.file), 'backups');
      const name = 'config-' + new Date().toISOString().slice(0, 10) + '.json';
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, name);
      if (!fs.existsSync(dest)) fs.copyFileSync(this.file, dest);
      const all = fs.readdirSync(dir).filter((f) => /^config-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of all.slice(0, Math.max(0, all.length - this.backups))) fs.unlinkSync(path.join(dir, f));
    } catch (_) { /* backup é opcional */ }
  }
}

module.exports = { Store };
