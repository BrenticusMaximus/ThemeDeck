# ThemeDeck handoff — 2026-12-30

## Compact hover Now Playing — local feature

- Owner confirmed first compact card works; remote installed hash verified as `74ce3818…` / version `4.3.1-hover.1`. Requested top placement, colored outline, equalizer, and scrolling title.
- Prepared and uploaded `4.3.1-hover.2`, build `2026-12-30-123337-EST`: top inset 4px, 2px Steam-blue border, existing audio-reactive visualizer, existing title marquee (3s initial delay, keyed by title). Build, skipLibCheck typecheck, hover regression script, and diff check pass.
- New stage `/home/deck/homebrew/ThemeDeck-staging-hover-4.3.1-hover.2` contains frontend/package, fresh preference export, and `install-hover-test-2.sh`. Remote hashes match local: frontend `affd42fefe4e7eb34dbd97baa68932a6e61de39fb3533930270820408b91297f`, package `4ac6a84a451d8ee39a37dc269068bb7c8564b46fda97b1bdd3683fb005c2e0c5`; installer syntax verified. Installer adds progress messages and preserves plugin/settings/data/logs/preferences before installing. Await owner interactive sudo command; hover.2 not installed or visually verified yet.

- Branch `feat/compact-hover-now-playing` in `/Users/brentbilis/.local/share/opencode/worktree/4636fd/eager-rocket`, based on released `v4.3.0` (`2c64b1e`). Read the main project PROGRESS.md for the current release/device history; the historical sections below predate that release.
- `src/index.tsx`: hover watcher retains the selected capsule/artwork element; hover Now Playing renders a non-interactive two-line status/title strip inside its bottom edge via a portal into the tile's document. Animation-frame geometry tracking follows scrolling/focus transforms, and hides the strip for disconnected/offscreen/mismatched tiles or disallowed routes/settings. Cleanup cancels tracking and releases the tile. Full game-page and ambient/Store cards retain their existing layout/settings.
- README documents compact hover behavior. Existing hover regression mocks now cover anchor selection, route clearing, and teardown.
- Verified: `npm run build`, local `node_modules/.bin/tsc --noEmit --skipLibCheck`, all 19 JS test scripts (run individually), and `git diff --check` pass. Dependencies use an ignored symlink to main project's node_modules. No backend changes or Python checks.
- Pending: live visual/controller verification on Home and Library (poster geometry, scrolling, mouse/controller switching, game-page transitions). Ask owner for current Deck address before device work. No deployment, release, push, or PR performed.
- Owner requested deployment and confirmed `192.168.0.249`. Direct SSH and `~/.ssh/themedeck-control` both failed authentication (publickey/password); no remote changes. Prepared version `4.3.1-hover.1`, build `2026-12-30-122628-EST`; stamp/build/local skipLibCheck typecheck and release sync passed. Payload at `release/ThemeDeck/`. Await owner-created authenticated SSH control connection, then back up installed ThemeDeck/settings/preferences, verify payload/baseline, install and restart Decky with authorized interactive sudo.
- SSH/CEF reconnected by owner. Confirmed installed v4.3.0 frontend `d7c8fe0c…`, backend `54858a89…`, 16GiB free; sudo requires interactive password. Uploaded frontend/package/installer to `/home/deck/homebrew/ThemeDeck-staging-hover-4.3.1-hover.1`, with exported ThemeDeck-only SharedJSContext preferences (`preferences.json`, private staging directory). Verified remote payload hashes: frontend `74ce3818bf92593af7620f034a9b0583251884315ab6e688ea934f2bd736f583`, package `678d5ea7ff439746b40d535d390934e47d97cf1c2031b52292b20c946cf8ccde`; installer passes `bash -n`. Installer checks baseline/payload/free space, archives plugin and settings/data/logs plus preferences outside plugin discovery, verifies archives/checksums, installs only frontend/package as root:root 644, restarts loader. Await owner running `ssh -t -S ~/.ssh/themedeck-control deck@192.168.0.249 'bash /home/deck/homebrew/ThemeDeck-staging-hover-4.3.1-hover.1/install-hover-test.sh'`. Not installed yet; verify installed hashes/build/backup after confirmation. Tunnel retained for installation follow-up.

Read `AGENTS.md` for project conventions, remote access, and release instructions.

## Feature branch: non-Steam shortcuts (issue #23, PR #32)

