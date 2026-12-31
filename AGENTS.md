# Luke McMeans portfolio site

Next.js App Router site, plain JavaScript. `app/` holds pages and routes, `components/` and `lib/` the client code, `content/` the copy and data, `public/` images, fonts and the resume PDF.

Dev: `npm run dev`. Build: `npm run build`. Tests and coverage gate: `npm run gate`.

- The gate rebuilds `.next/`, so don't run it (or `npm run build`) in a folder where `npm run dev` is running. Stop the dev server first, or use another worktree.
- The gate needs a graphics card. On a Mac it works as is.

## The island

The home page is a 3D island in plain WebGL2 (`lib/island/`). `README.md` says which file does what and how to preview holidays; read it before changing the island.

- Every section is also an ordinary server-rendered page. It must keep working without JavaScript, without WebGL, with software rendering, with workers blocked, and after the graphics are lost for good.
- `lib/boot.js` runs before the first paint and is sent as text, so it can't import anything. When a saved setting or a layout class changes, change it there and in `lib/island/island.js` or `lib/page.js` too.
- Saved settings (`lib/settings.js`) can hold anything. Check a value against the ones we know before using it.
- Resume facts live in three places: `content/resume.js`, `content/agentNote.js` (served at `/llms.txt`) and `public/LukeMcMeans_Resume.pdf`. Change them together. The phone number stays off `/resume` on purpose.
- The old multi-theme site is kept on the `v3-themes-retired` branch, with its design docs.

## Black-box testing as we go

Every change to what a visitor sees or can do ships with black-box tests in the same change.

- Tests live in `tests/blackbox` and use Playwright against the production build. They import only `tests/blackbox/fixtures.js`, which records browser coverage; never import app code.
- Drive the site the way a visitor would (open a page, click, change viewport, color scheme, reduced motion, user agent, or saved localStorage) and assert on what they see or get (text, roles, URLs, status codes, attributes).
- Stub only third-party sites with `page.route`, so tests never leave localhost. Never fake what the app answers. Two things are fine because they happen to real visitors: delaying or aborting a script download, and a browser feature that is missing or fails (WebGL, workers, clipboard).
- Wait for a result with `expect.poll`, `toPass` or a web-first assertion, not a fixed `waitForTimeout`: CI's graphics are slower than yours. A fixed wait is only for showing that nothing changes.
- Don't export or expose anything (for example on `window`) just to test it. If a visitor can't reach code, question whether it should exist.
- Name tests after the behavior: `"Chromium visitors are sent to the Chrome Web Store"`.
- Bug fix: first write a black-box test that reproduces the bug, then fix it.

## Before calling a change done

1. Run the coverage gate: `scripts/coverage-gate.sh`. It builds the site and runs the whole suite. When it fails, follow `.agents/skills/coverage-gate/SKILL.md`. It must pass at the threshold in the script. Never lower the threshold without asking.
2. For a branch or PR, review it with the checklist in `.agents/skills/pr-review/SKILL.md`.

## Pull requests

- CI runs the gate (on a Mac) and a Claude review on every PR.
- Changes to `.github/workflows/ci.yml` go in their own PR, merged first. The review is skipped on any PR that touches that file.

## Working across agents

This repo is worked on by more than one coding agent (Claude Code, Gemini CLI, Antigravity, Codex). Keep it tool-neutral:

- This file is the single source of project rules. `CLAUDE.md` only imports it; `.gemini/settings.json` points Gemini at it. Don't put rules anywhere else.
- Shared skills live in `.agents/skills/<name>/SKILL.md`, with `name` and `description` frontmatter. `.claude/skills/<name>` entries are symlinks to them. Add a new shared skill there, not in a tool's own folder.
- Scripts that CI or any agent runs live in `scripts/`, not inside a skill or tool folder. (`.agents/skills/coverage-gate/gate.sh` is a symlink to `scripts/coverage-gate.sh` only because `ci.yml` still calls the old path.)
- Hand off through git: commit work in progress to the branch and keep the PR description current (what's done, what's left, open questions), so the next agent can pick up from the branch alone.
