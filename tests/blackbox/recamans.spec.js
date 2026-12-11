const { test, expect, visit } = require('./fixtures');

// The visualization is its own Vercel project, proxied at /recamans by the
// rewrites in next.config.js. These tests hit the live upstream app.

test('/recamans serves the proxied visualization and keeps the address', async ({ request }) => {
  const res = await request.get('/recamans', { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('/recamans/assets/');
});

test('/recamans/ redirects to /recamans', async ({ request }) => {
  const res = await request.get('/recamans/', { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toBe('/recamans');
});

test('the proxy keeps the query string', async ({ request }) => {
  const res = await request.get('/recamans?n=20', { maxRedirects: 0 });
  expect(res.status()).toBe(200);
});

const STROKES = (page) =>
  page.locator('#proj-recamans .p-icon path').evaluateAll((paths) => paths.map((p) => getComputedStyle(p).stroke));

test('the Projects page shows the Recamán card with its links', async ({ page }) => {
  await visit(page, '/projects');
  const card = page.locator('#proj-recamans');
  await expect(card.getByRole('heading', { name: 'Recamán’s Sequence' })).toBeVisible();
  await expect(card.getByText('A simple rule that swings.')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Open the visualization' })).toHaveAttribute('href', '/recamans');
  await expect(card.getByRole('link', { name: 'GitHub repository for Recamán’s Sequence' })).toHaveAttribute(
    'href',
    'https://github.com/McMeans/recamans'
  );
});

test('the Recamán mark keeps its light colors in the light site theme, even on a dark OS', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await visit(page, '/projects', { mode: 'light' });
  expect(await STROKES(page)).toEqual([
    'rgb(113, 122, 136)',
    'rgb(26, 32, 41)',
    'rgb(36, 59, 107)',
    'rgb(36, 59, 107)',
  ]);
});

test('the Recamán mark uses its dark colors in the dark site theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await visit(page, '/projects', { mode: 'dark' });
  expect(await STROKES(page)).toEqual([
    'rgb(106, 116, 133)',
    'rgb(234, 238, 244)',
    'rgb(156, 184, 232)',
    'rgb(156, 184, 232)',
  ]);
});

test('the home card opens the visualization', async ({ page }) => {
  await visit(page, '/');
  await expect(page.locator('a.home-card', { hasText: 'Recamán’s Sequence' })).toHaveAttribute('href', '/recamans');
});
