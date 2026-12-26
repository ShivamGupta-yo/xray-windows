// X-ray drawing: a procedurally drawn skull (mapped onto the tracked head with WebGL)
// and procedurally drawn hand and body bones (Canvas 2D). No image assets are used.

const BONE_FILL = 'rgba(196,172,255,0.14)';
const BONE_EDGE = 'rgba(246,240,255,0.95)';
const GLOW = 'rgba(170,120,255,0.9)';

// ---------- small helpers ----------
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: (a.z || 0) + (b.z || 0) });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: (a.z || 0) * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + (a.z || 0) * (b.z || 0);
const len = a => Math.hypot(a.x, a.y, a.z || 0);
const len2 = a => Math.hypot(a.x, a.y);
const norm = a => { const l = len(a) || 1; return mul(a, 1 / l); };
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z || 0, b.z || 0, t) });
const perp = a => { const l = len2(a) || 1; return { x: -a.y / l, y: a.x / l, z: 0 }; };

// Smooth closed (or open) curve through points (Catmull-Rom converted to Bezier).
function curve(ctx, pts, closed = true) {
  const n = pts.length;
  if (n < 2) return;
  ctx.moveTo(pts[0][0], pts[0][1]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const q0 = closed || i > 0 ? p0 : p1;
    const q3 = closed || i < n - 2 ? p3 : p2;
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - q0[0]) / 6, p1[1] + (p2[1] - q0[1]) / 6,
      p2[0] - (q3[0] - p1[0]) / 6, p2[1] - (q3[1] - p1[1]) / 6,
      p2[0], p2[1]);
  }
  if (closed) ctx.closePath();
}
const mirrorPts = half => {
  // half: right side points from top centre going round to bottom centre; returns full loop
  const left = half.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  return half.concat(left);
};

// ---------- skull texture (front view, units in cm, eye line y = 0, outer eye corners at x = +-4.5) ----------
const TEX_S = 46; // texture pixels per cm
export const CRANIUM_BOX = { x0: -8.2, x1: 8.2, y0: -13.6, y1: 7.8 };
export const MANDIBLE_BOX = { x0: -7, x1: 7, y0: 1.2, y1: 12.2 };

function makeTex(box, draw) {
  const c = document.createElement('canvas');
  c.width = Math.round((box.x1 - box.x0) * TEX_S);
  c.height = Math.round((box.y1 - box.y0) * TEX_S);
  const ctx = c.getContext('2d');
  ctx.setTransform(TEX_S, 0, 0, TEX_S, -box.x0 * TEX_S, -box.y0 * TEX_S);
  ctx.lineJoin = ctx.lineCap = 'round';
  draw(ctx);
  return c;
}

