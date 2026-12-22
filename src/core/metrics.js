'use strict';
// Douglas Desk — métricas do PC (CPU, memória, rede, tempo ligado) sem programas externos.
const os = require('os');
const fs = require('fs');
const EventEmitter = require('events');
const { execFile } = require('child_process');

function cpuTimes() { let idle = 0; let total = 0; for (const c of os.cpus()) { for (const v of Object.values(c.times)) total += v; idle += c.times.idle; } return { idle, total }; }

function parseNetstatE(text) {
  // "Bytes   123456   654321" (Windows: netstat -e). Localizado ("Bytes" é igual em pt-BR)
  const m = /^\s*Bytes\s+(\d+)\s+(\d+)/m.exec(String(text));
  return m ? { rx: Number(m[1]), tx: Number(m[2]) } : null;
}
function parseProcNetDev(text) {
  let rx = 0; let tx = 0; let found = false;
  for (const line of String(text).split('\n').slice(2)) {
    const m = /^\s*([^:]+):\s*(\d+)(?:\s+\d+){7}\s+(\d+)/.exec(line);
    if (!m || m[1].trim() === 'lo') continue; rx += Number(m[2]); tx += Number(m[3]); found = true;
  }
  return found ? { rx, tx } : null;
}

class Metrics extends EventEmitter {
  constructor({ intervalMs = 1500, platform } = {}) {
    super(); this.intervalMs = intervalMs; this.platform = platform || process.platform;
    this.timer = null; this.prevCpu = cpuTimes(); this.prevNet = null; this.latest = null; this.history = { cpu: [], ram: [] };
  }
  start() { if (this.timer) return; this.timer = setInterval(() => this.sample().catch(() => { /* */ }), this.intervalMs); if (this.timer.unref) this.timer.unref(); this.sample().catch(() => { /* */ }); }
  stop() { clearInterval(this.timer); this.timer = null; }
  running() { return !!this.timer; }

  _net() {
    if (this.platform === 'linux') { try { return Promise.resolve(parseProcNetDev(fs.readFileSync('/proc/net/dev', 'utf8'))); } catch (_) { return Promise.resolve(null); } }
    if (this.platform === 'win32') return new Promise((r) => execFile('netstat', ['-e'], { windowsHide: true, timeout: 3000 }, (e, out) => r(e ? null : parseNetstatE(out))));
    return Promise.resolve(null);
  }

  async sample() {
    const now = Date.now();
    const c = cpuTimes(); const dt = c.total - this.prevCpu.total; const di = c.idle - this.prevCpu.idle; this.prevCpu = c;
    const cpu = dt > 0 ? Math.max(0, Math.min(100, Math.round((1 - di / dt) * 100))) : 0;
    const total = os.totalmem(); const free = os.freemem();
    const ram = Math.round((1 - free / total) * 100);
    const n = await this._net(); let down = null; let up = null;
    if (n && this.prevNet) { const s = (now - this.prevNet.at) / 1000; if (s > 0) { down = Math.max(0, (n.rx - this.prevNet.rx) / s); up = Math.max(0, (n.tx - this.prevNet.tx) / s); } }
    if (n) this.prevNet = Object.assign({ at: now }, n);
    for (const [k, v] of [['cpu', cpu], ['ram', ram]]) { this.history[k].push(v); if (this.history[k].length > 40) this.history[k].shift(); }
    this.latest = { at: now, cpu, ram, ramUsed: total - free, ramTotal: total, down, up, uptime: os.uptime(), cpuModel: (os.cpus()[0] || {}).model || '', cores: os.cpus().length, history: { cpu: this.history.cpu.slice(), ram: this.history.ram.slice() } };
    this.emit('sample', this.latest);
    return this.latest;
  }
}

module.exports = { Metrics, parseNetstatE, parseProcNetDev };
