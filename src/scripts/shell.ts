// The page shell: boot loader, Ctrl K, sound toggle, copy email, smooth scroll and heading entrances.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);
export const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const stacked = () => reduce() || matchMedia('(max-width: 820px), (hover: none)').matches;
document.documentElement.classList.toggle('is-stacked', stacked());

/* ---------- boot: tracks the real data loading; once per tab session ---------- */
const bootEl = document.getElementById('boot');
const bar = bootEl?.querySelector<HTMLElement>('[data-bar]');
const num = bootEl?.querySelector<HTMLElement>('[data-num]');
let bootDone = false;
const finishBoot = () => {
  if (bootDone || !bootEl) return; bootDone = true;
  try { sessionStorage.setItem('booted', '1'); } catch {}
  if (bootEl.hidden || getComputedStyle(bootEl).display === 'none') { bootEl.remove(); return; }
  bootEl.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 520, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' }).finished.then(() => bootEl.remove());
  document.documentElement.classList.add('booted');
};
const bootStart = performance.now();
export const boot = {
  progress(k: number) { if (bar) bar.style.transform = `scaleX(${k})`; if (num) num.textContent = String(Math.round(k * 100)).padStart(3, '0'); },
  ready() { boot.progress(1); setTimeout(finishBoot, Math.max(0, 900 - (performance.now() - bootStart))); },
};
addEventListener('keydown', finishBoot, { once: true });
addEventListener('pointerdown', finishBoot, { once: true });
if (!document.querySelector('[data-scene]')) document.fonts.ready.then(() => boot.ready());
setTimeout(finishBoot, 4000); // never hold the page hostage

/* ---------- sound: only where a real recording sits behind the page ---------- */
const soundBtn = document.querySelector<HTMLButtonElement>('[data-sound]');
export const sound = {
  enable(onChange: (on: boolean) => void) {
    if (!soundBtn) return;
    soundBtn.hidden = false;
    soundBtn.addEventListener('click', () => {
      const on = soundBtn.getAttribute('aria-pressed') !== 'true';
      soundBtn.setAttribute('aria-pressed', String(on));
      soundBtn.querySelector('[data-state]')!.textContent = on ? 'on' : 'off';
      onChange(on);
    });
  },
};

/* ---------- Ctrl K ---------- */
const dlg = document.getElementById('cmdk') as HTMLDialogElement | null;
if (dlg) {
  const items: { k: string; d?: string; h?: string; act?: string }[] = JSON.parse(document.getElementById('cmdk-items')!.textContent!);
  const q = dlg.querySelector('input')!, ul = dlg.querySelector('ul')!;
  let sel = 0, list = items;
  const draw = () => {
    list = items.filter((it) => (it.k + ' ' + (it.d ?? '')).toLowerCase().includes(q.value.toLowerCase()));
    sel = Math.min(sel, Math.max(0, list.length - 1));
    ul.innerHTML = list.map((it, i) => `<li role="option" id="ck-${i}" aria-selected="${i === sel}" data-i="${i}"><span>${it.k}</span>${it.d ? `<small>${it.d}</small>` : ''}</li>`).join('');
    q.setAttribute('aria-activedescendant', list.length ? `ck-${sel}` : '');
  };
  const go = (i: number) => {
    const it = list[i]; if (!it) return;
    if (it.act === 'copy') { copy('aryanpourabtin@gmail.com'); dlg.close(); } else if (it.h) location.href = it.h;
  };
  const open = () => { q.value = ''; sel = 0; draw(); dlg.showModal(); q.focus(); };
  q.addEventListener('input', () => { sel = 0; draw(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(list.length - 1, sel + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter') { go(sel); e.preventDefault(); }
  });
  ul.addEventListener('click', (e) => { const li = (e.target as Element).closest('li'); if (li) go(+li.dataset.i!); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dlg.open ? dlg.close() : open(); } });
  document.querySelectorAll('[data-cmdk]').forEach((b) => b.addEventListener('click', open));
}

/* ---------- copy email ---------- */
const status = document.querySelector<HTMLElement>('[data-copy-status]');
function copy(text: string) {
  navigator.clipboard?.writeText(text).then(() => { if (status) status.textContent = 'Email address copied'; });
}
document.querySelectorAll<HTMLElement>('[data-copy]').forEach((el) => el.addEventListener('click', (e) => {
  e.preventDefault(); copy(el.dataset.copy!);
  el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 1600);
}));

/* ---------- smooth scroll and entrances, desktop only ---------- */
if (!stacked()) {
  const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href')!; if (id.length < 2) return;
    const t = document.querySelector<HTMLElement>(id); if (!t) return;
    e.preventDefault(); lenis.scrollTo(t, { duration: 1.4, offset: -72 }); history.replaceState(null, '', id);
  }));
  document.fonts.ready.then(() => {
    document.querySelectorAll<HTMLElement>('[data-split="chars"]').forEach((h) => SplitText.create(h, { type: 'words,chars', mask: 'chars', onSplit: (s) => gsap.from(s.chars, { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.025, delay: 0.15 }) }));
    document.querySelectorAll<HTMLElement>('[data-split="words"]').forEach((h) => SplitText.create(h, { type: 'lines,words', mask: 'lines', onSplit: (s) => gsap.from(s.words, { yPercent: 105, duration: 0.9, ease: 'expo.out', stagger: 0.04, scrollTrigger: { trigger: h, start: 'top 82%' } }) }));
  });
}
