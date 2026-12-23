/* Douglas Desk — bichinho do painel.
   Mora na tela do celular: anda pelo chão e por cima dos botões e widgets, pula até onde você toca,
   pode ser pego e jogado (cai até a base), dança quando toca música, hiberna quando o PC bloqueia
   e tem rotina própria de energia, diversão e felicidade. Tudo desenhado em canvas, sem imagens. */
(function () {
  'use strict';
  const G = 2600;                     // gravidade (px/s²)
  const SAVE_KEY = 'dd-pet-v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const MOOD_TEXT = {
    sleep: 'Dormindo', hibernate: 'Hibernando (PC bloqueado)', dance: 'Dançando', bored: 'Entediado',
    happy: 'Muito feliz', ok: 'De boa', tired: 'Cansado', play: 'Brincando', eat: 'Comendo', held: 'No colo', dizzy: 'Tonto'
  };

  // ---------- desenho ----------
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16); let r = n >> 16; let g = (n >> 8) & 255; let b = n & 255;
    const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
    r = f(r); g = f(g); b = f(b); return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function ell(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2); g.fill(); }

  function drawPet(g, q, s, alpha, look) {
    const kind = look.kind; const col = kind === 'robot' ? '#AEB8C8' : look.color;
    const dark = shade(col, -0.35); const light = shade(col, 0.45);
    const st = q.state; const t = q.t;
    let sx = 1 + q.sq; let sy = 1 - q.sq; let rot = 0; let bob = 0;
    if (st === 'idle' || st === 'look' || st === 'love') sy *= 1 + Math.sin(t * 3) * 0.025;
    if (st === 'walk') bob = Math.abs(Math.sin(q.walkPh)) * s * 0.06;
    if (st === 'dance') { bob = Math.abs(Math.sin(t * 9)) * s * 0.14; rot = Math.sin(t * 4.5) * 0.18; }
    if (st === 'sleep' || st === 'hibernate') { sy *= 0.78 + Math.sin(t * 1.6) * 0.02; sx *= 1.12; }
    if (st === 'sit' || st === 'bored') sy *= 0.9;
    if (st === 'held') { sy *= 1.12; sx *= 0.92; rot = clamp(-(q.vx || 0) / 2500, -0.4, 0.4); }
    if (st === 'stretch') { sy *= 1 + Math.sin(Math.min(1, (1.6 - q.stateT) / 1.6) * Math.PI) * 0.18; }
    if (q.air && st !== 'held') { sy *= 1.06; sx *= 0.95; }

    g.save(); g.globalAlpha = alpha == null ? 1 : alpha;
    // sombra no chão
    if (!q.air && st !== 'held') { g.fillStyle = 'rgba(0,0,0,.22)'; ell(g, q.x, q.y + 1, s * 0.38 * sx, s * 0.06); }
    g.translate(q.x, q.y - bob); g.rotate(rot); g.scale(q.face * sx, sy);

    const R = s * 0.46; const cy = -s * 0.44;   // corpo
    // rabo
    g.fillStyle = col;
    const wag = Math.sin(t * (st === 'love' || st === 'dance' ? 14 : 4)) * 0.35;
    if (kind === 'cat' || kind === 'fox') {
      g.save(); g.translate(-R * 0.85, cy + R * 0.3); g.rotate(-0.9 + wag);
      g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = kind === 'fox' ? s * 0.2 : s * 0.09;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-s * 0.18, -s * 0.2, -s * 0.05, -s * 0.38); g.stroke();
      if (kind === 'fox') { g.fillStyle = '#fff'; ell(g, -s * 0.05, -s * 0.4, s * 0.08, s * 0.08); }
      g.restore();
    } else if (kind === 'bunny' || kind === 'bear') { g.fillStyle = kind === 'bunny' ? '#fff' : dark; ell(g, -R * 0.95, cy + R * 0.35, s * 0.09, s * 0.09); }
    else if (kind === 'robot') { g.fillStyle = '#7C8799'; g.fillRect(-R * 1.05, cy + R * 0.1, s * 0.08, s * 0.16); }

    // pés
    const ph = q.walkPh; const lift = st === 'walk' ? s * 0.06 : 0;
    if (kind !== 'slime') {
      g.fillStyle = kind === 'robot' ? '#5E6878' : dark;
      const dangle = st === 'held' ? s * 0.08 : 0;
      ell(g, -s * 0.18, -s * 0.04 - Math.max(0, Math.sin(ph)) * lift + dangle, s * 0.11, s * 0.06);
      ell(g, s * 0.2, -s * 0.04 - Math.max(0, -Math.sin(ph)) * lift + dangle * 0.6, s * 0.11, s * 0.06);
    }

    // orelhas
    g.fillStyle = col;
    if (kind === 'cat' || kind === 'fox') {
      const e = kind === 'fox' ? 1.25 : 1; const tw = st === 'look' ? Math.sin(t * 6) * 0.08 : 0;
      for (const sd of [-1, 1]) {
        g.save(); g.translate(sd * R * 0.52, cy - R * 0.72); g.rotate(sd * 0.25 + tw);
        g.fillStyle = col; g.beginPath(); g.moveTo(-s * 0.13 * e, s * 0.06); g.lineTo(0, -s * 0.2 * e); g.lineTo(s * 0.13 * e, s * 0.06); g.closePath(); g.fill();
        g.fillStyle = kind === 'fox' ? '#3A2A22' : '#FF9EB5'; g.beginPath(); g.moveTo(-s * 0.06 * e, s * 0.03); g.lineTo(0, -s * 0.12 * e); g.lineTo(s * 0.06 * e, s * 0.03); g.closePath(); g.fill();
        g.restore();
      }
    } else if (kind === 'bunny') {
      for (const sd of [-1, 1]) {
        g.save(); g.translate(sd * R * 0.32, cy - R * 0.8); g.rotate(sd * (0.18 + Math.sin(t * 2 + sd) * 0.06) + (st === 'sleep' || st === 'bored' ? sd * 0.9 : 0));
        g.fillStyle = col; ell(g, 0, -s * 0.2, s * 0.085, s * 0.25); g.fillStyle = '#FFB8C8'; ell(g, 0, -s * 0.2, s * 0.04, s * 0.18); g.restore();
      }
    } else if (kind === 'bear') {
      for (const sd of [-1, 1]) { g.fillStyle = col; ell(g, sd * R * 0.68, cy - R * 0.72, s * 0.12, s * 0.12); g.fillStyle = dark; ell(g, sd * R * 0.68, cy - R * 0.72, s * 0.06, s * 0.06); }
    } else if (kind === 'robot') {
      g.strokeStyle = '#7C8799'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(0, cy - R * 0.9); g.lineTo(0, cy - R * 1.25); g.stroke();
      g.fillStyle = Math.sin(t * 5) > 0 ? '#FF5C7A' : '#FFB224'; ell(g, 0, cy - R * 1.3, s * 0.05, s * 0.05);
    } else if (kind === 'slime') {
      g.fillStyle = '#46A758'; g.save(); g.translate(0, cy - R * 0.95); g.rotate(Math.sin(t * 2) * 0.2); ell(g, s * 0.06, -s * 0.05, s * 0.08, s * 0.04, -0.5); ell(g, -s * 0.06, -s * 0.05, s * 0.08, s * 0.04, 0.5); g.restore();
    }

    // corpo
    const grd = g.createRadialGradient(-R * 0.3, cy - R * 0.4, R * 0.1, 0, cy, R * 1.1);
    grd.addColorStop(0, light); grd.addColorStop(0.55, col); grd.addColorStop(1, dark);
    g.fillStyle = grd;
    if (kind === 'robot') { g.beginPath(); g.roundRect(-R, cy - R * 0.9, R * 2, R * 1.8, R * 0.45); g.fill(); }
    else if (kind === 'slime') { g.globalAlpha *= 0.92; g.beginPath(); g.moveTo(-R * 1.05, 0); g.quadraticCurveTo(-R * 1.1, cy - R * 1.05, 0, cy - R * 0.95); g.quadraticCurveTo(R * 1.1, cy - R * 1.05, R * 1.05, 0); g.closePath(); g.fill(); g.globalAlpha /= 0.92; g.fillStyle = 'rgba(255,255,255,.5)'; ell(g, -R * 0.45, cy - R * 0.45, R * 0.16, R * 0.1, -0.6); }
    else ell(g, 0, cy, R, R * 0.92);
    if (kind === 'fox') { g.fillStyle = '#FFF4E8'; ell(g, R * 0.22, cy + R * 0.32, R * 0.48, R * 0.4); }
    if (kind === 'bear') { g.fillStyle = light; ell(g, R * 0.22, cy + R * 0.18, R * 0.32, R * 0.24); }

    // rosto (lado para onde olha)
    const fx = R * 0.2; const ey = cy - R * 0.12; const gap = R * 0.36;
    if (kind === 'robot') { g.fillStyle = '#1B2230'; g.beginPath(); g.roundRect(fx - R * 0.62, ey - R * 0.38, R * 1.24, R * 0.72, R * 0.2); g.fill(); }
    const closed = st === 'sleep' || st === 'hibernate' || q.blinkT > 0 || st === 'yawn';
    const happy = st === 'love' || st === 'hop' || st === 'dance' || st === 'eat' || st === 'stretch';
    const dizzy = st === 'dizzy' || q.dizzy > 0;
    const lx = (q.lookX || 0) * R * 0.08; const ly = (q.lookY || 0) * R * 0.06;
    g.strokeStyle = kind === 'robot' ? '#5CF0FF' : '#2A1E1A'; g.fillStyle = g.strokeStyle; g.lineWidth = s * 0.035; g.lineCap = 'round';
    for (const sd of [-1, 1]) {
      const ex = fx + sd * gap * 0.5;
      if (dizzy) { g.save(); g.translate(ex, ey); g.rotate(t * 8); g.beginPath(); for (let a = 0; a < 9; a += 0.4) g.lineTo(Math.cos(a) * a * s * 0.006, Math.sin(a) * a * s * 0.006); g.stroke(); g.restore(); }
      else if (closed) { g.beginPath(); g.arc(ex, ey - s * 0.01, s * 0.045, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
      else if (happy) { g.beginPath(); g.arc(ex, ey + s * 0.02, s * 0.045, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); }
      else if (kind === 'robot') { g.beginPath(); g.roundRect(ex - s * 0.04 + lx, ey - s * 0.055 + ly, s * 0.08, s * 0.11, s * 0.03); g.fill(); }
      else {
        ell(g, ex + lx, ey + ly, s * 0.055, s * 0.07);
        g.fillStyle = '#fff'; ell(g, ex + lx + s * 0.018, ey + ly - s * 0.025, s * 0.02, s * 0.02); g.fillStyle = '#2A1E1A';
        if (st === 'bored') { g.fillStyle = col; g.fillRect(ex - s * 0.07, ey - s * 0.09, s * 0.14, s * 0.075); g.fillStyle = '#2A1E1A'; }
      }
    }
    // bochechas
    if (kind !== 'robot') { g.fillStyle = 'rgba(255,120,140,.45)'; ell(g, fx - gap * 0.95, ey + s * 0.07, s * 0.05, s * 0.03); ell(g, fx + gap * 0.95, ey + s * 0.07, s * 0.05, s * 0.03); }
    // boca
    g.strokeStyle = kind === 'robot' ? '#5CF0FF' : '#2A1E1A'; g.lineWidth = s * 0.025;
    const my = ey + s * 0.1;
    if (st === 'yawn' || st === 'held' || (st === 'fall' && q.air)) { g.fillStyle = '#7A2E3A'; ell(g, fx, my + s * 0.01, s * 0.04, st === 'yawn' ? s * 0.05 : s * 0.035); }
    else if (st === 'eat') { const o = Math.abs(Math.sin(t * 14)) * s * 0.03; g.fillStyle = '#7A2E3A'; ell(g, fx, my, s * 0.035, o + 0.5); }
    else if (st === 'bored') { g.beginPath(); g.moveTo(fx - s * 0.04, my + s * 0.01); g.lineTo(fx + s * 0.04, my); g.stroke(); }
    else if (kind === 'cat' || kind === 'fox') { g.beginPath(); g.arc(fx - s * 0.025, my - s * 0.005, s * 0.025, 0.1 * Math.PI, 0.9 * Math.PI); g.arc(fx + s * 0.025, my - s * 0.005, s * 0.025, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); }
    else { g.beginPath(); g.arc(fx, my - s * 0.02, s * 0.035, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
    if (kind === 'cat' || kind === 'fox' || kind === 'bear') { g.fillStyle = '#3A2420'; ell(g, fx, my - s * 0.04, s * 0.02, s * 0.014); }

    // gorro de dormir quando hiberna
    if (st === 'hibernate') {
      g.save(); g.translate(R * 0.1, cy - R * 0.75); g.rotate(-0.35);
      g.fillStyle = '#3E63DD'; g.beginPath(); g.moveTo(-R * 0.55, 0); g.quadraticCurveTo(0, -R * 1.4, R * 0.9, -R * 0.5); g.lineTo(R * 0.5, 0); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(-R * 0.6, -R * 0.06, R * 1.15, R * 0.14); ell(g, R * 0.95, -R * 0.5, R * 0.13, R * 0.13); g.restore();
    }
    // estrelinhas da tontura
    if (dizzy) { for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1; g.fillStyle = '#FFD84A'; g.font = (s * 0.18) + 'px sans-serif'; g.save(); g.scale(q.face, 1); g.fillText('\u2605', Math.cos(a) * R * 0.7 - s * 0.05, cy - R * 1.05 + Math.sin(a) * R * 0.2); g.restore(); } }
    g.restore();
  }


  // retrato parado (cartão do bichinho e editor do PC)
  function portrait(canvas, look, state) {
    const g = canvas.getContext('2d'); const w = canvas.width; const h = canvas.height; g.clearRect(0, 0, w, h);
    drawPet(g, { x: w / 2, y: h * 0.92, face: 1, state: state || 'idle', t: performance.now() / 1000, sq: 0, walkPh: 0, blinkT: 0, lookX: 0.2, lookY: 0, stateT: 0 }, h * 0.72, 1, look);
  }

  function create(opts) {
    const getPlatforms = opts.getPlatforms;           // () => [{ el, left, right, top }]
    const onState = opts.onState || (() => {});
    const buzz = opts.buzz || (() => {});

    // ---------- tela ----------
    const cv = document.createElement('canvas'); cv.id = 'petCanvas'; cv.setAttribute('aria-hidden', 'true');
    const hit = document.createElement('div'); hit.id = 'petHit'; hit.setAttribute('aria-label', 'Bichinho');
    const bubble = document.createElement('div'); bubble.id = 'petBubble';
    document.body.appendChild(cv); document.body.appendChild(hit); document.body.appendChild(bubble);
    const ctx = cv.getContext('2d');
    let W = 0; let H = 0; let dpr = 1;
    function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    resize(); addEventListener('resize', resize);

    // ---------- aparência e estado ----------
    let look = { name: 'Pipo', kind: 'cat', color: '#FFB224', size: 'm', sound: false };
    let S = 60;                                      // altura do bichinho em px
    const p = {
      x: W * 0.5, y: H, vx: 0, vy: 0, face: 1, ground: null, air: true, state: 'idle', stateT: 0, t: 0,
      goal: null, think: 1.2, sq: 0, blink: 3, blinkT: 0, lookX: 0, lookY: 0, walkPh: 0, held: null, emote: '', emoteT: 0,
      kicks: 0, dizzy: 0
    };
    const stats = { energy: 80, fun: 70, happy: 75 };
    let music = false; let locked = false; let enabled = true; let platforms = []; let platT = 0;
    let ball = null; let food = null; let parts = []; let lastPoke = Date.now();

    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (s && s.at) {
        const h = Math.min(48, (Date.now() - s.at) / 3600000);
        stats.energy = clamp(s.energy + h * 12, 0, 100); stats.fun = clamp(s.fun - h * 8, 5, 100); stats.happy = clamp(s.happy - h * 4, 10, 100);
      }
    } catch (_) { /* */ }
    function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(Object.assign({ at: Date.now() }, stats))); } catch (_) { /* */ } }
    setInterval(save, 15000);

    // ---------- sons curtinhos (opcional) ----------
    let actx = null;
    function chirp(f1, f2, dur, type) {
      if (!look.sound) return;
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        const o = actx.createOscillator(); const g = actx.createGain(); const t = actx.currentTime;
        o.type = type || 'sine'; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
      } catch (_) { /* */ }
    }

    // ---------- chão e plataformas ----------
    const floorY = () => H - Math.max(6, H * 0.012);
    const minTop = 48;
    function refreshPlatforms() {
      const list = [];
      for (const r of getPlatforms()) {
        if (r.right - r.left < S * 0.8 || r.top < minTop || r.top > floorY() - S * 0.5 || r.right < 0 || r.left > W) continue;
        list.push(r);
      }
      platforms = list;
    }
    function surfaceAt(x, y) {
      // superfície onde o ponto (x, y) "está": o widget tocado ou a primeira coisa abaixo dele
      let best = null;
      for (const pl of platforms) {
        if (x < pl.left || x > pl.right) continue;
        if (y >= pl.top - 6 && y <= pl.bottom) return pl;
        if (pl.top >= y && (!best || pl.top < best.top)) best = pl;
      }
      return best;
    }
    const topOf = (pl) => (pl ? pl.top : floorY());
    const spanOf = (pl) => (pl ? [pl.left + S * 0.35, pl.right - S * 0.35] : [S * 0.5, W - S * 0.5]);

    // ---------- comportamento ----------
    function setState(s, dur) { p.state = s; p.stateT = dur || 0; onState(s); }
    function say(e, dur) { p.emote = e; p.emoteT = dur || 1.6; }
    function puff(n, color) { for (let i = 0; i < n; i++) parts.push({ k: 'dust', x: p.x + rnd(-S * 0.3, S * 0.3), y: p.y, vx: rnd(-60, 60), vy: rnd(-80, -20), life: 0.5, t: 0, c: color }); }
    function emit(k, n) { for (let i = 0; i < (n || 1); i++) parts.push({ k, x: p.x + rnd(-S * 0.25, S * 0.25), y: p.y - S * 1.05, vx: rnd(-25, 25), vy: rnd(-70, -40), life: k === 'z' ? 2.2 : 1.4, t: 0, n: pick(['♪', '♫']) }); }
    const busy = () => ['held', 'hibernate', 'eat', 'dizzy'].includes(p.state);
    const asleep = () => p.state === 'sleep' || p.state === 'hibernate';

    function goTo(x, pl, run) { p.goal = { x, pl, run: !!run, t: 0 }; if (p.state !== 'walk') setState('walk'); }

    function jumpTo(x1, y1) {
      const x0 = p.x; const y0 = p.y;
      const apex = Math.min(y0, y1) - clamp(S * 0.7 + Math.abs(x1 - x0) * 0.12, S * 0.5, S * 1.6);
      const up = Math.sqrt(2 * G * Math.max(4, y0 - apex)); const t1 = up / G; const t2 = Math.sqrt(2 * Math.max(4, y1 - apex) / G);
      p.vy = -up; p.vx = (x1 - x0) / (t1 + t2); p.face = p.vx >= 0 ? 1 : -1;
      p.air = true; p.ground = null; p.sq = -0.25; puff(4); chirp(380, 760, 0.16, 'triangle');
      stats.energy = clamp(stats.energy - 0.6, 0, 100);
    }

    function plan() {
      // caminho até a meta: anda se é a mesma superfície, senão pula (ou sobe por degraus)
      const g = p.goal; if (!g) return;
      const curTop = topOf(p.ground); const tgtTop = topOf(g.pl);
      const [a, b] = spanOf(g.pl); const tx = clamp(g.x, a, b);
      if (g.pl === p.ground) {
        const dx = tx - p.x;
        if (Math.abs(dx) < 4) { p.goal = null; arrive(); return; }
        p.face = dx > 0 ? 1 : -1;
        return;
      }
      const reach = S * 2.6;
      if (curTop - tgtTop > reach) {
        // alto demais: procura um widget no meio do caminho para usar de degrau
        let step = null; let bestD = Infinity;
        for (const pl of platforms) {
          if (pl === p.ground || pl.top >= curTop - S * 0.3 || curTop - pl.top > reach) continue;
          const sx = clamp(tx, pl.left + S * 0.35, pl.right - S * 0.35);
          const d = Math.abs(sx - tx) + Math.abs(sx - p.x) * 0.5 + (pl.top - tgtTop) * 0.3;
          if (d < bestD) { bestD = d; step = pl; }
        }
        if (step) return jumpTo(clamp(tx, step.left + S * 0.35, step.right - S * 0.35), step.top);
        // sem degrau: pula o máximo que dá e tenta de novo
        return jumpTo(clamp(tx, a, b), Math.max(tgtTop, curTop - reach));
      }
      jumpTo(tx, tgtTop);
    }

    function arrive() {
      if (ball && Math.abs(ball.x - p.x) < S * 0.9 && Math.abs(ball.y - p.y) < S) return kick();
      if (food && Math.abs(food.x - p.x) < S * 0.8 && food.landed) { setState('eat', 2.4); say('😋', 2.4); return; }
      setState('idle'); p.think = rnd(0.8, 2);
      if (Math.random() < 0.35) { say(pick(['!', '♪', '✨', '?'])); }
    }

    function kick() {
      ball.vx = p.face * rnd(420, 720); ball.vy = -rnd(500, 900); ball.rest = 0;
      p.kicks++; stats.fun = clamp(stats.fun + 7, 0, 100); stats.happy = clamp(stats.happy + 3, 0, 100);
      p.sq = 0.2; say(pick(['⚽', '!', '♥'])); chirp(520, 300, 0.08, 'square'); setState('idle'); p.think = 0.2;
      if (p.kicks > 7) { setTimeout(() => { ball = null; }, 1600); }
    }

    function decide() {
      // rotina: sono, música, tédio, felicidade ou passeio
      if (locked) return setState('hibernate');
      const night = (() => { const h = new Date().getHours(); return h >= 23 || h < 6; })();
      if (stats.energy < 18 || (night && stats.energy < 45 && Math.random() < 0.3)) { setState('sleep', rnd(25, 60)); say('💤', 2); return; }
      if (ball) { goTo(ball.x, surfaceAt(ball.x, ball.y - 2), true); return; }
      if (food) { goTo(food.x, surfaceAt(food.x, food.y - 2), true); return; }
      if (music && Math.random() < 0.8) { setState('dance', rnd(5, 12)); return; }
      if (stats.fun < 28) {
        const r = Math.random();
        if (r < 0.45) { setState('bored', rnd(4, 9)); say(pick(['…', '😑', '🥱']), 2.2); return; }
        if (r < 0.7) { wanderJump(); return; }
      }
      const r = Math.random();
      if (r < 0.3) wander();
      else if (r < 0.5) wanderJump();
      else if (r < 0.62) { setState('sit', rnd(3, 7)); }
      else if (r < 0.72 && stats.happy > 70) { setState('hop', 1.2); say('♥'); }
      else if (r < 0.8) { setState('look', rnd(1.5, 3)); }
      else if (r < 0.86) { setState('yawn', 1.6); }
      else { setState('idle'); p.think = rnd(1.5, 4); }
    }
    function wander() { const [a, b] = spanOf(p.ground); goTo(rnd(a, b), p.ground); }
    function wanderJump() {
      const near = platforms.filter((pl) => pl !== p.ground && Math.abs(topOf(p.ground) - pl.top) < S * 2.6);
      if (!near.length) return wander();
      const pl = pick(near); goTo(rnd(pl.left + S * 0.4, pl.right - S * 0.4), pl);
    }

    // ---------- toque do usuário ----------
    function tap(x, y, onKey) {
      if (!enabled) return;
      lastPoke = Date.now(); stats.fun = clamp(stats.fun + 1.5, 0, 100);
      if (busy()) { if (p.state === 'hibernate' && near(x, y)) say('💤'); return; }
      if (asleep()) {
        if (near(x, y, 2.5)) { setState('idle'); p.think = 1; say('😠', 1.4); stats.happy = clamp(stats.happy - 4, 0, 100); chirp(300, 200, 0.2); }
        return;
      }
      if (near(x, y)) return pet();
      p.lookX = clamp((x - p.x) / W, -1, 1); p.lookY = clamp((y - (p.y - S)) / H, -1, 1);
      const pl = surfaceAt(x, y);
      if (onKey) say('!', 0.9);
      goTo(x, pl, Math.abs(x - p.x) > W * 0.25 || pl !== p.ground);
    }
    function near(x, y, k) { return Math.abs(x - p.x) < S * 0.6 * (k || 1) && y > p.y - S * 1.2 * (k || 1) && y < p.y + 10; }
    function pet() {
      stats.happy = clamp(stats.happy + 6, 0, 100); stats.fun = clamp(stats.fun + 4, 0, 100);
      setState('love', 1.6); emit('heart', 3); say('♥', 1.4); buzz(10); chirp(600, 900, 0.18);
    }

    // segurar e jogar
    let hold = null;
    hit.addEventListener('pointerdown', (e) => {
      if (!enabled) return;
      e.stopPropagation(); e.preventDefault();
      hit.setPointerCapture(e.pointerId);
      hold = { id: e.pointerId, sx: e.clientX, sy: e.clientY, t: Date.now(), moved: false, hist: [{ x: e.clientX, y: e.clientY, t: performance.now() }], long: setTimeout(() => { if (hold && !hold.moved) { hold.longed = true; openCard(); } }, 650) };
    });
    hit.addEventListener('pointermove', (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      const d = Math.hypot(e.clientX - hold.sx, e.clientY - hold.sy);
      if (!hold.moved && d > 8) { hold.moved = true; clearTimeout(hold.long); grab(); }
      if (hold.moved) {
        p.held = { x: e.clientX, y: e.clientY + S * 0.55 };
        hold.hist.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (hold.hist.length > 6) hold.hist.shift();
      }
    });
    const release = (e) => {
      if (!hold || e.pointerId !== hold.id) return;
      clearTimeout(hold.long); const h = hold; hold = null;
      if (!h.moved) { if (!h.longed) { if (asleep()) tap(p.x, p.y - S * 0.5); else pet(); } return; }
      const a = h.hist[0]; const b = h.hist[h.hist.length - 1]; const dt = Math.max(0.016, (b.t - a.t) / 1000);
      p.vx = clamp((b.x - a.x) / dt, -2200, 2200); p.vy = clamp((b.y - a.y) / dt, -2200, 1800);
      p.held = null; p.air = true; p.ground = null; setState('fall'); say(Math.hypot(p.vx, p.vy) > 1200 ? '😵' : '!', 1); chirp(700, 300, 0.25);
    };
    hit.addEventListener('pointerup', release); hit.addEventListener('pointercancel', release);
    function grab() { setState('held'); p.goal = null; p.air = false; p.ground = null; say('😮', 1); buzz(12); stats.fun = clamp(stats.fun + 5, 0, 100); chirp(500, 900, 0.12); }

    // ---------- brinquedos ----------
    function throwBall() { ball = { x: rnd(W * 0.2, W * 0.8), y: minTop + 10, vx: rnd(-200, 200), vy: 0, r: S * 0.16, rest: 0, spin: 0 }; p.kicks = 0; say('⚽', 1.5); if (asleep()) setState('idle'); p.think = 0.1; }
    function giveFood() { food = { x: rnd(W * 0.2, W * 0.8), y: minTop, vy: 0, landed: false, kind: pick(['🍪', '🐟', '🍓', '🥕', '🍩']) }; say('😋', 1.2); if (asleep()) setState('idle'); p.think = 0.1; }
    function sleepNow() { if (asleep()) { setState('idle'); p.think = 0.5; say('😊'); } else { setState('sleep', 90); say('💤', 2); } }

    // ---------- cartão do bichinho ----------
    const card = document.createElement('div'); card.id = 'petCard'; card.className = 'pet-sheet hidden';
    card.innerHTML = '<div class="pc-box"><div class="pc-head"><canvas class="pc-face" width="120" height="120"></canvas><div><b class="pc-name"></b><small class="pc-mood"></small></div></div>' +
      '<div class="pc-stat"><span>Energia</span><i><b class="pc-e"></b></i></div><div class="pc-stat"><span>Diversão</span><i><b class="pc-f"></b></i></div><div class="pc-stat"><span>Felicidade</span><i><b class="pc-h"></b></i></div>' +
      '<div class="pc-actions"><button data-a="ball">⚽ Brincar</button><button data-a="food">🍪 Petisco</button><button data-a="pet">✋ Carinho</button><button data-a="sleep">💤 Dormir</button></div><button class="pc-close">Fechar</button></div>';
    document.body.appendChild(card);
    card.addEventListener('pointerdown', (e) => e.stopPropagation());
    card.onclick = (e) => {
      const a = e.target.closest('[data-a]'); if (e.target === card || e.target.classList.contains('pc-close')) return closeCard();
      if (!a) return;
      ({ ball: throwBall, food: giveFood, pet, sleep: sleepNow })[a.dataset.a](); closeCard();
    };
    function openCard() { paintCard(); card.classList.remove('hidden'); buzz([10, 30, 10]); }
    function closeCard() { card.classList.add('hidden'); }
    function mood() {
      if (p.state === 'hibernate') return 'hibernate'; if (p.state === 'sleep') return 'sleep'; if (p.state === 'dance') return 'dance';
      if (p.state === 'held') return 'held'; if (p.state === 'eat') return 'eat'; if (ball) return 'play'; if (p.dizzy > 0) return 'dizzy';
      if (stats.energy < 25) return 'tired'; if (stats.fun < 30) return 'bored'; if (stats.happy > 75) return 'happy'; return 'ok';
    }
    function paintCard() {
      card.querySelector('.pc-name').textContent = look.name;
      card.querySelector('.pc-mood').textContent = MOOD_TEXT[mood()];
      card.querySelector('.pc-e').style.width = stats.energy + '%'; card.querySelector('.pc-f').style.width = stats.fun + '%'; card.querySelector('.pc-h').style.width = stats.happy + '%';
      card.querySelector('[data-a=sleep]').textContent = asleep() ? '☀️ Acordar' : '💤 Dormir';
      const c = card.querySelector('.pc-face'); const g = c.getContext('2d'); g.clearRect(0, 0, 120, 120);
      portrait(c, look, mood() === 'sleep' || mood() === 'hibernate' ? 'sleep' : 'love');
    }

    // ---------- física ----------
    function update(dt) {
      p.t += dt; if (p.stateT > 0) p.stateT -= dt; if (p.emoteT > 0) p.emoteT -= dt; if (p.dizzy > 0) p.dizzy -= dt;
      p.sq *= Math.pow(0.0015, dt);
      p.blink -= dt; if (p.blink < 0) { p.blinkT = 0.14; p.blink = rnd(2.5, 5.5); } if (p.blinkT > 0) p.blinkT -= dt;

      // necessidades
      const st = p.state;
      if (asleep()) { stats.energy = clamp(stats.energy + dt * (st === 'hibernate' ? 0.6 : 1.4), 0, 100); }
      else stats.energy = clamp(stats.energy - dt * (st === 'dance' || st === 'walk' ? 0.07 : 0.03), 0, 100);
      if (!asleep()) stats.fun = clamp(stats.fun - dt * (Date.now() - lastPoke > 60000 ? 0.09 : 0.03) + (st === 'dance' ? dt * 0.25 : 0), 0, 100);
      stats.happy = clamp(stats.happy + dt * (((stats.energy + stats.fun) / 2 - stats.happy) * 0.004), 0, 100);

      if (p.state === 'held' && p.held) {
        const nx = p.held.x; const ny = p.held.y;
        p.vx = (nx - p.x) / Math.max(dt, 0.001); p.x += (nx - p.x) * Math.min(1, dt * 22); p.y += (ny - p.y) * Math.min(1, dt * 22);
        p.face = p.vx > 40 ? 1 : p.vx < -40 ? -1 : p.face;
      } else if (p.air) {
        const prevY = p.y;
        p.vy += G * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < S * 0.4) { p.x = S * 0.4; p.vx = Math.abs(p.vx) * 0.5; } if (p.x > W - S * 0.4) { p.x = W - S * 0.4; p.vx = -Math.abs(p.vx) * 0.5; }
        if (p.y < S) { p.y = S; p.vy = Math.abs(p.vy) * 0.3; }
        if (p.vy > 0) {
          let land = null;
          for (const pl of platforms) if (prevY <= pl.top + 1 && p.y >= pl.top && p.x >= pl.left - 2 && p.x <= pl.right + 2) { if (!land || pl.top < land.top) land = pl; }
          const fy = floorY();
          if (land) landOn(land, land.top);
          else if (p.y >= fy) {
            if (p.vy > 1500 && p.state === 'fall') { p.y = fy; p.vy = -p.vy * 0.32; p.vx *= 0.6; p.sq = 0.45; puff(8); p.dizzy = 2.2; chirp(200, 120, 0.2, 'sawtooth'); }
            else landOn(null, fy);
          }
        }
      } else {
        // em pé: segue a superfície (o widget pode ter mudado de lugar ou sumido com a troca de página)
        if (p.ground) {
          const r = p.ground.el && p.ground.el.isConnected ? p.ground.el.getBoundingClientRect() : null;
          if (!r || r.width === 0 || r.right < 0 || r.left > W) { p.air = true; p.ground = null; p.vy = -200; setState('fall'); say('😱', 1); }
          else {
            const dx = r.left - p.ground.left; p.x += dx; p.ground.left = r.left; p.ground.right = r.right; p.ground.top = r.top; p.ground.bottom = r.bottom; p.y = r.top;
            if (Math.abs(dx) > 1) p.vx = dx / Math.max(dt, 0.001);
            if (p.x < r.left - S * 0.2 || p.x > r.right + S * 0.2) { p.air = true; p.ground = null; p.vy = 0; p.vx = p.face * 120; setState('fall'); }
          }
        } else p.y = floorY();

        if (p.state === 'walk' && p.goal) {
          const [a, b] = spanOf(p.goal.pl); const tx = clamp(p.goal.x, a, b);
          if (p.goal.pl !== p.ground) plan();
          else {
            const sp = S * (p.goal.run ? 4.2 : 1.9); const dx = tx - p.x;
            p.face = dx >= 0 ? 1 : -1; p.x += clamp(dx, -sp * dt, sp * dt); p.walkPh += dt * (p.goal.run ? 16 : 10);
            if (Math.abs(dx) < 3) { p.goal = null; arrive(); }
          }
          if (p.goal && (p.goal.t += dt) > 9) { p.goal = null; setState('idle'); }
        } else if (p.state === 'walk') setState('idle');

        if (p.state === 'eat' && p.stateT <= 0) { if (food) { food = null; stats.energy = clamp(stats.energy + 18, 0, 100); stats.happy = clamp(stats.happy + 14, 0, 100); emit('heart', 2); } setState('idle'); p.think = 1; }
        if (p.state === 'hibernate' && !locked) { setState('stretch', 1.6); say('☀️', 1.5); }
        if (p.state === 'sleep' && (p.stateT <= 0 && stats.energy > 85)) { setState('stretch', 1.6); say('😊'); }
        if (p.state === 'dance' && !music) setState('idle');
        if (['sit', 'bored', 'look', 'yawn', 'love', 'hop', 'stretch', 'dance'].includes(p.state) && p.stateT <= 0) { setState('idle'); p.think = rnd(0.5, 2); }
        if (p.state === 'hop' && Math.random() < dt * 2.4) { p.vy = -S * 9; p.vx = 0; p.air = true; }
        if (p.state === 'dance' && Math.random() < dt * 1.6) emit('note');
        if (asleep() && Math.random() < dt * 0.8) emit('z');
        if (locked && p.state !== 'hibernate' && p.state !== 'held') { p.goal = null; setState('hibernate'); say('💤', 2); }

        if (p.state === 'idle' && p.dizzy <= 0) { p.think -= dt; if (p.think <= 0) { p.think = rnd(1.5, 4); decide(); } }
      }

      // bola
      if (ball) {
        const prevY = ball.y; ball.vy += G * 0.8 * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.spin += ball.vx * dt / ball.r;
        if (ball.x < ball.r) { ball.x = ball.r; ball.vx = Math.abs(ball.vx) * 0.8; } if (ball.x > W - ball.r) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx) * 0.8; }
        let top = floorY();
        if (ball.vy > 0) for (const pl of platforms) if (prevY <= pl.top + 1 && ball.y >= pl.top && ball.x >= pl.left && ball.x <= pl.right) top = Math.min(top, pl.top);
        if (ball.y >= top) { ball.y = top; if (Math.abs(ball.vy) > 120) ball.vy = -ball.vy * 0.62; else { ball.vy = 0; ball.vx *= Math.pow(0.08, dt); } }
        if (!p.air && !busy() && !asleep() && Math.abs(ball.x - p.x) < S * 0.5 && Math.abs(ball.y - p.y) < S * 0.6) kick();
        else if (p.state === 'idle' || (p.state === 'walk' && p.goal && Math.random() < dt * 3)) { if (!busy()) goTo(ball.x, surfaceAt(ball.x, ball.y - 2), true); }
      }
      // petisco
      if (food && !food.landed) {
        food.vy += G * 0.6 * dt; const prevY = food.y; food.y += food.vy * dt; let top = floorY();
        for (const pl of platforms) if (prevY <= pl.top + 1 && food.y >= pl.top && food.x >= pl.left && food.x <= pl.right) top = Math.min(top, pl.top);
        if (food.y >= top) { food.y = top; food.landed = true; food.pl = surfaceAt(food.x, top - 2); if (!busy() && !asleep()) goTo(food.x, food.pl, true); }
      }

      for (const q of parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 'dust') q.vy += 200 * dt; }
      parts = parts.filter((q) => q.t < q.life);
    }
    function landOn(pl, top) {
      const hard = p.vy > 900;
      p.y = top; p.vy = 0; p.vx = 0; p.air = false; p.ground = pl ? Object.assign({}, pl) : null; p.sq = hard ? 0.38 : 0.22; puff(hard ? 6 : 3);
      if (p.state === 'fall' || p.state === 'hop') { setState(p.dizzy > 0 ? 'dizzy' : 'idle', p.dizzy > 0 ? 2 : 0); p.think = rnd(0.4, 1.2); }
      if (p.state === 'walk' && p.goal) plan();
    }

    function drawParts(g) {
      for (const q of parts) {
        const a = 1 - q.t / q.life; g.globalAlpha = Math.max(0, a);
        if (q.k === 'dust') { g.fillStyle = 'rgba(255,255,255,.55)'; ell(g, q.x, q.y, S * 0.05 * (1 + q.t * 2), S * 0.035 * (1 + q.t * 2)); continue; }
        g.font = (S * (q.k === 'z' ? 0.24 + q.t * 0.1 : 0.26)) + 'px sans-serif'; g.textAlign = 'center';
        g.fillStyle = q.k === 'heart' ? '#FF5C8A' : q.k === 'note' ? look.color : '#C9D4FF';
        g.fillText(q.k === 'heart' ? '♥' : q.k === 'note' ? q.n : 'z', q.x + Math.sin(q.t * 5) * 6, q.y);
      }
      g.globalAlpha = 1;
    }

    function drawBall(g) {
      if (!ball) return;
      g.save(); g.translate(ball.x, ball.y - ball.r); g.rotate(ball.spin);
      g.fillStyle = '#fff'; ell(g, 0, 0, ball.r, ball.r);
      g.fillStyle = '#E5484D'; g.beginPath(); g.arc(0, 0, ball.r, -0.4, 0.9); g.lineTo(0, 0); g.fill();
      g.fillStyle = '#3E63DD'; g.beginPath(); g.arc(0, 0, ball.r, 2.2, 3.4); g.lineTo(0, 0); g.fill();
      g.restore();
    }

    // ---------- laço principal ----------
    let last = performance.now(); let raf = 0;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!enabled || document.visibilityState !== 'visible') { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      platT -= dt; if (platT <= 0) { platT = 0.35; refreshPlatforms(); }
      update(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      drawBall(ctx);
      if (food) { ctx.font = (S * 0.34) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(food.kind, food.x, food.y - 2); }
      drawPet(ctx, p, S, 1, look);
      drawParts(ctx);
      // área de toque e balão
      hit.style.transform = 'translate(' + (p.x - S * 0.5) + 'px,' + (p.y - S * 1.05) + 'px)';
      if (p.emoteT > 0) { bubble.textContent = p.emote; bubble.classList.add('on'); bubble.style.transform = 'translate(' + (p.x + S * 0.25) + 'px,' + (p.y - S * 1.45) + 'px)'; }
      else bubble.classList.remove('on');
      if (!card.classList.contains('hidden')) paintCard();
    }
    raf = requestAnimationFrame(frame);

    function apply(s) {
      look = { name: s.petName || 'Pipo', kind: s.petKind || 'cat', color: s.petColor || '#FFB224', size: s.petSize || 'm', sound: !!s.petSound };
      const base = Math.min(W, H); S = clamp(base * ({ s: 0.1, m: 0.135, l: 0.18 })[look.size], 36, 120);
      hit.style.width = S + 'px'; hit.style.height = (S * 1.05) + 'px';
      enabled = s.petOn !== false;
      for (const n of [cv, hit, bubble]) n.classList.toggle('hidden', !enabled);
      if (!enabled) closeCard();
    }

    return {
      apply, tap,
      notice(x, y) { if (!busy() && !asleep()) { p.lookX = clamp((x - p.x) / W, -1, 1); say('!', 0.8); stats.fun = clamp(stats.fun + 1, 0, 100); } },
      music(on) { if (on === music) return; music = on; if (on && !busy() && !asleep()) { setState('dance', rnd(6, 12)); say('♪', 1.4); } },
      locked(on) { locked = !!on; if (on) { p.goal = null; if (p.state !== 'held') setState('hibernate'); say('💤', 2.5); } },
      page() { platT = 0; },
      celebrate() { if (!asleep() && !busy()) { setState('hop', 2); emit('heart', 2); say('🎉', 1.8); } },
      throwBall, giveFood, openCard, stats: () => Object.assign({ state: p.state, mood: mood() }, stats),
      destroy() { cancelAnimationFrame(raf); cv.remove(); hit.remove(); bubble.remove(); card.remove(); save(); }
    };
  }

  window.DDPet = { create, portrait, MOOD_TEXT, KINDS: ['cat', 'bunny', 'fox', 'slime', 'robot', 'bear'] };
})();
