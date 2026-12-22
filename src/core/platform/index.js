'use strict';
// Douglas Desk — entrada no sistema (teclas, texto, programa em primeiro plano).
// Windows: SendInput direto da user32.dll (koffi), sem abrir PowerShell.
// macOS: osascript. Linux: xdotool.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { parseKeys } = require('./keys');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Windows: chama SendInput/GetForegroundWindow da user32.dll diretamente (koffi), sem PowerShell nem script.
const KEYEVENTF_EXTENDEDKEY = 1, KEYEVENTF_KEYUP = 2, KEYEVENTF_UNICODE = 4;

// Layout de INPUT (tipo teclado) no Windows: 64 bits = 40 bytes, 32 bits = 28 bytes.
function inputLayout(ptrSize) {
  return ptrSize === 8 ? { size: 40, ki: 8 } : { size: 28, ki: 4 };
}

function encodeKeys(events, ptrSize) {
  const L = inputLayout(ptrSize); const buf = Buffer.alloc(L.size * events.length);
  events.forEach((e, i) => {
    const o = i * L.size;
    buf.writeUInt32LE(1, o);                    // type = INPUT_KEYBOARD
    buf.writeUInt16LE(e.vk & 0xffff, o + L.ki); // wVk
    buf.writeUInt16LE(e.scan & 0xffff, o + L.ki + 2); // wScan
    buf.writeUInt32LE(e.flags >>> 0, o + L.ki + 4);   // dwFlags
  });
  return { buf, count: events.length, size: L.size };
}

function chordEvents(codes) {
  const ext = (k) => (k >= 256 ? KEYEVENTF_EXTENDEDKEY : 0);
  const down = codes.map((k) => ({ vk: k & 255, scan: 0, flags: ext(k) }));
  const up = codes.slice().reverse().map((k) => ({ vk: k & 255, scan: 0, flags: KEYEVENTF_KEYUP | ext(k) }));
  return down.concat(up);
}

function textEvents(text) {
  const out = [];
  for (const ch of String(text).replace(/\r/g, '')) {
    if (ch === '\n') { out.push({ vk: 13, scan: 0, flags: 0 }, { vk: 13, scan: 0, flags: KEYEVENTF_KEYUP }); continue; }
    for (let i = 0; i < ch.length; i++) { // pares substitutos (emoji) vão como duas unidades UTF-16
      const u = ch.charCodeAt(i);
      out.push({ vk: 0, scan: u, flags: KEYEVENTF_UNICODE }, { vk: 0, scan: u, flags: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP });
    }
  }
  return out;
}

function loadUser32() {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll'); const kernel32 = koffi.load('kernel32.dll');
  const ptrSize = koffi.sizeof('void *');
  return {
    ptrSize,
    SendInput: user32.func('uint32 __stdcall SendInput(uint32 cInputs, void *pInputs, int cbSize)'),
    GetForegroundWindow: user32.func('void * __stdcall GetForegroundWindow()'),
    GetWindowThreadProcessId: user32.func('uint32 __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32 *pid)'),
    GetWindowTextW: user32.func('int __stdcall GetWindowTextW(void *hWnd, _Out_ void *buf, int max)'),
    OpenProcess: kernel32.func('void * __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)'),
    QueryFullProcessImageNameW: kernel32.func('int __stdcall QueryFullProcessImageNameW(void *h, uint32 flags, _Out_ void *buf, _Inout_ uint32 *size)'),
    CloseHandle: kernel32.func('int __stdcall CloseHandle(void *h)'),
  };
}

