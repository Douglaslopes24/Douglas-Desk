'use strict';
// Douglas Desk — cofre de senhas/tokens. Usa a criptografia do sistema (DPAPI no Windows) via safeStorage do Electron.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Secrets {
  constructor({ file, safeStorage }) { this.file = file; this.safe = safeStorage || null; this.data = {}; this._load(); }
  available() { try { return !!(this.safe && this.safe.isEncryptionAvailable()); } catch (_) { return false; } }
  _load() { try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch (_) { this.data = {}; } }
  _save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(this.data)); }
  has(ns, key) { return !!(this.data[ns] && this.data[ns][key]); }
  get(ns, key) {
    const v = this.data[ns] && this.data[ns][key];
    if (!v || !this.available()) return '';
    try { return this.safe.decryptString(Buffer.from(v, 'base64')); } catch (_) { return ''; }
  }
  set(ns, key, value) {
    if (!this.available()) return false;
    this.data[ns] = this.data[ns] || {};
    if (!value) delete this.data[ns][key];
    else this.data[ns][key] = this.safe.encryptString(String(value)).toString('base64');
    this._save();
    return true;
  }
}

// PIN guardado como hash scrypt (nunca o número em si)
class Pin {
  constructor(secrets) { this.s = secrets; this.fails = 0; this.lockedUntil = 0; }
  has() { return this.s.has('app', 'pin'); }
  set(pin) {
    if (!pin) return this.s.set('app', 'pin', '');
    const salt = crypto.randomBytes(12).toString('hex');
    return this.s.set('app', 'pin', salt + ':' + crypto.scryptSync(String(pin), salt, 32).toString('hex'));
  }
  // bloqueio progressivo contra tentativa e erro
  check(pin) {
    if (Date.now() < this.lockedUntil) return { ok: false, locked: Math.ceil((this.lockedUntil - Date.now()) / 1000) };
    const [salt, hash] = String(this.s.get('app', 'pin')).split(':');
    let ok = false;
    if (salt && hash) { const h = crypto.scryptSync(String(pin || ''), salt, 32); ok = crypto.timingSafeEqual(h, Buffer.from(hash, 'hex')); }
    if (ok) { this.fails = 0; return { ok: true }; }
    this.fails++;
    if (this.fails >= 5) { this.lockedUntil = Date.now() + Math.min(300, 15 * 2 ** (this.fails - 5)) * 1000; }
    return { ok: false };
  }
}

module.exports = { Secrets, Pin };