function rand(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function boneShape(ctx, path, { fill = 0.22, rim = 0.42, edge = 0.95, rimW = 0.55, blur = 10 } = {}) {
  // translucent body, brighter inner rim (bone looks denser at its edges on an X-ray), crisp edge with glow
  ctx.save();
  ctx.beginPath(); path(ctx);
  ctx.fillStyle = `rgba(190,165,255,${fill})`; ctx.fill();
  ctx.clip();
  ctx.lineWidth = rimW; ctx.strokeStyle = `rgba(225,210,255,${rim})`;
  ctx.shadowColor = GLOW; ctx.shadowBlur = blur;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = GLOW; ctx.shadowBlur = blur * 1.4;
  ctx.lineWidth = 0.07; ctx.strokeStyle = `rgba(248,244,255,${edge})`;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.restore();
}
function hole(ctx, path, edge = 0.85) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.shadowColor = 'black'; ctx.shadowBlur = 8;
  ctx.fillStyle = 'rgba(0,0,0,0.88)';
  ctx.beginPath(); path(ctx); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = GLOW; ctx.shadowBlur = 12;
  ctx.lineWidth = 0.22; ctx.strokeStyle = `rgba(235,225,255,${edge * 0.45})`;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.lineWidth = 0.06; ctx.strokeStyle = `rgba(250,246,255,${edge})`;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.restore();
}
function line(ctx, pts, w, a, closed = false, blur = 6) {
  ctx.save();
  ctx.shadowColor = GLOW; ctx.shadowBlur = blur;
  ctx.lineWidth = w; ctx.strokeStyle = `rgba(240,232,255,${a})`;
  ctx.beginPath(); curve(ctx, pts, closed); ctx.stroke();
  ctx.restore();
}
function grain(ctx, path, box, seed, n) {
  const r = rand(seed);
  ctx.save();
  ctx.beginPath(); path(ctx); ctx.clip();
  for (let i = 0; i < n; i++) {
    const x = lerp(box.x0, box.x1, r()), y = lerp(box.y0, box.y1, r());
    ctx.fillStyle = `rgba(230,220,255,${0.03 + r() * 0.06})`;
    ctx.beginPath(); ctx.arc(x, y, 0.03 + r() * 0.12, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function tooth(ctx, cx, top, bottom, w, rootLen, up) {
  // up=true: upper tooth (root goes up); crown between top and bottom
  const h = bottom - top;
  const crown = c => {
    c.moveTo(cx - w / 2, top);
    c.lineTo(cx + w / 2, top);
    c.quadraticCurveTo(cx + w / 2 + 0.02, up ? bottom - h * 0.25 : top + h * 0.6, cx + w * 0.38, up ? bottom : bottom);
    c.quadraticCurveTo(cx, bottom + (up ? 0.06 : 0.04), cx - w * 0.38, bottom);
    c.quadraticCurveTo(cx - w / 2 - 0.02, up ? bottom - h * 0.25 : top + h * 0.6, cx - w / 2, top);
    c.closePath();
  };
  const ry = up ? top - rootLen : bottom + rootLen;
  const rootY0 = up ? top : bottom;
  const root = c => {
    c.moveTo(cx - w * 0.42, rootY0);
    c.quadraticCurveTo(cx - w * 0.3, (rootY0 + ry) / 2, cx, ry);
    c.quadraticCurveTo(cx + w * 0.3, (rootY0 + ry) / 2, cx + w * 0.42, rootY0);
  };
  ctx.save();
  ctx.shadowColor = GLOW; ctx.shadowBlur = 6;
  ctx.lineWidth = 0.05; ctx.strokeStyle = 'rgba(230,220,255,0.35)';
  ctx.fillStyle = 'rgba(200,180,255,0.10)';
  ctx.beginPath(); root(ctx); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = GLOW; ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(248,244,255,0.62)';
  ctx.beginPath(); crown(ctx); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 0.05; ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.stroke();
  ctx.restore();
}

// tooth layout: [x centre, width, length factor] for one side, centre outwards
const TEETH = [[0.43, 0.84, 1.0], [1.22, 0.68, 0.92], [1.9, 0.62, 1.12], [2.45, 0.5, 0.85], [2.9, 0.44, 0.8], [3.3, 0.38, 0.72], [3.62, 0.3, 0.66]];

function drawCranium(ctx) {
  const outline = mirrorPts([
    [0, -12.4], [2.6, -12.1], [4.7, -11.0], [6.3, -9.2], [7.2, -6.9], [7.45, -4.6], [7.25, -2.5], [6.6, -0.9],
    [6.75, 0.8], [6.6, 2.3], [5.7, 3.4], [4.7, 4.5], [3.7, 5.7], [3.4, 6.35], [1.9, 6.45], [0, 6.5]]);
  const path = c => curve(c, outline);
  boneShape(ctx, path, { fill: 0.2, rim: 0.5, rimW: 0.9, blur: 14 });
  grain(ctx, path, CRANIUM_BOX, 7, 900);

  // forehead dome highlight and frontal sinus
  ctx.save();
  const g = ctx.createRadialGradient(0, -7.5, 0.5, 0, -7.5, 7);
  g.addColorStop(0, 'rgba(230,220,255,0.16)'); g.addColorStop(1, 'rgba(230,220,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); path(ctx); ctx.fill();
  ctx.restore();
  line(ctx, [[-1.6, -2.2], [-0.6, -3.1], [0, -2.6], [0.7, -3.2], [1.7, -2.3], [0.9, -1.6], [0, -1.9], [-0.9, -1.6]], 0.05, 0.35, true);

  // coronal suture (wavy line across the top) and temporal lines
  const sut = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, x = lerp(-6.2, 6.2, t);
    sut.push([x, -9.3 + 0.9 * (x / 6.2) ** 2 + Math.sin(i * 2.3) * 0.12]);
  }
  line(ctx, sut, 0.05, 0.5, false, 4);
  for (const s of [1, -1]) {
    line(ctx, [[s * 4.9, -1.2], [s * 5.9, -4.6], [s * 5.6, -8.0], [s * 4.3, -10.4]], 0.06, 0.28, false, 6);
  }

  for (const s of [1, -1]) {
    // zygomatic bone (cheekbone), brighter band
    line(ctx, [[s * 4.7, 1.7], [s * 5.9, 1.4], [s * 6.6, 1.2]], 0.32, 0.32, false, 12);
    line(ctx, [[s * 4.5, 1.8], [s * 5.3, 2.8], [s * 5.6, 3.5]], 0.2, 0.26, false, 10);
    // maxilla walls down to the canine
    line(ctx, [[s * 1.3, 4.6], [s * 1.75, 5.4], [s * 1.95, 6.3]], 0.12, 0.35, false, 8);
    line(ctx, [[s * 3.1, 3.4], [s * 3.4, 4.9], [s * 3.5, 6.1]], 0.08, 0.22, false, 6);
    // infraorbital foramen
    ctx.save(); ctx.fillStyle = 'rgba(245,240,255,0.5)'; ctx.beginPath(); ctx.arc(s * 2.6, 2.6, 0.13, 0, 7); ctx.fill(); ctx.restore();
  }

  // orbits
  for (const s of [1, -1]) {
    const orb = [[1.15, -1.45], [2.9, -1.95], [4.6, -1.5], [5.05, 0.2], [4.65, 1.65], [3.2, 1.95], [1.55, 1.65], [1.05, 0.05]]
      .map(([x, y]) => [s * x, y]);
    hole(ctx, c => curve(c, orb), 0.95);
    // a few faint lines inside the orbit (fissures)
    line(ctx, [[s * 2.0, -0.3], [s * 2.8, 0.3], [s * 3.6, 0.9]], 0.05, 0.22, false, 4);
    line(ctx, [[s * 3.0, -1.0], [s * 3.9, -0.6]], 0.04, 0.2, false, 3);
  }
  // nasal aperture
  const nas = mirrorPts([[0, 2.05], [0.62, 2.6], [1.12, 3.7], [1.25, 4.7], [0.85, 5.3], [0, 5.15]]);
  hole(ctx, c => curve(c, nas), 0.9);
  // nasal bones and septum
  line(ctx, [[-0.12, 0.0], [-0.45, 1.2], [-0.58, 2.2]], 0.16, 0.45, false, 8);
  line(ctx, [[0.12, 0.0], [0.45, 1.2], [0.58, 2.2]], 0.16, 0.45, false, 8);
  line(ctx, [[0, 2.6], [0.05, 3.8], [0, 5.1]], 0.07, 0.4, false, 5);
  ctx.save(); ctx.fillStyle = 'rgba(245,240,255,0.55)'; ctx.beginPath(); ctx.arc(0, 5.35, 0.16, 0, 7); ctx.fill(); ctx.restore();

  // upper teeth
  for (const s of [1, -1]) {
    for (const [x, w, f] of TEETH) {
      const bottom = 7.3 - (Math.max(0, x - 2.2)) * 0.12 + (f > 1.05 ? 0.12 : 0);
      const top = bottom - 1.05 * f;
      tooth(ctx, s * x, top, bottom, w, 1.1 + 0.5 * f, true);
    }
  }
}

function drawMandible(ctx) {
  const outline = [
    [0, 8.25], [1.7, 8.15], [3.3, 7.95], [4.4, 7.4], [4.95, 5.9], [5.05, 3.6], [5.3, 2.35], [5.75, 2.05], [6.05, 2.4],
    [6.15, 4.2], [6.1, 6.4], [5.9, 7.9], [5.55, 8.9], [4.6, 9.8], [3.0, 10.65], [1.5, 11.15], [0, 11.3],
    [-1.5, 11.15], [-3.0, 10.65], [-4.6, 9.8], [-5.55, 8.9], [-5.9, 7.9], [-6.1, 6.4], [-6.15, 4.2], [-6.05, 2.4],
    [-5.75, 2.05], [-5.3, 2.35], [-5.05, 3.6], [-4.95, 5.9], [-4.4, 7.4], [-3.3, 7.95], [-1.7, 8.15]];
  const path = c => curve(c, outline);
  boneShape(ctx, path, { fill: 0.22, rim: 0.5, rimW: 0.8, blur: 14 });
  grain(ctx, path, MANDIBLE_BOX, 11, 400);
  // chin (mental protuberance) and foramina
  line(ctx, [[-1.6, 10.6], [-0.6, 10.1], [0, 9.95], [0.6, 10.1], [1.6, 10.6]], 0.18, 0.38, false, 10);
  for (const s of [1, -1]) {
    ctx.save(); ctx.fillStyle = 'rgba(245,240,255,0.5)'; ctx.beginPath(); ctx.arc(s * 2.4, 9.6, 0.14, 0, 7); ctx.fill(); ctx.restore();
    // oblique line on the ramus
    line(ctx, [[s * 5.4, 3.0], [s * 5.2, 6.0], [s * 4.5, 8.3], [s * 3.6, 9.0]], 0.09, 0.28, false, 6);
  }
  // lower teeth
  for (const s of [1, -1]) {
    for (const [x0, w0, f] of TEETH) {
      const x = x0 * 0.94, w = w0 * 0.86;
      const top = 7.32 + Math.max(0, x - 2.2) * 0.1;
      const bottom = top + 0.95 * f;
      tooth(ctx, s * x, top, bottom, w, 1.0 + 0.45 * f, false);
    }
  }
}

let skullTextures = null;
export function skullTex() {
  if (!skullTextures) skullTextures = { cranium: makeTex(CRANIUM_BOX, drawCranium), mandible: makeTex(MANDIBLE_BOX, drawMandible) };
  return skullTextures;
}

// depth (cm, toward the viewer) of the skull surface for a front-view point
function craniumDepth(x, y) {
  // a flattened ellipsoid, tuned so that it matches the depth of the tracked face points
  const a = 7.7, b = 12.6, c = 9, cy = -1, cz = -7;
  const q = 1 - (x / a) ** 2 - ((y - cy) / b) ** 2;
  let z = q > 0 ? cz + c * Math.pow(q, 0.8) : cz;
  // the upper jaw sits a little further forward than the ellipsoid gives
  const t = clamp((y - 2.5) / 4, 0, 1);
  z += 1.0 * t * Math.exp(-((x / 3.2) ** 2));
  return z;
}
function mandibleDepth(x, y) {
  const t = clamp((y - 7.5) / 4, 0, 1);
  const z0 = lerp(0.3, -1.4, t), k = lerp(0.33, 0.17, t);
  let z = z0 - k * x * x;
  // rami run backwards towards the jaw joint
  const ramus = clamp((Math.abs(x) - 4.4) / 1.2, 0, 1) * clamp((9 - y) / 3, 0, 1);
  z = lerp(z, -5.2, ramus);
  return Math.max(z, -6);
}
function normalOf(depth, x, y) {
  const e = 0.05;
  const dx = (depth(x + e, y) - depth(x - e, y)) / (2 * e), dy = (depth(x, y + e) - depth(x, y - e)) / (2 * e);
  return norm({ x: -dx, y: -dy, z: 1 });
}
export const JAW_PIVOT = { y: 2.1, z: -6.0 };

// ---------- head frame from face landmarks (points in canvas px with z) ----------
// returns { O, X, Y, Z, sx, sy, jaw } or null
export function headFrame(p) {
  const r = p[33], l = p[263];
  const O = mix(r, l, 0.5);
  let X = norm(sub(l, r));
  const down = sub(p[164], p[10]);
  let Y = norm(sub(down, mul(X, dot(down, X))));
  let Z = norm(cross(X, Y));
  const nose = sub(p[1], O);
  if (dot(Z, nose) < 0) Z = mul(Z, -1);
  const sx = len(sub(l, r)) / 9.0;
  const sy = Math.max(1e-3, dot(sub(p[13], O), Y) / 7.2);
  const gapCm = len(sub(p[14], p[13])) / sy;
  const jaw = clamp((gapCm - 0.15) / 9.5, 0, 0.6);
  return { O, X, Y, Z, sx, sy, jaw };
}

export function headAngles(f) {
  // degrees; yaw positive = turned to viewer's right
  let X = f.X; if (X.x < 0) X = mul(X, -1);
  const yaw = Math.atan2(f.Z.x, -f.Z.z) * 180 / Math.PI;
  const pitch = Math.atan2(-f.Z.y, -f.Z.z) * 180 / Math.PI;
  const roll = Math.atan2(X.y, X.x) * 180 / Math.PI;
  return { yaw, pitch, roll };
}

// place a skull-space point (cm) into canvas space
export function skullPoint(f, x, y, z) {
  return add(f.O, add(mul(f.X, x * f.sx), add(mul(f.Y, y * f.sy), mul(f.Z, z * f.sx))));
}
function jawRotate(f, x, y, z) {
  const vy = y - JAW_PIVOT.y, vz = z - JAW_PIVOT.z, t = f.jaw;
  const ny = vy * Math.cos(t) + vz * Math.sin(t);
  const nz = -vy * Math.sin(t) + vz * Math.cos(t);
  return [x, JAW_PIVOT.y + ny, JAW_PIVOT.z + nz];
}

// ---------- WebGL skull renderer ----------
export class SkullGL {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
    this.gl = gl;
    if (!gl) return;
    const vs = `attribute vec2 p; attribute vec2 uv; attribute float a; uniform vec2 res; varying vec2 vuv; varying float va;
      void main(){ vuv=uv; va=a; vec2 c=p/res*2.0-1.0; gl_Position=vec4(c.x,-c.y,0.0,1.0); }`;
    const fs = `precision mediump float; uniform sampler2D tex; uniform float k; varying vec2 vuv; varying float va;
      void main(){ gl_FragColor = texture2D(tex, vuv) * (k*va); }`;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(pr); gl.useProgram(pr);
    this.pr = pr;
    this.loc = { p: gl.getAttribLocation(pr, 'p'), uv: gl.getAttribLocation(pr, 'uv'), a: gl.getAttribLocation(pr, 'a'),
      res: gl.getUniformLocation(pr, 'res'), k: gl.getUniformLocation(pr, 'k') };
    const tx = skullTex();
    this.parts = [
      this.makePart(tx.cranium, CRANIUM_BOX, 22, 28, craniumDepth, false),
      this.makePart(tx.mandible, MANDIBLE_BOX, 18, 14, mandibleDepth, true),
    ];
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
  }
  makePart(img, box, nx, ny, depth, jaw) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const verts = [], norms = [], uvs = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny;
      const x = lerp(box.x0, box.x1, u), y = lerp(box.y0, box.y1, v);
      verts.push([x, y, depth(x, y)]);
      const n = normalOf(depth, x, y);
      norms.push([n.x, n.y, n.z]);
      uvs.push(u, v);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const uvb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    const pb = gl.createBuffer(), ab = gl.createBuffer();
    return { tex, verts, norms, uvb, ib, pb, ab, n: idx.length, jaw, pos: new Float32Array(verts.length * 2), al: new Float32Array(verts.length) };
  }
  clear() {
    const gl = this.gl; if (!gl) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  // draw one skull for head frame f with brightness k
  draw(f, k = 1) {
    const gl = this.gl; if (!gl) return;
    gl.useProgram(this.pr);
    gl.uniform2f(this.loc.res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.loc.k, k);
    for (const part of this.parts) {
      const { verts, norms, pos, al } = part;
      // facing: how much each part of the surface faces the camera (fades the far side as the head turns)
      const cz = -f.Z.z, xz = -f.X.z, yz = -f.Y.z;
      const c = Math.cos(f.jaw), s = Math.sin(f.jaw);
      for (let i = 0; i < verts.length; i++) {
        let [x, y, z] = verts[i];
        let [nx, ny, nz] = norms[i];
        if (part.jaw) { [x, y, z] = jawRotate(f, x, y, z); [ny, nz] = [ny * c + nz * s, -ny * s + nz * c]; }
        const P = skullPoint(f, x, y, z);
        pos[i * 2] = P.x; pos[i * 2 + 1] = P.y;
        const facing = nx * xz + ny * yz + nz * cz;
        al[i] = clamp((facing + 0.1) / 0.45, 0, 1);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, part.pb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.loc.p); gl.vertexAttribPointer(this.loc.p, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.ab); gl.bufferData(gl.ARRAY_BUFFER, al, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.loc.a); gl.vertexAttribPointer(this.loc.a, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, part.uvb);
      gl.enableVertexAttribArray(this.loc.uv); gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.ib);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, part.tex);
      gl.drawElements(gl.TRIANGLES, part.n, gl.UNSIGNED_SHORT, 0);
    }
  }
}

