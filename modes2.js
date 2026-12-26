// Second batch of modes: Harp, Constellation, Arm Flap, Pinch Run, Hand Film, Wall.
// The original video only shows these names, so each design here is our own.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const palm = h => { const p = h.pts; return { x: (p[0].x + p[5].x + p[9].x + p[13].x + p[17].x) / 5, y: (p[0].y + p[5].y + p[9].y + p[13].y + p[17].y) / 5 }; };
const handSize = h => dist(h.pts[0], h.pts[9]) || 1;
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// velocity of tracked points, per hand, from the previous frame
const prevHands = new Map();
function handVel(env) {
  const out = new Map();
  for (const h of env.hands) {
    const p = prevHands.get(h.label), c = palm(h);
    if (p) { const dt = Math.max(0.016, (env.now - p.t) / 1000); out.set(h.label, { x: (c.x - p.x) / dt, y: (c.y - p.y) / dt }); }
    prevHands.set(h.label, { x: c.x, y: c.y, t: env.now });
  }
  return out;
}

// ---------- Harp ----------
let audio = null;
export function unlockAudio() {
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { audio = null; }
}
function pluck(freq) {
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime, o = audio.createOscillator(), o2 = audio.createOscillator(), g = audio.createGain(), f = audio.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = freq; o2.type = 'sine'; o2.frequency.value = freq * 2;
  f.type = 'lowpass'; f.frequency.setValueAtTime(freq * 8, t); f.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 1.2);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
  const g2 = audio.createGain(); g2.gain.value = 0.25;
  o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(audio.destination);
  o.start(t); o2.start(t); o.stop(t + 2.3); o2.stop(t + 2.3);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26]; // major pentatonic steps
const harp = {
  id: 'harp', label: 'Harp', needs: {},
  hint: 'Run a fingertip across the strings inside a box to play them. Turn your sound on.',
  strings: new Map(), prevTips: new Map(),
  box(env, r, w) {
    const { ctx, dpr } = env, n = clamp(Math.round(r.w / (46 * dpr)), 5, 12);
    let st = this.strings.get(w.id);
    if (!st || st.length !== n) { st = Array.from({ length: n }, () => ({ amp: 0, t: 0 })); this.strings.set(w.id, st); }
    const xs = st.map((_, i) => r.x + (i + 0.5) / n * r.w);
    // crossing test: a fingertip moved from one side of a string to the other since the last frame
    for (const h of env.hands) for (const t of [4, 8, 12, 16, 20]) {
      const key = `${w.id}:${h.label}:${t}`, p = h.pts[t], q = this.prevTips.get(key);
      this.prevTips.set(key, { x: p.x, y: p.y });
      if (!q || p.y < r.y || p.y > r.y + r.h) continue;
      xs.forEach((x, i) => {
        if ((q.x - x) * (p.x - x) < 0 && env.now - st[i].t > 90) {
          st[i].amp = clamp(Math.abs(p.x - q.x) * 0.4, 6 * dpr, 22 * dpr); st[i].t = env.now; st[i].y = p.y;
          pluck(196 * Math.pow(2, SCALE[(n - 1 - i) % SCALE.length] / 12));
        }
      });
    }
    ctx.fillStyle = 'rgba(20,12,4,0.35)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    st.forEach((s, i) => {
      const x = xs[i], age = (env.now - s.t) / 1000, a = s.amp * Math.exp(-age * 3) * Math.sin(age * 60);
      const y0 = r.y + 8 * dpr, y1 = r.y + r.h - 8 * dpr, ym = s.y ?? (y0 + y1) / 2;
      const lit = clamp(1 - age * 1.5, 0, 1);
      ctx.strokeStyle = `rgba(255,${210 + 40 * lit},${140 + 100 * lit},${0.6 + 0.4 * lit})`;
      ctx.lineWidth = (1.2 + (n - i) * 0.12) * dpr;
      ctx.shadowColor = 'rgba(255,200,120,0.9)'; ctx.shadowBlur = 10 * dpr * lit;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + a * 2, ym, x, y1); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,230,180,0.9)';
      ctx.beginPath(); ctx.arc(x, y0, 2.5 * dpr, 0, 7); ctx.arc(x, y1, 2.5 * dpr, 0, 7); ctx.fill();
    });
  },
};

