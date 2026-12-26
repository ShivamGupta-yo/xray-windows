// Modes other than X-ray. Each mode draws inside the boxes the person draws.
// env: { ctx, W, H, dpr, now, face, hands, pose, seg, video helpers } (see app.js)
import { FaceLandmarker } from './vendor/vision_bundle.mjs';

const TESS = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
const FACE_LINES = [FaceLandmarker.FACE_LANDMARKS_LIPS, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
  FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL];
const HAND_LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const POSE_LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32], [15, 17], [15, 19], [15, 21], [16, 18], [16, 20], [16, 22]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function lines(ctx, pts, links) {
  ctx.beginPath();
  for (const [a, b] of links) { const p = pts[a], q = pts[b]; if (!p || !q) continue; ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
  ctx.stroke();
}
const edges = conns => conns.map(c => [c.start, c.end]);

// ---------- Frame: the box is a clear window, the rest of the view is dimmed ----------
const frame = {
  id: 'frame', label: 'Frame', needs: {},
  hint: 'Everything outside your boxes is dimmed. Draw boxes to frame what you want to show.',
  before(env, rects) {
    const { ctx, W, H } = env;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H);
    for (const r of rects) ctx.rect(r.x + r.w, r.y, -r.w, r.h); // holes
    ctx.fillStyle = `rgba(5,3,12,${0.7 * env.fade})`; ctx.fill('evenodd');
    ctx.restore();
  },
  box() {},
};

// ---------- Tracking: shows what the trackers see ----------
const tracking = {
  id: 'boxes', label: 'Tracking', needs: { face: true, hands: true, pose: true },
  hint: 'Inside a box you see the points the trackers follow: face, hands and body.',
  box(env) {
    const { ctx, dpr } = env;
    ctx.fillStyle = 'rgba(4,10,20,0.45)'; ctx.fillRect(0, 0, env.W, env.H);
    ctx.lineWidth = 1.2 * dpr;
    if (env.pose) {
      ctx.strokeStyle = 'rgba(120,220,255,0.8)';
      lines(ctx, env.pose.map(p => (p.v > 0.45 ? p : null)), POSE_LINKS);
      ctx.fillStyle = 'rgba(200,245,255,0.95)';
      env.pose.forEach(p => { if (p.v > 0.45) ctx.fillRect(p.x - 2.5 * dpr, p.y - 2.5 * dpr, 5 * dpr, 5 * dpr); });
    }
    for (const h of env.hands) {
      ctx.strokeStyle = 'rgba(255,210,120,0.9)'; lines(ctx, h.pts, HAND_LINKS);
      ctx.fillStyle = 'white'; h.pts.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 2.2 * dpr, 0, 7); ctx.fill(); });
    }
    for (const fc of env.face) {
      ctx.fillStyle = 'rgba(180,255,200,0.85)';
      for (const p of fc.pts) ctx.fillRect(p.x - 0.8 * dpr, p.y - 0.8 * dpr, 1.6 * dpr, 1.6 * dpr);
    }
  },
};

// ---------- Face: a glowing wire mesh over the face ----------
const faceMesh = {
  id: 'face', label: 'Face', needs: { face: true },
  hint: 'Your face becomes a wire mesh inside the boxes. Try opening your mouth and turning your head.',
  box(env) {
    const { ctx, dpr } = env;
    ctx.fillStyle = 'rgba(2,8,14,0.55)'; ctx.fillRect(0, 0, env.W, env.H);
    for (const fc of env.face) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 0.7 * dpr; ctx.strokeStyle = 'rgba(90,220,255,0.35)';
      lines(ctx, fc.pts, edges(TESS));
      ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = 'rgba(160,240,255,0.9)';
      ctx.shadowColor = 'rgba(80,200,255,0.9)'; ctx.shadowBlur = 8 * dpr;
      for (const set of FACE_LINES) lines(ctx, fc.pts, edges(set));
      ctx.restore();
    }
  },
};

