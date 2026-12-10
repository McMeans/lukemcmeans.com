// Black-box tests: drive the production build in a real browser, the way a
// visitor would. Coverage of components/ and lib/ comes from Chromium's V8
// coverage (see tests/blackbox/fixtures.js); the gate lives in
// .claude/skills/coverage-gate/gate.sh.
const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.PORT || 3200);

module.exports = defineConfig({
  testDir: 'tests/blackbox',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  globalTeardown: require.resolve('./tests/blackbox/coverage-teardown.js'),
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { COVERAGE: '1' },
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