// ---------- Arm Flap ----------
const armFlap = {
  id: 'armflap', label: 'Arm Flap', needs: { pose: true },
  hint: 'Step back so your arms are in view. Raise and lower your arms to flap your wings.',
  feathers: [], prev: null, last: 0,
  frame(env) {
    const P = env.pose; const dt = Math.min(0.05, (env.now - (this.last || env.now)) / 1000); this.last = env.now;
    if (P && this.prev) {
      for (const w of [15, 16]) {
        const v = (P[w].y - this.prev[w].y) / Math.max(dt, 0.016);
        if (Math.abs(v) > 900 * env.dpr && P[w].v > 0.5 && Math.random() < 0.6) this.feathers.push({ x: P[w].x, y: P[w].y, vx: (Math.random() - 0.5) * 200, vy: -v * 0.15, a: Math.random() * 6, life: 0 });
      }
    }
    this.prev = P ? P.map(p => ({ ...p })) : null;
    for (const f of this.feathers) { f.life += dt; f.vy += 300 * dt; f.vx *= 0.98; f.x += f.vx * dt; f.y += f.vy * dt * 0.5; f.a += dt * 3; }
    this.feathers = this.feathers.filter(f => f.life < 3).slice(-150);
  },
  box(env) {
    const { ctx } = env, P = env.pose;
    const ok = i => P && P[i].v > 0.5;
    if (P && ok(11) && ok(12)) {
      const sw = dist(P[11], P[12]);
      for (const [sh, el, wr, side] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
        if (!ok(el)) continue;
        const W = ok(wr) ? P[wr] : { x: P[el].x + (P[el].x - P[sh].x), y: P[el].y + (P[el].y - P[sh].y) };
        const chain = [P[sh], P[el], W];
        const away = { x: P[sh].x - (P[11].x + P[12].x) / 2, y: P[sh].y - (P[11].y + P[12].y) / 2 };
        const N = 16;
        for (let k = N - 1; k >= 0; k--) {
          const t = k / (N - 1), seg = t < 0.5 ? 0 : 1, lt = seg ? (t - 0.5) * 2 : t * 2;
          const A = chain[seg], B = chain[seg + 1];
          const x = A.x + (B.x - A.x) * lt, y = A.y + (B.y - A.y) * lt;
          const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1;
          let nx = -dy / l, ny = dx / l;
          if (nx * away.x + ny * away.y < 0 && ny < 0) { nx = -nx; ny = -ny; }
          if (ny < -0.2) { nx = -nx; ny = -ny; }
          const len = sw * (0.35 + 0.55 * t) * (k % 2 ? 0.9 : 1);
          const ang = Math.atan2(ny, nx) + side * (0.25 - t * 0.6);
          const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
          const g = ctx.createLinearGradient(x, y, ex, ey);
          g.addColorStop(0, 'rgba(250,248,240,0.95)'); g.addColorStop(1, 'rgba(205,215,235,0.85)');
          ctx.fillStyle = g; ctx.strokeStyle = 'rgba(120,130,160,0.5)'; ctx.lineWidth = env.dpr;
          const wdt = len * 0.16;
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(ang + 0.3) * len * 0.5 + Math.cos(ang + 1.57) * wdt, y + Math.sin(ang + 0.3) * len * 0.5 + Math.sin(ang + 1.57) * wdt, ex, ey);
          ctx.quadraticCurveTo(x + Math.cos(ang - 0.3) * len * 0.5 - Math.cos(ang + 1.57) * wdt, y + Math.sin(ang - 0.3) * len * 0.5 - Math.sin(ang + 1.57) * wdt, x, y);
          ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
        }
      }
    }
    for (const f of this.feathers) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.globalAlpha = clamp(1 - f.life / 3, 0, 1);
      ctx.fillStyle = 'rgba(245,245,250,0.95)'; ctx.beginPath(); ctx.ellipse(0, 0, 4 * env.dpr, 14 * env.dpr, 0, 0, 7); ctx.fill(); ctx.restore();
    }
  },
};

