const { test, expect } = require('./fixtures');
const { THEMES, seed, visit, waitReady, openPicker, html } = require('./visit');

for (const { key, label } of THEMES) {
  for (const mode of ['light', 'dark']) {
    test(`${label} renders in ${mode} mode without errors`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await visit(page, '/', { option: key, mode });
      await expect(html(page)).toHaveAttribute('data-option', key);
      await expect(html(page)).toHaveAttribute('data-theme', mode);
      await expect(page.getByRole('button', { name: `Appearance settings, currently ${label}` })).toBeVisible();
      await page.getByRole('navigation', { name: 'Primary', exact: true }).getByRole('link', { name: 'Projects' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
}

for (const key of ['mac', 'wii']) {
  test(`${key === 'mac' ? 'Retro' : 'Channel'} renders with its screen effect off`, async ({ page }) => {
    await visit(page, '/', { option: key, fx: false });
    await expect(html(page)).toHaveAttribute('data-option', key);
    await expect(html(page)).toHaveAttribute('data-fx', 'off');
  });
}

test('reduced motion still renders every backdrop', async ({ context }) => {
  for (const { key } of THEMES) {
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visit(page, '/', { option: key });
    await expect(html(page)).toHaveAttribute('data-option', key);
    await page.close();
  }
});

test.describe('appearance picker', () => {
  test('opens from the button with focus on the current theme, and Escape returns focus', async ({ page }) => {
    await visit(page, '/', { option: 'slate' });
    const trigger = page.getByRole('button', { name: /^Appearance settings/ });
    const panel = await openPicker(page);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByRole('button', { name: 'Slate', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('closes when clicking elsewhere on the page', async ({ page }) => {
    await visit(page, '/');
    const panel = await openPicker(page);
    await page.getByRole('heading', { level: 1, name: 'Home' }).click();
    await expect(panel).toBeHidden();
  });

  test('picking a theme switches the whole site to it', async ({ page }) => {
    await visit(page, '/', { option: 'glass' });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Aero', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-option', 'aero');
    await expect(panel.getByRole('button', { name: 'Aero', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Appearance settings, currently Aero' })).toBeVisible();
  });

  test('Light and Dark set the color mode, and System follows the device', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await visit(page, '/', { mode: 'light' });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await panel.getByRole('button', { name: 'System', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  });

  test('Shuffle moves to a different theme and says which', async ({ page }) => {
    await visit(page, '/', { option: 'slate' });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Shuffle to another aesthetic' }).click();
    await expect(html(page)).not.toHaveAttribute('data-option', 'slate');
    await expect(page.locator('#toast')).toHaveText(/^Switched to /);
  });

  test('Retro offers a CRT switch and Channel a TV blur switch', async ({ page }) => {
    await visit(page, '/', { option: 'mac' });
    let panel = await openPicker(page);
    const fx = panel.getByRole('group', { name: 'Screen effect' });
    await expect(panel.locator('#picker-fx-label')).toHaveText('CRT effect');
    await fx.getByRole('button', { name: 'Off' }).click();
    await expect(html(page)).toHaveAttribute('data-fx', 'off');
    await expect(page.locator('#toast')).toHaveText('CRT effect off');
    await fx.getByRole('button', { name: 'Off' }).click(); // already off: no change
    await panel.getByRole('button', { name: 'Channel', exact: true }).click();
    await expect(panel.locator('#picker-fx-label')).toHaveText('TV blur');
    await fx.getByRole('button', { name: 'On' }).click();
    await expect(html(page)).toHaveAttribute('data-fx', 'on');
    await expect(page.locator('#toast')).toHaveText('TV blur on');
    await panel.getByRole('button', { name: 'Glass', exact: true }).click();
    await expect(panel.locator('#picker-fx-row')).toBeHidden();
  });
});

test.describe('theme on refresh', () => {
  test('Keep current shows the same theme after a reload', async ({ page }) => {
    await visit(page, '/', { option: 'brutalv2', refreshMode: 'random', pinned: null });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Brutalist', exact: true }).click();
    await panel.getByRole('button', { name: 'Keep current' }).click();
    await expect(page.locator('#toast')).toHaveText('Always showing Brutalist on refresh');
    await expect(panel.locator('#picker-summary-text')).toHaveText('Always Brutalist');
    await page.reload();
    await waitReady(page);
    await expect(html(page)).toHaveAttribute('data-option', 'brutalv2');
  });

  test('Random picks a different theme on reload, never a skipped one', async ({ page }) => {
    await seed(page, {
      prefs: { themeMode: 'light', refreshMode: 'random', pinned: null, hidden: ['slate', 'mac', 'wii', 'aero'], fx: true },
      raw: { 'lm-v3-last-opt': 'glass' },
    });
    await page.goto('/');
    await waitReady(page);
    // Pool is Glass + Brutalist, and the last theme is never repeated.
    await expect(html(page)).toHaveAttribute('data-option', 'brutalv2');
    await page.reload();
    await waitReady(page);
    await expect(html(page)).toHaveAttribute('data-option', 'glass');
  });

  test('switching back to Random says how many themes are in rotation', async ({ page }) => {
    await visit(page, '/', { option: 'glass', hidden: ['slate'] });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Random' }).click();
    await expect(page.locator('#toast')).toHaveText('Random across 5 of 6 themes');
    await panel.getByRole('button', { name: 'Never show Slate on refresh' }).waitFor({ state: 'detached' }).catch(() => {});
    await panel.getByRole('button', { name: 'Include Slate on refresh' }).click();
    await panel.getByRole('button', { name: 'Keep current' }).click();
    await panel.getByRole('button', { name: 'Random' }).click();
    await expect(page.locator('#toast')).toHaveText('Random across all 6 themes');
  });

  test('skipping themes shrinks the rotation, and Reset brings them all back', async ({ page }) => {
    await visit(page, '/', { option: 'glass', refreshMode: 'random', pinned: null });
    const panel = await openPicker(page);
    await expect(panel.locator('#picker-summary-text')).toHaveText('All 6');
    await panel.getByRole('button', { name: 'Never show Slate on refresh' }).click();
    await expect(page.locator('#toast')).toHaveText('Skipping Slate on refresh');
    await expect(panel.locator('[data-opt-card="slate"]')).toHaveAttribute('data-skipped', 'true');
    await expect(panel.locator('#picker-summary-text')).toHaveText('5 of 6');
    await panel.getByRole('button', { name: 'Include Slate on refresh' }).click();
    await expect(page.locator('#toast')).toHaveText('Slate back in rotation');
    await panel.getByRole('button', { name: 'Never show Aero on refresh' }).click();
    await panel.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('#toast')).toHaveText('Rotation reset to all 6 themes');
    await expect(panel.locator('#picker-summary-text')).toHaveText('All 6');
  });

  test('skipping the theme on screen switches away from it', async ({ page }) => {
    await visit(page, '/', { option: 'aero' });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Random' }).click();
    await panel.getByRole('button', { name: 'Never show Aero on refresh' }).click();
    await expect(html(page)).not.toHaveAttribute('data-option', 'aero');
  });

  test('the last theme in rotation cannot be skipped', async ({ page }) => {
    await visit(page, '/', { option: 'glass', refreshMode: 'random', pinned: null, hidden: ['slate', 'mac', 'wii', 'aero', 'brutalv2'] });
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Never show Glass on refresh' }).click();
    await expect(page.locator('#toast')).toHaveText('Keep at least one theme in rotation');
    await expect(panel.locator('#picker-summary-text')).toHaveText('1 of 6');
  });

  test('skipping is paused while a theme is kept', async ({ page }) => {
    await visit(page, '/', { option: 'glass' });
    const panel = await openPicker(page);
    const skip = panel.getByRole('button', { name: 'Never show Slate on refresh' });
    await expect(skip).toHaveAttribute('aria-disabled', 'true');
    await expect(skip).toHaveAttribute('tabindex', '-1');
    await skip.click({ force: true });
    await expect(panel.locator('[data-opt-card="slate"]')).toHaveAttribute('data-skipped', 'false');
  });
});

test.describe('saved settings', () => {
  test('old theme names from earlier versions still load', async ({ page }) => {
    await seed(page, { prefs: { themeMode: 'light', refreshMode: 'keep', pinned: 'aqua', hidden: ['film'] } });
    await page.goto('/');
    await waitReady(page);
    await expect(html(page)).toHaveAttribute('data-option', 'wii');
  });

  test('a corrupted settings value falls back to defaults', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await seed(page, { raw: { 'lm-v3-prefs': '{not json' } });
    await page.goto('/');
    await waitReady(page);
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    const panel = await openPicker(page);
    await expect(panel.getByRole('button', { name: 'System', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('#picker-summary-text')).toHaveText('All 6');
  });

  test('a light/dark choice saved by the first version is kept', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await seed(page, { raw: { 'lm-v3-theme': 'dark' } });
    await page.goto('/');
    await waitReady(page);
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  });

  test('skipping every theme is undone so the site still has one to show', async ({ page }) => {
    await seed(page, {
      prefs: { themeMode: 'light', refreshMode: 'random', hidden: ['glass', 'slate', 'mac', 'wii', 'aero', 'brutalv2'] },
    });
    await page.goto('/');
    await waitReady(page);
    const panel = await openPicker(page);
    await expect(panel.locator('#picker-summary-text')).toHaveText('All 6');
  });
});
