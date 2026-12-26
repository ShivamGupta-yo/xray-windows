// Second batch of modes: Moon, Lilies, Harp, Arm Flap, Pinch Run, Hand Film, Kendama, Wall.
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

// ---------- Moon ----------
let moonTex = null;
function makeMoon() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(108, 100, 10, 128, 128, 126);
  gr.addColorStop(0, '#fffbe8'); gr.addColorStop(0.7, '#e9e1c6'); gr.addColorStop(1, '#bdb39a');
  g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
  const r = rng(5);
  g.save(); g.beginPath(); g.arc(128, 128, 124, 0, 7); g.clip();
  for (let i = 0; i < 26; i++) {
    const x = 20 + r() * 216, y = 20 + r() * 216, s = 4 + r() * (i < 5 ? 34 : 14);
    g.fillStyle = `rgba(120,110,90,${0.12 + r() * 0.18})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,250,230,0.25)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x - 1, y - 1, s, 3.6, 5.6); g.stroke();
  }
  // the shadowed side
  const sh = g.createLinearGradient(40, 0, 256, 0);
  sh.addColorStop(0, 'rgba(10,12,30,0)'); sh.addColorStop(0.75, 'rgba(10,12,30,0.15)'); sh.addColorStop(1, 'rgba(10,12,30,0.55)');
  g.fillStyle = sh; g.fillRect(0, 0, 256, 256);
  g.restore();
  return c;
}
const moon = {
  id: 'moon', label: 'Moon', needs: {},
  hint: 'Hold a moon between your thumb and index finger. Open them wider to make it bigger.',
  stars: null,
  box(env, r) {
    const { ctx } = env;
    if (!moonTex) moonTex = makeMoon();
    ctx.fillStyle = 'rgba(6,10,30,0.5)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    if (!this.stars) { const q = rng(9); this.stars = Array.from({ length: 120 }, () => [q(), q(), q()]); }
    ctx.fillStyle = 'white';
    for (const [x, y, s] of this.stars) { ctx.globalAlpha = 0.25 + 0.5 * s * (0.6 + 0.4 * Math.sin(env.now / 600 + s * 20)); ctx.fillRect(r.x + x * r.w, r.y + y * r.h, 1.5 * env.dpr, 1.5 * env.dpr); }
    ctx.globalAlpha = 1;
    for (const h of env.hands) {
      const a = h.pts[4], b = h.pts[8], c = mid(a, b), rad = Math.max(dist(a, b) / 2, handSize(h) * 0.12);
      const glow = ctx.createRadialGradient(c.x, c.y, rad * 0.8, c.x, c.y, rad * 2.2);
      glow.addColorStop(0, 'rgba(255,245,210,0.45)'); glow.addColorStop(1, 'rgba(255,245,210,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c.x, c.y, rad * 2.2, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x) * 0.3);
      ctx.drawImage(moonTex, -rad, -rad, rad * 2, rad * 2); ctx.restore();
    }
  },
};

// ---------- Lilies ----------
function lily(ctx, x, y, size, open, rot, hue) {
  if (open <= 0.02) return;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const L = size * open;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate((i / 3) * Math.PI * 2 + layer * Math.PI / 3);
      const g = ctx.createLinearGradient(0, 0, 0, -L);
      g.addColorStop(0, `hsla(${hue},80%,${layer ? 70 : 62}%,0.95)`); g.addColorStop(1, `hsla(${hue + 10},90%,96%,0.95)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.bezierCurveTo(L * 0.35, -L * 0.25, L * 0.28, -L * 0.8, 0, -L);
      ctx.bezierCurveTo(-L * 0.28, -L * 0.8, -L * 0.35, -L * 0.25, 0, 0);
      ctx.fill();
      ctx.strokeStyle = `hsla(${hue},60%,45%,0.35)`; ctx.lineWidth = Math.max(1, L * 0.02);
      ctx.beginPath(); ctx.moveTo(0, -L * 0.1); ctx.lineTo(0, -L * 0.8); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.strokeStyle = 'rgba(120,90,30,0.9)'; ctx.lineWidth = Math.max(1, L * 0.025);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.3, ex = Math.cos(a) * L * 0.45, ey = Math.sin(a) * L * 0.45;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = '#c0661f'; ctx.beginPath(); ctx.ellipse(ex, ey, L * 0.06, L * 0.03, a, 0, 7); ctx.fill();
  }
  ctx.restore();
}
const lilies = {
  id: 'lilies', label: 'Lilies', needs: {},
  hint: 'Open your hand and lilies bloom from your fingertips. Close it and the petals fall.',
  bloom: new Map(), petals: [], last: 0,
  frame(env) {
    const dt = Math.min(0.05, (env.now - (this.last || env.now)) / 1000); this.last = env.now;
    for (const h of env.hands) {
      const s = handSize(h), tips = [4, 8, 12, 16, 20], base = [2, 5, 9, 13, 17];
      tips.forEach((t, i) => {
        const key = h.label + t, ext = dist(h.pts[t], h.pts[0]) / s;
        const want = ext > (i === 0 ? 0.95 : 1.35) ? 1 : 0;
        const b = this.bloom.get(key) ?? 0;
        const nb = clamp(b + (want - b) * dt * 4, 0, 1);
        if (b > 0.6 && nb < b && Math.random() < 0.3) this.petals.push({ x: h.pts[t].x, y: h.pts[t].y, vx: (Math.random() - 0.5) * 60, vy: 0, a: Math.random() * 6, s: s * 0.12, life: 0, hue: 330 + i * 8 });
        this.bloom.set(key, nb);
      });
    }
    for (const p of this.petals) { p.life += dt; p.vy += 120 * dt * env.dpr; p.x += (p.vx + Math.sin(p.life * 3 + p.a) * 40) * dt * env.dpr; p.y += p.vy * dt * 0.4; p.a += dt * 2; }
    this.petals = this.petals.filter(p => p.life < 4).slice(-200);
  },
  box(env) {
    const { ctx } = env;
    for (const h of env.hands) {
      const s = handSize(h);
      [4, 8, 12, 16, 20].forEach((t, i) => {
        const b = this.bloom.get(h.label + t) ?? 0, dir = Math.atan2(h.pts[t].y - h.pts[t - 1].y, h.pts[t].x - h.pts[t - 1].x) + Math.PI / 2;
        lily(ctx, h.pts[t].x, h.pts[t].y, s * 0.42, b * (0.9 + 0.1 * Math.sin(env.now / 400 + i)), dir, 330 + i * 8);
      });
    }
    for (const p of this.petals) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = clamp(1 - p.life / 4, 0, 1);
      ctx.fillStyle = `hsl(${p.hue},80%,82%)`; ctx.beginPath(); ctx.ellipse(0, 0, p.s * 0.35, p.s, 0, 0, 7); ctx.fill(); ctx.restore();
    }
  },
};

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

