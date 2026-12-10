// Every black-box test imports `test` from here: it records Chromium's JS
// coverage for the page and hands it to the coverage report. Tests never
// import app code; they only use the site through the browser.
const base = require('@playwright/test');
const { CoverageReport } = require('monocart-coverage-reports');
const options = require('./coverage-options');

// Third-party font sheets are stubbed so runs stay offline and repeatable.
const FONT_HOSTS = /fonts\.(googleapis|gstatic)\.com/;

const test = base.test.extend({
  stubFonts: [
    async ({ page }, use) => {
      await page.route(FONT_HOSTS, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
      await use();
    },
    { auto: true },
  ],
  autoCoverage: [
    async ({ page, browserName }, use) => {
      const track = browserName === 'chromium';
      if (track) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      if (track) {
        const coverage = await page.coverage.stopJSCoverage();
        await new CoverageReport(options).add(coverage);
      }
    },
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
