'use strict';
// Roda numa worker thread: o leitor de mídia do Windows (SMTC) trava a thread em que roda.
const { parentPort } = require('worker_threads');
const crypto = require('crypto');

let SMTC = null;
try { ({ SMTCMonitor: SMTC } = require('@coooookies/windows-smtc-monitor')); } catch (e) { parentPort.postMessage({ error: 'Leitor de mídia indisponível: ' + e.message }); }

let lastThumb = '';
function poll() {
  if (!SMTC) return;
  let s = null;
  try { s = SMTC.getCurrentMediaSession(); } catch (_) { s = null; }
  if (!s || !s.media) { parentPort.postMessage({ info: null }); return; }
  const m = s.media; const pb = s.playback || {}; const tl = s.timeline || {};
  let thumb = null; let thumbId = '';
  if (m.thumbnail && m.thumbnail.length) {
    thumbId = crypto.createHash('sha1').update(m.thumbnail).digest('hex').slice(0, 12);
    if (thumbId !== lastThumb) { thumb = Buffer.from(m.thumbnail); lastThumb = thumbId; }
  }
  parentPort.postMessage({
    info: {
      app: s.sourceAppId || '', title: m.title || '', artist: m.artist || m.albumArtist || '', album: m.albumTitle || '',
      // PlaybackStatus: 0 fechado, 1 aberto, 2 mudando, 3 parado, 4 tocando, 5 pausado
      status: pb.playbackStatus === 4 ? 'playing' : pb.playbackStatus === 5 ? 'paused' : 'stopped',
      pos: Number(tl.position) || 0, dur: Number(tl.duration) || 0, thumbId
    },
    thumb
  });
}
setInterval(poll, 1000); poll();
parentPort.on('message', (m) => { if (m === 'stop') process.exit(0); });