class WindowsInput {
  constructor({ lib } = {}) { this.lib = lib || null; this.error = ''; }
  _lib() {
    if (!this.lib) { try { this.lib = loadUser32(); } catch (e) { this.error = String(e.message || e); throw e; } }
    return this.lib;
  }
  _send(events) {
    if (!events.length) return { ok: true };
    const L = this._lib(); const { buf, count, size } = encodeKeys(events, L.ptrSize);
    const n = L.SendInput(count, buf, size);
    return n === count ? { ok: true } : { ok: false, error: 'O Windows bloqueou as teclas (a janela ativa pode ser de administrador)' };
  }
  warm() { try { this._lib(); } catch (_) { /* */ } }
  async hotkey(spec) {
    const r = parseKeys(spec); if (r.error) return { ok: false, error: r.error };
    try {
      for (let i = 0; i < r.chords.length; i++) { if (i) await sleep(40); const x = this._send(chordEvents(r.chords[i])); if (!x.ok) return x; }
      return { ok: true };
    } catch (e) { return { ok: false, error: 'Falha ao enviar teclas: ' + (e.message || e) }; }
  }
  async pressCodes(codes) { try { return this._send(chordEvents(codes)); } catch (e) { return { ok: false, error: String(e.message || e) }; } }
  async type(text) {
    try {
      const ev = textEvents(text);
      for (let i = 0; i < ev.length; i += 200) { const x = this._send(ev.slice(i, i + 200)); if (!x.ok) return x; if (i + 200 < ev.length) await sleep(5); }
      return { ok: true };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  }
  async foreground() {
    try {
      const L = this._lib(); const h = L.GetForegroundWindow(); if (!h) return null;
      const pidOut = [0]; L.GetWindowThreadProcessId(h, pidOut); const pid = pidOut[0];
      const tb = Buffer.alloc(1024); const tn = L.GetWindowTextW(h, tb, 512);
      const title = tb.toString('utf16le', 0, Math.max(0, tn) * 2);
      let processName = '';
      const ph = L.OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, 0, pid);
      if (ph) {
        try {
          const nb = Buffer.alloc(2048); const sz = [1024];
          if (L.QueryFullProcessImageNameW(ph, 0, nb, sz)) processName = path.win32.basename(nb.toString('utf16le', 0, sz[0] * 2));
        } finally { L.CloseHandle(ph); }
      }
      return { pid, process: processName.toLowerCase(), title };
    } catch (_) { return null; }
  }
  stop() {}
}

const run = (file, args) => new Promise((resolve) => execFile(file, args, { timeout: 5000 }, (err, stdout) => resolve(err ? null : String(stdout))));

// macOS: osascript (precisa da permissão de Acessibilidade)
const MAC_KEYCODES = { enter: 36, return: 36, tab: 48, space: 49, backspace: 51, esc: 53, escape: 53, left: 123, right: 124, down: 125, up: 126, delete: 117, home: 115, end: 119, pageup: 116, pagedown: 121, f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111 };
const MAC_MODS = { ctrl: 'control down', control: 'control down', shift: 'shift down', alt: 'option down', cmd: 'command down', win: 'command down', meta: 'command down', super: 'command down' };
class MacInput {
  warm() {}
  async hotkey(spec) {
    for (const chord of String(spec).split(/[\s,]+/).filter(Boolean)) {
      const toks = chord.toLowerCase().split('+'); const mods = toks.filter((t) => MAC_MODS[t]).map((t) => MAC_MODS[t]); const key = toks.filter((t) => !MAC_MODS[t])[0] || '';
      const using = mods.length ? ' using {' + mods.join(', ') + '}' : '';
      const body = MAC_KEYCODES[key] != null ? 'key code ' + MAC_KEYCODES[key] + using : 'keystroke "' + key.replace(/["\\]/g, '\\$&') + '"' + using;
      await run('osascript', ['-e', 'tell application "System Events" to ' + body]);
    }
    return { ok: true };
  }
  async type(text) { await run('osascript', ['-e', 'tell application "System Events" to keystroke "' + String(text).replace(/["\\]/g, '\\$&') + '"']); return { ok: true }; }
  async foreground() {
    const out = await run('osascript', ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true']);
    return out ? { pid: 0, process: out.trim().toLowerCase(), title: '' } : null;
  }
  stop() {}
}

// Linux: xdotool
const X_KEYS = { ctrl: 'ctrl', control: 'ctrl', shift: 'shift', alt: 'alt', win: 'super', cmd: 'super', meta: 'super', super: 'super', enter: 'Return', esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'space', backspace: 'BackSpace', delete: 'Delete', del: 'Delete', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next', printscreen: 'Print' };
class LinuxInput {
  warm() {}
  async hotkey(spec) {
    const chords = String(spec).split(/[\s,]+/).filter(Boolean).map((c) => c.toLowerCase().split('+').map((t) => X_KEYS[t] || t).join('+'));
    const r = await run('xdotool', ['key', '--clearmodifiers'].concat(chords));
    return r == null ? { ok: false, error: 'Instale o xdotool' } : { ok: true };
  }
  async type(text) { const r = await run('xdotool', ['type', '--delay', '4', String(text)]); return r == null ? { ok: false, error: 'Instale o xdotool' } : { ok: true }; }
  async foreground() {
    const pid = await run('xdotool', ['getactivewindow', 'getwindowpid']);
    if (!pid) return null;
    const name = await run('ps', ['-p', pid.trim(), '-o', 'comm=']);
    return { pid: Number(pid), process: String(name || '').trim().toLowerCase(), title: '' };
  }
  stop() {}
}

function createInput({ dir, platform }) {
  const p = platform || process.platform;
  if (p === 'win32') return new WindowsInput();
  if (p === 'darwin') return new MacInput();
  return new LinuxInput();
}

module.exports = { createInput, WindowsInput, encodeKeys, chordEvents, textEvents };
