# ThemeDeck handoff — 2026-12-30

## ThemeDeck v4.5.0 stable released — 2026-12-31

- Owner approved publishing. Release commit `0fcfb22` on **feat/backup-restore-settings**, tag `v4.5.0`; `main` fast-forwarded from `94eb743` to `0fcfb22` and branch/tag/main pushed. Package **4.5.0**, build `2026-12-31-132730-EST`. Published Latest stable non-prerelease: https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.5.0. Release ZIP `release/ThemeDeck-v4.5.0.zip` and root copy: 2,556,635 bytes, SHA-256 `845e6b55aff5e191de02ac0725ee1ab1401d7872a840789c2c0d0b674996d9e2`; GitHub asset digest matches; ZIP integrity passed and includes README assets.
- Release checks: build, skipLibCheck typecheck, **21/21 JS** tests, **15/16 Python** (only known `assignment-dates.py:32` baseline failure), diff check, sync-release passed (`sync-release.mjs` now includes `assets/`).
- Added current Deck screenshots: `assets/themedeck-game-page-now-playing.png` (Balatro game page at 1:26 PM showing Now Playing card; marquee paused at start only for screenshot then resumed) in README Now Playing section, and `assets/themedeck-settings.png` (expanded settings Playback page with all six categories at 1:27 PM) in Settings navigation section. Existing hover and chooser screenshots preserved.
- Installed Deck at publish time was v4.4.0 updater build `0bfe048`; live one-click update verification from that installed 4.4.0 build to published 4.5.0 still pending at this checkpoint (update banner cache TTL 5 min; see next section updates if performed).

## Automatic restore and one-click updater feature/install history — 2026-12-31

- Implemented on branch **feat/backup-restore-settings**: automatic restore in `main.py`/`src/song-storage.tsx`; GitHub release check and one-click updater in `main.py`/`src/plugin-updates.tsx`, with `PluginUpdateBanner` at the top of both QuickSettings and full settings Content. Feature commit `1253c97`, CA-bundle fix commit `0bfe048`; installed test build was 4.4.0 build `2026-12-31-132204-EST`.
- Restore: validates backup filename under `~/Music/ThemeDeck-backups`, ZIP paths/sizes/symlinks, manifest v1, supported audio, copies audio into `downloads/restored/<timestamp>-<token>/`, restores playlist order/playback settings, deduplicates shared files, skips unavailable audio with warnings, replaces current assignments, saves `tracks-before-restore.json`, holds storage lock, cleans extracted files/restores memory on failure. UI lists backups and confirms before restore.
- Updater: checks fixed GitHub latest stable release API, compares semantic versions, shows update alert + one-click button when newer, verifies release asset SHA-256, validates ZIP paths/plugin identity/version/syntax, backs up plugin under `ThemeDeck-install-backups/auto-update-*`, atomically replaces staged files with rollback, schedules `plugin_loader` restart via `systemd-run` (root backend). Initial live check failed TLS due missing CA bundle; fixed `_plugin_https_context` to use system CA file; verified staged backend reaches GitHub and live check writes no failure.
- Tests added: `tests/song-restore.py`, `tests/plugin-updater.py`, `tests/plugin-update-ui.mjs`; updated song-storage UI and settings navigation tests. Build, skipLibCheck typecheck, **all JS tests**, and **all Python tests except known `tests/assignment-dates.py:32`** passed after latest changes.
- Installed via owner sudo on Deck (`192.168.0.249`): frontend SHA-256 `21f9ffefae1edb95f3fa7a418a0b1833b01fd5f45d7d10d5fba20ce288f842bb`, main.py `98e1f752976ae5f90cacf0f0866b8870da78d14bf9a0d4ead3bf985a69d5cd94`, package `3e93dddaf4…`; plugin_loader active. Latest backup `/home/deck/homebrew/ThemeDeck-install-backups/ca-fix-20261231-132229`; prior restore-updater backup `restore-updater-20261231-132014`; checksums verified.
- Live verified: quick/full settings render; no update banner because 4.4.0 is latest (update check succeeded without new warning); Backup & restore lists a temporary valid test ZIP, shows metadata and confirmation dialog, then dummy was removed and list refreshed to none; settings JSON checksums and all ThemeDeck preferences unchanged. No real restore or actual update executed on personal data. Deck left on Backup & restore page.
- Published as stable v4.5.0 above. Auto-update restart scheduling was unit-tested with mocks; live one-click update from installed 4.4.0 to published 4.5.0 to be completed after release. No PR or issue closures.

## ThemeDeck v4.4.0 stable released — 2026-12-31

- Owner tested the settings reorganization, approved it, and requested a normal stable release without test/prerelease labeling. Release commit `3e790bd` on **feat/settings-navigation**, tag `v4.4.0`; fast-forwarded `main` from `f1256f2` to `3e790bd` and pushed branch, tag, and main. No PR or issue closures.
- Stable package **4.4.0**, build `2026-12-31-123938-EST`. Published Latest stable: https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.4.0. GitHub API confirms non-prerelease and asset `ThemeDeck-v4.4.0.zip` 691,960 bytes, digest SHA-256 `768ac9bc70cc770d7c0c910ea7078e4501c323cd990917bce9083108aa834bd8`; local `release/ThemeDeck-v4.4.0.zip` matches. ZIP validated. Stable includes package version `4.4.0`, updated README highlight/heading, CHANGELOG stable entry, AGENTS stable note.
- Removed superseded prerelease `v4.4.0-settings.1` and its remote tag, and retitled docs as stable. Historical commit `48be9a0`/old releases may remain in local git history only. No test/prerelease wording remains in current README/CHANGELOG/package.
- Stable release checks: `npm run stamp`, build, local skipLibCheck typecheck, **20/20 JS**, **13/14 Python** (known `tests/assignment-dates.py:32` baseline failure), diff check, sync-release and ZIP integrity passed.
- Installed Deck still reports **4.4.0-settings.1**, build `2026-12-31-114932-EST`, installed frontend `e55622e8…`, package `00b3e9e9…`, plugin_loader active. Stable 4.4.0 has identical settings behavior; new stable frontend SHA-256 `bdaf0f8d850c774df808c2c2d7acdfea6de669a5003790d8832312b828760c65`, package `3e93dddaf24f64809bfd3adb068ce6411c60518ed14aee34179e0cbd3b9ee7d3`. No stable install performed (not requested); installed Deck remains owner-tested test version.
- QuickSettings provides master volume first, autoplay/hover toggles, ambient/Store toggles and chooser links, Open Settings. `/themedeck/settings` uses `src/settings-layout.tsx` with Playback, Appearance, Volume, Music & storage, Support & about. Native Decky DropdownItem replaces all `(x)` selectors; shared playlist chooser replaces duplicated ambient/Store editors. Bulk scope dropdown + Start, conditional Stop, stop-on-unmount; More info hides advanced explanations. Added `tests/settings-navigation.mjs`; updated start-skip regression, README, CHANGELOG.
- Owner ran staged installer successfully; backup **/home/deck/homebrew/ThemeDeck-install-backups/settings1-20261231-123032** holds working hover.2 plugin, settings/data/logs and ThemeDeck preferences. Archive/checksum manifests independently reverified. Settings JSON checksums and all ThemeDeck browser preferences matched preinstall after inspection.
- Live verified earlier on installed test build: quick panel opens settings; all five categories render, no horizontal overflow; card-anchor dropdown opens/cancels; keyboard/controller-style navigation selects Appearance and enters Card anchor. Owner confirmed the settings experience is good; no preference changes made during inspection. Screenshots `ThemeDeck-settings-quick-test.png`, `ThemeDeck-settings-playback-test.png`; Deck left on Playback page.
- Staging `/home/deck/homebrew/ThemeDeck-staging-4.4.0-settings.1` and local temp stage remain historical artifacts; backup preserved. Optional follow-up only if requested: deploy stable 4.4.0 frontend/package to match the GitHub Latest version (settings behavior is identical).

