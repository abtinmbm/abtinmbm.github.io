import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { featured } from '../src/data/projects';

const pages = ['/', '/projects/', '/projects/andon/', '/projects/daruma/', '/projects/image-stitcher/', '/projects/lloyd/', '/projects/survey-executive/', '/projects/dose-coach/', '/about/', '/resume/', '/photography/', '/404'];
const widths = [320, 390, 768, 1280, 1920];

for (const path of pages) {
  test(`${path} loads without console errors and passes axe`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const response = await page.goto(path, { waitUntil: 'load' });
    expect(response?.status()).toBe(200);
    await expect(page.locator('#boot')).toBeHidden();
    await expect(page.locator('h1')).toHaveCount(1);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const w of widths) {
    test(`${path} has no horizontal overflow at ${w}px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test(`${path} can be worked through with the keyboard`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const links = await page.locator('a[href]:visible').count();
    const seen = new Set<string>();
    for (let i = 0; i < links + 2; i++) {
      await page.keyboard.press('Tab');
      const tag = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return '';
        const style = getComputedStyle(el);
        return `${el.tagName}|${el.getAttribute('href')}|${style.outlineStyle !== 'none' || style.textDecorationThickness !== 'auto'}`;
      });
      if (tag) seen.add(tag);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
}

test('the homepage and Work page are readable without JavaScript', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('#boot')).toBeHidden();
  for (const p of featured()) await expect(page.getByRole('heading', { name: p.name, level: 2 })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Work' }).click();
  await expect(page.getByRole('list', { name: 'Projects' }).getByRole('link')).toHaveCount(featured().length);
  await expect(page.getByRole('table', { name: 'Earlier projects' })).toBeVisible();
  await ctx.close();
});

test('every project page tells its story in plain sentences and keeps the long read', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const p of featured()) {
    await page.goto(p.href!);
    await expect(page.locator('.told .say')).toHaveCount(3);
    await expect(page.locator('.told .say').first()).toBeVisible();
    await expect(page.locator('#data')).toBeAttached();
  }
});


test('the Andon replay plays when motion is allowed and can be paused', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/projects/andon/');
  const fig = page.locator('[data-replay][aria-describedby="replay-cap"]');
  await fig.scrollIntoViewIfNeeded();
  const now = fig.locator('.rp-now');
  const first = await now.textContent();
  await page.waitForTimeout(800);
  expect(await now.textContent()).not.toBe(first);
  await fig.getByRole('button', { name: 'Pause replay' }).click();
  const paused = await now.textContent();
  await page.waitForTimeout(500);
  expect(await now.textContent()).toBe(paused);
});

for (const path of ['/projects/andon/']) {
  test(`${path} can seek with sound on and preserves sound on pause and resume`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const replay = page.locator('[data-replay]:not([data-trace])');
    const sound = replay.getByRole('button', { name: 'Sound', exact: true });
    const audio = replay.locator('audio');
    const position = () => audio.evaluate((el: HTMLAudioElement) => el.currentTime);
    const timeline = replay.getByRole('slider', { name: 'Replay time' });

    await sound.click();
    await expect(audio).toHaveJSProperty('paused', false);
    await timeline.focus();
    await page.keyboard.press('Home');
    await expect.poll(position).toBeLessThan(5);
    await replay.getByRole('button', { name: 'Jump to fault' }).click();
    await expect.poll(position).toBeGreaterThan(115);
    await expect.poll(() => timeline.evaluate((el: HTMLInputElement) => el.valueAsNumber)).toBeGreaterThan(115);

    await timeline.scrollIntoViewIfNeeded();
    const bounds = (await timeline.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width * 0.75, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(position).toBeLessThan(70);
    await expect.poll(position).toBeGreaterThan(50);

    await replay.getByRole('button', { name: 'Pause replay' }).click();
    await expect(audio).toHaveJSProperty('paused', true);
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await replay.getByRole('button', { name: 'Play replay' }).click();
    await expect(audio).toHaveJSProperty('paused', false);
    await expect(audio).toHaveJSProperty('muted', false);
    await expect.poll(position).toBeGreaterThan(50);
  });
}

test('the hardware replays use independent board traces and synchronized audio', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/projects/andon/#demo');
  const sunon = page.locator('[data-replay][aria-describedby="sunon-trace-caption"]');
  const anvision = page.locator('[data-replay][aria-describedby="anvision-trace-caption"]');
  await expect(sunon.locator('svg')).toContainText('Red 29.1 s later');
  await expect(anvision.locator('svg')).toContainText('Red 3.5 s later');
  const sunonAudio = sunon.locator('audio');
  const anvisionAudio = anvision.locator('audio');
  await expect(sunonAudio).toHaveJSProperty('paused', true);
  await expect(anvisionAudio).toHaveJSProperty('paused', true);
  for (const replay of [sunon, anvision]) {
    const audio = replay.locator('audio');
    const timeline = replay.getByRole('slider', { name: 'Replay time' });
    await replay.getByRole('button', { name: 'Jump to fault' }).click();
    await replay.getByRole('button', { name: 'Sound', exact: true }).click();
    await expect(audio).toHaveJSProperty('paused', false);
    await expect(audio).toHaveJSProperty('muted', false);
    await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(1);
    await expect.poll(async () => {
      const playhead = await timeline.evaluate((el: HTMLInputElement) => el.valueAsNumber);
      const playback = await audio.evaluate((el: HTMLAudioElement) => el.currentTime);
      return Math.abs(playhead - playback);
    }).toBeLessThan(0.5);
  }
  await expect(sunonAudio).toHaveJSProperty('paused', true);
  await anvision.getByRole('button', { name: 'Pause replay' }).click();
  await expect(anvisionAudio).toHaveJSProperty('paused', true);
});

test('Andon section links match the title bars and hardware replays use the overview width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/projects/andon/');
    const sections = await page.locator('.proj .toc a').evaluateAll((links) => links.map((link) => {
      const id = link.getAttribute('href')!;
      return [id, document.querySelector(`${id} .tb .t`)?.textContent?.match(/\d+/)?.[0]];
    }));
    expect(sections).toEqual([
      ['#how', '02'], ['#data', '03'], ['#results', '04'], ['#hard', '05'],
      ['#hardware', '06'], ['#live', '07'], ['#demo', '08'],
    ]);
    const [overview, ...hardware] = await page.locator('.proj [data-replay]').evaluateAll((replays) =>
      replays.map((replay) => {
        const { x, width } = replay.getBoundingClientRect();
        return [x, width];
      }));
    expect(hardware).toEqual([overview, overview]);
  }
});

test('the stitcher map grows with the slider and the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects/image-stitcher/');
  const range = page.locator('#grow-range');
  const on = page.locator('.grow-frame.on');
  await expect(on).toHaveAttribute('data-n', '20');
  await range.focus();
  await page.keyboard.press('ArrowRight');
  await expect(on).toHaveAttribute('data-n', '40');
  await expect(range).toHaveAttribute('aria-valuetext', '40 photos');
  await page.keyboard.press('End');
  await expect(on).toHaveAttribute('data-n', '91');
  await expect(page.locator('.grow-frame[aria-hidden="true"]')).toHaveCount(4);
  await page.locator('.grow-ticks button', { hasText: '60' }).click();
  await expect(on).toHaveAttribute('data-n', '60');
});

test('the stitcher page shows the finished map without JavaScript', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto('/projects/image-stitcher/');
  await expect(page.locator('.grow-frame.on')).toHaveAttribute('data-n', '91');
  await expect(page.locator('.grow-ctl')).toBeHidden();
  await ctx.close();
});

test('sharing images load and the sitemap lists every content page', async ({ page, request }) => {
  const seen = new Set<string>();
  for (const path of pages) {
    await page.goto(path);
    const img = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(img).toBeTruthy();
    const res = await request.get(new URL(img!).pathname);
    expect(res.status(), img!).toBe(200);
    seen.add(img!);
    if (path !== '/404') await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://abtinmbm.github.io${path}`);
  }
  expect(seen.size).toBe(pages.length);
  const map = await (await request.get('/sitemap.xml')).text();
  for (const path of pages.filter((p) => p !== '/404')) expect(map).toContain(`https://abtinmbm.github.io${path}<`);
  expect((await request.get('/robots.txt')).status()).toBe(200);
});

