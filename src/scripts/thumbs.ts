// The Work page's small clouds. Each rests on its finished frame and replays while its row is
// hovered or focused. Touch screens have no hover, so there the row nearest mid-screen plays.
import * as P from '../lib/cloud';

type Key = 'andon' | 'daruma' | 'survey' | 'stitcher' | 'lloyd' | 'dose';
type Scene = { file: string; cam: Partial<P.Cam>; secs: number; fill: (o: P.Buf, d: any, p: number, playing: boolean) => void };
const SCENES: Record<Key, Scene> = {
  andon: { file: 'andon-spec', secs: 5, cam: { yaw: -0.4, pitch: 0.5, cy: 0.5, zoom: 0.98 }, fill: (o, d, p, on) => P.ridge(o, d, on ? p * 179 : -1) },
  daruma: { file: 'daruma-push', secs: 3.4, cam: { yaw: 0.62, pitch: 0.24, cx: 0.48, cy: 0.52, zoom: 0.78, dist: 5.2 }, fill: (o, d, p) => P.daruma(o, d, p) },
  survey: { file: 'survey-run', secs: 5, cam: { yaw: -0.1, pitch: 1.0, cy: 0.4, zoom: 0.54 }, fill: (o, d, p) => P.survey(o, d, p) },
  stitcher: { file: 'stitch-stages', secs: 4, cam: { yaw: -0.12, pitch: 0.98, cy: 0.45, zoom: 0.9 }, fill: (o, d, p) => P.stitch(o, d, p) },
  lloyd: { file: 'lloyd-run', secs: 4, cam: { yaw: 0.28, pitch: 1.05, cy: 0.45, zoom: 0.72 }, fill: (o, d, p) => P.lloyd(o, d, p) },
  dose: { file: 'dose-curls', secs: 5, cam: { yaw: -0.3, pitch: 0.28, cy: 0.56, zoom: 0.98 }, fill: (o, d, p) => P.curls(o, d, p) },
};
const HOLD = 0.9; // seconds on the finished frame before it repeats
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none)').matches;

for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]')) {
  const scene = SCENES[cv.dataset.thumb as Key], row = cv.closest('a')!;
  let cloud: P.Cloud | null = null, data: any, raf = 0, want = false, t0 = 0;
  const rest = () => { if (!cloud) return; scene.fill(cloud.A, data, 1, false); cloud.cam.yaw = scene.cam.yaw!; cloud.draw(); };
  const frame = (ms: number) => {
    const t = (ms - t0) / 1000;
    if (t > scene.secs + HOLD) { if (!want) { raf = 0; rest(); return; } t0 = ms; }
    scene.fill(cloud!.A, data, Math.min(1, Math.max(0, (ms - t0) / 1000 / scene.secs)), true);
    cloud!.cam.yaw = scene.cam.yaw! + Math.sin((Math.min(1, t / (scene.secs + HOLD))) * Math.PI * 2) * 0.12;
    cloud!.draw();
    raf = requestAnimationFrame(frame);
  };
  const play = () => { want = true; if (still || !cloud || raf) return; t0 = performance.now(); raf = requestAnimationFrame(frame); };
  // Leaving stops it on the finished frame straight away, so only one row ever moves.
  const stop = () => { want = false; cancelAnimationFrame(raf); raf = 0; rest(); };

  const near = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    data = await fetch(`/data/${scene.file}.json`).then((r) => r.json());
    // Its own event target: dragging would fight with the link.
    cloud = new P.Cloud(cv, { N: 11000, size: 0.95, surface: new EventTarget() });
    Object.assign(cloud.cam, scene.cam);
    rest();
    cv.dataset.ready = '';
    if (want) play();
  }, { rootMargin: '300px' });
  near.observe(cv);

  if (touch) new IntersectionObserver(([e]) => (e.isIntersecting ? play() : stop()), { rootMargin: '-42% 0px -42% 0px' }).observe(cv);
  else {
    row.addEventListener('pointerenter', play); row.addEventListener('pointerleave', () => { if (!row.matches(':focus-visible')) stop(); });
    row.addEventListener('focus', () => { if (row.matches(':focus-visible')) play(); }); row.addEventListener('blur', stop);
  }
  addEventListener('resize', () => { if (cloud) { cloud.resize(); if (!raf) rest(); } });
}
