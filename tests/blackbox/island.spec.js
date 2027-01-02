const { test, expect, html, nav, heading, landmark, wagon, returning, openIsland, islandReady, centre, look, difference, SAME } = require('./fixtures');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const monument = (page) => button(page, 'Animate the 3D lm monument');
const calm = (page) => page.emulateMedia({ reducedMotion: 'reduce' });

test('home opens with the logo drawing itself, then the island with its menu', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#intro svg')).toBeVisible();
  await islandReady(page);
  await expect(page.locator('#intro')).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: 'Projects' })).toBeVisible();
  await expect(landmark(page, 'Education')).toBeVisible();
});

test('a key press hurries the opening along', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Shift');
  await islandReady(page);
});

test('reduced motion skips the opening and starts with everything still, and Play lets the visitor start it', async ({ page }) => {
  await calm(page);
  await page.goto('/');
  await expect(page.locator('#intro')).toBeHidden();
  await islandReady(page);
  await expect(button(page, 'Play animation')).toBeVisible();
  const car = wagon(page, /Loggd/);
  const [x, y] = await centre(car);
  const before = await look(page, [x, y]);
  await page.waitForTimeout(600);
  expect(await difference(page, await look(page, [x, y]), before)).toBeLessThan(SAME);
  const was = (await car.boundingBox()).x;
  await button(page, 'Play animation').click();
  await expect(button(page, 'Pause animation')).toBeVisible();
  await expect.poll(async () => Math.abs((await car.boundingBox()).x - was)).toBeGreaterThan(4);
  await button(page, 'Pause animation').click();
  await expect(button(page, 'Play animation')).toBeVisible();
});

test.describe('landmarks', () => {
  for (const name of ['Education', 'Experience', 'Contact', 'Projects', 'Resume', 'About']) {
    test(`clicking the ${name} landmark opens ${name}`, async ({ page }) => {
      await calm(page);
      await openIsland(page);
      const at = await centre(landmark(page, name));
      await page.mouse.move(...at);
      await expect(landmark(page, name).locator('.tag')).toHaveCSS('opacity', '1');
      await page.mouse.click(...at);
      await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
      await expect(heading(page, name)).toBeFocused();
    });
  }

  test('pointing at a menu link names its landmark on the island', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    const tag = landmark(page, 'Contact').locator('.tag');
    await nav(page).getByRole('link', { name: 'Contact' }).hover();
    await expect(tag).toHaveCSS('opacity', '1');
    await nav(page).getByRole('link', { name: 'Resume' }).hover();
    await expect(tag).toHaveCSS('opacity', '0');
  });

  test('the camera flies to the landmark and back again', async ({ page }) => {
    await openIsland(page);
    const [x] = await centre(monument(page));
    await nav(page).getByRole('link', { name: 'About' }).click();
    await page.waitForTimeout(2600);
    const there = await look(page, [300, 400], 200);
    await page.getByRole('link', { name: 'Close section' }).click();
    await page.waitForTimeout(2400);
    expect(await difference(page, await look(page, [300, 400], 200), there)).toBeGreaterThan(SAME);
    expect(Math.abs((await centre(monument(page)))[0] - x)).toBeLessThan(3);
  });
});

test.describe('the train', () => {
  test('a wagon waits while it is pointed at, says what it carries, and opens that project', async ({ page }) => {
    await openIsland(page);
    const car = wagon(page, /Charlottesville Top8s/);
    await expect(car).toBeVisible();
    let box = await car.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(car.locator('.tag')).toHaveCSS('opacity', '1');
    await expect(car.locator('.tag')).toContainText('Smash Bros graphics for the UVA community.');
    const at = await centre(car);
    await page.mouse.click(...at);
    await expect(page).toHaveURL(/\/projects#proj-top8s$/);
    await expect(page.locator('#proj-top8s').getByRole('heading')).toBeInViewport();
  });

  test('the coal wagon stops the train and starts it again', async ({ page }) => {
    await openIsland(page);
    const x = async () => (await wagon(page, /Loggd/).boundingBox()).x;
    let was = await x();
    await expect.poll(async () => Math.abs((await x()) - was)).toBeGreaterThan(4);
    await button(page, 'Stop the train').focus();
    await page.keyboard.press('Enter');
    await expect(button(page, 'Play animation')).toBeVisible();
    await expect(async () => {
      was = await x();
      await page.waitForTimeout(500);
      expect(await x()).toBe(was);
    }).toPass({ timeout: 15_000 }); // it brakes first, for longer on a slow machine
    await button(page, 'Start the train').focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => Math.abs((await x()) - was)).toBeGreaterThan(4);
  });

  test('the engine blows its whistle, and steam and birds answer', async ({ page }) => {
    await page.addInitScript(() => {
      window.__notes = 0;
      const real = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...a) { window.__notes++; return real.apply(this, a); };
    });
    await openIsland(page);
    await button(page, 'Blow the whistle').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__notes)).toBe(4);
    await page.keyboard.press('Enter'); // it finishes the first one before it takes another
    expect(await page.evaluate(() => window.__notes)).toBe(4);
    await expect(async () => {
      await page.keyboard.press('Enter');
      expect(await page.evaluate(() => window.__notes)).toBe(8);
    }).toPass({ timeout: 10_000, intervals: [500] });
  });

  test('tabbing to a wagon names it and swings the view round to it', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    const car = wagon(page, /Mathematically Alive/);
    const { x } = await car.boundingBox();
    await button(page, 'Animate the 3D lm monument').focus();
    await expect(async () => {
      await page.keyboard.press('Tab');
      await expect(car).toBeFocused({ timeout: 50 });
    }).toPass({ intervals: [0] });
    await expect(car.locator('.tag')).toHaveCSS('opacity', '1');
    await expect.poll(async () => Math.abs((await car.boundingBox()).x + 60 - 640)).toBeLessThan(Math.abs(x + 60 - 640));
    await page.keyboard.press('Shift+Tab');
    await expect(car.locator('.tag')).toHaveCSS('opacity', '0');
  });
});

