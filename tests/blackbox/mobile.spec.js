const { test, expect, nav, heading, landmark, openIsland, centre, difference } = require('./fixtures');

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const menu = (page) => page.getByRole('button', { name: 'Menu' });

test('Menu opens the section links, and picking one closes it', async ({ page }) => {
  await openIsland(page);
  await expect(nav(page)).toBeHidden();
  await menu(page).click();
  await expect(nav(page).getByRole('link', { name: 'Projects' })).toBeFocused();
  await nav(page).getByRole('link', { name: 'Education' }).click();
  await expect(page).toHaveURL(/\/education$/);
  await expect(nav(page)).toBeHidden();
  await expect(heading(page, 'Education')).toBeVisible();
  await page.getByRole('link', { name: 'Close section' }).click();
  await expect(menu(page)).toBeFocused();
});

test('Escape closes the menu before it closes the section', async ({ page }) => {
  await page.goto('/about');
  await menu(page).click();
  await expect(nav(page).getByRole('link', { name: 'About' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(nav(page)).toBeHidden();
  await expect(menu(page)).toBeFocused();
  await expect(page).toHaveURL(/\/about$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test('pressing the page closes the menu, and so does the button', async ({ page }) => {
  await openIsland(page);
  await menu(page).click();
  await page.touchscreen.tap(200, 640);
  await expect(nav(page)).toBeHidden();
  await menu(page).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(nav(page)).toBeHidden();
});

test('turning to a wide screen puts the links back in the header', async ({ page }) => {
  await page.goto('/about');
  await menu(page).click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(nav(page)).toBeVisible();
  await expect(page.locator('#menuBtn')).toBeHidden();
});

test('a section scrolls up over the island, and widening the window docks it beside', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page, '/experience');
  const top = async () => (await heading(page, 'Experience').boundingBox()).y;
  expect(await top()).toBeGreaterThan(844 * 0.35);
  await page.evaluate(() => scrollTo(0, 500));
  expect(await top()).toBeLessThan(844 * 0.35);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => (await heading(page, 'Experience').boundingBox()).x).toBeGreaterThan(600);
});

test('a link to one project scrolls the page to it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects#proj-recamans');
  await expect(page.locator('#proj-recamans').getByRole('heading')).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
});

test('tapping a landmark opens its section', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page);
  await page.touchscreen.tap(...(await centre(landmark(page, 'About'))));
  await expect(page).toHaveURL(/\/about$/);
});

test('two fingers zoom the island', async ({ page }) => {
  await openIsland(page);
  const size = async () => (await page.getByRole('button', { name: 'Animate the 3D lm monument' }).boundingBox()).width;
  const before = await size();
  const touch = await page.context().newCDPSession(page);
  const fingers = (d) => [{ x: 195 - d, y: 420, id: 0 }, { x: 195 + d, y: 420, id: 1 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  for (let d = 50; d <= 120; d += 10) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(d) });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(size).toBeGreaterThan(before * 1.25);
});

test('the X stays clear of the resume buttons at every width', async ({ page }) => {
  await openIsland(page, '/resume');
  const box = (name) => page.getByRole('link', { name }).boundingBox();
  for (const width of [320, 390, 479, 480, 560, 768, 820, 899, 900, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const close = await box('Close section');
    for (const link of [await box(/Open PDF/), await box(/Download PDF/)]) {
      const apart = link.x + link.width <= close.x || link.x >= close.x + close.width || link.y >= close.y + close.height || link.y + link.height <= close.y;
      expect(apart, `at ${width}px wide`).toBe(true);
    }
  }
});

test('pulling a section past its top or bottom shows its own colour, not the island', async ({ page }) => {
  await openIsland(page, '/');
  await expect(page.locator('header.bar')).toHaveCSS('position', 'fixed');
  await openIsland(page, '/experience');
  await expect(page.locator('header.bar')).toHaveCSS('position', 'fixed');
  await expect(page.locator('body')).toHaveCSS('overflow-y', 'visible');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // Chromium has no rubber band, so lift the sheet far past its end the way a phone does
  await page.addStyleTag({ content: '#content { transform: translateY(-440px); }' });
  await page.waitForTimeout(400);
  const strip = (y) => page.screenshot({ clip: { x: 0, y, width: 390, height: 60 } });
  const below = await strip(440);
  expect(await difference(page, below, await strip(780))).toBe(0);
  expect(new Set(await page.evaluate(async (png) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const ink = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
    ink.drawImage(picture, 0, 0);
    const { data } = ink.getImageData(0, 0, picture.width, picture.height);
    return Array.from({ length: data.length / 4 }, (_, i) => data.slice(i * 4, i * 4 + 3).join());
  }, below.toString('base64'))).size, 'colours below the end of the page').toBe(1);
});

test('scrolling past the island sleeps the 3D loop, and scrolling back wakes it', async ({ page }) => {
  await openIsland(page, '/resume');
  const frames = async () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const orig = WebGL2RenderingContext.prototype.drawArrays;
          let calls = 0;
          WebGL2RenderingContext.prototype.drawArrays = function (...a) {
            calls++;
            return orig.apply(this, a);
          };
          setTimeout(() => {
            WebGL2RenderingContext.prototype.drawArrays = orig;
            resolve(calls);
          }, 400);
        }),
    );
  await expect.poll(frames).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo(0, 900));
  await expect.poll(frames).toBe(0);
  // Header day/night toggle still works immediately while scrolled down
  await page.getByRole('button', { name: /Switch to (nighttime|daytime)/ }).click();
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(frames).toBeGreaterThan(0);
});

test('a mobile section keeps Pause reachable above the sheet and hides it once scrolled past the island', async ({ page }) => {
  await openIsland(page, '/about');
  const pause = page.getByRole('button', { name: 'Pause animation' });
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(page.getByRole('button', { name: 'Play animation' })).toBeVisible();
  await page.evaluate(() => scrollTo(0, 500));
  await expect(page.getByRole('button', { name: 'Play animation' })).toBeHidden();
});

test('a mobile section shows the loading indicator above the sheet while the island is on its way', async ({ page }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('gl_Position')) await held;
    await route.fulfill({ response, body });
  });
  await page.goto('/about');
  const status = page.getByRole('status');
  await expect(status).toHaveText(/Loading island/);
  await expect(status).toHaveCSS('opacity', '1');
  const box = await status.boundingBox();
  const sheet = await page.locator('#content').boundingBox();
  expect(box.y + box.height).toBeLessThan(sheet.y);
  release();
  await expect(status).toBeHidden({ timeout: 30_000 });
});
