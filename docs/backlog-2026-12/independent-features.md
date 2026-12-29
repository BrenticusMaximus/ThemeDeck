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

# Independent local command evidence (2026-12-29, resumed; supersedes checkpoint status)

Scope: read-only checks of exact worktrees under `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/`; no device access, no source edits, no music fetched. Commands used the local symlinked compiler (`./node_modules/.bin/tsc`) and separate per-script test runs. Plain `tsc --noEmit` fails in all worktrees with preexisting `@decky/api/dist/types.d.ts(2,28) TS2307 Cannot find module 'react-router'`; `--skipLibCheck` passes. Every branch Python run has the preexisting `tests/assignment-dates.py:32` failure (`assigned_at == 200`); all other Python scripts pass. No live/device behavior claimed.

## Earlier feature commits (actual local results)

| Commit | Commands / results | Local verdict |
|---|---|---|
| shelves `79b531b` | `tsc --noEmit --skipLibCheck` exit 0; `npm run build` created dist; 7/7 JS tests exit 0 incl. `tests/deck-shelves-v5.mjs` + `deck-shelves.mjs`; Python 7/8 pass + known assignment-dates fail; dist sha256 `6ae7a7223f22f27e32453d6b26d8e947512fbcee4f37451bb268ee3c38b3da32` | PASS local (v5 upstream contract source-checked; actual v5 host lifecycle unverified) |
| volume `27901bc` (full branch `2e6e990..HEAD`) | `tsc --noEmit --skipLibCheck` exit 0; build created dist; 7/7 JS exit 0 incl. `volume-mixing.mjs`; Python 7/8 + known fail; dist sha256 `bc238cefafb8f3e3288b0bb82807255cae16462d1e9dd94e7636af09c1b7ab00` | PASS local (legacy default preserved; Multiply/Playlist priority/scope math reviewed; >100% boost excluded; backend live parity not claimed; UI rendering unverified) |
| shortcuts `c48335a` | `tsc --noEmit --skipLibCheck` exit 0; build created dist; 7/7 JS exit 0 incl. `non-steam-shortcuts.mjs`; Python 8/9 pass incl. `test_non_steam_shortcuts.py`, only known assignment-dates fail; dist sha256 `c98ae65b237113a66f2bab3f1de55e8d885ab00dde769d03a3169c57114f2183`; main.py sha256 `1e15f42301ae6bb19de3f415fa97db5fb3dc9270c0c99b75e62b13321fa5f467` | PASS local (parser bounds/nesting, unsigned IDs, discovery, launcher filters, assignment skip guards reviewed; wstring type 0x05 rejected as unsupported; no live shortcut discovery) |
| media `59ffcca` | `tsc --noEmit --skipLibCheck` exit 0; build created dist; 8/8 JS incl. new media tests; Python 7/8 + known fail; dist sha256 `dc44f85d3d0cbee0d7df389fa92de70c8bfa465c0c593a6c92853c121a6b2751` | FAIL local: reproduced mute interruption -> user pause -> resume output `{"paused":false,"muted":true,"state":null,"playCalls":1}` (state cleared without unmuting); early `playTrack` clears could also strand mute ownership. Cross-origin Store detection limitation noted. |

## Media repair `6346d37` (compare `59ffcca..6346d37`)

Worktree `themedeck-media` HEAD `6346d37268db4ca28411c1a8bc615cb00d6193d3`, clean; single repair commit. Diff adds `releaseExternalMediaInterruptionForEnding()` (unmutes when state.mode is mute, clears state) and uses it in `stopPlayback`, `toggleCardPlayback` resume, `playTrack` non-ambient replacement after initial early guards, and `stopAutoPlaybackCoordinator`; removes premature clears at `playTrack` top and `applyAutoPlaybackFromContext`; adds regression assertions for mute -> user pause -> resume and `playTrack` early-return paths.

