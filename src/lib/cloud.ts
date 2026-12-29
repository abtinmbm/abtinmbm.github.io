// Dense point-cloud renderer. Each point is a real data sample (see DESIGN.md, "Centrepiece").
// Drag to orbit; points near the cursor lift and brighten; scenes morph into each other.

export const SIGNAL = '#ff3b2f';
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Project colours: levels above 2 in Buf.s. Red stays the signal, so none of these come near it.
const T = { green: 3, yellow: 4, blue: 5, amber: 6, teal: 7, map: 8, cell: 9 };
const TINT: [number, number, number][] = [
  [74, 190, 110], [240, 190, 60], [64, 150, 240], [238, 176, 72], [66, 200, 180], [120, 165, 255],
  [110, 160, 235], [90, 195, 190], [170, 150, 235], [215, 185, 110], [120, 200, 140], [140, 180, 220], [200, 150, 210], [170, 190, 110], [95, 175, 215], [190, 170, 150],
];

export interface Buf { N: number; x: Float32Array; y: Float32Array; z: Float32Array; l: Float32Array; s: Uint8Array }
export const buf = (N: number): Buf => ({ N, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), l: new Float32Array(N), s: new Uint8Array(N) });
/** A label pinned to a point in the scene; it turns with the cloud. */
export interface Label { x: number; y: number; z: number; t: string; sig?: boolean; align?: CanvasTextAlign; tick?: boolean; dx?: number; dy?: number }
export interface Cam { yaw: number; pitch: number; dist: number; zoom: number; cx: number; cy: number }

export class Cloud {
  c: HTMLCanvasElement; g: CanvasRenderingContext2D; N: number; size: number;
  A: Buf; B: Buf; m = 0; stag: Float32Array;
  cam: Cam = { yaw: -0.4, pitch: 0.42, dist: 4.6, zoom: 1, cx: 0.5, cy: 0.5 };
  user = { yaw: 0, pitch: 0 };
  ptr: [number, number] | null = null;
  dpr = 1; dragging = false;
  private bins: number[][] = [];
  private sigBin: number[] = [];
  private red: number[][] = [];
  private tint = new Map<number, number[]>();
  labels: Label[] = []; labelAlpha = 0;

