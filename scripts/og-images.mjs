// Capture Field Recording sharing cards from the production preview.
// Usage: node scripts/og-images.mjs [base URL] [page names, optional]
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://127.0.0.1:4322';
const only = process.argv.slice(3);
const pages = {
  home: ['/', 'Computer Engineering · University of Waterloo'],
  projects: ['/projects/', 'Featured projects and earlier work'],
  andon: ['/projects/andon/', 'Recorded fan audio · loudness over time'],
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
  .share-portrait {
    position: absolute;
    right: 56px;
    top: 108px;
    width: 340px;
    height: 465px;
    object-fit: cover;
    object-position: center 42%;
  }
  .share-about .share-copy { width: 690px; }
  .share-photo { object-fit: cover; }
  .share-work-list {
    position: absolute;
    right: 56px;
    top: 108px;
    width: 495px;
    margin: 0;
    padding: 0;
    list-style: none;
    font: 500 32px/1.1 var(--sans);
    letter-spacing: -0.025em;
  }
  .share-work-list li {
    padding: 13px 0;
    border-bottom: 1px solid var(--line);
  }
  .share-code {
    position: absolute;
    right: 56px;
    top: 109px;
    color: var(--g3);
    font: 500 240px/.92 var(--sans);
    letter-spacing: -0.065em;
  }
  .share-resume .share-copy h1 { font-size: 158px; }
`;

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

  await page.evaluate(async ({ name, caption }) => {
    const siteName = document.querySelector('.top-bar .me').textContent.trim();
    const pageTitle = document.querySelector('main h1').textContent.trim();
    const cloud = document.querySelector('[data-scene] canvas.mini');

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
      let left = width, top = height, right = 0, bottom = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] === 0) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
      const cropped = document.createElement('canvas');
      cropped.width = right - left + 1;
      cropped.height = bottom - top + 1;
      cropped.getContext('2d').drawImage(cloud, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
      const visual = new Image();
      visual.className = 'share-visual';
      visual.src = cropped.toDataURL();
      await visual.decode();
      card.append(visual);
    }

    const photoSelector = { about: '.about-photo img', photography: '#p1 img' }[name];
    if (photoSelector) {
      const photo = document.querySelector(photoSelector);
      const visual = new Image();
      visual.className = name === 'about' ? 'share-portrait' : 'share-visual share-photo';
      visual.src = photo.currentSrc || photo.src;
      await visual.decode();
      card.append(visual);
    }

    if (name === 'projects') {
      const list = document.createElement('ul');
      list.className = 'share-work-list';
      for (const project of document.querySelectorAll('.index .nm')) {
        const row = document.createElement('li');
        row.textContent = project.textContent.trim();
        list.append(row);
      }
      card.append(list);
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
  }, { name, caption });
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  });

  for (const [name, [path, caption]] of Object.entries(pages)) {
    if (only.length && !only.includes(name)) continue;
    const response = await page.goto(new URL(path, base).href);
    if (!response?.ok() && !(name === 'not-found' && response?.status() === 404)) {
      throw new Error(`Sharing image: could not load ${path}`);
    }
    await prepareCard(page, name, caption);
    await page.locator('.share-card').screenshot({ path: `public/og/${name}.jpg`, quality: 92 });
    console.log(name);
  }
} finally {
  await browser.close();
}
