'use strict';
// Douglas Desk — modelo de configuração: valores padrão, validação de tudo que vem de fora e migração de versões.
const crypto = require('crypto');

const SCHEMA_VERSION = 3;

const ACTION_TYPES = ['none', 'hotkey', 'text', 'app', 'url', 'media', 'system', 'page', 'profile', 'macro', 'delay', 'http', 'obs', 'command', 'sound', 'counter'];
const MEDIA_KEYS = ['playpause', 'next', 'prev', 'stop', 'volup', 'voldown', 'mute'];
const PAGE_NAV = ['next', 'prev', 'back', 'home'];
const OBS_CMDS = ['scene', 'record', 'stream', 'replay', 'replaysave', 'virtualcam', 'mute', 'studiomode'];
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const ICON_KINDS = ['emoji', 'glyph', 'image', 'text'];
const PAGE_TYPES = ['buttons', 'dashboard', 'clock', 'weather', 'forecast', 'hardware', 'media', 'visualizer'];
// modelos de cada tipo de página (o primeiro é o padrão)
const PAGE_STYLES = {
  clock: ['digital', 'analog', 'flip', 'neon', 'minimal', 'words'],
  weather: ['sky', 'card', 'minimal', 'hourly'],
  forecast: ['cards', 'list', 'chart'],
  hardware: ['gauges', 'bars', 'graphs', 'compact'],
  media: ['cover', 'vinyl', 'compact', 'minimal'],
  visualizer: ['bars', 'mirror', 'ring', 'wave']
};
const TILE_TYPES = ['clock', 'date', 'cpu', 'ram', 'net', 'uptime', 'text', 'countdown', 'battery', 'weather', 'media', 'disk', 'gpu',
  'worldclock', 'calendar', 'forecast', 'stopwatch', 'timer', 'quote', 'visualizer', 'greeting'];
// variações de cada bloco do painel (a primeira é a padrão)
const TILE_STYLES = {
  clock: ['digital', 'analog', 'words'], worldclock: ['digital', 'analog'], date: ['day', 'big'],
  cpu: ['spark', 'gauge', 'bar'], ram: ['spark', 'gauge', 'bar'], gpu: ['spark', 'gauge', 'bar'], disk: ['bar', 'gauge'],
  weather: ['full', 'compact'], forecast: ['days', 'hours'], media: ['controls', 'cover', 'simple'],
  visualizer: ['bars', 'wave'], calendar: ['month', 'week'], greeting: ['hello', 'quote']
};
const PET_KINDS = ['cat', 'bunny', 'fox', 'slime', 'robot', 'bear'];
const THEMES = ['midnight', 'graphite', 'aurora', 'oled', 'paper'];
const BUTTON_STYLES = ['glass', 'solid', 'flat', 'crystal', 'neon', 'outline', 'gradient', 'aurora', 'minimal', 'retro', 'soft', 'cyber', 'pastel', 'mono'];
const SHAPES = ['squircle', 'rounded', 'circle', 'square'];
const STATE_BINDS = ['', 'obs.record', 'obs.stream', 'obs.replay', 'obs.virtualcam', 'obs.studiomode', 'obs.scene', 'obs.mute'];

const MAX_IMG = 400 * 1024;          // ícone em data URL
const MAX_BUTTONS = 96;
const MAX_PAGES = 60;
const MAX_PROFILES = 24;
const MAX_MACRO_STEPS = 64;

