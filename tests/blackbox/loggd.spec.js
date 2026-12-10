const { test, expect } = require('./fixtures');

const CHROME_STORE = 'https://chromewebstore.google.com/detail/loggd/ecbepjhmbpkgmdejfekkmpoeijkcophm';
const FIREFOX_ADDONS = 'https://addons.mozilla.org/en-US/firefox/addon/loggd/';

// Stand-ins for the stores, so the tests never leave localhost.
async function stubStores(page) {
  await page.route(/chromewebstore\.google\.com|addons\.mozilla\.org/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>store</title>' })
  );
}

test('Chromium visitors are sent to the Chrome Web Store', async ({ page }) => {
  await stubStores(page);
  await page.goto('/loggd-redirect');
  await page.waitForURL(CHROME_STORE);
});

test.describe('Firefox visitors', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:130.0) Gecko/20100101 Firefox/130.0' });
  test('are sent to Firefox Add-ons', async ({ page }) => {
    await stubStores(page);
    await page.goto('/loggd-redirect');
    await page.waitForURL(FIREFOX_ADDONS);
  });
});

test.describe('other browsers', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15' });
  test('see both store links instead of a redirect', async ({ page }) => {
    await stubStores(page);
    await page.goto('/loggd-redirect');
    await expect(page.getByRole('link', { name: 'Add to Chromium' })).toHaveAttribute('href', CHROME_STORE);
    await expect(page.getByRole('link', { name: 'Add to Firefox' })).toHaveAttribute('href', FIREFOX_ADDONS);
    await expect(page).toHaveURL(/\/loggd-redirect$/);
  });
});