// ---------- Pinch Run ----------
// Heights are in box heights, positions in box widths. The jump peaks at about 0.34 box heights,
// while the tallest block is 0.12, so every block can be cleared with time to spare.
const RUN = { jumpV: 1.75, gravity: 4.5, minH: 0.06, maxH: 0.12, minW: 0.025, maxW: 0.04, x0: 0.15, x1: 0.19, speed0: 0.28, speedUp: 0.005, speedMax: 0.55, buffer: 0.18 };
const run = {
  id: 'pinchrun', label: 'Pinch Run', needs: {}, noPinchMove: true,
  hint: 'A runner game plays inside each box. Pinch thumb and index finger (or tap) to jump over the blocks.',
  g: { y: 0, vy: 0, obs: [], t: 0, score: 0, best: 0, over: false, speed: RUN.speed0, last: 0, next: 1.6, want: -1 }, wasPinch: false,
  reset() { Object.assign(this.g, { y: 0, vy: 0, obs: [], t: 0, score: 0, over: false, speed: RUN.speed0, next: 1.6, want: -1 }); },
  jump() { const g = this.g; if (g.over) { this.reset(); return; } g.want = g.t; },
  frame(env) {
    const g = this.g, dt = Math.min(0.05, (env.now - (g.last || env.now)) / 1000); g.last = env.now;
    const pinch = env.hands.some(h => h.pinch);
    if (pinch && !this.wasPinch) this.jump();
    this.wasPinch = pinch;
    if (env.tapped) this.jump();
    if (g.over) return;
    g.t += dt; g.speed = Math.min(RUN.speedMax, RUN.speed0 + g.t * RUN.speedUp);
    // a jump asked for just before landing still happens when the runner touches down
    if (g.y === 0 && g.want >= 0 && g.t - g.want <= RUN.buffer) { g.vy = RUN.jumpV; g.want = -1; }
    g.vy -= RUN.gravity * dt; g.y = Math.max(0, g.y + g.vy * dt); if (g.y === 0) g.vy = 0;
    g.next -= dt;
    if (g.next <= 0) { g.obs.push({ x: 1.05, h: RUN.minH + Math.random() * (RUN.maxH - RUN.minH), w: RUN.minW + Math.random() * (RUN.maxW - RUN.minW) }); g.next = 1.1 + Math.random() * 1.2; }
    for (const o of g.obs) o.x -= g.speed * dt;
    g.obs = g.obs.filter(o => o.x > -0.1);
    g.score += dt * 10;
    for (const o of g.obs) if (o.x < RUN.x1 && o.x + o.w > RUN.x0 && g.y < o.h - 0.01) { g.over = true; g.best = Math.max(g.best, Math.floor(g.score)); }
  },
  box(env, r) {
    const { ctx, dpr } = env, g = this.g;
    ctx.fillStyle = 'rgba(250,246,236,0.82)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    const ground = r.y + r.h * 0.8, X = u => r.x + u * r.w, H = v => v * r.h;
    ctx.strokeStyle = '#3a3226'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(r.x, ground); ctx.lineTo(r.x + r.w, ground); ctx.stroke();
    for (let i = 0; i < 12; i++) { const u = ((i / 12 - g.t * g.speed * 0.5) % 1 + 1) % 1; ctx.fillStyle = 'rgba(58,50,38,0.4)'; ctx.fillRect(X(u), ground + 6 * dpr, 6 * dpr, 2 * dpr); }
    ctx.fillStyle = '#e4572e';
    for (const o of g.obs) ctx.fillRect(X(o.x), ground - H(o.h), o.w * r.w, H(o.h));
    // runner: a small stick figure, a little taller than the tallest block
    const cx = X((RUN.x0 + RUN.x1) / 2), feet = ground - H(g.y), s = H(0.15), ph = g.over || g.y > 0 ? 0.6 : Math.sin(g.t * 14);
    ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = Math.max(2, s * 0.09); ctx.lineCap = 'round';
    const hip = { x: cx, y: feet - s * 0.5 }, neck = { x: cx + s * 0.05, y: feet - s * 0.95 };
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(neck.x, neck.y);
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(cx + ph * s * 0.25, feet);
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(cx - ph * s * 0.25, feet);
    ctx.moveTo(neck.x, neck.y + s * 0.1); ctx.lineTo(cx - ph * s * 0.3, neck.y + s * 0.4);
    ctx.moveTo(neck.x, neck.y + s * 0.1); ctx.lineTo(cx + ph * s * 0.3, neck.y + s * 0.4);
    ctx.stroke();
    ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.arc(neck.x, neck.y - s * 0.14, s * 0.14, 0, 7); ctx.fill();
    ctx.fillStyle = '#2b2b2b'; ctx.font = `600 ${16 * dpr}px Inter, system-ui, sans-serif`; ctx.textAlign = 'right';
    ctx.fillText(`${Math.floor(g.score)}${g.best ? `  best ${g.best}` : ''}`, r.x + r.w - 40 * dpr, r.y + 28 * dpr);
    if (g.over) { ctx.textAlign = 'center'; ctx.fillText('Pinch or tap to play again', r.x + r.w / 2, r.y + r.h * 0.4); }
    ctx.textAlign = 'left';
  },
};
export const RUN_TEST = { run, RUN };