  constructor(canvas: HTMLCanvasElement, opts: { N?: number; size?: number; surface?: EventTarget; skip?: string } = {}) {
    this.c = canvas; this.g = canvas.getContext('2d')!;
    this.N = opts.N ?? 23040; this.size = opts.size ?? 1.25;
    this.A = buf(this.N); this.B = buf(this.N);
    this.stag = new Float32Array(this.N).map(() => Math.random());
    this.resize();
    this.bindDrag(opts.surface ?? canvas, opts.skip);
  }
  resize() {
    const r = this.c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    this.dpr = dpr; this.c.width = Math.max(1, Math.round(r.width * dpr)); this.c.height = Math.max(1, Math.round(r.height * dpr));
  }
  private bindDrag(surface: EventTarget, skip?: string) {
    let down: { x: number; y: number; yaw: number; pitch: number } | null = null;
    surface.addEventListener('pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (skip && (e.target as Element)?.closest?.(skip)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, yaw: this.user.yaw, pitch: this.user.pitch };
      this.dragging = true; document.documentElement.classList.add('dragging');
    });
    surface.addEventListener('pointermove', (ev) => {
      const e = ev as PointerEvent, r = this.c.getBoundingClientRect();
      this.ptr = e.pointerType === 'mouse' ? [(e.clientX - r.left) * this.dpr, (e.clientY - r.top) * this.dpr] : null;
      if (!down) return;
      this.user.yaw = down.yaw + (e.clientX - down.x) * 0.006;
      if (e.pointerType === 'mouse') this.user.pitch = clamp(down.pitch + (e.clientY - down.y) * 0.004, -0.35, 0.9);
    });
    const up = () => { down = null; this.dragging = false; document.documentElement.classList.remove('dragging'); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    document.addEventListener('pointerleave', () => { this.ptr = null; });
  }
  /** Draw the morph from A (m = 0) to B (m = 1). */
  draw() {
    const { g, N, A, B, stag, cam, user, dpr } = this;
    if (!this.dragging) { user.yaw *= 0.985; user.pitch *= 0.985; }
    const W = this.c.width, H = this.c.height;
    g.clearRect(0, 0, W, H);
    const yaw = cam.yaw + user.yaw, pitch = clamp(cam.pitch + user.pitch, -0.3, 1.45);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = Math.min(W, H * 1.9) * 0.36 * cam.zoom, ox = W * cam.cx, oy = H * cam.cy, D = cam.dist;
    const L = 12;
    if (!this.bins.length) for (let b = 0; b <= L; b++) this.bins.push([]);
    for (const b of this.bins) b.length = 0;
    this.sigBin.length = 0;
    if (!this.red.length) for (let b = 0; b <= L; b++) this.red.push([]);
    for (const b of this.red) b.length = 0;
    for (const b of this.tint.values()) b.length = 0;
    const m = this.m, ptr = this.ptr, R = 110 * dpr, R2 = R * R;
    for (let i = 0; i < N; i++) {
      const k = m <= 0 ? 0 : m >= 1 ? 1 : ease(clamp(m * 1.6 - stag[i] * 0.6));
      let l = k === 0 ? A.l[i] : k === 1 ? B.l[i] : lerp(A.l[i], B.l[i], k);
      if (l < 0.03) continue;
      const x = lerp(A.x[i], B.x[i], k), y = lerp(A.y[i], B.y[i], k), z = lerp(A.z[i], B.z[i], k);
      const sig = k < 0.5 ? A.s[i] : B.s[i];
      const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = D / (D - z2);
      if (f <= 0) continue;
      let px = ox + x1 * f * scale, py = oy - y2 * f * scale;
      if (ptr) {
        const dx = px - ptr[0], dy = py - ptr[1], d2 = dx * dx + dy * dy;
        if (d2 < R2) { const q = 1 - Math.sqrt(d2) / R, e = q * q; py -= e * 26 * dpr; px += dx * e * 0.18; l = Math.min(1, l + e * 0.55); }
      }
      const sz = Math.max(dpr * 0.8, this.size * dpr * f * (0.55 + l * 0.7));
      if (sig === 1) { this.sigBin.push(px, py, sz); continue; }
      if (sig === 2) { this.red[Math.min(L, Math.round(l * L))].push(px, py, sz); continue; }
      if (sig > 2) { const q = sig * 16 + Math.min(L, Math.round(l * L)); let b = this.tint.get(q); if (!b) this.tint.set(q, (b = [])); b.push(px, py, sz); continue; }
      this.bins[Math.min(L, Math.round(l * L))].push(px, py, sz);
    }
    for (let b = 1; b <= L; b++) {
      const arr = this.bins[b]; if (!arr.length) continue;
      const v = Math.round(lerp(46, 245, (b - 1) / (L - 1)));
      g.fillStyle = `rgb(${v},${v},${v})`;
      for (let j = 0; j < arr.length; j += 3) g.fillRect(arr[j], arr[j + 1], arr[j + 2], arr[j + 2]);
    }
    for (let b = 1; b <= L; b++) {
      const arr = this.red[b]; if (!arr.length) continue;
      const k = (b - 1) / (L - 1);
      g.fillStyle = `rgb(${Math.round(lerp(70, 255, k))},${Math.round(lerp(14, 72, k))},${Math.round(lerp(10, 58, k))})`;
      for (let j = 0; j < arr.length; j += 3) g.fillRect(arr[j], arr[j + 1], arr[j + 2], arr[j + 2]);
    }
    for (const [q, arr] of this.tint) {
      if (!arr.length) continue;
      const k = 0.2 + 0.8 * ((q % 16) / L), c = TINT[(q >> 4) - 3];
      g.fillStyle = `rgb(${c.map((v) => Math.round(v * k)).join()})`;
      for (let j = 0; j < arr.length; j += 3) g.fillRect(arr[j], arr[j + 1], arr[j + 2], arr[j + 2]);
    }
    if (this.labels.length && this.labelAlpha > 0.01) {
      g.save(); g.globalAlpha = this.labelAlpha; g.font = `${11 * dpr}px "Geist Mono", ui-monospace, monospace`; g.textBaseline = 'middle';
      for (const lb of this.labels) {
        const x1 = lb.x * cy - lb.z * sy, z1 = lb.x * sy + lb.z * cy;
        const y2 = lb.y * cp - z1 * sp, z2 = lb.y * sp + z1 * cp, f = D / (D - z2);
        if (f <= 0) continue;
        const px = ox + x1 * f * scale, py = oy - y2 * f * scale;
        g.fillStyle = lb.sig ? SIGNAL : '#8e8e8e'; g.strokeStyle = g.fillStyle;
        if (lb.tick) { g.fillRect(px - dpr, py - dpr, 2 * dpr, 2 * dpr); }
        g.textAlign = lb.align ?? 'left';
        const dx = (lb.dx ?? (lb.align === 'right' ? -8 : lb.align === 'center' ? 0 : 8)) * dpr;
        g.fillText(lb.t, px + dx, py + (lb.dy ?? (lb.align === 'center' ? 14 : 0)) * dpr);
      }
      g.restore();
    }
    if (this.sigBin.length) {
      g.fillStyle = SIGNAL; const a = this.sigBin;
      for (let j = 0; j < a.length; j += 3) g.fillRect(a[j] - a[j + 2] * 0.4, a[j + 1] - a[j + 2] * 0.4, a[j + 2] * 1.8, a[j + 2] * 1.8);
    }
  }
}

