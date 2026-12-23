/* Douglas Desk — blocos (widgets) da página "Painel de widgets".
   Cada bloco: build(tile, api) -> { el, paint(now), frame?(now) }. */
(function () {
  'use strict';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const fmtBytes = (b) => { if (b == null) return '—'; const u = ['B/s', 'KB/s', 'MB/s', 'GB/s']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return (b < 10 && i ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; };
  const fmtUp = (s) => { const d = Math.floor(s / 86400); const h = Math.floor(s % 86400 / 3600); const m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + String(m).padStart(2, '0') + 'm'; };
  const pad = (n) => String(n).padStart(2, '0');
  const LABEL = { clock: 'Hora', date: 'Data', cpu: 'CPU', ram: 'Memória', net: 'Rede', uptime: 'Ligado há', text: '', countdown: 'Contagem', battery: 'Bateria do celular', weather: 'Clima', media: 'Tocando agora', disk: 'Disco', gpu: 'GPU', worldclock: 'Fuso', calendar: 'Calendário', forecast: 'Previsão', stopwatch: 'Cronômetro', timer: 'Foco (pomodoro)', quote: 'Frase', visualizer: 'Som do PC', greeting: '' };
  const QUOTES = [
    'Um passo de cada vez ainda é andar para a frente.', 'Feito é melhor que perfeito.', 'Pausa também faz parte do trabalho.',
    'Grandes coisas começam pequenas.', 'Respira. Você está indo bem.', 'Hoje é um bom dia para terminar aquilo.',
    'Constância vence talento que não treina.', 'Bebe uma água aí.', 'Foco no que dá para controlar.', 'Cada clique conta.'
  ];
  const WEEK = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

  function spark(values, max) {
    if (!values || values.length < 2) return '';
    const top = max || Math.max(1, ...values); const step = 100 / (values.length - 1);
    const pts = values.map((v, i) => (i * step).toFixed(1) + ',' + (40 - (v / top) * 40).toFixed(1)).join(' ');
    return '<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="0,40 ' + pts + ' 100,40" style="fill:color-mix(in srgb, var(--accent) 22%, transparent)" stroke="none"/><polyline points="' + pts + '" fill="none" style="stroke:var(--accent)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>';
  }
  function ring(pct) {
    const c = 2 * Math.PI * 42; const v = Math.max(0, Math.min(100, pct || 0));
    return '<svg class="t-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="tr-bg"/><circle cx="50" cy="50" r="42" class="tr-fg" stroke-dasharray="' + (c * v / 100).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg>';
  }
  function analog(svg, h, m, s, sec) {
    if (!svg.firstChild) {
      let ticks = ''; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ticks += '<line x1="' + (50 + Math.sin(a) * 40) + '" y1="' + (50 - Math.cos(a) * 40) + '" x2="' + (50 + Math.sin(a) * 45) + '" y2="' + (50 - Math.cos(a) * 45) + '" class="ta-tick"/>'; }
      svg.innerHTML = '<circle cx="50" cy="50" r="48" class="ta-face"/>' + ticks + '<line class="ta-h" x1="50" y1="50" x2="50" y2="27"/><line class="ta-m" x1="50" y1="50" x2="50" y2="15"/><line class="ta-s" x1="50" y1="56" x2="50" y2="12"/><circle cx="50" cy="50" r="3" class="ta-dot"/>';
    }
    const set = (q, deg) => svg.querySelector(q).setAttribute('transform', 'rotate(' + deg + ' 50 50)');
    set('.ta-h', (h % 12) * 30 + m * 0.5); set('.ta-m', m * 6 + s * 0.1); const sh = svg.querySelector('.ta-s'); sh.style.display = sec ? '' : 'none'; set('.ta-s', s * 6);
  }
  const zoneTime = (tz, d) => { try { const f = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d); const g = (k) => Number((f.find((x) => x.type === k) || {}).value || 0); return { h: g('hour') % 24, m: g('minute'), s: g('second') }; } catch (_) { return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() }; } };
  const zoneName = (tz) => (tz ? tz.split('/').pop().replace(/_/g, ' ') : 'Local');

  // estado guardado no celular (cronômetro e timer continuam depois de recarregar)
  const load = (k, d) => { try { return Object.assign({}, d, JSON.parse(localStorage.getItem('dd-w-' + k) || '{}')); } catch (_) { return d; } };
  const store = (k, v) => { try { localStorage.setItem('dd-w-' + k, JSON.stringify(v)); } catch (_) { /* */ } };

  function base(t) {
    const n = el('div', 'tile w-' + t.type + (t.style ? ' ws-' + t.style : '')); n.dataset.type = t.type;
    if (t.color) n.style.setProperty('--accent', t.color);
    return n;
  }
  function simple(n, t, label) {
    n.appendChild(el('div', 't-label', t.label || label));
    const v = el('div', 't-value', '—'); const s = el('div', 't-sub', ''); n.appendChild(v); n.appendChild(s);
    return { v, s };
  }

  function build(t, api) {
    const n = base(t); const big = t.w * t.h >= 4; if (big) n.classList.add('big');
    const type = t.type;
    const D = () => api.get();

    // ---------- métricas (CPU, memória, GPU, disco) com 3 visuais ----------
    if (['cpu', 'ram', 'gpu', 'disk'].includes(type)) {
      const { v, s } = simple(n, t, LABEL[type]); let ringBox = null; let bar = null;
      if (t.style === 'gauge') { ringBox = el('div', 't-ringbox'); n.insertBefore(ringBox, v); ringBox.appendChild(v); n.classList.add('gauge-tile'); }
      if (t.style === 'bar' || (type === 'disk' && t.style !== 'gauge')) { bar = el('div', 'bar'); bar.appendChild(el('i')); n.appendChild(bar); }
      return { el: n, paint() {
        const m = D().metrics; if (!m) return;
        let pct = null; let sub = '';
        if (type === 'cpu') { pct = m.cpu; sub = m.cores + ' núcleos' + (m.cpuName ? '' : ''); }
        if (type === 'ram') { pct = m.ram; sub = (m.ramUsed / 1073741824).toFixed(1) + ' / ' + (m.ramTotal / 1073741824).toFixed(0) + ' GB'; }
        if (type === 'gpu') { pct = m.gpu ? m.gpu.load : null; sub = m.gpu ? (m.gpu.temp != null ? m.gpu.temp + ' °C' : '') : 'sem leitura'; }
        if (type === 'disk' && m.disk) { pct = m.disk.pct; sub = m.disk.name + ' · ' + ((m.disk.total - m.disk.used) / 1073741824).toFixed(0) + ' GB livres'; }
        v.textContent = pct == null ? '—' : pct + '%'; s.textContent = sub;
        if (ringBox) { const old = ringBox.querySelector('svg'); const html = ring(pct); if (old) old.outerHTML = html; else ringBox.insertAdjacentHTML('afterbegin', html); }
        else if (bar) bar.firstChild.style.width = (pct || 0) + '%';
        else { const hist = m.history && m.history[type === 'ram' ? 'ram' : type === 'gpu' ? 'gpu' : 'cpu']; const sp = n.querySelector('svg.spark'); const html = spark(hist, 100); if (html) { if (sp) sp.outerHTML = html; else n.insertAdjacentHTML('beforeend', html); } }
        n.classList.toggle('hot', pct != null && pct >= 90);
      } };
    }

    if (type === 'net') {
      const { v, s } = simple(n, t, LABEL.net);
      return { el: n, paint() { const m = D().metrics; if (!m) return; v.textContent = '↓ ' + fmtBytes(m.down); s.textContent = '↑ ' + fmtBytes(m.up); const sp = n.querySelector('svg.spark'); const html = spark(m.history && m.history.down); if (html) { if (sp) sp.outerHTML = html; else n.insertAdjacentHTML('beforeend', html); } } };
    }
    if (type === 'uptime') { const { v, s } = simple(n, t, LABEL.uptime); return { el: n, paint() { const m = D().metrics; if (m) { v.textContent = fmtUp(m.uptime); s.textContent = 'tempo ligado'; } } }; }
    if (type === 'text') { n.appendChild(el('div', 't-label', t.label || '')); n.appendChild(el('div', 't-value t-text', t.text || '…')); return { el: n, paint() {} }; }
    if (type === 'battery') {
      const { v, s } = simple(n, t, LABEL.battery); const bar = el('div', 'bar'); bar.appendChild(el('i')); n.appendChild(bar);
      return { el: n, paint() { const b = D().battery; if (b) { v.textContent = Math.round(b.level * 100) + '%'; s.textContent = b.charging ? '⚡ carregando' : 'na bateria'; bar.firstChild.style.width = Math.round(b.level * 100) + '%'; } } };
    }
    if (type === 'countdown') {
      const { v, s } = simple(n, t, LABEL.countdown);
      return { el: n, paint(now) {
        const tt = Date.parse(t.target || ''); if (!tt) { v.textContent = '—'; s.textContent = 'defina a data'; return; }
        const left = Math.max(0, Math.floor((tt - now) / 1000));
        v.textContent = left > 86400 ? Math.floor(left / 86400) + 'd ' + Math.floor(left % 86400 / 3600) + 'h' : pad(Math.floor(left / 3600)) + ':' + pad(Math.floor(left % 3600 / 60)) + ':' + pad(left % 60);
        s.textContent = left === 0 ? 'chegou! 🎉' : new Date(tt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
        if (left === 0 && !n._done) { n._done = true; api.celebrate(); }
      } };
    }

    // ---------- relógios ----------
    if (type === 'clock' || type === 'worldclock') {
      const tz = type === 'worldclock' ? t.tz : '';
      n.appendChild(el('div', 't-label', t.label || (type === 'worldclock' ? zoneName(tz) : LABEL.clock)));
      const v = el('div', 't-value', '—'); const s = el('div', 't-sub', ''); let svg = null;
      if (t.style === 'analog') { svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 't-analog'); n.appendChild(svg); n.classList.add('analog-tile'); }
      else n.appendChild(v);
      n.appendChild(s);
      const paint = (now) => {
        const z = tz ? zoneTime(tz, now) : { h: now.getHours(), m: now.getMinutes(), s: now.getSeconds() };
        if (svg) analog(svg, z.h, z.m, z.s, true);
        else if (t.style === 'words' && window.DDScenes) { const w = window.DDScenes.timeWords(now); v.textContent = [w.lead, w.hour, w.rest].filter(Boolean).join(' '); v.classList.add('t-words'); }
        else v.textContent = pad(z.h) + ':' + pad(z.m);
        if (tz) { const diff = Math.round(((z.h * 60 + z.m) - (now.getHours() * 60 + now.getMinutes())) / 60); const dd = ((diff + 36) % 24) - 12; s.textContent = (z.h >= 6 && z.h < 18 ? '☀️ ' : '🌙 ') + (dd === 0 ? 'mesmo horário' : (dd > 0 ? '+' : '') + dd + 'h'); }
        else s.textContent = svg ? now.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' }) : pad(z.s) + 's';
      };
      return { el: n, paint };
    }
    if (type === 'date') {
      if (t.style === 'big') {
        n.classList.add('date-big'); const m = el('div', 'db-m'); const d = el('div', 'db-d'); const w = el('div', 'db-w'); n.appendChild(m); n.appendChild(d); n.appendChild(w);
        return { el: n, paint(now) { m.textContent = now.toLocaleDateString('pt-BR', { month: 'long' }); d.textContent = now.getDate(); w.textContent = now.toLocaleDateString('pt-BR', { weekday: 'long' }); } };
      }
      const { v, s } = simple(n, t, LABEL.date);
      return { el: n, paint(now) { v.textContent = now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }); s.textContent = now.toLocaleDateString('pt-BR', { weekday: 'long' }); } };
    }
    if (type === 'calendar') {
      n.appendChild(el('div', 't-label', t.label || '')); const grid = el('div', 'cal'); n.appendChild(grid); let key = '';
      return { el: n, paint(now) {
        const k = now.toDateString() + t.style; if (k === key) return; key = k; grid.textContent = '';
        n.querySelector('.t-label').textContent = t.label || now.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        for (const w of WEEK) grid.appendChild(el('b', '', w));
        if (t.style === 'week') {
          grid.classList.add('cal-week'); const st = new Date(now); st.setDate(now.getDate() - now.getDay());
          for (let i = 0; i < 7; i++) { const d = new Date(st); d.setDate(st.getDate() + i); grid.appendChild(el('span', d.getDate() === now.getDate() ? 'today' : '', d.getDate())); }
          return;
        }
        const first = new Date(now.getFullYear(), now.getMonth(), 1); const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        for (let i = 0; i < first.getDay(); i++) grid.appendChild(el('span', 'off', ''));
        for (let d = 1; d <= days; d++) grid.appendChild(el('span', d === now.getDate() ? 'today' : (new Date(now.getFullYear(), now.getMonth(), d).getDay() % 6 === 0 ? 'we' : ''), d));
      } };
    }

    // ---------- clima ----------
    if (type === 'weather') {
      const { v, s } = simple(n, t, LABEL.weather); const ic = el('div', 't-wicon'); n.appendChild(ic); let wk = '';
      const ex = el('div', 'w-extra'); if (t.style !== 'compact' && big) n.insertBefore(ex, s);
      return { el: n, paint() {
        const w = D().weather && D().weather.data;
        if (!w) { v.textContent = '—'; s.textContent = (D().weather && D().weather.error) || 'escolha a cidade'; return; }
        v.textContent = w.now.temp + '°'; s.textContent = t.style === 'compact' ? w.now.text : w.now.text + (w.city ? ' · ' + w.city : '');
        if (t.style !== 'compact' && big) ex.textContent = 'Sensação ' + w.now.feels + '°  ·  💧 ' + w.now.hum + '%  ·  💨 ' + w.now.wind + ' km/h';
        const k = w.now.kind + w.now.day; if (k !== wk) { wk = k; ic.innerHTML = window.DDScenes.wIcon(w.now.kind, w.now.day); }
      } };
    }
    if (type === 'forecast') {
      n.appendChild(el('div', 't-label', t.label || (t.style === 'hours' ? 'Próximas horas' : 'Próximos dias'))); const row = el('div', 'fc-row'); n.appendChild(row); let key = '';
      return { el: n, paint() {
        const w = D().weather && D().weather.data; if (!w) { if (!row.firstChild) row.appendChild(el('div', 't-sub', (D().weather && D().weather.error) || 'escolha a cidade')); return; }
        const k = w.at + t.style; if (k === key) return; key = k; row.textContent = '';
        const count = Math.max(3, Math.min(8, t.w * 2 + (t.h > 1 ? 1 : 0)));
        if (t.style === 'hours') {
          const nowH = new Date().getHours(); const hrs = (w.hours || []).filter((x) => new Date(x.t).getTime() >= Date.now() - 3600e3).slice(0, count);
          for (const x of hrs) { const c = el('div', 'fc-cell'); c.appendChild(el('small', '', new Date(x.t).getHours() === nowH ? 'Agora' : new Date(x.t).getHours() + 'h')); const i = el('div', 'fc-ic'); i.innerHTML = window.DDScenes.wIcon(x.kind, x.day); c.appendChild(i); c.appendChild(el('b', '', x.temp + '°')); row.appendChild(c); }
        } else {
          for (const [i, d] of (w.days || []).slice(0, count).entries()) { const c = el('div', 'fc-cell'); c.appendChild(el('small', '', i === 0 ? 'Hoje' : new Date(d.date + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''))); const ic = el('div', 'fc-ic'); ic.innerHTML = window.DDScenes.wIcon(d.kind, 1); c.appendChild(ic); c.appendChild(el('b', '', d.max + '°')); c.appendChild(el('span', '', d.min + '°')); row.appendChild(c); }
        }
      } };
    }

    // ---------- música ----------
    if (type === 'media') {
      n.classList.add('media-tile');
      const cv = el('div', 'mt-cover'); const tx = el('div', 'mt-text'); tx.appendChild(el('div', 't-label', t.label || 'Tocando agora'));
      const ti = el('div', 'mt-title', '—'); const ar = el('div', 'mt-artist', ''); tx.appendChild(ti); tx.appendChild(ar);
      n.appendChild(cv); n.appendChild(tx);
      let prog = null; let ctrl = null; let playBtn = null;
      if (t.style !== 'simple') {
        prog = el('div', 'mt-prog'); prog.appendChild(el('i')); tx.appendChild(prog);
        if (t.style === 'controls') {
          ctrl = el('div', 'mt-ctrl');
          for (const [k, g] of [['prev', 'prev'], ['playpause', 'play'], ['next', 'next']]) {
            const b = el('button', 'mt-btn' + (k === 'playpause' ? ' main' : '')); b.dataset.act = '1'; b._act = () => api.mkey(k);
            b.innerHTML = window.DDScenes.CTRL[g] || ''; if (k === 'playpause') playBtn = b; ctrl.appendChild(b);
          }
          tx.appendChild(ctrl);
        }
      }
      if (t.style === 'cover') n.classList.add('mt-big');
      let info = null; let at = 0;
      return { el: n, paint() {
        const m = D().media; const i = m && m.info && m.info.title ? m.info : null; info = i; at = performance.now();
        ti.textContent = i ? i.title : 'Nada tocando'; ar.textContent = i ? i.artist : '';
        n.classList.toggle('playing', !!(i && i.status === 'playing'));
        if (playBtn) { const want = i && i.status === 'playing' ? 'pause' : 'play'; if (playBtn.dataset.g !== want) { playBtn.dataset.g = want; playBtn.innerHTML = window.DDScenes.CTRL[want]; } }
        const cid = i ? i.cover || '' : '';
        if (cv.dataset.c !== cid || !cv.firstChild) {
          cv.dataset.c = cid; cv.textContent = '';
          if (cid) { const im = new Image(); im.src = '/media/cover?v=' + encodeURIComponent(cid); im.alt = ''; cv.appendChild(im); if (t.style === 'cover') n.style.setProperty('--cover', 'url("/media/cover?v=' + encodeURIComponent(cid) + '")'); }
          else { cv.innerHTML = window.DDScenes.CTRL.note; n.style.removeProperty('--cover'); }
        }
      }, frame() {
        if (!prog || !info || !info.dur) { if (prog) prog.firstChild.style.transform = 'scaleX(0)'; return; }
        const pos = info.pos + (info.status === 'playing' ? (performance.now() - at) / 1000 : 0);
        prog.firstChild.style.transform = 'scaleX(' + Math.min(1, pos / info.dur).toFixed(4) + ')';
      } };
    }

    // ---------- cronômetro e foco ----------
    if (type === 'stopwatch') {
      n.appendChild(el('div', 't-label', t.label || LABEL.stopwatch)); const v = el('div', 't-value sw-v', '00:00'); const s = el('div', 't-sub', 'toque para começar');
      const rst = el('button', 'w-mini'); rst.textContent = '↺'; rst.dataset.act = '1';
      n.appendChild(v); n.appendChild(s); n.appendChild(rst); n.dataset.act = '1';
      let st = load(t.id, { run: false, start: 0, acc: 0 });
      const ms = () => st.acc + (st.run ? Date.now() - st.start : 0);
      n._act = () => { st = st.run ? { run: false, start: 0, acc: ms() } : { run: true, start: Date.now(), acc: st.acc }; store(t.id, st); api.buzz(8); };
      rst._act = () => { st = { run: false, start: 0, acc: 0 }; store(t.id, st); api.buzz(14); };
      return { el: n, paint() {}, frame() {
        const x = ms(); const m = Math.floor(x / 60000); const sec = Math.floor(x / 1000) % 60; const cs = Math.floor(x / 100) % 10;
        v.textContent = (m >= 60 ? Math.floor(m / 60) + ':' + pad(m % 60) : pad(m)) + ':' + pad(sec) + '.' + cs;
        s.textContent = st.run ? 'rodando · toque para pausar' : x ? 'pausado · ↺ zera' : 'toque para começar'; n.classList.toggle('running', st.run);
      } };
    }
    if (type === 'timer') {
      n.appendChild(el('div', 't-label', t.label || LABEL.timer)); const box = el('div', 't-ringbox'); const v = el('div', 't-value', ''); box.appendChild(v); n.appendChild(box);
      const s = el('div', 't-sub', ''); n.appendChild(s); const rst = el('button', 'w-mini'); rst.textContent = '↺'; rst.dataset.act = '1'; n.appendChild(rst); n.dataset.act = '1';
      const total = (t.mins || 25) * 60000; let st = load(t.id, { run: false, end: 0, left: total });
      const left = () => (st.run ? Math.max(0, st.end - Date.now()) : st.left);
      n._act = () => { st = st.run ? { run: false, end: 0, left: left() } : { run: true, end: Date.now() + (st.left > 0 ? st.left : total), left: 0 }; store(t.id, st); api.buzz(8); };
      rst._act = () => { st = { run: false, end: 0, left: total }; store(t.id, st); api.buzz(14); };
      let lastPct = -1;
      return { el: n, paint() {}, frame() {
        const l = left(); const pct = Math.round(100 - (l / total) * 100);
        v.textContent = pad(Math.floor(l / 60000)) + ':' + pad(Math.floor(l / 1000) % 60);
        if (pct !== lastPct) { lastPct = pct; const old = box.querySelector('svg'); const html = ring(pct); if (old) old.outerHTML = html; else box.insertAdjacentHTML('afterbegin', html); }
        if (st.run && l <= 0) { st = { run: false, end: 0, left: 0 }; store(t.id, st); api.buzz([60, 80, 60, 80, 120]); api.toast('⏰ ' + (t.label || 'Tempo de foco') + ' acabou!'); api.celebrate(); }
        s.textContent = st.run ? 'focando…' : l === 0 ? 'acabou! ↺ recomeça' : l < total ? 'pausado' : (t.mins || 25) + ' min · toque para começar'; n.classList.toggle('running', st.run);
      } };
    }

    // ---------- frase e saudação ----------
    if (type === 'quote' || type === 'greeting') {
      const lines = (t.text || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const list = lines.length ? lines : QUOTES;
      const hi = el('div', 'gr-hi'); const q = el('div', 'q-text'); const s = el('div', 't-sub', '');
      if (type === 'greeting') n.appendChild(hi); else n.appendChild(el('div', 't-label', t.label || ''));
      if (type === 'quote' || t.style === 'quote') n.appendChild(q);
      n.appendChild(s);
      let i = Math.floor(Math.random() * list.length); let next = 0;
      return { el: n, paint(now) {
        if (type === 'greeting') {
          const h = now.getHours(); hi.textContent = (h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite') + (t.label ? ', ' + t.label : '') + (h < 12 ? ' ☀️' : h < 18 ? ' 🌤️' : ' 🌙');
          s.textContent = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        }
        if (Date.now() > next) { next = Date.now() + 15000; q.classList.remove('in'); void q.offsetWidth; q.textContent = list[i % list.length]; i++; q.classList.add('in'); }
      } };
    }

    // ---------- som do PC ----------
    if (type === 'visualizer') {
      n.appendChild(el('div', 't-label', t.label || LABEL.visualizer)); const c = document.createElement('canvas'); c.className = 'mini-vis'; n.appendChild(c); n.classList.add('vis-tile');
      const sm = new Array(32).fill(0);
      return { el: n, paint() {}, frame(now) {
        const r = c.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); const w = Math.round(r.width * dpr); const h = Math.round(r.height * dpr);
        if (!w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
        const a = D().audio; const col = getComputedStyle(n).getPropertyValue('--accent').trim() || '#7C5CFF';
        for (let i = 0; i < 32; i++) {
          const raw = a ? (a[Math.floor(i * a.length / 32)] || 0) / 255 : (Math.sin(now / 600 + i * 0.5) * 0.5 + 0.5) * 0.15;
          sm[i] += (raw - sm[i]) * 0.35;
        }
        g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 2 * dpr;
        if (t.style === 'wave') { g.beginPath(); for (let i = 0; i < 32; i++) { const x = i / 31 * w; const y = h / 2 + Math.sin(now / 200 + i) * sm[i] * h * 0.45; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); return; }
        const bw = w / 32; for (let i = 0; i < 32; i++) { const bh = Math.max(2 * dpr, sm[i] * h); g.globalAlpha = 0.55 + sm[i] * 0.45; g.fillRect(i * bw + 1, h - bh, bw - 2, bh); } g.globalAlpha = 1;
      } };
    }

    const { v } = simple(n, t, LABEL[type] || type); v.textContent = '—';
    return { el: n, paint() {} };
  }

  window.DDWidgets = { build, LABEL, QUOTES };
})();
