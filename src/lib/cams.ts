// Where the camera sits for each cloud, shared by the page scenes and the clouds that grow into them.
import type { Cam } from './cloud';
export type Key = 'commits' | 'andon' | 'daruma' | 'survey' | 'stitcher' | 'lloyd' | 'dose';
export type View = 'hero' | 'chapter' | 'head' | 'told';
export const FILES: Record<Key, string> = { commits: 'commits', andon: 'andon-spec', daruma: 'daruma-push', survey: 'survey-run', stitcher: 'stitch-stages', lloyd: 'lloyd-run', dose: 'dose-curls' };
export const CAM: Record<Key, Partial<Record<View, Cam>>> = {
  commits: { hero: { yaw: 0, pitch: 0, cx: 0.5, cy: 0.4, zoom: 1, dist: 20 }, chapter: { yaw: -0.5, pitch: 0.5, cx: 0.665, cy: 0.5, zoom: 0.8, dist: 4.6 } },
  andon: { hero: { yaw: -0.3, pitch: 0.5, cx: 0.5, cy: 0.36, zoom: 1.05, dist: 4.6 }, chapter: { yaw: -0.55, pitch: 0.55, cx: 0.665, cy: 0.5, zoom: 0.78, dist: 4.6 } },
  daruma: { chapter: { yaw: 0.62, pitch: 0.24, cx: 0.64, cy: 0.5, zoom: 0.55, dist: 5.2 } },
  survey: { chapter: { yaw: -0.1, pitch: 1.0, cx: 0.665, cy: 0.5, zoom: 0.5, dist: 4.6 } },
  stitcher: { chapter: { yaw: -0.12, pitch: 0.98, cx: 0.665, cy: 0.5, zoom: 0.6, dist: 4.6 } },
  lloyd: { chapter: { yaw: 0.28, pitch: 1.05, cx: 0.665, cy: 0.5, zoom: 0.58, dist: 4.6 } },
  dose: { chapter: { yaw: -0.42, pitch: 0.28, cx: 0.665, cy: 0.5, zoom: 0.62, dist: 4.6 } },
};
// On a project page the wide clouds move right and shrink, so they stay clear of the text: [centre x, zoom].
const HEAD: Partial<Record<Key, [number, number]>> = { andon: [0.62, 0.84], stitcher: [0.63, 0.86], survey: [0.66, 0.62], lloyd: [0.64, 0.72] };
const TOLD: Partial<Record<Key, number>> = { andon: 0.92, stitcher: 0.92, survey: 0.68, lloyd: 0.78 };
export const cam = (key: Key, view: View): Cam => {
  const c = CAM[key][view] ?? CAM[key].chapter!;
  if (view === 'head' || view === 'told') return { ...c, cx: view === 'head' ? HEAD[key]?.[0] ?? 0.5 : key === 'andon' ? 0.56 : 0.5, cy: view === 'head' ? 0.3 : key === 'andon' ? 0.33 : 0.36, zoom: c.zoom * (view === 'head' ? HEAD[key]?.[1] ?? 1 : TOLD[key] ?? 1.15) };
  return c;
};