/* ------------------------------------------------------------------ scenes */
function grid(N: number, aspect: number) {
  const cols = Math.round(Math.sqrt(N * aspect)), rows = Math.ceil(N / cols);
  return (i: number): [number, number] => [(i % cols) / (cols - 1), Math.floor(i / cols) / (rows - 1)];
}
const hash = (i: number) => ((i * 2654435761) % 4294967296) / 4294967296;

export interface Spec { cols: number; bands: number; split: number; v: number[]; _s?: Float32Array }
function specSampler(spec: Spec) {
  if (!spec._s) {
    const { cols: T, bands: B, v } = spec, o = new Float32Array(T * B);
    for (let i = 0; i < T; i++) for (let b = 0; b < B; b++) {
      let a = 0, w = 0;
      for (let k = -1; k <= 1; k++) { const ii = i + k; if (ii < 0 || ii >= T || (ii < spec.split) !== (i < spec.split)) continue; const ww = k ? 0.5 : 1; a += v[ii * B + b] * ww; w += ww; }
      o[i * B + b] = a / w / 255;
    }
    spec._s = o;
  }
  const { cols: T, bands: B } = spec, S = spec._s;
  return (tu: number, bv: number) => {
    const x = tu * (T - 1), y = bv * (B - 1), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const i1 = Math.min(T - 1, i + 1), j1 = Math.min(B - 1, j + 1);
    return lerp(lerp(S[i * B + j], S[i1 * B + j], fx), lerp(S[i * B + j1], S[i1 * B + j1], fx), fy);
  };
}

/** Andon: the real spectrogram as a terrain. Time left to right, low bands at the front. */
export const BAND: [number, number] = [0.079, 0.327]; // 250 Hz and 1 kHz on the 48-band mel axis (50 Hz-8 kHz)
export function ridge(o: Buf, spec: Spec, playhead = -1, band = 0) {
  const at = specSampler(spec), uv = grid(o.N, 2.8), cols = spec.cols, perSec = cols / 20;
  for (let i = 0; i < o.N; i++) {
    const [u, v] = uv(i);
    const h = Math.pow(at(u, v), 1.7);
    o.x[i] = (u * 2 - 1) * 1.35; o.z[i] = (0.5 - v) * 0.95; o.y[i] = h * 0.62 - 0.3;
    let l = 0.16 + h * 0.84;
    const ti = u * (cols - 1);
    const inBand = v >= BAND[0] - 0.01 && v <= BAND[1] + 0.01;
    if (band > 0) l = inBand ? Math.min(1, l + band * 0.25) : l * (1 - band * 0.7);
    const head = playhead >= 0 && Math.abs(ti - playhead) < 0.7;
    if (head) l = Math.max(l, 0.95);
    o.l[i] = l;
    // The surface shows what the light showed at that moment (times as in field.ts).
    o.s[i] = head ? 0 : ti < 12.29 * perSec ? T.green : ti < 13.31 * perSec ? T.yellow : 2;
  }
}

