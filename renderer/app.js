/* Douglas Desk — editor do PC */
(function () {
  'use strict';
  const api = window.dd;
  const G = window.DDGlyphs;
  const $ = (id) => document.getElementById(id);
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return e;
  }
  const glyph = (name, size) => { const s = h('i', { 'data-g': name }); s.innerHTML = G.svg(name, size || 18); return s; };   // svg fixo do programa
  const uid = (p) => p + Math.random().toString(16).slice(2, 12);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let toastT = 0;
  function toast(msg, err) { const t = $('toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2600); }

  let info = null; let cfg = null; let state = null;
  let editProfile = null; let pageId = null; let sel = -1; let selTile = -1;
  let clip = null; const undo = []; const redo = [];

  // ---------- rótulos ----------
  const ACTION_LABEL = { none: 'Nada', hotkey: 'Atalho de teclado', text: 'Digitar texto', app: 'Abrir programa', url: 'Abrir site / link', media: 'Mídia e volume', system: 'Sistema', page: 'Ir para página', profile: 'Trocar perfil', macro: 'Macro (várias ações)', delay: 'Esperar', http: 'Webhook / HTTP', obs: 'OBS Studio', command: 'Comando (avançado)', sound: 'Tocar som', counter: 'Contador' };
  const MEDIA_LABEL = { playpause: 'Play / pausa', next: 'Próxima', prev: 'Anterior', stop: 'Parar', volup: 'Volume +', voldown: 'Volume −', mute: 'Mudo' };
  const OBS_LABEL = { scene: 'Trocar cena', record: 'Gravar (liga/desliga)', stream: 'Transmitir (liga/desliga)', replay: 'Replay buffer (liga/desliga)', replaysave: 'Salvar replay', virtualcam: 'Câmera virtual', mute: 'Mutar fonte de áudio', studiomode: 'Modo estúdio' };
  const BIND_LABEL = { '': 'Interno (cada toque alterna)', 'obs.record': 'OBS: gravando', 'obs.stream': 'OBS: ao vivo', 'obs.replay': 'OBS: replay ativo', 'obs.virtualcam': 'OBS: câmera virtual', 'obs.studiomode': 'OBS: modo estúdio', 'obs.scene': 'OBS: cena ativa é…', 'obs.mute': 'OBS: fonte mutada…' };
  const TILE_LABEL = { greeting: 'Saudação', clock: 'Relógio', worldclock: 'Relógio mundial', date: 'Data', calendar: 'Calendário', weather: 'Clima agora', forecast: 'Previsão', media: 'Tocando agora', visualizer: 'Som do PC', cpu: 'CPU', ram: 'Memória', gpu: 'Placa de vídeo (GPU)', disk: 'Disco', net: 'Rede', uptime: 'Tempo ligado', timer: 'Foco (pomodoro)', stopwatch: 'Cronômetro', countdown: 'Contagem regressiva', quote: 'Frases', text: 'Texto livre', battery: 'Bateria do celular' };
  const TILE_DESC = { greeting: 'Bom dia/tarde/noite com seu nome', clock: 'Digital, ponteiros ou por extenso', worldclock: 'Hora de outra cidade', date: 'Dia da semana ou dia grande', calendar: 'Mês ou semana', weather: 'Temperatura e condição', forecast: 'Próximos dias ou horas', media: 'Música com capa e controles', visualizer: 'Barras que dançam com o som', cpu: 'Uso do processador', ram: 'Memória em uso', gpu: 'Uso e temperatura da GPU', disk: 'Espaço do disco', net: 'Download e upload', uptime: 'Há quanto tempo o PC está ligado', timer: 'Contagem de foco com toque', stopwatch: 'Toque para iniciar/pausar', countdown: 'Até uma data', quote: 'Frases que trocam sozinhas', text: 'Um recado fixo', battery: 'Bateria do próprio celular' };
  const TILE_GLYPH_ALL = { greeting: 'star', clock: 'clock', worldclock: 'globe', date: 'bell', calendar: 'grid', weather: 'sun', forecast: 'chart', media: 'music', visualizer: 'headphones', cpu: 'cpu', ram: 'gauge', gpu: 'game', disk: 'folder', net: 'wifi', uptime: 'timer', timer: 'timer', stopwatch: 'clock', countdown: 'timer', quote: 'chat', text: 'chat', battery: 'phone' };
  const TILE_STYLES = { clock: ['digital', 'analog', 'words'], worldclock: ['digital', 'analog'], date: ['day', 'big'], cpu: ['spark', 'gauge', 'bar'], ram: ['spark', 'gauge', 'bar'], gpu: ['spark', 'gauge', 'bar'], disk: ['bar', 'gauge'], weather: ['full', 'compact'], forecast: ['days', 'hours'], media: ['controls', 'cover', 'simple'], visualizer: ['bars', 'wave'], calendar: ['month', 'week'], greeting: ['hello', 'quote'] };
  const TS_LABEL = { digital: 'Digital', analog: 'Ponteiros', words: 'Por extenso', day: 'Dia da semana', big: 'Dia grande', spark: 'Gráfico', gauge: 'Medidor', bar: 'Barra', full: 'Completo', compact: 'Compacto', days: 'Dias', hours: 'Horas', controls: 'Com controles', cover: 'Capa grande', simple: 'Simples', bars: 'Barras', wave: 'Onda', month: 'Mês', week: 'Semana', hello: 'Só saudação', quote: 'Com frase' };
  const TZ = [['America/Sao_Paulo', 'Brasília'], ['America/Manaus', 'Manaus'], ['America/Noronha', 'Fernando de Noronha'], ['America/Argentina/Buenos_Aires', 'Buenos Aires'], ['America/New_York', 'Nova York'], ['America/Chicago', 'Chicago'], ['America/Los_Angeles', 'Los Angeles'], ['America/Mexico_City', 'Cidade do México'], ['Europe/Lisbon', 'Lisboa'], ['Europe/London', 'Londres'], ['Europe/Paris', 'Paris'], ['Europe/Berlin', 'Berlim'], ['Europe/Moscow', 'Moscou'], ['Asia/Dubai', 'Dubai'], ['Asia/Kolkata', 'Índia'], ['Asia/Shanghai', 'Xangai'], ['Asia/Tokyo', 'Tóquio'], ['Asia/Seoul', 'Seul'], ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'Auckland']];
  const newTile = (type, w, h, extra) => Object.assign({ id: uid('t'), type, w: w || 1, h: h || 1, text: '', target: '', color: '', style: TILE_STYLES[type] ? TILE_STYLES[type][0] : '', tz: '', label: '', mins: 25 }, extra || {});
  // tipos de página: [nome, descrição, ícone]
  const PAGE_KIND = {
    buttons: ['Botões', 'Grade de botões com ações', 'grid'],
    dashboard: ['Painel de widgets', 'Vários blocos ao vivo juntos', 'layers'],
    clock: ['Relógio', 'Hora grande em tela cheia', 'clock'],
    weather: ['Clima agora', 'Temperatura e condição atual', 'sun'],
    forecast: ['Previsão da semana', 'Próximos dias de clima', 'chart'],
    hardware: ['Monitor do PC', 'CPU, memória, GPU, disco e rede', 'cpu'],
    media: ['Tocando agora', 'Música do PC com capa e controles', 'music'],
    visualizer: ['Visualizador de áudio', 'Barras que dançam com o som do PC', 'headphones']
  };
  const STYLE_LABEL = {
    clock: { digital: 'Digital', analog: 'Ponteiros', flip: 'Flip', neon: 'Neon', minimal: 'Fino', words: 'Por extenso' },
    weather: { sky: 'Céu animado', card: 'Cartão', minimal: 'Minimalista', hourly: 'Por hora' },
    forecast: { cards: 'Cartões', list: 'Lista', chart: 'Gráfico' },
    hardware: { gauges: 'Medidores', bars: 'Barras', graphs: 'Gráficos', compact: 'Compacto' },
    media: { cover: 'Capa grande', vinyl: 'Disco de vinil', compact: 'Compacto', minimal: 'Minimalista' },
    visualizer: { bars: 'Barras', mirror: 'Espelhado', ring: 'Anel', wave: 'Onda' }
  };
  const isScene = (pg) => !!STYLE_LABEL[pg.type];
  const SWATCHES = ['', '#7C5CFF', '#3E63DD', '#0090FF', '#00A2C7', '#12A594', '#30A46C', '#46A758', '#FFB224', '#F76808', '#E5484D', '#E93D82', '#8E4EC6', '#6E56CF', '#1C1C24', '#F4F4F8'];
  const EMOJIS = ['🎮', '🎧', '🎤', '🎬', '📸', '🔴', '⏺️', '⏯️', '⏭️', '🔊', '🔇', '💬', '🌐', '📁', '💻', '🖥️', '⚙️', '🔒', '💡', '⭐', '🔥', '✅', '❌', '🚀', '📊', '📋', '✂️', '📝', '🎵', '☕'];

  // ---------- dados ----------
  const profile = () => cfg.profiles.find((p) => p.id === editProfile) || cfg.profiles[0];
  const page = () => profile().pages.find((p) => p.id === pageId) || profile().pages[0];
  const dims = (pg) => ({ c: pg.cols || cfg.settings.cols, r: pg.rows || cfg.settings.rows });

  let saveT = 0; let lastSoft = 0;
  function change(fn, opts) {
    // digitação seguida vira um passo só no desfazer
    const merge = opts && opts.coalesce && Date.now() - lastSoft < 1200;
    lastSoft = opts && opts.coalesce ? Date.now() : 0;
    if (!merge) { undo.push(JSON.stringify(cfg.profiles)); if (undo.length > 80) undo.shift(); }
    redo.length = 0;
    fn();
    schedule(); if (!opts || opts.render !== false) renderEditor(); else updateUndo();
  }
  function schedule() {
    $('saveState').textContent = 'Salvando…'; clearTimeout(saveT);
    saveT = setTimeout(async () => {
      const r = await api.invoke('profiles:save', cfg.profiles);
      if (r && r.ok) { cfg = r.config; $('saveState').textContent = 'Salvo ✓ · celular atualizado'; } else { $('saveState').textContent = ''; toast('Não consegui salvar', true); }
    }, 350);
  }
  function undoRedo(from, to) {
    if (!from.length) return; to.push(JSON.stringify(cfg.profiles)); cfg.profiles = JSON.parse(from.pop());
    if (!cfg.profiles.some((p) => p.id === editProfile)) editProfile = cfg.profiles[0].id;
    if (!profile().pages.some((p) => p.id === pageId)) pageId = profile().pages[0].id;
    schedule(); renderEditor();
  }
  function updateUndo() { $('undoBtn').disabled = !undo.length; $('redoBtn').disabled = !redo.length; }

  // ---------- desenho do botão (prévia) ----------
  function iconEl(icon, cls) {
    const w = h('div', { class: cls || 'ic' });
    if (!icon || !icon.value) return w;
    if (icon.kind === 'image') w.appendChild(h('img', { src: icon.value, alt: '' }));
    else if (icon.kind === 'glyph') w.innerHTML = G.svg(icon.value, 48);
    else if (icon.kind === 'text') w.appendChild(h('span', { class: 'txt', text: icon.value }));
    else w.textContent = icon.value;
    return w;
  }
  function tagsFor(b) {
    const t = [];
    if (b.longAction && b.longAction.type !== 'none') t.push('LONGO');
    if (b.toggle && b.toggle.enabled) t.push('ON/OFF');
    if (b.action.type === 'macro') t.push('MACRO');
    if (b.protect) t.push('PIN');
    return t;
  }

  // ---------- editor ----------
  function renderEditor() {
    updateUndo();
    const ps = $('profileSel'); ps.textContent = '';
    for (const p of cfg.profiles) ps.appendChild(h('option', { value: p.id, text: p.name + (p.id === cfg.activeProfile ? '  ●' : '') }));
    ps.value = profile().id;
    renderTabs(); renderPreview(); renderInspector();
  }

  function renderTabs() {
    const t = $('pageTabs'); t.textContent = '';
    profile().pages.forEach((pg, i) => {
      const b = h('button', { class: 'tab' + (pg.id === page().id ? ' on' : ''), draggable: 'true', title: pg.hidden ? 'Página escondida (pasta): só abre por botão' : '' },
        pg.type !== 'buttons' ? glyph(PAGE_KIND[pg.type][2], 14) : pg.hidden ? glyph('folder', 14) : null, pg.name);
      b.onclick = () => { pageId = pg.id; sel = -1; selTile = -1; renderEditor(); };
      b.ondblclick = () => pageMenu();
      b.ondragstart = (e) => { e.dataTransfer.setData('dd/page', String(i)); };
      b.ondragover = (e) => { if (e.dataTransfer.types.includes('dd/page')) { e.preventDefault(); b.classList.add('drop'); } };
      b.ondragleave = () => b.classList.remove('drop');
      b.ondrop = (e) => { const from = Number(e.dataTransfer.getData('dd/page')); b.classList.remove('drop'); if (from === i) return; change(() => { const arr = profile().pages; const [m] = arr.splice(from, 1); arr.splice(i, 0, m); }); };
      t.appendChild(b);
    });
  }

  // prévia ao vivo das páginas animadas: o próprio painel do celular dentro de um iframe
  let liveFrame = null;
  function showLive(pg) {
    const port = state && state.port;
    $('preview').classList.add('hidden');
    if (!port) { $('preview').classList.remove('hidden'); $('preview').className = 'pv-grid'; $('preview').textContent = 'Servidor desligado'; return; }
    if (!liveFrame || liveFrame.dataset.port !== String(port)) {
      if (liveFrame) liveFrame.remove();
      liveFrame = h('iframe', { class: 'live-pv', title: 'Prévia', src: 'http://localhost:' + port + '/?preview=' + encodeURIComponent(pg.id) });
      liveFrame.dataset.port = String(port); liveFrame.dataset.page = pg.id;
      $('device').appendChild(liveFrame);
    } else if (liveFrame.dataset.page !== pg.id) { liveFrame.dataset.page = pg.id; liveFrame.contentWindow.postMessage({ dd: 'page', id: pg.id }, '*'); }
    liveFrame.classList.remove('hidden');
  }
  function renderPreview() {
    const pg = page(); const pv = $('preview'); pv.textContent = '';
    const { c, r } = dims(pg);
    $('device').style.setProperty('--ar', isScene(pg) ? '2.05' : String(Math.max(0.6, Math.min(3, (c * 1.12) / r))));
    $('editHint').textContent = isScene(pg) ? 'Prévia ao vivo — é assim que aparece no celular' : pg.type === 'dashboard' ? 'Clique num bloco para editar · + adiciona um widget' : 'Arraste para trocar de lugar · Ctrl+C / Ctrl+V copiam botões · Delete apaga · Alt+arrastar duplica';
    if (isScene(pg)) return showLive(pg);
    pv.classList.remove('hidden'); if (liveFrame) liveFrame.classList.add('hidden');
    if (pg.type === 'dashboard') {
      pv.className = 'pv-dash'; pv.style.setProperty('--c', Math.max(2, Math.min(c, 6))); pv.style.removeProperty('--r');
      const cols = Math.max(2, Math.min(c, 6));
      pg.tiles.forEach((t, i) => {
        const n = h('div', { class: 'tile-pv' + (i === selTile ? ' sel' : ''), draggable: 'true', title: 'Arraste para mudar de lugar · puxe o canto para mudar o tamanho', style: 'grid-column: span ' + Math.min(t.w, cols) + '; grid-row: span ' + t.h + (t.color ? '; --tc:' + t.color : '') },
          h('div', { class: 'tp-top' }, glyph(TILE_GLYPH_ALL[t.type] || 'chart', 16), h('small', { text: t.label || TILE_LABEL[t.type] })),
          h('b', { text: t.type === 'text' ? (t.text || '…') : t.style && TS_LABEL[t.style] ? TS_LABEL[t.style] : '' }),
          h('span', { class: 'tp-size', text: t.w + '×' + t.h }), h('i', { class: 'rz', title: 'Puxe para mudar o tamanho' }));
        n.onclick = () => { selTile = i; renderPreview(); renderInspector(); };
        n.ondragstart = (e) => { e.dataTransfer.setData('dd/tile', String(i)); e.dataTransfer.effectAllowed = 'move'; n.classList.add('dragging'); };
        n.ondragend = () => n.classList.remove('dragging');
        n.ondragover = (e) => { if (e.dataTransfer.types.includes('dd/tile')) { e.preventDefault(); n.classList.add('over'); } };
        n.ondragleave = () => n.classList.remove('over');
        n.ondrop = (e) => { e.preventDefault(); n.classList.remove('over'); const from = Number(e.dataTransfer.getData('dd/tile')); if (from === i) return; change(() => { const [m] = pg.tiles.splice(from, 1); pg.tiles.splice(i, 0, m); selTile = i; }); };
        // redimensionar puxando o canto
        const rz = n.querySelector('.rz');
        rz.onpointerdown = (e) => {
          e.preventDefault(); e.stopPropagation(); rz.setPointerCapture(e.pointerId); n.draggable = false;
          const pr = pv.getBoundingClientRect(); const cw = pr.width / cols; const r0 = n.getBoundingClientRect(); const rh = r0.height / t.h;
          const sx = e.clientX; const sy = e.clientY; const w0 = t.w; const h0 = t.h; let nw = w0; let nh = h0;
          rz.onpointermove = (m) => { nw = Math.max(1, Math.min(Math.min(4, cols), w0 + Math.round((m.clientX - sx) / cw))); nh = Math.max(1, Math.min(4, h0 + Math.round((m.clientY - sy) / rh))); n.style.gridColumn = 'span ' + nw; n.style.gridRow = 'span ' + nh; n.querySelector('.tp-size').textContent = nw + '×' + nh; };
          rz.onpointerup = () => { rz.onpointermove = null; rz.onpointerup = null; n.draggable = true; if (nw !== w0 || nh !== h0) change(() => { t.w = nw; t.h = nh; selTile = i; }); };
        };
        rz.onclick = (e) => e.stopPropagation();
        pv.appendChild(n);
      });
      const add = h('div', { class: 'tile-pv add', title: 'Adicionar widget' }, glyph('plus', 22), h('small', { text: 'Widget' }));
      add.onclick = () => tileGallery(pg);
      pv.appendChild(add);
      return;
    }
    pv.className = 'pv-grid'; pv.style.setProperty('--c', c); pv.style.setProperty('--r', r);
    const total = c * r;
    for (let i = 0; i < total; i++) {
      const b = pg.buttons[i];
      let k;
      if (b) {
        k = h('div', { class: 'pk' + (b.color ? ' colored' : '') + (i === sel ? ' sel' : ''), draggable: 'true', title: (b.label || '') + ' — ' + ACTION_LABEL[b.action.type] });
        if (b.color) k.style.setProperty('--kc', b.color);
        if (b.textColor) k.style.setProperty('--tc', b.textColor);
        k.appendChild(iconEl(b.icon)); k.appendChild(h('div', { class: 'lb', text: b.label }));
        const tags = tagsFor(b); if (tags.length) k.appendChild(h('div', { class: 'tags' }, tags.map((t) => h('span', { text: t }))));
      } else {
        k = h('div', { class: 'pk empty' + (i === sel ? ' sel' : '') }, h('div', { class: 'plus' }, glyph('plus', 22)));
      }
      k.dataset.i = i;
      k.onclick = () => { sel = i; if (!pg.buttons[i]) { change(() => { while (pg.buttons.length <= i) pg.buttons.push(null); pg.buttons[i] = newButton(); }); } else { renderPreview(); renderInspector(); } };
      k.ondragstart = (e) => { e.dataTransfer.setData('dd/key', String(i)); e.dataTransfer.effectAllowed = 'copyMove'; k.classList.add('dragging'); };
      k.ondragend = () => k.classList.remove('dragging');
      k.ondragover = (e) => { if (e.dataTransfer.types.includes('dd/key')) { e.preventDefault(); k.classList.add('over'); } };
      k.ondragleave = () => k.classList.remove('over');
      k.ondrop = (e) => {
        e.preventDefault(); k.classList.remove('over');
        const from = Number(e.dataTransfer.getData('dd/key')); if (from === i) return;
        change(() => {
          while (pg.buttons.length <= Math.max(from, i)) pg.buttons.push(null);
          if (e.altKey && pg.buttons[from]) pg.buttons[i] = Object.assign(clone(pg.buttons[from]), { id: uid('b') });
          else { const t = pg.buttons[i]; pg.buttons[i] = pg.buttons[from]; pg.buttons[from] = t; }
          sel = i;
        });
      };
      pv.appendChild(k);
    }
  }

  function newButton() {
    return { id: uid('b'), label: '', icon: { kind: 'emoji', value: '' }, color: '', textColor: '', action: { type: 'none' }, longAction: { type: 'none' }, toggle: { enabled: false, bind: '', bindArg: '', onLabel: '', onIcon: { kind: 'emoji', value: '' }, onColor: '', offAction: { type: 'none' } }, protect: false, confirm: false };
  }

  // ---------- inspetor ----------
  function field(label, ...kids) { return h('div', { class: 'field' }, label ? h('label', { text: label }) : null, ...kids); }
  function input(val, onInput, attrs) { return h('input', Object.assign({ value: val == null ? '' : val, oninput: (e) => onInput(e.target.value) }, attrs || {})); }
  function select(val, options, onChange, attrs) {
    const s = h('select', Object.assign({ onchange: (e) => onChange(e.target.value) }, attrs || {}));
    for (const [v, l] of options) s.appendChild(h('option', { value: v, text: l }));
    s.value = val; return s;
  }
  function check(label, val, onChange) { return h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: val, onchange: (e) => onChange(e.target.checked) }), label); }
  function seg(val, options, onChange) { return h('div', { class: 'seg' }, options.map(([v, l]) => h('button', { class: v === val ? 'on' : '', text: l, onclick: () => onChange(v) }))); }
  // edição leve: muda o dado sem redesenhar o inspetor (para não perder o foco do campo)
  function soft(fn) { change(fn, { render: false, coalesce: true }); renderPreview(); }

  function renderInspector() {
    const box = $('inspector'); box.textContent = '';
    const pg = page();
    if (pg.type === 'dashboard') return renderTileInspector(box, pg);
    if (isScene(pg)) return renderSceneInspector(box, pg);
    const b = pg.buttons[sel];
    if (!b) { box.appendChild(h('div', { class: 'empty-state' }, glyph('grid', 40), h('p', { text: 'Clique num espaço para criar um botão, ou num botão para editar.' }))); return; }

    // aparência
    box.appendChild(h('h3', { text: 'Aparência', style: 'margin-top:0' }));
    box.appendChild(iconEditor(b.icon, (ic) => soft(() => { b.icon = ic; }), () => renderInspector()));
    box.appendChild(field('Nome no botão', input(b.label, (v) => soft(() => { b.label = v.slice(0, 40); }), { maxlength: 40, placeholder: 'Ex.: Gravar' })));
    box.appendChild(field('Cor do botão', colorPicker(b.color, (c) => change(() => { b.color = c; }))));
    box.appendChild(field('Cor do texto', colorPicker(b.textColor, (c) => change(() => { b.textColor = c; }))));

    // ação
    box.appendChild(h('div', { class: 'section' }, h('h3', { text: 'Ao tocar' }), actionEditor(b.action, (a) => { b.action = a; }, 0, () => renderInspector())));
    box.appendChild(h('div', { class: 'section' }, h('h3', { text: 'Ao segurar (toque longo)' }), actionEditor(b.longAction, (a) => { b.longAction = a; }, 0, () => renderInspector())));

    // alternância
    const tg = b.toggle;
    const tsec = h('div', { class: 'section' }, h('h3', { text: 'Liga / desliga' }), check('Botão de alternância (mostra estado ligado)', tg.enabled, (v) => change(() => { tg.enabled = v; })));
    if (tg.enabled) {
      tsec.appendChild(field('Estado vem de', select(tg.bind, Object.entries(BIND_LABEL), (v) => change(() => { tg.bind = v; }))));
      if (tg.bind === 'obs.scene' || tg.bind === 'obs.mute') tsec.appendChild(field(tg.bind === 'obs.scene' ? 'Nome da cena' : 'Nome da fonte', input(tg.bindArg, (v) => soft(() => { tg.bindArg = v; }))));
      tsec.appendChild(field('Nome quando ligado', input(tg.onLabel, (v) => soft(() => { tg.onLabel = v.slice(0, 40); }), { placeholder: b.label })));
      tsec.appendChild(field('Cor quando ligado', colorPicker(tg.onColor, (c) => change(() => { tg.onColor = c; }))));
      tsec.appendChild(field('Ícone quando ligado (opcional)', iconEditor(tg.onIcon, (ic) => soft(() => { tg.onIcon = ic; }), () => renderInspector(), true)));
      if (!tg.bind) tsec.appendChild(h('div', {}, h('label', { class: 'muted small', text: 'Ação ao desligar (vazio = repete a ação principal)' }), actionEditor(tg.offAction, (a) => { tg.offAction = a; }, 1, () => renderInspector())));
    }
    box.appendChild(tsec);

    box.appendChild(h('div', { class: 'section' }, h('h3', { text: 'Segurança' }),
      check('Pedir PIN antes de executar', b.protect, (v) => change(() => { b.protect = v; })),
      check('Pedir confirmação no celular', b.confirm, (v) => change(() => { b.confirm = v; }))));

    box.appendChild(h('div', { class: 'foot-actions' },
      h('button', { class: 'btn primary', onclick: async () => { const r = await api.invoke('action:test', b.action); toast(r.ok ? 'Executado ✓' : (r.error || 'Falhou'), !r.ok); } }, glyph('play', 14), 'Testar'),
      h('button', { class: 'btn', onclick: () => duplicate() }, glyph('copy', 14), 'Duplicar'),
      h('button', { class: 'btn danger', onclick: () => removeSel() }, glyph('trash', 14), 'Apagar')));
  }

  function iconEditor(icon, set, rerender, compact) {
    const wrap = h('div', {});
    const prev = h('div', { class: 'icon-preview' }); prev.appendChild(iconEl(icon, ''));
    const kinds = seg(icon.kind, [['emoji', 'Emoji'], ['glyph', 'Ícone'], ['image', 'Imagem'], ['text', 'Texto']], (k) => { set({ kind: k, value: k === icon.kind ? icon.value : '' }); rerender(); });
    wrap.appendChild(h('div', { class: 'row', style: 'align-items:flex-start' }, prev, h('div', { style: 'flex:1; display:flex; flex-direction:column; gap:6px' }, kinds,
      icon.kind === 'emoji' ? input(icon.value, (v) => { set({ kind: 'emoji', value: v.slice(0, 16) }); prev.textContent = ''; prev.appendChild(iconEl({ kind: 'emoji', value: v }, '')); }, { placeholder: 'Cole ou digite um emoji (Win + .)' })
        : icon.kind === 'text' ? input(icon.value, (v) => { set({ kind: 'text', value: v.slice(0, 8) }); }, { maxlength: 8, placeholder: 'Ex.: F1, BRB' })
          : icon.kind === 'image' ? h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { const d = await api.invoke('pick:image'); if (d) { set({ kind: 'image', value: d }); rerender(); } } }, 'Escolher imagem…'), icon.value ? h('button', { class: 'btn sm', onclick: () => { set({ kind: 'image', value: '' }); rerender(); } }, 'Remover') : null)
            : null)));
    if (icon.kind === 'emoji' && !compact) wrap.appendChild(h('div', { class: 'emoji-row', style: 'margin-top:6px' }, EMOJIS.map((e) => h('button', { text: e, onclick: () => { set({ kind: 'emoji', value: e }); rerender(); } }))));
    if (icon.kind === 'glyph') {
      const gg = h('div', { class: 'glyph-grid', style: 'margin-top:6px' });
      for (const n of G.NAMES) { const bt = h('button', { class: n === icon.value ? 'on' : '', title: n, onclick: () => { set({ kind: 'glyph', value: n }); rerender(); } }); bt.innerHTML = G.svg(n, 20); gg.appendChild(bt); }
      wrap.appendChild(gg);
    }
    wrap.style.marginBottom = '10px';
    return wrap;
  }

  function colorPicker(val, set) {
    return h('div', { class: 'row' }, h('div', { class: 'colors' }, SWATCHES.map((c) => h('button', { class: (c ? '' : 'none ') + (c === (val || '') ? 'on' : ''), style: c ? 'background:' + c : '', title: c || 'Padrão', onclick: () => set(c) }))),
      h('input', { type: 'color', value: val || '#7C5CFF', onchange: (e) => set(e.target.value.toUpperCase()) }));
  }

  // ---------- editor de ação (recursivo para macros) ----------
  function actionEditor(action, set, depth, rerender) {
    const wrap = h('div', {});
    const types = info.schema.actions.filter((t) => !(depth > 0 && t === 'macro') && !(depth === 0 && t === 'delay'));
    const typeSel = select(action.type, types.map((t) => [t, ACTION_LABEL[t]]), (t) => change(() => { set(defaultAction(t)); }, { render: false }) || (renderPreview(), rerender()));
    wrap.appendChild(field(depth ? null : 'Tipo', typeSel));
    const upd = (patch) => soft(() => { Object.assign(action, patch); });
    switch (action.type) {
      case 'hotkey': wrap.appendChild(hotkeyField(action.keys, (v) => upd({ keys: v }))); break;
      case 'text':
        wrap.appendChild(field('Texto', h('textarea', { value: action.text, oninput: (e) => upd({ text: e.target.value }), placeholder: 'Qualquer texto, com acentos e emojis' })));
        wrap.appendChild(check('Apertar Enter no final', action.enter, (v) => upd({ enter: v }))); break;
      case 'app':
        wrap.appendChild(field('Programa', h('div', { class: 'row' }, input(action.path, (v) => upd({ path: v }), { placeholder: 'C:\\…\\programa.exe' }), h('button', { class: 'btn sm', style: 'flex:none', onclick: async () => {
          const r = await api.invoke('pick:app'); if (!r) return;
          change(() => { action.path = r.path; const b = page().buttons[sel]; if (b && depth === 0) { if (!b.label) b.label = r.name.slice(0, 40); if (!b.icon.value && r.icon) b.icon = { kind: 'image', value: r.icon }; } }); rerender();
        } }, 'Procurar…'))));
        wrap.appendChild(field('Argumentos (opcional)', input(action.args, (v) => upd({ args: v }), { placeholder: '--perfil "Trabalho"' }))); break;
      case 'url':
        wrap.appendChild(field('Endereço', h('div', { class: 'row' }, input(action.url, (v) => upd({ url: v }), { placeholder: 'https://… ou spotify:, discord:, steam:' }), depth === 0 ? h('button', { class: 'btn sm', style: 'flex:none', title: 'Usar o ícone do site', onclick: async () => {
          const d = await api.invoke('icon:favicon', action.url); if (!d) return toast('Não achei o ícone do site', true);
          change(() => { page().buttons[sel].icon = { kind: 'image', value: d }; }); rerender();
        } }, 'Ícone do site') : null))); break;
      case 'media': wrap.appendChild(field('Tecla', select(action.key, Object.entries(MEDIA_LABEL), (v) => upd({ key: v })))); break;
      case 'system': wrap.appendChild(field('Comando', select(action.cmd, [['', 'Escolha…']].concat(Object.entries(info.systemLabels)), (v) => upd({ cmd: v })))); break;
      case 'page': {
        const opts = [['next', '→ Próxima página'], ['prev', '← Página anterior'], ['back', '↩ Voltar (pastas)'], ['home', '⌂ Primeira página']].concat(profile().pages.map((p) => [p.id, (p.hidden ? '📁 ' : '📄 ') + p.name]));
        wrap.appendChild(field('Destino', select(action.target, opts, (v) => upd({ target: v })))); break;
      }
      case 'profile': wrap.appendChild(field('Perfil', select(action.target, [['', 'Escolha…']].concat(cfg.profiles.map((p) => [p.id, p.name])), (v) => upd({ target: v })))); break;
      case 'delay': wrap.appendChild(field('Milissegundos', input(action.ms, (v) => upd({ ms: Math.max(0, Math.min(60000, Number(v) || 0)) }), { type: 'number', min: 0, max: 60000, step: 50 }))); break;
      case 'http':
        wrap.appendChild(field('Método e URL', h('div', { class: 'row' }, select(action.method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, m]), (v) => upd({ method: v }), { style: 'flex:none;width:90px' }), input(action.url, (v) => upd({ url: v }), { placeholder: 'https://…' }))));
        if (action.method !== 'GET') wrap.appendChild(field('Corpo', h('textarea', { value: action.body, oninput: (e) => upd({ body: e.target.value }), placeholder: '{"evento": "botao"}' })));
        wrap.appendChild(field('Cabeçalhos (um por linha)', h('textarea', { value: Object.entries(action.headers || {}).map(([k, v]) => k + ': ' + v).join('\n'), placeholder: 'Authorization: Bearer …', oninput: (e) => {
          const hd = {}; for (const line of e.target.value.split('\n')) { const i = line.indexOf(':'); if (i > 0) hd[line.slice(0, i).trim()] = line.slice(i + 1).trim(); } upd({ headers: hd });
        } }))); break;
      case 'obs': {
        wrap.appendChild(field('Comando', select(action.cmd, Object.entries(OBS_LABEL), (v) => change(() => { action.cmd = v; }, { render: false }) || rerender())));
        if (action.cmd === 'scene' || action.cmd === 'mute') {
          const listId = uid('dl'); const dl = h('datalist', { id: listId });
          wrap.appendChild(field(action.cmd === 'scene' ? 'Cena' : 'Fonte de áudio', h('div', { class: 'row' }, input(action.arg, (v) => upd({ arg: v }), { list: listId, placeholder: 'Nome exato no OBS' }), dl,
            h('button', { class: 'btn sm', style: 'flex:none', onclick: async () => {
              const r = await api.invoke(action.cmd === 'scene' ? 'obs:scenes' : 'obs:inputs'); if (!r.ok) return toast(r.error, true);
              dl.textContent = ''; for (const n of r.scenes || r.inputs) dl.appendChild(h('option', { value: n })); toast((r.scenes || r.inputs).length + ' encontrados — clique no campo');
            } }, 'Buscar no OBS'))));
        }
        break;
      }
      case 'command':
        if (!cfg.settings.allowCommands) wrap.appendChild(h('p', { class: 'muted small', text: '⚠ Comandos estão desativados. Ative em Ajustes › Segurança.' }));
        wrap.appendChild(field('Linha de comando', h('textarea', { value: action.cmd, oninput: (e) => upd({ cmd: e.target.value }), placeholder: 'powershell -c "Get-Date | Set-Clipboard"' })));
        wrap.appendChild(check('Esconder a janela', action.hidden, (v) => upd({ hidden: v }))); break;
      case 'sound':
        wrap.appendChild(field('Arquivo', h('div', { class: 'row' }, input(action.file, (v) => upd({ file: v })), h('button', { class: 'btn sm', style: 'flex:none', onclick: async () => { const f = await api.invoke('pick:sound'); if (f) { change(() => { action.file = f; }, { render: false }); rerender(); } } }, 'Procurar…'))));
        wrap.appendChild(field('Volume ' + action.volume + '%', h('input', { type: 'range', min: 0, max: 100, value: action.volume, oninput: (e) => { upd({ volume: Number(e.target.value) }); e.target.previousSibling.textContent = 'Volume ' + e.target.value + '%'; } }))); break;
      case 'counter':
        wrap.appendChild(h('div', { class: 'row' }, field('Passo', input(action.step, (v) => upd({ step: Number(v) || 0 }), { type: 'number' })), field('Mínimo', input(action.min <= -1e9 ? '' : action.min, (v) => upd({ min: v === '' ? -1e9 : Number(v) }), { type: 'number', placeholder: '—' })), field('Máximo', input(action.max >= 1e9 ? '' : action.max, (v) => upd({ max: v === '' ? 1e9 : Number(v) }), { type: 'number', placeholder: '—' }))));
        wrap.appendChild(h('p', { class: 'muted small', text: 'Use o toque longo com outro contador de passo negativo, ou um passo 0 com mínimo para zerar.' })); break;
      case 'macro': wrap.appendChild(macroEditor(action, rerender)); break;
      default: break;
    }
    return wrap;
  }

  function defaultAction(t) {
    return ({
      none: { type: 'none' }, hotkey: { type: 'hotkey', keys: '' }, text: { type: 'text', text: '', enter: false }, app: { type: 'app', path: '', args: '' }, url: { type: 'url', url: '' },
      media: { type: 'media', key: 'playpause' }, system: { type: 'system', cmd: '' }, page: { type: 'page', target: 'next' }, profile: { type: 'profile', target: '' },
      macro: { type: 'macro', steps: [], parallel: false }, delay: { type: 'delay', ms: 250 }, http: { type: 'http', method: 'POST', url: '', body: '', headers: {} },
      obs: { type: 'obs', cmd: 'record', arg: '' }, command: { type: 'command', cmd: '', hidden: true }, sound: { type: 'sound', file: '', volume: 100 }, counter: { type: 'counter', step: 1, min: -1e9, max: 1e9 }
    })[t] || { type: 'none' };
  }

  function macroEditor(action, rerender) {
    const box = h('div', { class: 'steps' });
    action.steps.forEach((st, i) => {
      const head = h('div', { class: 'step-head' }, h('span', { class: 'n', text: String(i + 1) }), h('b', { class: 'grow', text: ACTION_LABEL[st.type] }),
        h('button', { class: 'icon-btn', title: 'Subir', disabled: i === 0 ? true : null, onclick: () => change(() => { const s = action.steps; [s[i - 1], s[i]] = [s[i], s[i - 1]]; }, { render: false }) || rerender() }, glyph('back', 14)),
        h('button', { class: 'icon-btn', title: 'Apagar passo', onclick: () => change(() => { action.steps.splice(i, 1); }, { render: false }) || (renderPreview(), rerender()) }, glyph('x', 14)));
      box.appendChild(h('div', { class: 'step' }, head, actionEditor(st, (a) => { action.steps[i] = a; }, 1, rerender)));
    });
    const addSel = select('', [['', '+ Adicionar passo…']].concat(info.schema.actions.filter((t) => t !== 'none' && t !== 'macro').map((t) => [t, ACTION_LABEL[t]])), (t) => { if (!t) return; change(() => { action.steps.push(defaultAction(t)); }, { render: false }); renderPreview(); rerender(); });
    box.appendChild(addSel);
    box.appendChild(check('Executar todos os passos ao mesmo tempo', action.parallel, (v) => change(() => { action.parallel = v; }, { render: false })));
    box.appendChild(h('p', { class: 'muted small', text: 'Dica: apertar o botão de novo enquanto a macro roda cancela o resto.' }));
    return box;
  }

  // grava atalho apertando as teclas de verdade
  const CODE_MAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Escape: 'esc', Enter: 'enter', Space: 'space', Tab: 'tab', Backspace: 'backspace', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown', PrintScreen: 'printscreen', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Backquote: '`', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", NumpadAdd: 'add', NumpadSubtract: 'subtract', NumpadMultiply: 'multiply', NumpadDivide: 'divide', NumpadDecimal: 'decimal' };
  function codeName(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Numpad\d$/.test(code)) return 'num' + code.slice(6);
    if (/^F\d{1,2}$/.test(code)) return code.toLowerCase();
    return CODE_MAP[code] || '';
  }
  function hotkeyField(val, set) {
    const caps = h('div', { class: 'keycap' });
    const paint = (v) => { caps.textContent = ''; for (const chord of String(v || '').split(/[\s,]+/).filter(Boolean)) { if (caps.childNodes.length) caps.appendChild(document.createTextNode('→')); chord.split('+').forEach((k, i) => { if (i) caps.appendChild(document.createTextNode('+')); caps.appendChild(h('kbd', { text: k })); }); } };
    const inp = input(val, (v) => { set(v.toLowerCase().replace(/\s*\+\s*/g, '+')); paint(v); }, { placeholder: 'ctrl+shift+m  (sequência: ctrl+k ctrl+c)' });
    let recording = false; let chords = [];
    const rec = h('button', { class: 'btn sm', style: 'flex:none' }, 'Gravar');
    const stop = () => { recording = false; rec.textContent = 'Gravar'; rec.classList.remove('rec'); removeEventListener('keydown', onKey, true); };
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
      const name = codeName(e.code); if (!name) return;
      const mods = []; if (e.ctrlKey) mods.push('ctrl'); if (e.shiftKey) mods.push('shift'); if (e.altKey) mods.push('alt'); if (e.metaKey) mods.push('win');
      chords.push(mods.concat(name).join('+')); if (chords.length > 4) chords.shift();
      const v = chords.join(' '); inp.value = v; set(v); paint(v);
    };
    rec.onclick = () => { if (recording) return stop(); recording = true; chords = []; rec.textContent = '● Parar'; rec.classList.add('rec'); addEventListener('keydown', onKey, true); setTimeout(() => { if (recording) stop(); }, 8000); };
    paint(val);
    return field('Teclas', h('div', { class: 'row' }, inp, rec), caps);
  }

  function tileGallery(pg) {
    modal('Adicionar widget', (body, close) => {
      const grid = h('div', { class: 'kind-grid tiles' });
      for (const [k, label] of Object.entries(TILE_LABEL)) {
        grid.appendChild(h('button', { class: 'kind', onclick: () => {
          const big = ['greeting', 'media', 'forecast', 'quote', 'visualizer'].includes(k); const tall = k === 'calendar';
          change(() => { pg.tiles.push(newTile(k, big ? 2 : 1, tall ? 2 : 1)); selTile = pg.tiles.length - 1; }); close();
          if ((k === 'weather' || k === 'forecast') && !cfg.settings.weatherLat) cityPicker();
        } }, glyph(TILE_GLYPH_ALL[k] || 'chart', 22), h('b', { text: label }), h('small', { text: TILE_DESC[k] || '' })));
      }
      body.appendChild(grid);
      return null;
    });
  }

  function renderTileInspector(box, pg) {
    const t = pg.tiles[selTile];
    if (!t) { box.appendChild(h('div', { class: 'empty-state' }, glyph('layers', 40), h('p', { text: 'Painel de widgets: clique num bloco para editar, arraste para mudar de lugar, puxe o canto para mudar o tamanho ou use o + para adicionar.' }))); return; }
    box.appendChild(h('div', { class: 'scene-head' }, glyph(TILE_GLYPH_ALL[t.type] || 'chart', 22), h('div', {}, h('b', { text: TILE_LABEL[t.type] }), h('small', { text: TILE_DESC[t.type] || '' }))));
    box.appendChild(field('Tipo', select(t.type, Object.entries(TILE_LABEL), (v) => change(() => { t.type = v; t.style = TILE_STYLES[v] ? TILE_STYLES[v][0] : ''; }))));
    if (TILE_STYLES[t.type]) box.appendChild(field('Visual', seg(t.style || TILE_STYLES[t.type][0], TILE_STYLES[t.type].map((s) => [s, TS_LABEL[s]]), (v) => change(() => { t.style = v; }))));
    box.appendChild(field(t.type === 'greeting' ? 'Seu nome' : 'Título (opcional)', input(t.label, (v) => soft(() => { t.label = v.slice(0, 30); }), { maxlength: 30, placeholder: t.type === 'greeting' ? 'Ex.: Douglas' : TILE_LABEL[t.type] })));
    if (t.type === 'worldclock') box.appendChild(field('Cidade / fuso', select(t.tz || '', [['', 'Escolha…']].concat(TZ), (v) => change(() => { t.tz = v; if (!t.label) t.label = (TZ.find((z) => z[0] === v) || [])[1] || ''; }))));
    if (t.type === 'timer') box.appendChild(field('Minutos', select(String(t.mins || 25), [5, 10, 15, 20, 25, 30, 45, 50, 60, 90, 120].map((n) => [String(n), n + ' min']), (v) => change(() => { t.mins = Number(v); }))));
    if (t.type === 'quote' || (t.type === 'greeting' && t.style === 'quote')) box.appendChild(field('Frases (uma por linha; vazio = frases do app)', h('textarea', { rows: 4, oninput: (e) => soft(() => { t.text = e.target.value.slice(0, 400); }) }, t.text || '')));
    box.appendChild(h('div', { class: 'row' }, field('Largura', select(String(t.w), [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], (v) => change(() => { t.w = Number(v); }))), field('Altura', select(String(t.h), [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], (v) => change(() => { t.h = Number(v); })))));
    if (t.type === 'text') box.appendChild(field('Texto', h('textarea', { rows: 3, oninput: (e) => soft(() => { t.text = e.target.value.slice(0, 400); }) }, t.text || '')));
    if (t.type === 'countdown') box.appendChild(field('Data e hora', input(t.target, (v) => soft(() => { t.target = v; }), { type: 'datetime-local' })));
    box.appendChild(field('Cor de destaque', colorPicker(t.color, (c) => change(() => { t.color = c; }))));
    box.appendChild(h('div', { class: 'foot-actions' },
      h('button', { class: 'btn', disabled: selTile === 0 ? true : null, onclick: () => change(() => { const a = pg.tiles; [a[selTile - 1], a[selTile]] = [a[selTile], a[selTile - 1]]; selTile--; }) }, glyph('back', 14), 'Mover'),
      h('button', { class: 'btn', onclick: () => change(() => { pg.tiles.splice(selTile + 1, 0, Object.assign(clone(t), { id: uid('t') })); selTile++; }) }, glyph('copy', 14), 'Duplicar'),
      h('button', { class: 'btn danger', onclick: () => change(() => { pg.tiles.splice(selTile, 1); selTile = -1; }) }, glyph('trash', 14), 'Apagar')));
  }

  function renderSceneInspector(box, pg) {
    const k = PAGE_KIND[pg.type]; const o = pg.opts || (pg.opts = {});
    const opt = (key, def) => (o[key] == null ? def : o[key]);
    box.appendChild(h('div', { class: 'scene-head' }, glyph(k[2], 22), h('div', {}, h('b', { text: k[0] }), h('small', { text: k[1] }))));
    box.appendChild(h('h3', { text: 'Estilo' }));
    box.appendChild(h('div', { class: 'style-pick' }, Object.entries(STYLE_LABEL[pg.type]).map(([v, l]) =>
      h('button', { class: 'sp' + (pg.style === v ? ' on' : ''), onclick: () => change(() => { pg.style = v; }) }, h('span', { class: 'sp-art st-' + pg.type + '-' + v }), l))));
    const sec = h('div', { class: 'section' }, h('h3', { text: 'Opções' }));
    if (pg.type === 'clock') {
      sec.appendChild(check('Mostrar segundos', opt('seconds', true), (v) => change(() => { o.seconds = v; })));
      sec.appendChild(check('Formato 24 horas', opt('h24', true), (v) => change(() => { o.h24 = v; })));
      sec.appendChild(check('Mostrar a data', opt('date', true), (v) => change(() => { o.date = v; })));
    } else if (pg.type === 'forecast') {
      sec.appendChild(field('Dias', seg(String(opt('days', 5)), [['3', '3 dias'], ['5', '5 dias'], ['7', '7 dias']], (v) => change(() => { o.days = Number(v); }))));
    } else if (pg.type === 'media') {
      sec.appendChild(check('Botões de controle', opt('controls', true), (v) => change(() => { o.controls = v; })));
      sec.appendChild(check('Fundo com a capa desfocada', opt('blur', true), (v) => change(() => { o.blur = v; })));
    } else if (pg.type === 'visualizer') {
      sec.appendChild(field('Sensibilidade', h('input', { type: 'range', min: 20, max: 300, value: opt('sens', 100), onchange: (e) => change(() => { o.sens = Number(e.target.value); }) })));
      sec.appendChild(h('p', { class: 'muted small', text: 'Usa o som que sai do PC (Windows). Só capta enquanto a página está aberta no celular.' }));
    }
    if (pg.type === 'weather' || pg.type === 'forecast') {
      sec.appendChild(h('p', { class: 'muted small', text: cfg.settings.weatherCity ? 'Cidade: ' + cfg.settings.weatherCity : 'Nenhuma cidade escolhida ainda.' }));
      sec.appendChild(h('button', { class: 'btn sm', onclick: () => cityPicker() }, glyph('search', 14), 'Escolher cidade'));
    }
    sec.appendChild(field('Cor de destaque', colorPicker(o.color || '', (c) => change(() => { o.color = c; }))));
    box.appendChild(sec);
  }

  // escolha da cidade do clima (busca no Open-Meteo, sem cadastro)
  function cityPicker(after) {
    modal('Cidade do clima', (body, close) => {
      let t = 0; const list = h('div', { class: 'city-list' });
      const q = input(cfg.settings.weatherCity || '', (v) => { clearTimeout(t); t = setTimeout(() => search(v), 350); }, { placeholder: 'Digite o nome da cidade…' });
      async function search(v) {
        if (v.trim().length < 2) { list.textContent = ''; return; }
        list.textContent = 'Procurando…';
        const r = await api.invoke('weather:search', v);
        list.textContent = '';
        if (!r || !r.ok) { list.appendChild(h('p', { class: 'muted small', text: (r && r.error) || 'Sem conexão' })); return; }
        if (!r.results.length) { list.appendChild(h('p', { class: 'muted small', text: 'Nenhuma cidade encontrada' })); return; }
        for (const c of r.results) list.appendChild(h('button', { class: 'city', onclick: async () => {
          const s = await api.invoke('settings:set', { weatherCity: c.name, weatherLat: c.lat, weatherLon: c.lon }); if (s && s.ok !== false) cfg.settings = s;
          close(); toast('Clima de ' + c.name + ' ✓'); if (after) after(); else renderEditor();
        } }, h('b', { text: c.name }), h('small', { text: c.region })));
      }
      body.appendChild(field('Cidade', q)); body.appendChild(list);
      if (q.value) search(q.value);
      return null;
    });
  }

  function duplicate() {
    const pg = page(); const b = pg.buttons[sel]; if (!b) return;
    const { c, r } = dims(pg); let to = -1;
    for (let i = 0; i < c * r; i++) if (!pg.buttons[i]) { to = i; break; }
    if (to < 0) return toast('Não há espaço livre nesta página', true);
    change(() => { while (pg.buttons.length <= to) pg.buttons.push(null); pg.buttons[to] = Object.assign(clone(b), { id: uid('b') }); sel = to; });
  }
  function removeSel() { const pg = page(); if (!pg.buttons[sel]) return; change(() => { pg.buttons[sel] = null; }); }

  // ---------- páginas ----------
  $('addPage').onclick = () => modal('Que tipo de página?', (body, close) => {
    let name = ''; let type = 'buttons'; let hidden = false; let named = false;
    const nameIn = input('', (v) => { name = v; named = true; }, { placeholder: PAGE_KIND.buttons[0] });
    const grid = h('div', { class: 'kind-grid' });
    const paint = () => grid.querySelectorAll('.kind').forEach((b) => b.classList.toggle('on', b.dataset.k === type));
    for (const [k, [label, desc, ic]] of Object.entries(PAGE_KIND)) {
      grid.appendChild(h('button', { class: 'kind', 'data-k': k, onclick: () => { type = k; paint(); nameIn.placeholder = label; folder.style.display = k === 'buttons' ? '' : 'none'; }, ondblclick: () => ok() }, glyph(ic, 26), h('b', { text: label }), h('small', { text: desc })));
    }
    const folder = check('Pasta (escondida; abre por um botão “Ir para página”)', hidden, (v) => { hidden = v; });
    body.appendChild(grid); body.appendChild(field('Nome', nameIn)); body.appendChild(folder); paint();
    const ok = () => { change(() => {
      const p = { id: uid('p'), name: (named && name.trim()) || PAGE_KIND[type][0], type, hidden: type === 'buttons' && hidden, cols: 0, rows: 0 };
      if (type === 'buttons') { p.buttons = []; if (hidden) p.buttons.push(Object.assign(newButton(), { label: 'Voltar', icon: { kind: 'glyph', value: 'back' }, action: { type: 'page', target: 'back' } })); }
      else if (type === 'dashboard') p.tiles = [newTile('greeting', 2, 1), newTile('clock', 1, 1, { style: 'analog' }), newTile('weather', 1, 1), newTile('media', 2, 1), newTile('cpu', 1, 1, { style: 'gauge' }), newTile('ram', 1, 1, { style: 'gauge' }), newTile('forecast', 2, 1), newTile('calendar', 1, 2), newTile('timer', 1, 1), newTile('quote', 2, 1)];
      else { p.style = Object.keys(STYLE_LABEL[type])[0]; p.opts = {}; }
      profile().pages.push(p); pageId = p.id; sel = -1; selTile = -1;
    }); close(); if ((type === 'weather' || type === 'forecast') && !cfg.settings.weatherLat) cityPicker(); };
    return ok;
  });
  $('pageMenuBtn').onclick = () => pageMenu();
  function pageMenu() {
    const pg = page();
    modal('Página “' + pg.name + '”', (body, close) => {
      const draft = { name: pg.name, hidden: pg.hidden, cols: pg.cols, rows: pg.rows };
      body.appendChild(field('Nome', input(draft.name, (v) => { draft.name = v; })));
      if (pg.type === 'buttons' || pg.type === 'dashboard') body.appendChild(h('div', { class: 'row' },
        field('Colunas', select(String(draft.cols), [['0', 'Padrão (' + cfg.settings.cols + ')']].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [String(n), String(n)])), (v) => { draft.cols = Number(v); })),
        field('Linhas', select(String(draft.rows), [['0', 'Padrão (' + cfg.settings.rows + ')']].concat([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), String(n)])), (v) => { draft.rows = Number(v); }))));
      body.appendChild(check(pg.type === 'buttons' ? 'Pasta escondida (só abre por botão)' : 'Escondida (só abre por um botão “Ir para página”)', draft.hidden, (v) => { draft.hidden = v; }));
      body.appendChild(h('div', { class: 'row wrap', style: 'margin-top:12px' },
        h('button', { class: 'btn', onclick: () => { change(() => { const cp = Object.assign(clone(pg), { id: uid('p'), name: pg.name + ' (cópia)' }); if (cp.buttons) cp.buttons = cp.buttons.map((b) => b && Object.assign(b, { id: uid('b') })); profile().pages.splice(profile().pages.indexOf(pg) + 1, 0, cp); pageId = cp.id; }); close(); } }, glyph('copy', 14), 'Duplicar'),
        h('button', { class: 'btn danger', disabled: profile().pages.length < 2 ? true : null, onclick: () => { if (!confirm('Apagar a página “' + pg.name + '”?')) return; change(() => { const arr = profile().pages; arr.splice(arr.indexOf(pg), 1); pageId = arr[0].id; sel = -1; }); close(); } }, glyph('trash', 14), 'Apagar página')));
      return () => { change(() => { pg.name = draft.name.trim() || pg.name; pg.hidden = draft.hidden; pg.cols = draft.cols; pg.rows = draft.rows; }); close(); };
    });
  }

  $('profileSel').onchange = (e) => { editProfile = e.target.value; pageId = profile().pages[0].id; sel = -1; renderEditor(); };
  $('undoBtn').onclick = () => undoRedo(undo, redo);
  $('redoBtn').onclick = () => undoRedo(redo, undo);

  document.addEventListener('keydown', (e) => {
    if (!$('v-editor').classList.contains('on') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || !$('modal').classList.contains('hidden')) return;
    const pg = page(); if (pg.type !== 'buttons') return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z') { e.preventDefault(); undoRedo(undo, redo); }
    else if (e.ctrlKey && (k === 'y' || (e.shiftKey && k === 'z'))) { e.preventDefault(); undoRedo(redo, undo); }
    else if (e.ctrlKey && k === 'c' && pg.buttons[sel]) { clip = clone(pg.buttons[sel]); toast('Botão copiado'); }
    else if (e.ctrlKey && k === 'v' && clip && sel >= 0) { change(() => { while (pg.buttons.length <= sel) pg.buttons.push(null); pg.buttons[sel] = Object.assign(clone(clip), { id: uid('b') }); }); }
    else if (e.ctrlKey && k === 'd') { e.preventDefault(); duplicate(); }
    else if ((k === 'delete' || k === 'backspace') && pg.buttons[sel]) removeSel();
    else if (k.startsWith('arrow') && sel >= 0) {
      const { c, r } = dims(pg); const d = { arrowleft: -1, arrowright: 1, arrowup: -c, arrowdown: c }[k]; const n = sel + d;
      if (n >= 0 && n < c * r) { e.preventDefault(); sel = n; renderPreview(); renderInspector(); }
    }
  });

  // ---------- janela modal ----------
  function modal(title, build) {
    const m = $('modal'); const card = $('modalCard'); card.textContent = '';
    const body = h('div', {}); const close = () => m.classList.add('hidden');
    card.appendChild(h('h2', { text: title })); card.appendChild(body);
    const ok = build(body, close);
    card.appendChild(h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: close }, 'Cancelar'), ok ? h('button', { class: 'btn primary', onclick: ok }, 'Salvar') : null));
    m.classList.remove('hidden'); const f = body.querySelector('input'); if (f) f.focus();
    m.onclick = (e) => { if (e.target === m) close(); };
    m.onkeydown = (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && ok && e.target.tagName === 'INPUT') ok(); };
  }

  // ---------- dispositivos ----------
  function renderStatus() {
    if (!state) return;
    const a = state.adb; const usb = a.devices.filter((d) => d.state === 'device');
    const card = $('statusCard'); let t; let s; let cls;
    if (state.power.off) { t = 'Painel desligado'; s = 'Ligue para usar o celular'; cls = 'bad'; }
    else if (state.clients.length) { t = state.clients.length === 1 ? 'Painel conectado' : state.clients.length + ' painéis conectados'; s = state.clients.map((c) => c.name).join(', '); cls = 'ok'; }
    else if (usb.length) { t = 'Celular no USB'; s = 'Abrindo o painel…'; cls = ''; }
    else if (a.status === 'unauthorized') { t = 'Autorize no celular'; s = 'Toque em “Permitir” na tela do celular'; cls = ''; }
    else if (a.status === 'no-adb') { t = 'ADB não encontrado'; s = 'Veja em Dispositivos'; cls = 'bad'; }
    else { t = 'Procurando celular…'; s = 'Conecte o cabo USB ou use o Wi-Fi'; cls = ''; }
    card.className = 'status-card ' + cls; $('statusTitle').textContent = t; $('statusSub').textContent = s;
    $('devBadge').textContent = state.clients.length ? String(state.clients.length) : '';
    const pb = $('powerBtn'); pb.classList.toggle('off', state.power.off); pb.querySelector('span').textContent = state.power.closing ? 'Cancelar desligamento' : state.power.off ? 'Ligar painel' : 'Desligar painel';
    if ($('v-devices').classList.contains('on')) renderDevices();
  }
  function renderDevices() {
    const a = state.adb; const ul = $('usbList'); ul.textContent = '';
    $('adbDownload').classList.toggle('hidden', a.status !== 'no-adb');
    if (!a.devices.length) ul.appendChild(h('div', { class: 'empty-list', text: a.status === 'no-adb' ? 'O ADB não foi encontrado. Clique em “Baixar ADB”.' : 'Nenhum celular no USB.' }));
    for (const d of a.devices) {
      const st = d.state === 'device' ? ['ok', 'Pronto'] : d.state === 'unauthorized' ? ['warn', 'Autorize no celular'] : ['warn', d.state];
      ul.appendChild(h('div', { class: 'dev' }, h('div', { class: 'ico' }, glyph(d.wifi ? 'wifi' : 'usb', 20)),
        h('div', {}, h('b', { text: d.name || d.serial }), h('small', { text: [d.android && 'Android ' + d.android, d.battery && ('🔋 ' + d.battery.level + '%' + (d.battery.charging ? ' ⚡' : ''))].filter(Boolean).join(' · ') || d.serial })),
        h('span', { class: 'tag ' + st[0], text: st[1] }),
        d.state === 'device' && d.app ? h('span', { class: 'tag ok', title: 'App Douglas Desk instalado', text: 'App ' + d.app }) : null,
        d.state === 'device' && state.apk && (!d.app || d.app !== info.version) ? h('button', { class: 'btn sm', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Instalando…';
          const r = await api.invoke('app:install', d.serial); toast(r.ok ? 'App instalado no celular ✓' : r.error, !r.ok); b.disabled = false; b.textContent = d.app ? 'Atualizar app' : 'Instalar app'; refreshState();
        } }, d.app ? 'Atualizar app' : 'Instalar app') : null,
        d.state === 'device' ? h('button', { class: 'btn sm', onclick: async () => { const r = await api.invoke('phone:open', d.serial); toast(r.ok ? 'Painel aberto' : r.error, !r.ok); } }, 'Abrir painel') : null));
    }
    const cl = $('clientList'); cl.textContent = '';
    if (!state.clients.length) cl.appendChild(h('div', { class: 'empty-list', text: 'Nenhum painel aberto.' }));
    for (const c of state.clients) {
      const pg = profile().pages.find((p) => p.id === c.page);
      cl.appendChild(h('div', { class: 'dev' }, h('div', { class: 'ico' }, glyph(c.lan ? 'wifi' : 'usb', 20)),
        h('div', {}, h('b', { text: c.name }), h('small', { text: (c.w && c.h ? c.w + '×' + c.h + ' · ' : '') + 'desde ' + new Date(c.since).toLocaleTimeString('pt-BR') + (pg ? ' · em “' + pg.name + '”' : '') })),
        h('span', { class: 'tag ok', text: c.lan ? 'Wi-Fi' : 'USB' })));
    }
  }
  let lanMode = 'app';
  async function newKey() { if (!confirm('Gerar uma chave nova? Os aparelhos conectados pelo Wi-Fi precisarão escanear de novo.')) return; await api.invoke('lan:newkey'); renderLan(); }
  async function renderLan() {
    const r = await api.invoke('lan:info'); const box = $('lanBox'); box.textContent = ''; $('lanToggle').checked = r.enabled;
    if (!r.enabled) return;
    if (!r.urls.length) { box.appendChild(h('p', { class: 'muted', text: 'O PC não está em nenhuma rede.' })); return; }
    const mode = lanMode;
    box.appendChild(h('div', { style: 'width:100%' }, seg(mode, [['app', 'Aplicativo Android'], ['browser', 'Navegador']], (v) => { lanMode = v; renderLan(); })));
    const row = h('div', { class: 'lan-box', style: 'margin-top:0' }); box.appendChild(row); box.style.flexDirection = 'column';
    if (mode === 'app') {
      row.appendChild(h('img', { src: r.appQr, alt: 'QR code para o app' }));
      row.appendChild(h('div', { style: 'flex:1;min-width:0' },
        h('p', { class: 'small', text: 'Abra o app Douglas Desk no celular e toque em “Escanear QR code”. Ele conecta sozinho e, nas próximas vezes, reconecta mesmo se o IP do PC mudar.' }),
        h('p', { class: 'small muted', text: 'PC: ' + r.pcName }),
        r.apkQr ? h('details', { class: 'more' }, h('summary', { text: 'Ainda não tem o app? Baixe aqui' }),
          h('div', { class: 'row', style: 'align-items:flex-start;margin-top:8px' }, h('img', { src: r.apkQr, alt: 'QR code para baixar o app', style: 'width:120px;height:120px;border-radius:10px;background:#fff;padding:4px' }),
            h('p', { class: 'small muted', text: 'Escaneie com a câmera do celular para baixar o DouglasDesk.apk e instale (permita “instalar apps desconhecidos”). Pelo cabo USB é mais fácil: use “Instalar app” ao lado.' }))) : null,
        h('button', { class: 'btn sm danger', onclick: newKey }, 'Gerar nova chave')));
      return;
    }
    row.appendChild(h('img', { src: r.qr, alt: 'QR code de acesso' }));
    row.appendChild(h('div', { style: 'flex:1;min-width:0' }, h('p', { class: 'small muted', text: 'Escaneie com a câmera ou digite no navegador do celular:' }), r.urls.slice(0, 3).map((u) => h('code', { text: u.url, title: u.name })),
      h('button', { class: 'btn sm danger', onclick: newKey }, 'Gerar nova chave'),
      h('p', { class: 'small muted', text: 'Se não abrir, libere o Douglas Desk no Firewall do Windows (rede privada).' })));
  }
  $('lanToggle').onchange = async (e) => { await api.invoke('settings:set', { lanEnabled: e.target.checked }); cfg.settings.lanEnabled = e.target.checked; setTimeout(renderLan, 300); };
  $('openAll').onclick = async () => { const r = await api.invoke('phone:open'); toast(r.ok ? 'Painel aberto' : r.error, !r.ok); };
  $('adbRestart').onclick = async () => { toast('Reiniciando ADB…'); await api.invoke('adb:restart'); refreshState(); };
  $('adbDownload').onclick = async () => { toast('Baixando ADB do Google…'); const r = await api.invoke('adb:download'); toast(r.ok ? 'ADB instalado ✓' : r.error, !r.ok); refreshState(); };
  $('pairBtn').onclick = async () => { const r = await api.invoke('adb:pair', $('pairAddr').value.trim(), $('pairCode').value.trim()); toast(r.ok ? 'Pareado! Agora conecte.' : (r.error || 'Falhou'), !r.ok); };
  $('connBtn').onclick = async () => { const r = await api.invoke('adb:connect', $('connAddr').value.trim()); toast(r.ok ? 'Conectado ✓' : (r.error || 'Falhou'), !r.ok); };
  $('powerBtn').onclick = async () => { await api.invoke('power:toggle'); refreshState(); };

  // ---------- perfis ----------
  function renderProfiles() {
    $('autoProf').checked = cfg.settings.autoProfiles;
    const fg = state && state.lastForeground; $('fgNow').textContent = fg ? 'Programa em primeiro plano: ' + fg.process : '';
    const list = $('profList'); list.textContent = '';
    cfg.profiles.forEach((p) => {
      const active = p.id === cfg.activeProfile;
      const chips = h('div', { class: 'chips' }, p.match.map((m, i) => h('span', {}, m, h('button', { title: 'Remover', onclick: () => { change(() => { p.match.splice(i, 1); }, { render: false }); renderProfiles(); } }, '×'))));
      const add = input('', () => {}, { placeholder: 'obs64.exe, photoshop.exe, title:youtube', style: 'flex:1' });
      const addIt = (v) => { v = String(v || '').trim().toLowerCase(); if (!v) return; change(() => { if (!p.match.includes(v)) p.match.push(v); }, { render: false }); renderProfiles(); };
      add.onkeydown = (e) => { if (e.key === 'Enter') addIt(add.value); };
      list.appendChild(h('div', { class: 'prof' + (active ? ' active' : '') },
        h('div', { class: 'prof-head' }, input(p.name, (v) => change(() => { p.name = v.slice(0, 40) || p.name; }, { render: false })), active ? h('span', { class: 'tag', style: 'color:var(--ok);font-weight:700;font-size:12px', text: '● ATIVO' }) : h('button', { class: 'btn sm', onclick: async () => { await api.invoke('profile:activate', p.id); cfg.activeProfile = p.id; renderProfiles(); } }, 'Ativar')),
        h('small', { class: 'muted', text: p.pages.length + ' página(s) · ' + p.pages.reduce((n, pg) => n + (pg.buttons || []).filter(Boolean).length, 0) + ' botões' }),
        h('div', {}, h('label', { class: 'small muted', text: 'Ativa sozinho quando estes programas estão em primeiro plano:' })), chips,
        h('div', { class: 'row' }, add, h('button', { class: 'btn sm', onclick: () => addIt(add.value) }, 'Adicionar'), fg && fg.process ? h('button', { class: 'btn sm', title: 'Usar o último programa usado', onclick: () => addIt(fg.process) }, '+ ' + fg.process) : null),
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => { editProfile = p.id; pageId = p.pages[0].id; sel = -1; switchView('editor'); } }, glyph('grid', 14), 'Editar botões'),
          h('button', { class: 'btn sm', onclick: () => { change(() => { const cp = clone(p); cp.id = uid('pr'); cp.name = p.name + ' (cópia)'; cp.match = []; cp.pages.forEach((pg) => { pg.id = uid('p'); }); cfg.profiles.push(cp); }, { render: false }); renderProfiles(); } }, 'Duplicar'),
          h('div', { class: 'grow' }),
          cfg.profiles.length > 1 ? h('button', { class: 'btn sm danger', onclick: () => { if (!confirm('Apagar o perfil “' + p.name + '”?')) return; change(() => { cfg.profiles.splice(cfg.profiles.indexOf(p), 1); if (editProfile === p.id) { editProfile = cfg.profiles[0].id; pageId = cfg.profiles[0].pages[0].id; } }, { render: false }); renderProfiles(); } }, glyph('trash', 14)) : null)));
    });
  }
  $('addProfile').onclick = () => { change(() => { cfg.profiles.push({ id: uid('pr'), name: 'Perfil ' + (cfg.profiles.length + 1), match: [], pages: [{ id: uid('p'), name: 'Início', type: 'buttons', hidden: false, cols: 0, rows: 0, buttons: [] }] }); }, { render: false }); renderProfiles(); };
  $('autoProf').onchange = (e) => setSetting('autoProfiles', e.target.checked);

  // ---------- ajustes ----------
  async function setSetting(k, v) { cfg.settings[k] = v; const s = await api.invoke('settings:set', { [k]: v }); if (s && s.ok !== false) cfg.settings = s; if (['cols', 'rows', 'accent'].includes(k)) renderEditor(); if (k === 'accent') document.documentElement.style.setProperty('--accent', v); }
  function renderSettings() {
    const s = cfg.settings; const f = $('settingsForm'); f.textContent = '';
    const row = (title, sub, ctl) => h('div', { class: 'set-row' }, h('div', {}, h('b', { text: title }), sub ? h('small', { text: sub }) : null), ctl);
    const sw = (k) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: s[k], onchange: (e) => setSetting(k, e.target.checked) }), h('span'));
    const sel = (k, opts) => select(String(s[k]), opts.map((o) => (Array.isArray(o) ? [String(o[0]), o[1]] : [String(o), String(o)])), (v) => setSetting(k, typeof s[k] === 'number' ? Number(v) : v));
    const num = (k, min, max) => h('input', { type: 'number', min, max, value: s[k], onchange: (e) => setSetting(k, Math.max(min, Math.min(max, Number(e.target.value) || 0))) });
    const card = (title, icon, ...rows) => h('div', { class: 'card' }, h('h2', {}, glyph(icon), title), ...rows);
    f.appendChild(card('Aparência do painel', 'grid',
      row('Tema', null, sel('theme', [['midnight', 'Meia-noite'], ['graphite', 'Grafite'], ['aurora', 'Aurora (animado)'], ['oled', 'OLED (preto puro)'], ['paper', 'Claro']])),
      row('Estilo dos botões', null, h('div', { class: 'theme-pick' }, [['glass', 'Vidro'], ['solid', 'Sólido 3D'], ['flat', 'Plano'], ['crystal', 'Cristal'], ['neon', 'Neon'], ['outline', 'Contorno'], ['gradient', 'Gradiente'], ['aurora', 'Aurora'], ['minimal', 'Minimalista'], ['retro', 'Retrô'], ['soft', 'Suave'], ['cyber', 'Cyber'], ['pastel', 'Pastel'], ['mono', 'Mono']].map(([v, l]) =>
        h('button', { class: 'tp' + (s.buttonStyle === v ? ' on' : ''), onclick: () => { setSetting('buttonStyle', v); renderSettings(); } }, h('span', { class: 'tp-key bs-' + v }, glyph('star', 16)), l)))),
      row('Formato', null, sel('shape', [['squircle', 'Arredondado suave'], ['rounded', 'Arredondado'], ['circle', 'Círculo'], ['square', 'Quadrado']])),
      row('Cor de destaque', null, h('input', { type: 'color', value: s.accent, onchange: (e) => setSetting('accent', e.target.value.toUpperCase()) })),
      row('Grade padrão', 'colunas × linhas', h('div', { class: 'row' }, sel('cols', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), '×', sel('rows', [1, 2, 3, 4, 5, 6, 7, 8]))),
      row('Mostrar nomes', null, sw('showLabels')),
      row('Tamanho dos nomes', null, sel('labelSize', [['sm', 'Pequeno'], ['md', 'Médio'], ['lg', 'Grande']])),
      row('Girar grade com a tela', 'Em pé vira deitado automaticamente', sw('adaptiveGrid')),
      row('Troca automática de páginas', 'Passa sozinho pelas páginas visíveis quando ninguém mexe', sw('rotateOn')),
      row('Trocar a cada', 'segundos', num('rotateSec', 5, 600)),
      row('Efeito da troca', null, sel('rotateFx', [['fade', 'Esmaecer'], ['zoom', 'Zoom'], ['slide', 'Deslizar']]))));
    // bichinho
    const PET_KINDS = [['cat', 'Gato'], ['bunny', 'Coelho'], ['fox', 'Raposa'], ['slime', 'Geleia'], ['robot', 'Robô'], ['bear', 'Urso']];
    const petPick = h('div', { class: 'pet-pick' }, PET_KINDS.map(([k, l]) => {
      const c = h('canvas', { width: 120, height: 120 });
      const b = h('button', { class: 'pp' + (s.petKind === k ? ' on' : ''), onclick: () => { setSetting('petKind', k); renderSettings(); } }, c, l);
      setTimeout(() => { if (window.DDPet) window.DDPet.portrait(c, { kind: k, color: k === 'robot' ? '#AEB8C8' : s.petColor }, s.petKind === k ? 'love' : 'idle'); });
      return b;
    }));
    const PET_COLORS = ['#FFB224', '#F76808', '#E5484D', '#E93D82', '#8E4EC6', '#7C5CFF', '#3E63DD', '#0090FF', '#12A594', '#46D39A', '#A0714F', '#F4F4F8', '#2A2A35'];
    f.appendChild(card('Bichinho do painel', 'heart',
      h('p', { class: 'muted small', text: 'Ele mora no celular: anda pelos botões e widgets, pula até onde você toca, pode ser arrastado e jogado, dança quando toca música e hiberna quando o PC bloqueia. Segure nele para ver energia, diversão e felicidade, brincar de bola ou dar um petisco.' }),
      row('Mostrar o bichinho', null, sw('petOn')),
      row('Nome', null, h('input', { value: s.petName, maxlength: 16, style: 'width:150px', onchange: (e) => setSetting('petName', e.target.value.trim() || 'Pipo') })),
      h('div', { class: 'set-row col' }, h('b', { text: 'Tipo' }), petPick),
      row('Cor', null, h('div', { class: 'row wrap', style: 'gap:5px; max-width:300px; justify-content:flex-end' }, PET_COLORS.map((c) => h('button', { class: 'sw-dot' + (s.petColor === c ? ' on' : ''), style: 'background:' + c, title: c, onclick: () => { setSetting('petColor', c); renderSettings(); } })))),
      row('Tamanho', null, sel('petSize', [['s', 'Pequeno'], ['m', 'Médio'], ['l', 'Grande']])),
      row('Sons fofos', 'Pios curtinhos quando interage', sw('petSound'))));
    f.appendChild(card('Clima', 'sun',
      row('Cidade', s.weatherCity || 'Nenhuma escolhida', h('button', { class: 'btn sm', onclick: () => cityPicker(() => renderSettings()) }, s.weatherCity ? 'Trocar' : 'Escolher')),
      row('Unidade', null, sel('weatherUnit', [['c', '°C (Celsius)'], ['f', '°F (Fahrenheit)']])),
      h('p', { class: 'muted small', text: 'Dados do Open-Meteo, grátis e sem cadastro. Atualiza a cada 15 minutos enquanto alguma página de clima estiver em uso.' })));
    f.appendChild(card('Celular', 'phone',
      row('Abrir painel ao conectar o cabo', null, sw('autoOpenOnPhone')),
      row('Abrir no celular com', 'Pelo cabo USB', sel('phoneClient', [['auto', 'App, se instalado'], ['app', 'Sempre o app'], ['browser', 'Navegador']])),
      row('Tela cheia automática', 'Toca na tela depois de abrir', sw('autoFullscreenTap')),
      row('Manter a tela ligada no USB', null, sw('keepScreenOn')),
      row('Navegador do celular', null, sel('phoneBrowser', [['auto', 'Automático'], ['chrome', 'Chrome'], ['samsung', 'Samsung Internet'], ['firefox', 'Firefox'], ['edge', 'Edge']])),
      row('Vibrar ao tocar', null, sw('haptics')),
      row('Deslizar entre páginas', null, sw('swipe')),
      row('Escurecer depois de parado', 'segundos (0 = nunca)', num('dimAfterSec', 0, 3600)),
      row('Modo noturno', 'Escurece no horário abaixo', sw('nightOn')),
      row('Horário noturno', 'das … às …', h('div', { class: 'row' }, sel('nightFrom', Array.from({ length: 24 }, (_, i) => [i, i + 'h'])), sel('nightTo', Array.from({ length: 24 }, (_, i) => [i, i + 'h'])))),
      row('Contagem ao desligar', 'segundos', num('offSeconds', 0, 30)),
      row('Desligar ao bloquear o PC', 'Liga de novo ao desbloquear', sw('autoOffOnLock'))));
    f.appendChild(card('Sistema', 'monitor',
      row('Iniciar com o sistema', null, sw('autoStart')),
      row('Iniciar escondido na bandeja', null, sw('startHidden')),
      row('Fechar para a bandeja', null, sw('closeToTray')),
      row('Porta do servidor', 'Reinicie o programa após mudar', num('port', 1024, 65000)),
      row('Configuração', null, h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: async () => { const r = await api.invoke('config:export'); if (r.ok) toast('Exportado para ' + r.path); } }, 'Exportar'),
        h('button', { class: 'btn sm', onclick: () => importCfg() }, 'Importar'),
        h('button', { class: 'btn sm', onclick: () => api.invoke('open:data') }, 'Pasta de dados')))));
    const pinIn = h('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: state && state.pin ? '•••• (definido)' : '4 a 8 números', style: 'width:130px' });
    f.appendChild(card('Segurança', 'lock',
      row('PIN dos botões protegidos', 'Bloqueio temporário após 5 erros', h('div', { class: 'row' }, pinIn, h('button', { class: 'btn sm', onclick: async () => { const r = await api.invoke('pin:set', pinIn.value); toast(r.ok ? (pinIn.value ? 'PIN salvo ✓' : 'PIN removido') : r.error, !r.ok); pinIn.value = ''; refreshState(); } }, 'Salvar'))),
      row('Permitir comandos de terminal', 'Ações “Comando (avançado)”. Só ative se souber o que faz.', sw('allowCommands'))));
    const obsPw = h('input', { type: 'password', placeholder: 'Senha do WebSocket', style: 'width:150px' });
    f.appendChild(card('OBS Studio', 'video',
      h('p', { class: 'muted small', text: 'No OBS: Ferramentas › Configurações do servidor WebSocket › Ativar. Os botões de gravar/transmitir mostram o estado ao vivo.' }),
      row('Endereço', null, h('input', { value: s.obsHost, onchange: (e) => setSetting('obsHost', e.target.value.trim()) })),
      row('Porta', null, num('obsPort', 1, 65535)),
      row('Senha', 'Guardada criptografada', h('div', { class: 'row' }, obsPw, h('button', { class: 'btn sm', onclick: async () => { const r = await api.invoke('obs:password', obsPw.value); toast(r.ok ? 'Senha salva ✓' : r.error, !r.ok); obsPw.value = ''; } }, 'Salvar'))),
      row('Testar conexão', state && state.obs.connected ? 'Conectado agora' : (state && state.obs.error) || '', h('button', { class: 'btn sm', onclick: async () => { toast('Testando…'); const r = await api.invoke('obs:test'); toast(r.ok ? 'OBS ' + r.version + ' conectado ✓' : r.error, !r.ok); } }, 'Testar'))));
  }
  function importCfg() {
    modal('Importar configuração', (body, close) => {
      body.appendChild(h('p', { class: 'muted', text: 'Como juntar com o que você já tem?' }));
      body.appendChild(h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { close(); const r = await api.invoke('config:import', 'merge'); if (r.ok) { cfg = r.config; toast('Perfis adicionados ✓'); renderAll(); } else if (r.error) toast(r.error, true); } }, 'Adicionar como perfis novos'),
        h('button', { class: 'btn danger', onclick: async () => { close(); const r = await api.invoke('config:import', 'replace'); if (r.ok) { cfg = r.config; editProfile = cfg.activeProfile; pageId = null; toast('Configuração substituída ✓'); renderAll(); } else if (r.error) toast(r.error, true); } }, 'Substituir tudo')));
      return null;
    });
  }

  // ---------- som do PC para o visualizador ----------
  // Captura o áudio que sai do PC (loopback do Windows), calcula as faixas de frequência e manda pro celular.
  let cap = null;
  async function audioCapture(a) {
    if (!a || !a.on || !a.supported) { if (cap) { cap.stop(); cap = null; } return; }
    if (cap) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach((t) => t.stop());
      if (!stream.getAudioTracks().length) throw new Error('sem áudio');
      const ctx = new AudioContext(); const src = ctx.createMediaStreamSource(stream); const an = ctx.createAnalyser();
      an.fftSize = 2048; an.smoothingTimeConstant = 0.6; src.connect(an);
      const buf = new Uint8Array(an.frequencyBinCount); const N = 48; const hz = ctx.sampleRate / an.fftSize;
      const edges = Array.from({ length: N + 1 }, (_, i) => Math.max(1, Math.round((40 * Math.pow(16000 / 40, i / N)) / hz)));
      const timer = setInterval(() => {
        an.getByteFrequencyData(buf); const out = new Array(N);
        for (let i = 0; i < N; i++) { let m = 0; for (let j = edges[i]; j <= Math.max(edges[i], edges[i + 1] - 1); j++) m = Math.max(m, buf[j] || 0); out[i] = m; }
        api.audio(out);
      }, 40);
      cap = { stop() { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); } };
    } catch (e) { cap = null; toast('Visualizador: não consegui capturar o som do PC', true); }
  }

  // ---------- atividade ----------
  let log = [];
  function renderActivity() {
    const tb = $('logBody'); tb.textContent = '';
    for (const e of log.slice(0, 100)) tb.appendChild(h('tr', {}, h('td', { text: new Date(e.at).toLocaleTimeString('pt-BR') }), h('td', { text: ACTION_LABEL[e.type] || e.type }), h('td', { text: e.ms + ' ms' }), h('td', { class: e.ok ? 'okc' : 'errc', text: e.ok ? 'OK' : e.error })));
    const ok = log.filter((e) => e.ok).length; const avg = log.length ? Math.round(log.reduce((n, e) => n + e.ms, 0) / log.length) : 0;
    const top = Object.entries(log.reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1])[0];
    const st = $('stats'); st.textContent = '';
    for (const [v, l] of [[log.length, 'ações nesta sessão'], [log.length ? Math.round(ok / log.length * 100) + '%' : '—', 'com sucesso'], [avg + ' ms', 'tempo médio'], [top ? ACTION_LABEL[top[0]] : '—', 'mais usada']]) st.appendChild(h('div', { class: 'stat' }, h('b', { text: String(v) }), h('small', { text: l })));
  }

  // ---------- navegação entre telas ----------
  function switchView(v) {
    for (const b of document.querySelectorAll('#side > button')) b.classList.toggle('on', b.dataset.view === v);
    for (const s of document.querySelectorAll('.view')) s.classList.toggle('on', s.id === 'v-' + v);
    if (v === 'editor') renderEditor(); else if (v === 'devices') { renderDevices(); renderLan(); } else if (v === 'profiles') renderProfiles(); else if (v === 'settings') renderSettings(); else if (v === 'activity') api.invoke('log:get').then((l) => { log = l; renderActivity(); });
  }
  for (const b of document.querySelectorAll('#side > button')) b.onclick = () => switchView(b.dataset.view);
  for (const b of document.querySelectorAll('[data-win]')) b.onclick = () => api.invoke('win:' + b.dataset.win);
  function hydrateGlyphs(root) { for (const i of (root || document).querySelectorAll('i[data-g]')) if (!i.firstChild) i.innerHTML = G.svg(i.dataset.g, 18); }

  async function refreshState() { state = await api.invoke('state:get'); renderStatus(); }
  function renderAll() { if (!cfg.profiles.some((p) => p.id === editProfile)) editProfile = cfg.activeProfile; const active = document.querySelector('#side > button.on'); switchView(active ? active.dataset.view : 'editor'); }

  // ---------- eventos do processo principal ----------
  api.on('ev:adb', (a) => { if (state) { state.adb = a; renderStatus(); } });
  api.on('ev:clients', (c) => { if (state) { state.clients = c; renderStatus(); } });
  api.on('ev:power', (p) => { if (state) { state.power = p; renderStatus(); } });
  api.on('ev:obs', (o) => { if (state) state.obs = o; });
  api.on('ev:log', (e) => { log.unshift(e); if (log.length > 100) log.pop(); if ($('v-activity').classList.contains('on')) renderActivity(); });
  api.on('ev:sound', (s) => { try { const a = new Audio(s.url); a.volume = Math.max(0, Math.min(1, s.vol)); a.play().catch(() => toast('Não consegui tocar o som', true)); } catch (_) { /* */ } });
  api.on('ev:audio', (a) => audioCapture(a));
  api.on('ev:press', (p) => { if (!p.ok) toast((p.label || 'Botão') + ': ' + (p.error || 'falhou'), true); });
  api.on('ev:profile', async (p) => { cfg.activeProfile = p.id; if (state) state.lastForeground = p.fg; const prof = cfg.profiles.find((x) => x.id === p.id); toast('Perfil: ' + (prof ? prof.name : p.id)); if ($('v-profiles').classList.contains('on')) renderProfiles(); else if ($('v-editor').classList.contains('on')) renderEditor(); });
  setInterval(() => { if (document.visibilityState === 'visible') refreshState(); }, 4000);

  (async () => {
    info = await api.invoke('app:info');
    $('ver').textContent = 'v' + info.version;
    cfg = await api.invoke('config:get');
    document.documentElement.style.setProperty('--accent', cfg.settings.accent);
    editProfile = cfg.activeProfile; pageId = profile().pages[0].id;
    hydrateGlyphs();
    await refreshState();
    renderEditor();
  })();
})();
