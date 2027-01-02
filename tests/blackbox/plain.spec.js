const { test, expect, html, nav, heading, landmark, wagon, openIsland, centre } = require('./fixtures');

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
/** A browser that refuses WebGL2 when asked to skip slow software fallbacks. */
const withPerformanceCaveat = (page) =>
  page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, opts, ...rest) {
      return kind === 'webgl2' && opts?.failIfMajorPerformanceCaveat ? null : real.call(this, kind, opts, ...rest);
    };
  });

for (const [name, without] of [
  ['without WebGL', withoutGL],
  ['on a computer with no graphics card', withSoftwareGL],
  ['when WebGL2 has a performance caveat', withPerformanceCaveat],
]) {
  test(`${name} home lists the projects and sections are pages of their own`, async ({ page }) => {
    await without(page);
    const islandRequests = [];
    await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('gl_Position')) islandRequests.push(route.request().url());
      await route.fulfill({ response, body });
    });
    await page.addInitScript(() => {
      const Real = window.Worker;
      window.__workers = 0;
      window.Worker = class extends Real {
        constructor(...args) {
          window.__workers++;
          super(...args);
        }
      };
    });
    await page.goto('/');
    await expect(page.locator('#gl')).toBeHidden();
    expect(await page.evaluate(() => window.__workers)).toBe(0);
    expect(islandRequests).toEqual([]);
    await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
    await expect(page).toHaveURL(/\/projects#proj-loggd$/);
    await expect(page.locator('#proj-loggd')).toBeInViewport();
    await nav(page).getByRole('link', { name: 'About' }).click();
    await expect(heading(page, 'About')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    expect(await page.evaluate(() => window.__workers)).toBe(0);
    expect(islandRequests).toEqual([]);
  });
}

test('without WebGL day and night still change the page', async ({ page }) => {
  await withoutGL(page);
  await page.goto('/about');
  const colour = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await expect(page.getByRole('button', { name: 'Switch to nighttime' })).toBeVisible();
  const day = await colour();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(html(page)).toHaveClass(/night/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).not.toHaveClass(/night/);
  await page.getByRole('button', { name: 'Switch to nighttime' }).click();
  await expect(html(page)).toHaveClass(/night/);
  await expect.poll(colour).not.toBe(day);
  // Saved choice survives a reload and ignores later device scheme changes
  await page.reload();
  await expect(html(page)).toHaveClass(/night/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).toHaveClass(/night/);
  await page.getByRole('button', { name: 'Switch to daytime' }).click();
  await expect(html(page)).not.toHaveClass(/night/);
});

for (const [name, without] of [
  ['without WebGL', withoutGL],
  ['with software rendering', withSoftwareGL],
  ['when WebGL2 has a performance caveat', withPerformanceCaveat],
]) {
  test(`opening a section directly ${name} uses the plain section layout`, async ({ page }) => {
    await without(page);
    await page.goto('/about');
    await expect(page.locator('#gl')).toBeHidden();
    await expect(page.getByRole('status')).toBeHidden();
    await expect(html(page)).toHaveClass(/inside/);
    await expect(page.locator('.hud-right')).toBeHidden();
    await expect(page.locator('header.bar')).toHaveCSS('position', 'sticky');
  });

  test(`${name} plain layout is ready before app scripts arrive`, async ({ page }) => {
    await without(page);
    await page.route(/\/_next\/static\/chunks\/.*\.js/, (route) => route.abort());
    await page.goto('/');
    await expect(html(page)).toHaveClass(/no-gl/);
    await expect(html(page)).not.toHaveClass(/intro/);
    await expect(page.locator('#intro')).toBeHidden();
    await expect(page.locator('#home .tagline')).toHaveCSS('opacity', '1');
    await expect(page.locator('#home').getByRole('link', { name: /Loggd/ })).toBeVisible();
    await page.goto('/about');
    await expect(html(page)).toHaveClass(/no-gl/);
    await expect(html(page)).toHaveClass(/inside/);
    await expect(html(page)).not.toHaveClass(/docked/);
    await expect(heading(page, 'About')).toBeVisible();
  });
}

test('without WebGL the plain home page still scrolls with wheel and arrow keys', async ({ page }) => {
  await withoutGL(page);
  await page.setViewportSize({ width: 1280, height: 360 });
  await page.goto('/');
  await expect(page.locator('#gl')).toBeHidden();
  await page.mouse.move(40, 260); // blank margin beside the project list
  await page.mouse.wheel(0, 80);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const afterWheel = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(afterWheel);
  const afterDown = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(afterDown);
});

