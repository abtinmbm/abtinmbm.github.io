// Drives the point cloud from scroll. Sections carry data-scene (andon, survey, stitcher, lloyd, dose)
// and data-view (hero, chapter, head, told). Desktop: one fixed canvas, sections morph into each other.
// Phones, touch and reduced motion ("stacked"): each section draws its own small cloud, no pinning.
import { gsap } from 'gsap';
import * as P from '../lib/cloud';
import { stacked, reduce, boot, sound } from './shell';

type Key = 'andon' | 'survey' | 'stitcher' | 'lloyd' | 'dose';
type View = 'hero' | 'chapter' | 'head' | 'told';
const FILES: Record<Key, string> = { andon: 'andon-spec', survey: 'survey-run', stitcher: 'stitch-stages', lloyd: 'lloyd-run', dose: 'dose-curls' };

const sections = [...document.querySelectorAll<HTMLElement>('[data-scene]')];
if (sections.length) start();

async function start() {
  const keys = [...new Set(sections.map((s) => s.dataset.scene as Key))];
  let done = 0;
  const data: Partial<Record<Key, any>> = {};
  await Promise.all(keys.map((k) => fetch(`/data/${FILES[k]}.json`).then((r) => r.json()).then((d) => { data[k] = d; boot.progress(++done / keys.length); })));
  boot.ready();

  /* Sound: the real fan recordings under the Andon scene, looped, 10 s normal then 10 s obstruction. */
  let audio: { ctx: AudioContext; t0: number } | null = null;
  if (data.andon) sound.enable(async (on) => {
    if (!on) { audio?.ctx.close(); audio = null; return; }
    const ctx = new AudioContext();
    const bufs = await Promise.all(['sunon-normal', 'sunon-obstruction'].map((n) => fetch(`/audio/${n}.wav`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))));
    const t0 = ctx.currentTime + 0.05;
    for (let k = 0; k < 30; k++) bufs.forEach((b, j) => { const s = ctx.createBufferSource(); s.buffer = b; const g = ctx.createGain(); g.gain.value = 0.6; s.connect(g).connect(ctx.destination); s.start(t0 + k * 20 + j * 10); });
    audio = { ctx, t0 };
  });
  const loopHead = (t: number) => audio ? ((((audio.ctx.currentTime - audio.t0) * 9) % 180) + 180) % 180 : (t * 9) % 180;
  const secs = (h: number) => `${(h / 9).toFixed(1).padStart(4, '0')} s · ${h < 90 ? 'normal running' : 'card over the intake'}`;

  /** Fill a buffer for a scene at progress p and time t; returns the live readout. */
  const fill = (key: Key, view: View, o: P.Buf, p: number, t: number): string => {
    switch (key) {
      case 'andon': {
        const h = view === 'told' ? Math.min(179, p * 196) : loopHead(t);
        P.ridge(o, data.andon, h);
        return view === 'hero' ? '' : secs(h);
      }
      case 'stitcher': return `${P.stitch(o, data.stitcher, p)} photos placed · simulated mission, 3 drones`;
      case 'lloyd': return `iteration ${P.lloyd(o, data.lloyd, p)} of ${data.lloyd.iterations} · simulated`;
      case 'survey': { const r = P.survey(o, data.survey, p); return `${r.covered.toFixed(0)}% covered · ${r.done}/${r.total} missions · simulated`; }
      case 'dose': { const r = P.curls(o, data.dose, p); return `${r.t.toFixed(1).padStart(4, '0')} s · ${r.angle}° · reps counted ${r.reps} of ${r.total}`; }
    }
  };
  const CAM: Record<Key, Partial<Record<View, P.Cam>>> = {
    andon: { hero: { yaw: -0.3, pitch: 0.5, cx: 0.5, cy: 0.36, zoom: 1.05, dist: 4.6 }, chapter: { yaw: -0.55, pitch: 0.55, cx: 0.665, cy: 0.5, zoom: 0.78, dist: 4.6 } },
    survey: { chapter: { yaw: -0.1, pitch: 1.0, cx: 0.665, cy: 0.5, zoom: 0.5, dist: 4.6 } },
    stitcher: { chapter: { yaw: -0.12, pitch: 0.98, cx: 0.665, cy: 0.5, zoom: 0.6, dist: 4.6 } },
    lloyd: { chapter: { yaw: 0.28, pitch: 1.05, cx: 0.665, cy: 0.5, zoom: 0.58, dist: 4.6 } },
    dose: { chapter: { yaw: -0.42, pitch: 0.28, cx: 0.665, cy: 0.5, zoom: 0.62, dist: 4.6 } },
  };
  const cam = (key: Key, view: View): P.Cam => {
    const c = CAM[key][view] ?? CAM[key].chapter!;
    if (view === 'head' || view === 'told') return { ...c, cx: 0.5, cy: view === 'head' ? 0.3 : 0.36, zoom: c.zoom * (view === 'head' ? (key === 'andon' ? 1.05 : 1.0) : (key === 'andon' ? 1.12 : 1.15)) };
    return c;
  };
  const setCam = (to: P.Cam, a: P.Cam, b: P.Cam = a, m = 0) => { for (const k in a) (to as any)[k] = (a as any)[k] + ((b as any)[k] - (a as any)[k]) * m; };
  const live = (sec: HTMLElement) => sec.querySelector<HTMLElement>('[data-live]');
  const meta = (sec: HTMLElement) => ({ key: sec.dataset.scene as Key, view: (sec.dataset.view ?? 'chapter') as View });

  if (stacked()) {
    for (const sec of sections) {
      const cv = sec.querySelector<HTMLCanvasElement>('canvas.mini');
      if (!cv) continue;
      const { key, view } = meta(sec);
      const cl = new P.Cloud(cv, { N: innerWidth < 600 ? 9000 : 14000, size: 1.5 });
      const c = cam(key, view === 'hero' ? 'hero' : 'chapter');
      setCam(cl.cam, { ...c, cx: 0.5, cy: key === 'andon' ? 0.45 : 0.5, yaw: key === 'andon' ? -0.12 : c.yaw, zoom: c.zoom * (key === 'andon' ? (innerWidth < 600 ? 1.55 : 1.1) : 1.2) });
      const out = live(sec);
      let raf = 0, vis = false;
      const frame = (ms: number) => {
        const t = ms / 1000, p = reduce() ? 1 : Math.min(1, (t / 7) % 1.15);
        const txt = fill(key, view === 'told' ? 'chapter' : view, cl.A, p, reduce() ? 0 : t);
        cl.m = 0; cl.draw();
        if (out && txt) out.textContent = txt;
        if (vis && !reduce()) raf = requestAnimationFrame(frame);
      };
      new IntersectionObserver(([e]) => { vis = e.isIntersecting; cancelAnimationFrame(raf); if (vis) raf = requestAnimationFrame(frame); }).observe(cv);
      addEventListener('resize', () => cl.resize());
    }
    return;
  }

  /* Desktop: one fixed canvas behind the page. */
  const cv = document.getElementById('field') as HTMLCanvasElement;
  cv.hidden = false;
  const cl = new P.Cloud(cv, { surface: window, skip: 'a, button, input, dialog, header, footer, .calm, p, dl, h1, h2, h3' });
  addEventListener('resize', () => cl.resize());
  const txts = [...document.querySelectorAll<HTMLElement>('.ch .txt')];
  const says = (sec: HTMLElement) => [...sec.querySelectorAll<HTMLElement>('.say')];
  const calm = document.querySelector<HTMLElement>('.calm');
  const smooth = (x: number) => x * x * (3 - 2 * x);
  gsap.ticker.add((time) => {
    const mid = innerHeight / 2;
    let i = 0, u = 0;
    for (let k = 0; k < sections.length; k++) {
      const r = sections[k].getBoundingClientRect();
      if (r.top <= mid) { i = k; u = Math.max(0, Math.min(1, (mid - r.top) / r.height)); }
    }
    for (const t of txts) { const r = t.parentElement!.getBoundingClientRect(); t.style.opacity = String(Math.max(0, Math.min(1, (innerHeight - r.top) / (innerHeight * 0.45), (r.bottom - innerHeight * 0.55) / (innerHeight * 0.3)))); }
    const sec = sections[i], nxt = sections[i + 1];
    const { key, view } = meta(sec);
    const hold = view === 'told' ? 1 : view === 'hero' || view === 'head' ? 0.35 : 0.68;
    const p = view === 'head' ? 1 : Math.min(1, u / hold);
    let txt: string;
    if (nxt && u > hold) {
      const m = (u - hold) / (1 - hold), n = meta(nxt);
      txt = fill(key, view, cl.A, view === 'head' ? 1 : 1, time);
      fill(n.key, n.view, cl.B, n.view === 'head' ? 1 : 0, time);
      cl.m = m; setCam(cl.cam, cam(key, view), cam(n.key, n.view), smooth(m));
    } else {
      txt = fill(key, view, cl.A, p, time); cl.m = 0; setCam(cl.cam, cam(key, view));
    }
    cl.cam.yaw += Math.sin(time * 0.12) * 0.06;
    cl.draw();
    const out = live(sec); if (out && txt) out.textContent = txt;
    for (const s of sections) if (s.dataset.view === 'told') says(s).forEach((el, k) => el.classList.toggle('on', s === sec && k === Math.min(2, Math.floor(p * 3.2))));
    cv.style.opacity = calm && calm.getBoundingClientRect().top < innerHeight * 0.75 ? '0' : '1';
  });
}