// ---------- Hand Film ----------
const film = {
  id: 'handfilm', label: 'Hand Film', needs: {},
  hint: 'A film strip along the box keeps the last few seconds of your hand.',
  frames: [], lastGrab: 0,
  frame(env) {
    if (env.now - this.lastGrab < 140 || !env.hands.length) return;
    this.lastGrab = env.now;
    const h = env.hands[0], c = palm(h), s = handSize(h) * 1.6;
    const fr = document.createElement('canvas'); fr.width = fr.height = 128;
    const g = fr.getContext('2d'), sc = 128 / (s * 2);
    g.setTransform(sc, 0, 0, sc, -(c.x - s) * sc, -(c.y - s) * sc);
    env.drawVideo(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'color'; g.fillStyle = 'rgb(150,110,70)'; g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'source-over';
    this.frames.push({ c: fr, t: env.now });
    this.frames = this.frames.slice(-24);
  },
  box(env, r) {
    const { ctx, dpr } = env;
    const sh = Math.min(r.h * 0.3, 130 * dpr), y = r.y + r.h - sh, cell = sh * 0.78, gap = sh * 0.11;
    ctx.fillStyle = '#16110c'; ctx.fillRect(r.x, y, r.w, sh);
    const shift = ((env.now - this.lastGrab) / 140) * (cell + gap);
    let x = r.x + r.w - cell - gap + shift - (cell + gap);
    for (let i = this.frames.length - 1; i >= 0 && x > r.x - cell; i--, x -= cell + gap) {
      ctx.drawImage(this.frames[i].c, x, y + (sh - cell) / 2, cell, cell);
    }
    ctx.fillStyle = '#d8cfc0';
    const hole = sh * 0.06, step = hole * 3, off = (shift % step);
    for (let hx = r.x - step + off; hx < r.x + r.w; hx += step) { ctx.fillRect(hx, y + hole * 0.6, hole * 1.4, hole); ctx.fillRect(hx, y + sh - hole * 1.6, hole * 1.4, hole); }
  },
};

// ---------- Constellation ----------
// Your hands and body become stars joined by faint lines. Stars brighten and leave sparkles when they move fast,
// matching fingertips of your two hands link up as they come close, and touching fingertips gives a small burst.
const STAR_HAND = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
// body points from the pose tracker; 33 is a made-up neck point halfway between the shoulders
const STAR_BODY = [0, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 33];
const STAR_BODY_LINKS = [[7, 2], [2, 0], [0, 5], [5, 8], [9, 10], [0, 33], [33, 11], [33, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const TIPS = [4, 8, 12, 16, 20];
let starSprite = null;
function sprite() {
  if (starSprite) return starSprite;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(235,242,255,0.95)');
  gr.addColorStop(0.35, 'rgba(150,185,255,0.35)'); gr.addColorStop(1, 'rgba(90,120,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (starSprite = c);
}
const stars = {
  id: 'stars', label: 'Constellation', needs: { pose: true },
  hint: 'Your hands and body turn into stars. Move quickly to make them sparkle, and bring your fingertips together to link your hands.',
  groups: new Map(), sparks: [], skies: new Map(), near: new Map(), last: 0,
  targets(env) {
    const out = new Map();
    for (const h of env.hands) out.set('h:' + h.label, { pts: h.pts.map(p => ({ x: p.x, y: p.y, on: true })), size: handSize(h), hand: true });
    const P = env.pose;
    if (P && P[11].v > 0.5 && P[12].v > 0.5) {
      const pts = P.map(p => ({ x: p.x, y: p.y, on: p.v > 0.5 }));
      pts[33] = { x: (P[11].x + P[12].x) / 2, y: (P[11].y + P[12].y) / 2, on: true };
      // with hands tracked, the pose wrists still anchor the arms, the hands draw themselves
      out.set('body', { pts, size: dist(P[11], P[12]) * 0.6, hand: false });
    }
    return out;
  },
  frame(env) {
    const dt = clamp((env.now - (this.last || env.now)) / 1000, 0, 0.1); this.last = env.now;
    const k = 1 - Math.exp(-dt / 0.045); // follow the tracker smoothly between camera frames
    const tg = this.targets(env);
    for (const [key, t] of tg) {
      let g = this.groups.get(key);
      if (!g || g.a < 0.05 || g.pts.length !== t.pts.length) {
        g = { pts: t.pts.map(p => ({ ...p, sp: 0 })), a: g?.a || 0, size: t.size, hand: t.hand };
        this.groups.set(key, g);
      }
      g.size = t.size; g.live = true;
      t.pts.forEach((p, i) => {
        const d = g.pts[i]; if (!p) return;
        const nx = d.x + (p.x - d.x) * k, ny = d.y + (p.y - d.y) * k;
        const v = dt > 0 ? Math.hypot(nx - d.x, ny - d.y) / dt / (t.size || 1) : 0; // hand lengths per second
        d.sp += (v - d.sp) * Math.min(1, dt / 0.08); d.x = nx; d.y = ny; d.on = p.on;
      });
    }
    for (const [key, g] of this.groups) {
      if (!tg.has(key)) g.live = false;
      g.a += ((g.live ? 1 : 0) - g.a) * (1 - Math.exp(-dt / 0.12));
      if (!g.live && g.a < 0.01) this.groups.delete(key);
    }
    if (env.reduced) { this.sparks.length = 0; return; }
    // sparkles from fast fingertips and wrists
    for (const g of this.groups.values()) {
      if (!g.live) continue;
      for (const i of g.hand ? TIPS : [15, 16]) {
        const p = g.pts[i]; if (!p?.on) continue;
        const s = clamp((p.sp - 1.5) / 6, 0, 1), n = s * dt * 90;
        for (let j = 0; j < Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); j++)
          this.sparks.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 40 * env.dpr, vy: (Math.random() - 0.5) * 40 * env.dpr - 10 * env.dpr,
            life: 0, max: 0.6 + Math.random() * 0.7, r: (0.6 + Math.random() * 1.2) * env.dpr, warm: Math.random() < 0.35 });
      }
    }
    // fingertips of the two hands touching: a small burst, once per touch
    const L = this.groups.get('h:Left'), R = this.groups.get('h:Right');
    if (L?.live && R?.live) for (const i of TIPS) {
      const d = dist(L.pts[i], R.pts[i]) / ((L.size + R.size) / 2), was = this.near.get(i) || false;
      const now = was ? d < 0.5 : d < 0.3; this.near.set(i, now);
      if (now && !was) { const c = mid(L.pts[i], R.pts[i]);
        for (let j = 0; j < 18; j++) { const a = j / 18 * Math.PI * 2, sp = (60 + Math.random() * 80) * env.dpr;
          this.sparks.push({ x: c.x, y: c.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.7 + Math.random() * 0.4, r: (0.8 + Math.random()) * env.dpr, warm: j % 3 === 0 }); } }
    } else this.near.clear();
    for (const s of this.sparks) { s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - dt * 2; s.vy *= 1 - dt * 2; }
    this.sparks = this.sparks.filter(s => s.life < s.max).slice(-400);
  },
  sky(w, r) {
    let s = this.skies.get(w.id);
    if (!s) {
      const rand = rng(1 + (String(w.id).split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100000));
      s = Array.from({ length: 140 }, () => ({ x: rand(), y: rand(), r: 0.3 + rand() ** 3 * 1.4, ph: rand() * 6.28, f: 0.6 + rand() * 1.8, b: 0.25 + rand() * 0.5 }));
      this.skies.set(w.id, s);
    }
    return s;
  },
  box(env, r, w) {
    const { ctx, dpr, now } = env, t = now / 1000, spr = sprite(), tw = env.reduced ? 0 : 1, A = ctx.globalAlpha; // A: the box's own fade
    // night sky over the camera picture, with the picture still faintly visible
    const bg = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    bg.addColorStop(0, 'rgba(4,6,22,0.9)'); bg.addColorStop(1, 'rgba(14,10,38,0.86)');
    ctx.fillStyle = bg; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const area = r.w * r.h / (dpr * dpr), sky = this.sky(w, r), count = clamp(Math.round(area / 2500), 20, sky.length);
    for (let i = 0; i < count; i++) {
      const s = sky[i], b = s.b * (1 - tw * 0.45 + tw * 0.45 * Math.sin(t * s.f + s.ph)), sz = s.r * 6 * dpr;
      ctx.globalAlpha = A * (b); ctx.drawImage(spr, r.x + s.x * r.w - sz / 2, r.y + s.y * r.h - sz / 2, sz, sz);
    }
    // lines first, stars on top
    ctx.lineCap = 'round';
    for (const [key, g] of this.groups) {
      const pts = g.pts, links = g.hand ? STAR_HAND : STAR_BODY_LINKS;
      ctx.lineWidth = (g.hand ? 1.2 : 1) * dpr;
      for (const [a, b] of links) {
        const p = pts[a], q = pts[b]; if (!p?.on || !q?.on) continue;
        const e = clamp(((p.sp + q.sp) / 2) / 6, 0, 1);
        ctx.globalAlpha = A * (g.a * (0.28 + 0.4 * e)); ctx.strokeStyle = 'rgb(165,195,255)';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    }
    // matching fingertips of the two hands link up as they come close
    const L = this.groups.get('h:Left'), R = this.groups.get('h:Right');
    if (L && R) {
      const sz = (L.size + R.size) / 2;
      for (const i of TIPS) {
        const p = L.pts[i], q = R.pts[i], d = dist(p, q) / sz; if (d > 4) continue;
        const a = Math.pow(1 - d / 4, 1.5) * Math.min(L.a, R.a);
        ctx.globalAlpha = A * (a * 0.85); ctx.strokeStyle = 'rgb(255,226,170)'; ctx.lineWidth = (0.8 + a * 1.6) * dpr;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
    }
    for (const [key, g] of this.groups) {
      g.pts.forEach((p, i) => {
        if (!p?.on || (g.hand ? i > 20 : !STAR_BODY.includes(i))) return;
        const tip = g.hand ? TIPS.includes(i) : (i === 15 || i === 16 || i === 0);
        const e = clamp(p.sp / 6, 0, 1), base = (tip ? 5 : g.hand ? 3.2 : 3.6) * dpr;
        const tws = 1 - tw * 0.15 + tw * 0.15 * Math.sin(t * (2 + (i % 5)) + i * 1.7);
        const sz = base * (1 + 1.3 * e) * tws * 4;
        ctx.globalAlpha = A * (g.a * clamp(0.75 + 0.25 * e, 0, 1));
        ctx.drawImage(spr, p.x - sz / 2, p.y - sz / 2, sz, sz);
        if (tip && tw) { // four-point glint on fingertips, longer when moving
          const len = (5 + 14 * e) * dpr * tws;
          ctx.globalAlpha = A * (g.a * (0.35 + 0.5 * e)); ctx.strokeStyle = 'rgb(225,235,255)'; ctx.lineWidth = 0.8 * dpr;
          ctx.beginPath(); ctx.moveTo(p.x - len, p.y); ctx.lineTo(p.x + len, p.y); ctx.moveTo(p.x, p.y - len); ctx.lineTo(p.x, p.y + len); ctx.stroke();
        }
      });
    }
    for (const s of this.sparks) {
      const a = 1 - s.life / s.max, sz = s.r * 7;
      ctx.globalAlpha = A * (a * 0.9);
      if (s.warm) { ctx.fillStyle = 'rgb(255,220,150)'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
      else ctx.drawImage(spr, s.x - sz / 2, s.y - sz / 2, sz, sz);
    }
    ctx.restore();
  },
};
export const STARS_TEST = { stars };

// ---------- Wall ----------
const wall = {
  id: 'wall', label: 'Wall', needs: {},
  hint: 'Each box holds a brick wall. Push through it with your hands to knock bricks out.',
  walls: new Map(), last: 0, vel: null,
  build(r) {
    const rows = clamp(Math.round(r.h / 42), 4, 14), bh = r.h / rows, bw = bh * 2.1, bricks = [];
    for (let j = 0; j < rows; j++) for (let x = (j % 2 ? -bw / 2 : 0); x < r.w; x += bw) {
      const x0 = Math.max(0, x), x1 = Math.min(r.w, x + bw); if (x1 - x0 < 4) continue;
      bricks.push({ x: (x0 + x1) / 2 / r.w, y: (j + 0.5) / rows, w: (x1 - x0) / r.w, h: 1 / rows, free: false, vx: 0, vy: 0, a: 0, va: 0, shade: Math.random() });
    }
    return { bricks, built: performance.now(), empty: 0 };
  },
  frame(env) { this.vel = handVel(env); this.dt = Math.min(0.05, (env.now - (this.last || env.now)) / 1000); this.last = env.now; },
  box(env, r, w) {
    const { ctx, dpr } = env, dt = this.dt || 0.016;
    let st = this.walls.get(w.id);
    if (!st) { st = this.build(r); this.walls.set(w.id, st); }
    const pts = [];
    for (const h of env.hands) { const v = this.vel.get(h.label) || { x: 0, y: 0 }; for (const k of [0, 4, 8, 12, 16, 20, 9]) pts.push({ ...h.pts[k], vx: v.x, vy: v.y }); }
    if (env.pose) for (const k of [15, 16, 13, 14]) if (env.pose[k].v > 0.6) pts.push({ ...env.pose[k], vx: 0, vy: 0 });
    let standing = 0;
    for (const b of st.bricks) {
      const bx = r.x + b.x * r.w, by = r.y + b.y * r.h, hw = b.w * r.w / 2, hh = b.h * r.h / 2;
      if (!b.free) {
        standing++;
        for (const p of pts) if (Math.abs(p.x - bx) < hw && Math.abs(p.y - by) < hh) {
          b.free = true; b.vx = (p.vx || 0) * 0.6 / r.w + (Math.random() - 0.5) * 0.4; b.vy = (p.vy || 0) * 0.6 / r.h - 0.3; b.va = (Math.random() - 0.5) * 8; break;
        }
      } else {
        b.vy += 2.2 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      }
    }
    st.bricks = st.bricks.filter(b => b.y < 1.4);
    if (standing === 0) { st.empty += dt; if (st.empty > 1.5) this.walls.set(w.id, this.build(r)); }
    const grow = clamp((env.now - st.built) / 400, 0, 1);
    for (const b of st.bricks) {
      const bx = r.x + b.x * r.w, by = r.y + b.y * r.h, bw = b.w * r.w - 3 * dpr, bh = b.h * r.h - 3 * dpr;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(b.a); if (!b.free) ctx.globalAlpha = grow;
      ctx.fillStyle = `hsl(${12 + b.shade * 10},${48 + b.shade * 12}%,${36 + b.shade * 10}%)`;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(-bw / 2, -bh / 2, bw, bh * 0.25);
      ctx.restore();
    }
  },
};

export const MODES2 = [harp, stars, armFlap, run, film, wall];
