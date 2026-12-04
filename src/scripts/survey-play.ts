// Kill a drone: a small browser version of the survey executive's rules, on the real planned routes.
// Not the team's code. Click a drone to shut it off; click a photo's dot to have the stitcher reject it.
const root = document.querySelector<HTMLElement>('[data-survey-play]');
if (root) init(root);

type Pt = [number, number];
type Drone = { id: string; x: number; y: number; q: Pt[]; dead: boolean; hold: number };
type Photo = { x: number; y: number; rej: boolean; drone: string };
type State = 'SURVEYING' | 'RESHOOTING' | 'COMPLETE' | 'ABORTED';

async function init(root: HTMLElement) {
  const run = await fetch('/data/survey-run.json').then((r) => r.json());
  const cv = root.querySelector('canvas')!, g = cv.getContext('2d')!;
  const out = root.querySelector<HTMLElement>('[data-out]')!, say = root.querySelector<HTMLElement>('[data-say]')!;
  const pauseBtn = root.querySelector<HTMLButtonElement>('[data-act="pause"]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [[X0, Y0], , [X1, Y1]] = run.boundary as Pt[];
  const FW = 40, FH = 29.74; // one photo's ground footprint, from the run
  const nx = Math.round(X1 - X0), ny = Math.round(Y1 - Y0);
  const cover = new Uint8Array(nx * ny);
  const ids = Object.keys(run.planned).sort();
  const planned: Pt[] = ids.flatMap((id) => run.planned[id]);
  const SPEED = 24, HOLD = 0.22, ROUNDS = 3;

  let drones: Drone[] = [], photos: Photo[] = [], state: State = 'SURVEYING', round = 0, done = 0, total = 0;
  let paused = false, visible = false, last = 0;
  const blocked = new Set<string>(); // drones whose photos the stitcher rejects

  const reset = () => {
    drones = ids.map((id) => { const a = run.frames[0].drones[id].at; return { id, x: a[0], y: a[1], q: run.planned[id].map((p: Pt) => [...p] as Pt), dead: false, hold: 0 }; });
    photos = []; blocked.clear(); root.querySelectorAll('[data-block]').forEach((b) => b.setAttribute('aria-pressed', 'false')); state = 'SURVEYING'; round = 0; done = 0; total = planned.length; recover();
    say.textContent = '';
  };
  const recover = () => {
    cover.fill(0);
    for (const p of photos) {
      if (p.rej) continue;
      const i0 = Math.max(0, Math.floor(p.x - FW / 2 - X0)), i1 = Math.min(nx, Math.ceil(p.x + FW / 2 - X0));
      const j0 = Math.max(0, Math.floor(p.y - FH / 2 - Y0)), j1 = Math.min(ny, Math.ceil(p.y + FH / 2 - Y0));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) cover[j * nx + i] = 1;
    }
  };
  const covered = () => { let c = 0; for (let k = 0; k < cover.length; k++) c += cover[k]; return (100 * c) / cover.length; };
  const live = () => drones.filter((d) => !d.dead);
  const gapAt = (x: number, y: number) => {
    const i0 = Math.max(0, Math.floor(x - FW / 2 - X0)), i1 = Math.min(nx, Math.ceil(x + FW / 2 - X0));
    const j0 = Math.max(0, Math.floor(y - FH / 2 - Y0)), j1 = Math.min(ny, Math.ceil(y + FH / 2 - Y0));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!cover[j * nx + i]) return true;
    return false;
  };
  /** Split points, in order, among the drones still flying: one run of points each, nearest drone first. */
  const share = (pts: Pt[]) => {
    const L = live(); if (!L.length || !pts.length) return;
    const size = Math.ceil(pts.length / L.length), free = [...L];
    for (let s = 0; s < pts.length; s += size) {
      const chunk = pts.slice(s, s + size), [hx, hy] = chunk[0];
      free.sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy));
      free.shift()!.q.push(...chunk);
    }
  };
  const kill = (d: Drone) => {
    if (d.dead || state === 'COMPLETE' || state === 'ABORTED') return;
    d.dead = true; const left = d.q; d.q = [];
    if (!live().length) { state = 'ABORTED'; say.textContent = 'Every drone is down, so the survey is aborted.'; return; }
    share(left);
    say.textContent = `${d.id} shut off. Its ${left.length} unflown point${left.length === 1 ? '' : 's'} went to the drones still flying.`;
  };
  const reject = (p: Photo) => {
    if (p.rej || state === 'COMPLETE' || state === 'ABORTED') return;
    p.rej = true; recover();
    say.textContent = `The stitcher rejected a photo from ${p.drone}. It no longer counts toward coverage.`;
  };

  const update = (dt: number) => {
    if (state === 'COMPLETE' || state === 'ABORTED') return;
    for (const d of live()) {
      if (!d.q.length) continue;
      const [tx, ty] = d.q[0], dx = tx - d.x, dy = ty - d.y, dist = Math.hypot(dx, dy), stepLen = SPEED * dt;
      if (dist > stepLen) { d.x += (dx / dist) * stepLen; d.y += (dy / dist) * stepLen; continue; }
      d.x = tx; d.y = ty; d.hold += dt;
      if (d.hold < HOLD) continue;
      d.hold = 0; d.q.shift(); done++;
      photos.push({ x: tx, y: ty, rej: blocked.has(d.id), drone: d.id }); recover();
    }
    if (live().some((d) => d.q.length)) return;
    const c = covered();
    if (c >= 99.999) { state = 'COMPLETE'; say.textContent = `Complete: 100% covered after ${round + 1} round${round ? 's' : ''}.`; return; }
    if (round + 1 >= ROUNDS) { state = 'ABORTED'; say.textContent = `Still gaps after ${ROUNDS} rounds, so the survey stops.`; return; }
    const redo = planned.filter(([x, y]) => gapAt(x, y));
    round++; state = 'RESHOOTING'; total += redo.length; share(redo);
    say.textContent = `Gaps left. Round ${round + 1}: reshooting ${redo.length} point${redo.length === 1 ? '' : 's'}.`;
  };

  /* drawing */
  let W = 0, H = 0, dpr = 1, sc = 1, pad = 0;
  const resize = () => {
    const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = Math.round(r.width * dpr); H = cv.height = Math.round(r.height * dpr);
    pad = 12 * dpr; sc = Math.min((W - 2 * pad) / (X1 - X0), (H - 2 * pad) / (Y1 - Y0));
  };
  const toPx = (x: number, y: number): Pt => [pad + (x - X0) * sc, pad + (Y1 - y) * sc];
  const toW = (e: PointerEvent): Pt => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * dpr - pad) / sc + X0, Y1 - ((e.clientY - r.top) * dpr - pad) / sc]; };

  const draw = () => {
    g.clearRect(0, 0, W, H);
    const gaps = state === 'RESHOOTING' || state === 'ABORTED', dot = Math.max(1, 1.5 * dpr);
    for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) {
      const on = cover[j * nx + i];
      g.fillStyle = on ? '#7a7a7a' : gaps ? '#7a221b' : '#1c1c1c';
      const [a, b] = toPx(X0 + i + 0.5, Y0 + j + 0.5); g.fillRect(a - dot / 2, b - dot / 2, dot, dot);
    }
    g.lineWidth = dpr;
    for (const p of photos) {
      const [a, b] = toPx(p.x, p.y);
      if (p.rej) {
        g.strokeStyle = 'rgba(255,59,47,.16)'; const [l, t] = toPx(p.x - FW / 2, p.y + FH / 2); g.strokeRect(l, t, FW * sc, FH * sc);
        g.strokeStyle = '#ff3b2f'; const s = 4 * dpr; g.beginPath(); g.moveTo(a - s, b - s); g.lineTo(a + s, b + s); g.moveTo(a + s, b - s); g.lineTo(a - s, b + s); g.stroke();
      } else { g.fillStyle = '#c4c4c4'; g.fillRect(a - 2 * dpr, b - 2 * dpr, 4 * dpr, 4 * dpr); }
    }
    g.font = `${11 * dpr}px "Geist Mono", ui-monospace, monospace`; g.textBaseline = 'middle';
    for (const d of drones) {
      const [a, b] = toPx(d.x, d.y);
      if (!d.dead && d.q.length) {
        g.strokeStyle = '#3a3a3a'; g.setLineDash([2 * dpr, 4 * dpr]); g.beginPath(); g.moveTo(a, b);
        for (const [x, y] of d.q) g.lineTo(...toPx(x, y));
        g.stroke(); g.setLineDash([]);
      }
      const s = 9 * dpr;
      if (d.dead) { g.strokeStyle = '#ff3b2f'; g.lineWidth = 2 * dpr; g.beginPath(); g.moveTo(a - s / 2, b - s / 2); g.lineTo(a + s / 2, b + s / 2); g.moveTo(a + s / 2, b - s / 2); g.lineTo(a - s / 2, b + s / 2); g.stroke(); g.lineWidth = dpr; }
      else { g.fillStyle = '#ededed'; g.fillRect(a - s / 2, b - s / 2, s, s); }
      g.fillStyle = d.dead ? '#ff3b2f' : '#8e8e8e'; g.fillText(d.id, a + 10 * dpr, b);
    }
    const L = live().length;
    out.innerHTML = `<span class="${state === 'COMPLETE' ? 'ok' : state === 'ABORTED' || state === 'RESHOOTING' ? 'bad' : ''}">${state}</span><span>round ${round + 1}</span><span>${covered().toFixed(0)}% covered</span><span>${L} of 3 drones flying</span>`;
  };
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused) update(reduce ? dt * 3 : dt);
    draw();
    if (visible) requestAnimationFrame(frame);
  };

  cv.addEventListener('pointerdown', (e) => {
    const [x, y] = toW(e), near = (px: number, py: number, r: number) => Math.hypot(px - x, py - y) * sc < r * dpr;
    const d = drones.find((d) => !d.dead && near(d.x, d.y, 16)); if (d) return kill(d);
    const p = [...photos].reverse().find((p) => !p.rej && near(p.x, p.y, 12)); if (p) reject(p);
  });
  cv.addEventListener('pointermove', (e) => {
    const [x, y] = toW(e), near = (px: number, py: number, r: number) => Math.hypot(px - x, py - y) * sc < r * dpr;
    cv.style.cursor = drones.some((d) => !d.dead && near(d.x, d.y, 16)) || photos.some((p) => !p.rej && near(p.x, p.y, 12)) ? 'pointer' : 'default';
  });
  root.querySelectorAll<HTMLButtonElement>('[data-block]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.block!, on = !blocked.has(id);
    if (state === 'COMPLETE' || state === 'ABORTED') return;
    on ? blocked.add(id) : blocked.delete(id); b.setAttribute('aria-pressed', String(on));
    if (on) { photos.forEach((p) => { if (p.drone === id) p.rej = true; }); recover(); }
    say.textContent = on ? `The stitcher now rejects every photo from ${id}, as in one of the team’s tests.` : `The stitcher accepts ${id}’s new photos again.`;
  }));
  root.querySelectorAll<HTMLButtonElement>('[data-kill]').forEach((b) => b.addEventListener('click', () => { const d = drones.find((d) => d.id === b.dataset.kill); if (d) kill(d); }));
  root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.act === 'restart') reset();
    if (b.dataset.act === 'reject') { const p = [...photos].reverse().find((p) => !p.rej); if (p) reject(p); }
    if (b.dataset.act === 'pause') { paused = !paused; pauseBtn.textContent = paused ? 'Play' : 'Pause'; pauseBtn.setAttribute('aria-pressed', String(paused)); }
  }));

  resize(); addEventListener('resize', () => { resize(); draw(); });
  reset(); draw();
  new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) { last = performance.now(); requestAnimationFrame(frame); } }).observe(cv);
}

export {};
