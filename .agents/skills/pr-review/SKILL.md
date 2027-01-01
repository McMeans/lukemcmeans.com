---
name: pr-review
description: Review a portfolio-site change the way a PR reviewer would — the current branch against main, or a GitHub PR number — for correctness, black-box test coverage of new behavior, and site-specific risks. Use when asked to review a PR, branch, or diff. Pass --post to post the review as a PR comment.
---

# Portfolio site PR review

## 1. Get the diff

- No argument: `git fetch origin main`, then `git diff origin/main...HEAD` plus `git log --oneline origin/main..HEAD`. Use `origin/main`, not local `main`, which may be stale. Include uncommitted changes (`git diff HEAD`) if any.
- A PR number: `gh pr view <n>` and `gh pr diff <n>`.

Read every changed file in full around each hunk, not only the hunk itself.

## 2. Check

Rank by severity. Only report things you can point at a line for.

**Pages and routes (`app/`)**
- A page, redirect, `llms.txt` or the 404 that breaks, changes status code, or loses its title or metadata.
- Server-only data or secrets reaching client components.
- Links to projects, the resume PDF or contact channels that point somewhere wrong.
- Resume facts that no longer match between `content/resume.js`, `content/agentNote.js` (`/llms.txt`) and `public/LukeMcMeans_Resume.pdf`.

**Client code (`components/`, `lib/`)**
- Hydration mismatches (server and client render differently), errors thrown in the browser, effects or listeners that never clean up, timers or animation frames left running.
- Day and night, seasons and holidays: something that only works in one of them (`?holiday=<name>` previews a holiday; it and the season button are left out of production builds, see `lib/preview.js`). Saved preferences in localStorage that don't round-trip or break on bad stored data.
- Reduced motion ignored; WebGL/canvas work with no fallback when the context fails.
- The island's fallbacks: a worker that is refused, fails, or dies half way; graphics lost for a moment or for good. Controls that stay on screen must still work afterwards.
- Accessibility: missing labels on icon buttons, focus lost on navigation or dialogs, keyboard traps.
- Browser differences, Safari especially (WebGL, backdrop-filter, SVG filters).

**Tests (from AGENTS.md)**
- New or changed visitor-facing behavior with no test in `tests/blackbox`: flag it.
- A black-box test importing app code, reaching into React state, or faking what the app answers instead of only third-party sites: flag it. Delaying or aborting a script download, or a missing or failing browser feature, is allowed.
- A fixed `waitForTimeout` before checking that something happened, where `expect.poll` or `toPass` would do: flag it. Before checking that nothing changed, it's fine.
- Something exported or exposed on `window` only so a test could reach it: flag it.
- Run `scripts/coverage-gate.sh` and include the result.

## 3. Output

```
## Review: <branch or PR #>
Gate: <pass/fail, NN.N%>

1. [high|medium|low] path/to/file.js:LINE — what's wrong. Failure: what a visitor does → what goes wrong.
...

No issues found in: <areas checked clean>
```

Keep it to real findings. No style nits unless they hide a bug.

## 4. Posting

Only with `--post` and a PR number: `gh pr comment <n> --body-file <review.md>`. Without `--post`, print the review only.
