const { test, expect, html, wagon, returning, openIsland, centre, look, difference, SAME } = require('./fixtures');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const ALL = ['Penguins', 'Scarecrow', 'Bonfire', 'Seaplane', 'Dolphins', 'Rain cloud', 'Duck family', 'Kite'];
const FINDS = { spring: ['Rain cloud', 'Duck family', 'Kite'], summer: ['Seaplane', 'Dolphins'], fall: ['Scarecrow', 'Bonfire'], winter: ['Penguins'] };
const LONGEST = 24_000;

/** With the island paused nothing else moves, so any change in the picture is the find answering the press. */
async function pressAndWatch(page, name) {
  const find = button(page, name);
  await expect(find).toBeVisible();
  const at = await centre(find);
  await find.focus();
  await page.keyboard.press('Shift'); // so the focus ring is in both pictures
  const before = await look(page, at, 110);
  await page.keyboard.press('Enter');
  await expect.poll(async () => difference(page, await look(page, at, 110), before), { timeout: 12_000 }).toBeGreaterThan(SAME);
}

for (const [season, names] of Object.entries(FINDS)) {
  test(`${season} hides ${names.join(', ')}, and each answers a press`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.clock.setFixedTime(new Date('2027-02-10T12:00:00')); // no holiday near
    await returning(page, { season });
    await openIsland(page);
    for (const other of ALL.filter((n) => !names.includes(n))) await expect(page.getByRole('button', { name: other, exact: true })).toBeHidden();
    await button(page, 'Pause animation').click();
    await page.waitForTimeout(1500);
    for (const name of names) await pressAndWatch(page, name);
    await page.waitForTimeout(LONGEST - 4000);
  });
}

test('a background worker that dies half way leaves the train where it is and the finds of other seasons in place', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(...args) {
        super(...args);
        let heard = 0;
        this.addEventListener('message', (e) => { if (++heard > 1) e.stopImmediatePropagation(); }); // only its first message arrives
        window.__killWorker = () => this.dispatchEvent(new ErrorEvent('error', { cancelable: true }));
      }
    };
  });
  await page.clock.setFixedTime(new Date('2027-02-10T12:00:00')); // no holiday near
  await returning(page, { season: 'fall' });
  await openIsland(page);
  const car = wagon(page, /Loggd/);
  const start = (await car.boundingBox()).x;
  await expect.poll(async () => Math.abs((await car.boundingBox()).x - start)).toBeGreaterThan(30);
  await button(page, 'Pause animation').click();
  const [x] = await centre(car);
  await page.evaluate(() => window.__killWorker());
  await page.locator('#season').click();
  await pressAndWatch(page, 'Penguins');
  expect(Math.abs((await centre(car))[0] - x)).toBeLessThan(1);
});

test('without motion the bonfire just lights up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await returning(page, { season: 'fall' });
  await openIsland(page);
  await pressAndWatch(page, 'Bonfire');
});

test('Pause stops a find part way and Play lets it finish', async ({ page }) => {
  await returning(page, { season: 'fall' });
  await openIsland(page);
  const find = button(page, 'Scarecrow');
  await find.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await button(page, 'Pause animation').click();
  await page.waitForTimeout(1200);
  const at = await centre(find);
  const held = await look(page, at, 110);
  await page.waitForTimeout(400);
  expect(await difference(page, await look(page, at, 110), held)).toBeLessThan(SAME);
  await button(page, 'Play animation').click();
  await page.waitForTimeout(400);
  expect(await difference(page, await look(page, at, 110), held)).toBeGreaterThan(SAME);
});

const HOLIDAYS = [
  { date: '2027-12-31', name: 'New Year’s ball' },
  { date: '2027-07-04', name: 'Fourth of July rockets' },
  { date: '2027-10-31', name: 'Ghost' },
  { date: '2027-12-25', name: 'Christmas tree' },
];

for (const { date, name } of HOLIDAYS) {
  test(`${date.slice(5)} brings the ${name}, and pressing it starts a show after dark`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
    await openIsland(page);
    await expect(button(page, name)).toBeVisible();
    await expect(html(page)).not.toHaveClass(/night/);
    await button(page, name).focus();
    await page.keyboard.press('Enter');
    await expect(html(page)).toHaveClass(/night/, { timeout: 8000 });
    await expect(html(page)).not.toHaveClass(/night/, { timeout: 60_000 });
    await expect(page.locator('#lamp')).toHaveAttribute('aria-label', 'Switch to nighttime'); // the visitor's own choice is untouched
  });
}

test('changing season ends a holiday show', async ({ page }) => {
  await page.goto('/?holiday=christmas');
  await openIsland(page, '/?holiday=christmas');
  await button(page, 'Christmas tree').focus();
  await page.keyboard.press('Enter');
  await expect(html(page)).toHaveClass(/night/, { timeout: 8000 });
  await page.locator('#season').click();
  await expect(button(page, 'Christmas tree')).toBeHidden();
  await expect(html(page)).not.toHaveClass(/night/, { timeout: 8000 });
});

test('on April 1 the lm falls over when it is clicked, and gets up again', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2027-04-01T12:00:00'));
  await openIsland(page);
  await button(page, 'Pause animation').click();
  await page.waitForTimeout(1500);
  const lm = button(page, 'Animate the 3D lm monument');
  const at = await centre(lm);
  await lm.focus();
  await page.keyboard.press('Shift'); // so the focus ring is in both pictures
  const up = await look(page, at, 100);
  await page.keyboard.press('Enter');
  await expect.poll(async () => difference(page, await look(page, at, 100), up), { timeout: 12_000 }).toBeGreaterThan(SAME);
  await expect.poll(async () => difference(page, await look(page, at, 100), up), { timeout: 40_000 }).toBeLessThan(SAME);
});

test('?holiday=off leaves a holiday out, and an unknown one is ignored', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-12-25T12:00:00'));
  await openIsland(page, '/?holiday=off');
  await expect(button(page, 'Christmas tree')).toBeHidden();
  await openIsland(page, '/?holiday=nope');
  await expect(button(page, 'Christmas tree')).toBeHidden();
});