## README Ko-fi placement — 2026-12-31

- Moved the Ko-fi link from the bottom of the GitHub README to directly below the intro in commit `f777706` on `main`. Owner then supplied the Widget_2 script and requested centered placement; updated to a centered static button with the script's exact text **Tip me on Ko-fi!**, `#72a4f2` background, white text, Ko-fi logo, and link `https://ko-fi.com/U6U516PSAI`. GitHub Markdown strips script overlays, so the static equivalent is required. Owner then compared with the Ko-fi button preview; replaced the Shields badge with a local 2x PNG asset `assets/ko-fi-tip-button.png` (174×40 CSS, Quicksand Bold 14px, 7px rounded corners and 1px shadow per Widget_2.js, official cup-border icon, white label, #72a4f2) to match the preview. No plugin UI or release version changes.

## Unreleased settings split — Backup & restore — installed 2026-12-31

- Branch **feat/backup-restore-settings** based on `94eb743`; feature commit `b4575dc`, stamped build commit `af02288` (build `2026-12-31-130928-EST`, package `4.4.0`). Not published as a release yet. Renamed **Music & storage** category to **Music & library** and added **Backup & restore** immediately underneath it, before Support & about.
- Extracted `SongBackup` from `song-storage.tsx`: dedicated category renders backup guidance and **Back up all assigned songs**; song-storage page/chooser now focuses on cleanup with button label **Manage downloaded songs and preview cache** and no backup control. Existing backend `backup_songs` unchanged. Restore has no automated implementation; UI/README explicitly explain manual extract-and-reassign recovery (avoid claiming automatic restore).
- README highlight, settings table, Song storage and backup paths updated; CHANGELOG Unreleased entry. Tests: build, skipLibCheck typecheck, **20/20 JS** and **13/14 Python** passed (known assignment-dates baseline failure); settings-navigation and song-storage UI tests updated.
- Latest build installed on Deck `192.168.0.249` with owner-run sudo installer at stage `/home/deck/homebrew/ThemeDeck-staging-backup-restore-af02288`. Installed frontend SHA-256 `7eab12892e8af63bec3f34be1969881e5cf872d08a774002134237c85facd35d`, package `3e93dddaf24f64809bfd3adb068ce6411c60518ed14aee34179e0cbd3b9ee7d3`, backend unchanged `54858a89…`; plugin_loader active. Backup `/home/deck/homebrew/ThemeDeck-install-backups/backup-restore-20261231-131103` verified; `${backup}/settings-before.sha256` and ThemeDeck preferences unchanged after install/inspection.
- Live verified: settings sidebar shows Playback, Appearance, Volume, Music & library, Backup & restore, Support & about in order; Music & library shows cleanup link and auto-assign with no backup button; Backup & restore page displays guidance and backup button; no preferences changed. Deck left on Backup & restore page; screenshot `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/backup-restore-page.png`. Next owner decision: publish new version if desired.

## README current Steam Deck screenshot — 2026-12-31

- Captured current Deck Home screen via owner-authorised CEF tunnel (`192.168.0.249`, `/routes/library/home`) at 12:48 PM: `assets/themedeck-hover-now-playing.png` (1281×801 PNG, 981 KiB), showing the compact Now Playing strip over the selected Road Rash tile (`Rusty Cage`). Added centered near top of README beneath the Ko-fi button; relocated the previous YouTube chooser screenshot to the **Assign music to a game** section so both are preserved. No device state changed and no release version bump needed (README/assets only).

## Current local baseline — 2026-12-31

- Full live settings capture completed after owner restored SSH/CEF. Opened ThemeDeck in QuickAccess, captured 16 overlapping/contiguous scroll segments and stitched actual pixels into `ThemeDeck-settings-full-2026-12-31.png` (450 × 7756). Displayed image in OpenCode. Actual content height ~5096 CSS px, about 12 panel viewports. Current conditional visibility preserved (hover music off, game-page card positioning visible); no settings changed. Scroll position restored and QAM toggle sent to close afterward. Live panel confirms hover.2 build stamp `2026-12-30-123337-EST`. Capture helper/raw images/manifest in `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/themedeck-settings-capture` (helper sibling `themedeck-capture.mjs`). Proposed organization remains discussion only; no UI implementation.

- Owner requested a full screenshot of the plugin landing/settings panel to review consolidation and asked about a full-page settings area. Source inspection shows diagnostics at the top, playback/appearance/media controls, downloader/storage/bulk tools, ambient/Store track editors, and volume controls in one long panel. Existing full-page ThemeDeck routes make a separate settings route feasible. No UI changes made. Live screenshot blocked: localhost CEF tunnel `18047` unavailable and SSH authentication denied; await owner reconnecting SSH with CEF forwarding, then capture/stitch the entire actual panel.

- Owner identifies **4.3.1-hover.2** as the good working version and requested leaving the old tracker branch. Main project directory now uses **main**, fast-forwarded to `f1256f2` (matching origin/main), with stable **4.3.1**, build `2026-12-30-123831-EST`.
- Compared hover implementation commit `9ba95eb` with tag `v4.3.1`: src/package.json/main.py differ only in `src/build-info.ts`. Stable 4.3.1 preserves the owner's working hover.2 implementation.
- Rebuilt main-directory `dist/`; `npm run build`, local `tsc --noEmit --skipLibCheck`, and `node tests/hover-playback.mjs` passed. Built frontend, backend, and package bytes match the published v4.3.1 ZIP. Frontend SHA-256 `d51b5e164eacab034fa268484b059797fc7f36806f9f9d52536c744435f23937`.
- GitHub latest API and release archive digest were verified this session: v4.3.1, ZIP SHA-256 `cdb368430c7e7f8e2818e01ae7c5f9ea7f578433471e149058ce9d9ef14e9ce9`. Archive remains in `/Users/brentbilis/.local/share/opencode/worktree/4636fd/eager-rocket/release/ThemeDeck-v4.3.1.zip`.
- Owner confirmed Deck `192.168.0.249`; fresh read-only SSH failed authentication. Last verified install remains 4.3.1-hover.2 as recorded below; owner now confirms it works. No device changes performed.
- Prior inspection-only handoff preserved in git stash named `Version inspection handoff before switching to current main`; relevant findings incorporated here. Historical tracker branch and unrelated untracked files preserved. Existing release staging directories/older ZIPs are historical artifacts, not the rebuilt current dist.

