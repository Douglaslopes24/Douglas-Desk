'use strict';
// Douglas Desk — clima e previsão pelo Open-Meteo (grátis, sem chave). O PC busca e repassa aos celulares.
const EventEmitter = require('events');

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const API_URL = 'https://api.open-meteo.com/v1/forecast';
const REFRESH_MS = 15 * 60 * 1000;

// códigos WMO -> tipo de céu (desenho no celular) e texto
const WMO = [
  [[0], 'clear', 'Céu limpo'], [[1], 'partly', 'Poucas nuvens'], [[2], 'partly', 'Parcialmente nublado'], [[3], 'cloudy', 'Nublado'],
  [[45, 48], 'fog', 'Neblina'], [[51, 53, 55, 56, 57], 'drizzle', 'Garoa'], [[61, 63, 66, 80, 81], 'rain', 'Chuva'], [[65, 67, 82], 'rain', 'Chuva forte'],
  [[71, 73, 75, 77, 85, 86], 'snow', 'Neve'], [[95], 'storm', 'Tempestade'], [[96, 99], 'storm', 'Tempestade com granizo']
];
function describe(code) {
  for (const [codes, kind, text] of WMO) if (codes.includes(Number(code))) return { kind, text };
  return { kind: 'cloudy', text: '—' };
}

const r1 = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

function normalize(j, city, unit) {
  const c = j.current || {}; const h = j.hourly || {}; const d = j.daily || {};
  const nowIso = c.time || '';
  let start = (h.time || []).findIndex((t) => t >= nowIso.slice(0, 13));
  if (start < 0) start = 0;
  const hours = (h.time || []).slice(start, start + 24).map((t, i) => {
    const k = start + i; const w = describe(h.weather_code && h.weather_code[k]);
    return { t, temp: r1(h.temperature_2m && h.temperature_2m[k]), pop: r1(h.precipitation_probability && h.precipitation_probability[k]), kind: w.kind, day: h.is_day ? !!h.is_day[k] : true };
  });
  const days = (d.time || []).map((date, i) => {
    const w = describe(d.weather_code && d.weather_code[i]);
    return { date, max: r1(d.temperature_2m_max && d.temperature_2m_max[i]), min: r1(d.temperature_2m_min && d.temperature_2m_min[i]), pop: r1(d.precipitation_probability_max && d.precipitation_probability_max[i]), kind: w.kind, text: w.text, sunrise: (d.sunrise || [])[i] || '', sunset: (d.sunset || [])[i] || '' };
  });
  const w = describe(c.weather_code);
  return {
    at: Date.now(), city, unit, time: nowIso,
    now: { temp: r1(c.temperature_2m), feels: r1(c.apparent_temperature), hum: r1(c.relative_humidity_2m), wind: r1(c.wind_speed_10m), rain: c.precipitation == null ? null : Number(c.precipitation), day: c.is_day == null ? true : !!c.is_day, kind: w.kind, text: w.text },
    hours, days
  };
}

class Weather extends EventEmitter {
  constructor({ fetchFn, getPlace }) {
    super(); this.fetchFn = fetchFn || ((...a) => fetch(...a)); this.getPlace = getPlace;
    this.latest = null; this.error = ''; this.timer = null; this.key = '';
  }

  async search(name) {
    const q = String(name || '').trim().slice(0, 80);
    if (q.length < 2) return [];
    const r = await this._get(GEO_URL + '?count=8&language=pt&format=json&name=' + encodeURIComponent(q));
    return (r.results || []).map((p) => ({ name: p.name, region: [p.admin1, p.country].filter(Boolean).join(', '), lat: p.latitude, lon: p.longitude }));
  }

  async _get(url) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await this.fetchFn(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  async refresh() {
    const p = this.getPlace();
    if (p.lat == null || p.lon == null) { this.latest = null; this.error = 'Escolha a cidade em Ajustes › Clima'; this.emit('update', this.snapshot()); return this.snapshot(); }
    const key = p.lat + ',' + p.lon + ',' + p.unit;
    const q = '?latitude=' + p.lat + '&longitude=' + p.lon + '&timezone=auto&forecast_days=7&wind_speed_unit=kmh' + (p.unit === 'f' ? '&temperature_unit=fahrenheit' : '') +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation' +
      '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset';
    try {
      const j = await this._get(API_URL + q);
      this.latest = normalize(j, p.city, p.unit); this.error = ''; this.key = key;
    } catch (e) {
      this.error = 'Sem dados do clima (' + (e.name === 'AbortError' ? 'tempo esgotado' : e.message) + ')';
      if (this.key !== key) this.latest = null;
    }
    this.emit('update', this.snapshot());
    return this.snapshot();
  }

  snapshot() { return { data: this.latest, error: this.error }; }

  // liga quando algum celular mostra clima; mantém a última leitura
  want(on) {
    if (on && !this.timer) {
      const stale = !this.latest || Date.now() - this.latest.at > REFRESH_MS;
      if (stale) this.refresh().catch(() => { /* */ });
      this.timer = setInterval(() => this.refresh().catch(() => { /* */ }), REFRESH_MS);
      if (this.timer.unref) this.timer.unref();
    } else if (!on && this.timer) { clearInterval(this.timer); this.timer = null; }
  }
  stop() { this.want(false); }
}

module.exports = { Weather, describe, normalize };
