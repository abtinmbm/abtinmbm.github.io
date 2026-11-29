// Draws the Survey Executive's recorded run (src/data/survey-run.json) and the tilt footprints
// (src/data/survey-tilt.json) as SVG markup. Both come from the PR #283 code, simulated.
// Positions are metres east and north of the field's centre; SVG y runs down, so north is flipped.

export type Pt = [number, number];
export interface Photo { id: string; drone: string; at: Pt; rejected: boolean; footprint: Pt[] | null; sent_t: number; done_t: number }
export interface Ev { t: number; kind: 'state' | 'killed' | 'dropped'; state?: string; round?: number; drone?: string; gaps?: Pt[][] }
export interface Frame { t: number; covered: number; done: number; total: number; drones: Record<string, { at: Pt | null; activity: string; task: string | null }> }
export interface SurveyRun { boundary: Pt[]; planned: Record<string, Pt[]>; photos: Photo[]; events: Ev[]; frames: Frame[] }

export const DRONES = ['drone-01', 'drone-02', 'drone-03'];
export const dn = (id: string) => `d${Number(id.slice(-2))}`;
const pts = (ring: Pt[]) => ring.map(([e, n]) => `${e},${-n}`).join(' ');

export const mapViewBox = '-44 -59.5 88 119';
export const runEnd = (r: SurveyRun) => r.frames[r.frames.length - 1].t;

/** The last recorded frame at or before time t. */
export function frameAt(r: SurveyRun, t: number): Frame {
  let lo = 0, hi = r.frames.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.frames[m].t <= t) lo = m; else hi = m - 1; }
  return r.frames[lo];
}

/** A diagonal hatch, for the gap and for ground that doesn't count. */
export const hatch = (uid: string, size = 2.4) =>
  `<pattern id="${uid}-hatch" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="hatch-l" x1="0" y1="0" x2="0" y2="${size}"/></pattern>`;

/** What stays put: the field outline and each drone's planned route. */
export function staticMarkup(r: SurveyRun) {
  const routes = DRONES.map((id) => `<polyline class="sv-route ${dn(id)}" points="${pts(r.planned[id])}"/>`).join('');
  return { field: `<polygon class="sv-field" points="${pts(r.boundary)}"/>`, routes };
}

/** Under the routes: the ground the counted photos cover, and the gap once it's found. */
export function underMarkup(r: SurveyRun, t: number, uid: string) {
  const gapEv = r.events.find((e) => e.gaps);
  const gap = gapEv && t >= gapEv.t ? gapEv.gaps!.map((g) => `<polygon class="sv-gap" fill="url(#${uid}-hatch)" points="${pts(g)}"/>`).join('') : '';
  const cov = r.photos.filter((p) => p.done_t <= t && !p.rejected && p.footprint).map((p) => `<polygon points="${pts(p.footprint!)}"/>`).join('');
  return `${gap}<g class="sv-cov">${cov}</g>`;
}