- Branch `feat/non-steam-library-discovery` from `2e6e990` adapts capsali's PR #32 onto the v4.2.1 baseline without bumping the version or restoring older docs.
- Backend reads `userdata/*/config/shortcuts.vdf` from Linux and Windows Steam roots via `_get_steam_roots`, parses binary VDF with bounds and nesting limits, maps signed IDs to unsigned non-Steam IDs, cleans search names, and marks launcher/app shortcuts.
- Frontend adds opt-in `Include non-Steam shortcuts` and `Skip launcher and app shortcuts` toggles (both on by default), merges eligible shortcuts into library/auto-assign, and preserves the existing assignment skip guards.
- Tests: `tests/test_non_steam_shortcuts.py` covers parsing, malformed/truncated bounds, nesting, discovery, Linux/Windows roots, and callable output; `tests/non-steam-shortcuts.mjs` covers frontend defaults, persistence, filtering, search names, skip guards, and UI wiring with mocks only (no music fetched).
- Verified locally: `npm run build` passed; `tsc --noEmit --skipLibCheck` passed (plain `tsc --noEmit` hits the preexisting missing `react-router` type in `@decky/api`, also present on main); all JS tests passed; Python tests passed except the preexisting `tests/assignment-dates.py` failure documented above.
- Outstanding: live Deck shortcut discovery and real auto-download behavior were not tested on a device; no device deployment or GitHub push was done.

## Released and verified

- [v4.2.1](https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.2.1) is the latest stable release. `main` and tag `v4.2.1` were pushed at `2032e13`. Install asset and local repo-root archive: `ThemeDeck-v4.2.1.zip`. Previous v4.2.0 added assigned-song ZIP backups.
- [Issue #47](https://github.com/BrenticusMaximus/ThemeDeck/issues/47) was closed as completed with on-device verification. Library Start was missing the action even though ThemeDeck’s wrapped class was present: the instance renderer was rebound and became read-only. Steam’s `additionalActions` slot worked but put the action too high. The shipped fix in `src/index.tsx` uses `BuildManageSubmenu` for placement and keeps the older-client fallback.
- On the owner’s Deck, verified **Choose ThemeDeck music...** directly below **Manage** and above **Properties...** in Home Start, Library Start, and game-page gear menus. During testing the Library action opened the correct game’s music settings. Deck Shelves could still insert its own actions before Properties.
- Release build and ZIP integrity passed. All JS tests and all Python scripts except the preexisting `tests/assignment-dates.py` failure passed. That script expected `plugin._tracks['2']['assigned_at'] == 200`.

## Device and working state

- Ask the owner for the Deck’s current LAN address. SSH password authentication worked. The test used an SSH control connection for repeated SSH/SCP commands and a loopback tunnel on local port 18047 for CEF.
- The installed manifest reported **4.1.0** before testing. Only the updated menu function was deployed in the installed `dist/index.js`, preserving the rest of that build. The full v4.2.1 release ZIP was published, not installed on the Deck. Original frontend backup for this test: `/var/tmp/themedeck-pre-47.js` on Deck. Older backups: `/home/deck/homebrew/ThemeDeck-backup-4.0.1-hover` and installed `dist/index.js.pre-hoverfix`.
- `README.md` is a detailed user guide organized by task, with the original screenshot, installation and upgrade steps, settings, storage, backups, and troubleshooting. It links to GitHub Releases for downloads and dated updates. `AGENTS.md` and `PROGRESS.md` are maintained on `main` starting after release commit `2032e13`.

## Outstanding

- No remaining work requested for #47. If testing a full install or upgrade later, use the release ZIP and verify the installed manifest separately from frontend behavior.
- Investigate the assignment-date test independently. A previous handoff also noted missing hover detection in Deck Shelves `ds-card` rows; this was not retested in the #47 session. Do not confuse shelf-row hover detection with the verified context-menu integration.

## 2026-12-29 — external media interruption (issues #12/#48)

- Added opt-in `Pause or mute music for other media` (`themedeck:mediaInterruptionMode`: `off` default, `pause`, or `mute`). It interrupts only global/ambient and Store tracks when audible `audio`/`video` plays in Steam documents ThemeDeck can access.
- New `src/media-interruption.ts` observes accessible same-origin documents (including same-origin iframes), media events, mutation observers, and a bounded 400 ms fallback poll. Ignores ThemeDeck’s own shared/preview audio and paused, ended, muted, or zero-volume media. Cross-origin document access failures are skipped.
- Pause mode preserves `currentTime` and restores the same unchanged track; stopped, changed/removed playlist selections, current-track changes, and user-paused tracks are not restarted. Mute mode unmutes without forcing playback after a user pause.
- Added `tests/media-interruption.mjs` and `tests/media-interruption-integration.mjs`; updated `README.md` with scope and cross-origin limitations.
- Verification in this worktree: `./node_modules/.bin/tsc --noEmit --skipLibCheck` passed (plain `--noEmit` hits preexisting missing `react-router` type in `@decky/api`); `npm run build` passed; all `tests/*.mjs` passed; all `tests/*.py` passed except preexisting `tests/assignment-dates.py` (`assigned_at == 200`).
- No device/live verification performed. Cross-origin Store webview/iframe content may be unreadable and is explicitly documented as a limitation.
- Current status: branch `feat/ambient-media-interruption` is unmerged. Initial feature commit `59ffcca`; a follow-up repair fixes stale mute ownership on explicit card resume and early-return paths in `playTrack`/`applyAutoPlaybackFromContext`. Regression tests added for mute interruption → user pause → user resume and `playTrack` early returns.
