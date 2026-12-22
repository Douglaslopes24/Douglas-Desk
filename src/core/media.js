'use strict';
// Douglas Desk — o que está tocando no PC (Spotify, YouTube no navegador, players...) com capa.
// Windows: SMTC (controles de mídia do sistema) numa worker thread. Linux: playerctl (MPRIS).
const path = require('path');
const fs = require('fs');
const EventEmitter = require('events');
const { execFile } = require('child_process');

const APP_NAMES = [
  [/spotify/i, 'Spotify'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'], [/firefox|308046B0AF4A39CB/i, 'Firefox'], [/opera/i, 'Opera'], [/brave/i, 'Brave'],
  [/zunemusic|music\.ui|media\s?player/i, 'Media Player'], [/vlc/i, 'VLC'], [/deezer/i, 'Deezer'], [/tidal/i, 'TIDAL'], [/apple ?music|itunes/i, 'Apple Music'],
  [/youtube/i, 'YouTube Music'], [/potplayer/i, 'PotPlayer'], [/foobar/i, 'foobar2000'], [/aimp/i, 'AIMP'], [/winamp/i, 'Winamp'], [/discord/i, 'Discord']
];
function appName(id) {
  const s = String(id || ''); for (const [re, n] of APP_NAMES) if (re.test(s)) return n;
  return s.replace(/\.exe$/i, '').replace(/^.*[!\\/]/, '').slice(0, 30);
}

// BMP (o Windows às vezes entrega a capa assim) -> pixels BGRA de cima para baixo
function decodeBmp(buf) {
  if (!buf || buf.length < 54 || buf.toString('ascii', 0, 2) !== 'BM') return null;
  const off = buf.readUInt32LE(10); const w = buf.readInt32LE(18); let h = buf.readInt32LE(22); const bpp = buf.readUInt16LE(28); const comp = buf.readUInt32LE(30);
  if (w <= 0 || w > 4096 || !h || Math.abs(h) > 4096 || (bpp !== 24 && bpp !== 32) || (comp !== 0 && comp !== 3)) return null;
  const topDown = h < 0; h = Math.abs(h);
  const stride = Math.ceil((w * bpp) / 32) * 4; const out = Buffer.alloc(w * h * 4);
  if (off + stride * h > buf.length) return null;
  for (let y = 0; y < h; y++) {
    const src = off + (topDown ? y : h - 1 - y) * stride;
    for (let x = 0; x < w; x++) {
      const s = src + x * (bpp / 8); const d = (y * w + x) * 4;
      out[d] = buf[s]; out[d + 1] = buf[s + 1]; out[d + 2] = buf[s + 2]; out[d + 3] = bpp === 32 ? buf[s + 3] || 255 : 255;
    }
  }
  return { width: w, height: h, bgra: out };
}

function sniff(buf) {
  if (!buf || buf.length < 4) return '';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.toString('ascii', 0, 2) === 'BM') return 'image/bmp';
  if (buf.toString('ascii', 0, 4) === 'RIFF') return 'image/webp';
  return '';
}

class Media extends EventEmitter {
  constructor({ platform, encodeImage, run } = {}) {
    super(); this.platform = platform || process.platform; this.encodeImage = encodeImage || null;
    this.run = run || ((f, a) => new Promise((r) => execFile(f, a, { timeout: 2500, windowsHide: true }, (e, out) => r(e ? null : String(out)))));
    this.info = null; this.cover = null; this.worker = null; this.timer = null; this.error = ''; this.sig = '';
  }
  running() { return !!(this.worker || this.timer); }

  start() {
    if (this.running()) return;
    if (this.platform === 'win32') {
      const { Worker } = require('worker_threads');
      // dentro do instalador o worker roda da pasta desempacotada (o .node não abre de dentro do .asar)
      const w = new Worker(path.join(__dirname, 'media-worker.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'));
      this.worker = w;
      w.on('message', (m) => { if (m.error) { this.error = m.error; this.emit('update', this.snapshot()); } else this._set(m.info, m.thumb); });
      w.on('error', (e) => { this.error = String(e.message || e); this.worker = null; });
      w.on('exit', () => { if (this.worker === w) this.worker = null; });
    } else if (this.platform === 'linux') {
      this.timer = setInterval(() => this._pollLinux().catch(() => { /* */ }), 1000);
      if (this.timer.unref) this.timer.unref();
      this._pollLinux().catch(() => { /* */ });
    } else { this.error = 'Disponível no Windows'; }
  }

  stop() {
    if (this.worker) { try { this.worker.postMessage('stop'); this.worker.terminate(); } catch (_) { /* */ } this.worker = null; }
    clearInterval(this.timer); this.timer = null;
  }

  async _pollLinux() {
    const fmt = '{{status}}\t{{playerName}}\t{{xesam:title}}\t{{xesam:artist}}\t{{xesam:album}}\t{{position}}\t{{mpris:length}}\t{{mpris:artUrl}}';
    const out = await this.run('playerctl', ['metadata', '--format', fmt]);
    if (!out || !out.trim()) return this._set(null, null);
    const [st, app, title, artist, album, pos, len, art] = out.trim().split('\t');
    let thumb = null; let thumbId = '';
    if (art && art.startsWith('file://')) { thumbId = art.slice(-24); if (thumbId !== (this.info && this.info.thumbId)) { try { thumb = fs.readFileSync(decodeURIComponent(art.slice(7))); } catch (_) { /* */ } } }
    this._set({ app, title, artist, album, status: st === 'Playing' ? 'playing' : st === 'Paused' ? 'paused' : 'stopped', pos: Number(pos) / 1e6 || 0, dur: Number(len) / 1e6 || 0, thumbId }, thumb);
  }

  _set(info, thumb) {
    if (thumb) this.cover = this._encode(thumb, info.thumbId);
    if (info && !info.thumbId) this.cover = null;
    const next = info ? Object.assign({}, info, { appName: appName(info.app), at: Date.now(), cover: this.cover ? this.cover.id : '' }) : null;
    // só avisa quando muda algo além da posição (a posição o celular calcula sozinho)
    const sig = next ? [next.title, next.artist, next.status, next.cover, Math.round(next.dur), Math.round(next.pos / 5)].join('|') : '';
    this.info = next; this.error = '';
    if (sig !== this.sig) { this.sig = sig; this.emit('update', this.snapshot()); }
  }

  _encode(buf, id) {
    try {
      if (this.encodeImage) { const jpg = this.encodeImage(buf, decodeBmp); if (jpg && jpg.length) return { id, type: 'image/jpeg', data: jpg }; }
    } catch (_) { /* usa o original */ }
    const type = sniff(buf); return type ? { id, type, data: buf } : null;
  }

  snapshot() { return { info: this.info, error: this.error }; }
}

module.exports = { Media, decodeBmp, appName, sniff };
