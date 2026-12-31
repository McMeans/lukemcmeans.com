const { test, expect, html, nav, heading, openIsland } = require('./fixtures');

/** A browser with no WebGL at all. */
const withoutGL = (page) =>
  page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return kind === 'webgl2' ? null : real.call(this, kind, ...rest);
    };
  });
/** A computer that draws WebGL without a graphics card. */
const withSoftwareGL = (page) =>
  page.addInitScript(() => {
    const real = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (name) {
      return name === 0x9246 ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)' : real.call(this, name);
    };
  });

for (const [name, without] of [['without WebGL', withoutGL], ['on a computer with no graphics card', withSoftwareGL]]) {
  test(`${name} home lists the projects and sections are pages of their own`, async ({ page }) => {
    await without(page);
    await page.goto('/');
    await expect(page.locator('#gl')).toBeHidden();
    await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
    await expect(page).toHaveURL(/\/projects#proj-loggd$/);
    await expect(page.locator('#proj-loggd')).toBeInViewport();
    await nav(page).getByRole('link', { name: 'About' }).click();
    await expect(heading(page, 'About')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });
}

test('without WebGL day and night still change the page', async ({ page }) => {
  await withoutGL(page);
  await page.goto('/about');
  const colour = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await expect(page.getByRole('button', { name: 'Switch to nighttime' })).toBeVisible();
  const day = await colour();
  await page.getByRole('button', { name: 'Switch to nighttime' }).click();
  await expect(html(page)).toHaveClass(/night/);
  await expect.poll(colour).not.toBe(day);
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('home lists the projects and every section can be read', async ({ page }) => {
    await page.goto('/');
    await page.locator('#home').getByRole('link', { name: /Jogspin/ }).click();
    await expect(page.locator('#proj-jogspin')).toBeVisible();
    await nav(page).getByRole('link', { name: 'Resume' }).click();
    await expect(heading(page, 'Resume')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open PDF' })).toBeVisible();
  });
});

/** What a phone does to a page left in the background. */
const loseGraphics = (page) =>
  page.locator('#gl').evaluate((canvas) => {
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__restore = () => ext.restoreContext();
    ext.loseContext();
  });

test('losing the graphics for good leaves plain pages', async ({ page }) => {
  await openIsland(page, '/education');
  await loseGraphics(page);
  await expect(page.locator('#gl')).toBeHidden({ timeout: 8000 });
  await expect(heading(page, 'Education')).toBeVisible();
});

test('getting the graphics back brings the island back without the opening', async ({ page }) => {
  await openIsland(page);
  await loseGraphics(page);
  const reloaded = page.waitForEvent('domcontentloaded');
  await page.evaluate(() => setTimeout(() => window.__restore(), 100));
  await reloaded;
  await expect(html(page)).not.toHaveClass(/intro/);
  await openIsland(page);
});

test('the island still loads where background workers are blocked', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() { setTimeout(() => this.onerror(new Event('error', { cancelable: true }))); }
      terminate() {}
    };
  });
  await openIsland(page, '/projects');
  await expect(page.locator('#gl')).toBeVisible();
});

test('when the island cannot be downloaded the site is still there as plain pages', async ({ page }) => {
  await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('gl_Position')) await route.abort();
    else await route.fulfill({ response, body });
  });
  await page.goto('/');
  await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
  await expect(page).toHaveURL(/\/projects#proj-loggd$/);
  await expect(page.locator('#proj-loggd')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Season' })).toBeHidden(); // nothing would answer it
  await nav(page).getByRole('link', { name: 'About' }).click();
  await expect(heading(page, 'About')).toBeVisible();
});