test('the photo viewer moves with the buttons, the keyboard and the film strip', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/photography/');
  const centreOffset = await page.locator('.photo-window').evaluate((viewer) => {
    const { left, width } = viewer.getBoundingClientRect();
    return left + (width - document.documentElement.clientWidth) / 2;
  });
  expect(centreOffset).toBeCloseTo(0, 0);
  const count = page.locator('.count b');
  await expect(count).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Previous photo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next photo' }).click();
  await expect(count).toHaveText('2');
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('3');
  await page.locator('.thumb').nth(9).click();
  await expect(count).toHaveText('10');
  await expect(page.locator('.thumb').nth(9)).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveURL(/#p10$/);
  await page.keyboard.press('ArrowLeft');
  await expect(count).toHaveText('9');
});

test('the contact sheet opens photos in the viewer and restores a linked selection', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/photography/');
  const toggle = page.getByRole('button', { name: 'Contact sheet' });
  const viewer = page.locator('.track');
  const grid = page.getByRole('navigation', { name: 'All photos' });

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(viewer).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  await grid.getByRole('link', { name: /^Photo 01:/ }).press('Enter');
  await expect(viewer).toBeFocused();
  await expect(page).toHaveURL(/\/photography\/#p1$/);

  await page.goto('/photography/?view=contact-sheet#p10');
  const photo = grid.getByRole('link', { name: /^Photo 10:/ });
  await expect(photo).toHaveAttribute('aria-current', 'true');
  await photo.click();
  await expect(page.locator('.count b')).toHaveText('10');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/\/photography\/#p10$/);
});

