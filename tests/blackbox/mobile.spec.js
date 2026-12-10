const { test, expect, visit } = require('./fixtures');

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const bar = (page) => page.getByRole('navigation', { name: 'Primary mobile bar' });
const sheet = (page) => page.getByRole('navigation', { name: 'More pages' });

test('the bottom bar holds the main pages and marks the current one', async ({ page }) => {
  await visit(page, '/projects');
  await expect(bar(page).getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page');
  await bar(page).getByRole('link', { name: 'Resume' }).click();
  await expect(page).toHaveURL(/\/resume$/);
});

test('More opens a sheet of the other pages, and picking one closes it', async ({ page }) => {
  await visit(page, '/');
  const more = bar(page).getByRole('button', { name: 'More' });
  await more.click();
  await expect(sheet(page)).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(sheet(page).getByRole('link', { name: 'Experience' })).toBeFocused();
  await sheet(page).getByRole('link', { name: 'Education' }).click();
  await expect(page).toHaveURL(/\/education$/);
  await expect(sheet(page)).toBeHidden();
  await expect(more).toHaveAttribute('data-active', 'true');
});

test('Escape closes the sheet and returns focus to More', async ({ page }) => {
  await visit(page, '/');
  const more = bar(page).getByRole('button', { name: 'More' });
  await more.click();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(more).toBeFocused();
});

test('tapping outside the sheet closes it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, '/');
  await bar(page).getByRole('button', { name: 'More' }).click();
  await expect(sheet(page)).toBeVisible();
  await page.locator('#mobile-nav-backdrop').click({ position: { x: 20, y: 20 } });
  await expect(sheet(page)).toBeHidden();
});

test('widening to desktop closes the sheet', async ({ page }) => {
  await visit(page, '/');
  await bar(page).getByRole('button', { name: 'More' }).click();
  await expect(sheet(page)).toBeVisible();
  await page.setViewportSize({ width: 1200, height: 844 });
  await expect(sheet(page)).toBeHidden();
});