// ---------- 2D bones ----------
// A long bone between A and B: tapered shaft with rounded ends that bulge a little (like joints)
function longBone(ctx, A, B, rA, rB, knob = 1.12, alpha = 1) {
  const d = sub(B, A), L = len2(d);
  if (L < 1) return;
  const n = perp(d), u = mul(d, 1 / L);
  const rm = Math.min(rA, rB) * 0.72; // waist of the shaft
  const M = mix(A, B, 0.5);
  const pA1 = add(A, mul(n, rA)), pA2 = add(A, mul(n, -rA));
  const pB1 = add(B, mul(n, rB)), pB2 = add(B, mul(n, -rB));
  const path = c => {
    c.moveTo(pA1.x, pA1.y);
    c.quadraticCurveTo(M.x + n.x * rm, M.y + n.y * rm, pB1.x, pB1.y);
    c.arc(B.x, B.y, rB, Math.atan2(n.y, n.x), Math.atan2(-n.y, -n.x), true);
    c.quadraticCurveTo(M.x - n.x * rm, M.y - n.y * rm, pA2.x, pA2.y);
    c.arc(A.x, A.y, rA, Math.atan2(-n.y, -n.x), Math.atan2(n.y, n.x), true);
    c.closePath();
  };
  ctx.globalAlpha = alpha;
  ctx.fillStyle = BONE_FILL;
  ctx.beginPath(); path(ctx); ctx.fill();
  // joint ends
  ctx.beginPath(); ctx.arc(A.x + u.x * rA * 0.3, A.y + u.y * rA * 0.3, rA * knob, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(B.x - u.x * rB * 0.3, B.y - u.y * rB * 0.3, rB * knob, 0, 7); ctx.fill();
  ctx.strokeStyle = BONE_EDGE;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.beginPath(); ctx.arc(A.x + u.x * rA * 0.3, A.y + u.y * rA * 0.3, rA * knob, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(B.x - u.x * rB * 0.3, B.y - u.y * rB * 0.3, rB * knob, 0, 7); ctx.stroke();
  // marrow line
  ctx.globalAlpha = alpha * 0.35;
  ctx.beginPath(); ctx.moveTo(A.x + u.x * rA, A.y + u.y * rA); ctx.lineTo(B.x - u.x * rB, B.y - u.y * rB); ctx.stroke();
  ctx.globalAlpha = 1;
}
function blob(ctx, P, rx, ry, ang = 0, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.ellipse(P.x, P.y, Math.max(rx, 0.5), Math.max(ry, 0.5), ang, 0, 7);
  ctx.fillStyle = BONE_FILL; ctx.fill(); ctx.strokeStyle = BONE_EDGE; ctx.stroke();
  ctx.globalAlpha = 1;
}

// hand: 21 points in canvas px (with z)
export function drawHand(ctx, h) {
  const cm = len(sub(h[9], h[0])) / 8.2; // wrist to middle knuckle is roughly 8 cm
  if (!(cm > 0.3)) return;
  ctx.lineWidth = Math.max(1, cm * 0.07);
  const fingers = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const widths = [0.72, 0.76, 0.7, 0.6];
  // carpal bones: a cluster between the wrist and the base of the metacarpals
  const base = fingers.map(f => mix(h[0], h[f[0]], 0.24));
  const across = sub(base[3], base[0]);
  const C = mix(h[0], mix(base[1], base[2], 0.5), 0.45);
  const ang = Math.atan2(across.y, across.x);
  const span = len2(across);
  for (let i = 0; i < 8; i++) {
    const row = i < 4 ? 0 : 1;
    const t = (i % 4) / 3 - 0.5;
    const P = add(add(C, mul(across, t * 0.95)), mul(sub(h[9], h[0]), (row ? -0.06 : 0.07)));
    blob(ctx, P, span * 0.13, span * 0.1, ang + t * 0.4, 0.9);
  }
  // forearm stubs (radius and ulna)
  const back = mul(sub(h[0], h[9]), 0.55);
  const side = mul(across, 0.22);
  longBone(ctx, add(add(h[0], side), mul(back, 0.1)), add(add(h[0], side), back), cm * 0.95, cm * 0.8, 1.15, 0.8);
  longBone(ctx, add(sub(h[0], side), mul(back, 0.1)), add(sub(h[0], side), back), cm * 0.75, cm * 0.7, 1.15, 0.8);
  // metacarpals and phalanges
  fingers.forEach((f, k) => {
    const w = widths[k] * cm;
    longBone(ctx, base[k], h[f[0]], w * 0.55, w * 0.62);
    longBone(ctx, h[f[0]], h[f[1]], w * 0.55, w * 0.5);
    longBone(ctx, h[f[1]], h[f[2]], w * 0.47, w * 0.42);
    const tip = mix(h[f[2]], h[f[3]], 0.82);
    longBone(ctx, h[f[2]], tip, w * 0.4, w * 0.3, 1.1);
  });
  // thumb
  const tb = mix(h[0], h[1], 0.5);
  longBone(ctx, tb, h[2], cm * 0.5, cm * 0.48);
  longBone(ctx, h[2], h[3], cm * 0.44, cm * 0.38);
  longBone(ctx, h[3], mix(h[3], h[4], 0.82), cm * 0.36, cm * 0.26, 1.05);
}

// body: 33 pose points in canvas px (with z and visibility v), plus optional skull frame for the neck
export function drawBody(ctx, P, opts = {}) {
  const ok = i => P[i] && (P[i].v ?? 1) > 0.45;
  if (!ok(11) || !ok(12)) return;
  const L = P[11], R = P[12]; // subject's left / right shoulder
  const sw = len2(sub(L, R));
  if (sw < 20) return;
  const cm = sw / 38; // shoulder width is roughly 38 cm
  ctx.lineWidth = Math.max(1, cm * 0.12);
  const across = mul(sub(L, R), 1 / sw);
  let down = { x: -across.y, y: across.x, z: 0 };
  // make sure "down" points down the body (towards the hips or the bottom of the image)
  const S = mix(L, R, 0.5);
  if (ok(23) && ok(24)) {
    const H = mix(P[23], P[24], 0.5);
    if (dot(down, sub(H, S)) < 0) down = mul(down, -1);
  } else if (down.y < 0) down = mul(down, -1);
  const hipMid = ok(23) && ok(24) ? mix(P[23], P[24], 0.5) : add(S, mul(down, 1.35 * sw));
  const torso = len2(sub(hipMid, S));
  const at = (t, x) => add(add(S, mul(sub(hipMid, S), t)), mul(across, x * sw)); // point on torso: t down, x across

  // spine
  const neckTop = opts.neckTop || add(S, mul(down, -0.42 * sw));
  const notch = add(S, mul(down, 0.06 * sw));
  const verts = [];
  for (let i = 0; i < 7; i++) verts.push({ P: mix(neckTop, notch, (i + 0.5) / 7), w: 2.3, h: 1.2 });
  for (let i = 0; i < 12; i++) verts.push({ P: mix(notch, at(0.68, 0), (i + 0.5) / 12), w: 2.6 + i * 0.12, h: 1.6 + i * 0.06 });
  for (let i = 0; i < 5; i++) verts.push({ P: mix(at(0.68, 0), at(0.93, 0), (i + 0.5) / 5), w: 4.2, h: 2.2 });
  const ang = Math.atan2(across.y, across.x);
  verts.forEach((v, i) => {
    const s = Math.min(1, torso / (1.2 * sw)) || 1;
    const a = i < 7 ? 0.55 : 0.85; // the neck sits behind the jaw, keep it fainter
    blob(ctx, v.P, v.w * cm * 0.5, v.h * cm * 0.4 * s, ang, a);
    // transverse processes
    ctx.globalAlpha = a * 0.6;
    ctx.beginPath();
    for (const sd of [1, -1]) {
      const p0 = add(v.P, mul(across, sd * v.w * cm * 0.5)), p1 = add(v.P, mul(across, sd * v.w * cm * (i < 19 ? 0.85 : 1.05)));
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  });

  // clavicles
  for (const [Sh, s] of [[L, 1], [R, -1]]) {
    const A = add(notch, mul(across, s * 1.2 * cm));
    const B = add(Sh, mul(down, 0.5 * cm));
    const M = add(mix(A, B, 0.45), mul(down, -1.2 * cm));
    ctx.save(); ctx.lineWidth = cm * 1.4; ctx.strokeStyle = BONE_FILL;
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.quadraticCurveTo(M.x, M.y, B.x, B.y); ctx.stroke();
    ctx.lineWidth = Math.max(1, cm * 0.12); ctx.strokeStyle = BONE_EDGE;
    for (const o of [-0.65, 0.65]) {
      const off = mul(down, o * cm);
      ctx.beginPath(); ctx.moveTo(A.x + off.x, A.y + off.y); ctx.quadraticCurveTo(M.x + off.x, M.y + off.y, B.x + off.x, B.y + off.y); ctx.stroke();
    }
    ctx.restore();
    // scapula, faint
    ctx.save(); ctx.globalAlpha = 0.16;
    const s1 = add(Sh, mul(down, 2.2 * cm)), s2 = at(0.08, s * 0.2), s3 = at(0.4, s * 0.27), s4 = at(0.2, s * 0.4);
    ctx.beginPath(); curve(ctx, [[s1.x, s1.y], [s2.x, s2.y], [s3.x, s3.y], [s4.x, s4.y]], true);
    ctx.strokeStyle = BONE_EDGE; ctx.stroke();
    ctx.restore();
  }

  // sternum
  const st0 = add(notch, mul(down, 0.6 * cm)), st1 = at(0.42, 0), st2 = at(0.5, 0);
  longBone(ctx, st0, st1, cm * 1.7, cm * 1.4, 1.05, 0.9);
  longBone(ctx, st1, st2, cm * 0.9, cm * 0.4, 1, 0.7);

  // ribs: back half near the spine, front half sweeping down towards the sternum
  for (let i = 0; i < 12; i++) {
    const t = 0.04 + i * 0.05;
    const half = sw * (0.17 + 0.2 * Math.sin(Math.min(1, (i + 1) / 8) * Math.PI / 2)) * (i > 9 ? 0.92 : 1);
    for (const s of [1, -1]) {
      const sp = at(t, 0);
      const lat = add(at(t + 0.04 + i * 0.006, 0), mul(across, s * half));
      const c1 = add(add(sp, mul(across, s * half * 0.6)), mul(down, -0.02 * torso));
      const c2 = add(lat, mul(down, -0.07 * torso));
      ctx.save();
      ctx.lineWidth = cm * 1.3; ctx.strokeStyle = 'rgba(196,172,255,0.16)';
      ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, lat.x, lat.y); ctx.stroke();
      ctx.lineWidth = Math.max(1, cm * 0.11); ctx.strokeStyle = BONE_EDGE; ctx.globalAlpha = 0.85;
      for (const o of [-0.55, 0.55]) {
        const off = mul(down, o * cm);
        ctx.beginPath(); ctx.moveTo(sp.x + off.x, sp.y + off.y);
        ctx.bezierCurveTo(c1.x + off.x, c1.y + off.y, c2.x + off.x, c2.y + off.y, lat.x + off.x, lat.y + off.y); ctx.stroke();
      }
      if (i < 10) {
        // front of the rib (fainter), ending at the sternum or the costal arch
        const endT = i < 7 ? 0.1 + i * 0.05 : 0.48 + (i - 7) * 0.04;
        const end = at(endT, s * (i < 7 ? 0.045 : 0.06 + (i - 7) * 0.05));
        const d1 = add(lat, mul(down, 0.1 * torso));
        const d2 = add(end, mul(across, s * half * 0.35));
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = Math.max(1, cm * 0.1);
        ctx.beginPath(); ctx.moveTo(lat.x, lat.y); ctx.bezierCurveTo(d1.x, d1.y, d2.x, d2.y, end.x, end.y); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // arms
  for (const [sh, el, wr, s] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
    if (!ok(el)) continue;
    const head = add(P[sh], mul(across, -s * 0.6 * cm));
    longBone(ctx, head, P[el], cm * 2.3, cm * 1.7, 1.15);
    if (!ok(wr)) continue;
    const W = opts.wrists?.[s > 0 ? 'left' : 'right'] || P[wr];
    const d = norm({ ...sub(W, P[el]), z: 0 }), n = perp(d);
    longBone(ctx, add(P[el], mul(n, 0.9 * cm)), add(W, mul(n, 1.0 * cm)), cm * 1.1, cm * 1.3, 1.1, 0.95);
    longBone(ctx, add(P[el], mul(n, -0.8 * cm)), add(W, mul(n, -0.9 * cm)), cm * 1.3, cm * 0.9, 1.1, 0.95);
    if (!opts.wrists?.[s > 0 ? 'left' : 'right']) {
      // no tracked hand: simple hand from the pose points
      for (const f of s > 0 ? [17, 19, 21] : [18, 20, 22]) if (ok(f)) longBone(ctx, W, P[f], cm * 0.7, cm * 0.5, 1.1, 0.8);
    }
  }

  // pelvis and legs
  if (ok(23) && ok(24)) {
    const Lh = P[23], Rh = P[24];
    const hw = len2(sub(Lh, Rh));
    const ac = mul(sub(Lh, Rh), 1 / (hw || 1));
    const H = mix(Lh, Rh, 0.5);
    const pt = (x, y) => add(add(H, mul(ac, x * hw)), mul(down, y * hw));
    for (const s of [1, -1]) {
      // iliac wing
      const wing = [pt(s * 0.08, -0.55), pt(s * 0.45, -0.85), pt(s * 0.85, -0.7), pt(s * 0.8, -0.2), pt(s * 0.55, 0.05), pt(s * 0.2, -0.05)];
      ctx.beginPath(); curve(ctx, wing.map(p => [p.x, p.y]), true);
      ctx.fillStyle = BONE_FILL; ctx.fill(); ctx.strokeStyle = BONE_EDGE; ctx.stroke();
      // pubic arch and obturator opening
      const ring = [pt(s * 0.5, 0.05), pt(s * 0.45, 0.4), pt(s * 0.08, 0.5), pt(s * 0.15, 0.2)];
      ctx.beginPath(); curve(ctx, ring.map(p => [p.x, p.y]), true);
      ctx.fillStyle = BONE_FILL; ctx.fill(); ctx.stroke();
    }
    // sacrum
    const sac = [pt(-0.2, -0.45), pt(0.2, -0.45), pt(0.06, 0.15), pt(-0.06, 0.15)];
    ctx.beginPath(); curve(ctx, sac.map(p => [p.x, p.y]), true); ctx.fillStyle = BONE_FILL; ctx.fill(); ctx.stroke();
    for (const [hp, kn, an, he, fo, s] of [[23, 25, 27, 29, 31, 1], [24, 26, 28, 30, 32, -1]]) {
      blob(ctx, add(P[hp], mul(ac, -s * 0.05 * hw)), cm * 2.4, cm * 2.4);
      if (!ok(kn)) continue;
      longBone(ctx, P[hp], P[kn], cm * 2.2, cm * 2.3, 1.15);
      blob(ctx, add(P[kn], mul(down, -0.8 * cm)), cm * 1.8, cm * 1.6, 0, 0.8); // kneecap
      if (!ok(an)) continue;
      const d = norm({ ...sub(P[an], P[kn]), z: 0 }), n = perp(d);
      longBone(ctx, add(P[kn], mul(n, s * 0.3 * cm)), P[an], cm * 2.2, cm * 1.4, 1.1);
      longBone(ctx, add(P[kn], mul(n, -s * 2.3 * cm)), add(P[an], mul(n, -s * 1.6 * cm)), cm * 0.8, cm * 0.8, 1.1, 0.85);
      if (ok(he)) longBone(ctx, P[an], P[he], cm * 1.6, cm * 1.4, 1.1, 0.85);
      if (ok(fo)) {
        const mid = mix(P[an], P[fo], 0.4);
        for (const o of [-1, 0, 1]) longBone(ctx, add(mid, mul(n, o * cm)), add(P[fo], mul(n, o * 0.8 * cm)), cm * 0.5, cm * 0.4, 1.1, 0.8);
      }
    }
  }
}