// ---------- Smoke: smoke drifts up from your fingertips and from your open mouth ----------
const smoke = {
  id: 'smoke', label: 'Smoke', needs: { face: true, hands: true },
  hint: 'Smoke rises from your fingertips. Open your mouth to breathe it out.',
  parts: [], last: 0, sprite: null,
  frame(env) {
    if (!this.sprite) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(235,235,245,0.55)'); gr.addColorStop(0.5, 'rgba(210,210,225,0.22)'); gr.addColorStop(1, 'rgba(200,200,220,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); this.sprite = c;
    }
    const dt = Math.min(0.05, (env.now - (this.last || env.now)) / 1000); this.last = env.now;
    const emit = (p, n, sz, vx, vy) => { for (let i = 0; i < n; i++) this.parts.push({ x: p.x, y: p.y, vx: vx + (Math.random() - 0.5) * 30 * env.dpr, vy: vy - Math.random() * 30 * env.dpr, s: sz * (0.6 + Math.random() * 0.6), life: 0, max: 1.6 + Math.random() * 1.4, rot: Math.random() * 6 }); };
    for (const h of env.hands) {
      const size = Math.hypot(h.pts[0].x - h.pts[9].x, h.pts[0].y - h.pts[9].y);
      for (const tip of [4, 8, 12, 16, 20]) if (Math.random() < 0.5) emit(h.pts[tip], 1, size * 0.22, 0, -40 * env.dpr);
    }
    for (const fc of env.face) {
      if (fc.f.jaw > 0.06) {
        const m = { x: (fc.pts[13].x + fc.pts[14].x) / 2, y: (fc.pts[13].y + fc.pts[14].y) / 2 };
        const out = { x: fc.f.Z.x * 120 * env.dpr, y: fc.f.Z.y * 120 * env.dpr };
        emit(m, Math.round(2 + fc.f.jaw * 10), fc.f.sx * 2.5, out.x, out.y - 20 * env.dpr);
      }
    }
    for (const p of this.parts) {
      p.life += dt;
      const wob = Math.sin((p.life + p.rot) * 2.3) * 18 * env.dpr;
      p.vx *= 0.985; p.vy = p.vy * 0.985 - 25 * env.dpr * dt;
      p.x += (p.vx + wob) * dt; p.y += p.vy * dt; p.s *= 1 + dt * 0.9;
    }
    this.parts = this.parts.filter(p => p.life < p.max).slice(-700);
  },
  box(env) {
    const { ctx } = env;
    ctx.save();
    for (const p of this.parts) {
      const t = p.life / p.max;
      ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, t * 1.1)) * 0.75;
      ctx.drawImage(this.sprite, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
    }
    ctx.restore();
  },
};

// ---------- person masks (shared by Cloak, Clones and Cutouts) ----------
// env.seg.person(): canvas the size of the view, holding the camera image of the person only (transparent elsewhere)
// env.seg.mask: canvas the size of the view, alpha = person