## v4.3.1 released (owner authorized)

- Integrated current origin/main documentation (`7834ae5`) without losing the owner-confirmed Deck Shelves hover support note. Feature commit `9ba95eb`, integration `27dd1be`; release branch `feat/compact-hover-now-playing`.
- Stable package `4.3.1`, build `2026-12-30-123831-EST`. Build, skipLibCheck typecheck, all 19 JS scripts, 13/14 Python scripts, diff check, and ZIP integrity pass. Only known baseline `tests/assignment-dates.py:32` fails.
- ZIP `release/ThemeDeck-v4.3.1.zip`, SHA-256 `cdb368430c7e7f8e2818e01ae7c5f9ea7f578433471e149058ce9d9ef14e9ce9`.
- Deck read-only verification confirms hover.2 frontend `affd42fe…` installed and plugin_loader active. Initial compact overlay was owner-tested; final top/border/equalizer/marquee visual behavior has not been independently verified. Stable build changes version/build stamp from hover.2; no stable device install performed.
- Published Latest stable: https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.3.1. Release commit `7411936`, tag `v4.3.1`, main and feature branch pushed. GitHub latest API confirms non-prerelease and attached `ThemeDeck-v4.3.1.zip` (694,011 bytes), with matching SHA-256 digest. No issues or PRs closed.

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

Read `AGENTS.md` and this file first. Owner resumed work on 2026-12-30 with Deck address `192.168.0.249`; #43 remains intentionally untouched.

## Released v4.3.0 (2026-12-30)

- Documentation follow-up: owner confirmed hover music works on Deck Shelves game tiles in v4.3.0 when **Play music when hovering over a game** is enabled. This supersedes the README's earlier exclusion of Deck Shelves rows; verification is owner-reported, not a new agent device test. Added a prominent README callout and release-note highlight with setup instructions. Documentation-only change; release binary/tag unchanged.

- Release commit `2c64b1e` ("Release ThemeDeck v4.3.0 with backlog fixes and features") bumped package to `4.3.0`, updated README/CHANGELOG, stamped build `2026-12-30-112758-EST`, and was pushed to `main` and `integration/backlog-2026-12`.
- Tag `v4.3.0` pushed; GitHub release published as Latest: https://github.com/BrenticusMaximus/ThemeDeck/releases/tag/v4.3.0 with asset `ThemeDeck-v4.3.0.zip` (691,429 bytes, SHA-256 `984e44f69fe2701aa152ba35ae331ba0ee0ff68bb8c6a69f6761628faf2e4292`).
- Local release build: `npm run build`, `./node_modules/.bin/tsc --noEmit --skipLibCheck`, **19/19 JS** test scripts, and **13/14 Python** test scripts passed; only the known baseline `tests/assignment-dates.py:32` failure remains. `release/ThemeDeck-v4.3.0.zip` validated with `unzip -tq`; copy saved at repo root as `ThemeDeck-v4.3.0.zip`.
- Draft PRs #52–#63 remain open/draft; no PRs were merged/closed and no issues were closed. `#43` label stays **Choose ThemeDeck music...**. Future GitHub comments should use first-person casual voice ("I", not "we").

## Steam Deck live state and verification (2026-12-30, `192.168.0.249`)

- Installed exact v4.3.0 payload via staging installer `/home/deck/homebrew/ThemeDeck-staging-2026-12-30-v4.3.0` after verifying payload/helper/baseline/installed hashes. Installed hashes: `package.json 381d6e9d…`, `dist/index.js d7c8fe0c…`, `main.py 54858a89…`; `plugin_loader` active; preinstall backup `/home/deck/homebrew/ThemeDeck-install-backups/ThemeDeck-plugin-preinstall-20261230-112900.tar.gz`. Baseline backup `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline` intact.
- After all tests the Deck was returned to Home `/routes/library/home` with Quick Access closed. Settings combined hash `ba4f4d63597b6c6b24fa3b3d4b3eb66767b0da34bd2b843273e69569b77e79fa` and prefs hash `12045a0a78cc8b544602f4a50976200f3b32c6222de7504e298ddec71f62b12f` match baseline. Test-only Navidrome mock server/settings/download, temporary track assignment, media element, and prefs changes were cleaned up; no credentials are stored in docs.
- Live CEF verification on the installed build:
  - ThemeDeck 4.3.0 panel renders (build `2026-12-30 11:27:58 EST`); shows non-Steam discovery (213 library games incl. 12 non-Steam), volume modes/scope levels, media interruption, launch/background controls, error-log diagnostics.
  - Global music chooser opened: assigned song, **Loop points** editor (Loop section, song length 436.25s), **Reuse downloaded music** picker, Navidrome library/settings UI, and local browser remembering `themedeck:lastLocalMusicDirectory=/home/deck` (key removed during baseline restore). `Done` returned Home.
  - Deck Shelves v5 host (`version:5`, `contractVersion:5.0.0`): ThemeDeck data provider `themedeck` and shelf sources `themedeck.with-music`, `themedeck.without-music`, `themedeck.recent-music` registered live.
  - Volume mode click persisted `themedeck:volumeMode=multiply` (then restored).
  - Store→Home routing: Store `/routes/steamweb` logged `storeSignal:true`; Home `/routes/library/home` logged `storeSignal:false`.
  - Media interruption live: external audio paused global ambient with `media_interruption_started` (`mode:pause`) and removing it resumed at saved `7.684697s` with `media_interruption_restored` (1% master test, restored).
  - Navidrome live against temporary local mock Subsonic server: configure/save, token-auth ping, search3, download, cache hit, `navidrome.json` mode 600, password absent from ThemeDeck log, clear settings; all cleanup verified.
  - Log spam: ThemeDeck's own log has no `ValueError` errors and its bundle only probes `SharedJSContext`; remaining plugin_loader `ValueError` traffic correlates with another installed plugin (`FriendsBar`, which still probes the old eight tab names) and is outside ThemeDeck scope.
- GitHub comments posted (casual first-person): #15 https://github.com/BrenticusMaximus/ThemeDeck/issues/15#issuecomment-8227787289, #19 https://github.com/BrenticusMaximus/ThemeDeck/issues/19#issuecomment-8227787646, #21 https://github.com/BrenticusMaximus/ThemeDeck/issues/21#issuecomment-8227787978, #48 https://github.com/BrenticusMaximus/ThemeDeck/issues/48#issuecomment-8227788249, #50 https://github.com/BrenticusMaximus/ThemeDeck/issues/50#issuecomment-8227788598, #51 https://github.com/BrenticusMaximus/ThemeDeck/issues/51#issuecomment-8227788902.

## Remaining limits / next steps

