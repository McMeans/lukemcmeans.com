const { test, expect } = require('./fixtures');

const PAGES = [
  { path: '/', label: 'Home', title: 'Home - Luke McMeans' },
  { path: '/projects', label: 'Projects', title: 'Projects - Luke McMeans' },
  { path: '/experience', label: 'Experience', title: 'Experience - Luke McMeans' },
  { path: '/education', label: 'Education', title: 'Education - Luke McMeans' },
  { path: '/resume', label: 'Resume', title: 'Resume - Luke McMeans' },
  { path: '/contact', label: 'Contact', title: 'Contact - Luke McMeans' },
];

for (const { path, label, title } of PAGES) {
  test(`${label} page loads and marks its own tab as current`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole('link', { name: label, exact: true }).locator('.tab')).toHaveClass(/current-tab/);
    expect(errors).toEqual([]);
  });
}

test('the nav moves between pages without a full reload', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { window.__sameDocument = true; });
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page).toHaveTitle('Projects - Luke McMeans');
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('the header name links back home', async ({ page }) => {
  await page.goto('/contact');
  await page.locator('.header a').click();
  await expect(page).toHaveURL(/\/$/);
});

test('the resume page embeds the PDF and offers a download', async ({ page }) => {
  await page.goto('/resume');
  await expect(page.locator('iframe[title="Luke McMeans resume"]')).toHaveAttribute('src', '/LukeMcMeans_Resume.pdf');
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', '');
  await expect(page.locator('.resume-frame')).toHaveClass(/resume-frame--ready/, { timeout: 5000 });
  const pdf = await page.request.get('/LukeMcMeans_Resume.pdf');
  expect(pdf.status()).toBe(200);
});

test('an unknown page shows the 404 page', async ({ page }) => {
  const res = await page.goto('/definitely-not-a-page');
  expect(res.status()).toBe(404);
  await expect(page.getByRole('heading', { name: '(404) Page Not Found' })).toBeVisible();
});

test('llms.txt serves a plain-text summary for agents', async ({ request }) => {
  const res = await request.get('/llms.txt');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/plain');
  expect(await res.text()).toContain('Luke McMeans');
});

for (const from of ['/top8s', '/cville-top8s', '/charlottesville-top8s']) {
  test(`${from} redirects permanently to Charlottesville Top8s`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers().location).toBe('https://charlottesville-top8s.fly.dev/');
  });
}

test.describe('background', () => {
  test('dark scheme uses the dark dot palette', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('.ambient-root')).toHaveAttribute('style', /--ambient-bg:\s*#000000/i);
  });

  test('the palette follows a live switch between dark and light', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const root = page.locator('.ambient-root');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveAttribute('style', /--ambient-bg:\s*#F4F6F8/i);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(root).toHaveAttribute('style', /--ambient-bg:\s*#000000/i);
  });

  test('reduced motion still draws the background', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.ambient-root')).toBeAttached();
  });
});
