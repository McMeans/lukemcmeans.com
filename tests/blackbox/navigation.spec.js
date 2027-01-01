const { test, expect, html, nav, heading, landmark, openIsland, islandReady } = require('./fixtures');

test('the menu changes section in place and moves focus to the heading', async ({ page }) => {
  await openIsland(page);
  await page.evaluate(() => { window.__sameDocument = true; });
  await nav(page).getByRole('link', { name: 'Experience' }).click();
  await expect(page).toHaveURL(/\/experience$/);
  await expect(page).toHaveTitle('Experience | Luke McMeans');
  await expect(heading(page, 'Experience')).toBeFocused();
  await nav(page).getByRole('link', { name: 'About' }).click();
  await expect(heading(page, 'About')).toBeFocused();
  await page.getByRole('link', { name: 'Read experience' }).click();
  await expect(heading(page, 'Experience')).toBeFocused();
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('Close and Escape both go home and give focus back to the link that opened the section', async ({ page }) => {
  await openIsland(page);
  const about = nav(page).getByRole('link', { name: 'About' });
  await about.click();
  await page.getByRole('link', { name: 'Close section' }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(about).toBeFocused();
  await about.click();
  await expect(heading(page, 'About')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(heading(page, 'About')).toBeHidden();
  await expect(about).toBeFocused();
});

test('closing a section opened from an island landmark gives focus back to that landmark', async ({ page }) => {
  await openIsland(page);
  const spot = landmark(page, 'About');
  await spot.focus();
  await page.keyboard.press('Enter');
  await expect(heading(page, 'About')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(heading(page, 'About')).toBeHidden();
  await expect(spot).toBeFocused();
});

test('closing a section opened by its own address goes home', async ({ page }) => {
  await openIsland(page, '/education');
  await page.getByRole('link', { name: 'Close section' }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(heading(page, 'Luke McMeans')).toBeFocused();
});

test('Back and Forward move between sections', async ({ page }) => {
  await openIsland(page);
  await nav(page).getByRole('link', { name: 'Resume' }).click();
  await expect(heading(page, 'Resume')).toBeVisible();
  await nav(page).getByRole('link', { name: 'Contact' }).click();
  await expect(heading(page, 'Contact')).toBeVisible();
  await page.goBack();
  await expect(heading(page, 'Resume')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#content')).toBeHidden();
  await page.goForward();
  await expect(heading(page, 'Resume')).toBeVisible();
});

test('the link of the open section stays on it and goes back to its top', async ({ page }) => {
  await openIsland(page, '/projects');
  const panel = page.locator('#content');
  await panel.evaluate((el) => el.scrollTo(0, 900));
  await nav(page).getByRole('link', { name: 'Projects' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBe(0);
});

test('a link to one project opens the list at that project', async ({ page }) => {
  await page.goto('/projects#proj-loggd');
  await expect(page.locator('#proj-loggd').getByRole('heading', { name: 'Loggd' })).toBeInViewport();
  await expect(page.locator('#proj-loggd')).toHaveClass(/picked/);
});

test('Back between two projects returns to the first one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page, '/projects#proj-jogspin');
  await page.evaluate(() => { location.hash = '#proj-recamans'; });
  await expect(page.locator('#proj-recamans')).toHaveClass(/picked/);
  await page.goBack();
  await expect(page.locator('#proj-jogspin')).toHaveClass(/picked/);
  await expect(page.locator('#proj-jogspin')).toBeFocused();
});

test('a modified click on a menu link is left to the browser', async ({ page, context }) => {
  await page.goto('/projects');
  const opened = context.waitForEvent('page');
  await nav(page).getByRole('link', { name: 'Contact' }).click({ modifiers: ['ControlOrMeta'] });
  const tab = await opened;
  await tab.waitForLoadState();
  expect(tab.url()).toMatch(/\/contact$/);
  await expect(page).toHaveURL(/\/projects$/);
});

test('the skip link is the first stop and leads past the island to the section', async ({ page }) => {
  await openIsland(page, '/about');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await skip.press('Enter');
  await expect(heading(page, 'About')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Close section' })).toBeFocused();
});

for (const [from, title] of [['/about', 'About'], ['/', null]]) {
  test(`Back still works after the skip link is used on ${from}`, async ({ page }) => {
    await openIsland(page, from);
    await page.keyboard.press('Tab');
    await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
    await nav(page).getByRole('link', { name: 'Projects' }).click();
    await expect(heading(page, 'Projects')).toBeVisible();
    await page.goBack();
    await expect(heading(page, 'Projects')).toBeHidden();
    if (title) await expect(heading(page, title)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`localhost:\\d+${from}$`));
  });
}

test('the name in the header leads home', async ({ page }) => {
  await page.goto('/contact');
  await page.getByRole('link', { name: /Luke McMeans/ }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test.describe('while the island is still on its way', () => {
  /** Holds back the island's own file, like a slow connection would. Returns a function that lets it through. */
  async function holdIsland(page) {
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('gl_Position')) await held;
      await route.fulfill({ response, body });
    });
    return release;
  }

  test('sections open, show a loading indicator until the island arrives, and prefetch routes once ready', async ({ page }) => {
    const release = await holdIsland(page);
    const rsc = [];
    page.on('request', (r) => {
      if (r.url().includes('_rsc=')) rsc.push(new URL(r.url()).pathname);
    });
    await page.goto('/projects');
    const status = page.getByRole('status');
    await expect(status).toHaveText(/Loading island/);
    await expect(status).toHaveCSS('opacity', '1');
    await expect(page.locator('.hud-left')).toBeHidden();
    const loadBox = await status.locator('span').first().boundingBox();
    const panelBox = await page.locator('#content').boundingBox();
    expect(loadBox.x + loadBox.width).toBeLessThan(panelBox.x);
    expect(rsc).toEqual([]);
    await nav(page).getByRole('link', { name: 'Contact' }).click();
    await expect(heading(page, 'Contact')).toBeFocused();
    await expect(status).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(html(page)).not.toHaveClass(/scene-ready/);
    await expect(status).toBeVisible();
    release();
    await islandReady(page);
    await expect(status).toBeHidden();
    await expect(landmark(page, 'Education')).toBeVisible();
    await expect.poll(() => rsc.includes('/about')).toBe(true);
    const aboutHits = rsc.filter((p) => p === '/about').length;
    await nav(page).getByRole('link', { name: 'About' }).click();
    await expect(heading(page, 'About')).toBeVisible();
    expect(rsc.filter((p) => p === '/about').length).toBe(aboutHits);
  });

  test('a slow start brings the menu up over the opening without floating the tagline, and a section can be opened from there', async ({ page }) => {
    const release = await holdIsland(page);
    await page.goto('/', { waitUntil: 'commit' });
    const contact = nav(page).getByRole('link', { name: 'Contact' });
    await expect(page.locator('header.bar')).toHaveCSS('opacity', '0');
    await expect(page.getByRole('status')).toHaveText(/Loading island/);
    await expect(page.getByRole('status')).toHaveCSS('opacity', '1');
    await expect(page.locator('header.bar')).toHaveCSS('opacity', '1', { timeout: 8000 });
    await expect(page.locator('#home')).toHaveCSS('opacity', '0');
    await expect(page.locator('#lamp')).toBeHidden();
    await contact.click();
    await expect(heading(page, 'Contact')).toBeVisible();
    release();
    await islandReady(page);
    await expect(page.getByRole('status')).toBeHidden();
    await expect(page.locator('#lamp')).toBeVisible();
    await expect(heading(page, 'Contact')).toBeVisible();
  });
});