/** Over the routes: the gap's outline, photos as they land, and the drones. */
export function overMarkup(r: SurveyRun, t: number) {
  const gapEv = r.events.find((e) => e.gaps);
  const found = gapEv && t >= gapEv.t;
  const gapLine = found ? gapEv!.gaps!.map((g) => `<polygon class="sv-gapline" points="${pts(g)}"/>`).join('') : '';
  const shot = r.photos.filter((p) => p.done_t <= t);
  const reshoot = shot.filter((p) => p.id.includes('-r1-'));
  const reRoute = found && reshoot.length > 1 ? `<polyline class="sv-route sv-re d3" points="${pts(reshoot.map((p) => p.at))}"/>` : '';
  const flash = shot.filter((p) => p.footprint && t - p.done_t < 0.3)
    .map((p) => `<polygon class="sv-flash ${p.rejected ? 'rej' : dn(p.drone)}" style="opacity:${(1 - (t - p.done_t) / 0.3).toFixed(2)}" points="${pts(p.footprint!)}"/>`).join('');
  const dots = shot.filter((p) => !p.rejected).map((p) => `<circle class="sv-p ${dn(p.drone)}" cx="${p.at[0]}" cy="${-p.at[1]}" r="1.15"/>`).join('');
  const xs = shot.filter((p) => p.rejected).map((p) => {
    const [e, n] = p.at, s = 1.3;
    return `<path class="sv-x" d="M${e - s} ${-n - s}L${e + s} ${-n + s}M${e + s} ${-n - s}L${e - s} ${-n + s}"/>`;
  }).join('');
  const f = frameAt(r, t);
  const drones = DRONES.map((id) => {
    const d = f.drones[id];
    if (!d?.at) return '';
    return `<circle class="sv-drone ${dn(id)}${d.activity === 'DROPPED' ? ' dropped' : ''}" cx="${d.at[0]}" cy="${-d.at[1]}" r="2.3"/>`;
  }).join('');
  return `${gapLine}${reRoute}${flash}<g>${dots}</g><g>${xs}</g><g>${drones}</g>`;
}

/** Coverage over time as path data in a w x h box (0 to 100%). */
export function coverPath(r: SurveyRun, w: number, h: number) {
  const end = runEnd(r);
  const at = (t: number, c: number) => [(t / end) * w, h - (c / 100) * h] as const;
  const d = r.frames.map((f, i) => { const [x, y] = at(f.t, f.covered); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  return { d, at };
}

// ---------- tilt ----------
export interface Tilt { pitch_deg: number; full: Pt[]; kept: Pt[]; full_m2: number; kept_m2: number; x_level: number; cut_north_m: number | null; gsd_profile: [number, number][] }

// The ground drawn: 70 m either side of the drone, 20 m behind to 110 m ahead.
export const TILT = { e: 70, s: -20, n: 110 };
export const tiltViewBox = `${-TILT.e} ${-TILT.n} ${TILT.e * 2} ${TILT.n - TILT.s}`;
/** Share of the accent mixed in for a given detail: sharp is strong, smeared fades out (log scale, 0.8 to 6 cm). */
export const gsdMix = (g: number) => {
  const k = Math.min(1, Math.max(0, Math.log(g / 0.8) / Math.log(6 / 0.8)));
  return Math.round(62 - 56 * k);
};

export function tiltMarkup(p: Tilt, uid: string) {
  const id = `${uid}-${p.pitch_deg}`;
  const prof = p.gsd_profile;
  const bands = prof.map(([n, g], i) => {
    const a = i ? (prof[i - 1][0] + n) / 2 : n;
    const b = i < prof.length - 1 ? (n + prof[i + 1][0]) / 2 : n;
    const y0 = Math.max(a, TILT.s), y1 = Math.min(b, TILT.n + 5);
    if (y1 <= y0) return '';
    return `<rect x="${-TILT.e}" y="${(-y1).toFixed(2)}" width="${TILT.e * 2}" height="${(y1 - y0 + 0.05).toFixed(2)}" style="fill:color-mix(in srgb, var(--accent) ${gsdMix(g)}%, var(--well))"/>`;
  }).join('');
  const cut = p.cut_north_m;
  const lost = cut === null ? '' : `<rect class="tl-lost" fill="url(#${uid}-hatch)" x="${-TILT.e}" y="${-TILT.n - 5}" width="${TILT.e * 2}" height="${TILT.n + 5 - cut}" clip-path="url(#${id}-c)"/>`
    + `<line class="tl-cut" x1="${-TILT.e}" x2="${TILT.e}" y1="${-cut}" y2="${-cut}"/>`;
  return `<defs><clipPath id="${id}-c"><polygon points="${pts(p.full)}"/></clipPath></defs>`
    + `<g clip-path="url(#${id}-c)">${bands}</g>${lost}`
    + `<polygon class="tl-kept" points="${pts(p.kept)}"/>`
    + `<polygon class="tl-full" points="${pts(p.full)}"/>`;
}