/** GitHub calendar, standing like GitHub's own graph: weeks left to right, Sunday on the top row.
    Each day is a square; days with contributions are red bars that reach toward the viewer,
    longer and brighter red with more contributions. Drag sideways to see their depth. */
export interface Calendar { start: string; end: string; total: number; max: number; counts: number[] }
export const CAL = { pitch: 2.7 / 53, deep: 0.22 };
export const calHW = CAL.pitch * 0.34;
export const calX = (week: number, weeks: number) => (week - (weeks - 1) / 2) * CAL.pitch;
export const calY = (day: number) => (3 - day) * CAL.pitch;
/** Width and height of the grid's squares, edge to edge. */
export const calSpan = (weeks: number): [number, number] => [(weeks - 1) * CAL.pitch + 2 * calHW, 6 * CAL.pitch + 2 * calHW];
export function calendar(o: Buf, d: Calendar, p = 1) {
  const n = d.counts.length, weeks = Math.ceil(n / 7), hw = calHW, FLOOR = 16, CAP = 36;
  const h = d.counts.map((c) => (c ? (0.12 + 0.88 * Math.sqrt(c / d.max)) * CAL.deep : 0));
  // Every day gets a 4x4 tile; the rest of the points go to the bars, in proportion to their surface.
  const area = h.map((v) => (v ? v * 4 + hw * 2 : 0)), sum = area.reduce((a, b) => a + b, 0) || 1;
  const spare = Math.max(0, o.N - n * FLOOR);
  const cnt = area.map((a) => (a ? Math.max(CAP + 16, Math.floor((a / sum) * spare)) : 0));
  const g = (q: number, k: number) => ((q % k) / (k - 1)) * 2 - 1;
  let i = 0;
  for (let k = 0; k < n; k++) {
    const cx = calX(Math.floor(k / 7), weeks), cy = calY(k % 7);
    for (let j = 0; j < FLOOR && i < o.N; j++, i++) {
      o.x[i] = cx + g(j, 4) * hw; o.y[i] = cy + g(Math.floor(j / 4), 4) * hw; o.z[i] = 0;
      o.l[i] = d.counts[k] ? 0 : 0.17; o.s[i] = 0;
    }
    if (!h[k]) continue;
    const top = h[k] * ease(clamp(p * 1.4 - (k / n) * 0.4));
    const l = 0.38 + 0.62 * Math.pow(d.counts[k] / d.max, 0.55);
    const sideN = cnt[k] - CAP, rows = Math.max(1, Math.ceil(sideN / 16));
    for (let j = 0; j < cnt[k] && i < o.N; j++, i++) {
      // A 6x6 face toward the viewer, then four sides in ordered rows: a solid bar, not a haze.
      let x: number, y: number, z: number;
      if (j >= sideN) { const q = j - sideN; x = g(q, 6) * hw; y = g(Math.floor(q / 6), 6) * hw; z = top; }
      else { const side = j % 4, s = g(j >> 2, 4) * hw; z = ((Math.floor(j / 16) + 0.5) / rows) * top;
        [x, y] = side === 0 ? [s, hw] : side === 1 ? [-s, -hw] : side === 2 ? [hw, -s] : [-hw, s]; }
      o.x[i] = cx + x; o.y[i] = cy + y; o.z[i] = z;
      o.l[i] = top > 0.002 ? l * (0.8 + 0.2 * (z / top)) : 0; o.s[i] = 2;
    }
  }
  for (; i < o.N; i++) { o.x[i] = 0; o.y[i] = 0; o.z[i] = 0; o.l[i] = 0; o.s[i] = 0; }
}

