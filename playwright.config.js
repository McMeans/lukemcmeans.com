// Black-box tests: drive the production build in a real browser, the way a
// visitor would. Coverage of components/ and lib/ comes from Chromium's V8
// coverage (see tests/blackbox/fixtures.js); the gate lives in
// scripts/coverage-gate.sh.
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.PORT || 3200);
// Stand-in for the proxied Recamán app, so tests never leave localhost.
const RECAMANS_PORT = PORT + 1;
// The same site built the way Vercel builds production: no season button, no ?holiday=. Used by production.spec.js.
const PRODUCTION_PORT = PORT + 2;

module.exports = defineConfig({
  testDir: 'tests/blackbox',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Every test draws the island on the same graphics card; more at once only makes each one slower.
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  globalTeardown: require.resolve('./tests/blackbox/coverage-teardown.js'),
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // The island needs a real graphics card: without one the site shows plain pages. On a Mac this gives headless Chromium the
  // Mac's own; on a Linux machine with no card the island's tests cannot pass.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], launchOptions: { args: process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [] } },
    },
  ],
  webServer: [
    {
      command: `node tests/blackbox/recamans-stub.js ${RECAMANS_PORT}`,
      url: `http://localhost:${RECAMANS_PORT}/recamans`,
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npm run start -- -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      env: { COVERAGE: '1', RECAMANS_ORIGIN: `http://localhost:${RECAMANS_PORT}` },
      timeout: 240_000,
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npm run start -- -p ${PRODUCTION_PORT}`,
      url: `http://localhost:${PRODUCTION_PORT}`,
      env: {
        COVERAGE: '1',
        RECAMANS_ORIGIN: `http://localhost:${RECAMANS_PORT}`,
        VERCEL_ENV: 'production',
        NEXT_DIST_DIR: '.next-production',
      },
      timeout: 240_000,
      reuseExistingServer: false,
    },
  ],
});
