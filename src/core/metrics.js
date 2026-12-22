'use strict';
// Douglas Desk — métricas do PC (CPU, memória, rede, tempo ligado) sem programas externos.
const os = require('os');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const { execFile } = require('child_process');

function coreTimes() { return os.cpus().map((c) => { let t = 0; for (const v of Object.values(c.times)) t += v; return { idle: c.times.idle, total: t }; }); }
function parseNvidia(text) {
  const line = String(text || '').trim().split(/\r?\n/)[0]; if (!line) return null;
  const [name, util, temp, used, total] = line.split(',').map((s) => s.trim());
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  return util == null ? null : { name, load: n(util), temp: n(temp), memUsed: n(used), memTotal: n(total) };
}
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
    this.timer = null; this.prevCpu = cpuTimes(); this.prevCores = coreTimes(); this.prevNet = null; this.latest = null;
    this.history = { cpu: [], ram: [], down: [], up: [], gpu: [] };
    this.gpu = null; this.gpuAt = 0; this.gpuMissing = false; this.disk = null; this.diskAt = 0;
    this.run = (f, a) => new Promise((r) => execFile(f, a, { windowsHide: true, timeout: 3000 }, (e, out) => r(e ? null : String(out))));
  }
  start() { if (this.timer) return; this.timer = setInterval(() => this.sample().catch(() => { /* */ }), this.intervalMs); if (this.timer.unref) this.timer.unref(); this.sample().catch(() => { /* */ }); }
  stop() { clearInterval(this.timer); this.timer = null; }
  running() { return !!this.timer; }

  _net() {
    if (this.platform === 'linux') { try { return Promise.resolve(parseProcNetDev(fs.readFileSync('/proc/net/dev', 'utf8'))); } catch (_) { return Promise.resolve(null); } }
    if (this.platform === 'win32') return new Promise((r) => execFile('netstat', ['-e'], { windowsHide: true, timeout: 3000 }, (e, out) => r(e ? null : parseNetstatE(out))));
    return Promise.resolve(null);
  }

  // placa NVIDIA (nvidia-smi vem com o driver). Outras placas: sem leitura sem permissão de administrador.
  async _gpu(now) {
    if (this.gpuMissing || now - this.gpuAt < 3000) return this.gpu;
    this.gpuAt = now;
    const exe = this.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe') : 'nvidia-smi';
    const out = await this.run(exe, ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits']);
    if (out == null) { this.gpuMissing = true; this.gpu = null; } else this.gpu = parseNvidia(out);
    return this.gpu;
  }

  _disk(now) {
    if (now - this.diskAt < 30000 && this.disk) return this.disk;
    this.diskAt = now;
    try {
      const root = this.platform === 'win32' ? (process.env.SystemDrive || 'C:') + '\\' : '/';
      const s = fs.statfsSync(root); const total = s.blocks * s.bsize; const free = s.bavail * s.bsize;
      this.disk = { name: this.platform === 'win32' ? root.slice(0, 2) : '/', total, used: total - free, pct: total ? Math.round((1 - free / total) * 100) : 0 };
    } catch (_) { this.disk = null; }
    return this.disk;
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
    const cores = coreTimes(); const perCore = cores.map((c, i) => { const p = this.prevCores[i]; const t = p ? c.total - p.total : 0; return t > 0 ? Math.max(0, Math.min(100, Math.round((1 - (c.idle - p.idle) / t) * 100))) : 0; }); this.prevCores = cores;
    const gpu = await this._gpu(now); const disk = this._disk(now);
    for (const [k, v] of [['cpu', cpu], ['ram', ram], ['down', down || 0], ['up', up || 0], ['gpu', gpu ? gpu.load || 0 : 0]]) { this.history[k].push(v); if (this.history[k].length > 40) this.history[k].shift(); }
    this.latest = { at: now, cpu, ram, ramUsed: total - free, ramTotal: total, down, up, uptime: os.uptime(), cpuModel: (os.cpus()[0] || {}).model || '', cores: os.cpus().length, perCore, gpu, disk, history: { cpu: this.history.cpu.slice(), ram: this.history.ram.slice(), down: this.history.down.slice(), up: this.history.up.slice(), gpu: this.history.gpu.slice() } };
    this.emit('sample', this.latest);
    return this.latest;
  }
}

module.exports = { Metrics, parseNetstatE, parseProcNetDev, parseNvidia };