const DEFAULT_SETTINGS = Object.freeze({
  // sistema
  autoStart: true, startHidden: true, closeToTray: true,
  // celular
  autoOpenOnPhone: true, keepScreenOn: true, phoneBrowser: 'auto', autoFullscreenTap: true,
  // servidor
  port: 8765, lanEnabled: false, lanKey: '', deskId: '',
  // como o painel abre no celular pelo USB: app Douglas Desk (se instalado) ou navegador
  phoneClient: 'auto',
  // aparência padrão (páginas podem sobrescrever a grade)
  cols: 5, rows: 3, theme: 'midnight', buttonStyle: 'glass', shape: 'squircle', accent: '#7C5CFF',
  showLabels: true, labelSize: 'md', haptics: true, adaptiveGrid: true, swipe: true,
  // descanso de tela / noite
  dimAfterSec: 0, nightOn: false, nightFrom: 23, nightTo: 7, nightDim: 40,
  // perfis automáticos (troca conforme o programa em primeiro plano)
  autoProfiles: true,
  // segurança
  allowCommands: false,
  // OBS
  obsHost: '127.0.0.1', obsPort: 4455,
  // desligar
  offSeconds: 3, autoOffOnLock: true, deckOff: false,
  // clima (Open-Meteo, sem chave)
  weatherCity: '', weatherLat: null, weatherLon: null, weatherUnit: 'c',
  // troca automática de páginas quando ninguém mexe no celular
  rotateOn: false, rotateSec: 15, rotateFx: 'fade',
  // bichinho que mora no painel
  petOn: true, petName: 'Pipo', petKind: 'cat', petColor: '#FFB224', petSize: 'm', petSound: false
});

function uid(prefix) { return (prefix || '') + crypto.randomBytes(5).toString('hex'); }
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function str(v, max, def) { return typeof v === 'string' ? v.slice(0, max == null ? 500 : max) : (def == null ? '' : def); }
function oneOf(v, list, def) { return list.includes(v) ? v : def; }
function int(v, min, max, def) { const n = Math.round(Number(v)); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; }
function bool(v, def) { return typeof v === 'boolean' ? v : def; }
function num(v, min, max, def) { const n = Number(v); return v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; }
function hex(v, def) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : def; }
function id(v, prefix) { return typeof v === 'string' && /^[a-z0-9_-]{2,40}$/i.test(v) ? v : uid(prefix); }
function genKey() { return crypto.randomBytes(6).toString('hex'); }

function sanitizeSettings(raw) {
  const r = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  const out = {};
  for (const k of Object.keys(d)) {
    if (typeof d[k] === 'boolean') out[k] = bool(r[k], d[k]);
  }
  Object.assign(out, {
    phoneBrowser: oneOf(r.phoneBrowser, ['auto', 'chrome', 'samsung', 'firefox', 'edge'], d.phoneBrowser),
    port: int(r.port, 1024, 65000, d.port),
    lanKey: /^[0-9a-f]{12}$/.test(r.lanKey || '') ? r.lanKey : genKey(),
    deskId: /^[0-9a-f]{12}$/.test(r.deskId || '') ? r.deskId : genKey(),
    phoneClient: oneOf(r.phoneClient, ['auto', 'app', 'browser'], d.phoneClient),
    cols: int(r.cols, 1, 12, d.cols), rows: int(r.rows, 1, 8, d.rows),
    theme: oneOf(r.theme, THEMES, d.theme), buttonStyle: oneOf(r.buttonStyle, BUTTON_STYLES, d.buttonStyle),
    shape: oneOf(r.shape, SHAPES, d.shape), accent: hex(r.accent, d.accent),
    labelSize: oneOf(r.labelSize, ['sm', 'md', 'lg'], d.labelSize),
    dimAfterSec: int(r.dimAfterSec, 0, 3600, d.dimAfterSec),
    nightFrom: int(r.nightFrom, 0, 23, d.nightFrom), nightTo: int(r.nightTo, 0, 23, d.nightTo), nightDim: int(r.nightDim, 0, 90, d.nightDim),
    obsHost: /^[a-z0-9.\-:[\]]{1,100}$/i.test(r.obsHost || '') ? r.obsHost : d.obsHost,
    obsPort: int(r.obsPort, 1, 65535, d.obsPort),
    offSeconds: int(r.offSeconds, 0, 30, d.offSeconds),
    weatherCity: str(r.weatherCity, 80),
    weatherLat: num(r.weatherLat, -90, 90, null), weatherLon: num(r.weatherLon, -180, 180, null),
    weatherUnit: oneOf(r.weatherUnit, ['c', 'f'], d.weatherUnit),
    rotateSec: int(r.rotateSec, 5, 600, d.rotateSec), rotateFx: oneOf(r.rotateFx, ['fade', 'zoom', 'slide'], d.rotateFx),
    petName: str(r.petName, 16) || d.petName, petKind: oneOf(r.petKind, PET_KINDS, d.petKind),
    petColor: hex(r.petColor, d.petColor) || d.petColor, petSize: oneOf(r.petSize, ['s', 'm', 'l'], d.petSize)
  });
  if (out.weatherLat == null || out.weatherLon == null) { out.weatherLat = null; out.weatherLon = null; }
  return out;
}