export interface Stages { w: number; h: number; stages: { photos: number; v: number[] }[] }
/** Image Stitcher: the five saved maps on the ground; progress grows them 20 -> 91 photos. */
export function stitch(o: Buf, st: Stages, p = 1) {
  const uv = grid(o.N, st.w / st.h), n = st.stages.length;
  const k = clamp(p) * (n - 1), i0 = Math.floor(k), i1 = Math.min(n - 1, i0 + 1), f = k - i0;
  const a = st.stages[i0].v, b = st.stages[i1].v, sc = 1.25;
  for (let i = 0; i < o.N; i++) {
    const [u, v] = uv(i);
    const j = Math.min(st.h - 1, Math.round(v * (st.h - 1))) * st.w + Math.min(st.w - 1, Math.round(u * (st.w - 1)));
    const va = a[j] / 255, vb = b[j] / 255;
    const val = va === 0 && vb > 0 ? (f > hash(i) ? vb : 0) : lerp(va, vb, f);
    const c = val > 0 ? clamp((val - 0.36) / 0.34) : 0;
    o.x[i] = (u - 0.5) * 2 * sc; o.z[i] = (v - 0.5) * 2 * sc * (st.h / st.w); o.y[i] = -0.3 + c * 0.06;
    o.l[i] = val > 0 ? 0.08 + Math.pow(c, 1.25) * 0.92 : 0; o.s[i] = T.map;
  }
  return st.stages[f > 0.5 ? i1 : i0].photos;
}

export interface LloydRun { iterations: number; frames: { p: Record<string, [number, number]> }[] }
/** Lloyd's algorithm: the real run's Voronoi cells in the L-shaped field. */
export function lloyd(o: Buf, run: LloydRun, p = 1) {
  const uv = grid(o.N, 1), F = run.frames, k = clamp(p) * (F.length - 1), i0 = Math.floor(k), i1 = Math.min(F.length - 1, i0 + 1), f = k - i0;
  const P = Object.keys(F[0].p).map((id) => [lerp(F[i0].p[id][0], F[i1].p[id][0], f), lerp(F[i0].p[id][1], F[i1].p[id][1], f)]);
  for (let i = 0; i < o.N; i++) {
    const [u, v] = uv(i), wx = u * 200, wy = (1 - v) * 200;
    o.x[i] = (u - 0.5) * 2.2; o.z[i] = (v - 0.5) * 2.2; o.y[i] = -0.3; o.s[i] = 0;
    if (wx > 100 && wy > 100) { o.l[i] = 0; continue; }
    let d1 = Infinity, d2 = Infinity, own = 0;
    for (let q = 0; q < P.length; q++) { const d = Math.hypot(P[q][0] - wx, P[q][1] - wy); if (d < d1) { d2 = d1; d1 = d; own = q; } else if (d < d2) d2 = d; }
    const edge = d2 - d1 < 1.6, site = d1 < 3.2;
    const border = wx < 1.4 || wy < 1.4 || wx > 198.6 || wy > 198.6 || (wx > 98.6 && wy > 98.6);
    o.l[i] = site ? 1 : edge ? 0.78 : border ? 0.5 : 0.1 + 0.1 * (1 - Math.min(1, d1 / 50));
    if (!site && !edge && !border) { o.s[i] = T.cell + (own % 10); o.l[i] += 0.3; }
    if (site) o.y[i] += 0.04 * (1 - d1 / 3.2);
  }
  return i1;
}