// ---------- Kendama ----------
const kendama = {
  id: 'kendama', label: 'Kendama', needs: {},
  hint: 'A cup and ball hang from your hand. Swing the ball up and catch it in the cup.',
  ball: null, caught: false, score: 0, last: 0, flash: 0,
  frame(env) {
    const h = env.hands[0]; const dt = Math.min(0.033, (env.now - (this.last || env.now)) / 1000); this.last = env.now;
    const vel = handVel(env);
    if (!h) { this.ball = null; return; }
    const s = handSize(h), c = palm(h), up = { x: h.pts[9].x - h.pts[0].x, y: h.pts[9].y - h.pts[0].y }, ul = Math.hypot(up.x, up.y) || 1;
    const cup = { x: c.x + up.x / ul * s * 0.9, y: c.y + up.y / ul * s * 0.9, r: s * 0.32 };
    this.cup = cup; this.s = s;
    const L = s * 1.8, g = 2600 * env.dpr * (s / (120 * env.dpr));
    if (!this.ball) this.ball = { x: cup.x, y: cup.y + L, px: cup.x, py: cup.y + L };
    const b = this.ball;
    if (this.caught) {
      const v = vel.get(h.label);
      if (v && v.y < -1800 * env.dpr) { this.caught = false; b.px = cup.x - v.x * dt * 0.6; b.py = cup.y - v.y * dt * 0.6; }
      else { b.x = b.px = cup.x; b.y = b.py = cup.y - cup.r * 0.6; return; }
    }
    // verlet step with gravity, then keep the string length
    const vx = (b.x - b.px) * 0.995, vy = (b.y - b.py) * 0.995;
    b.px = b.x; b.py = b.y; b.x += vx; b.y += vy + g * dt * dt;
    const anchor = { x: cup.x, y: cup.y + cup.r * 0.4 }, dx = b.x - anchor.x, dy = b.y - anchor.y, d = Math.hypot(dx, dy);
    if (d > L) { b.x = anchor.x + dx / d * L; b.y = anchor.y + dy / d * L; }
    // caught: falling ball reaches the cup's opening
    if (b.y - b.py > 0 && Math.abs(b.x - cup.x) < cup.r * 0.8 && Math.abs(b.y - (cup.y - cup.r * 0.6)) < cup.r * 0.5) { this.caught = true; this.score++; this.flash = env.now; }
  },
  box(env, r) {
    const { ctx, dpr } = env;
    if (this.cup && this.ball) {
      const c = this.cup, b = this.ball, s = this.s;
      ctx.strokeStyle = 'rgba(240,235,220,0.9)'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.moveTo(c.x, c.y + c.r * 0.4); ctx.quadraticCurveTo((c.x + b.x) / 2, Math.max(c.y, b.y) + s * 0.2, b.x, b.y); ctx.stroke();
      // cup
      const g = ctx.createLinearGradient(c.x - c.r, 0, c.x + c.r, 0);
      g.addColorStop(0, '#7a4a22'); g.addColorStop(0.5, '#c58b4e'); g.addColorStop(1, '#6b3d1a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(c.x - c.r, c.y - c.r * 0.6); ctx.quadraticCurveTo(c.x - c.r * 0.9, c.y + c.r * 0.5, c.x - c.r * 0.25, c.y + c.r * 0.6);
      ctx.lineTo(c.x - c.r * 0.18, c.y + c.r * 1.6); ctx.lineTo(c.x + c.r * 0.18, c.y + c.r * 1.6); ctx.lineTo(c.x + c.r * 0.25, c.y + c.r * 0.6);
      ctx.quadraticCurveTo(c.x + c.r * 0.9, c.y + c.r * 0.5, c.x + c.r, c.y - c.r * 0.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2010'; ctx.beginPath(); ctx.ellipse(c.x, c.y - c.r * 0.6, c.r, c.r * 0.25, 0, 0, 7); ctx.fill();
      // ball
      const br = c.r * 0.75, bg = ctx.createRadialGradient(b.x - br * 0.35, b.y - br * 0.35, br * 0.1, b.x, b.y, br);
      bg.addColorStop(0, '#ff8f7a'); bg.addColorStop(1, '#b3121f');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(b.x, b.y, br, 0, 7); ctx.fill();
      const f = clamp(1 - (env.now - this.flash) / 500, 0, 1);
      if (f > 0) { ctx.strokeStyle = `rgba(255,230,120,${f})`; ctx.lineWidth = 3 * dpr; ctx.beginPath(); ctx.arc(c.x, c.y - c.r * 0.6, c.r * (1.2 + (1 - f)), 0, 7); ctx.stroke(); }
    }
    ctx.fillStyle = 'white'; ctx.font = `600 ${16 * dpr}px Inter, system-ui, sans-serif`;
    ctx.fillText(`Catches ${this.score}`, r.x + 12 * dpr, r.y + r.h - 14 * dpr);
  },
};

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

export const MODES2 = [moon, lilies, harp, armFlap, run, film, kendama, wall];