function sanitizeIcon(raw) {
  const r = isObj(raw) ? raw : {};
  const kind = oneOf(r.kind, ICON_KINDS, 'emoji');
  let value = str(r.value, kind === 'image' ? MAX_IMG : 40);
  if (kind === 'image' && !/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(value)) return { kind: 'emoji', value: '' };
  if (kind === 'glyph' && !/^[a-z0-9-]{1,32}$/.test(value)) value = '';
  return { kind, value };
}

// Uma ação. `depth` evita macros dentro de macros sem fim.
function sanitizeAction(raw, depth) {
  const r = isObj(raw) ? raw : {};
  const type = oneOf(r.type, ACTION_TYPES, 'none');
  depth = depth || 0;
  switch (type) {
    case 'hotkey': return { type, keys: str(r.keys, 80).toLowerCase().replace(/\s+/g, '') };
    case 'text': return { type, text: str(r.text, 4000), enter: bool(r.enter, false) };
    case 'app': return { type, path: str(r.path, 1000), args: str(r.args, 1000) };
    case 'url': { const u = str(r.url, 2000).trim(); return { type, url: /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : (u ? 'https://' + u : '') }; }
    case 'media': return { type, key: oneOf(r.key, MEDIA_KEYS, 'playpause') };
    case 'system': return { type, cmd: str(r.cmd, 40) };
    case 'page': return { type, target: PAGE_NAV.includes(r.target) ? r.target : (typeof r.target === 'string' && /^[a-z0-9_-]{2,40}$/i.test(r.target) ? r.target : 'next') };
    case 'profile': return { type, target: typeof r.target === 'string' ? r.target.slice(0, 40) : '' };
    case 'delay': return { type, ms: int(r.ms, 0, 60000, 250) };
    case 'macro': {
      const steps = depth >= 2 || !Array.isArray(r.steps) ? [] : r.steps.slice(0, MAX_MACRO_STEPS).map((s) => sanitizeAction(s, depth + 1)).filter((s) => s.type !== 'none' && !(s.type === 'macro' && !s.steps.length));
      return { type, steps, parallel: bool(r.parallel, false) };
    }
    case 'http': {
      const headers = {};
      if (isObj(r.headers)) for (const [k, v] of Object.entries(r.headers).slice(0, 20)) if (/^[a-z0-9-]{1,60}$/i.test(k)) headers[k] = str(v, 1000);
      return { type, method: oneOf(String(r.method || '').toUpperCase(), HTTP_METHODS, 'POST'), url: /^https?:\/\//i.test(r.url || '') ? str(r.url, 2000) : '', body: str(r.body, 10000), headers };
    }
    case 'obs': return { type, cmd: oneOf(r.cmd, OBS_CMDS, 'record'), arg: str(r.arg, 200) };
    case 'command': return { type, cmd: str(r.cmd, 2000), hidden: bool(r.hidden, true) };
    case 'sound': return { type, file: str(r.file, 1000), volume: int(r.volume, 0, 100, 100) };
    case 'counter': return { type, step: int(r.step, -1000, 1000, 1), min: int(r.min, -1e9, 1e9, -1e9), max: int(r.max, -1e9, 1e9, 1e9) };
    default: return { type: 'none' };
  }
}

function sanitizeButton(raw) {
  if (!isObj(raw)) return null;
  const tg = isObj(raw.toggle) ? raw.toggle : {};
  return {
    id: id(raw.id, 'b'),
    label: str(raw.label, 40),
    icon: sanitizeIcon(raw.icon),
    color: hex(raw.color, ''),
    textColor: hex(raw.textColor, ''),
    action: sanitizeAction(raw.action),
    longAction: sanitizeAction(raw.longAction),
    toggle: {
      enabled: bool(tg.enabled, false),
      bind: oneOf(tg.bind, STATE_BINDS, ''),
      bindArg: str(tg.bindArg, 200),
      onLabel: str(tg.onLabel, 40), onIcon: sanitizeIcon(tg.onIcon), onColor: hex(tg.onColor, ''),
      offAction: sanitizeAction(tg.offAction)
    },
    protect: bool(raw.protect, false),
    confirm: bool(raw.confirm, false)
  };
}

function sanitizeTile(raw) {
  const r = isObj(raw) ? raw : {};
  const type = oneOf(r.type, TILE_TYPES, 'clock'); const styles = TILE_STYLES[type];
  return {
    id: id(r.id, 't'), type, w: int(r.w, 1, 4, 1), h: int(r.h, 1, 4, 1), text: str(r.text, 400), target: str(r.target, 40), color: hex(r.color, ''),
    style: styles ? oneOf(r.style, styles, styles[0]) : '', tz: /^[A-Za-z_]+(\/[A-Za-z_+-]+){0,2}$/.test(r.tz || '') ? r.tz : '', label: str(r.label, 30), mins: int(r.mins, 1, 600, 25)
  };
}

// opções das páginas animadas (cada tipo usa só as que fazem sentido)
function sanitizePageOpts(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    seconds: bool(r.seconds, true), h24: bool(r.h24, true), date: bool(r.date, true),
    days: oneOf(Number(r.days), [3, 5, 7], 5), controls: bool(r.controls, true), blur: bool(r.blur, true),
    color: hex(r.color, ''), sens: int(r.sens, 20, 300, 100)
  };
}

