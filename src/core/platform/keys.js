'use strict';
// Douglas Desk — tradução de combinações ("ctrl+shift+m") para códigos de tecla virtuais do Windows.
const EXT = 256; // marca "tecla estendida" (setas, Home, End, Insert...)
const VK = {
  backspace: 8, tab: 9, enter: 13, return: 13, shift: 16, ctrl: 17, control: 17, alt: 18, pause: 19, capslock: 20,
  esc: 27, escape: 27, space: 32, pageup: 33 + EXT, pgup: 33 + EXT, pagedown: 34 + EXT, pgdn: 34 + EXT, end: 35 + EXT, home: 36 + EXT,
  left: 37 + EXT, up: 38 + EXT, right: 39 + EXT, down: 40 + EXT, printscreen: 44 + EXT, prtsc: 44 + EXT, insert: 45 + EXT, ins: 45 + EXT,
  delete: 46 + EXT, del: 46 + EXT, win: 91 + EXT, windows: 91 + EXT, cmd: 91 + EXT, super: 91 + EXT, meta: 91 + EXT, menu: 93 + EXT,
  num0: 96, num1: 97, num2: 98, num3: 99, num4: 100, num5: 101, num6: 102, num7: 103, num8: 104, num9: 105,
  multiply: 106, add: 107, subtract: 109, decimal: 110, divide: 111 + EXT, numlock: 144, scrolllock: 145,
  ';': 186, '=': 187, ',': 188, '-': 189, '.': 190, '/': 191, '`': 192, '[': 219, '\\': 220, ']': 221, "'": 222,
  plus: 187, minus: 189, comma: 188, period: 190,
  volumemute: 173 + EXT, volumedown: 174 + EXT, volumeup: 175 + EXT, medianext: 176 + EXT, mediaprev: 177 + EXT, mediastop: 178 + EXT, mediaplay: 179 + EXT
};
const MOD_CODES = new Set([16, 17, 18, 91]);
const MEDIA_VK = { playpause: 179 + EXT, next: 176 + EXT, prev: 177 + EXT, stop: 178 + EXT, volup: 175 + EXT, voldown: 174 + EXT, mute: 173 + EXT };

// Aceita sequências separadas por espaço ou vírgula: "ctrl+k ctrl+c" = dois atalhos seguidos (acordes do VS Code)
function parseChord(spec) {
  const toks = String(spec || '').split('+').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!toks.length) return { error: 'Informe a combinação de teclas, ex.: ctrl+shift+m' };
  const codes = [];
  for (const t of toks) {
    let c;
    if (VK[t] != null) c = VK[t];
    else if (/^[a-z]$/.test(t)) c = t.toUpperCase().charCodeAt(0);
    else if (/^[0-9]$/.test(t)) c = t.charCodeAt(0);
    else if (/^f([1-9]|1\d|2[0-4])$/.test(t)) c = 111 + Number(t.slice(1));
    else return { error: 'Tecla desconhecida: "' + t + '"' };
    if (!codes.includes(c)) codes.push(c);
  }
  const mods = codes.filter((c) => MOD_CODES.has(c & 255));
  const rest = codes.filter((c) => !MOD_CODES.has(c & 255));
  return { codes: mods.concat(rest) };
}

function parseKeys(spec) {
  const chords = String(spec || '').trim().split(/[\s,]+/).filter(Boolean);
  if (!chords.length) return { error: 'Informe a combinação de teclas, ex.: ctrl+shift+m' };
  if (chords.length > 8) return { error: 'No máximo 8 atalhos em sequência' };
  const out = [];
  for (const c of chords) { const r = parseChord(c); if (r.error) return r; out.push(r.codes); }
  return { chords: out };
}

module.exports = { parseKeys, parseChord, MEDIA_VK, VK, EXT };
