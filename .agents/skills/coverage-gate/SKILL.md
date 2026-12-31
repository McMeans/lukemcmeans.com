---
name: coverage-gate
description: Run the portfolio site's black-box coverage gate (Playwright tests in tests/blackbox against components/ and lib/) and close any gap with new black-box tests. Use before calling a change done, when asked to check coverage, or when the gate fails.
---

# Black-box coverage gate

The gate builds the production site, serves it, and runs `tests/blackbox` in Chromium. It measures line coverage of `components/` and `lib/` from the browser's own V8 coverage, so code counts as covered only if a visitor's actions reach it.

## Run

```bash
scripts/coverage-gate.sh        # default threshold 96%
scripts/coverage-gate.sh 90     # custom threshold
```

Exit 0 = pass. Exit 1 = tests failed or coverage below threshold. If Chromium is missing locally, run `npx playwright install chromium` once. The gate rebuilds `.next/`, so stop any `npm run dev` in the same folder first.

## When it fails

1. If tests failed, fix the code or the test. Do not delete or weaken an assertion to go green without saying why. Traces for failed tests are in `test-results/` (`npx playwright show-trace <trace.zip>`).
2. If coverage is short, read the per-file table: the last column lists uncovered lines.
3. For each gap, work out which **visitor action** reaches it (a page, a click, a viewport, a color scheme, reduced motion, a user agent, saved localStorage) and add a test in `tests/blackbox` that does that and asserts on what the visitor sees or gets.
4. Tests import only from `tests/blackbox/fixtures.js` (never app code), use the page through the browser, and never reach into React state. Stub only third-party sites (`page.route`), never what the app answers; delaying or aborting a script download, or a browser feature that is missing or fails, is fine. Wait with `expect.poll` or `toPass`, not a fixed sleep. If a line can't be reached by a visitor, it's likely dead code. Report it instead of covering it.

## Ratchet

When coverage sits well above the threshold, raise the default in `scripts/coverage-gate.sh` (`COVERAGE_THRESHOLD:-NN`) to just under the new number. Never lower it without the user agreeing.

## Report

Give the line percentage, pass/fail, and any tests you added.