function sanitizePage(raw, i) {
  const r = isObj(raw) ? raw : {};
  const type = oneOf(r.type, PAGE_TYPES, 'buttons');
  const page = { id: id(r.id, 'p'), name: str(r.name, 40) || 'Página ' + (i + 1), type, hidden: bool(r.hidden, false), cols: int(r.cols, 0, 12, 0), rows: int(r.rows, 0, 8, 0) };
  if (type === 'buttons') {
    const list = Array.isArray(r.buttons) ? r.buttons.slice(0, MAX_BUTTONS) : [];
    page.buttons = list.map(sanitizeButton);
  } else if (type === 'dashboard') {
    page.tiles = (Array.isArray(r.tiles) ? r.tiles.slice(0, 24) : []).map(sanitizeTile);
  } else {
    page.style = oneOf(r.style, PAGE_STYLES[type], PAGE_STYLES[type][0]);
    page.opts = sanitizePageOpts(r.opts);
  }
  return page;
}

function sanitizeProfile(raw, i) {
  const r = isObj(raw) ? raw : {};
  const pages = (Array.isArray(r.pages) ? r.pages.slice(0, MAX_PAGES) : []).map(sanitizePage);
  const seen = new Set();
  for (const p of pages) { while (seen.has(p.id)) p.id = uid('p'); seen.add(p.id); }
  return {
    id: id(r.id, 'pr'),
    name: str(r.name, 40) || 'Perfil ' + (i + 1),
    // nomes de processo (ex.: obs64.exe) que ativam este perfil sozinho
    match: (Array.isArray(r.match) ? r.match : []).map((m) => str(m, 80).trim().toLowerCase()).filter((m) => /^[a-z0-9 ._()-]+$/.test(m)).slice(0, 20),
    pages: pages.length ? pages : [defaultPage()]
  };
}

function btn(label, emoji, action, extra) { return Object.assign({ id: uid('b'), label, icon: { kind: 'emoji', value: emoji }, action }, extra || {}); }

