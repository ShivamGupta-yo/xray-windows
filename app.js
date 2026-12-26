import { FilesetResolver, FaceLandmarker, HandLandmarker, PoseLandmarker, ImageSegmenter } from './vendor/vision_bundle.mjs';
import { MODES } from './modes.js?v=20261226f';
import { MODES2, unlockAudio } from './modes2.js?v=20261226f';
import { SkullGL, headFrame, headAngles, skullPoint, drawHand, drawBody, skullTex } from './xray.js?v=20261226f';

const $ = id => document.getElementById(id);
const out = $('out'), ctx = out.getContext('2d');
const video = $('cam');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const DUR_IN = 200, DUR_OUT = 160;
const ease = t => 1 - (1 - t) ** 3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// offscreen layers
const bones = document.createElement('canvas'), bctx = bones.getContext('2d');
const glow = document.createElement('canvas'), gctx = glow.getContext('2d');
const glc = document.createElement('canvas');
let skull = null;

const state = {
  running: false, mirror: true, guides: false, facing: 'user', stream: null, source: 'camera',
  wins: [], draft: null, face: [], hands: [], pose: null, angles: null,
  W: 0, H: 0, dpr: 1, map: null, lastVideoTime: -1, lastTs: 0, frame: 0,
  timing: { face: 0, hands: 0, pose: 0, seg: 0 }, seen: { face: 0, hands: 0, pose: 0, seg: 0 }, fps: 0,
  mode: 'xray', modeT: 0, seg: null,
};
let detectors = null;

// ---------- loading ----------
const MODELS = {
  face: ['models/face_landmarker.task', 3758596],
  hands: ['models/hand_landmarker.task', 7819105],
  pose: ['models/pose_landmarker_lite.task', 5777746],
};
const SEG_MODEL = 'models/selfie_segmenter.tflite';
let segTask = null, segLoading = null;
function loadSeg() {
  if (segTask || segLoading || !fileset) return;
  segLoading = (async () => {
    const b = await fetchBytes(SEG_MODEL, () => {});
    const r = await makeTask(ImageSegmenter, b, { outputConfidenceMasks: true, outputCategoryMask: false });
    segTask = r.task;
  })().catch(e => { console.error(e); segLoading = null; });
}
async function fetchBytes(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  if (!res.body) { const b = new Uint8Array(await res.arrayBuffer()); onBytes(b.length); return b; }
  const reader = res.body.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}
