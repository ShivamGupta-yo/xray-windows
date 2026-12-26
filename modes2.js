// Second batch of modes: Harp, Drums, Arm Flap, Pinch Run, Hand Film, Wall.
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

// ---------- Drums ----------
// Six pads in the box. A fingertip that comes down onto a pad (or stops sharply on it) plays it.
// Every sound is made in the browser with Web Audio; no recorded samples are used.
let noiseBuf = null;
function noise() {
  if (!noiseBuf) { noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const n = audio.createBufferSource(); n.buffer = noiseBuf; return n;
}
function env(g, t, peak, decay) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + decay); }
function noiseHit(t, v, type, freq, q, decay, peak) {
  const n = noise(), f = audio.createBiquadFilter(), g = audio.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  n.connect(f); f.connect(g); g.connect(audio.destination); env(g, t, peak * v, decay);
  n.start(t, Math.random() * 0.5); n.stop(t + decay + 0.05);
}
function toneHit(t, v, f0, f1, decay, peak, type = 'sine') {
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.6);
  o.connect(g); g.connect(audio.destination); env(g, t, peak * v, decay);
  o.start(t); o.stop(t + decay + 0.05);
}
const SOUNDS = {
  kick: (t, v) => { toneHit(t, v, 150, 42, 0.45, 1.0); noiseHit(t, v, 'lowpass', 1200, 0.7, 0.02, 0.25); },
  snare: (t, v) => { noiseHit(t, v, 'highpass', 1400, 0.7, 0.2, 0.55); toneHit(t, v, 220, 160, 0.12, 0.35, 'triangle'); },
  hihat: (t, v) => noiseHit(t, v, 'highpass', 7500, 0.7, 0.06, 0.4),
  crash: (t, v) => { noiseHit(t, v, 'highpass', 4500, 0.5, 1.4, 0.35); noiseHit(t, v, 'bandpass', 9000, 0.8, 0.9, 0.2); },
  ride: (t, v) => { noiseHit(t, v, 'bandpass', 6000, 2, 0.7, 0.18); toneHit(t, v, 3100, 2900, 0.6, 0.06); },
  tom: (t, v) => toneHit(t, v, 190, 110, 0.35, 0.8),
};
function playDrum(id, v) {
  if (!audio || audio.state !== 'running') return;
  try { SOUNDS[id](audio.currentTime + 0.005, clamp(v, 0.25, 1)); } catch (e) { console.error(e); }
}
// pad layout in box fractions: x, y, radius (as a fraction of the box's smaller side)
const PADS = [
  { id: 'crash', label: 'Crash', x: 0.17, y: 0.3, r: 0.17, hue: 45 },
  { id: 'tom', label: 'Tom', x: 0.5, y: 0.26, r: 0.14, hue: 200 },
  { id: 'ride', label: 'Ride', x: 0.83, y: 0.3, r: 0.17, hue: 40 },
  { id: 'hihat', label: 'Hi-hat', x: 0.18, y: 0.72, r: 0.15, hue: 50 },
  { id: 'snare', label: 'Snare', x: 0.5, y: 0.72, r: 0.16, hue: 0 },
  { id: 'kick', label: 'Kick', x: 0.82, y: 0.72, r: 0.17, hue: 270 },
];
const drums = {
  id: 'drums', label: 'Drums', needs: {}, noPinchMove: true, taps: true,
  hint: 'Strike the pads with a quick downward flick of your fingertips, or tap them. Turn your sound on.',
  tips: new Map(), lit: new Map(), cool: new Map(), seenFrame: new Map(), hits: 0,
  padsIn(r) {
    const m = Math.min(r.w, r.h);
    return PADS.map(p => ({ ...p, cx: r.x + p.x * r.w, cy: r.y + p.y * r.h, rx: p.r * m * 1.25, ry: p.r * m * 0.8 }));
  },
  inside(p, pt) { return ((pt.x - p.cx) / p.rx) ** 2 + ((pt.y - p.cy) / p.ry) ** 2 <= 1; },
  strike(w, p, v, now) { this.lit.set(w.id + p.id, { t: now, v }); this.hits++; playDrum(p.id, v); },
  box(env, r, w) {
    const { ctx, dpr, now } = env, pads = this.padsIn(r);
    // fingertips: index and middle tips of each hand. Only look for hits when the tracker has a new frame:
    // the screen redraws more often than the camera, and a repeated position would look like a sudden stop.
    const fresh = this.seenFrame.get(w.id) !== env.handFrame;
    this.seenFrame.set(w.id, env.handFrame);
    if (fresh) for (const h of env.hands) {
      const size = handSize(h);
      for (const k of [8, 12]) {
        const key = `${w.id}:${h.label}:${k}`, p = h.pts[k], q = this.tips.get(key);
        // armed: this fingertip may play a pad. It disarms after a hit and re-arms when it moves up or leaves the pads,
        // so one downward stroke plays once however slow the camera is.
        const cur = { x: p.x, y: p.y, t: now, vy: 0, pad: null, armed: q ? q.armed : true };
        // a jump of more than a few hand lengths in one frame is the tracker losing and re-finding the hand, not a strike
        if (q && (Math.hypot(p.x - q.x, p.y - q.y) / size > 4 || now - q.t > 700)) { this.tips.set(key, { ...cur, armed: true }); continue; }
        if (q) {
          const dt = Math.max(0.016, (now - q.t) / 1000);
          cur.vy = (p.y - q.y) / dt / size; // hand lengths per second, positive = moving down
          let pad = pads.find(pd => this.inside(pd, p));
          cur.pad = pad?.id || null;
          // a fast flick can pass through a pad between two camera frames: look along the path too
          let passed = false;
          if (!pad && cur.vy > 2.2) {
            pad = pads.find(pd => !this.inside(pd, q) && [0.25, 0.5, 0.75].some(t => this.inside(pd, { x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t })));
            passed = !!pad;
          }
          const ck = `${w.id}:${h.label}:${pad?.id}`;
          if (cur.vy < -0.8 || (!cur.pad && !passed)) cur.armed = true;
          if (pad && cur.armed && now - (this.cool.get(ck) || 0) > 140) {
            // a hit: coming down into the pad fast, or a fast downward move that suddenly stops on the pad
            const entering = (passed || q.pad !== pad.id) && cur.vy > 2.2;
            const stopping = q.pad === pad.id && q.vy > 3.0 && cur.vy < q.vy * 0.35;
            if ((entering || stopping) && this.debug) this.debug.push({ key, pad: pad.id, entering, stopping, passed, vy: +cur.vy.toFixed(1), qvy: +q.vy.toFixed(1), dt: Math.round(now - q.t), t: Math.round(now) });
            if (entering || stopping) {
              const v = clamp((entering ? cur.vy : q.vy) / 9, 0.3, 1);
              this.strike(w, pad, v, now); this.cool.set(ck, now); cur.armed = false;
              // the other fingertip of the same hand is part of the same strike
              for (const k2 of [8, 12]) { const o = this.tips.get(`${w.id}:${h.label}:${k2}`); if (o) o.armed = false; }
            }
          }
        }
        this.tips.set(key, cur);
      }
    }
    if (env.tapAt) { const pad = pads.find(pd => this.inside(pd, env.tapAt)); if (pad) this.strike(w, pad, 0.8, now); }
    ctx.fillStyle = 'rgba(8,6,14,0.5)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    for (const p of pads) {
      const l = this.lit.get(w.id + p.id), age = l ? (now - l.t) / 1000 : 9, glow = clamp(1 - age / 0.25, 0, 1) * (l?.v ?? 0);
      const cym = p.id === 'crash' || p.id === 'ride' || p.id === 'hihat';
      ctx.save();
      ctx.beginPath(); ctx.ellipse(p.cx, p.cy, p.rx, p.ry, 0, 0, 7);
      const g = ctx.createRadialGradient(p.cx, p.cy - p.ry * 0.3, 2, p.cx, p.cy, p.rx);
      if (cym) { g.addColorStop(0, `hsla(${p.hue},70%,${70 + glow * 25}%,${0.55 + glow * 0.35})`); g.addColorStop(1, `hsla(${p.hue},55%,${38 + glow * 30}%,${0.45 + glow * 0.35})`); }
      else { g.addColorStop(0, `rgba(245,242,235,${0.5 + glow * 0.4})`); g.addColorStop(1, `hsla(${p.hue},10%,${62 + glow * 30}%,${0.45 + glow * 0.4})`); }
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = (cym ? 1.5 : 5) * dpr; ctx.strokeStyle = cym ? `hsla(${p.hue},60%,30%,0.9)` : `hsla(${p.hue},65%,${40 + glow * 30}%,0.95)`;
      ctx.stroke();
      if (glow > 0 && !env.reduced) {
        ctx.lineWidth = 2 * dpr; ctx.strokeStyle = `rgba(255,255,255,${glow})`;
        ctx.beginPath(); ctx.ellipse(p.cx, p.cy, p.rx * (1 + (1 - glow) * 0.15), p.ry * (1 + (1 - glow) * 0.15), 0, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4 * dpr; ctx.font = `600 ${Math.max(12, p.ry * 0.28)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.label, p.cx, p.cy);
      ctx.restore();
    }
    // stick tips
    for (const h of env.hands) for (const k of [8, 12]) {
      const p = h.pts[k]; ctx.fillStyle = 'rgba(255,240,210,0.95)'; ctx.beginPath(); ctx.arc(p.x, p.y, 5 * dpr, 0, 7); ctx.fill();
    }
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

export const MODES2 = [harp, drums, armFlap, run, film, wall];
export const DRUM_TEST = { drums, PADS, audioState: () => audio?.state || 'none' };