test('the stitcher map builds itself once when it comes into view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/projects/image-stitcher/');
  await page.locator('.grow-stack').scrollIntoViewIfNeeded();
  await expect(page.locator('.grow-frame.on')).toHaveAttribute('data-n', '91', { timeout: 6000 });
  await expect(page.locator('#grow-range')).toHaveAttribute('aria-valuetext', '91 photos');
});

test('the match pair switches between before and after with the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects/image-stitcher/');
  const fig = page.locator('[data-mp]');
  const after = page.locator('.mp-tabs button[data-k="2"]');
  await expect(page.locator('path.mp-l.k0')).toBeVisible();
  await expect(page.locator('path.mp-l.k2')).toBeHidden();
  await after.focus();
  await page.keyboard.press('Enter');
  await expect(fig).toHaveAttribute('data-k', '2');
  await expect(after).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('path.mp-l.k2')).toBeVisible();
  await expect(page.locator('path.mp-l.k0')).toBeHidden();
});

test('the arrival map shows every footprint when motion is reduced, and replays when allowed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects/image-stitcher/');
  await expect(page.locator('.arr-p')).toHaveCount(91);
  await expect(page.locator('.arr-p.off')).toHaveCount(0);
  await expect(page.locator('.arr-play')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await page.locator('.arr').scrollIntoViewIfNeeded();
  await expect(page.locator('.arr-now')).toContainText('All 91 photos in', { timeout: 15000 });
  await expect(page.locator('.arr-p.off')).toHaveCount(0);
});

test('each spectrogram clip plays and stops from its button', async ({ page }) => {
  await page.goto('/projects/andon/');
  const [normal, fault] = await page.locator('[data-listen]').all();
  const btn = normal.locator('.spec-play');
  await btn.focus();
  await page.keyboard.press('Enter');
  await expect(normal).toHaveClass(/playing/);
  await expect(btn).toHaveAttribute('aria-label', /Stop/);
  await fault.locator('.spec-play').click();
  await expect(fault).toHaveClass(/playing/);
  await expect(normal).not.toHaveClass(/playing/);
  await fault.locator('.spec-play').click();
  await expect(fault).not.toHaveClass(/playing/);
});

test('status badges read from the project list', async ({ page }) => {
  await page.goto('/projects/');
  const stitcher = featured().find((project) => project.slug === 'image-stitcher')!;
  const lloyd = featured().find((project) => project.slug === 'lloyd')!;
  await expect(page.locator('#image-stitcher .meta')).toContainText(new RegExp(stitcher.status, 'i'));
  await expect(page.locator('#lloyd .meta')).toContainText(new RegExp(lloyd.status, 'i'));
});

test('the survey replay shows the finished survey when motion is reduced, and replays when allowed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects/survey-executive/');
  const fig = page.locator('[data-survey]').first();
  await expect(fig.locator('.sv-states [aria-current]')).toHaveText('Complete');
  await expect(fig.getByRole('button', { name: 'Replay the survey' })).toBeHidden();
  await expect(page.getByText(/simulated/i).first()).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  const replay = fig.getByRole('button', { name: 'Replay the survey' });
  await replay.scrollIntoViewIfNeeded();
  await replay.click();
  await expect(fig.locator('.sv-states [aria-current]')).toHaveText(/Planning|Surveying/);
  await expect(fig.locator('.sv-states [aria-current]')).toHaveText('Complete', { timeout: 25_000 });
});

