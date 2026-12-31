const { test, expect, returning, wagon, openIsland } = require('./fixtures');

// The visualization is its own Vercel project, proxied at /recamans by the
// rewrites in next.config.js. In tests the proxy points at a local stub
// (recamans-stub.js) that echoes the path and query it received.

const upstream = async (res) => (await res.text()).match(/<p id="upstream">([^<]*)<\/p>/)?.[1];

test('/recamans is proxied to the app under the same path', async ({ request }) => {
  const res = await request.get('/recamans', { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(await upstream(res)).toBe('/recamans');
});

test('the proxy forwards asset paths and the query string', async ({ request }) => {
  const asset = await request.get('/recamans/assets/index.js', { maxRedirects: 0 });
  expect(await upstream(asset)).toBe('/recamans/assets/index.js');
  const query = await request.get('/recamans?n=20&speed=2', { maxRedirects: 0 });
  expect(await upstream(query)).toBe('/recamans?n=20&speed=2');
});

test('/recamans/ redirects to /recamans', async ({ request }) => {
  const res = await request.get('/recamans/', { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toBe('/recamans');
});

const STROKES = (page) =>
  page.locator('#proj-recamans .p-icon path').evaluateAll((paths) => paths.map((p) => getComputedStyle(p).stroke));

test('the Projects page shows the Recamán card with its links', async ({ page }) => {
  await page.goto('/projects');
  const card = page.locator('#proj-recamans');
  await expect(card.getByRole('heading', { name: 'Recamán’s Sequence' })).toBeVisible();
  await expect(card.getByText('A simple rule that swings.')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Open the visualization' })).toHaveAttribute('href', '/recamans');
  await expect(card.getByRole('link', { name: 'GitHub repository for Recamán’s Sequence' })).toHaveAttribute(
    'href',
    'https://github.com/McMeans/recamans'
  );
});

test('the Recamán mark keeps its daytime colors by day, even on a dark device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await returning(page, { light: 'day' });
  await page.goto('/projects');
  expect(await STROKES(page)).toEqual(['rgb(113, 122, 136)', 'rgb(26, 32, 41)', 'rgb(36, 59, 107)', 'rgb(36, 59, 107)']);
});

test('the Recamán mark uses its light colors at night', async ({ page }) => {
  await returning(page, { light: 'night' });
  await page.goto('/projects');
  expect(await STROKES(page)).toEqual(['rgb(159, 178, 192)', 'rgb(238, 243, 247)', 'rgb(159, 198, 232)', 'rgb(159, 198, 232)']);
});

test('the Recamán wagon opens its project', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page);
  await wagon(page, /Recamán’s Sequence/).click();
  await expect(page).toHaveURL(/\/projects#proj-recamans$/);
  await expect(page.locator('#proj-recamans')).toBeInViewport();
});
