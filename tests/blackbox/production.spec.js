// The site as production serves it: the season and the holiday come from the visitor's date, with nothing to change them.
const { test, expect, html, returning, openIsland } = require('./fixtures');

test.use({ baseURL: `http://localhost:${Number(process.env.PORT || 3200) + 2}` });

const button = (page, name) => page.getByRole('button', { name, exact: true });
const ALL = ['Penguins', 'Scarecrow', 'Bonfire', 'Seaplane', 'Dolphins', 'Rain cloud', 'Duck family', 'Kite', 'Christmas tree'];

for (const [date, season, names] of [
  ['2027-02-10', 'winter', ['Penguins']],
  ['2027-04-20', 'spring', ['Rain cloud', 'Duck family', 'Kite']],
  ['2027-08-08', 'summer', ['Seaplane', 'Dolphins']],
  ['2027-11-10', 'fall', ['Scarecrow', 'Bonfire']],
]) {
  test(`production in ${date.slice(0, 7)} is in ${season}, with only that season's finds`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${date}T12:00:00`));
    await openIsland(page);
    await expect(html(page)).toHaveAttribute('data-palette', season);
    for (const name of names) await expect(button(page, name)).toBeVisible();
    for (const other of ALL.filter((n) => !names.includes(n))) await expect(button(page, other)).toBeHidden();
  });
}

test('production has no season button, and Escape still closes a section', async ({ page }) => {
  await openIsland(page);
  await expect(page.locator('#lamp')).toBeVisible();
  await expect(page.locator('.season')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'About' }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/$/);
});

test('production shows the Christmas tree on its day to someone who once chose summer, and it puts on its show', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-12-25T12:00:00'));
  await returning(page, { season: 'summer', light: 'day' });
  await openIsland(page);
  await expect(html(page)).toHaveAttribute('data-palette', 'winter');
  await expect(button(page, 'Christmas tree')).toBeVisible();
  await button(page, 'Christmas tree').focus();
  await page.keyboard.press('Enter');
  await expect(html(page)).toHaveClass(/night/, { timeout: 8000 });
});

test('production ignores ?holiday= and ?timing=', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-08-08T12:00:00'));
  await openIsland(page, '/?holiday=christmas&timing=1');
  await expect(html(page)).toHaveAttribute('data-palette', 'summer');
  await expect(button(page, 'Christmas tree')).toBeHidden();
  await expect(page.locator('#timing')).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2027-12-25T12:00:00'));
  await openIsland(page, '/?holiday=off');
  await expect(button(page, 'Christmas tree')).toBeVisible();
});

test('production builds only what the day needs, then lets its background worker go', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.__heard = 0;
    window.Worker = class extends Real {
      constructor(...args) {
        super(...args);
        this.addEventListener('message', () => window.__heard++);
      }
    };
  });
  await openIsland(page);
  await expect.poll(() => page.workers().length).toBe(0);
  expect(await page.evaluate(() => window.__heard)).toBe(1);
});