async function makeTask(Cls, bytes, extra) {
  const base = (delegate) => ({ baseOptions: { modelAssetBuffer: bytes, delegate }, runningMode: 'VIDEO', ...extra });
  try { if (new URLSearchParams(location.search).has('cpu')) throw new Error('CPU requested'); return { task: await Cls.createFromOptions(fileset, base('GPU')), gpu: true }; }
  catch (e) { console.warn('GPU delegate failed, using CPU', e); return { task: await Cls.createFromOptions(fileset, base('CPU')), gpu: false }; }
}
let fileset = null;
async function loadDetectors() {
  if (detectors) return detectors;
  const total = Object.values(MODELS).reduce((a, m) => a + m[1], 0);
  let got = 0;
  const bump = n => { got += n; setProgress(Math.min(0.95, got / total), `Loading tracking models ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB`); };
  setProgress(0.02, 'Loading tracking models');
  const [fb, hb, pb] = await Promise.all([fetchBytes(MODELS.face[0], bump), fetchBytes(MODELS.hands[0], bump), fetchBytes(MODELS.pose[0], bump)]);
  setProgress(0.96, 'Starting the tracking engine');
  fileset = await FilesetResolver.forVisionTasks(new URL('vendor/wasm', location.href).href.replace(/\/$/, ''));
  const face = await makeTask(FaceLandmarker, fb, { numFaces: 2, minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  const hands = await makeTask(HandLandmarker, hb, { numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  const pose = await makeTask(PoseLandmarker, pb, { numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  detectors = { face: face.task, hands: hands.task, pose: pose.task, gpu: face.gpu && hands.gpu && pose.gpu };
  setProgress(1, '');
  return detectors;
}
function setProgress(p, text) {
  $('bar').style.width = `${Math.round(p * 100)}%`;
  $('status').textContent = text;
}

// ---------- sources ----------
async function startCamera() {
  $('err').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) { showError('This browser does not give pages camera access here. Try a video file instead.'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    stopStream();
    state.stream = stream; state.source = 'camera';
    video.srcObject = stream; video.loop = false;
    state.mirror = state.facing === 'user';
    await video.play();
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    $('flip').hidden = cams.length < 2;
    await begin();
  } catch (e) {
    console.error(e);
    if (e.name === 'NotAllowedError') showError('The camera is blocked or not available on this page. If a permission prompt just reloaded the page, press "Turn on camera" again. Otherwise you can try the effect on a video file.');
    else if (e.name === 'NotFoundError') showError('No camera was found. You can try the effect on a video file.');
    else showError(`The camera could not start (${e.message || e.name}).`);
  }
}
function stopStream() { state.stream?.getTracks().forEach(t => t.stop()); state.stream = null; }
async function startFile(file) {
  if (!file) return;
  stopStream();
  video.srcObject = null;
  video.src = URL.createObjectURL(file);
  video.loop = true; video.muted = true;
  state.source = 'file'; state.mirror = false;
  $('flip').hidden = true;
  await video.play().catch(() => {});
  await begin();
}
async function begin() {
  $('start-actions').hidden = true; $('progress').hidden = false;
  try { await loadDetectors(); } catch (e) { console.error(e); showError(`The tracking engine could not load: ${e.message || e}`); $('start-actions').hidden = false; return; }
  if (!skull) { skull = new SkullGL(glc); if (!skull.gl) console.warn('WebGL unavailable: skull will not draw'); }
  $('start').classList.add('gone');
  setTimeout(() => { $('start').hidden = true; }, reduced.matches ? 0 : 220);
  $('ui').hidden = false;
  requestAnimationFrame(() => $('ui').classList.add('on'));
  if (!state.wins.length) addWin(0.3, 0.14, 0.7, 0.72);
  $('hint').textContent = currentMode().hint; showHint();
  if (currentMode().needs?.seg) loadSeg();
  if (!state.running) { state.running = true; requestAnimationFrame(loop); }
}
function showError(t) { $('err').textContent = t; $('progress').hidden = true; $('start-actions').hidden = false; }

// ---------- layout ----------
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const cw = innerWidth, ch = innerHeight;
  const cap = Math.sqrt(2.4e6 / (cw * ch * dpr * dpr));
  const k = Math.min(dpr, dpr * cap);
  state.dpr = k; state.W = Math.round(cw * k); state.H = Math.round(ch * k);
  for (const c of [out, bones, glc]) { c.width = state.W; c.height = state.H; }
  glow.width = Math.max(1, Math.round(state.W / 6)); glow.height = Math.max(1, Math.round(state.H / 6));
}
addEventListener('resize', resize);
resize();

function videoMap() {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return null;
  const s = Math.max(state.W / vw, state.H / vh);
  return { vw, vh, s, ox: (state.W - vw * s) / 2, oy: (state.H - vh * s) / 2, m: state.mirror };
}
function toCanvas(l, m) {
  const x = m.m ? 1 - l.x : l.x;
  return { x: m.ox + x * m.vw * m.s, y: m.oy + l.y * m.vh * m.s, z: (l.z || 0) * m.vw * m.s, v: l.visibility ?? 1 };
}

// ---------- tracking ----------
const smoothPts = (prev, next, a) => (!prev || prev.length !== next.length) ? next
  : next.map((p, i) => ({ x: prev[i].x + (p.x - prev[i].x) * a, y: prev[i].y + (p.y - prev[i].y) * a, z: prev[i].z + (p.z - prev[i].z) * a, v: p.v }));
function adaptAlpha(prev, next, scale) {
  if (!prev) return 1;
  const d = Math.hypot(next.x - prev.x, next.y - prev.y) / (scale || 1);
  return clamp(0.35 + d * 6, 0.35, 0.9);
}

function track(now) {
  const m = state.map; if (!m || !detectors) return;
  if (video.readyState < 2 || video.currentTime === state.lastVideoTime) return;
  state.lastVideoTime = video.currentTime;
  const ts = Math.max(state.lastTs + 1, Math.round(now));
  state.lastTs = ts;
  state.frame++;
  const need = modeNeeds();
  const slow = (need.face ? state.timing.face : 0) + state.timing.hands + (need.pose ? state.timing.pose : 0) + (need.seg ? state.timing.seg : 0) > 45;
  const heavy = ['face', 'pose', 'seg'].filter(k => need[k]);
  const turn = heavy.length ? heavy[state.frame % heavy.length] : null;
  const run = { hands: true };
  for (const k of heavy) run[k] = !slow || k === turn;
  const time = (k, f) => { const t0 = performance.now(); const r = f(); state.timing[k] = state.timing[k] * 0.9 + (performance.now() - t0) * 0.1; return r; };

  if (run.hands) {
    const r = state.testHands ? { landmarks: [] } : time('hands', () => detectors.hands.detectForVideo(video, ts));
    const prev = state.hands;
    state.hands = state.testHands ? state.testHands.map(t => ({ ...t, pinch: prev.find(h => h.label === t.label)?.pinch ?? memPinch(t.label, now).pinch, pinchAt: prev.find(h => h.label === t.label)?.pinchAt ?? memPinch(t.label, now).pinchAt, at: prev.find(h => h.label === t.label)?.at })) : (r.landmarks || []).map((lm, i) => {
      const label = r.handedness?.[i]?.[0]?.categoryName || String(i);
      const pts = lm.map(l => toCanvas(l, m));
      const old = prev.find(h => h.label === label);
      const a = old ? adaptAlpha(old.pts[0], pts[0], Math.hypot(pts[0].x - pts[9].x, pts[0].y - pts[9].y)) : 1;
      const mem = memPinch(label, now);
      return { label, pts: old ? smoothPts(old.pts, pts, a) : pts, pinch: old ? old.pinch : mem.pinch, pinchAt: old ? old.pinchAt : mem.pinchAt, at: old?.at ?? mem.at };
    });
    state.seen.hands = state.frame;
    for (const h of state.hands) { updatePinch(h); pinchMem.set(h.label, { pinch: h.pinch, pinchAt: h.pinchAt, at: h.at, t: now }); }
  }
  if (run.face) {
    const r = time('face', () => detectors.face.detectForVideo(video, ts + 0));
    const prev = state.face;
    state.face = (r.faceLandmarks || []).map((lm, i) => {
      const pts = lm.map(l => toCanvas(l, m));
      const f = headFrame(pts);
      const old = prev[i];
      return { pts, f: old ? blendFrame(old.f, f) : f };
    });
    state.seen.face = state.frame;
  }
  if (run.pose) {
    const r = time('pose', () => detectors.pose.detectForVideo(video, ts));
    const lm = r.landmarks?.[0];
    if (lm) {
      const pts = lm.map(l => { const p = toCanvas(l, m); if (l.y > 1.08 || l.y < -0.08 || l.x < -0.08 || l.x > 1.08) p.v = 0; return p; });
      const a = state.pose ? adaptAlpha(state.pose[0], pts[0], Math.hypot(pts[11].x - pts[12].x, pts[11].y - pts[12].y)) : 1;
      state.pose = smoothPts(state.pose, pts, a);
    } else state.pose = null;
    state.seen.pose = state.frame;
  }
  if (run.seg && segTask) {
    time('seg', () => segTask.segmentForVideo(video, ts, r => { const m = r.confidenceMasks?.[0]; if (m) setMask(m.getAsFloat32Array(), m.width, m.height); }));
    state.seen.seg = state.frame;
  }
  if (!need.face) state.face = [];
  if (!need.pose) state.pose = null;
  state.angles = state.face[0] ? headAngles(state.face[0].f) : null;
}

// ---------- person mask ----------
const segSmall = document.createElement('canvas'), segFull = document.createElement('canvas'), segWide = document.createElement('canvas'),
  segEdge = document.createElement('canvas'), personC = document.createElement('canvas'), scratchC = document.createElement('canvas');
let segImg = null, personFrame = -1;
function setMask(arr, w, h) {
  if (segSmall.width !== w || segSmall.height !== h) { segSmall.width = w; segSmall.height = h; segImg = null; }
  const g = segSmall.getContext('2d');
  if (!segImg) segImg = g.createImageData(w, h);
  const d = segImg.data;
  for (let i = 0; i < arr.length; i++) { const a = Math.max(0, Math.min(1, (arr[i] - 0.25) / 0.5)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a * 255; }
  g.putImageData(segImg, 0, 0);
  const m = state.map; if (!m) return;
  for (const c of [segFull, segWide, segEdge, personC, scratchC]) if (c.width !== state.W || c.height !== state.H) { c.width = state.W; c.height = state.H; }
  const f = segFull.getContext('2d');
  f.clearRect(0, 0, state.W, state.H);
  f.save(); if (m.m) { f.translate(state.W, 0); f.scale(-1, 1); }
  f.imageSmoothingQuality = 'high'; f.drawImage(segSmall, m.ox, m.oy, m.vw * m.s, m.vh * m.s); f.restore();
  const wd = segWide.getContext('2d'), R = 14 * state.dpr;
  wd.clearRect(0, 0, state.W, state.H);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; wd.drawImage(segFull, Math.cos(a) * R, Math.sin(a) * R); }
  wd.drawImage(segFull, 0, 0);
  const e = segEdge.getContext('2d');
  e.globalCompositeOperation = 'copy'; e.drawImage(segWide, 0, 0);
  e.globalCompositeOperation = 'destination-out'; e.drawImage(segFull, 0, 0);
  e.globalCompositeOperation = 'source-over';
  state.seg = { mask: segFull, maskWide: segWide, edge: segEdge, person };
  personFrame = -1;
}
function drawVideoOn(g) {
  const m = state.map; if (!m) return;
  g.save(); if (m.m) { g.translate(state.W, 0); g.scale(-1, 1); }
  g.drawImage(video, m.ox, m.oy, m.vw * m.s, m.vh * m.s); g.restore();
}
function person() {
  if (personFrame !== state.frame) {
    const g = personC.getContext('2d');
    g.globalCompositeOperation = 'copy'; drawVideoOn(g);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(segFull, 0, 0);
    g.globalCompositeOperation = 'source-over';
    personFrame = state.frame;
  }
  return personC;
}

// ---------- modes ----------
const XRAY = { id: 'xray', label: 'X-ray', needs: { face: true, pose: true },
  hint: 'Pinch thumb and index finger on both hands and pull apart to draw a box. Or drag with the mouse.',
  frame: (env) => buildXray(env.now), box: (env, r, w) => drawXray(r) };
const ALL_MODES = [MODES[0], MODES[1], XRAY, ...MODES.slice(2), ...MODES2];
const currentMode = () => ALL_MODES.find(m => m.id === state.mode) || XRAY;
function modeNeeds() { return currentMode().needs || {}; }
function setMode(id) {
  if (id === state.mode) return;
  state.mode = id; state.modeT = performance.now();
  const M = currentMode();
  if (M.needs?.seg) loadSeg();
  for (const b of document.querySelectorAll('#modegrid button')) b.setAttribute('aria-current', b.dataset.mode === id);
  $('modename').textContent = M.label;
  $('hint').textContent = M.hint; showHint();
  try { history.replaceState(null, '', '#' + id); } catch {}
}
function blendFrame(a, b) {
  const d = Math.hypot(b.O.x - a.O.x, b.O.y - a.O.y) / (a.sx * 9);
  const t = clamp(0.4 + d * 4, 0.4, 0.9);
  const v = (p, q) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  const n = p => { const l = Math.hypot(p.x, p.y, p.z) || 1; return { x: p.x / l, y: p.y / l, z: p.z / l }; };
  return { O: v(a.O, b.O), X: n(v(a.X, b.X)), Y: n(v(a.Y, b.Y)), Z: n(v(a.Z, b.Z)),
    sx: a.sx + (b.sx - a.sx) * t, sy: a.sy + (b.sy - a.sy) * t, jaw: a.jaw + (b.jaw - a.jaw) * 0.6 };
}

const fresh = k => state.frame - state.seen[k] < 8;

// ---------- boxes (the windows you draw) ----------
let winId = 0;
function addWin(x0, y0, x1, y1) {
  const w = { id: ++winId, x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), born: performance.now(), closing: 0 };
  state.wins.push(w);
  return w;
}
function closeWin(w) { if (!w.closing) w.closing = performance.now(); }
function winPx(w) { return { x: w.x0 * state.W, y: w.y0 * state.H, w: (w.x1 - w.x0) * state.W, h: (w.y1 - w.y0) * state.H }; }
function winAt(x, y) {
  for (let i = state.wins.length - 1; i >= 0; i--) {
    const w = state.wins[i]; if (w.closing) continue;
    const r = winPx(w);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return w;
  }
  return null;
}
function closeBtn(w) { const r = winPx(w), s = 22 * state.dpr; return { x: r.x + r.w - s - 4 * state.dpr, y: r.y + 4 * state.dpr, s }; }
function progressOf(w, now) {
  if (reduced.matches) return w.closing ? 0 : 1;
  if (w.closing) return 1 - ease(clamp((now - w.closing) / DUR_OUT, 0, 1));
  return ease(clamp((now - w.born) / DUR_IN, 0, 1));
}

// pointer: drag on empty space draws a box, drag inside a box moves it, the x closes it
let drag = null;
out.addEventListener('pointerdown', e => {
  const x = e.offsetX * state.dpr, y = e.offsetY * state.dpr;
  for (const w of [...state.wins].reverse()) {
    if (w.closing) continue;
    const b = closeBtn(w);
    if (x >= b.x && x <= b.x + b.s && y >= b.y && y <= b.y + b.s) { closeWin(w); return; }
  }
  unlockAudio();
  if ((currentMode().id === 'pinchrun' || currentMode().taps) && winAt(x, y)) { state.tapped = true; state.tapAt = { x, y }; return; }
  out.setPointerCapture(e.pointerId);
  const w = winAt(x, y);
  drag = w ? { kind: 'move', w, x, y, ox0: w.x0, oy0: w.y0, ox1: w.x1, oy1: w.y1 } : { kind: 'draw', x, y };
  if (!w) state.draft = { x0: x, y0: y, x1: x, y1: y, src: 'pointer' };
});
out.addEventListener('pointermove', e => {
  if (!drag) return;
  const x = e.offsetX * state.dpr, y = e.offsetY * state.dpr;
  if (drag.kind === 'draw') { state.draft.x1 = x; state.draft.y1 = y; }
  else {
    const dx = (x - drag.x) / state.W, dy = (y - drag.y) / state.H, w = drag.w;
    w.x0 = drag.ox0 + dx; w.x1 = drag.ox1 + dx; w.y0 = drag.oy0 + dy; w.y1 = drag.oy1 + dy;
  }
});
const endDrag = () => {
  if (drag?.kind === 'draw' && state.draft) {
    const d = state.draft;
    if (Math.abs(d.x1 - d.x0) > 30 * state.dpr && Math.abs(d.y1 - d.y0) > 30 * state.dpr) addWin(d.x0 / state.W, d.y0 / state.H, d.x1 / state.W, d.y1 / state.H);
  }
  state.draft = null; drag = null;
};
out.addEventListener('pointerup', endDrag);
out.addEventListener('pointercancel', endDrag);
out.addEventListener('dblclick', e => { const w = winAt(e.offsetX * state.dpr, e.offsetY * state.dpr); if (w) closeWin(w); });

// hands: pinch (thumb tip to index tip) with both hands to draw; release to place.
// Pinch both hands together inside a box to close it. Pinch with one hand inside a box and move to drag it.
function updatePinch(h) {
  const p = h.pts, size = Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y, p[0].z - p[9].z) || 1;
  const r = Math.hypot(p[4].x - p[8].x, p[4].y - p[8].y, p[4].z - p[8].z) / size;
  const was = h.pinch;
  h.pinch = was ? r < 0.55 : r < 0.28; // easy to keep a pinch, harder to start one
  const at = { x: (p[4].x + p[8].x) / 2, y: (p[4].y + p[8].y) / 2 };
  h.at = h.at ? { x: h.at.x + (at.x - h.at.x) * 0.6, y: h.at.y + (at.y - h.at.y) * 0.6 } : at;
  if (h.pinch && !was) h.pinchAt = performance.now();
}
// A hand that drops out of tracking for a moment keeps its pinch for this long.
const PINCH_MEMORY = 400;
// A two-hand box keeps drawing until both pinches have been gone for this long.
const DRAW_GRACE = 350;
const pinchMem = new Map();
function memPinch(label, now) {
  const m = pinchMem.get(label);
  return m && now - m.t < PINCH_MEMORY ? m : { pinch: false, pinchAt: undefined, at: undefined };
}
const gest = { two: null, one: null };
function handGestures(now) {
  const pinching = state.hands.filter(h => h.pinch);
  if (pinching.length === 2) {
    gest.one = null;
    const [a, b] = pinching;
    if (!gest.two) gest.two = { start: now };
    gest.two.a = a.at; gest.two.b = b.at; gest.two.lastBoth = now;
    state.draft = { x0: a.at.x, y0: a.at.y, x1: b.at.x, y1: b.at.y, src: 'hands' };
  } else if (gest.two && now - gest.two.lastBoth < DRAW_GRACE) {
    // a pinch flickered or a hand dropped out for a moment: keep the box as it was
    const g = gest.two;
    if (pinching.length === 1) {
      // keep following the hand that is still pinching
      const h = pinching[0], da = Math.hypot(h.at.x - g.a.x, h.at.y - g.a.y), db = Math.hypot(h.at.x - g.b.x, h.at.y - g.b.y);
      if (da < db) g.a = h.at; else g.b = h.at;
      state.draft = { x0: g.a.x, y0: g.a.y, x1: g.b.x, y1: g.b.y, src: 'hands' };
    }
  } else {
    if (gest.two) {
      const g = gest.two, held = now - g.start;
      const w = Math.abs(g.a.x - g.b.x), h = Math.abs(g.a.y - g.b.y);
      const min = Math.min(state.W, state.H) * 0.08;
      if (held > 220) {
        if (w > min && h > min) addWin(Math.min(g.a.x, g.b.x) / state.W, Math.min(g.a.y, g.b.y) / state.H, Math.max(g.a.x, g.b.x) / state.W, Math.max(g.a.y, g.b.y) / state.H);
        else if (Math.hypot(w, h) < min * 1.2) { const win = winAt((g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2); if (win) closeWin(win); }
      }
      gest.two = null;
      if (state.draft?.src === 'hands') state.draft = null;
    }
    if (pinching.length === 1) {
      const h = pinching[0];
      if (!gest.one && now - h.pinchAt > 250 && !currentMode().noPinchMove) {
        const w = winAt(h.at.x, h.at.y);
        gest.one = { label: h.label, w, x: h.at.x, y: h.at.y, ox0: w?.x0, oy0: w?.y0, ox1: w?.x1, oy1: w?.y1 };
      }
      if (gest.one?.w && gest.one.label === h.label) {
        const g = gest.one, dx = (h.at.x - g.x) / state.W, dy = (h.at.y - g.y) / state.H;
        g.w.x0 = g.ox0 + dx; g.w.x1 = g.ox1 + dx; g.w.y0 = g.oy0 + dy; g.w.y1 = g.oy1 + dy;
      }
    } else gest.one = null;
  }
}

// ---------- drawing ----------
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

function drawVideo() {
  const m = state.map;
  ctx.fillStyle = '#07050d'; ctx.fillRect(0, 0, state.W, state.H);
  if (!m) return;
  ctx.save();
  if (m.m) { ctx.translate(state.W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, m.ox, m.oy, m.vw * m.s, m.vh * m.s);
  ctx.restore();
}

function buildXray(now) {
  // skull (WebGL), bones (2D) and a cheap blurred copy of the bones for glow
  if (skull?.gl) {
    skull.clear();
    if (fresh('face')) for (const fc of state.face) skull.draw(fc.f, 1);
  }
  bctx.clearRect(0, 0, state.W, state.H);
  bctx.lineJoin = bctx.lineCap = 'round';
  const wrists = {};
  const pose = fresh('pose') ? state.pose : null;
  if (pose) {
    for (const h of state.hands) {
      const w = h.pts[0];
      const dl = Math.hypot(w.x - pose[15].x, w.y - pose[15].y), dr = Math.hypot(w.x - pose[16].x, w.y - pose[16].y);
      const sw = Math.hypot(pose[11].x - pose[12].x, pose[11].y - pose[12].y);
      if (Math.min(dl, dr) < sw * 0.35) wrists[dl < dr ? 'left' : 'right'] = w;
    }
    const f = state.face[0]?.f;
    drawBody(bctx, pose, { wrists, neckTop: f ? skullPoint(f, 0, 5.2, -6.5) : null });
  }
  if (fresh('hands')) for (const h of state.hands) drawHand(bctx, h.pts);
  gctx.clearRect(0, 0, glow.width, glow.height);
  gctx.drawImage(bones, 0, 0, glow.width, glow.height);
}

function drawTissue(now) {
  // darker silhouettes for flesh so the bones stand out
  ctx.fillStyle = 'rgba(6,2,16,0.42)';
  if (fresh('face')) for (const fc of state.face) {
    const f = fc.f;
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const a = i / 36 * Math.PI * 2;
      const p = skullPoint(f, Math.cos(a) * 8.0, -0.6 + Math.sin(a) * (Math.sin(a) > 0 ? 13.2 : 12.8), -2);
      i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
    }
    ctx.fill();
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(6,2,16,0.38)';
  if (fresh('hands')) for (const h of state.hands) {
    const p = h.pts, s = Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y);
    ctx.lineWidth = s * 0.28;
    for (const f of [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]]) {
      ctx.beginPath(); f.forEach((k, j) => j ? ctx.lineTo(p[k].x, p[k].y) : ctx.moveTo(p[k].x, p[k].y)); ctx.stroke();
    }
  }
  const P = fresh('pose') ? state.pose : null;
  if (P && P[11].v > 0.45 && P[12].v > 0.45) {
    const sw = Math.hypot(P[11].x - P[12].x, P[11].y - P[12].y);
    ctx.lineWidth = sw * 0.3;
    for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]])
      if (P[a].v > 0.45 && P[b].v > 0.45) { ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y); ctx.lineTo(P[b].x, P[b].y); ctx.stroke(); }
    const hipsOk = P[23].v > 0.45 && P[24].v > 0.45;
    const L = P[11], R = P[12];
    const down = hipsOk ? null : { x: 0, y: sw * 1.4 };
    const HL = hipsOk ? P[23] : { x: L.x + down.x, y: L.y + down.y }, HR = hipsOk ? P[24] : { x: R.x + down.x, y: R.y + down.y };
    ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.lineTo(R.x, R.y); ctx.lineTo(HR.x, HR.y); ctx.lineTo(HL.x, HL.y); ctx.closePath(); ctx.fill();
  }
}

