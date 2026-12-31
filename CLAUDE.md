# Luke McMeans portfolio site

Next.js App Router site. `app/` holds pages and routes, `components/` and `lib/` the client code, `content/` the copy and data, `public/` images, fonts and the resume PDF.

Dev: `npm run dev`. Build: `npm run build`. Tests and coverage gate: `npm run gate`.

## Black-box testing as we go

Every change to what a visitor sees or can do ships with black-box tests in the same change.

- Tests live in `tests/blackbox` and use Playwright against the production build. They import only `tests/blackbox/fixtures.js`, which records browser coverage; never import app code.
- Drive the site the way a visitor would (open a page, click, change viewport, color scheme, reduced motion, user agent, or saved localStorage) and assert on what they see or get (text, roles, URLs, status codes, attributes).
- Stub only third-party sites with `page.route`, so tests never leave localhost. Never stub or mock app responses (delaying or aborting a chunk request to simulate a slow or failed download is fine).
- Don't export or expose anything (for example on `window`) just to test it. If a visitor can't reach code, question whether it should exist.
- Name tests after the behavior: `"Chromium visitors are sent to the Chrome Web Store"`.
- Bug fix: first write a black-box test that reproduces the bug, then fix it.

## Before calling a change done

1. Run the `coverage-gate` skill (`.claude/skills/coverage-gate/gate.sh`). It builds the site and runs the whole suite. It must pass at the threshold in the script. Never lower the threshold without asking.
2. For a branch or PR, run the `pr-review` skill.
