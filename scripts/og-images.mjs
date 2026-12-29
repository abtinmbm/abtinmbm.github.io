// Capture Field Recording sharing cards from the production preview.
// Usage: node scripts/og-images.mjs [base URL] [page names, optional]
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://127.0.0.1:4322';
const only = process.argv.slice(3);
const pages = {
  home: ['/', 'Computer Engineering · University of Waterloo'],
  projects: ['/projects/', 'Featured projects and earlier work'],
  andon: ['/projects/andon/', 'Recorded fan audio · loudness over time'],
  daruma: ['/projects/daruma/', 'Self-balancing robot, in progress · 3D model'],
  'image-stitcher': ['/projects/image-stitcher/', 'Simulated drone photos · GPS-aligned map'],
  lloyd: ['/projects/lloyd/', 'Simulated drone swarm · Voronoi cells'],
  'survey-executive': ['/projects/survey-executive/', 'Simulated drone survey · routes and photo coverage'],
  'dose-coach': ['/projects/dose-coach/', 'Recorded wrist-sensor angles · eight curls'],
  about: ['/about/', 'Computer Engineering · University of Waterloo'],
  resume: ['/resume/', 'Computer Engineering · University of Waterloo'],
  photography: ['/photography/', 'Photographed on a Canon EOS 90D'],
  'not-found': ['/404.html', 'The page may have moved, or the address may have a typo.'],
};

const cardStyles = `
  .share-card {
    position: relative;
    isolation: isolate;
    width: 1200px;
    height: 630px;
    overflow: hidden;
    padding: 44px 56px 56px;
    color: var(--fg);
    background: var(--bg);
    display: flex;
    flex-direction: column;
  }
  .share-card::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0 56px;
    border-right: 1px solid #111;
    background: repeating-linear-gradient(90deg, #111 0 1px, transparent 1px calc(100% / 12));
  }
  .share-byline {
    font: 500 20px/1.2 var(--sans);
    letter-spacing: -0.015em;
    color: var(--g5);
    border-bottom: 1px solid var(--line);
    padding-bottom: 18px;
  }
  .share-copy {
    position: relative;
    margin-top: auto;
    padding-top: 22px;
    border-top: 1px solid var(--line);
  }
  .share-copy h1 {
    font: 500 100px/.92 var(--sans);
    letter-spacing: -0.05em;
    text-wrap: nowrap;
  }
  .share-copy p {
    margin-top: 16px;
    font: 400 21px/1.4 var(--mono);
    color: var(--g5);
  }
  .share-visual {
    position: absolute;
    inset: 96px 56px 213px;
    width: 1088px;
    height: 321px;
    object-fit: contain;
  }
  .share-photo { object-fit: cover; }
  .share-strip {
    position: absolute;
    inset: 108px 56px 225px;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px 40px;
  }
  .share-strip img { width: 100%; height: 100%; min-height: 0; object-fit: contain; filter: brightness(1.5); }
  .share-home .share-strip { grid-template-columns: 1.7fr 1fr 1fr; }
  .share-projects .share-strip { inset: 112px 56px 56px 440px; gap: 34px 36px; }
  .share-projects .share-copy { width: 340px; border-top: 0; }
  .share-about .share-strip { grid-template-columns: 1fr; }
  .share-side { position: absolute; z-index: 1; right: 56px; top: 96px; width: 400px; height: 478px; object-fit: cover; object-position: top; }
  .share-code {
    position: absolute;
    right: 56px;
    top: 109px;
    color: var(--g3);
    font: 500 240px/.92 var(--sans);
    letter-spacing: -0.065em;
  }
  .share-about .share-copy h1, .share-resume .share-copy h1 { font-size: 158px; }
`;

// Home and Work show several projects' clouds, taken from their own pages.
const strips = { home: ['andon', 'daruma', 'survey-executive'], projects: ['andon', 'daruma', 'survey-executive', 'image-stitcher', 'lloyd', 'dose-coach'], about: ['home'] };
const clouds = {};
const rank = (name) => (name === 'about' ? 2 : name in strips ? 1 : 0); // About uses Home's chart

