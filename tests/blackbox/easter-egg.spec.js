const { test, expect } = require('./fixtures');
const { THEMES, visit, waitReady, openPicker, html, UNLOCK_KEY } = require('./visit');

const logo = (page) => page.getByRole('button', { name: 'Replay drawing of the lm mark' });
const unlockTag = (page) => page.locator('#unlock-tag');

async function pickTheme(page, label) {
  const panel = await openPicker(page);
  await panel.getByRole('button', { name: label, exact: true }).click();
  await page.keyboard.press('Escape');
}

test('AFTERTHOUGHT is hidden until unlocked', async ({ page }) => {
  await visit(page, '/');
  const panel = await openPicker(page);
  await expect(panel.locator('[data-opt-card]')).toHaveCount(6);
  await expect(panel.getByRole('button', { name: 'AFTERTHOUGHT', exact: true })).toHaveCount(0);
});

test('clicking the logo once on each of the six themes unlocks AFTERTHOUGHT', async ({ page }) => {
  await visit(page, '/', { option: 'glass' });
  for (const { label } of THEMES) {
    await pickTheme(page, label);
    await logo(page).click();
  }
  await expect(unlockTag(page)).toHaveText('AFTERTHOUGHT unlocked');
  await expect(unlockTag(page)).toBeVisible();
  // The visitor stays on the theme they were on.
  await expect(html(page)).toHaveAttribute('data-option', 'brutalv2');
  const panel = await openPicker(page);
  await expect(panel.locator('[data-opt-card]')).toHaveCount(7);
  await panel.getByRole('button', { name: 'AFTERTHOUGHT', exact: true }).click();
  await expect(html(page)).toHaveAttribute('data-option', 'afterthought');
  await expect(unlockTag(page)).toBeHidden({ timeout: 10_000 });
  // The unlock survives a reload.
  await page.reload();
  await waitReady(page);
  await expect(html(page)).toHaveAttribute('data-option', 'afterthought');
});

test('visiting every theme and clicking the logo only once does not unlock it', async ({ page }) => {
  await visit(page, '/', { option: 'glass' });
  for (const { label } of THEMES) await pickTheme(page, label);
  await logo(page).click();
  await page.waitForTimeout(2500);
  await expect(unlockTag(page)).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), UNLOCK_KEY)).toBeNull();
});

test('Shuffle steers toward themes whose logo is still unclicked', async ({ page }) => {
  await visit(page, '/', { option: 'glass' });
  await logo(page).click();
  // Five shuffles, one logo click after each: every shuffle must land on a new theme.
  for (let i = 0; i < 5; i++) {
    const panel = await openPicker(page);
    await panel.getByRole('button', { name: 'Shuffle to another aesthetic' }).click();
    await page.keyboard.press('Escape');
    await logo(page).click();
  }
  await expect(unlockTag(page)).toHaveText('AFTERTHOUGHT unlocked');
});

test('?unlock=afterthought unlocks it, opens it, and tidies the address', async ({ page }) => {
  await page.goto('/about?unlock=afterthought');
  await waitReady(page);
  await expect(html(page)).toHaveAttribute('data-option', 'afterthought');
  await expect(page).toHaveURL(/\/about$/);
  await expect(unlockTag(page)).toHaveText('AFTERTHOUGHT unlocked');
  const panel = await openPicker(page);
  await expect(panel.getByRole('button', { name: 'AFTERTHOUGHT', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('an unknown unlock code is ignored and removed from the address', async ({ page }) => {
  await page.goto('/?unlock=nope');
  await waitReady(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(html(page)).not.toHaveAttribute('data-option', 'afterthought');
  await expect(unlockTag(page)).toBeHidden();
});

test('a skipped AFTERTHOUGHT comes back into rotation when unlocked by link', async ({ page }) => {
  await visit(page, '/?unlock=afterthought', { option: 'glass', refreshMode: 'random', pinned: null, hidden: ['afterthought'] });
  const panel = await openPicker(page);
  await expect(panel.locator('[data-opt-card="afterthought"]')).toHaveAttribute('data-skipped', 'false');
});