test('the tilt slider steps through the six recorded tilts', async ({ page }) => {
  await page.goto('/projects/survey-executive/');
  const fig = page.locator('[data-tilt]');
  const slider = fig.getByRole('slider', { name: 'Tilt (pitch)' });
  await expect(fig.locator('[data-k="kept"]')).toHaveText('410 m²');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(fig.locator('[data-k="pitch"]')).toHaveText('30°');
  await expect(fig.locator('[data-k="kept"]')).toHaveText('1,073 m²');
  await page.keyboard.press('Home');
  await expect(fig.locator('.lab.counts')).toHaveText('The whole photo counts');
  await expect(fig.locator('.lab.lost')).toBeHidden();
});

test('the Lloyd playground adds drones and the survey playground reacts to a lost drone', async ({ page }) => {
  await page.goto('/projects/lloyd/');
  await page.locator('#try').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-lloyd-play] [data-out]')).toContainText('10 drones');
  await page.getByRole('button', { name: 'Add one drone' }).click();
  await expect(page.locator('[data-lloyd-play] [data-out]')).toContainText('11 drones');
  await page.goto('/projects/survey-executive/');
  await page.locator('#try').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Shut off drone-02' }).click();
  await expect(page.locator('[data-survey-play] [data-out]')).toContainText('2 of 3 drones flying');
  await expect(page.locator('[data-survey-play] [data-say]')).toContainText('drone-02 shut off');
});

test('the Work page clouds replay on hover and rest on the finished frame', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/projects/');
  const row = page.locator('#lloyd'), cloud = row.locator('canvas');
  await row.scrollIntoViewIfNeeded();
  await expect(cloud).toHaveAttribute('data-ready', '');
  const shot = () => cloud.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const rest = await shot();
  await row.hover();
  await expect.poll(shot).not.toBe(rest);
  await page.mouse.move(2, 2);
  await expect.poll(shot).toBe(rest);
});

test('a home chapter keeps its readout on screen from start to end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  for (const at of [0, 0.25, 0.5]) {
    const box = await page.evaluate((k) => {
      const ch = document.querySelector<HTMLElement>('.ch')!;
      window.scrollTo(0, ch.offsetTop + innerHeight * k);
      return ch.querySelector('.live')!.getBoundingClientRect().toJSON();
    }, at);
    expect(box.top).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThanOrEqual(900);
  }
});

test('a clicked Work cloud grows into its project page, and a modified click is left alone', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/projects/');
  const row = page.locator('#daruma a');
  await expect(row.locator('canvas')).toHaveAttribute('data-ready', '');
  const [tab] = await Promise.all([context.waitForEvent('page'), row.click({ modifiers: ['ControlOrMeta'] })]);
  await expect(page.locator('canvas.cloud-grow')).toHaveCount(0);
  await tab.close();
  await row.click();
  await expect(page.locator('canvas.cloud-grow')).toHaveCount(1);
  await expect(page).toHaveURL(/\/projects\/daruma\/$/);
  await expect(page.locator('#field')).toBeVisible();
  // the frame handed over is used once, then this page draws its own
  await expect.poll(() => page.locator('#field').evaluate((c) => (c as HTMLElement).style.backgroundImage)).toBe('');
  expect(await page.evaluate(() => sessionStorage.getItem('cloud-frame'))).toBeNull();
});

test('every project page ends with the next project’s cloud', async ({ page }) => {
  for (const p of featured()) {
    await page.goto(p.href!);
    const next = page.locator('.onward a.next');
    await next.scrollIntoViewIfNeeded();
    await expect(next.locator('canvas')).toHaveAttribute('data-ready', '');
    expect(await next.getAttribute('href')).not.toBe(p.href);
  }
});

test('Push it replays the simulated push, and is hidden when motion is reduced', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/projects/daruma/');
  await expect(page.locator('#boot')).toBeHidden();
  const red = () => page.locator('#field').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > 150 && d[i + 1] < 90) n++;
    return n;
  });
  await page.waitForTimeout(3500);
  expect(await red()).toBe(0);
  await page.getByRole('button', { name: 'Push it' }).click();
  await expect.poll(red, { intervals: [100] }).toBeGreaterThan(50);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('[data-push]')).toBeHidden();
});

test('the Andon light runs only while the recording plays', async ({ page }) => {
  await page.goto('/projects/andon/');
  const lamps = page.locator('.phead .lamps');
  await expect(lamps).toBeHidden();
  const hear = page.locator('.phead [data-hear]');
  await hear.click();
  await expect(lamps).toBeVisible();
  await expect(lamps).toHaveAttribute('data-light', 'green');
  await expect(lamps).toHaveAttribute('data-light', 'red', { timeout: 20_000 });
  await hear.click();
  await expect(lamps).toBeHidden();
});