interface Photo { drone: string; at: [number, number]; rejected: boolean; done_t: number; footprint: [number, number][]; x0?: number; x1?: number; y0?: number; y1?: number }
export interface SurveyRun {
  boundary: [number, number][]; planned: Record<string, [number, number][]>; photos: Photo[];
  events: { t: number; kind: string }[];
  frames: { t: number; covered: number; done: number; total: number; drones: Record<string, { at: [number, number] }> }[];
  _ph?: Required<Photo>[];
}
const DRONE: Record<string, number> = { 'drone-01': T.blue, 'drone-02': T.amber, 'drone-03': T.teal };
/** Survey Executive: coverage from accepted photos, routes and drones; losses in the signal colour. */
export function survey(o: Buf, run: SurveyRun, p = 1) {
  const [xa, ya] = run.boundary[0], [xb, yb] = run.boundary[2], W = xb - xa, H = yb - ya;
  const uv = grid(o.N, W / H), tEnd = run.frames[run.frames.length - 1].t, now = clamp(p) * tEnd;
  let fr = run.frames[0]; for (const x of run.frames) { if (x.t <= now) fr = x; else break; }
  const killedAt = run.events.find((e) => e.kind === 'killed')?.t ?? Infinity;
  run._ph ??= run.photos.map((ph) => ({ ...ph, x0: Math.min(...ph.footprint.map((q) => q[0])), x1: Math.max(...ph.footprint.map((q) => q[0])), y0: Math.min(...ph.footprint.map((q) => q[1])), y1: Math.max(...ph.footprint.map((q) => q[1])) }));
  const photos = run._ph.filter((ph) => ph.done_t <= now);
  const routes = Object.values(run.planned);
  const sc = 1.15, ar = H / W;
  for (let i = 0; i < o.N; i++) {
    const [u, v] = uv(i), wx = xa + u * W, wy = yb - v * H;
    o.x[i] = (u - 0.5) * 2 * sc; o.z[i] = (v - 0.5) * 2 * sc * ar; o.y[i] = -0.3; o.s[i] = 0;
    let l = 0;
    if (u < 0.006 || u > 0.994 || v < 0.005 || v > 0.995) l = 0.55;
    for (const ph of photos) {
      if (ph.rejected) { if (Math.hypot(ph.at[0] - wx, ph.at[1] - wy) < 0.7) { l = 1; o.s[i] = 1; } continue; }
      if (l < 0.26 && wx >= ph.x0 && wx <= ph.x1 && wy >= ph.y0 && wy <= ph.y1) { l = 0.46; o.s[i] = DRONE[ph.drone]; }
    }
    if (l < 0.46) o.s[i] = 0;
    for (const r of routes) for (const [rx, ry] of r) if (Math.abs(rx - wx) < 0.45 && Math.abs(ry - wy) < 0.45) l = Math.max(l, 0.6);
    for (const [id, d] of Object.entries(fr.drones)) {
      if (Math.hypot(d.at[0] - wx, d.at[1] - wy) < 1.3) { l = 1; o.s[i] = 0; if (id === 'drone-02' && now >= killedAt) o.s[i] = 1; else o.y[i] += 0.05; }
    }
    o.l[i] = l;
  }
  return { covered: fr.covered, done: fr.done, total: fr.total };
}

export interface Curls { dt: number; angle: number[]; _reps?: number[] }
/** Dose Coach: the elbow angle from the wrist sensor as a ribbon over time, with the 100° line a rep must reach. */
export function curls(o: Buf, d: Curls, p = 1) {
  const n = d.angle.length, max = 130, now = clamp(p) * (n - 1);
  if (!d._reps) { // a rep is counted when the angle rises through 100° after dropping below 25°
    const reps: number[] = []; let armed = true;
    d.angle.forEach((a, i) => { if (a < 25) armed = true; if (armed && a >= 100) { reps.push(i); armed = false; } });
    d._reps = reps;
  }
  const nTrace = Math.floor(o.N * 0.55), nShadow = Math.floor(o.N * 0.15), nLine = Math.floor(o.N * 0.1);
  const X = (s: number) => (s / (n - 1)) * 2.7 - 1.35, Y = (a: number) => -0.3 + (a / max) * 0.95;
  const at = (s: number) => { const s0 = Math.floor(s); return lerp(d.angle[s0], d.angle[Math.min(n - 1, s0 + 1)], s - s0); };
  for (let i = 0; i < o.N; i++) {
    o.s[i] = 0;
    if (i < nTrace) { // the angle itself: a dense line with a little thickness
      const s = (i / nTrace) * (n - 1), a = at(s);
      o.x[i] = X(s); o.y[i] = Y(a) + (hash(i) - 0.5) * 0.014; o.z[i] = (hash(i * 7 + 3) - 0.5) * 0.03;
      o.l[i] = s <= now ? 0.5 + (a / max) * 0.5 : 0;
      if (a >= 100) o.s[i] = T.green; // past the line a rep must reach
    } else if (i < nTrace + nShadow) { // its shadow on the floor
      const s = ((i - nTrace) / nShadow) * (n - 1);
      o.x[i] = X(s); o.y[i] = -0.3; o.z[i] = (hash(i) - 0.5) * 0.03;
      o.l[i] = s <= now ? 0.1 + (at(s) / max) * 0.12 : 0;
    } else if (i < nTrace + nShadow + nLine) { // the 100 degree line a rep must reach
      const u = (i - nTrace - nShadow) / nLine;
      o.x[i] = u * 2.7 - 1.35; o.y[i] = Y(100); o.z[i] = 0;
      o.l[i] = (i % 4 === 0) ? 0.45 : 0;
    } else { // a sparse floor grid
      const k = i - nTrace - nShadow - nLine, cols = 120, u = (k % cols) / (cols - 1), v = Math.floor(k / cols) / 6;
      o.x[i] = u * 2.7 - 1.35; o.y[i] = -0.3; o.z[i] = (v - 0.5) * 0.6;
      o.l[i] = v <= 1 ? 0.09 : 0;
    }
  }
  const done = d._reps.filter((r) => r <= now).length;
  return { reps: done, total: d._reps.length, angle: Math.round(d.angle[Math.round(now)]), t: (now * d.dt) };
}