test('without WebGL the skip link leaves the section heading clear of the sticky header', async ({ page }) => {
  await withoutGL(page);
  await page.goto('/projects');
  await expect(page.locator('#gl')).toBeHidden();
  await page.keyboard.press('Tab');
  await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
  const header = await page.locator('header.bar').boundingBox();
  const h1 = await heading(page, 'Projects').boundingBox();
  expect(h1.y).toBeGreaterThanOrEqual(header.y + header.height);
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

  test('the profile buttons do not float over the words of a section', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hud-right')).toBeVisible();
    await page.goto('/experience');
    await expect(page.locator('.hud-right')).toBeHidden();
  });

  test('on a phone without scripts all header links wrap into view', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    for (const label of ['Projects', 'Experience', 'Education', 'About', 'Contact', 'Resume']) {
      const box = await nav(page).getByRole('link', { name: label }).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
  });
});

/** What a phone does to a page left in the background. */
const loseGraphics = (page) =>
  page.locator('#gl').evaluate((canvas) => {
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__restore = () => ext.restoreContext();
    ext.loseContext();
  });

test('losing the graphics for good leaves plain pages where day and night still work', async ({ page }) => {
  await openIsland(page, '/education');
  await loseGraphics(page);
  await expect(page.locator('#gl')).toBeHidden({ timeout: 8000 });
  await expect(heading(page, 'Education')).toBeVisible();
  const colour = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const day = await colour();
  await page.getByRole('button', { name: 'Switch to nighttime' }).click();
  await expect(html(page)).toHaveClass(/night/, { timeout: 8000 });
  await expect.poll(colour).not.toBe(day);
});

test('losing the graphics for good after orbiting brings back the home tagline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page);
  const tagline = page.locator('.tagline');
  await expect(tagline).toHaveCSS('opacity', '1');
  await page.mouse.move(640, 420);
  await page.mouse.down();
  await page.mouse.move(820, 420, { steps: 8 });
  await page.mouse.up();
  await expect(tagline).toHaveCSS('opacity', '0');
  await loseGraphics(page);
  await expect(page.locator('#gl')).toBeHidden({ timeout: 8000 });
  await expect(tagline).toHaveCSS('opacity', '1');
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

test('losing the graphics while the tab is in the background waits until the visitor returns', async ({ page }) => {
  await openIsland(page);
  await page.evaluate(() => {
    let hid = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hid });
    window.__show = () => {
      hid = false;
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });
  await loseGraphics(page);
  await page.waitForTimeout(4500);
  await expect(html(page)).not.toHaveClass(/no-gl/);
  await page.evaluate(() => window.__show());
  await expect(page.locator('#gl')).toBeHidden({ timeout: 8000 });
});

test('pointing at the island while the graphics are lost breaks nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page);
  const [x, y] = await centre(landmark(page, 'Education'));
  await loseGraphics(page);
  for (let i = 0; i < 5; i++) await page.mouse.move(x + i, y, { steps: 3 }); // an error here fails the test by itself
  await expect(page.locator('#gl')).toBeHidden({ timeout: 8000 });
  await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
  await expect(page).toHaveURL(/\/projects#proj-loggd$/);
});

test('clicking a train wagon while the graphics are lost still opens its project', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page);
  const at = await centre(wagon(page, /Loggd/));
  await loseGraphics(page);
  await page.mouse.click(...at);
  await expect(page).toHaveURL(/\/projects#proj-loggd$/);
});

for (const how of ['fail to start', 'are refused outright']) {
  test(`the island still loads where background workers ${how}`, async ({ page }) => {
    await page.addInitScript((refused) => {
      window.Worker = class {
        constructor() {
          if (refused) throw new DOMException('Blocked by policy', 'SecurityError');
          setTimeout(() => this.onerror(new Event('error', { cancelable: true })));
        }
        postMessage() {}
        terminate() {}
      };
    }, how === 'are refused outright');
    await openIsland(page, '/projects');
    await expect(page.locator('#gl')).toBeVisible();
  });
}

test('when workers are blocked and the fallback geometry cannot be downloaded the site falls back to plain pages', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException('Blocked by policy', 'SecurityError');
      }
    };
  });
  await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('rotunda')) await route.abort();
    else await route.fulfill({ response, body });
  });
  await page.goto('/');
  await expect(page.locator('#gl')).toBeHidden({ timeout: 10_000 });
  await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
  await expect(page).toHaveURL(/\/projects#proj-loggd$/);
});

test('when a shader fails to link the site still falls back to plain pages', async ({ page }) => {
  await page.addInitScript(() => {
    const real = WebGL2RenderingContext.prototype.getProgramParameter;
    WebGL2RenderingContext.prototype.getProgramParameter = function (p, name) {
      return name === this.LINK_STATUS ? false : real.call(this, p, name);
    };
  });
  await page.goto('/');
  await expect(page.locator('#gl')).toBeHidden({ timeout: 10_000 });
  await page.locator('#home').getByRole('link', { name: /Loggd/ }).click();
  await expect(page).toHaveURL(/\/projects#proj-loggd$/);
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