async function prepareCard(page, name, caption) {
  if (await page.locator('[data-scene] canvas.mini').count()) {
    // Reduced motion uses the finished still scene. Wait for its canvas to be painted.
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-scene] canvas.mini');
      if (!canvas) return false;
      const { width, height } = canvas;
      const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    });
  }
  await page.addStyleTag({ content: cardStyles });

  return page.evaluate(async ({ name, caption, strip }) => {
    const siteName = document.querySelector('.top-bar .me').textContent.trim();
    const pageTitle = document.querySelector('main h1').textContent.trim();
    const cloud = document.querySelector('[data-scene] canvas.mini');
    let shot = null;

    const card = document.createElement('article');
    card.className = `share-card share-${name}`;
    if (name !== 'home') {
      const byline = document.createElement('p');
      byline.className = 'share-byline';
      byline.textContent = siteName;
      card.append(byline);
    }

    if (cloud) {
      // Crop the transparent canvas so each cloud fills the space allotted to it.
      const { width, height } = cloud;
      const data = cloud.getContext('2d').getImageData(0, 0, width, height).data;
      const crop = (keep) => {
        let left = width, top = height, right = 0, bottom = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (!keep((y * width + x) * 4)) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = Math.max(bottom, y);
          }
        }
        const out = document.createElement('canvas');
        out.width = right - left + 1;
        out.height = bottom - top + 1;
        out.getContext('2d').drawImage(cloud, left, top, out.width, out.height, 0, 0, out.width, out.height);
        return out.toDataURL();
      };
      // On the cards that show several clouds, Daruma is cropped to the robot, without its faint floor.
      shot = name === 'daruma' ? crop((k) => data[k + 3] > 128 && Math.max(data[k], data[k + 1], data[k + 2]) > 110) : crop((k) => data[k + 3] > 0);
      const visual = new Image();
      visual.className = 'share-visual';
      visual.src = crop((k) => data[k + 3] > 0);
      await visual.decode();
      if (!strip) card.append(visual);
    }

    if (name === 'photography') {
      const photo = document.querySelector('#p1 img');
      const visual = new Image();
      visual.className = 'share-visual share-photo';
      visual.src = photo.currentSrc || photo.src;
      await visual.decode();
      card.append(visual);
    }

    if (strip) {
      const row = document.createElement('div');
      row.className = 'share-strip';
      for (const src of strip) {
        const visual = new Image();
        visual.src = src;
        await visual.decode();
        row.append(visual);
      }
      card.append(row);
    }

    if (name === 'resume') {
      const photo = document.querySelector('#view-pdf img');
      const visual = new Image();
      visual.className = 'share-side';
      visual.src = photo.currentSrc || photo.src;
      await visual.decode();
      card.append(visual);
    }

    if (name === 'not-found') {
      const code = document.createElement('p');
      code.className = 'share-code';
      code.textContent = '404';
      card.append(code);
    }

    const copy = document.createElement('div');
    copy.className = 'share-copy';
    const title = document.createElement('h1');
    title.textContent = pageTitle;
    const description = document.createElement('p');
    description.textContent = caption;
    copy.append(title, description);
    card.append(copy);
    document.body.replaceChildren(card);
    await document.fonts.ready;
    return shot;
  }, { name, caption, strip: strips[name]?.map((key) => clouds[key]) });
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  });

  // Project pages first: Home and Work reuse their clouds.
  const order = Object.entries(pages).sort(([a], [b]) => rank(a) - rank(b));
  for (const [name, [path, caption]] of order) {
    const needed = Object.entries(strips).some(([card, keys]) => (!only.length || only.includes(card)) && keys.includes(name));
    if (only.length && !only.includes(name) && !needed) continue;
    const response = await page.goto(new URL(path, base).href);
    if (!response?.ok() && !(name === 'not-found' && response?.status() === 404)) {
      throw new Error(`Sharing image: could not load ${path}`);
    }
    clouds[name] = await prepareCard(page, name, caption);
    if (only.length && !only.includes(name)) continue;
    await page.locator('.share-card').screenshot({ path: `public/og/${name}.jpg`, quality: 92 });
    console.log(name);
  }
} finally {
  await browser.close();
}
