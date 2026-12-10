// Every black-box test imports `test` from here: it records Chromium's JS
// coverage for the page and hands it to the coverage report. Tests never
// import app code; they only use the site through the browser.
const base = require('@playwright/test');
const { CoverageReport } = require('monocart-coverage-reports');
const options = require('./coverage-options');

// Third-party font sheets are stubbed so runs stay offline and repeatable.
const FONT_HOSTS = /fonts\.(googleapis|gstatic)\.com/;

const test = base.test.extend({
  stubFonts: [
    async ({ page }, use) => {
      await page.route(FONT_HOSTS, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
      await use();
    },
    { auto: true },
  ],
  autoCoverage: [
    async ({ page, browserName }, use) => {
      const track = browserName === 'chromium';
      if (track) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      if (track) {
        const coverage = await page.coverage.stopJSCoverage();
        await new CoverageReport(options).add(coverage);
      }
    },
    { auto: true },
  ],
});

// Helpers for starting from a returning visitor's saved settings. The storage
// keys and shapes are the site's public storage contract.
const PREFS_KEY = 'lm-v3-prefs';
const UNLOCK_KEY = 'lm-v3-unlocked';

const THEMES = [
  { key: 'glass', label: 'Glass' },
  { key: 'slate', label: 'Slate' },
  { key: 'mac', label: 'Retro' },
  { key: 'wii', label: 'Channel' },
  { key: 'aero', label: 'Aero' },
  { key: 'brutalv2', label: 'Brutalist' },
];

/** Seed storage before the first page script runs (once per test page). */
async function seed(page, { prefs, unlocked, raw } = {}) {
  await page.addInitScript(
    ({ prefs, unlocked, raw, PREFS_KEY, UNLOCK_KEY }) => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      if (prefs) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      if (raw) for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
      if (unlocked) localStorage.setItem(UNLOCK_KEY, JSON.stringify(unlocked));
    },
    { prefs, unlocked, raw, PREFS_KEY, UNLOCK_KEY }
  );
}

/** Open a page pinned to one theme and color mode. */
async function visit(page, path, { option = 'glass', mode = 'light', ...prefs } = {}, extra = {}) {
  await seed(page, {
    prefs: { themeMode: mode, refreshMode: 'keep', pinned: option, hidden: [], fx: true, ...prefs },
    ...extra,
  });
  await page.goto(path);
  await waitReady(page);
}

/** The appearance button names the theme once the app has taken over. */
async function waitReady(page) {
  await page.getByRole('button', { name: /^Appearance settings, currently / }).waitFor();
}

async function openPicker(page) {
  await page.getByRole('button', { name: /^Appearance settings/ }).click();
  const panel = page.getByRole('dialog', { name: 'Appearance and theme rotation' });
  await panel.waitFor();
  return panel;
}

const html = (page) => page.locator('html');

module.exports = {
  test,
  expect: base.expect,
  THEMES,
  PREFS_KEY,
  UNLOCK_KEY,
  seed,
  visit,
  waitReady,
  openPicker,
  html,
};

