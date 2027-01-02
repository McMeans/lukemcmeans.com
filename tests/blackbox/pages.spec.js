const { test, expect, heading, nav } = require('./fixtures');

const PAGES = [
  { path: '/', title: 'Luke McMeans', h1: 'Luke McMeans', text: 'Ambitious about building. Careful about doing it well.' },
  { path: '/projects', label: 'Projects', text: 'From Logic Pro to Rekordbox in one spin.' },
  { path: '/experience', label: 'Experience', text: 'Orchestrated AI agents on tickets, raising weekly PRs from ~8 to ~17 and commits to ~39 after review' },
  { path: '/education', label: 'Education', text: '3.66 GPA' },
  { path: '/about', label: 'About', text: 'always looking for a better way to build' },
  { path: '/contact', label: 'Contact', text: 'Preferred' },
  { path: '/resume', label: 'Resume', text: 'Coursework:' },
];

for (const { path, label, title = `${label} | Luke McMeans`, h1 = label, text } of PAGES) {
  test(`${path} loads with its title, heading and words`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(heading(page, h1)).toHaveCount(1);
    await expect(page.locator(label ? '#content' : '#home').getByText(text).first()).toBeVisible();
    if (label) await expect(nav(page).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
  });

  test(`${path} has its words in the page itself, before any script runs`, async ({ request }) => {
    const body = await (await request.get(path)).text();
    expect(body.replace(/<[^>]+>/g, '')).toContain(text);
  });
}

test.describe('contact', () => {
  test('Send email opens a mail to the address shown', async ({ page }) => {
    await page.goto('/contact');
    const address = (await page.locator('.contact-email').textContent()).trim();
    expect(address).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]+$/);
    await expect(page.getByRole('link', { name: 'Send email' })).toHaveAttribute('href', `mailto:${address}`);
  });

  test('Copy email puts the address on the clipboard, says so, and goes back to normal', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/contact');
    const address = (await page.locator('.contact-email').textContent()).trim();
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
    await expect(page.getByRole('button', { name: 'Copy email' })).toBeVisible();
  });

  test('Copy email selects the address when the clipboard is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } });
      document.execCommand = () => false;
    });
    await page.goto('/contact');
    const address = (await page.locator('.contact-email').textContent()).trim();
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.getByRole('button', { name: 'Address selected' })).toBeVisible();
    expect(await page.evaluate(() => getSelection().toString().trim())).toBe(address);
  });

  test('profiles link to LinkedIn and GitHub in a new tab', async ({ page }) => {
    await page.goto('/contact');
    const profiles = page.locator('.contact-channels');
    for (const [name, href] of [[/LinkedIn/, /linkedin\.com\//], [/GitHub/, /github\.com\//]]) {
      await expect(profiles.getByRole('link', { name })).toHaveAttribute('href', href);
      await expect(profiles.getByRole('link', { name })).toHaveAttribute('target', '_blank');
    }
  });
});

test('the resume page links and downloads the PDF', async ({ page }) => {
  await page.goto('/resume');
  await expect(page.getByRole('link', { name: 'Open PDF' })).toHaveAttribute('href', '/LukeMcMeans_Resume.pdf');
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', 'LukeMcMeans_Resume.pdf');
  const pdf = await page.request.get('/LukeMcMeans_Resume.pdf');
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('pdf');
});

test('the resume page leaves the phone number out', async ({ page }) => {
  await page.goto('/resume');
  await expect(page.locator('#content')).not.toContainText(/\(?703\)?[ -]/);
});

test.describe('404', () => {
  test('an unknown page answers 404, with ways back', async ({ page }) => {
    const res = await page.goto('/definitely-not-a-page');
    expect(res.status()).toBe(404);
    await expect(page).toHaveTitle('Page Not Found | Luke McMeans');
    await expect(heading(page, 'Page not found')).toBeVisible();
    await page.getByRole('link', { name: 'Browse projects' }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(heading(page, 'Projects')).toBeVisible();
  });

  test('Back home leads to the island', async ({ page }) => {
    await page.goto('/nope/deeper');
    await page.getByRole('link', { name: 'Back home' }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(page.getByText('Ambitious about building.')).toBeVisible();
  });

  test('the cat runs through nine quips, flips on the tenth click and recovers on the eleventh', async ({ page }) => {
    await page.goto('/nope');
    const cat = page.getByRole('button', { name: 'Spinning cat' });
    const quip = page.locator('#maxwell-quip');
    await expect(quip).toBeHidden();
    const seen = new Set();
    for (let i = 1; i <= 9; i++) {
      await cat.click();
      await expect(quip).toBeVisible();
      seen.add(await quip.textContent());
    }
    expect(seen.size).toBe(9);
    await cat.click();
    await expect(quip).toHaveText('Wait, how did you do that? Change him back!');
    await expect(page.locator('#maxwell-img')).toHaveCSS('filter', 'invert(1)');
    await cat.click();
    await expect(quip).toHaveText('Phew! Thanks!');
    await expect(page.locator('#maxwell-img')).toHaveCSS('filter', 'none');
  });
});

test('llms.txt serves a plain-text summary for agents', async ({ request }) => {
  const res = await request.get('/llms.txt');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/plain');
  const body = await res.text();
  expect(body).toMatch(/^# Luke McMeans\b/);
  expect(body).toContain('[Resume (PDF)](https://www.lukemcmeans.com/LukeMcMeans_Resume.pdf)');
  expect(body).toContain('[Projects](https://www.lukemcmeans.com/projects)');
});

test('search engines get a sitemap of every page, and robots.txt points to it', async ({ request }) => {
  const map = await (await request.get('/sitemap.xml')).text();
  for (const { path } of PAGES) expect(map).toContain(`<loc>https://www.lukemcmeans.com${path === '/' ? '' : path}</loc>`);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://www.lukemcmeans.com/sitemap.xml');
});

test('a shared link shows a picture of the island', async ({ page }) => {
  await page.goto('/projects');
  const src = await page.locator('meta[property="og:image"]').getAttribute('content');
  const image = await page.request.get(new URL(src).pathname);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toMatch(/^image\//);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
});

for (const from of ['/top8s', '/cville-top8s', '/charlottesville-top8s']) {
  test(`${from} redirects permanently to Charlottesville Top8s`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers().location).toBe('https://charlottesville-top8s.fly.dev/');
  });
}

test('pages send standard security headers and omit X-Powered-By', async ({ request }) => {
  const res = await request.get('/');
  const headers = res.headers();
  expect(headers['x-powered-by']).toBeUndefined();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
});
