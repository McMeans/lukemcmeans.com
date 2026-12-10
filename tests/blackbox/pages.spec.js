const { test, expect } = require('./fixtures');
const { visit } = require('./visit');

const PAGES = [
  { path: '/', label: 'Home', title: 'Luke McMeans', h1: 'Home' },
  { path: '/projects', label: 'Projects', title: 'Projects | Luke McMeans', h1: 'Projects' },
  { path: '/experience', label: 'Experience', title: 'Experience | Luke McMeans', h1: 'Experience' },
  { path: '/education', label: 'Education', title: 'Education | Luke McMeans', h1: 'Education' },
  { path: '/about', label: 'About', title: 'About | Luke McMeans', h1: 'About' },
  { path: '/contact', label: 'Contact', title: 'Contact | Luke McMeans', h1: 'Contact' },
  { path: '/resume', label: 'Resume', title: 'Resume | Luke McMeans', h1: 'Resume' },
];

const primaryNav = (page) => page.getByRole('navigation', { name: 'Primary', exact: true });

for (const { path, label, title, h1 } of PAGES) {
  test(`${label} page loads with its heading and marks its nav link current`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    await expect(primaryNav(page).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
    expect(errors).toEqual([]);
  });
}

test('the nav changes page in place, announces it, and moves focus to the heading', async ({ page }) => {
  await visit(page, '/');
  await page.evaluate(() => { window.__sameDocument = true; });
  await primaryNav(page).getByRole('link', { name: 'Experience' }).click();
  await expect(page).toHaveURL(/\/experience$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Experience' })).toBeFocused();
  await expect(page.locator('#route-status')).toHaveText('Showing Experience | Luke McMeans');
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('reduced motion navigates without a view transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, '/');
  await primaryNav(page).getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeFocused();
});

test('clicking the current page link stays on the page', async ({ page }) => {
  await visit(page, '/projects');
  await primaryNav(page).getByRole('link', { name: 'Projects' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible();
});

test('a modified click on a nav link is left to the browser', async ({ page, context }) => {
  await visit(page, '/');
  const opened = context.waitForEvent('page');
  await primaryNav(page).getByRole('link', { name: 'Contact' }).click({ modifiers: ['ControlOrMeta'] });
  const tab = await opened;
  await tab.waitForLoadState();
  expect(tab.url()).toMatch(/\/contact$/);
  await expect(page).toHaveURL(/\/$/);
});

test('the skip link jumps to the main content', async ({ page }) => {
  await visit(page, '/about');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await skip.press('Enter');
  await expect(page).toHaveURL(/#main-content$/);
});

test('the name in the sidebar links back home', async ({ page }) => {
  await visit(page, '/contact');
  await page.locator('.brand-link').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
});

test.describe('home cards', () => {
  test('a project in development opens its section on the Projects page', async ({ page }) => {
    await visit(page, '/');
    await page.getByRole('link', { name: /Mathematically Alive/ }).click();
    await expect(page).toHaveURL(/\/projects#proj-mathematically-alive$/);
    await expect(page.locator('#proj-mathematically-alive')).toBeVisible();
  });

  test('a live project opens its site in a new tab', async ({ page }) => {
    await visit(page, '/');
    const card = page.getByRole('link', { name: /Charlottesville Top8s/ });
    await expect(card).toHaveAttribute('href', 'https://charlottesville-top8s.fly.dev/');
    await expect(card).toHaveAttribute('target', '_blank');
  });

  test('Loggd points Chromium visitors at the Chrome Web Store', async ({ page }) => {
    await visit(page, '/');
    await expect(page.getByRole('link', { name: /Loggd/ })).toHaveAttribute('href', /chromewebstore\.google\.com/);
  });

  test.describe('on Firefox', () => {
    test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:130.0) Gecko/20100101 Firefox/130.0' });
    test('Loggd points at Firefox Add-ons', async ({ page }) => {
      await visit(page, '/');
      await expect(page.getByRole('link', { name: /Loggd/ })).toHaveAttribute('href', /addons\.mozilla\.org/);
    });
  });
});

test.describe('contact', () => {
  test('Send email opens a mail to the address shown', async ({ page }) => {
    await visit(page, '/contact');
    const address = (await page.locator('#contact-email-text').textContent()).trim();
    expect(address).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]+$/);
    await expect(page.getByRole('link', { name: 'Send email' })).toHaveAttribute('href', `mailto:${address}`);
  });

  test('Copy email puts the address on the clipboard and confirms', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await visit(page, '/contact');
    const address = (await page.locator('#contact-email-text').textContent()).trim();
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.locator('#toast')).toHaveText('Email copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  });

  test('Copy email falls back to selecting the address when the clipboard is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } });
      document.execCommand = () => false;
    });
    await visit(page, '/contact');
    const address = (await page.locator('#contact-email-text').textContent()).trim();
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.locator('#toast')).toHaveText(`Select and copy ${address}`);
    expect(await page.evaluate(() => getSelection().toString().trim())).toBe(address);
  });

  test('profiles open LinkedIn and GitHub in a new tab', async ({ page }) => {
    await visit(page, '/contact');
    const profiles = page.locator('.contact-channels');
    await expect(profiles.getByRole('link', { name: /LinkedIn/ })).toHaveAttribute('href', /linkedin\.com\//);
    await expect(profiles.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', /github\.com\//);
  });
});

test('the resume page links and downloads the PDF', async ({ page }) => {
  await visit(page, '/resume');
  await expect(page.getByRole('link', { name: 'Open PDF' })).toHaveAttribute('href', '/LukeMcMeans_Resume.pdf');
  await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('download', 'LukeMcMeans_Resume.pdf');
  const pdf = await page.request.get('/LukeMcMeans_Resume.pdf');
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('pdf');
});

test.describe('404', () => {
  test('an unknown page shows the 404 page with a way back', async ({ page }) => {
    const res = await page.goto('/definitely-not-a-page');
    expect(res.status()).toBe(404);
    await expect(page).toHaveTitle('Page Not Found | Luke McMeans');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Browse projects' }).click();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test('the cat runs through nine quips, flips on the tenth click and recovers on the eleventh', async ({ page }) => {
    await visit(page, '/nope');
    const cat = page.getByRole('button', { name: 'Spinning cat' });
    const quip = page.locator('#maxwell-quip');
    await expect(quip).toBeHidden();
    const seen = new Set();
    for (let i = 1; i <= 9; i++) {
      await cat.click();
      seen.add(await quip.textContent());
    }
    expect(seen.size).toBe(9);
    await cat.click();
    await expect(quip).toHaveText('Wait, how did you do that? Change him back!');
    await expect(page.locator('#maxwell-img')).toHaveClass(/inverted/);
    await cat.click();
    await expect(quip).toHaveText('Phew! Thanks!');
    await expect(page.locator('#maxwell-img')).not.toHaveClass(/inverted/);
  });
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
