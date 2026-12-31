// Every black-box test imports `test` from here: it records Chromium's JS
// coverage for the page and hands it to the coverage report. Tests never
// import app code; they only use the site through the browser.
const base = require('@playwright/test');
const { CoverageReport } = require('monocart-coverage-reports');
const options = require('./coverage-options');

const { expect } = base;

const test = base.test.extend({
  autoCoverage: [
    async ({ page, browserName, javaScriptEnabled }, use) => {
      const track = browserName === 'chromium' && javaScriptEnabled !== false;
      if (track) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      if (track) {
        const coverage = await page.coverage.stopJSCoverage();
        if (coverage.length) await new CoverageReport(options).add(coverage);
      }
    },
    { auto: true },
  ],
  // Any error the page throws fails the test it happened in.
  noPageErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await use();
      expect(errors, 'errors thrown by the page').toEqual([]);
    },
    { auto: true },
  ],
});

const html = (page) => page.locator('html');
const nav = (page) => page.getByRole('navigation', { name: 'Sections' });
const heading = (page, name) => page.getByRole('heading', { level: 1, name });
const landmark = (page, name) => page.getByRole('group', { name: 'Landmarks that open each section' }).getByRole('link', { name });
const wagon = (page, name) => page.getByRole('group', { name: 'Projects, carried by train' }).getByRole('link', { name });

/** Starts as a returning visitor, with these settings saved (light, season, film). The names are the site's storage contract. */
async function returning(page, choices) {
  await page.addInitScript((choices) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    for (const [name, value] of Object.entries(choices)) localStorage.setItem(`lm-${name}`, value);
  }, choices);
}

/** Opens a page and waits until the island is on screen and the opening is over. */
async function openIsland(page, path = '/') {
  await page.goto(path);
  await islandReady(page);
}
async function islandReady(page) {
  await expect(html(page)).toHaveClass(/scene-ready/, { timeout: 30_000 });
  await expect(html(page)).not.toHaveClass(/intro|lifted/, { timeout: 15_000 });
}

/** The middle of something on the picture, once it has stopped moving. */
async function centre(locator) {
  let last = null;
  await expect(async () => {
    const box = await locator.boundingBox();
    const was = last;
    last = box;
    expect(box && was && Math.hypot(box.x - was.x, box.y - was.y) < 0.6).toBe(true);
  }).toPass({ intervals: [120] });
  return [last.x + last.width / 2, last.y + last.height / 2];
}

/** A picture of part of the island, to compare with a later one. */
const look = (page, [x, y], r = 60) =>
  page.screenshot({ clip: { x: Math.max(0, x - r), y: Math.max(0, y - r), width: r * 2, height: r * 2 } });

/** How much of two pictures of the same spot looks different, in percent. Changes too faint to see do not count. */
async function difference(page, a, b) {
  return page.evaluate(async (pngs) => {
    const [p, q] = await Promise.all(pngs.map(async (png) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const ink = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
      ink.drawImage(picture, 0, 0);
      return ink.getImageData(0, 0, picture.width, picture.height).data;
    }));
    let changed = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(p[i + c] - q[i + c]))) > 16) changed++;
    return (changed / (p.length / 4)) * 100;
  }, [a, b].map((png) => png.toString('base64')));
}
/** Below this, two pictures look the same (percent). */
const SAME = 0.25;

module.exports = { test, expect, html, nav, heading, landmark, wagon, returning, openIsland, islandReady, centre, look, difference, SAME };
