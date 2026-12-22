'use strict';
// Douglas Desk — entrada no sistema (teclas, texto, programa em primeiro plano).
// Windows: um PowerShell persistente com SendInput (sem atraso de abrir processo a cada tecla).
// macOS: osascript. Linux: xdotool.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const EventEmitter = require('events');
const { parseKeys } = require('./keys');

const WORKER_PS1 = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Diagnostics; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class DD {
  [StructLayout(LayoutKind.Sequential)] public struct KI { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int dx; public int dy; public uint data; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct U { [FieldOffset(0)] public MI mi; [FieldOffset(0)] public KI ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  static INPUT K(ushort vk, ushort scan, uint flags) { var i = new INPUT(); i.type = 1; i.u.ki.vk = vk; i.u.ki.scan = scan; i.u.ki.flags = flags; return i; }
  static void Send(List<INPUT> l) { SendInput((uint)l.Count, l.ToArray(), Marshal.SizeOf(typeof(INPUT))); }
  public static void Chord(int[] c) {
    var l = new List<INPUT>();
    foreach (var k in c) l.Add(K((ushort)(k & 255), 0, (uint)(k >= 256 ? 1 : 0)));
    for (int j = c.Length - 1; j >= 0; j--) l.Add(K((ushort)(c[j] & 255), 0, (uint)(2 | (c[j] >= 256 ? 1 : 0))));
    Send(l);
  }
  public static void Type(string s) {
    var l = new List<INPUT>();
    foreach (char ch in s) {
      if (ch == '\r') continue;
      if (ch == '\n') { l.Add(K(13, 0, 0)); l.Add(K(13, 0, 2)); continue; }
      l.Add(K(0, ch, 4)); l.Add(K(0, ch, 6));
    }
    Send(l);
  }
  public static string Fg() {
    var h = GetForegroundWindow(); uint pid; GetWindowThreadProcessId(h, out pid); string name = "";
    try { name = Process.GetProcessById((int)pid).ProcessName; } catch {}
    var sb = new StringBuilder(512); GetWindowText(h, sb, 512);
    return pid + "|" + name + "|" + Convert.ToBase64String(Encoding.UTF8.GetBytes(sb.ToString()));
  }
}
"@
[Console]::Out.WriteLine('READY')
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $sp = $line.IndexOf(' '); if ($sp -lt 0) { $cmd = $line; $arg = '' } else { $cmd = $line.Substring(0, $sp); $arg = $line.Substring($sp + 1) }
  switch ($cmd) {
    'K' { [DD]::Chord(($arg.Split(',') | ForEach-Object { [int]$_ })) }
    'T' { [DD]::Type([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($arg))) }
    'F' { [Console]::Out.WriteLine('F ' + [DD]::Fg()) }
    'Q' { exit }
  }
}
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class WindowsInput extends EventEmitter {
  constructor({ dir, spawnFn }) { super(); this.dir = dir; this.spawnFn = spawnFn || spawn; this.proc = null; this.waiters = []; this.buf = ''; }
  _ensure() {
    if (this.proc && this.proc.exitCode === null && !this.proc.killed) return this.proc;
    fs.mkdirSync(this.dir, { recursive: true });
    const file = path.join(this.dir, 'input-worker.ps1');
    fs.writeFileSync(file, '\ufeff' + WORKER_PS1);
    const p = this.spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.proc = p; this.buf = '';
    p.on('error', () => { this.proc = null; });
    p.on('exit', () => { if (this.proc === p) this.proc = null; this._flushWaiters(null); });
    p.stdin.on('error', () => { /* worker morreu: recria no próximo uso */ });
    p.stdout.on('data', (d) => {
      this.buf += d.toString('utf8');
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) { const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); this._line(line); }
    });
    return p;
  }
  _line(line) { if (line.startsWith('F ')) { const w = this.waiters.shift(); if (w) w(line.slice(2)); } }
  _flushWaiters(v) { const w = this.waiters; this.waiters = []; w.forEach((f) => f(v)); }
  _write(s) { this._ensure().stdin.write(s + '\n'); }
  warm() { try { this._ensure(); } catch (_) { /* */ } }
  async hotkey(spec) {
    const r = parseKeys(spec); if (r.error) return { ok: false, error: r.error };
    for (let i = 0; i < r.chords.length; i++) { if (i) await sleep(40); this._write('K ' + r.chords[i].join(',')); }
    return { ok: true };
  }
  async pressCodes(codes) { this._write('K ' + codes.join(',')); return { ok: true }; }
  async type(text) { this._write('T ' + Buffer.from(String(text), 'utf8').toString('base64')); return { ok: true }; }
  foreground() {
    return new Promise((resolve) => {
      let done = false; const t = setTimeout(() => { if (!done) { done = true; this.waiters = this.waiters.filter((w) => w !== cb); resolve(null); } }, 1500);
      const cb = (v) => {
        if (done) return; done = true; clearTimeout(t);
        if (!v) return resolve(null);
        const [pid, name, b64] = v.split('|');
        resolve({ pid: Number(pid), process: (name || '').toLowerCase() + (name ? '.exe' : ''), title: Buffer.from(b64 || '', 'base64').toString('utf8') });
      };
      this.waiters.push(cb);
      try { this._write('F'); } catch (_) { cb(null); }
    });
  }
  stop() { try { this.proc && this.proc.stdin.write('Q\n'); } catch (_) { /* */ } try { this.proc && this.proc.kill(); } catch (_) { /* */ } this.proc = null; }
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
  if (p === 'win32') return new WindowsInput({ dir });
  if (p === 'darwin') return new MacInput();
  return new LinuxInput();
}

module.exports = { createInput, WindowsInput, WORKER_PS1 };
