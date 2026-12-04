// Lloyd playground: click to add drones, drag them, and watch Lloyd's algorithm spread them.
// A browser version of the same steps on a 2 m grid (the team's module clips exact Voronoi cells).
const root = document.querySelector<HTMLElement>('[data-lloyd-play]');
if (root) init(root);

type Drone = { x: number; y: number; px: number; py: number; trail: number[] };

function init(root: HTMLElement) {
  const cv = root.querySelector('canvas')!, g = cv.getContext('2d')!;
  const out = root.querySelector<HTMLElement>('[data-out]')!, say = root.querySelector<HTMLElement>('[data-say]')!;
  const runBtn = root.querySelector<HTMLButtonElement>('[data-act="run"]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const inL = (x: number, y: number) => x >= 0 && x <= 200 && y >= 0 && y <= 200 && !(x > 100 && y > 100);
  const S = 2, n = 100; // 2 m grid over the 200 m field
  const cell = new Int16Array(n * n).fill(-1), own = new Int16Array(n * n);
  const cx = new Float32Array(n * n), cy = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; cx[k] = S / 2 + i * S; cy[k] = S / 2 + j * S; if (inL(cx[k], cy[k])) cell[k] = 1; }

  let drones: Drone[] = [], iter = 0, moved = 0, settled = true, running = true, visible = false;
  let tween = 1, tStart = 0, lastStep = 0, meanD = 0, drag: Drone | null = null, hover: Drone | null = null;
  const MAX = 24, TW = reduce ? 0 : 200;

  const assign = (pos: (d: Drone) => [number, number]) => {
    let sum = 0, cnt = 0;
    const P = drones.map(pos);
    for (let k = 0; k < n * n; k++) {
      if (cell[k] < 0) continue;
      let best = 0, bd = Infinity;
      for (let d = 0; d < P.length; d++) { const dx = cx[k] - P[d][0], dy = cy[k] - P[d][1], q = dx * dx + dy * dy; if (q < bd) { bd = q; best = d; } }
      own[k] = best; sum += Math.sqrt(bd); cnt++;
    }
    return sum / cnt;
  };
  const changed = () => {
    iter = 0; settled = drones.length === 0; moved = 0;
    drones.forEach((d) => { d.px = d.x; d.py = d.y; d.trail = [d.x, d.y]; });
    if (reduce) while (!settled && iter < 400) step();
    report();
  };
  const step = () => {
    meanD = assign((d) => [d.x, d.y]);
    const sx = new Float64Array(drones.length), sy = new Float64Array(drones.length), c = new Float64Array(drones.length);
    for (let k = 0; k < n * n; k++) if (cell[k] >= 0) { const o = own[k]; sx[o] += cx[k]; sy[o] += cy[k]; c[o]++; }
    moved = 0;
    drones.forEach((d, i) => {
      d.px = d.x; d.py = d.y;
      if (c[i]) { d.x = sx[i] / c[i]; d.y = sy[i] / c[i]; }
      moved = Math.max(moved, Math.hypot(d.x - d.px, d.y - d.py));
      d.trail.push(d.x, d.y);
    });
    iter++; settled = moved < 0.1; // the module stops when no drone moves more than 10 cm
    tween = 0; tStart = performance.now();
    report();
    if (settled) say.textContent = `Settled after ${iter} steps with ${drones.length} drones.`;
  };
  const report = () => {
    if (!drones.length) { out.textContent = 'Click inside the field to add a drone.'; return; }
    if (!meanD) meanD = assign((d) => [d.x, d.y]);
    out.innerHTML = `<span>${drones.length} drone${drones.length > 1 ? 's' : ''}</span><span>step ${iter}</span><span${settled ? ' class="ok"' : ''}>${settled ? 'settled' : `moved up to ${moved.toFixed(1)} m`}</span><span>average distance to the nearest drone ${meanD.toFixed(1)} m</span>`;
  };

  /* layout */
  let W = 0, H = 0, dpr = 1, sc = 1, pad = 0;
  const resize = () => {
    const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = Math.round(r.width * dpr); H = cv.height = Math.round(r.height * dpr);
    pad = 10 * dpr; sc = (Math.min(W, H) - 2 * pad) / 200;
  };
  const toPx = (x: number, y: number): [number, number] => [pad + x * sc, pad + (200 - y) * sc];
  const toW = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * dpr - pad) / sc, 200 - ((e.clientY - r.top) * dpr - pad) / sc]; };
  const at = (d: Drone): [number, number] => { const k = tween >= 1 ? 1 : 1 - Math.pow(1 - tween, 3); return [d.px + (d.x - d.px) * k, d.py + (d.y - d.py) * k]; };
  const hit = (e: PointerEvent) => { const [x, y] = toW(e); return drones.find((d) => { const [a, b] = at(d); return Math.hypot(a - x, b - y) * sc < 14 * dpr; }) ?? null; };

  const draw = (now: number) => {
    tween = TW ? Math.min(1, (now - tStart) / TW) : 1;
    g.clearRect(0, 0, W, H);
    if (drones.length) assign(at);
    const dot = Math.max(1, 1.4 * dpr);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (cell[k] < 0) continue;
      const edge = drones.length > 1 && ((i + 1 < n && cell[k + 1] >= 0 && own[k + 1] !== own[k]) || (j + 1 < n && cell[k + n] >= 0 && own[k + n] !== own[k]));
      if (!edge && (i % 2 || j % 2)) continue;
      const [px, py] = toPx(cx[k], cy[k]);
      g.fillStyle = edge ? '#8e8e8e' : '#262626';
      g.fillRect(px - dot / 2, py - dot / 2, dot, dot);
    }
    g.strokeStyle = '#2a2a2a'; g.lineWidth = dpr; g.beginPath();
    [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200], [0, 0]].forEach(([x, y], i) => { const [a, b] = toPx(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); });
    g.stroke();
    g.strokeStyle = '#4a4a4a';
    for (const d of drones) {
      g.beginPath();
      for (let i = 0; i < d.trail.length - 2; i += 2) { const [a, b] = toPx(d.trail[i], d.trail[i + 1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }
      const [a, b] = toPx(...at(d)); g.lineTo(a, b); g.stroke();
    }
    for (const d of drones) {
      const [a, b] = toPx(...at(d)), s = 7 * dpr, hot = d === drag || d === hover;
      g.fillStyle = hot ? '#ff3b2f' : '#ededed'; g.fillRect(a - s / 2, b - s / 2, s, s);
      if (d.trail.length > 2) { const [sa, sb] = toPx(d.trail[0], d.trail[1]); g.fillStyle = '#5a5a5a'; g.fillRect(sa - dpr, sb - dpr, 2 * dpr, 2 * dpr); }
    }
    if (running && visible && !settled && !drag && tween >= 1 && now - lastStep > (reduce ? 0 : 40)) { lastStep = now; step(); }
    if (visible) requestAnimationFrame(draw);
  };

  cv.addEventListener('pointerdown', (e) => {
    const d = hit(e);
    if (d) { drag = d; cv.setPointerCapture(e.pointerId); return; }
    const [x, y] = toW(e);
    if (!inL(x, y)) return;
    if (drones.length >= MAX) { say.textContent = `That’s ${MAX} drones, the most this version takes.`; return; }
    drones.push({ x, y, px: x, py: y, trail: [] }); changed();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) { hover = hit(e); cv.style.cursor = hover ? 'grab' : 'crosshair'; return; }
    const [x, y] = toW(e);
    if (inL(x, y)) { drag.x = drag.px = x; drag.y = drag.py = y; drag.trail = [x, y]; }
  });
  const drop = () => { if (drag) { drag = null; changed(); } };
  cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop);

  const rnd = () => { for (;;) { const x = Math.random() * 200, y = Math.random() * 200; if (inL(x, y)) return [x, y]; } };
  const acts: Record<string, () => void> = {
    bunch: () => { // as in the team's tests: bunched within 15 m of one launch point
      const [lx, ly] = rnd(); drones = [];
      while (drones.length < 10) { const a = Math.random() * Math.PI * 2, r = Math.random() * 15, x = lx + Math.cos(a) * r, y = ly + Math.sin(a) * r; if (inL(x, y)) drones.push({ x, y, px: x, py: y, trail: [] }); }
      changed();
    },
    scatter: () => { drones = Array.from({ length: 10 }, () => { const [x, y] = rnd(); return { x, y, px: x, py: y, trail: [] }; }); changed(); },
    add: () => { if (drones.length >= MAX) return; const [x, y] = rnd(); drones.push({ x, y, px: x, py: y, trail: [] }); changed(); },
    clear: () => { drones = []; meanD = 0; changed(); say.textContent = 'Cleared.'; },
    run: () => { running = !running; runBtn.textContent = running ? 'Pause' : 'Run'; runBtn.setAttribute('aria-pressed', String(!running)); },
  };
  root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => b.addEventListener('click', () => acts[b.dataset.act!]()));

  resize(); addEventListener('resize', resize);
  acts.bunch();
  new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) requestAnimationFrame(draw); }).observe(cv);
}

export {};