Commands in `themedeck-media`:
- `./node_modules/.bin/tsc --noEmit --skipLibCheck` -> exit 0. Plain `./node_modules/.bin/tsc --noEmit` -> preexisting `react-router` TS2307 only.
- `npm run build` -> exit 0, `created dist`; sha256: `dist/index.js` `7e5133746ed2bf11f1e35d8302ab31aec8534222dcc4bd8d84d37b0c3cf06b26`, `main.py` `104da7f1bbcc38be9381d1766ee00f6460ba2787359b969cbc0586d96882f584`, `package.json` `de50cc1d920824bb40b916e413a98a3f06f6e869e780d542cc6feb5dc2a49791`, `plugin.json` `d873ce70a70f3506cff4191067fbd8e09887bebf5fddbb596d12598190614669`.
- Each `tests/*.mjs` separately -> 8/8 exit 0, including `tests/media-interruption.mjs` and `tests/media-interruption-integration.mjs` (default off, pause position restore, store/global scope, mute mode, explicit user pause, stopped/changed/user-paused protection, mode changes, cleanup, failed-auto/suspend early guards).
- Each `tests/*.py` separately -> 7/8 exit 0; only `tests/assignment-dates.py` exit 1 at line 32 (baseline).
- Independent extracted-function recheck (read-only node stdin harness, same extraction style): mute -> toggle pause -> toggle resume yielded `paused:false, muted:false, state:null, playCalls:1`; later audible(false) did not play again. Passed.
- Source review: user pause while muted followed by media end still unmutes and leaves paused (existing test passes); early guards before release (failed auto path, manual suspend, in-flight signature, desktop/block) retain active state/mute; non-ambient replacement releases only after initial guards; `stopPlayback`/coordinator stop release mute ownership. Residual edge risk (not reproduced): `playTrack` releases before awaited `resolveAudioUrl` and the later `shouldBlockRunningPlayback` re-check, so a superseding/blocked call during that await could clear/unmute without replacing playback. Cross-origin Store media remains inaccessible/unverified.

**Verdict: PASS local for `6346d37`** on the repaired local behavior; earlier `59ffcca` FAIL is superseded. Live UI/Store behavior not verified.

## Picker `0427ea4`

Worktree `themedeck-folder` HEAD `0427ea4aba6a2e57f599988fc7b860867c9caeda`, clean. New `src/downloaded-music-picker.tsx` (74 lines), wired in `src/index.tsx` as `<DownloadedMusicPicker Button={ControllerButton} onSelect={saveFromPath} onCancel={navigateBack} />` inside the Local files panel; README updated.

Commands in `themedeck-folder`:
- `./node_modules/.bin/tsc --noEmit --skipLibCheck` -> exit 0. Plain `./node_modules/.bin/tsc --noEmit` -> preexisting `react-router` TS2307 only.
- `npm run build` -> exit 0, `created dist`; sha256 `dist/index.js` `0c47ed746d1a937860e863821998a4dee3e5e33633f72605e5cf3de1b8f6a02b`; `main.py` `104da7f1bbcc38be9381d1766ee00f6460ba2787359b969cbc0586d96882f584`; `package.json` `de50cc1d920824bb40b916e413a98a3f06f6e869e780d542cc6feb5dc2a49791`; `plugin.json` `d873ce70a70f3506cff4191067fbd8e09887bebf5fddbb596d12598190614669`.
- Each branch `tests/*.mjs` separately -> 8/8 exit 0, including `tests/downloaded-music-picker.mjs` and `tests/local-browser-preferences.mjs`. No new Python tests for this frontend-only commit.

Source review verified:
- Storage single-flight and lifecycle guards: `refreshing`/`selecting` refs prevent concurrent refresh/selection; `mounted` ref set false on unmount stops late `setFiles`/`setError`/`setBusy`; `select` checks `!mounted || selecting || refreshing`; buttons disable while busy/loading. In-flight backend promises are not aborted on unmount (refs just ignore their results; parent `saveFromPath` may still finish/toast) — matches existing component behavior.
- Choices filter to `category === "downloads"` with audio extensions `mp3|wav|ogg|flac|m4a|aac` (same set as frontend) and sorts by name/id without mutating input; pagination slices `limit` (20, +20 via Show more); duplicate names always display `file.id` (README says duplicates show storage ID — UI shows it for all, minor copy mismatch).
- Error handling: `getStorage` rejection or malformed result caught, fallback via `getErrorMessage`, inline `role="alert"`; `onSelect` rejection also caught and shown inline. With current `onSelect={saveFromPath}`, note `saveFromPath` itself catches backend failures and shows a toast (does not rethrow), so picker inline error mainly covers non-`saveFromPath`/listing failures.
- Wiring: `saveFromPath` exists in `ChangeTheme`, appends via `assignGlobalTrack`/`assignStoreTrack`/`assignTrack` for scope (keeps existing songs), dispatches `TRACKS_UPDATED_EVENT`, reloads track, handles errors; `appId` for game/global/store is truthy. Backend `get_song_storage` returns `{files:[{id,name,path,category,...}]}` and does not download anything.

**Verdict: PASS local for `0427ea4`** on picker filtering, guards, error handling, and `saveFromPath` wiring. No live controller/UI or real downloaded-file assignment tested; no music fetched.