// ---------- Cloak: you turn invisible inside the boxes ----------
const cloak = {
  id: 'cloak', label: 'Cloak', needs: { seg: true },
  hint: 'Inside a box you turn invisible. Move around a little at first so it can learn what is behind you.',
  bg: null, bctx: null, seen: 0,
  frame(env) {
    if (!env.seg?.mask) return;
    if (!this.bg || this.bg.width !== env.W || this.bg.height !== env.H) {
      this.bg = document.createElement('canvas'); this.bg.width = env.W; this.bg.height = env.H; this.bctx = this.bg.getContext('2d'); this.seen = 0;
    }
    // learn the background: copy the camera image wherever there is no person
    const b = this.bctx, tmp = env.scratch();
    const t = tmp.getContext('2d');
    t.globalCompositeOperation = 'copy'; env.drawVideo(t);
    t.globalCompositeOperation = 'destination-out'; t.drawImage(env.seg.maskWide, 0, 0);
    t.globalCompositeOperation = 'source-over';
    b.globalAlpha = this.seen < 10 ? 1 : 0.25; b.drawImage(tmp, 0, 0); b.globalAlpha = 1;
    this.seen++;
  },
  box(env) {
    if (!this.bg || !env.seg?.mask) return;
    const { ctx } = env, tmp = env.scratch(), t = tmp.getContext('2d');
    // the learned background, only where the person is
    t.globalCompositeOperation = 'copy'; t.drawImage(this.bg, 0, 0);
    t.globalCompositeOperation = 'destination-in'; t.drawImage(env.seg.mask, 0, 0);
    t.globalCompositeOperation = 'source-over';
    ctx.drawImage(tmp, 0, 0);
    // a faint shimmer on the outline
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.05 + 0.03 * Math.sin(env.now / 180);
    ctx.drawImage(env.seg.edge, 0, 0); ctx.restore();
  },
};

// ---------- Clones: delayed copies of you follow you around ----------
const clones = {
  id: 'clones', label: 'Clones', needs: { seg: true },
  hint: 'Move side to side: copies of you follow a moment behind.',
  buf: [], lastGrab: 0, N: 5, gap: 260,
  frame(env) {
    if (!env.seg?.mask) return;
    if (env.now - this.lastGrab < this.gap / 2) return;
    this.lastGrab = env.now;
    const s = 0.5, c = document.createElement('canvas');
    c.width = Math.round(env.W * s); c.height = Math.round(env.H * s);
    const g = c.getContext('2d');
    g.drawImage(env.seg.person(), 0, 0, c.width, c.height);
    this.buf.push({ t: env.now, c });
    this.buf = this.buf.filter(b => env.now - b.t < this.gap * (this.N + 1));
  },
  box(env) {
    const { ctx } = env;
    for (let k = this.N; k >= 1; k--) {
      const want = env.now - k * this.gap;
      let best = null; for (const b of this.buf) if (!best || Math.abs(b.t - want) < Math.abs(best.t - want)) best = b;
      if (!best || Math.abs(best.t - want) > this.gap) continue;
      ctx.save(); ctx.globalAlpha = 0.75 * (1 - k / (this.N + 1));
      ctx.drawImage(best.c, 0, 0, env.W, env.H); ctx.restore();
    }
    if (env.seg?.mask) ctx.drawImage(env.seg.person(), 0, 0);
  },
};

// ---------- Cutouts: you become a paper cut-out on a flat colour ----------
const PAPER = ['#ff6b4a', '#ffc93c', '#3ec1a4', '#4a7dff', '#c86bff'];
const cutouts = {
  id: 'cutouts', label: 'Cutouts', needs: { seg: true },
  hint: 'Inside each box you become a paper cut-out on a coloured card.',
  box(env, r, w) {
    if (!env.seg?.mask) return;
    const { ctx, dpr } = env;
    ctx.fillStyle = PAPER[w.id % PAPER.length]; ctx.fillRect(r.x, r.y, r.w, r.h);
    // white border: the person mask grown in every direction
    const tmp = env.scratch(), t = tmp.getContext('2d'), R = 7 * dpr;
    t.globalCompositeOperation = 'copy'; t.drawImage(env.seg.mask, 0, 0);
    t.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; t.drawImage(env.seg.mask, Math.cos(a) * R, Math.sin(a) * R); }
    t.globalCompositeOperation = 'source-in'; t.fillStyle = '#fffdf6'; t.fillRect(0, 0, env.W, env.H);
    t.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 14 * dpr; ctx.shadowOffsetX = 5 * dpr; ctx.shadowOffsetY = 7 * dpr;
    ctx.drawImage(tmp, 0, 0); ctx.restore();
    ctx.drawImage(env.seg.person(), 0, 0);
  },
};

export const MODES = [frame, tracking, faceMesh, smoke, cloak, clones, cutouts];