/** Daruma: the robot's 3D model, moved by the simulated 0.3 N·s push. pts holds x, y, z (tenths of a millimetre from the
    axle; x is forward), brightness and whether the point turns with the wheels. */
export interface PushRun { dt: number; push: number; r: number; tilt: number[]; x: number[]; v: number[]; pts: number[] }
export const DARUMA = { scale: 8.4, floor: -0.62, end: 3.2, com: 0.0432 };
const noise = (q: number) => { const v = Math.sin(q * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
export function daruma(o: Buf, d: PushRun, p = 1) {
  const { scale: S, floor, end, com } = DARUMA, now = clamp(p) * end, k = Math.min(d.tilt.length - 1.001, now / d.dt), i0 = Math.floor(k), f = k - i0;
  const deg = lerp(d.tilt[i0], d.tilt[i0 + 1], f), x0 = lerp(d.x[i0], d.x[i0 + 1], f) / 1000;
  const a = (deg * Math.PI) / 180, w = x0 / d.r, ca = Math.cos(a), sa = Math.sin(a), cw = Math.cos(w), sw = Math.sin(w);
  const nBot = Math.min(d.pts.length / 5, Math.floor(o.N * 0.83)), nArrow = Math.floor(o.N * 0.025), nFloor = o.N - nBot - nArrow;
  const Y = (y: number) => floor + (y + d.r) * S;
  for (let i = 0; i < nBot; i++) { // the robot: the body leans about the axle, the wheels roll without slipping
    const j = i * 5, px = d.pts[j] / 1e4, py = d.pts[j + 1] / 1e4, spin = d.pts[j + 4] === 1, c = spin ? cw : ca, s = spin ? sw : sa;
    o.x[i] = (px * c + py * s + x0) * S; o.y[i] = Y(py * c - px * s); o.z[i] = (d.pts[j + 2] / 1e4) * S;
    o.l[i] = d.pts[j + 3] / 100; o.s[i] = spin && Math.hypot(px, py) < 0.0265 ? T.blue : 0; // the real rims are blue
  }
  // The push: an arrow at the height of the body's centre of mass, in the signal colour.
  const near = now < d.push ? clamp((now - 0.45) / 0.55) : 1, on = now > 0.45 && now < d.push + 0.35, tip = (x0 - 0.05 - (1 - near) * 0.05) * S;
  for (let q = 0; q < nArrow; q++) {
    const i = nBot + q, u = noise(q), head = q % 2 === 0;
    const back = head ? Math.sqrt(u) * 0.02 : 0.018 + u * 0.05, wide = head ? back * 0.5 : 0.002, ang = noise(q + 0.5) * Math.PI * 2;
    o.x[i] = tip - back * S; o.y[i] = Y(com) + Math.cos(ang) * wide * S; o.z[i] = Math.sin(ang) * wide * S;
    o.l[i] = on ? 1 : 0; o.s[i] = 2;
  }
  // The floor: a line every 5 cm, so the distance rolled can be read.
  const nx = 13, nz = 9, hx = 0.3, hz = 0.2;
  for (let q = 0; q < nFloor; q++) {
    const i = nBot + nArrow + q, L = q % (nx + nz), t = Math.floor(q / (nx + nz)) / (nFloor / (nx + nz)) * 2 - 1;
    const across = L < nx, x = across ? (L / (nx - 1)) * 2 * hx - hx : t * hx, z = across ? t * hz : ((L - nx) / (nz - 1)) * 2 * hz - hz;
    o.x[i] = x * S; o.y[i] = floor; o.z[i] = z * S; o.s[i] = 0;
    o.l[i] = 0.2 * clamp(1.25 - Math.hypot(x / hx, z / hz) * 0.8);
  }
  return { t: now, tilt: deg, cm: x0 * 100 };
}