- #48: Store content lives in separate cross-origin CEF target; accessible media interruption works, Store video observation remains a documented architecture blocker. #12 shares that limit.
- #15: Navidrome was live-tested against a mock server only; real server/library and generic yt-dlp site coverage still need reporter testing. #51: v5 registration verified live, full shelf-editing UX not independently live-tested.
- #19/#21: launch-stop and duplicate-assignment guards implemented/unit-tested; reporter still needs to confirm against v4.3.0 with exported logs if symptoms persist.
- All other open issues are covered in v4.3.0 except #43 (deliberately unchanged). No issue closures or PR merges without owner approval; follow up on reporter responses and decide PR disposition.
- Worktree release artifacts live under `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/themedeck-integration` (branch `integration/backlog-2026-12`); temp worktrees were reclaimed by OS earlier, branches remain in Git. Untracked archives/media/tools in the main directory remain untouched.

## Historical checkpoint — 2026-12-29 (superseded by v4.3.0 release above)

- **Owner decision #43:** keep **Choose ThemeDeck music...** (identifies plugin). Reverted `7f949e6` on menu-label branch (`95545fa`) and integration branch (`224f4aa`); PR #54 commented not to merge; #43 remains open for owner disposition. `AGENTS.md`/README/source label restored to original. Device-verifier built/verified `224f4aa` locally and prepared local stage `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/ThemeDeck-staging-2026-12-29-224f4aa-local`; **remote restage blocked: Deck unreachable** (socket missing, SSH/ping timeout, CEF refused). Prior `7f49891` install status unverified. Wake Deck/recreate tunnel then retry staging; do not use old `7f49891` command.
- **#48 confirmed architecture blocker:** device-verifier read-only probe at Store `/steamweb` found SharedJSContext/main/focused documents have zero `audio/video`, zero `webview/iframe/embed/object`; focused `m_StoreBrowser` is native with no accessible `document`; Store content lives in separate cross-origin CEF target `Welcome to Steam` (`https://store.steampowered.com/`). Current media-interruption cannot observe Store video under this isolation; document as genuine blocker (not merely unverified). Returned Home; settings untouched. Evidence `docs/backlog-2026-12/full-candidate-device.md`.
- Device-verifier staged pre-repair integration `bd17b6c` at `/home/deck/homebrew/ThemeDeck-staging-2026-12-29-bd17b6c`, independent rebuild/tests matched; installer not executed. Stage/script will need refresh after Navidrome redaction repair and final integration commit. Baseline backup/settings/preferences hashes re-verified, ~16GiB free, installed plugin unchanged. Exact owner install command is in `full-candidate-device.md`; do not use old stage after newer candidate exists.