function defaultPage() {
  return {
    id: uid('p'), name: 'Início', type: 'buttons',
    buttons: [
      btn('Play/Pausa', '⏯️', { type: 'media', key: 'playpause' }),
      btn('Anterior', '⏮️', { type: 'media', key: 'prev' }),
      btn('Próxima', '⏭️', { type: 'media', key: 'next' }),
      btn('Volume −', '🔉', { type: 'media', key: 'voldown' }),
      btn('Volume +', '🔊', { type: 'media', key: 'volup' }),
      btn('Copiar', '📋', { type: 'hotkey', keys: 'ctrl+c' }),
      btn('Colar', '📥', { type: 'hotkey', keys: 'ctrl+v' }),
      btn('Captura', '📸', { type: 'system', cmd: 'screenshot' }),
      btn('Área de trabalho', '🖥️', { type: 'system', cmd: 'desktop' }),
      btn('Bloquear', '🔒', { type: 'system', cmd: 'lock' }, { confirm: true }),
      btn('Navegador', '🌐', { type: 'url', url: 'https://www.google.com' }),
      btn('Gravar (OBS)', '⏺️', { type: 'obs', cmd: 'record' }, { toggle: { enabled: true, bind: 'obs.record', onLabel: 'Gravando', onColor: '#E5484D' } }),
      btn('Contador', '🔢', { type: 'counter', step: 1 }),
      btn('Painel', '📊', { type: 'page', target: 'next' }),
      btn('Gerenciador', '📈', { type: 'system', cmd: 'taskmgr' })
    ]
  };
}

function defaultConfig() {
  const home = defaultPage();
  const dash = { id: uid('p'), name: 'Painel', type: 'dashboard', tiles: [{ type: 'clock', w: 2, h: 2 }, { type: 'weather', w: 2, h: 2 }, { type: 'cpu' }, { type: 'ram' }, { type: 'media', w: 2 }, { type: 'net', w: 2 }, { type: 'date' }, { type: 'disk' }] };
  const clock = { id: uid('p'), name: 'Relógio', type: 'clock', style: 'digital' };
  const media = { id: uid('p'), name: 'Tocando agora', type: 'media', style: 'cover' };
  const prof = { id: 'default', name: 'Padrão', match: [], pages: [home, dash, media, clock] };
  return sanitizeConfig({ version: SCHEMA_VERSION, settings: {}, profiles: [prof], activeProfile: 'default', counters: {} });
}

// Migração de arquivos antigos (v1: { pages }, v2: { pages, settings } sem perfis)
function migrate(raw) {
  if (!isObj(raw)) return null;
  const v = Number(raw.version) || 1;
  if (v < 3 && Array.isArray(raw.pages)) {
    raw = Object.assign({}, raw, { profiles: [{ id: 'default', name: 'Padrão', match: [], pages: raw.pages }], activeProfile: 'default' });
    delete raw.pages;
  }
  raw.version = SCHEMA_VERSION;
  return raw;
}

function sanitizeConfig(raw) {
  const m = migrate(raw);
  if (!m) return defaultConfig();
  const profiles = (Array.isArray(m.profiles) ? m.profiles.slice(0, MAX_PROFILES) : []).map(sanitizeProfile);
  if (!profiles.length) return defaultConfig();
  const seen = new Set();
  for (const p of profiles) { while (seen.has(p.id)) p.id = uid('pr'); seen.add(p.id); }
  const counters = {};
  if (isObj(m.counters)) for (const [k, v] of Object.entries(m.counters).slice(0, 500)) if (/^[a-z0-9_-]{2,40}$/i.test(k) && Number.isFinite(Number(v))) counters[k] = Number(v);
  return {
    version: SCHEMA_VERSION,
    settings: sanitizeSettings(m.settings),
    profiles,
    activeProfile: profiles.some((p) => p.id === m.activeProfile) ? m.activeProfile : profiles[0].id,
    counters
  };
}

module.exports = {
  SCHEMA_VERSION, ACTION_TYPES, MEDIA_KEYS, OBS_CMDS, TILE_TYPES, TILE_STYLES, PET_KINDS, PAGE_TYPES, PAGE_STYLES, THEMES, BUTTON_STYLES, SHAPES, STATE_BINDS, DEFAULT_SETTINGS,
  uid, sanitizeConfig, sanitizeSettings, sanitizeAction, sanitizeButton, sanitizePage, sanitizeProfile, defaultConfig, migrate
};