function drawXray(r) {
  const now = performance.now();
  ctx.fillStyle = 'rgba(14,6,32,0.55)'; ctx.fillRect(r.x, r.y, r.w, r.h);
  drawTissue(now);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.9; ctx.drawImage(glow, 0, 0, state.W, state.H);
  ctx.globalAlpha = 1;
  if (skull?.gl) ctx.drawImage(glc, 0, 0);
  ctx.drawImage(bones, 0, 0);
}
function drawWindowContent(w, env, M) {
  const r = winPx(w);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.globalAlpha *= env.fade;
  M.box(env, r, w);
  ctx.restore();
}

function drawChrome(w, a, now) {
  const r = winPx(w), d = state.dpr;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1 * d;
  ctx.setLineDash([3 * d, 4 * d]); ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h); ctx.setLineDash([]);
  // corner brackets
  const c = Math.min(18 * d, r.w / 4, r.h / 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2 * d;
  ctx.beginPath();
  for (const [x, y, sx, sy] of [[r.x, r.y, 1, 1], [r.x + r.w, r.y, -1, 1], [r.x, r.y + r.h, 1, -1], [r.x + r.w, r.y + r.h, -1, -1]]) {
    ctx.moveTo(x + sx * c, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * c);
  }
  ctx.stroke();
  // ruler ticks on the top edge
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1 * d;
  ctx.beginPath();
  const step = 12 * d;
  for (let x = r.x + c + step; x < r.x + r.w - c; x += step) { ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + ((Math.round((x - r.x) / step) % 5) ? 3 : 7) * d); }
  ctx.stroke();
  // close button
  const b = closeBtn(w);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(b.x, b.y, b.s, b.s);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5 * d;
  ctx.beginPath(); ctx.moveTo(b.x + 7 * d, b.y + 7 * d); ctx.lineTo(b.x + b.s - 7 * d, b.y + b.s - 7 * d);
  ctx.moveTo(b.x + b.s - 7 * d, b.y + 7 * d); ctx.lineTo(b.x + 7 * d, b.y + b.s - 7 * d); ctx.stroke();
  // readouts
  const an = state.angles, f = state.face[0]?.f;
  const fmt = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1).padStart(4, ' ');
  const lines = [
    ['YAW', an ? fmt(an.yaw) : '—'], ['PITCH', an ? fmt(an.pitch) : '—'], ['ROLL', an ? fmt(an.roll) : '—'],
    ['JAW', f ? `${Math.round(f.jaw / 0.6 * 100)}%` : '—'], ['HANDS', String(state.hands.length)],
    ['BODY', state.pose ? 'on' : '—'], ['SIZE', `${Math.round(r.w / d)}×${Math.round(r.h / d)}`]];
  ctx.font = `${10 * d}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textBaseline = 'top';
  const lw = 92 * d;
  const outside = r.x + r.w + lw + 8 * d < state.W;
  const tx = outside ? r.x + r.w + 8 * d : r.x + 8 * d, ty = outside ? r.y + 2 * d : r.y + 30 * d;
  lines.forEach(([k, v], i) => {
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(k, tx, ty + i * 13 * d);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textAlign = 'right'; ctx.fillText(v, tx + lw - 6 * d, ty + i * 13 * d); ctx.textAlign = 'left';
  });
  ctx.restore();
}

function drawDraft() {
  const d = state.draft; if (!d) return;
  const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
  ctx.save();
  ctx.fillStyle = 'rgba(200,170,255,0.08)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(230,215,255,0.9)'; ctx.lineWidth = 1.5 * state.dpr;
  ctx.setLineDash([5 * state.dpr, 4 * state.dpr]); ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function drawCursors() {
  const d = state.dpr;
  for (const h of state.hands) {
    if (!h.at) continue;
    ctx.save();
    ctx.strokeStyle = h.pinch ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5 * d;
    ctx.beginPath(); ctx.arc(h.at.x, h.at.y, (h.pinch ? 7 : 10) * d, 0, 7); ctx.stroke();
    if (h.pinch) { ctx.fillStyle = 'white'; ctx.beginPath(); ctx.arc(h.at.x, h.at.y, 2.5 * d, 0, 7); ctx.fill(); }
    ctx.restore();
  }
}

function drawGuides(now) {
  if (!state.guides) return;
  const d = state.dpr;
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const dot = p => ctx.fillRect(p.x - 1.5 * d, p.y - 1.5 * d, 3 * d, 3 * d);
  if (fresh('face')) for (const fc of state.face) for (const i of [10, 33, 263, 1, 13, 14, 152, 234, 454, 61, 291]) dot(fc.pts[i]);
  for (const h of state.hands) h.pts.forEach(dot);
  if (state.pose) state.pose.forEach(p => p.v > 0.45 && dot(p));
  ctx.restore();
}

let fpsT = 0, fpsN = 0;
function loop(now) {
  if (!state.running) return;
  state.map = videoMap();
  try { track(now); } catch (e) { console.error(e); }
  handGestures(now);
  drawVideo();
  const live = state.wins.filter(w => progressOf(w, now) > 0 || !w.closing);
  state.wins = live;
  const M = currentMode();
  const env = { ctx, W: state.W, H: state.H, dpr: state.dpr, now, face: fresh('face') ? state.face : [], hands: fresh('hands') ? state.hands : [],
    pose: fresh('pose') ? state.pose : null, seg: M.needs?.seg && fresh('seg') ? state.seg : null,
    fade: reduced.matches ? 1 : ease(clamp((now - state.modeT) / 220, 0, 1)), drawVideo: drawVideoOn, scratch: () => scratchC, tapped: state.tapped, tapAt: state.tapAt, reduced: reduced.matches, handFrame: state.seen.hands };
  state.tapped = false; state.tapAt = null;
  if (M.needs?.seg && !segTask) { $('perf').textContent = 'Loading the person mask…'; }
  if (live.length || M.frame) try { M.frame?.(env); } catch (e) { console.error(e); }
  if (M.before) M.before(env, live.map(w => { const a = progressOf(w, now), r = winPx(w); return a > 0 ? r : { x: 0, y: 0, w: 0, h: 0 }; }));
  for (const w of live) {
    const a = progressOf(w, now);
    if (a <= 0) continue;
    ctx.save();
    ctx.globalAlpha = a;
    if (a < 1) { const r = winPx(w), cx = r.x + r.w / 2, cy = r.y + r.h / 2, s = 0.96 + 0.04 * a; ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); }
    try { drawWindowContent(w, env, M); } catch (e) { console.error(e); }
    drawChrome(w, 1, now);
    ctx.restore();
  }
  drawDraft();
  drawCursors();
  drawGuides(now);
  fpsN++; if (now - fpsT > 1000) { state.fps = fpsN * 1000 / (now - fpsT); fpsN = 0; fpsT = now; $('perf').textContent = `${Math.round(state.fps)} fps · ${detectors?.gpu ? 'GPU' : 'CPU'}`; }
  requestAnimationFrame(loop);
}

// ---------- UI ----------
let hintTimer = 0;
function showHint() {
  const h = $('hint'); h.classList.add('on');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('on'), 9000);
}
$('go').addEventListener('click', () => { unlockAudio(); startCamera(); });
$('file').addEventListener('change', e => startFile(e.target.files[0]));
$('file2').addEventListener('change', e => startFile(e.target.files[0]));
$('clear').addEventListener('click', () => state.wins.forEach(closeWin));
$('fill').addEventListener('click', () => addWin(0.015, 0.015, 0.985, 0.985));
$('guides').addEventListener('click', e => { state.guides = !state.guides; e.currentTarget.setAttribute('aria-pressed', state.guides); });
$('mirror').addEventListener('click', e => { state.mirror = !state.mirror; e.currentTarget.setAttribute('aria-pressed', state.mirror); });
$('flip').addEventListener('click', () => { state.facing = state.facing === 'user' ? 'environment' : 'user'; startCamera(); });
$('full').addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); });
$('help').addEventListener('click', () => { openSheet(false); $('helpcard').classList.toggle('on'); });
$('helpclose').addEventListener('click', () => $('helpcard').classList.remove('on'));
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Backspace' || e.key === 'Delete') { const w = [...state.wins].reverse().find(w => !w.closing); if (w) closeWin(w); }
  else if (e.key === 'c') state.wins.forEach(closeWin);
  else if (e.key === 'g') $('guides').click();
  else if (e.key === 'm') $('mirror').click();
  else if (e.key === 'f') $('full').click();
  else if (e.key === '?' || e.key === 'h') $('help').click();
  else if (e.key === 'Escape') openSheet(false);
});
const DESC = {
  frame: 'Dims everything outside your boxes', boxes: 'Shows the points the trackers follow', xray: 'Skull, hand bones, ribs and spine',
  face: 'A glowing wire mesh over your face', smoke: 'Smoke from your fingertips and mouth', cloak: 'You turn invisible',
  clones: 'Copies of you follow behind', cutouts: 'You as a paper cut-out',
  harp: 'Play strings with your fingertips (sound)', armflap: 'Wings on your arms; step back',
  pinchrun: 'Runner game: pinch or tap to jump', handfilm: 'A film strip of your hand', drums: 'Air drum kit: strike or tap the pads (sound)', wall: 'Knock bricks out of a wall',
};
const grid = $('modegrid');
grid.innerHTML = ALL_MODES.map(m => `<button data-mode="${m.id}" aria-current="${m.id === state.mode}"><b>${m.label}</b><span>${DESC[m.id] || ''}</span></button>`).join('');
function openSheet(on) {
  $('sheet').classList.toggle('on', on); $('sheetbg').classList.toggle('on', on);
  $('sheet').setAttribute('aria-hidden', !on); $('modebtn').setAttribute('aria-expanded', on);
  if (on) $('helpcard').classList.remove('on');
}
$('modebtn').addEventListener('click', () => openSheet(!$('sheet').classList.contains('on')));
$('sheetclose').addEventListener('click', () => openSheet(false));
$('sheetbg').addEventListener('click', () => openSheet(false));
grid.addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) { unlockAudio(); setMode(b.dataset.mode); openSheet(false); } });
document.querySelector('#sheet .more').addEventListener('click', e => {
  const a = e.target.closest('button[data-act]')?.dataset.act; if (!a) return;
  if (a === 'file') $('file2').click(); else $(a).click();
  if (a !== 'guides' && a !== 'mirror') openSheet(false);
});
{ const h = location.hash.slice(1); if (ALL_MODES.some(m => m.id === h)) { state.mode = ''; setMode(h); $('hint').classList.remove('on'); } }
skullTex(); // draw the skull textures while the page is idle

// test hook (used only by automated checks)
window.__xray = { state, startFile, startCamera, setTestHands: list => { state.testHands = list; } };