- Owner resumed again and recreated SSH control socket (`Master running pid60503`, CEF targets available). Direct lead check confirms installed still baseline 4.1.0 frontend `4d979a55…66e0`, `main.py a2f82898…5942`, loader active, baseline backup and old dbca2be stage present; no device writes yet.
- Navidrome completed locally in `themedeck-navidrome`: backend **`61ad24e`** (`main.py`, `tests/navidrome.py`) and frontend **`2536a94`** (`src/navidrome.tsx`, `src/index.tsx`, `tests/navidrome-ui.mjs`, README). Worker reports build/typecheck/all scripts pass (known assignment-dates failure only); no live server. Cherried both into `themedeck-integration`; conflict resolution kept loop/picker/Navidrome imports, fields, and UI; integration at **`bd17b6c`**, full integration build, skipLibCheck typecheck, 20/20 JS scripts and 13/14 Python scripts passed (only known assignment-dates failure). Independent backend tester `ses_d3c1b5002ffe8wTgA0TCkwP5t9` found FAIL redaction defects in `61ad24e` (`docs/backlog-2026-12/navidrome-backend-verification.md`): short (<4 char), whitespace-collapsed passwords, raw token/salt echoes. Repair **`a3b2f22`** in `themedeck-navidrome` addresses all plus clear/in-flight race; worker reports all checks pass (known date failure only). Tester rechecked **PASS local** on `a3b2f22` including backend redaction repairs and frontend UI (evidence appended in `docs/backlog-2026-12/navidrome-backend-verification.md`). Branch pushed and draft PR **[#63](https://github.com/BrenticusMaximus/ThemeDeck/pull/63)** created. Cherried repair into integration **`7f49891`**; integration build, skipLibCheck typecheck, 20/20 JS and 13/14 Python scripts pass (known assignment-dates failure only). Integration branch `integration/backlog-2026-12` at `7f49891` pushed to origin for artifact review (no PR/merge). Device-verifier refreshed stage `/home/deck/homebrew/ThemeDeck-staging-2026-12-29-7f49891` (installer SHA `700e7189…f342`) after clean rebuild exact `7f49891`; prior `bd17b6c` stage superseded. Baseline/settings/preferences/tunnel/free space re-verified; installer not executed. Owner asked to run: `ssh -t -S ~/.ssh/themedeck-control deck@192.168.0.241 'bash /home/deck/homebrew/ThemeDeck-staging-2026-12-29-7f49891/install-full-candidate.sh'`. Await owner confirmation, then live acceptance. Remaining #15 limits: no real server/live test; minor UI query/Load-more and benign redaction limits documented. No merge/closure. Device-verifier `ses_d3c3209adffeLgA4iohiRhS1xf` assigned independent staging/checksum install-script prep (`docs/backlog-2026-12/full-candidate-device.md`), no install executed; also read-only #48 accessible-media probe.
- Integration branch `themedeck-integration` advanced to **`d5ab67c`** (generic format README fix after review); generic branch PR #62 updated via `b9ded00`. Independent tester completed integration review **PASS with documented limits** (`docs/backlog-2026-12/integration-review.md`): build/typecheck, 19/19 JS, 12/13 Python (known assignment-dates failure only), combined loop+media/volume+skip+loop/launch+bulk/non-Steam/generic+skip checks passed; no integration-induced defect found. No live/install.
## PAUSED AGAIN — checkpoint after all-features resume

Owner requested pause. Do not resume implementation/testing/deploy/GitHub actions until asked. All agents were told to stop; preserve worktrees (especially Navidrome partial file).

### Completed local work / draft PRs (none merged, released, closed, or installed on Deck)
- Draft PRs **#52–#62** exist. #52 store routing/log spam (`c30938b`), #53 fractional skip (`493d582`), #54 Choose Music label (`7f949e6`), #55 folder memory + downloaded picker (`0427ea4`), #56 Deck Shelves v5 (`79b531b`), #57 volume modes/scope levels (`27901bc`), #58 non-Steam discovery (`c48335a`), #59 media interruption repair (`6346d37`), #60 loop points (`d2ed8e3`), #61 launch/auto-download guards (`9be0a4d`), #62 public direct media URLs (`4d31364`).
- Independent local PASS evidence saved: `docs/backlog-2026-12/independent-features.md`, `loop-verification.md`, `guards-verification.md`, `generic-url-verification.md`. Media repair and loop overflow defects were reproduced and repaired; generic URL scheme/local-host/cache-collision defects were reproduced and repaired. All branches report build/typecheck and branch tests passing; only known `tests/assignment-dates.py:32` failure remains.
- Integration worktree `themedeck-integration`, branch `integration/backlog-2026-12` at **`76fc36b`** includes all above except Navidrome. Build, local `tsc --noEmit --skipLibCheck`, 20 JS scripts and Python scripts (except known assignment-dates failure) passed after resolving conflicts. Independent integration conflict-resolution review was paused after source inspection (no independent build/tests run); checkpoint in `docs/backlog-2026-12/integration-review.md` notes README contradiction: older sentence says new downloads use M4A only while generic links also support mp3/ogg/flac/wav/aac; fix wording on resume. No confirmed code defect in inspected integration areas; combined loop+media/interaction flows still need independent review/run. Integration branch local only; no push/deploy.
- Feature-specific limits: #48 Store cross-origin media visibility unverified (no live test); #21 needs reporter reproduction though guard added; #19 local test is static/mocked timing only; #15 Navidrome remains incomplete; #17 backend player unsupported/documented; #51 needs live v5 host verification; >100% volume boost intentionally deferred.

### Navidrome #15 partial (not complete, not integrated)
- Worktree `themedeck-navidrome`, branch `feat/navidrome-library` from `2e6e990`; **uncommitted `main.py` only** with 134 lines partial helpers (imports; `NAVIDROME_*` constants; `_is_local_or_lan_host`, `normalize_navidrome_base_url`, `_same_url_origin`, `_NavidromeSameOriginRedirectHandler`). No `src/navidrome.tsx`, callables, persistence, tests, README, build or checks run. Worker stopped; preserve this file. Lead must inspect/continue or relaunch after resume; do not overwrite partial work.
- Generic non-YouTube links partial of #15 is complete in branch/PR #62.

### Device status
- SSH control socket `~/.ssh/themedeck-control` was absent throughout this resume; **no live device command or UI test performed**. Owner must recreate interactive tunnel:
  `ssh -M -S ~/.ssh/themedeck-control -o ControlPersist=30m -fN -L 127.0.0.1:18047:127.0.0.1:8080 deck@192.168.0.241`
- Previous baseline backup remains `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline`; old `dbca2be` stage `/home/deck/homebrew/ThemeDeck-staging-2026-12-29-dbca2be` was never installed/confirmed. Do not install old stage for new integration; create new hash-verified stage after Navidrome/final candidate.
- Known installed baseline remains 4.1.0 with prior #47 patch at last direct check; no settings/assignments changed.

### Next actions on resume
1. Read AGENTS/PROGRESS, inspect Navidrome checkpoint and integration-review checkpoint/evidence, preserve all worktrees.
2. Finish/verify Navidrome safely (no real credentials/music; mocked tests), integrate into `themedeck-integration`, rerun build/typecheck/all tests.
3. Reconnect Deck tunnel/interactive sudo, recheck baseline hashes, create new ThemeDeck-only staging/install script with current hashes and rollback backup; run live acceptance for first batch and later features, restoring settings/preferences and recording actual evidence.
4. Revisit #21/#19 reporter questions, #15 live/authorized library requirements, #48 accessible Store media; do not merge/release/close without owner approval.

## Active resume — all tests/fixes (2026-12-29)

- Guards branch `9be0a4d` independently PASS (`docs/backlog-2026-12/guards-verification.md`), pushed, draft PR **[#61](https://github.com/BrenticusMaximus/ThemeDeck/pull/61)** created. No live timing/Deck verification yet; #21 still awaits reporter reproduction.
- Integration candidate worktree `themedeck-integration`, branch `integration/backlog-2026-12` (after syntax-fix commit) combines reviewed commits for store/skip/menu/folder/shelves/volume/shortcuts/media/loop/guards/generic (excluding Navidrome not yet finished). After removing a duplicated brace from shortcuts conflict resolution and cherry-picking generic repair, build, skipLibCheck typecheck and all 20 JS scripts passed; all Python integration scripts passed except known assignment-dates failure. No push/deploy/navidrome yet.
- Generic URL branch `fc119a8` independent test found scheme/local-host bypasses and preview cache collisions; repaired at **`4d31364`**, independent recheck confirmed PASS local (`docs/backlog-2026-12/generic-url-verification.md`), all branch JS/Python scripts/build/typecheck pass (known baseline failure only). Documented limits: redirects/embedded private media/DNS rebinding/blocking DNS/cached offline previews/filtered selector formats; no live. Push generic branch `4d31364` and draft PR **[#62](https://github.com/BrenticusMaximus/ThemeDeck/pull/62)** created; cherry-picked repair into integration at **`76fc36b`**. Navidrome worker `ses_d3c113ef3ffe7Oh4s4e0L9snKG` still active; independent tester `ses_d3c1b5002ffe8wTgA0TCkwP5t9` assigned bounded integration conflict-review (`docs/backlog-2026-12/integration-review.md`). SSH socket absent; no live work.



Owner resumed with all prior testing/fixes requested; orchestrator and subagents remain GPT-6.1 Sol Low / DeepSeek V4.1 Flash 1214. All prior pause details below remain reference unless superseded.

- Loop overflow repaired at **`d2ed8e3`** on `feat/playlist-loop-points` (independent PASS saved `docs/backlog-2026-12/loop-verification.md`; pushed, draft PR **[#60](https://github.com/BrenticusMaximus/ThemeDeck/pull/60)**) (validates max 24h/pre/post-quantization finite range); worker reports full branch checks pass except known assignment-date failure. Independent loop tester rechecking exact commit, evidence `docs/backlog-2026-12/loop-verification.md`.
- Generic yt-dlp links (additional request in #15 comment) implemented locally in `themedeck-generic-url` branch `feat/generic-yt-dlp-links` at **`fc119a8`** from `2e6e990`: public http(s) media URL validation rejecting local/private schemes and embedded credentials, generic selector fallback for non-YouTube, direct URL UI; full branch JS/Python tests (only known assignment-date failure), build and skipLibCheck typecheck passed. Local only; no push/device.
- New guards branch `fix/launch-stop-and-assignment-guards` at **`9be0a4d`** in `themedeck-guards` worktree, independently verified PASS (`docs/backlog-2026-12/guards-verification.md`), pushed and draft PR created: launch detection poll 500ms + immediate no-fade stop for #19; optional backend `skip_if_existing` atomic guard for #21 bulk auto-download prevents existing/late manual assignment being replaced/appended; regression Python/JS tests added. Full branch JS (8 scripts) and Python (8/9, only known assignment-dates failure) plus build/typecheck passed. No live timing/Deck verification yet; #21 still awaits reporter reproduction.
- Navidrome #15 assigned to worker `ses_d3c113ef3ffe7Oh4s4e0L9snKG` in `themedeck-navidrome` worktree branch `feat/navidrome-library` (baseline `2e6e990`): safe Subsonic config/backend search/cache/assignment and UI, mocked tests, no external music/credentials. Pending.
- SSH control socket still absent at start of this resume; owner not yet reconnected. No live install/test. Prior staged candidate `dbca2be` remains unexecuted/unverified.
- All prior draft PRs #52–#59 still open, none merged/closed/released. #15/#19/#21/#51 reporter comments still no replies (checked before guards work). Loop local-only remains not published.

## Latest pause checkpoint (authoritative over historical sections below)

- Main tracker branch `chore/backlog-2026-12-tracker`; previous checkpoint commit `964eba2`; this pause documentation committed afterward.
- **Eight draft PRs #52–#59 now exist**; nothing merged, released or closed. No new build installed on Deck.
- Folder/picker branch advanced to **`0427ea4`**, pushed to PR #55 (title now “Remember local music folder and reuse existing downloads”). Clean, no unfinished picker edits.
- Shortcut branch **`c48335a`** pushed; draft PR **[#58](https://github.com/BrenticusMaximus/ThemeDeck/pull/58)** created. Original PR #32 remains open, attribution preserved.
- Media branch advanced to **`6346d37`**, pushed; draft PR **[#59](https://github.com/BrenticusMaximus/ThemeDeck/pull/59)** created. Contains repair of independently reproduced permanent-mute bug. Original `59ffcca` alone must not be deployed.
- Loop branch advanced to **`361f1e4`**, clean, **local only / no PR**. Implementation complete with worker-reported checks; independent loop verification was active when second pause requested and has been told to stop. Check its checkpoint/evidence before claiming approval.
- Other branch heads unchanged: store `c30938b`, skip `493d582`, menu `7f949e6`, shelves `79b531b`, volume `27901bc`, combined/staged first batch `dbca2be`.
- Independent tester saved actual results in `docs/backlog-2026-12/independent-features.md`: local PASS for shelves/volume/shortcuts, repaired media `6346d37`, and picker `0427ea4`. Media and picker builds/typechecks/all branch JS scripts passed; media Python has only known assignment-date failure. No device/live verification.
- Media regression: mute → user pause → resume originally left `muted:true,state:null`; repaired path independently produced `muted:false,state:null,playCalls:1`, no double-resume. Remaining unconfirmed race risk: interruption released before awaited audio URL resolution/later blocking check; inspect if live symptoms arise. Cross-origin Store media remains inaccessible/unverified, so #48 not claimed resolved.
- Picker: filters existing local download audio, pagination, guards against concurrent actions/unmounted updates; normal `saveFromPath` errors toast. Minor documentation wording: storage ID shown on every item, not only duplicate names.
- Loop points: per-entry persistence all scopes, finite validation/.25 rounding, browser intro-once interval looping, duration clamp and seek-failure fallback. Experimental backend unsupported/documented. Worker reports build/local typecheck, 8 JS scripts and new 7-test Python suite passing; known assignment-date failure only. No live tests.
- SSH connection was **not recreated** during resume; last check reports missing control socket. No remote changes or new device testing during resumed work. Previously staged installer remains unexecuted/unconfirmed.
- Rechecked #15/#19/#21/#51 comments on resume: no reporter replies. #15 authorized Navidrome requirements/access, #19 timing repro, #21 overlapping playback repro remain blocked.
- Raw issue snapshots and existing incidental untracked media/tools/archives remain untouched. No uncommitted source work remains in folder/loop/media according to latest reports; verify `git worktree list` and status on resume.
- Active loop tester: `ses_d3c1436a5ffeJs9BitPNC5QCzV`, intended `docs/backlog-2026-12/loop-verification.md`. All other agents idle. Do not resume agents automatically.
- Final loop tester checkpoint saved at `docs/backlog-2026-12/loop-verification.md`; **confirmed defect**: backend `normalize_loop_points` accepts finite `1e308` before quantization, division overflows to infinity and `math.floor(inf)` raises unhandled `OverflowError`. Needs bounded/post-round finite validation plus regression on resume. Tester ran source review and arithmetic check only, no tests/build/typecheck, no PASS/FAIL. Loop branch is held; do not publish/deploy it as verified. Tester now stopped; all agents idle.

### Next session

1. Read AGENTS and this latest checkpoint; inspect saved loop tester checkpoint and exact branch statuses.
2. Repair confirmed loop quantization overflow with regression, then complete independent/lead review; open draft PR only if checks pass. Preserve local `feat/playlist-loop-points`.
3. Reconnect SSH interactively (socket absent), check installed hashes to establish whether owner independently installed anything, then safely verify staged first batch. No live success yet.
4. Assemble later candidate from reviewed features with explicit conflict resolution; all branches share baseline and touch frontend. Do not merge GitHub PRs.
5. Revisit reporter replies/blockers and remaining #15/#19/#21; cross-origin Store observability for #48 may need a different safe approach or explicit blocker.

## Resume checkpoint

- Re-read both instruction/handoff files; worktree heads and main tracked tree match the pause checkpoint.
- Rechecked all open issues and #15/#19/#21/#51 comments: still 14 open, no new reporter responses.
- Independent tester `ses_d3c1b5002ffe8wTgA0TCkwP5t9` resumed checks of shelves/volume/shortcuts/media; owns only its evidence file, no device.
- Worker `ses_d3c2392caffe3FqZHhozPNueXK` resumed loop points in `themedeck-loop`; disjoint ownership, no device.
- Lead completing the unfinished downloaded-music picker in `themedeck-folder`.
- Picker completed locally at `0427ea4` on `feat/remember-music-folder`; no remaining uncommitted picker edits. Focused picker/folder tests, build, local skipLibCheck typecheck and diff check passed. Not pushed yet; independent/component interaction and live controller verification pending. Historical pause table below lists earlier heads.
- Independent tester returned local PASS reports for shelves `79b531b`, volume `27901bc`, shortcuts `c48335a`; media `59ffcca` FAIL: pause/resume during mute interruption can clear interruption ownership while leaving audio muted. Media worker assigned one repair with failing regression. Tester did not update its evidence file, so report remains attributed, not a saved final approval; no live results. Loop worker remains active.
- Pushed picker `0427ea4` to existing draft PR #55 and updated scope/title; all 8 branch JS scripts passed in lead run. Pushed shortcuts `c48335a`, created draft PR [#58](https://github.com/BrenticusMaximus/ThemeDeck/pull/58), preserving #32 attribution. No merges/closures/deployments.
- Media repair committed locally `6346d37`: regression reproduced stale mute before fix; mute-safe release now occurs after early-return guards. Worker reports full branch checks pass except baseline failure; lead inspected repair diff and reran both media tests successfully. Independent tester rechecking exact repair plus picker. Still no media PR or device install.
- Loop implementation currently uncommitted; new Python tests reported passing, JS found seek-failure native-loop fallback defect. One repair retry assigned; no success claimed yet.
- SSH control socket remains absent at last local check. Owner reconnection required before any live work.
- Loop points completed locally `361f1e4` on `feat/playlist-loop-points`, clean; worker reports build/typecheck, 8 JS scripts, new 7-test Python suite passing, only baseline Python failure. Independent tester `ses_d3c1436a5ffeJs9BitPNC5QCzV` checking exact commit and writing `docs/backlog-2026-12/loop-verification.md`. Production browser support only; experimental backend unsupported/documented. No PR or live verification yet.
- Asked owner to recreate SSH control connection/CEF forward. Device work remains gated until reconnected and installed hashes checked. Prior pause-time state below remains historical evidence.

## Mission and authorization

Resolve every open bug/feature request, using full issue discussions, focused branches/PRs, independent checks and real Deck testing where possible. Owner permits ThemeDeck-only test installs and Decky Loader restarts, GitHub comments and PRs. **No merges, releases, or issue closures without approval.** Never modify games, saves, other plugins, Steam/SteamOS, accounts or unrelated files. Keep credentials out of files and logs.

All 14 open issues were inventoried: #51, #50, #48, #43, #42, #40, #38, #23, #21, #19, #17, #15, #13, #12. Nine pre-existing PRs were also read; especially #32 (non-Steam discovery) and #34 (clip looping). Nothing merged or closed.

## Repository and worktree map

Main project directory: `/Volumes/M4-external/Dropbox/Documents/decky-builds/ThemeDeck`.
Current branch there: `chore/backlog-2026-12-tracker`; last commit before pause documentation `de5fedd` (previous tracker commit `d85b920`). This branch is local, not pushed. Source baseline is `main` at `2e6e990`.

All worktrees below share this prefix:
`/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/`

| Worktree | Branch | HEAD | State / review artifact |
|---|---|---|---|
| `themedeck-store` | `fix/store-routing-log-spam` | `c30938b` | Clean, pushed; draft PR [#52](https://github.com/BrenticusMaximus/ThemeDeck/pull/52), #50 + routing portion #13 |
| `themedeck-skip` | `fix/quarter-second-start-skip` | `493d582` | Clean, pushed; draft PR [#53](https://github.com/BrenticusMaximus/ThemeDeck/pull/53), #42 |
| `themedeck-menu-label` | `ui/shorter-music-menu-label` | `7f949e6` | Clean, pushed; draft PR [#54](https://github.com/BrenticusMaximus/ThemeDeck/pull/54), #43 |
| `themedeck-folder` | `feat/remember-music-folder` | `66d9b23` | Pushed draft PR [#55](https://github.com/BrenticusMaximus/ThemeDeck/pull/55); **uncommitted picker edits**, see below |
| `themedeck-shelves` | `feat/deck-shelves-api-v5` | `79b531b` | Clean, pushed; draft PR [#56](https://github.com/BrenticusMaximus/ThemeDeck/pull/56), #51 |
| `themedeck-volume` | `feat/volume-mixing-controls` | `27901bc` | Clean, pushed; draft PR [#57](https://github.com/BrenticusMaximus/ThemeDeck/pull/57), #38/#40 |
| `themedeck-shortcuts` | `feat/non-steam-library-discovery` | `c48335a` | Clean, **local only**, no PR; adapted #32 for #23, original author credited |
| `themedeck-media` | `feat/ambient-media-interruption` | `59ffcca` | Clean, **local only**, no PR; #12/#48 |
| `themedeck-loop` | `feat/playlist-loop-points` | `2e6e990` | Clean; investigation only for #17, no implementation/tests |
| `themedeck-test-batch` | `test/backlog-first-batch` | `dbca2be` | Clean, local combined store/skip/menu candidate only |
| `themedeck-stage-device-dbca2be` | detached | `dbca2be` | Independent staging build, not a source branch |

Worktrees use ignored `node_modules` symlinks to main dependencies. Use the local compiler, not `npx tsc` which can resolve an unrelated package. Temporary directory worktrees must be preserved or deliberately relocated before OS cleanup; local-only commits remain in Git branches but uncommitted files do not.

**Unfinished edits:** `themedeck-folder/src/index.tsx` modified; new untracked `src/downloaded-music-picker.tsx`. This picker lists existing local downloaded audio via `get_song_storage`, supports pagination and assignment through `saveFromPath`; no new downloads. It is **not tested, built, committed or pushed**. Needs lifecycle/error/controller checks, tests, README and review. Existing folder-memory commit is separately tested.

Pre-existing untracked `.baseline/`, archives, downloaded media, vendored tools and `release/` in main directory were untouched. Do not bulk-add them. Main ignored `dist/` was rebuilt during checks; do not confuse it with a staged artifact.

## Implemented behavior and decisions (unmerged)

- #50/#13 routing: only probe `SharedJSContext`, clear probe timers, concrete Home/Library/ThemeDeck routes override stale Store state. Lead fixed `/themedeck/store` precedence and added tests (`c30938b` after `760995f`).
- #42: all three Start skip controls use 0.25-second steps, preserve decimals, keep 0–30 range; old mpg123 backend cannot seek and is documented.
- #43: context-menu copy becomes **Choose Music...**; placement unchanged; Now Playing ThemeDeck-specific accessibility selector retained.
- #13: remembers last backend-resolved local music folder, handles storage failure. Quick downloaded-audio picker remains unfinished.
- #51: optional direct v4/v5 registration, no dependency added. v5 fields/aliases preserve source/filter/sort IDs. Upstream contract reference `@deck-shelves/api v5.0.0`, commit `9403759f85083a23180503b16722689895f95dbc`. Actual integration lifecycle callback is `onUnmount`; `onTeardown` is a client helper.
- #38/#40: legacy Master override stays default; adds Multiply and Playlist priority plus game/ambient/Store scope multipliers default 100%. No >100% amplification. Scope 0 always mutes; playlist 0 can still be overridden in legacy mode (copy corrected by lead). Browser live updates; disabled backend playback applies on next start, no live parity claimed.
- #23: adapts existing contributor PR #32 to current code, bounds/nesting-safe binary VDF parser, unsigned shortcut IDs, Linux/Windows discovery, optional launcher filtering and current assignment-skip guards. No actual music downloaded in tests.
- #12/#48: opt-in Off/Pause/Mute external-media interruption for ambient/Store, document observers + 400ms poll, own audio excluded, teardown and user-pause safeguards. **Cross-origin Store webviews may be inaccessible; actual Store functionality is not yet established.**
- #17: intended next approach is per-track loop start/end (reporter accepted loop points as alternative to intro sequencing), optional/default off, fractional precision, play intro once then interval, preserve playlist/settings; investigate/reuse PR #34 selectively. No code yet.
- #15: Navidrome requires authorized library/specification/testing access; generic external-site music downloading is not included. Do not fetch protected music. Local/authorized user media and mocked tests are sufficient for safe implementation/testing.

## Verification evidence and known failures

- Baseline `2e6e990`: build passed; 6/6 JS scripts, 7/8 Python scripts passed. Existing `tests/assignment-dates.py:32` fails `assigned_at == 200`; playlist dedupe preserves the date on identical re-add. Do not hide or treat it as a new regression.
- Combined `dbca2be`: lead build + `tsc --noEmit --skipLibCheck` passed, 9/9 JS and 8/9 Python scripts passed (same baseline failure). Device agent independently rebuilt exact commit with matching artifacts and focused tests.
- Plain `tsc --noEmit` has a pre-existing missing `react-router` declaration in `@decky/api`; skipLibCheck passes. Record the distinction.
- Worker reports shelves, volume, shortcuts and media builds/typechecks/all branch JS tests pass; Python has only known assignment-date failure where run. Lead reran shelves v4/v5 tests/typecheck and volume focused test/build/typecheck.
- Initial tester produced two malformed/incomplete feature reports. Lead did not accept them as final approval and reran exact corrected candidate checks. A new independent tester was checking shelves/volume/shortcuts/media when pause requested; approval remains pending unless its checkpoint explicitly establishes otherwise.
- **No new feature has completed live functional verification.** No test build installed by agents. Fractional Steam SliderField rendering, Store media visibility and v5 runtime lifecycle especially need live checks.
- Evidence: `docs/backlog-2026-12/local-verification.md`, `baseline.md`, `first-batch-device.md`, `issues.md`, `coordination.md`. Raw full issue/PR snapshots in `docs/backlog-2026-12/issues/` are untracked local reference data, not automatically safe to publish.

## Steam Deck baseline, backups and staged build

- Last owner-supplied address `192.168.0.241`, SSH user `deck`. Owner created control socket `~/.ssh/themedeck-control`, CEF forward `127.0.0.1:18047` → Deck `127.0.0.1:8080`. Access must be rechecked on resume. Password is not stored here. Root-owned plugin installs require interactive sudo.
- Known-good installed version remains **4.1.0** with prior #47 frontend patch, not full release 4.2.1. Last direct lead check after “continue”: installed frontend SHA-256 `4d979a556d565dc40a4dd99f0298320d847b52859322329776b392d810d266e0`, loader active. Owner has not confirmed running the install command.
- Verified baseline backup: `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline`. Contains plugin/settings/logs/data tar archives and 16 `themedeck:*` preference keys, checksums/manifests. Settings archive ~402MB; ~16GB free. Private contents not printed.
- Rollback documented in `docs/backlog-2026-12/baseline.md`: fail-fast, preserve current settings/preferences, move displaced plugin **outside** discovery directory, verify hashes/ownership; retain displaced data until owner confirms. No restore drill performed.
- Read-only live observations: loader journal had thousands of increasing `ValueError is not JSON serializable` errors, matching #50's symptom (not proof of sole cause). Home route `/library/home`; actual Store route `/steamweb`; wrapper stays `/index.html`. Candidate relies on existing fallback for `/steamweb`, which must be verified. Device returned to Home; no games launched.
- Exact candidate staged at `/home/deck/homebrew/ThemeDeck-staging-2026-12-29-dbca2be`, outside discovery. Frontend SHA-256 `7fb97f0b6fe3a8336d2d74f196f609a562865170cdd80c8682230eb96bcafc15`; backend `104da7f1bbcc38be9381d1766ee00f6460ba2787359b969cbc0586d96882f584`.
- Reviewed installer `install-first-batch.sh` verifies expected baseline/payload/backup hashes, preserves settings, creates timestamped preinstall plugin archive in `/home/deck/homebrew/ThemeDeck-install-backups`, installs seven ThemeDeck files, restarts loader. It has not run. Script SHA-256 `9c4caa257b44c03f810986b43d2f10d9cf66e8a2213e4695556d320f459d93ed`.
- Owner was given the following command, but **do not execute while paused**:
  `ssh -t -S ~/.ssh/themedeck-control deck@192.168.0.241 'bash /home/deck/homebrew/ThemeDeck-staging-2026-12-29-dbca2be/install-first-batch.sh'`
- At pause the lead sent `ssh -S ~/.ssh/themedeck-control -O exit deck@192.168.0.241`; response: `Exit request sent.` The control connection/tunnel was closed. Re-establish interactive SSH and forwarding with fresh CEF target IDs on resume; the earlier install command alone will not recreate the forwarding.

## Reporter communication and real blockers

- #21: asked exact double-song trigger, simultaneous vs sequential playback, version and sanitized diagnostics: comment `8201258718`.
- #19: asked launch setting/version/timing and sanitized diagnostics: comment `8201259019`.
- #15: asked server/API/authentication, HTTPS and streaming/offline caching preferences; no credentials/private URLs requested: comment `8201259304`.
- #51: acknowledged contributor offer and requested existing branch to avoid duplication: comment `8201359970`.
- No reporter replies checked since these posts; re-read comments on resume. #21/#19 remain unreproduced. #15 lacks authorized test-library access/spec.
- Live installation gated on owner interactive sudo; API v5 live testing may require another plugin version change, which needs separate explicit owner approval. Cross-origin Store media observability may block full #48 behavior. >100% amplification is deliberately deferred pending decision.

## Agent checkpoints / resume order

- Device verifier `ses_d3c3209adffeLgA4iohiRhS1xf`: backup and staging complete, device ownership released.
- Original worker `ses_d3c31f220ffek9eDUwTyK5XmQ3`: inventory/store/shelves/volume complete, idle.
- Shortcut/loop worker `ses_d3c2392caffe3FqZHhozPNueXK`: shortcut commit complete; loop task stopped, **no edits**, HEAD `2e6e990`.
- Media worker `ses_d3c22ea40ffeDrsbH38eRu3c61`: media commit complete, idle.
- Initial tester `ses_d3c2f7185ffe4xEXoVsMAKq2HQ`: baseline review useful; feature final reports unreliable, do not reuse as approval.
- Independent tester `ses_d3c1b5002ffe8wTgA0TCkwP5t9`: stopped. Checkpoint saved in `docs/backlog-2026-12/independent-features.md`. Read full selected issues and upstream v5 contract, reviewed shelves source/diff with no confirmed defect (teardown/remount nuance unverified). **No tests/build/typechecks run and no PASS/FAIL issued**; volume/shortcuts/media source review not yet done. All agents now idle/stopped.

When owner resumes:
1. Read this file, AGENTS, ledger/evidence; verify worktree status and latest issue/PR comments. Do not lose uncommitted folder-picker edits.
2. Complete independent checks on exact feature commits; repair once per defect then lead review. No repeated failed-agent relaunches.
3. Confirm whether owner installed staged candidate; verify hashes before any UI test. Serialize device access. Preserve/restorably snapshot any test preference changes.
4. Complete first-batch live acceptance (log rate, `/steamweb` Store→Home, fractional controls, three context menus). Restore temporary state; record actual evidence, not build/install claims.
5. Finish quick picker; review/push shortcuts and media as draft PRs only after checks; implement loop points; address Navidrome when authorized access/spec available; revisit #21/#19 replies.
6. Assemble later test candidate carefully: all feature branches share baseline and touch `src/index.tsx`, so expect conflicts. Do not merge PRs automatically.

## Prior stable history

v4.2.1 release/tag `2032e13` was published before this session; local archive `ThemeDeck-v4.2.1.zip`. #47 Home/Library/game-gear menu fix was previously live-verified and closed. Original device frontend backup `/var/tmp/themedeck-pre-47.js`; older `/home/deck/homebrew/ThemeDeck-backup-4.0.1-hover`. `README.md` is the detailed task-oriented guide. Older `ds-card` hover detection concern remains unverified and separate from context-menu integration.
