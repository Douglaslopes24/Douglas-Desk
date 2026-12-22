/* Douglas Desk — páginas animadas do celular: relógio, clima, previsão, hardware, tocando agora e visualizador */
(function () {
  'use strict';

  const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtBytes = (b) => { if (b == null) return '—'; const u = ['B/s', 'KB/s', 'MB/s', 'GB/s']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return (b < 10 && i ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; };
  const fmtGB = (b) => (b / 1073741824).toFixed(b >= 1e11 ? 0 : 1) + ' GB';
  const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + pad(m % 60) : m) + ':' + pad(s % 60); };
  const svgEl = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

  // ---------- ícones do clima (SVG animado pelo CSS) ----------
  const SUN = '<g class="wi-sun"><circle cx="32" cy="32" r="11" fill="#FFC53D"/><g class="wi-rays" stroke="#FFC53D" stroke-width="3.2" stroke-linecap="round"><path d="M32 9v6M32 49v6M9 32h6M49 32h6M15.7 15.7l4.2 4.2M44.1 44.1l4.2 4.2M15.7 48.3l4.2-4.2M44.1 19.9l4.2-4.2"/></g></g>';
  const MOON = '<g class="wi-moon"><path d="M40 12a20 20 0 1 0 12 30A16 16 0 0 1 40 12z" fill="#D8DEF5"/></g>';
  const CLOUD = (x, y, s, c) => '<g class="wi-cloud" transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><path d="M16 40h30a12 12 0 0 0 0-24 16 16 0 0 0-30.5 4A10 10 0 0 0 16 40z" fill="' + c + '"/></g>';
  const DROPS = (n, c) => { let s = '<g class="wi-drops" stroke="' + c + '" stroke-width="2.6" stroke-linecap="round">'; for (let i = 0; i < n; i++) s += '<path style="animation-delay:' + (i * 0.23).toFixed(2) + 's" d="M' + (22 + i * 8) + ' 46l-3 8"/>'; return s + '</g>'; };
  const FLAKES = '<g class="wi-flakes" fill="#E8F0FF">' + [22, 32, 42].map((x, i) => '<circle style="animation-delay:' + (i * 0.4) + 's" cx="' + x + '" cy="50" r="2.4"/>').join('') + '</g>';
  const BOLT = '<path class="wi-bolt" d="M33 40l-6 11h6l-3 9 10-13h-6l4-7z" fill="#FFD43B"/>';
  const FOG = '<g class="wi-fog" stroke="#C9CEDB" stroke-width="3" stroke-linecap="round"><path d="M14 46h36"/><path d="M20 53h30"/></g>';
  function wIcon(kind, day) {
    const sky = day === false ? MOON : SUN;
    let body;
    switch (kind) {
      case 'clear': body = sky; break;
      case 'partly': body = '<g transform="translate(-8 -6) scale(.85)">' + sky + '</g>' + CLOUD(4, 6, 0.95, '#E9ECF5'); break;
      case 'cloudy': body = CLOUD(-6, -2, 0.8, '#9AA3B8') + CLOUD(4, 6, 0.95, '#E2E6F0'); break;
      case 'fog': body = CLOUD(2, -4, 0.95, '#B8BFCF') + FOG; break;
      case 'drizzle': body = CLOUD(2, -6, 0.95, '#C3CADB') + DROPS(3, '#6FB7FF'); break;
      case 'rain': body = CLOUD(2, -6, 0.95, '#A9B2C7') + DROPS(4, '#4DA3FF'); break;
      case 'snow': body = CLOUD(2, -6, 0.95, '#DDE3F0') + FLAKES; break;
      case 'storm': body = CLOUD(2, -6, 0.95, '#7E869C') + BOLT + DROPS(2, '#4DA3FF'); break;
      default: body = CLOUD(4, 4, 0.95, '#E2E6F0');
    }
    return '<svg class="wi wi-' + kind + '" viewBox="0 0 64 64" aria-hidden="true">' + body + '</svg>';
  }

  // céu de fundo (camadas em CSS) conforme o tempo e se é dia
  function skyNode(kind, day) {
    const s = h('div', 'sky sky-' + kind + (day === false ? ' night' : ' day'));
    if (day === false) { const st = h('div', 'stars'); for (let i = 0; i < 40; i++) { const d = h('i'); d.style.left = (Math.random() * 100) + '%'; d.style.top = (Math.random() * 60) + '%'; d.style.animationDelay = (Math.random() * 3) + 's'; st.appendChild(d); } s.appendChild(st); }
    if (kind === 'clear' || kind === 'partly') s.appendChild(h('div', day === false ? 'orb moon' : 'orb sun'));
    if (kind !== 'clear') for (let i = 0; i < (kind === 'partly' ? 3 : 6); i++) { const c = h('div', 'cloud'); c.style.top = (6 + i * 9) + '%'; c.style.animationDuration = (40 + i * 13) + 's'; c.style.animationDelay = (-i * 11) + 's'; c.style.opacity = String(0.35 + (i % 3) * 0.2); s.appendChild(c); }
    if (kind === 'rain' || kind === 'drizzle' || kind === 'storm') { const r = h('div', 'rain'); const n = kind === 'drizzle' ? 40 : 90; for (let i = 0; i < n; i++) { const d = h('i'); d.style.left = (Math.random() * 100) + '%'; d.style.animationDelay = (Math.random() * 1.2) + 's'; d.style.animationDuration = (0.5 + Math.random() * 0.4) + 's'; r.appendChild(d); } s.appendChild(r); }
    if (kind === 'snow') { const r = h('div', 'snow'); for (let i = 0; i < 60; i++) { const d = h('i'); d.style.left = (Math.random() * 100) + '%'; d.style.animationDelay = (Math.random() * 6) + 's'; d.style.animationDuration = (5 + Math.random() * 5) + 's'; r.appendChild(d); } s.appendChild(r); }
    if (kind === 'storm') s.appendChild(h('div', 'flash'));
    if (kind === 'fog') { s.appendChild(h('div', 'fogband a')); s.appendChild(h('div', 'fogband b')); }
    return s;
  }

  const dayName = (iso, i) => (i === 0 ? 'Hoje' : new Date(iso + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''));
  const hourName = (iso) => iso.slice(11, 13) + 'h';

  // ---------- hora por extenso ----------
  const UN = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta'];
  const HOURS_F = ['', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze'];
  function minuteWords(m) { return m < 20 ? UN[m] : TENS[Math.floor(m / 10)] + (m % 10 ? ' e ' + UN[m % 10] : ''); }
  function timeWords(d) {
    const H = d.getHours(); const M = d.getMinutes();
    let hour; let plural = true; let period = '';
    if (H === 0) { hour = 'meia-noite'; plural = false; } else if (H === 12) { hour = 'meio-dia'; plural = false; }
    else { const h12 = H % 12; hour = HOURS_F[h12]; plural = h12 !== 1; period = H < 5 ? 'da madrugada' : H < 12 ? 'da manhã' : H < 18 ? 'da tarde' : 'da noite'; }
    const rest = M === 0 ? (period ? 'em ponto' : '') : M === 30 ? 'e meia' : 'e ' + minuteWords(M);
    return { lead: plural ? 'São' : 'É', hour, rest, period };
  }

  // ---------- anel de progresso (medidores) ----------
  function gauge(label) {
    const g = h('div', 'gauge');
    g.appendChild(svgEl('<svg viewBox="0 0 120 120"><circle class="g-track" cx="60" cy="60" r="50" pathLength="100"/><circle class="g-val" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="0 100"/></svg>'));
    const t = h('div', 'g-text'); t.appendChild(h('b', 'g-num', '—')); t.appendChild(h('span', 'g-label', label)); g.appendChild(t);
    g.appendChild(h('div', 'g-sub', ''));
    g.set = (pct, sub) => {
      const c = g.querySelector('.g-val'); const v = pct == null ? 0 : clamp(pct, 0, 100);
      c.setAttribute('stroke-dasharray', v + ' 100'); c.style.stroke = v > 85 ? '#FF5C5C' : v > 65 ? '#FFB224' : '';
      g.querySelector('.g-num').textContent = pct == null ? '—' : Math.round(pct) + '%'; g.querySelector('.g-sub').textContent = sub || '';
    };
    return g;
  }

  function sparkSvg(values, max, cls) {
    if (!values || values.length < 2) return '';
    const top = Math.max(max || 0, ...values, 1); const step = 100 / (values.length - 1);
    const pts = values.map((v, i) => (i * step).toFixed(1) + ',' + (40 - (v / top) * 38).toFixed(1)).join(' ');
    return '<svg class="spark ' + (cls || '') + '" viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="0,40 ' + pts + ' 100,40" class="sp-fill"/><polyline points="' + pts + '" class="sp-line" vector-effect="non-scaling-stroke"/></svg>';
  }

  // =================================================================
  function build(pg, api) {
    const root = h('div', 'scene scene-' + pg.type + ' st-' + pg.style);
    if (pg.opts && pg.opts.color) root.style.setProperty('--accent', pg.opts.color);
    const o = pg.opts || {};
    const sc = { el: root, tick() {}, frame: null, onData() {} };
    switch (pg.type) {
      case 'clock': clockScene(root, pg, o, sc); break;
      case 'weather': weatherScene(root, pg, o, sc, api); break;
      case 'forecast': forecastScene(root, pg, o, sc, api); break;
      case 'hardware': hardwareScene(root, pg, o, sc, api); break;
      case 'media': mediaScene(root, pg, o, sc, api); break;
      case 'visualizer': visualizerScene(root, pg, o, sc, api); break;
      default: root.appendChild(h('div', 'empty-msg', 'Página não suportada'));
    }
    return sc;
  }

  // ---------- relógio ----------
  function clockScene(root, pg, o, sc) {
    const dateLine = h('div', 'c-date');
    const fmtDate = (d) => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const hh = (d) => (o.h24 ? d.getHours() : (d.getHours() % 12 || 12));
    const ampm = (d) => (o.h24 ? '' : d.getHours() < 12 ? 'AM' : 'PM');

    if (pg.style === 'analog') {
      const face = svgEl('<svg class="analog" viewBox="0 0 200 200"><circle class="a-face" cx="100" cy="100" r="96"/><g class="a-ticks"></g><g class="a-nums"></g>' +
        '<line class="a-h" x1="100" y1="100" x2="100" y2="52"/><line class="a-m" x1="100" y1="100" x2="100" y2="26"/><line class="a-s" x1="100" y1="114" x2="100" y2="18"/><circle class="a-pin" cx="100" cy="100" r="5"/></svg>');
      const ticks = face.querySelector('.a-ticks'); const nums = face.querySelector('.a-nums');
      let t = ''; for (let i = 0; i < 60; i++) { const big = i % 5 === 0; t += '<line transform="rotate(' + i * 6 + ' 100 100)" x1="100" y1="' + (big ? 10 : 8) + '" x2="100" y2="' + (big ? 22 : 14) + '" class="' + (big ? 'big' : '') + '"/>'; }
      ticks.innerHTML = t;
      let n = ''; for (let i = 1; i <= 12; i++) { const a = (i * 30 - 90) * Math.PI / 180; n += '<text x="' + (100 + Math.cos(a) * 66).toFixed(1) + '" y="' + (100 + Math.sin(a) * 66 + 6).toFixed(1) + '">' + i + '</text>'; }
      nums.innerHTML = n;
      const wrap = h('div', 'c-analog'); wrap.appendChild(face); root.appendChild(wrap);
      if (o.date) root.appendChild(dateLine);
      if (!o.seconds) face.querySelector('.a-s').style.display = 'none';
      const set = (el, deg) => el.setAttribute('transform', 'rotate(' + deg.toFixed(2) + ' 100 100)');
      sc.frame = () => {
        const d = new Date(); const ms = d.getMilliseconds(); const s = d.getSeconds() + ms / 1000; const m = d.getMinutes() + s / 60; const H = (d.getHours() % 12) + m / 60;
        set(face.querySelector('.a-h'), H * 30); set(face.querySelector('.a-m'), m * 6); set(face.querySelector('.a-s'), s * 6);
      };
      sc.tick = () => { dateLine.textContent = fmtDate(new Date()); };
      return;
    }

    if (pg.style === 'flip') {
      const row = h('div', 'flip-row'); const cards = [];
      const mk = () => { const c = h('div', 'flip'); c.innerHTML = '<span class="f-top"></span><span class="f-bot"></span><span class="f-fold"></span>'; cards.push(c); return c; };
      const group = (n) => { const g = h('div', 'flip-group'); for (let i = 0; i < n; i++) g.appendChild(mk()); return g; };
      row.appendChild(group(2)); row.appendChild(h('div', 'flip-sep', ':')); row.appendChild(group(2));
      if (o.seconds) { row.appendChild(h('div', 'flip-sep', ':')); row.appendChild(group(2)); }
      const ap = h('div', 'flip-ampm'); row.appendChild(ap);
      root.appendChild(row); if (o.date) root.appendChild(dateLine);
      const setCard = (c, v) => {
        if (c.dataset.v === v) return;
        const old = c.dataset.v; c.dataset.v = v;
        c.querySelector('.f-top').textContent = v; c.querySelector('.f-bot').textContent = v;
        if (old != null) { const f = c.querySelector('.f-fold'); f.textContent = old; c.classList.remove('flipping'); void c.offsetWidth; c.classList.add('flipping'); }
      };
      sc.tick = () => {
        const d = new Date(); const str = pad(hh(d)) + pad(d.getMinutes()) + (o.seconds ? pad(d.getSeconds()) : '');
        cards.forEach((c, i) => setCard(c, str[i])); ap.textContent = ampm(d); dateLine.textContent = fmtDate(d);
      };
      return;
    }

    if (pg.style === 'words') {
      const w = h('div', 'c-words'); root.appendChild(w); if (o.date) root.appendChild(dateLine);
      let last = '';
      sc.tick = () => {
        const d = new Date(); const t = timeWords(d); const key = t.hour + t.rest;
        dateLine.textContent = fmtDate(d);
        if (key === last) return; last = key;
        w.textContent = '';
        w.appendChild(h('span', 'cw-lead', t.lead)); w.appendChild(h('span', 'cw-hour', t.hour));
        if (t.rest) w.appendChild(h('span', 'cw-rest', t.rest)); if (t.period) w.appendChild(h('span', 'cw-period', t.period));
      };
      return;
    }

    // digital, neon, minimal
    const big = h('div', 'c-time'); const secs = h('span', 'c-sec'); const ap = h('span', 'c-ampm');
    const wrap = h('div', 'c-digital'); wrap.appendChild(big); const side = h('div', 'c-side'); side.appendChild(secs); side.appendChild(ap); wrap.appendChild(side);
    root.appendChild(wrap); if (o.date) root.appendChild(dateLine);
    if (pg.style === 'digital') { const bar = h('div', 'c-secbar'); bar.appendChild(h('i')); root.appendChild(bar); sc.frame = () => { const d = new Date(); bar.firstChild.style.transform = 'scaleX(' + ((d.getSeconds() + d.getMilliseconds() / 1000) / 60).toFixed(4) + ')'; }; }
    sc.tick = () => {
      const d = new Date();
      big.innerHTML = ''; big.appendChild(document.createTextNode(pad(hh(d)))); big.appendChild(h('span', 'c-colon', ':')); big.appendChild(document.createTextNode(pad(d.getMinutes())));
      secs.textContent = o.seconds ? pad(d.getSeconds()) : ''; ap.textContent = ampm(d); dateLine.textContent = fmtDate(d);
    };
  }

  // ---------- clima agora ----------
  function noWeather(root, w) {
    const e = h('div', 'empty-msg'); e.innerHTML = wIcon('cloudy', true);
    e.appendChild(h('b', '', 'Clima indisponível')); e.appendChild(h('span', '', (w && w.error) || 'Escolha a cidade em Ajustes › Clima'));
    root.appendChild(e);
  }

  function weatherScene(root, pg, o, sc, api) {
    sc.onData = (kind) => { if (kind === 'weather' || kind === 'init') draw(); };
    function draw() {
      const w = api.get().weather; root.textContent = '';
      const d = w && w.data; if (!d) return noWeather(root, w);
      const u = '°'; const n = d.now; const today = d.days[0] || {};
      const details = () => {
        const g = h('div', 'w-details');
        for (const [lbl, val] of [['Sensação', n.feels + u], ['Umidade', n.hum + '%'], ['Vento', n.wind + ' km/h'], ['Chuva', (today.pop == null ? '—' : today.pop + '%')]]) { const c = h('div', 'w-det'); c.appendChild(h('span', '', lbl)); c.appendChild(h('b', '', val)); g.appendChild(c); }
        return g;
      };
      if (pg.style === 'sky' || pg.style === 'hourly') root.appendChild(skyNode(n.kind, n.day));
      const main = h('div', 'w-main');
      const icon = h('div', 'w-icon'); icon.innerHTML = wIcon(n.kind, n.day);
      const temp = h('div', 'w-temp', n.temp + u);
      const info = h('div', 'w-info'); info.appendChild(h('div', 'w-cond', n.text)); info.appendChild(h('div', 'w-city', d.city || '')); info.appendChild(h('div', 'w-range', '↑ ' + today.max + u + '   ↓ ' + today.min + u));
      if (pg.style === 'minimal') { main.appendChild(temp); main.appendChild(icon); main.appendChild(info); root.appendChild(main); return; }
      if (pg.style === 'card') {
        const card = h('div', 'w-card'); const top = h('div', 'w-card-top'); top.appendChild(icon); top.appendChild(temp); top.appendChild(info); card.appendChild(top); card.appendChild(details());
        const hrs = h('div', 'w-hours mini'); for (const x of d.hours.slice(1, 7)) hrs.appendChild(hourCell(x, u)); card.appendChild(hrs);
        root.appendChild(card); return;
      }
      main.appendChild(icon); main.appendChild(temp); main.appendChild(info); root.appendChild(main);
      if (pg.style === 'hourly') { const hrs = h('div', 'w-hours'); for (const x of d.hours.slice(0, 12)) hrs.appendChild(hourCell(x, u)); root.appendChild(hrs); }
      else root.appendChild(details());
    }
    function hourCell(x, u) { const c = h('div', 'w-hour'); c.appendChild(h('span', 'wh-t', hourName(x.t))); const i = h('div', 'wh-i'); i.innerHTML = wIcon(x.kind, x.day); c.appendChild(i); c.appendChild(h('b', '', x.temp + u)); if (x.pop) c.appendChild(h('span', 'wh-pop', x.pop + '%')); return c; }
  }

  // ---------- previsão da semana ----------
  function forecastScene(root, pg, o, sc, api) {
    sc.onData = (kind) => { if (kind === 'weather' || kind === 'init') draw(); };
    function draw() {
      const w = api.get().weather; root.textContent = '';
      const d = w && w.data; if (!d || !d.days.length) return noWeather(root, w);
      const days = d.days.slice(0, o.days || 5); const u = '°';
      const head = h('div', 'f-head'); head.appendChild(h('b', '', 'Próximos ' + days.length + ' dias')); head.appendChild(h('span', '', d.city || '')); root.appendChild(head);
      if (pg.style === 'list') {
        const lo = Math.min(...days.map((x) => x.min)); const hi = Math.max(...days.map((x) => x.max)); const span = Math.max(1, hi - lo);
        const list = h('div', 'f-list');
        days.forEach((x, i) => {
          const r = h('div', 'f-row'); r.appendChild(h('span', 'f-day', dayName(x.date, i)));
          const ic = h('div', 'f-ic'); ic.innerHTML = wIcon(x.kind, true); r.appendChild(ic);
          r.appendChild(h('span', 'f-pop', x.pop ? x.pop + '%' : ''));
          r.appendChild(h('span', 'f-min', x.min + u));
          const bar = h('div', 'f-range'); const fill = h('i'); fill.style.left = ((x.min - lo) / span * 100) + '%'; fill.style.right = ((hi - x.max) / span * 100) + '%'; bar.appendChild(fill); r.appendChild(bar);
          r.appendChild(h('span', 'f-max', x.max + u)); list.appendChild(r);
        });
        root.appendChild(list); return;
      }
      if (pg.style === 'chart') {
        const lo = Math.min(...days.map((x) => x.min)) - 2; const hi = Math.max(...days.map((x) => x.max)) + 2; const W = 600; const H = 220; const n = days.length;
        const X = (i) => (i + 0.5) * (W / n); const Y = (v) => 30 + (1 - (v - lo) / (hi - lo)) * (H - 60);
        const line = (k) => days.map((x, i) => X(i).toFixed(1) + ',' + Y(x[k]).toFixed(1)).join(' ');
        let s = '<svg class="f-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><polyline class="fc-max" points="' + line('max') + '"/><polyline class="fc-min" points="' + line('min') + '"/>';
        days.forEach((x, i) => { s += '<circle class="fc-dot max" cx="' + X(i) + '" cy="' + Y(x.max) + '" r="5"/><circle class="fc-dot min" cx="' + X(i) + '" cy="' + Y(x.min) + '" r="5"/>'; });
        s += '</svg>';
        const box = h('div', 'f-chart-box'); box.appendChild(svgEl(s));
        const labels = h('div', 'f-chart-labels'); labels.style.setProperty('--n', n);
        days.forEach((x, i) => { const c = h('div', 'fcl'); c.appendChild(h('b', 'fcl-max', x.max + u)); const ic = h('div', 'f-ic'); ic.innerHTML = wIcon(x.kind, true); c.appendChild(ic); c.appendChild(h('span', 'fcl-day', dayName(x.date, i))); c.appendChild(h('span', 'fcl-min', x.min + u)); labels.appendChild(c); });
        box.appendChild(labels); root.appendChild(box); return;
      }
      const cards = h('div', 'f-cards'); cards.style.setProperty('--n', days.length);
      days.forEach((x, i) => {
        const c = h('div', 'f-card' + (i === 0 ? ' today' : '')); c.appendChild(h('span', 'f-day', dayName(x.date, i)));
        const ic = h('div', 'f-ic'); ic.innerHTML = wIcon(x.kind, true); c.appendChild(ic);
        c.appendChild(h('b', 'f-max', x.max + u)); c.appendChild(h('span', 'f-min', x.min + u));
        c.appendChild(h('span', 'f-pop', x.pop ? '💧 ' + x.pop + '%' : ' ')); cards.appendChild(c);
      });
      root.appendChild(cards);
    }
  }

  // ---------- monitor de hardware ----------
  function hardwareScene(root, pg, o, sc, api) {
    const m0 = () => api.get().metrics;
    if (pg.style === 'gauges') {
      const grid = h('div', 'hw-gauges');
      const gs = { cpu: gauge('CPU'), ram: gauge('Memória'), gpu: gauge('GPU'), disk: gauge('Disco') };
      Object.values(gs).forEach((g) => grid.appendChild(g)); root.appendChild(grid);
      const net = h('div', 'hw-net'); root.appendChild(net);
      sc.onData = () => {
        const m = m0(); if (!m) return;
        gs.cpu.set(m.cpu, m.cores + ' núcleos'); gs.ram.set(m.ram, fmtGB(m.ramUsed) + ' / ' + fmtGB(m.ramTotal));
        gs.gpu.classList.toggle('na', !m.gpu); gs.gpu.set(m.gpu ? m.gpu.load : null, m.gpu ? (m.gpu.temp != null ? m.gpu.temp + ' °C' : '') : 'sem leitura');
        gs.disk.set(m.disk ? m.disk.pct : null, m.disk ? m.disk.name + ' · ' + fmtGB(m.disk.total - m.disk.used) + ' livres' : '');
        net.innerHTML = ''; net.appendChild(h('span', '', '↓ ' + fmtBytes(m.down))); net.appendChild(h('span', '', '↑ ' + fmtBytes(m.up)));
      };
      return;
    }
    if (pg.style === 'bars') {
      const list = h('div', 'hw-bars'); root.appendChild(list);
      const cores = h('div', 'hw-cores'); root.appendChild(cores);
      const row = (k, label) => { const r = h('div', 'hb-row'); r.dataset.k = k; r.appendChild(h('span', 'hb-l', label)); const b = h('div', 'hb-bar'); b.appendChild(h('i')); r.appendChild(b); r.appendChild(h('b', 'hb-v', '—')); list.appendChild(r); return r; };
      const rows = { cpu: row('cpu', 'CPU'), ram: row('ram', 'Memória'), gpu: row('gpu', 'GPU'), disk: row('disk', 'Disco') };
      const set = (r, pct, txt) => { r.querySelector('i').style.width = (pct == null ? 0 : clamp(pct, 0, 100)) + '%'; r.querySelector('i').style.background = pct > 85 ? '#FF5C5C' : pct > 65 ? '#FFB224' : ''; r.querySelector('.hb-v').textContent = txt; };
      sc.onData = () => {
        const m = m0(); if (!m) return;
        set(rows.cpu, m.cpu, m.cpu + '%'); set(rows.ram, m.ram, m.ram + '%');
        set(rows.gpu, m.gpu ? m.gpu.load : null, m.gpu ? m.gpu.load + '%' + (m.gpu.temp != null ? ' · ' + m.gpu.temp + '°' : '') : '—');
        set(rows.disk, m.disk && m.disk.pct, m.disk ? m.disk.pct + '%' : '—');
        const pc = m.perCore || [];
        if (cores.children.length !== pc.length) { cores.textContent = ''; pc.forEach(() => { const c = h('div', 'core'); c.appendChild(h('i')); cores.appendChild(c); }); }
        pc.forEach((v, i) => { const c = cores.children[i].firstChild; c.style.height = v + '%'; c.style.background = v > 85 ? '#FF5C5C' : ''; });
      };
      return;
    }
    if (pg.style === 'graphs') {
      const grid = h('div', 'hw-graphs');
      const card = (k, label) => { const c = h('div', 'hg-card'); c.dataset.k = k; const t = h('div', 'hg-top'); t.appendChild(h('span', '', label)); t.appendChild(h('b', 'hg-v', '—')); c.appendChild(t); c.appendChild(h('div', 'hg-plot')); grid.appendChild(c); return c; };
      const cs = { cpu: card('cpu', 'CPU'), ram: card('ram', 'Memória'), down: card('down', 'Download'), gpu: card('gpu', 'GPU') };
      root.appendChild(grid);
      sc.onData = () => {
        const m = m0(); if (!m) return; const hi = m.history || {};
        const put = (c, txt, vals, max, cls) => { c.querySelector('.hg-v').textContent = txt; c.querySelector('.hg-plot').innerHTML = sparkSvg(vals, max, cls); };
        put(cs.cpu, m.cpu + '%', hi.cpu, 100); put(cs.ram, m.ram + '%', hi.ram, 100);
        put(cs.down, fmtBytes(m.down) + ' · ↑ ' + fmtBytes(m.up), hi.down, 0, 'net');
        put(cs.gpu, m.gpu ? m.gpu.load + '%' : 'sem leitura', hi.gpu, 100);
      };
      return;
    }
    // compact
    const grid = h('div', 'hw-compact');
    const cell = (k, label) => { const c = h('div', 'hc'); c.appendChild(h('span', 'hc-l', label)); c.appendChild(h('b', 'hc-v', '—')); c.appendChild(h('span', 'hc-s', '')); grid.appendChild(c); return c; };
    const cs = { cpu: cell('cpu', 'CPU'), ram: cell('ram', 'RAM'), gpu: cell('gpu', 'GPU'), temp: cell('temp', 'Temp. GPU'), down: cell('down', 'Download'), up: cell('up', 'Upload'), disk: cell('disk', 'Disco'), uptime: cell('uptime', 'Ligado há') };
    root.appendChild(grid);
    sc.onData = () => {
      const m = m0(); if (!m) return;
      const set = (c, v, s) => { c.querySelector('.hc-v').textContent = v; c.querySelector('.hc-s').textContent = s || ''; };
      set(cs.cpu, m.cpu + '%', (m.cpuModel || '').replace(/\(R\)|\(TM\)|CPU|@.*$/g, '').trim().slice(0, 28));
      set(cs.ram, m.ram + '%', fmtGB(m.ramUsed)); set(cs.gpu, m.gpu ? m.gpu.load + '%' : '—', m.gpu ? m.gpu.name.replace(/NVIDIA |GeForce /g, '') : 'sem leitura');
      set(cs.temp, m.gpu && m.gpu.temp != null ? m.gpu.temp + '°' : '—'); set(cs.down, fmtBytes(m.down)); set(cs.up, fmtBytes(m.up));
      set(cs.disk, m.disk ? m.disk.pct + '%' : '—', m.disk ? fmtGB(m.disk.total - m.disk.used) + ' livres' : '');
      const s = m.uptime; set(cs.uptime, Math.floor(s / 86400) ? Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h' : Math.floor(s / 3600) + 'h ' + pad(Math.floor(s % 3600 / 60)) + 'm');
    };
  }

  // ---------- tocando agora ----------
  const CTRL = {
    prev: '<svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15L19.5 12z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>',
    voldown: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    volup: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 12h5M19 9.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 18a3 3 0 1 1-2-2.83V5l12-2v11a3 3 0 1 1-2-2.83V6.2L9 7.6z" fill="currentColor"/></svg>'
  };
  function mediaScene(root, pg, o, sc, api) {
    let cur = null; let coverId = null;
    const bg = h('div', 'm-bg'); const coverBox = h('div', 'm-cover'); const meta = h('div', 'm-meta');
    const title = h('div', 'm-title'); const artist = h('div', 'm-artist'); const app = h('div', 'm-app');
    const prog = h('div', 'm-prog'); const bar = h('div', 'm-bar'); bar.appendChild(h('i')); const tPos = h('span', '', '0:00'); const tDur = h('span', '', '0:00');
    prog.appendChild(tPos); prog.appendChild(bar); prog.appendChild(tDur);
    const ctr = h('div', 'm-ctrl');
    const btn = (key, cls) => { const b = h('button', 'm-btn ' + (cls || '')); b.dataset.act = '1'; b.innerHTML = CTRL[key === 'playpause' ? 'play' : key]; b._act = () => api.mkey(key); b.setAttribute('aria-label', key); return b; };
    if (o.controls) {
      if (pg.style !== 'minimal') ctr.appendChild(btn('voldown', 'small'));
      ctr.appendChild(btn('prev')); const pp = btn('playpause', 'main'); ctr.appendChild(pp); ctr.appendChild(btn('next'));
      if (pg.style !== 'minimal') ctr.appendChild(btn('volup', 'small'));
    }
    const vinyl = h('div', 'vinyl'); vinyl.appendChild(h('div', 'v-grooves')); const label = h('div', 'v-label'); vinyl.appendChild(label);
    meta.appendChild(app); meta.appendChild(title); meta.appendChild(artist); meta.appendChild(prog); meta.appendChild(ctr);
    if (o.blur && pg.style !== 'minimal') root.appendChild(bg);
    const body = h('div', 'm-body'); root.appendChild(body);
    if (pg.style === 'vinyl') { body.appendChild(vinyl); } else if (pg.style !== 'minimal') body.appendChild(coverBox);
    body.appendChild(meta);
    const empty = h('div', 'm-empty'); empty.innerHTML = CTRL.note; empty.appendChild(h('b', '', 'Nada tocando')); empty.appendChild(h('span', '', 'Toque uma música no PC (Spotify, YouTube, player...)'));
    root.appendChild(empty);

    sc.onData = (kind) => {
      if (kind !== 'media' && kind !== 'init') return;
      const s = api.get().media; cur = s && s.info && s.info.title ? s.info : null;
      root.classList.toggle('idle', !cur); if (!cur) return;
      root.classList.toggle('playing', cur.status === 'playing');
      title.textContent = cur.title; artist.textContent = cur.artist + (cur.album && pg.style === 'cover' ? ' — ' + cur.album : ''); app.textContent = cur.appName ? 'Tocando no ' + cur.appName : '';
      const pp = ctr.querySelector('.main'); if (pp) pp.innerHTML = cur.status === 'playing' ? CTRL.pause : CTRL.play;
      if (cur.cover !== coverId) {
        coverId = cur.cover;
        const url = coverId ? '/media/cover?v=' + encodeURIComponent(coverId) : '';
        for (const n of [coverBox, label]) { n.textContent = ''; if (url) { const im = new Image(); im.src = url; im.alt = ''; im.draggable = false; n.appendChild(im); } else n.innerHTML = CTRL.note; }
        bg.style.backgroundImage = url ? 'url("' + url + '")' : '';
      }
      prog.classList.toggle('hidden', !cur.dur);
    };
    sc.frame = () => {
      if (!cur || !cur.dur) return;
      const pos = Math.min(cur.dur, cur.pos + (cur.status === 'playing' ? (Date.now() - cur.at) / 1000 : 0));
      bar.firstChild.style.transform = 'scaleX(' + (pos / cur.dur).toFixed(4) + ')'; tPos.textContent = fmtTime(pos); tDur.textContent = fmtTime(cur.dur);
    };
  }

  // ---------- visualizador de áudio ----------
  function visualizerScene(root, pg, o, sc, api) {
    const cv = h('canvas', 'viz'); root.appendChild(cv);
    const hint = h('div', 'viz-hint'); root.appendChild(hint);
    const ctx = cv.getContext('2d'); const N = 32; const level = new Float32Array(N); const peak = new Float32Array(N);
    let lastData = 0; let W = 0; let H = 0; let dpr = 1;
    function size() { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    sc.onData = (kind) => {
      if (kind === 'audio') {
        const b = api.get().audio || []; lastData = Date.now(); const k = o.sens / 100;
        for (let i = 0; i < N; i++) { const v = clamp(((b[Math.floor(i * b.length / N)] || 0) / 255) * k, 0, 1); level[i] = v > level[i] ? v : level[i] * 0.82 + v * 0.18; }
      }
      if (kind === 'init' || kind === 'audio-state') { const st = api.get().audioState; hint.textContent = st && st.supported === false ? 'O visualizador capta o som do PC no Windows' : ''; }
    };
    sc.frame = (now) => {
      if (!cv.clientWidth) return;
      if (cv.clientWidth !== W || cv.clientHeight !== H) size();
      const idle = Date.now() - lastData > 1500;
      for (let i = 0; i < N; i++) {
        if (idle) level[i] = level[i] * 0.9 + (0.06 + 0.05 * Math.sin(now / 600 + i * 0.5)) * 0.1;
        peak[i] = Math.max(level[i], peak[i] - 0.008);
      }
      hint.classList.toggle('show', idle && !hint.textContent ? false : idle);
      root.classList.toggle('idle', idle);
      const acc = getComputedStyle(root).getPropertyValue('--accent').trim() || '#7C5CFF';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const grad = ctx.createLinearGradient(0, H, 0, 0); grad.addColorStop(0, acc); grad.addColorStop(1, '#00D1B2');
      ctx.fillStyle = grad; ctx.strokeStyle = grad;
      if (pg.style === 'ring') {
        const cx = W / 2; const cy = H / 2; const r = Math.min(W, H) * 0.22; const maxL = Math.min(W, H) * 0.26;
        ctx.lineWidth = Math.max(3, (2 * Math.PI * r) / (N * 2) * 0.6); ctx.lineCap = 'round';
        for (let j = 0; j < N * 2; j++) { const i = j < N ? j : 2 * N - 1 - j; const a = (j / (N * 2)) * Math.PI * 2 - Math.PI / 2; const l = 4 + level[i] * maxL; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.lineTo(cx + Math.cos(a) * (r + l), cy + Math.sin(a) * (r + l)); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(cx, cy, r * (0.86 + level[1] * 0.12), 0, Math.PI * 2); ctx.globalAlpha = 0.18; ctx.fill(); ctx.globalAlpha = 1;
        return;
      }
      if (pg.style === 'wave') {
        ctx.lineWidth = 3; ctx.lineJoin = 'round';
        for (const [amp, alpha, ph] of [[1, 1, 0], [0.6, 0.45, 1.7], [0.35, 0.25, 3.1]]) {
          ctx.globalAlpha = alpha; ctx.beginPath();
          for (let x = 0; x <= W; x += 6) { const t = x / W; const i = Math.min(N - 1, Math.floor(t * N)); const y = H / 2 + Math.sin(t * Math.PI * 6 + now / 300 + ph) * level[i] * H * 0.38 * amp; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.stroke();
        }
        ctx.globalAlpha = 1; return;
      }
      const gap = W / N * 0.22; const bw = W / N - gap;
      for (let i = 0; i < N; i++) {
        const x = i * (bw + gap) + gap / 2;
        if (pg.style === 'mirror') { const l = Math.max(3, level[i] * H * 0.46); roundRect(ctx, x, H / 2 - l, bw, l * 2, bw / 2); ctx.fill(); }
        else { const l = Math.max(4, level[i] * H * 0.88); roundRect(ctx, x, H - l, bw, l, Math.min(8, bw / 2)); ctx.fill(); ctx.globalAlpha = 0.8; ctx.fillRect(x, H - peak[i] * H * 0.88 - 8, bw, 3); ctx.globalAlpha = 1; }
      }
    };
    function roundRect(c, x, y, w, hh, r) { r = Math.min(r, w / 2, hh / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  }

  window.DDScenes = { build, wIcon, timeWords, sparkSvg, CTRL };
})();
