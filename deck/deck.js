/* Douglas Desk — painel do celular */
(function () {
  'use strict';
  const TOKEN = document.querySelector('meta[name=dd-token]').content;
  const BOOT = document.querySelector('meta[name=dd-boot]').content;
  const $ = (id) => document.getElementById(id);
  const track = $('track'); const stage = $('stage');
  const LONG_MS = 480;
  const APP = window.DDApp || null;      // dentro do app Android Douglas Desk
  if (APP) { document.body.classList.add('in-app'); $('fsBtn').classList.add('hidden'); $('menuBtn').classList.remove('hidden'); $('menuBtn').onclick = () => APP.menu(); }

  let ws = null; let rid = 0; const waits = new Map();
  let cfg = null; let states = {}; let metrics = null; let pin = false;
  let weather = null; let media = null; let audio = null; let audioState = null; let scenes = [];
  // prévia dentro do editor do PC: sem barra, abre na página pedida, não conta como celular
  const PREVIEW = new URLSearchParams(location.search).get('preview') || ''; let previewId = PREVIEW;
  if (PREVIEW) document.body.classList.add('preview');
  let idx = 0; const history = []; let fails = 0; let backoff = 400; let lastPong = 0;
  let deviceId = '';
  try { deviceId = localStorage.getItem('dd-device') || ''; if (!deviceId) { deviceId = 'd' + Math.random().toString(36).slice(2, 12); localStorage.setItem('dd-device', deviceId); } } catch (_) { deviceId = 'd' + Date.now(); }

  // ---------- utilidades ----------
  let toastT = 0;
  function toast(msg, err) { const t = $('toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2400); }
  const buzz = (p) => {
    if (!cfg || !cfg.settings.haptics) return;
    try { if (APP) APP.haptic(Array.isArray(p) ? 'long' : 'tap'); else if (navigator.vibrate) navigator.vibrate(p); } catch (_) { /* */ }
  };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const fmtBytes = (b) => { if (b == null) return '—'; const u = ['B/s', 'KB/s', 'MB/s', 'GB/s']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return (b < 10 && i ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; };
  const fmtUp = (s) => { const d = Math.floor(s / 86400); const h = Math.floor(s % 86400 / 3600); const m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + h + 'h ' + String(m).padStart(2, '0') + 'm'; };

  // ---------- conexão ----------
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    ws = new WebSocket(proto + location.host + '/ws?t=' + encodeURIComponent(TOKEN));
    ws.onopen = () => {
      fails = 0; backoff = 400; setNet('ok');
      request('hello', { deviceId: PREVIEW ? 'preview' : deviceId, preview: !!PREVIEW, w: innerWidth * devicePixelRatio, h: innerHeight * devicePixelRatio, name: PREVIEW ? 'Prévia' : deviceName() }).then((r) => {
        if (!r || !r.ok) return;
        pin = r.pin; metrics = r.metrics; states = r.state || {}; weather = r.weather || null; media = r.media || null;
        applyConfig(r.config);
        $('offline').classList.add('hidden');
        $('sleeping').classList.toggle('hidden', !r.off);
      });
    };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (_) { return; } onMessage(m); };
    ws.onclose = () => {
      setNet('off'); for (const w of waits.values()) w({ ok: false, error: 'Sem conexão' }); waits.clear();
      fails++;
      if (fails > 1) $('offline').classList.remove('hidden');
      if (APP && fails === 4) { try { APP.lost(); } catch (_) { /* */ } }   // o app procura o PC (talvez com outro IP)
      // o PC reiniciou o programa: a página tem um token novo
      if (fails >= 3) fetch('/dd-ping', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.id && j.id !== BOOT) location.reload(); }).catch(() => { /* */ });
      setTimeout(connect, backoff); backoff = Math.min(5000, backoff * 1.7);
    };
  }
  function send(obj) { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(obj)); return true; } } catch (_) { /* */ } return false; }
  function request(t, data) {
    return new Promise((resolve) => {
      const id = ++rid; const timer = setTimeout(() => { waits.delete(id); resolve({ ok: false, error: 'O PC não respondeu' }); }, 20000);
      waits.set(id, (r) => { clearTimeout(timer); resolve(r); });
      if (!send(Object.assign({ t, rid: id }, data))) { waits.delete(id); clearTimeout(timer); resolve({ ok: false, error: 'Sem conexão com o PC' }); }
    });
  }
  function onMessage(m) {
    switch (m.t) {
      case 'reply': { const w = waits.get(m.rid); if (w) { waits.delete(m.rid); w(m); } break; }
      case 'pong': { const ms = Date.now() - m.at; lastPong = Date.now(); $('latency').textContent = ms + ' ms'; setNet(ms > 150 ? 'bad' : 'ok'); break; }
      case 'config': states = m.state || states; applyConfig(m.config); break;
      case 'state': states = m.state || {}; paintStates(); break;
      case 'metrics': metrics = m.m; paintTiles(); feed('metrics'); break;
      case 'weather': weather = m.w; paintTiles(); feed('weather'); break;
      case 'media': media = m.m; paintTiles(); feed('media'); break;
      case 'audio': audio = m.b; feed('audio'); break;
      case 'bye': bye(m.sec); break;
      case 'byecancel': $('bye').classList.add('hidden'); clearInterval(byeT); break;
      case 'toast': toast(m.text, m.err); break;
      default: break;
    }
  }
  setInterval(() => { send({ t: 'ping', at: Date.now() }); if (lastPong && Date.now() - lastPong > 25000 && ws) { try { ws.close(); } catch (_) { /* */ } } }, 5000);
  function setNet(s) { const n = $('net'); n.className = 'net' + (s === 'ok' ? '' : ' ' + s); if (s === 'off') $('latency').textContent = ''; }
  function deviceName() { const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent); return m ? m[1].replace(/ Build.*/, '').trim() : ''; }

  // ---------- configuração e desenho ----------
  function applyConfig(c) {
    const prevPage = cfg && cfg.pages[idx] && cfg.pages[idx].id;
    cfg = c; const s = c.settings; const b = document.body;
    b.dataset.theme = s.theme; b.dataset.style = s.buttonStyle; b.dataset.shape = s.shape; b.dataset.labels = String(s.showLabels); b.dataset.lsize = s.labelSize;
    document.documentElement.style.setProperty('--accent', s.accent);
    $('profileName').textContent = c.profile.name;
    $('profileBtn').classList.toggle('hidden', c.profiles.length < 2);
    let i = PREVIEW ? c.pages.findIndex((p) => p.id === previewId) : -1;
    if (i < 0 && prevPage) i = c.pages.findIndex((p) => p.id === prevPage);
    if (i < 0) { try { const saved = localStorage.getItem('dd-page-' + c.profile.id); i = c.pages.findIndex((p) => p.id === saved); } catch (_) { /* */ } }
    idx = i >= 0 ? i : firstVisible();
    render();
  }
  const visibleIdx = () => cfg.pages.map((p, i) => (p.hidden ? -1 : i)).filter((i) => i >= 0);
  function firstVisible() { const v = visibleIdx(); return v.length ? v[0] : 0; }

  function gridFor(pg) {
    const s = cfg.settings; let c = pg.cols || s.cols; let r = pg.rows || s.rows;
    if (s.adaptiveGrid && c !== r) { const portrait = innerHeight > innerWidth * 1.05; if ((c > r) === portrait) { const t = c; c = r; r = t; } }
    return { c, r, swapped: c !== (pg.cols || s.cols) };
  }

  function render() {
    track.textContent = ''; scenes = [];
    cfg.pages.forEach((pg, i) => {
      const page = el('section', 'page'); page.dataset.i = i;
      if (pg.type === 'dashboard') page.appendChild(renderDash(pg));
      else if (pg.type === 'buttons') page.appendChild(renderGrid(pg));
      else { const sc = window.DDScenes.build(pg, sceneApi); sc.i = i; scenes[i] = sc; page.appendChild(sc.el); try { sc.onData('init'); sc.tick(); } catch (_) { /* */ } }
      track.appendChild(page);
    });
    renderDots(); go(idx, false); paintStates(); paintTiles();
  }

  function renderDots() {
    const d = $('dots'); d.textContent = '';
    const vis = visibleIdx(); if (vis.length < 2) return;
    for (const i of vis) { const b = el('button'); b.setAttribute('aria-label', cfg.pages[i].name); b.className = i === idx ? 'on' : ''; b.onclick = () => go(i, true); d.appendChild(b); }
  }

  function iconNode(icon) {
    const wrap = el('div', 'ic');
    if (!icon || !icon.value) return wrap;
    if (icon.kind === 'image') { const im = new Image(); im.src = icon.value; im.alt = ''; im.draggable = false; wrap.appendChild(im); }
    else if (icon.kind === 'glyph') wrap.innerHTML = window.DDGlyphs.svg(icon.value, 64);   // ícones fixos do próprio programa
    else if (icon.kind === 'text') wrap.appendChild(el('span', 'txt', icon.value));
    else wrap.textContent = icon.value;
    return wrap;
  }

  function renderGrid(pg) {
    const { c, r, swapped } = gridFor(pg);
    const g = el('div', 'grid'); g.style.setProperty('--c', c); g.style.setProperty('--r', r);
    const total = c * r; const base = pg.cols || cfg.settings.cols;
    for (let k = 0; k < total; k++) {
      // grade girada: mantém a posição visual (linha/coluna) dos botões
      let src = k;
      if (swapped) { const row = Math.floor(k / c); const col = k % c; src = col * base + row; }
      const b = pg.buttons[src];
      g.appendChild(b ? keyNode(pg, b) : el('div', 'key empty blank'));
    }
    return g;
  }

  function keyNode(pg, b) {
    const k = el('button', 'key'); k.dataset.id = b.id; k.dataset.page = pg.id;
    if (b.kind === 'none' && !b.label && !(b.icon && b.icon.value)) { k.className = 'key empty blank'; return k; }
    if (b.color) { k.classList.add('has-color'); k.style.setProperty('--kc', b.color); }
    if (b.textColor) k.style.setProperty('--tc', b.textColor);
    k.appendChild(el('div', 'hold'));
    k.appendChild(iconNode(b.icon));
    k.appendChild(el('div', 'lb', b.label));
    if (b.long) { const c = el('div', 'corner'); c.innerHTML = '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="3" fill="currentColor"/></svg>'; k.appendChild(c); }
    if (b.protect) { const c = el('div', 'corner'); c.innerHTML = window.DDGlyphs.svg('lock', 12); k.appendChild(c); }
    k.setAttribute('aria-label', b.label || 'Botão');
    k._b = b;
    return k;
  }

  function paintStates() {
    if (!cfg) return;
    for (const k of track.querySelectorAll('.key[data-id]')) {
      const b = k._b; if (!b) continue; const st = states[b.id] || {};
      const on = !!st.on;
      k.classList.toggle('on', on); k.classList.toggle('running', !!st.running);
      if (b.toggle) {
        const color = b.toggle.onColor || '';
        k.style.setProperty('--on', color || 'var(--accent)'); k.classList.toggle('on-fill', on && !!color);
        const lb = k.querySelector('.lb'); lb.textContent = on && b.toggle.onLabel ? b.toggle.onLabel : b.label;
        const want = on && b.toggle.onIcon && b.toggle.onIcon.value ? b.toggle.onIcon : b.icon;
        if (k._icon !== want) { k._icon = want; k.querySelector('.ic').replaceWith(iconNode(want)); }
      }
      if (b.kind === 'counter') {
        let badge = k.querySelector('.badge'); if (!badge) { badge = el('div', 'badge'); k.appendChild(badge); }
        badge.textContent = String(st.counter || 0);
      }
    }
  }

  // ---------- páginas animadas ----------
  const sceneApi = {
    get: () => ({ weather, media, metrics, audio, audioState }),
    mkey: async (key) => { buzz(8); const r = await request('mkey', { key }); if (!r.ok) toast(r.error || 'Falhou', true); }
  };
  function feed(kind) { for (const sc of scenes) if (sc) { try { sc.onData(kind); } catch (_) { /* */ } } }
  setInterval(() => { for (const sc of scenes) if (sc) { try { sc.tick(); } catch (_) { /* */ } } }, 1000);
  // animação contínua (ponteiros, visualizador, barra da música) só na página que está na tela
  (function loop(now) { const sc = scenes[idx]; if (sc && sc.frame && document.visibilityState === 'visible') { try { sc.frame(now); } catch (_) { /* */ } } requestAnimationFrame(loop); })(performance.now());

  // ---------- painel com métricas ----------
  const TILE_LABEL = { clock: 'Hora', date: 'Data', cpu: 'CPU', ram: 'Memória', net: 'Rede', uptime: 'Ligado há', text: '', countdown: 'Contagem', battery: 'Bateria do celular', weather: 'Clima', media: 'Tocando agora', disk: 'Disco', gpu: 'GPU' };
  function renderDash(pg) {
    const { c } = gridFor(pg);
    const d = el('div', 'dash'); d.style.setProperty('--c', Math.max(2, Math.min(c, 6)));
    for (const t of pg.tiles) {
      const n = el('div', 'tile'); n.dataset.type = t.type; n.dataset.target = t.target || '';
      n.style.gridColumn = 'span ' + Math.min(t.w, Math.max(2, Math.min(c, 6))); n.style.gridRow = 'span ' + t.h;
      if (t.w * t.h >= 4) n.classList.add('big');
      if (t.color) n.style.setProperty('--accent', t.color);
      if (t.type === 'media') { n.classList.add('media-tile'); const cv = el('div', 'mt-cover'); const tx = el('div', 'mt-text'); tx.appendChild(el('div', 't-label', 'Tocando agora')); tx.appendChild(el('div', 'mt-title', '—')); tx.appendChild(el('div', 'mt-artist', '')); n.appendChild(cv); n.appendChild(tx); d.appendChild(n); continue; }
      n.appendChild(el('div', 't-label', t.type === 'text' ? '' : TILE_LABEL[t.type]));
      n.appendChild(el('div', 't-value', t.type === 'text' ? t.text : '—'));
      n.appendChild(el('div', 't-sub', ''));
      d.appendChild(n);
    }
    return d;
  }
  function spark(values) {
    if (!values || values.length < 2) return '';
    const w = 100; const h = 40; const step = w / (values.length - 1);
    const pts = values.map((v, i) => (i * step).toFixed(1) + ',' + (h - (v / 100) * h).toFixed(1)).join(' ');
    return '<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="0,40 ' + pts + ' 100,40" style="fill:color-mix(in srgb, var(--accent) 22%, transparent)" stroke="none"/><polyline points="' + pts + '" fill="none" style="stroke:var(--accent)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>';
  }
  let battery = null;
  if (navigator.getBattery) navigator.getBattery().then((b) => { battery = b; b.addEventListener('levelchange', paintTiles); b.addEventListener('chargingchange', paintTiles); }).catch(() => { /* */ });
  function paintTiles() {
    const now = new Date(); const m = metrics;
    for (const n of track.querySelectorAll('.tile')) {
      const v = n.querySelector('.t-value'); const s = n.querySelector('.t-sub'); const type = n.dataset.type;
      const setSpark = (vals) => { let sp = n.querySelector('svg.spark'); const html = spark(vals); if (!html) return; if (sp) sp.outerHTML = html; else n.insertAdjacentHTML('beforeend', html); };
      if (type === 'clock') { v.textContent = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); s.textContent = now.toLocaleTimeString('pt-BR', { second: '2-digit' }).padStart(2, '0') + 's'; }
      else if (type === 'date') { v.textContent = now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }); s.textContent = now.toLocaleDateString('pt-BR', { weekday: 'long' }); }
      else if (type === 'cpu' && m) { v.textContent = m.cpu + '%'; s.textContent = m.cores + ' núcleos'; setSpark(m.history.cpu); }
      else if (type === 'ram' && m) { v.textContent = m.ram + '%'; s.textContent = (m.ramUsed / 1073741824).toFixed(1) + ' / ' + (m.ramTotal / 1073741824).toFixed(0) + ' GB'; setSpark(m.history.ram); }
      else if (type === 'net' && m) { v.textContent = '↓ ' + fmtBytes(m.down); s.textContent = '↑ ' + fmtBytes(m.up); }
      else if (type === 'uptime' && m) { v.textContent = fmtUp(m.uptime); s.textContent = 'tempo ligado'; }
      else if (type === 'countdown') {
        const t = Date.parse(n.dataset.target || ''); if (!t) { v.textContent = '—'; s.textContent = 'defina a data'; continue; }
        const left = Math.max(0, Math.floor((t - now) / 1000)); v.textContent = left > 86400 ? Math.floor(left / 86400) + 'd ' + Math.floor(left % 86400 / 3600) + 'h' : String(Math.floor(left / 3600)).padStart(2, '0') + ':' + String(Math.floor(left % 3600 / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
        s.textContent = new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      } else if (type === 'battery') { if (battery) { v.textContent = Math.round(battery.level * 100) + '%'; s.textContent = battery.charging ? 'carregando' : 'na bateria'; } }
      else if (type === 'disk' && m && m.disk) { v.textContent = m.disk.pct + '%'; s.textContent = m.disk.name + ' · ' + ((m.disk.total - m.disk.used) / 1073741824).toFixed(0) + ' GB livres'; }
      else if (type === 'gpu' && m) { v.textContent = m.gpu ? m.gpu.load + '%' : '—'; s.textContent = m.gpu ? (m.gpu.temp != null ? m.gpu.temp + ' °C' : '') : 'sem leitura'; if (m.gpu) setSpark(m.history.gpu); }
      else if (type === 'weather') {
        const w = weather && weather.data;
        if (!w) { v.textContent = '—'; s.textContent = (weather && weather.error) || 'escolha a cidade'; continue; }
        v.textContent = w.now.temp + '°'; s.textContent = w.now.text + (w.city ? ' · ' + w.city : '');
        const key = w.now.kind + w.now.day; if (n.dataset.wk !== key) { n.dataset.wk = key; let ic = n.querySelector('.t-wicon'); if (!ic) { ic = el('div', 't-wicon'); n.appendChild(ic); } ic.innerHTML = window.DDScenes.wIcon(w.now.kind, w.now.day); }
      } else if (type === 'media') {
        const i = media && media.info && media.info.title ? media.info : null;
        n.querySelector('.mt-title').textContent = i ? i.title : 'Nada tocando'; n.querySelector('.mt-artist').textContent = i ? i.artist : '';
        const cid = i ? i.cover || '' : ''; const cv = n.querySelector('.mt-cover');
        if (cv.dataset.c !== cid || !cv.firstChild) { cv.dataset.c = cid; cv.textContent = ''; if (cid) { const im = new Image(); im.src = '/media/cover?v=' + encodeURIComponent(cid); im.alt = ''; cv.appendChild(im); } else cv.innerHTML = window.DDScenes.CTRL.note; }
      }
    }
  }
  setInterval(paintTiles, 1000);

  // ---------- navegação ----------
  function go(i, anim, fromNav) {
    if (!cfg || i < 0 || i >= cfg.pages.length) return;
    if (fromNav && i !== idx) history.push(idx);
    idx = i; track.classList.toggle('anim', !!anim);
    track.style.transform = 'translateX(' + (-i * 100) + '%)';
    for (const b of $('dots').children) b.className = '';
    const vis = visibleIdx(); const di = vis.indexOf(i); if (di >= 0 && $('dots').children[di]) $('dots').children[di].className = 'on';
    if (!PREVIEW) { try { localStorage.setItem('dd-page-' + cfg.profile.id, cfg.pages[i].id); } catch (_) { /* */ } }
    send({ t: 'page', page: cfg.pages[i].id });
  }
  function step(dir) {
    const vis = visibleIdx(); if (!vis.length) return;
    let p = vis.indexOf(idx);
    if (p < 0) { back(); return; }                     // estava numa pasta escondida
    p = (p + dir + vis.length) % vis.length; go(vis[p], true);
  }
  function back() { const p = history.pop(); go(p != null ? p : firstVisible(), true); }
  function navigate(nav) {
    const t = nav.page;
    if (t === 'next') step(1); else if (t === 'prev') step(-1); else if (t === 'back') back(); else if (t === 'home') { history.length = 0; go(firstVisible(), true); }
    else { const i = cfg.pages.findIndex((p) => p.id === t); if (i >= 0) go(i, true, true); else toast('Página não encontrada', true); }
  }

  // ---------- toque, toque longo e deslizar ----------
  let pd = null;
  stage.addEventListener('pointerdown', (e) => {
    if (pd || !cfg) return;
    wakeDim(); goFullscreenOnce();
    const key = e.target.closest('.key[data-id]'); const act = key ? null : e.target.closest('[data-act]');
    pd = { x: e.clientX, y: e.clientY, t: Date.now(), key, act, id: e.pointerId, drag: false, longFired: false, timer: 0 };
    if (act) act.classList.add('pressed');
    if (key) {
      key.classList.add('pressed'); buzz(8);
      ripple(key, e);
      if (key._b.long) { key.classList.add('holding'); pd.timer = setTimeout(() => { pd && (pd.longFired = true); key.classList.remove('holding', 'pressed'); buzz([12, 40, 12]); press(key, true); }, LONG_MS); }
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pd || e.pointerId !== pd.id) return;
    const dx = e.clientX - pd.x; const dy = e.clientY - pd.y;
    if (!pd.drag && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) && cfg.settings.swipe !== false) {
      pd.drag = true; clearTimeout(pd.timer); if (pd.key) pd.key.classList.remove('pressed', 'holding'); if (pd.act) pd.act.classList.remove('pressed');
      track.classList.remove('anim');
    }
    if (pd.drag) { const w = stage.clientWidth; track.style.transform = 'translateX(calc(' + (-idx * 100) + '% + ' + dx + 'px))'; pd.dx = dx; pd.w = w; }
    else if (pd.key && Math.hypot(dx, dy) > 24) { clearTimeout(pd.timer); pd.key.classList.remove('pressed', 'holding'); pd.key = null; }
  });
  function endPointer(e, cancelled) {
    if (!pd || e.pointerId !== pd.id) return;
    const p = pd; pd = null; clearTimeout(p.timer);
    if (p.act) { p.act.classList.remove('pressed'); if (!p.drag && !cancelled && p.act._act) p.act._act(); }
    if (p.drag) {
      const v = Math.abs(p.dx) / Math.max(1, Date.now() - p.t);
      if (Math.abs(p.dx) > p.w * 0.22 || v > 0.5) step(p.dx < 0 ? 1 : -1); else go(idx, true);
      return;
    }
    if (p.key) { p.key.classList.remove('pressed', 'holding'); if (!cancelled && !p.longFired) press(p.key, false); }
  }
  stage.addEventListener('pointerup', (e) => endPointer(e, false));
  stage.addEventListener('pointercancel', (e) => endPointer(e, true));
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  function ripple(key, e) {
    const r = key.getBoundingClientRect(); const s = Math.max(r.width, r.height);
    const d = el('span', 'ripple'); d.style.width = d.style.height = s + 'px'; d.style.left = (e.clientX - r.left - s / 2) + 'px'; d.style.top = (e.clientY - r.top - s / 2) + 'px';
    key.appendChild(d); setTimeout(() => d.remove(), 600);
  }

  async function press(key, long) {
    const b = key._b; const page = key.dataset.page;
    if (b.kind === 'none' && !b.long) return;
    if (b.confirm && !long && !(await confirmBox('Executar “' + (b.label || 'botão') + '”?'))) return;
    let r = await request('press', { page, button: b.id, long });
    while (r && r.needPin) {
      const p = await askPin(r.wrong ? (r.error || 'PIN incorreto') : '');
      if (!p) return;
      r = await request('press', { page, button: b.id, long, pin: p });
    }
    key.classList.remove('ok', 'err'); void key.offsetWidth;
    if (r.ok) {
      key.classList.add('ok');
      if (r.counter != null) { states[b.id] = Object.assign({}, states[b.id], { counter: r.counter }); paintStates(); }
      if (r.cancelled) toast('Macro cancelada');
      if (r.nav) navigate(r.nav);
    } else { key.classList.add('err'); buzz([30, 50, 30]); toast(r.error || 'Falhou', true); if (r.nav) navigate(r.nav); }
  }

  // ---------- PIN e confirmação ----------
  function askPin(err) {
    return new Promise((resolve) => {
      const pad = $('pinPad'); const keys = pad.querySelector('.pin-keys'); let val = '';
      $('pinErr').textContent = err || '';
      const dots = () => { $('pinDots').innerHTML = ''; for (let i = 0; i < Math.max(4, val.length); i++) $('pinDots').appendChild(el('i', i < val.length ? 'f' : '')); };
      keys.textContent = '';
      const done = (v) => { pad.classList.add('hidden'); resolve(v); };
      for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '✕', '0', '✓']) {
        const bt = el('button', '', k);
        bt.onclick = () => { buzz(6); if (k === '✕') { if (val) { val = val.slice(0, -1); dots(); } else done(null); } else if (k === '✓') { if (val.length >= 4) done(val); } else if (val.length < 8) { val += k; dots(); } };
        keys.appendChild(bt);
      }
      dots(); pad.classList.remove('hidden');
      pad.onclick = (e) => { if (e.target === pad) done(null); };
    });
  }
  function confirmBox(text) {
    return new Promise((resolve) => {
      const c = $('confirm'); $('confirmText').textContent = text; c.classList.remove('hidden');
      const fin = (v) => { c.classList.add('hidden'); resolve(v); };
      $('confirmYes').onclick = () => fin(true); $('confirmNo').onclick = () => fin(false); c.onclick = (e) => { if (e.target === c) fin(false); };
    });
  }

  // ---------- perfis ----------
  $('profileBtn').onclick = () => {
    const list = $('profileList'); list.textContent = '';
    for (const p of cfg.profiles) { const b = el('button', p.id === cfg.profile.id ? 'on' : '', p.name); b.onclick = async () => { $('sheet').classList.add('hidden'); const r = await request('profile', { id: p.id }); if (!r.ok) toast(r.error, true); }; list.appendChild(b); }
    $('sheet').classList.remove('hidden');
  };
  $('sheet').onclick = (e) => { if (e.target === $('sheet')) $('sheet').classList.add('hidden'); };

  // ---------- desligar ----------
  let byeT = 0;
  function bye(sec) {
    let left = sec; $('byeSec').textContent = left; $('bye').classList.remove('hidden'); clearInterval(byeT);
    byeT = setInterval(() => { left--; $('byeSec').textContent = Math.max(0, left); if (left <= 0) { clearInterval(byeT); $('bye').classList.add('hidden'); $('sleeping').classList.remove('hidden'); } }, 1000);
  }
  $('byeCancel').onclick = () => request('cancelOff', {});

  // ---------- tela: cheia, acordada, escurecer ----------
  let fsTried = false;
  function goFullscreenOnce() { if (APP || PREVIEW) return; if (fsTried || document.fullscreenElement) return; fsTried = true; const d = document.documentElement; if (d.requestFullscreen) d.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* */ }); }
  $('fsBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* */ }); };
  let lock = null;
  async function keepAwake() { try { if (!PREVIEW && 'wakeLock' in navigator && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); } } catch (_) { /* */ } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); if (ws && ws.readyState !== 1) { /* reconexão já agendada */ } } });
  keepAwake();
  let idleAt = Date.now();
  function wakeDim() { idleAt = Date.now(); applyDim(); }
  function applyDim() {
    if (!cfg) return; const s = cfg.settings; let o = 0;
    if (s.nightOn) { const h = new Date().getHours(); const night = s.nightFrom > s.nightTo ? (h >= s.nightFrom || h < s.nightTo) : (h >= s.nightFrom && h < s.nightTo); if (night) o = s.nightDim / 100; }
    if (s.dimAfterSec && Date.now() - idleAt > s.dimAfterSec * 1000) o = Math.max(o, 0.82);
    $('dim').style.opacity = String(o);
  }
  setInterval(applyDim, 5000);

  let rT = 0;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (cfg) render(); }, 150); });
  // ---------- troca automática de páginas (quando ninguém mexe) ----------
  let rotAt = Date.now();
  setInterval(() => {
    if (!cfg || PREVIEW || !cfg.settings.rotateOn || pd) return;
    const s = cfg.settings; const wait = s.rotateSec * 1000;
    if (Date.now() - idleAt < wait || Date.now() - rotAt < wait) return;
    if (document.querySelector('.overlay:not(.hidden)')) return;
    const vis = visibleIdx(); if (vis.length < 2) return;
    rotAt = Date.now(); const next = vis[(vis.indexOf(idx) + 1) % vis.length];
    if (s.rotateFx === 'slide') return go(next, true);
    stage.classList.toggle('fx-zoom', s.rotateFx === 'zoom'); stage.classList.add('fx-out');
    setTimeout(() => { go(next, false); stage.classList.remove('fx-out'); }, 360);
  }, 1000);

  // prévia: o editor do PC manda trocar de página
  if (PREVIEW) addEventListener('message', (e) => { if (e.source !== parent || !e.data || e.data.dd !== 'page' || !cfg) return; previewId = String(e.data.id); const i = cfg.pages.findIndex((p) => p.id === previewId); if (i >= 0) go(i, false); });

  if (!APP && !PREVIEW && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* */ });
  connect();
})();
