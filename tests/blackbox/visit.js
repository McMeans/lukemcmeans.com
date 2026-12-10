// How a returning visitor's saved settings look in localStorage, so a test can
// start from them. Keys and shapes are the site's public storage contract.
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

module.exports = { THEMES, PREFS_KEY, UNLOCK_KEY, seed, visit, waitReady, openPicker, html };