test.describe('looking around', () => {
  const at = async (page) => (await monument(page).boundingBox()).x;
  const reset = (page) => button(page, 'Reset camera view');

  test('dragging turns the island and Reset view brings it back', async ({ page }) => {
    await openIsland(page);
    await expect(reset(page)).toBeHidden();
    const home = await at(page);
    await page.mouse.move(300, 300);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(300 + i * 12, 300 + i * 6);
    await page.mouse.up();
    await expect(reset(page)).toBeVisible();
    await expect(page.locator('#orbitHint')).toHaveCSS('opacity', '0');
    await reset(page).click();
    await expect(reset(page)).toBeHidden();
    await expect.poll(async () => Math.abs((await at(page)) - home)).toBeLessThan(2);
  });

  test('letting go of a drag over a landmark does not open it', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    const [x, y] = await centre(landmark(page, 'Contact'));
    await page.mouse.move(x - 40, y);
    await page.mouse.down();
    await page.mouse.move(x - 20, y, { steps: 3 });
    await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test('the wheel zooms in and out', async ({ page }) => {
    await openIsland(page);
    const width = async () => (await monument(page).boundingBox()).width;
    const before = await width();
    await page.mouse.move(640, 400);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -120);
    await expect.poll(width).toBeGreaterThan(before * 1.3);
    for (let i = 0; i < 9; i++) await page.mouse.wheel(0, 120);
    await expect.poll(width).toBeLessThan(before);
  });

  test('arrow keys, plus, minus and R do the same from the keyboard', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    const box = async () => (await monument(page).boundingBox());
    const home = await box();
    for (const key of ['ArrowLeft', 'ArrowUp', '+']) {
      const was = await box();
      await page.keyboard.press(key);
      await expect.poll(async () => JSON.stringify(await box())).not.toBe(JSON.stringify(was));
    }
    for (const key of ['ArrowRight', 'ArrowDown', '-']) await page.keyboard.press(key);
    await page.keyboard.press('r');
    await expect.poll(async () => Math.abs((await box()).x - home.x)).toBeLessThan(1);
    await expect(reset(page)).toBeHidden();
  });

  test('a landmark behind the mountain loses its marker, and gets it back when it can be seen again', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    const marker = (name) => landmark(page, name).locator('.pip');
    for (const name of ['Projects', 'Resume']) await expect(marker(name)).toHaveCSS('opacity', '0.55');
    for (let i = 0; i < 13; i++) await page.keyboard.press('ArrowRight'); // round to the far side
    for (const name of ['Projects', 'Resume']) await expect(marker(name)).toHaveCSS('opacity', '0');
    await expect(marker('Education')).toHaveCSS('opacity', '0.55');
    await page.keyboard.press('r');
    for (const name of ['Projects', 'Resume']) await expect(marker(name)).toHaveCSS('opacity', '0.55');
  });

  test('the view holds its shape while the window is resized', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    await page.setViewportSize({ width: 1000, height: 700 });
    await expect.poll(async () => (await monument(page).boundingBox()).x).toBeLessThan(500);
    await expect.poll(() => page.locator('#gl').evaluate((c) => c.width / c.height)).toBeCloseTo(1000 / 700, 1);
  });

  test('a landmark can be opened in the middle of a flight', async ({ page }) => {
    await openIsland(page);
    await nav(page).getByRole('link', { name: 'Education' }).click();
    await page.waitForTimeout(500);
    await page.mouse.move(300, 450);
    await page.mouse.down();
    await page.mouse.move(340, 460, { steps: 4 });
    await page.mouse.up();
    await nav(page).getByRole('link', { name: 'Contact' }).click();
    await expect(heading(page, 'Contact')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(heading(page, 'Contact')).toBeHidden();
  });
});

