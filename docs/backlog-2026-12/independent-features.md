# Independent feature verification — PAUSED checkpoint (2026-12-29)

Status: **INCOMPLETE** — verification paused by parent request. No PASS/FAIL issued for any commit. No tests, builds, or typechecks had been executed yet; observations below are source/contract review only, not results.

## Commits under check (read-only, not yet tested)

- `themedeck-shelves` `79b531b96ccf2efadd968e2ea813db3038110f97` (#51 v4/v5 contracts)
- `themedeck-volume` `27901bc13b30f2569f42fb9cd801a589c9da5fef` (#38/#40 mode/scope volume)
- `themedeck-shortcuts` `c48335aa9813b2550bf92e2cf2a5d527e933892a` (#23 adapting PR32)
- `themedeck-media` `59ffccab09687cdf4d8600945cf5cbf058f0f43c` (#12/#48 media interruption)

## Completed (document and diff review only)

- Read project instructions (`AGENTS.md`, `PROGRESS.md`), `docs/backlog-2026-12/` coordination/baseline/local-verification docs, and full issue bodies/comments for #51, #38, #40, #23, #12, #48 (all comment sets empty) plus PR #32 body.
- Read upstream `@deck-shelves/api` v5.0.0 package sources in `T/opencode/deck-shelves-api-v5` (`src/contract.ts`, `src/client.ts`, `src/data.ts`, `src/providers.ts`, `MIGRATING.md`); all four worktrees exist at the commits above with clean `git status`.
- Reviewed full `src/deck-shelves.ts` at `79b531b` and diff of its v4/v5 test. Cross-checked against real v5 contract:
  - `apiRange` `>=3.0.0 <4.0.0 || >=4.0.0 <5.0.0 || >=5.0.0 <6.0.0` conforms to documented range syntax; Deck Shelves 3.4.x ignores it.
  - Provider id `themedeck` (no dot), all field ids prefixed `themedeck.`, scopes `game`, `uses`/`dependsOnAccount` present.
  - Filter aliases use `ifUnknown: false` (matches v4 `loaded &&` semantics); sort alias parts reference own fields; `datetime` values are ms (`date * 1000`).
  - Protocol checks: `complete` false for out-of-scope/non-requested fields; invalid entity ids yield `{known:false}`; aborted signal returns empty/incomplete.
  - Lifecycle: v5 keeps `offHost` across `deck-shelves:teardown` and relies on host re-calling `onMount`; v4 resets `offHost` and re-registers on `ready`. Matches `MIGRATING.md` lifecycle text. Not yet executed or tested against a real host.

## Not started / incomplete

- Tests/builds/typecheck for all four worktrees (including baseline `tests/assignment-dates.py` failure expectation) — NOT run.
- Source/diff review of `27901bc` (#38/#40 legacy mute precedence, live behavior), `c48335aa` (#23 parser bounds/nesting, assignment skipping), `59ffcca` (#12/#48 own-preview exclusion, user-pause, route changes, cross-origin limitations) — NOT reviewed.
- No device access used; no live verification claimed.

## Defects observed so far

- None confirmed. Potential follow-up question only (unverified): v5 `teardown` handler calls `clear()` (invoking registration offs) before the host remounts; harmless if host's post-unmount API is inert per contract, but not yet tested against host behavior.

# Resume report received by lead

Tester session `ses_d3c1b5002ffe8wTgA0TCkwP5t9` reported local checks after resume but failed to persist its final results itself. The following is attributed report evidence, not lead-observed command output:

- Shelves `79b531b`, volume `27901bc`, shortcuts `c48335a`: reported local PASS following source review, branch JS/Python scripts, builds and skipLibCheck typechecks.
- All branches retain known `assignment-dates.py:32` failure; plain typecheck retains missing `react-router` declaration.
- Media `59ffcca`: FAIL. Extracted-function reproduction of mute interruption → user pause → resume produced `paused:false, muted:true, state:null, playCalls:1`. Resume clears interruption state without unmuting; early-return paths in `playTrack` may similarly discard mute ownership.
- Media repair assigned once to original worker, with regression tests required. No live/device verification for any branch.
- Remaining limitations: actual v5 host lifecycle, Steam controller/SliderField rendering, live shortcuts discovery, and cross-origin Store media visibility.