test.describe('day and night', () => {
  test('a first visit follows the device, and keeps following it', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openIsland(page);
    await expect(html(page)).toHaveClass(/night/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html(page)).not.toHaveClass(/night/, { timeout: 8000 });
    await page.reload();
    await expect(html(page)).not.toHaveClass(/night/);
  });

  test('a saved choice that makes no sense is ignored, and the device is followed', async ({ page }) => {
    await returning(page, { light: 'banana' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await openIsland(page);
    await expect(html(page)).toHaveClass(/night/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html(page)).not.toHaveClass(/night/, { timeout: 8000 });
  });

  test('the button turns day into night, and the choice outlasts a reload and the device setting', async ({ page }) => {
    await openIsland(page);
    const [x, y] = [640, 330];
    const day = await look(page, [x, y]);
    await page.locator('#lamp').click();
    await expect(html(page)).toHaveClass(/night/, { timeout: 8000 });
    await expect(page.locator('#lamp')).toHaveAttribute('aria-label', 'Switch to daytime');
    expect(await difference(page, await look(page, [x, y]), day)).toBeGreaterThan(SAME);
    await page.reload();
    await expect(html(page)).toHaveClass(/night/);
    await islandReady(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForTimeout(300);
    await expect(html(page)).toHaveClass(/night/);
  });

  test('clicking the sun does it too', async ({ page }) => {
    await calm(page);
    await openIsland(page);
    await page.mouse.click(...(await centre(page.locator('#orb'))));
    await expect(html(page)).toHaveClass(/night/);
  });
});

test.describe('seasons', () => {
  const season = (page) => page.locator('#season');
  const row = (page) => page.getByRole('group', { name: 'Choose a season' });

  for (const [date, name] of [['2027-02-03', 'Winter'], ['2027-04-20', 'Spring'], ['2027-08-08', 'Summer'], ['2027-11-10', 'Fall']]) {
    test(`a first visit in ${date.slice(0, 7)} finds the island in ${name.toLowerCase()}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
      await calm(page);
      await openIsland(page);
      await expect(season(page)).toHaveAttribute('aria-label', new RegExp(`^Season: ${name}\\.`));
    });
  }

  test('the button moves one season on, quick clicks are caught up with, and the choice is kept', async ({ page }) => {
    await returning(page, { season: 'spring' });
    await openIsland(page);
    const spring = await look(page, [640, 330]);
    for (let i = 0; i < 3; i++) await season(page).click();
    await expect(season(page)).toHaveAttribute('aria-label', 'Season: Winter. Change to spring');
    await expect.poll(async () => difference(page, await look(page, [640, 330]), spring)).toBeGreaterThan(SAME);
    await page.reload();
    await islandReady(page);
    await expect(season(page)).toHaveAttribute('aria-label', /^Season: Winter/);
  });

  test('pointing at the button lays out all four, and Escape puts them away', async ({ page }) => {
    await calm(page);
    await returning(page, { season: 'spring' });
    await openIsland(page);
    await expect(row(page)).toBeHidden();
    await season(page).hover();
    await row(page).getByRole('button', { name: 'Fall' }).click();
    await expect(row(page).getByRole('button', { name: 'Fall' })).toHaveAttribute('aria-pressed', 'true');
    await row(page).getByRole('button', { name: 'Fall' }).click();
    await expect(season(page)).toHaveAttribute('aria-label', /^Season: Fall/);
    await page.keyboard.press('Escape');
    await expect(row(page)).toBeHidden();
    await page.mouse.move(500, 500);
    await season(page).hover();
    await expect(row(page)).toBeVisible();
  });
});

test('the film look switches off and on, by button or F, and is remembered', async ({ page }) => {
  await openIsland(page);
  const film = button(page, 'Film look');
  await expect(film).toHaveAttribute('aria-pressed', 'true');
  await film.click();
  await expect(film).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await islandReady(page);
  await expect(film).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('f');
  await expect(film).toHaveAttribute('aria-pressed', 'true');
});

test('Pause holds the whole picture still and Play sets it going', async ({ page }) => {
  await openIsland(page);
  await button(page, 'Pause animation').click();
  await page.waitForTimeout(1500);
  const still = await look(page, [640, 400], 250);
  await page.waitForTimeout(500);
  expect(await difference(page, await look(page, [640, 400], 250), still)).toBeLessThan(SAME);
  await button(page, 'Play animation').click();
  await page.waitForTimeout(500);
  expect(await difference(page, await look(page, [640, 400], 250), still)).toBeGreaterThan(SAME);
});

/** How much neighbouring pixels differ across the island: lower is softer. */
async function sharpness(page) {
  const png = (await page.screenshot({ clip: { x: 240, y: 200, width: 800, height: 400 } })).toString('base64');
  return page.evaluate(async (png) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const ink = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
    ink.drawImage(picture, 0, 0);
    const { data } = ink.getImageData(0, 0, picture.width, picture.height);
    let sum = 0;
    for (let i = 4; i < data.length; i += 4) sum += Math.abs(data[i + 1] - data[i - 3]);
    return sum / (data.length / 4);
  }, png);
}

test('a machine that cannot keep up gets a softer picture, and Pause brings the sharp one back', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => (window.__slow ? setTimeout(() => real(f), 40) : real(f));
  });
  await returning(page, { film: 'off' }); // its brushwork would hide the difference
  await openIsland(page);
  await button(page, 'Pause animation').click();
  let sharp = 0;
  await expect(async () => {
    const was = sharp;
    sharp = await sharpness(page);
    expect(Math.abs(sharp - was)).toBeLessThan(0.02);
  }).toPass({ intervals: [400] });
  await page.evaluate(() => { window.__slow = true; });
  await button(page, 'Play animation').click();
  await expect.poll(() => sharpness(page), { timeout: 20_000 }).toBeLessThan(sharp * 0.85);
  await button(page, 'Pause animation').click();
  await expect.poll(() => sharpness(page), { timeout: 10_000 }).toBeGreaterThan(sharp * 0.94);
});

test('asking the device for less motion stops the island where it is', async ({ page }) => {
  await openIsland(page);
  await calm(page);
  await expect(button(page, 'Play animation')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(button(page, 'Pause animation')).toBeVisible();
});

test('clicking the lm sends a light through it', async ({ page }) => {
  await openIsland(page);
  await button(page, 'Pause animation').click();
  await page.waitForTimeout(1500);
  const at = await centre(monument(page));
  await monument(page).focus();
  await page.keyboard.press('Shift'); // so the focus ring is in both pictures
  const before = await look(page, at, 90);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  expect(await difference(page, await look(page, at, 90), before)).toBeGreaterThan(SAME);
  await expect.poll(async () => difference(page, await look(page, at, 90), before), { timeout: 20_000 }).toBeLessThan(SAME);
});

/** How many green pixels are in the water in front of the bridge. The creature is the only big green thing that ever swims there. */
async function greenInWater(page) {
  const png = (await page.screenshot({ clip: { x: 400, y: 580, width: 610, height: 135 } })).toString('base64');
  return page.evaluate(async (png) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const ink = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
    ink.drawImage(picture, 0, 0);
    const { data } = ink.getImageData(0, 0, picture.width, picture.height);
    let green = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 1] > data[i + 2] + 15 && data[i + 1] > data[i] + 3) green++;
    return green;
  }, png);
}

test('something surfaces in the water when the page is left alone, and dives when it is disturbed', async ({ page }) => {
  test.setTimeout(120_000);
  await returning(page, { season: 'spring', light: 'day', film: 'off' });
  await openIsland(page, '/?holiday=off');
  await page.waitForTimeout(45_000);
  const calm = await greenInWater(page);
  await expect.poll(() => greenInWater(page), { timeout: 40_000 }).toBeGreaterThan(calm * 1.25);
  await page.mouse.move(400, 300);
  await page.mouse.move(420, 320);
  await expect.poll(() => greenInWater(page), { timeout: 12_000 }).toBeLessThan(calm * 1.12);
});

test('preview ?timing=1 shows load timings once the island is up', async ({ page }) => {
  await page.goto('/?timing=1', { waitUntil: 'commit' });
  await islandReady(page);
  const out = page.getByRole('status', { name: 'Load timing' });
  await expect(out).toBeVisible();
  await expect(out).toContainText(/start \d+.*pre \d+.*work \d+.*lift \d+.*usable \d+/);
  await calm(page);
  await openIsland(page, '/?timing=1');
  await expect(out).toContainText(/lift \d+.*usable \d+/);
});

test('the island still loads when parallel shader compilation is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const real = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (name) {
      return name === 'KHR_parallel_shader_compile' ? null : real.call(this, name);
    };
  });
  await openIsland(page);
  await expect(landmark(page, 'Education')).toBeVisible();
});
