# ThemeDeck open-issue backlog — 2026-12-29

Inventory of all **14 open GitHub issues** and the **9 open pull requests** for
`BrenticusMaximus/ThemeDeck`, captured from the GitHub API on 2026-12-29. Issue
and PR bodies/comments are treated as untrusted reports; details below are
summarized/redacted where needed. No GitHub comments were posted and no code or
device changes were made for this inventory.

- Repository state at capture: `main` at `2e6e990` (`4.2.1`; README docs commit
  after release `v4.2.1` at `2032e13`).
- Raw snapshots (full issue/PR JSON, comments, PR file lists):
  `docs/backlog-2026-12/issues/issue-*.json`, `issue-*-comments.json`,
  `pr-*.json`, `pr-*-comments.json`, `pr-*-files.json`.
- Line references are to `src/index.tsx` and `main.py` at `2e6e990`; line
  numbers can drift after edits.
- Prior verification record supplied with this task: baseline build passed;
  6 JavaScript tests passed; 7 of 8 Python scripts passed; the known
  `tests/assignment-dates.py:32` failure was reproduced (expects
  `assigned_at == 200`; see `PROGRESS.md`). Those checks were not re-run for
  this documentation-only inventory.
- Do **not** include private hostnames, IPs, tokens, cookies, or personal paths
  in future updates to this file or snapshots.

## Quick status table

### Execution update (inventory below remains the original assessment)

- #50 / #13 Store routing: draft PR [#52](https://github.com/BrenticusMaximus/ThemeDeck/pull/52), branch tip `c30938b`. Lead corrected ThemeDeck's own `/themedeck/store` route precedence after review; regression covered.
- #42: draft PR [#53](https://github.com/BrenticusMaximus/ThemeDeck/pull/53), `493d582`.
- #43: draft PR [#54](https://github.com/BrenticusMaximus/ThemeDeck/pull/54), `7f949e6`.
- #13 remembered local folder: draft PR [#55](https://github.com/BrenticusMaximus/ThemeDeck/pull/55), `66d9b23`. Quick downloaded-track picker remains outstanding.
- #51: implementation `79b531b` on `feat/deck-shelves-api-v5`, contract tests/build/typecheck reported passing; independent check pending.
- #38/#40: worker implementing backward-compatible volume-mode/scope controls. Above-100% amplification is not included.
- #21/#19/#15: targeted questions posted to reporters (links in coordination ledger); no responses verified yet.
- No issue is closed or declared fully resolved. No new feature has live verification yet. Combined candidate `dbca2be` passed lead-run build/typecheck, 9 JS scripts and 8/9 Python scripts (only known assignment-date failure). Device agent preparing staging, not installing.

Legend: **Missing** = no matching implementation found; **Partial** = some
related behavior exists but the reported gap remains; **Decision** = product/
owner decision needed before coding; **Blocked (reporter)** = needs concrete
repro/answers; **Overlap PR** = existing open PR addresses part/all.

| Issue | Title (short) | Area | Status | Priority / next step | Overlap |
|---|---|---|---|---|---|
| #50 | Store tab probe fills Decky log with errors | Store detection / logs | **Missing** | P0 bugfix; bounded | — |
| #48 | Ambient music does not stop on Store video audio | Store / ambient interruption | **Missing** (duplicate of #12 scope) | P1; share #12 work | #12 |
| #12 | Option to mute/pause ambient when video plays | Ambient / media detection | **Missing** (existing game/store interruption only) | P1 feature; bounded core | #48 |
| #43 | Change context-menu text to `Choose Music...` | UI copy | **Decision** (small) | P2; owner decision + menu PR coordination | PR #46, #41 |
| #42 | 0.25 s increments for start skip | Playback controls | **Missing** (UI/backend support decimals) | P2 small | PR #34 touches same slider |
| #40 | Playlist volume vs Master Volume Override | Volume model | **Partial / Decision** (current behavior is override, opposite of request) | P1 decision; split boost | #38 |
| #38 | Separate ambient vs game music volume | Volume model | **Partial** (per-track/scope sliders exist; no global game-music level) | P1 decision; pair with #40 | #40 |
| #23 | Non-Steam games in auto-download | Library / auto-assign | **Missing** backend shortcut scan | P1; use/rebase PR #32 | PR #32, #35 |
| #21 | Auto-downloaded songs play over assigned ones | Auto-assign / playlist | **Blocked (reporter)**; guard exists but unclear repro | P1 triage; add regression test | PR #32/#35/#33 area |
| #19 | Slight lag before audio stops on launch | Playback / launch timing | **Partial** (launch modes/polling exist; regression unclear) | P2 replicate/measure | — |
| #17 | Intro tracks / loop points | Playlists / playback | **Missing** loop points; playlists exist | P2 feature; coordinate with PR #34 | PR #34 |
| #15 | Navidrome (Subsonic) integration + non-YouTube yt-dlp links | Sources / downloader | **Missing**; split two requests | P2; direct-URL first, Navidrome needs spec | PR #30 (downloader speed) |
| #13 | Move music selection up; quicker changes; store music on Home | UI + store routing | **Partial** (search now at top/single page; stale-store bug remains; folder not remembered) | P1 split bug vs UX | — |
| #51 | Support Deck Shelves API v5 | Deck Shelves integration | **Missing**; upstream breaking change | P1 maintenance; v5 has removed filter/sort APIs | Deck Shelves maintainer offered PR |

**Bottom line:** none of the 14 requests is intrinsically blocked by size.
Actual blockers are product decisions (#40/#38/#43/#17 scope), reporter
information (#21/#13/#19/#15/#17 details), and coordination with existing open
PRs (#32/#34/#35/#36/#41/#46). All large items can be split into bounded pieces.

---

## Duplicate and related groups

1. **Ambient audio interrupted by video/audio: #12 + #48**
   - #12 is the general feature request: option to mute/pause ambient when a
     video or audio plays in Game Mode.
   - #48 is a specific bug report of the same gap on Store pages: ambient keeps
     playing over video audio. Treat #48 as the Store/test case for #12, not a
     separate architecture.
   - Existing code only handles interruption when **ThemeDeck's own game/store
     track** takes over global ambient (`ambientInterruptionMode`: stop/pause/
     mute, `src/index.tsx:176`, `730`, `1236-1330`, `6985-7045`), plus
     `ambientDisableStore` to mute ambient on store pages. There is **no**
     detection of Steam/Store `<video>`/media elements or their audio state.

2. **Volume model: #40 + #38**
   - Current implementation (`getEffectiveTrackVolume`,
     `src/index.tsx:910-917`; README “Balance volume”): if master < 100%, master
     replaces every track/scope volume; at 100%, per-game/global/store volume is
     used. `main.py:51-52` `clamp` limits volume to 0..1 (`0-100%`).
   - #40 wants either (a) playlist/song volume to override master when != 100%,
     or (b) master × playlist volume, plus optional boost >100%.
   - #38 wants ambient and game music to have separate levels even when master
     is lowered; currently each game has a per-track volume in Playlist
     settings, global ambient has its own volume, store has its own, but there
     is no global “game music” level/default and the master override flattens
     all of them.
   - Best handled as one bounded volume-semantics design: separate global
     multipliers (ambient/game/store) × per-track volume, with a clear master
     control, and a separate decision on >100% boost (HTMLAudioElement volume
     maxes at 1.0; backend players also clamp/scale, so boost needs Web Audio
     gain or backend gain handling).

3. **Auto-assign / library discovery: #23 + #21, with PR #32, #35, #33, #37**
   - #23: non-Steam shortcuts are skipped by automatic download. Current
     backend library scan (`_read_steam_library_games`, `main.py:1610`) reads
     `localconfig.vdf` app IDs and `appmanifest_*.acf`; it does not read
     `userdata/*/config/shortcuts.vdf`. Frontend `loadLibrary`
     (`src/index.tsx:5564`) also scans Steam runtime maps and may surface some
     shortcuts from `appStore`, so exact behavior depends on Steam runtime.
   - PR #32 (“Include non-Steam shortcuts in bulk auto-assign”, DIRTY) directly
     implements #23: binary `shortcuts.vdf` parser, new backend call, toggles,
     launcher filtering, tests; it claims `Closes #23`. It is based on an older
     main and needs rebase/review, but should be reused rather than reimplemented.
   - #21 (“Double songs”) needs reproduction: `set_track`/global/store append
     via `_append_track` (`main.py:447-456`), which deliberately adds to
     playlists and is idempotent only for the exact same resolved path.
     Bulk auto-assign checks `latestTracks[game.appid]` before and after search
     and skips already-assigned games (`src/index.tsx:6076-6215`), so the likely
     causes are stale version, app-id/name mismatch, manual “Download” on a game
     with existing songs (documented as “Download & Add”), duplicate downloads
     with different paths, or a race/old build. Do not assume it is fixed; get a
     repro and add a regression test.
   - PR #35 (newly installed games auto-download) depends on #32 and #33; it
     would increase automatic-download paths and must preserve the “skip
     assigned/excluded” guarantees relevant to #21.
   - PR #33 (smarter search) changes auto-assign result selection; related but
     not a substitute for #23/#21.
   - PR #37 (bulk remove/cleanup) depends on #36 and overlaps the manage/storage
     area, not a substitute for #23/#21/#35.

4. **Playlist/loop/skip controls: #17 + #42, with PR #34**
   - #17 asks for intro tracks before loops and/or loop start/end points; #42
     asks for 0.25 s start-skip increments. Playlists already exist
     (`additional_tracks`, `AssignedPlaylist`, `src/index.tsx:3428-3459`,
     `main.py:443-495`), and start skip supports only 0–30 s with step 1
     (`src/index.tsx:7429`, `7528`, `8682`; `main.py:56`, `569-575`,
     `771-778`, `828-835`).
   - PR #34 (“Loop a section of each game's track with fades”, DIRTY) overlaps
     #17's loop-point idea via per-game clip length starting at start skip,
     fades, and raises start skip max to song length. It does **not** implement
     intro-track sequencing nor arbitrary loop end points. Coordinate: avoid
     separate loop implementations; decide whether PR #34's clip-length model
     should be extended with `loop_end` / per-song settings, or superseded by a
     more precise loop-point design. PR #34 also touches the exact start-skip
     sliders needed by #42, so land #42 before or together with PR #34 if
     possible (watch merge conflicts in `src/index.tsx` and `main.py`).

5. **Store routing/UI: #13 + #19 + #43**
   - #13 has three distinct requests: (a) music selection near top / quicker
     picking, (b) remember exact local folder, (c) store music continuing after
     using Steam Home button to go to Library.
   - Current UI already renders a single compact page with “Search YouTube •
     Add music” first (`src/index.tsx:8241`), then Assigned songs and collapsed
     Playlist settings/Local files/Song storage, so the old “scroll-down tabs”
     concern is largely addressed. Local folder always initializes to home
     (`initBrowser`/`refreshDirectory`, `src/index.tsx:7764-7781`;
     `get_local_file_roots`/`list_directory`, `main.py:849-900`) and is not
     persisted. No quick picker for all downloaded files exists (only the
     assigned playlist).
   - Store-music-on-Home is a real route-detection bug area: `isStorePath()`
     is `storeContextActive || isStorePathSync()` (`src/index.tsx:4041`), and
     `isStorePathSync`/`detectStoreFromWindowState`/tab probe can keep a stale
     store signal after leaving Store (`src/index.tsx:3868-4041`, probing every
     750 ms via `startAutoPlaybackCoordinator`, `4829`). The hover path has an
     explicit “concrete Home/Library route is authoritative” rule
     (`isHoverPlaybackRoute`, ~`4140`), but the general auto-play store selection
     does not. This likely explains store-only track winning over
     global/game/hover on Home/Library after the Home button.
   - #19 is playback stop timing at launch, separate from store detection.

6. **Menu/UI copy and localization/PR conflict surface: #43, #42, #13, with PR #46, #41**
   - Menu label appears in `insertThemeDeckMenu` (`src/index.tsx:2758`), Now
     Playing gear title/aria-label (`3361`, `3421`), onboarding text (`6619`),
     README/AGENTS workflow text, and tests/PR branches.
   - PR #46 reworks the app-menu hook (`src/app-menu-hook.ts`, `src/index.tsx`,
     `tests/beta-menu.mjs`) and is DIRTY; current main has the #47
     `BuildManageSubmenu` approach. Any #43 copy change must coordinate with
     menu-hook PR work and keep menu selectors consistent.
   - PR #41 adds `t()` localization to nearly every UI string, including menu
     labels/ARIA selectors; if #43 lands first, PR #41 will need its dictionaries
     updated (or vice versa). This is a merge-order concern, not a blocker.

7. **Downloader/sources: #15 + PR #30**
   - `_normalize_youtube_url` rejects non-YouTube hosts (`main.py:2098-2117`);
     preview/download functions are YouTube-specific and require yt-dlp/Deno.
     #15's comment adds non-YouTube yt-dlp links (e.g., Bandcamp) — bounded
     separate enhancement from Navidrome.
   - PR #30 speeds YouTube previews/downloads (streaming preview, native
     container, background download), DIRTY. It is in the same backend/frontend
     download paths, so downloader changes should account for it.

8. **Upstream integration: #51**
   - Deck Shelves 3.5 = API v5. Migration guide says v5 removed
     `registerFilterType` and `registerSortOption` (plugin code per game is no
     longer allowed), added `apiRange`, typed data providers/fields/aliases and
     condition shapes, and changed lifecycle names (`onUnmount` → `onTeardown`
     per migration doc/table; current integration uses `onUnmount`). v4.x
     package remains available; a build can register with `apiRange` covering
     both majors and branch on `api.version`. Deck Shelves 3.4.x ignores
     `apiRange` and mounts API 4.
   - Current `src/deck-shelves.ts` targets API 4 structurally: manual
     `window.deckShelves.register({name, version, onMount, onUnmount})`, guard
     `api.version < 3`, and uses `registerFilterType`/`registerSortOption`,
     which v5 no longer supports. Existing tests (`tests/deck-shelves.mjs`)
     only exercise a fake v4 API. Maintaining v4 compatibility while adding v5
     requires exposing assignments as typed fields/aliases (or preserving
     shelf sources/sort/filter behavior on both contracts) and not making Deck
     Shelves a runtime dependency.

---

## Per-issue inventory

### #51 Support Deck Shelves API v5 (santojon, 2026-12-29)
- **Reported problem/requirements:** Deck Shelves 3.5 introduced API v5 with
  breaking changes to external filters, sorting and data providers; current
  ThemeDeck integration is no longer mounted by Deck Shelves 3.5. Maintainer
  offers a PR: support v5, preserve v4 compatibility, keep Deck Shelves
  optional, preserve existing shelf sources/filter identifiers/sort options,
  update tests. Suggests official `@deck-shelves/api` package (supports
  optional integrations/lifecycle/apiRange) or existing direct approach if
  preferred.
- **Current evidence/status:** **Missing.** `src/deck-shelves.ts:56-123` uses
  structural `window.deckShelves` host and registers 3 shelf sources, 2 filter
  types, 1 sort option; `api.version < 3` check; `onUnmount` not `onTeardown`;
  no `apiRange`; no data-provider/field/alias or v5 branch. `tests/deck-shelves.mjs`
  fakes API `version: 4` only. `package.json` has no `@deck-shelves/api`.
- **Acceptance criteria:**
  - On Deck Shelves 3.5 (API v5), ThemeDeck registers and remains mounted,
    with no load-order dependency; on Deck Shelves 3.4.x/API v4, existing
    shelf sources/filter IDs/sort behavior still work.
  - Deck Shelves remains fully optional (ThemeDeck works when not installed,
    no hard runtime import/global assumption that breaks without it).
  - Preserve source IDs (`themedeck.with-music`, `without-music`,
    `recent-music`), filter behavior/IDs (`themedeck.has-music`,
    `themedeck.no-music`), and sort ID (`themedeck.recent-music`) or provide
    v5 aliases that keep saved conditions/sorts working.
  - Refresh shelves after assignment changes; clean unregister/teardown and
    re-mount across Deck Shelves restart/plugin reload; no duplicate entries.
  - Tests cover v4 and v5 contracts, optional absence/host-later registration,
    migration aliases, and teardown; docs/README updated.
- **Likely source:** `src/deck-shelves.ts`, `src/index.tsx` call site
  (`startDeckShelvesIntegration(fetchTracks, getSteamLibraryGames)` in
  `definePlugin`), `tests/deck-shelves.mjs`, `package.json`.
- **Actionable/blocker:** Actionable. No hard blocker; needs owner decision on
  dependency policy (add `@deck-shelves/api` vs keep vendored structural
  types) and whether to accept contributor PR. Ask maintainer/contributor for
  the intended v5 package version and whether v5's typed fields can express
  “has music” / “recently assigned” without per-game plugin code; verify
  alias/saved-filter compatibility against Deck Shelves 3.5. Do not merge PR/
  comment yet.

### #50 Store check calls tabs that don't exist, filling Decky log with errors (albertmkarakate, 2026-12-28)
- **Reported problem/requirements:** ThemeDeck 4.2.1, Decky Loader v4.0.0,
  desktop Linux/CachyOS, Steam Big Picture. Decky log/system errors several
  times/second: `TypeError: Object of type ValueError is not JSON serializable`
  from `WSRouter._call_route`; reporter traced `detectStoreFromTabs()`
  (`SP_TAB_CANDIDATES`, 8 names) called from `executeInTab`; only tabs present
  were `MainMenu_uid2`, `QuickAccess_uid2`, `notificationtoasts_uid2`,
  `Steam Big Picture Mode`, `SharedJSContext`. Missing names never answer;
  ThemeDeck's 1 s timeout ends each wait; Decky should also return proper
  error. Suggested fixes: probe names once and remember responsive tabs, or
  remove obsolete names.
- **Current evidence/status:** **Missing.** `SP_TAB_CANDIDATES`
  (`src/index.tsx:486-495`) still probes `SP`, `sp`, `SharedJSContext`,
  `Steam`, `SteamUI`, `MainMenu`, `GamepadUI`, `Library`; `detectStoreFromTabs`
  (`4043-4085`) runs all 8 every time with 1 s `Promise.race`; `refreshStoreContext`
  (`4087-4105`) is scheduled from the 750 ms auto-playback interval
  (`4829`), guarded only by `autoPlaybackStoreProbeInFlight`; no caching of
  working tab names and no `executeInTab` target validation. The unresolved
  calls align with the reported repeated Decky errors. On Steam Deck,
  `SharedJSContext` is known to exist; other target names vary by Steam
  client/platform.
- **Acceptance criteria:**
  - Stop probing absent/invalid CEF targets repeatedly; no repeated Decky
    `WSRouter`/`ValueError is not JSON serializable` errors during idle
    Store/Home/Library navigation. Use only valid targets (e.g.
    `SharedJSContext` and/or tabs actually present via supported Decky/Steam
    APIs), and/or cache successful tab names and negative results with bounded
    retry/backoff; do not regress store detection on Steam Deck or Windows.
  - Keep store detection correct (store pages still select store track;
    Home/Library/ThemeDeck routes do not get stale store state).
  - Add a test proving no periodic probing of nonexistent tabs (or only
    responsive candidates), bounded timeout/cancellation, and store detection
    still works when only `SharedJSContext` responds.
  - Confirm no new log/noise or leaked promises/timeouts on plugin unload.
- **Likely source:** `src/index.tsx` `SP_TAB_CANDIDATES`,
  `detectStoreFromTabs`, `refreshStoreContext`, `startAutoPlaybackCoordinator`
  interval; tests can extend a new JS test (existing tests are standalone
  `tests/*.mjs`).
- **Actionable/blocker:** Actionable, small. No blocker; reporter supplied
  environment and target list. Need preserve `detectStoreFromTabs` fallback
  behavior; consider centralizing route detection to reduce dependence on tab
  probing entirely.

### #48 Ambient music does not stop when store videos play audio (sergiupopescu199, 2026-12-25)
- **Reported problem/requirements:** While ambient music plays on a game store
  page, opening/checking a store video with audio does not stop ambient; it
  plays over video audio.
- **Current evidence/status:** **Missing** (same root gap as #12). No code
  searches/detects Store/Steam media playback or video elements in
  `src/index.tsx`; ambient interruption only reacts to ThemeDeck game/store
  track selection (`captureGlobalAmbientResumeSnapshot`,
  `ambientInterruptionModeRuntime`, `resolveAutoTrackFromContext`). Also no
  option specifically for store-video media detection.
- **Acceptance criteria:** When a Store page video with audio is playing (and
  while it plays), global/ambient music stops/pauses/mutes according to the
  user's chosen behavior (or a new explicit setting), with no overlap; when
  video ends/navigates away, ambient resumes or restarts per chosen mode.
  Does not wrongly stop on muted/autoplay-preview videos or non-Store
  UI without audio; covers Steam Deck Big Picture Store and (if feasible)
  desktop Steam Store; testable with a deterministic media-event hook/DOM
  observer probe.
- **Likely source:** `src/index.tsx` store detection/context (`isStorePath`,
  `resolveAutoTrackFromContext`, `applyAutoPlaybackFromContext`), new
  webview/media observer near store logic; `main.py` not involved unless using
  backend playback (see `USE_BACKEND_PLAYBACK`).
- **Actionable/blocker:** Actionable after Scope/UX decision with #12. Needs
  reporter answers: exact Store video flow and whether it was store-only track
  or ambient/global track playing; expected stop vs pause vs mute/resume;
  whether muted videos should count (see questions below).

### #43 Change library context menu option text (JDLKMR, 2026-11-26)
- **Reported problem/requirements:** Optional suggestion to rename context
  menu entry from `Choose ThemeDeck music...` to `Choose Music...` to match
  other Decky plugins; reporter edits `index.js` locally each update. Owner
  may choose.
- **Current evidence/status:** **Not implemented.** Label still
  `Choose ThemeDeck music...` in menu (`src/index.tsx:2758`), Now Playing
  gear aria/title (`3361`, `3421`), onboarding copy (`6619`), README install
  steps, and AGENTS workflow description. No localization layer on main
  (PR #41 would wrap strings).
- **Acceptance criteria (if accepted):** All user-facing menu/button labels
  consistently say `Choose Music...` (or chosen wording), keeping app-id
  selection and menu ordering (Manage → entry → Properties) unchanged;
  ARIA/title selectors that tests or bridge code query are updated together;
  docs/README (and AGENTS guide if approved) updated; no broken menu patch or
  duplicate entries. If declined, close with rationale.
- **Likely source:** `src/index.tsx` (`insertThemeDeckMenu`, Now Playing
  footer/bridge gear queries, Content help text), `README.md`, `AGENTS.md`
  (only if parent authorizes doc update), PR #46 menu files and PR #41
  localization strings.
- **Actionable/blocker:** Owner decision only; trivial code change but must
  coordinate PR #46/#41 and tests. Ask owner whether to keep “ThemeDeck” in
  label for discoverability vs generic `Choose Music...`.

### #42 Allow 0.25 s increments for start skip sliders (JDLKMR, 2026-11-26)
- **Reported problem/requirements:** Start-skip sliders use 1 s increments;
  allow 0.25 s increments for finer tuning.
- **Current evidence/status:** **Missing.** Global slider (`src/index.tsx:7429-7433`),
  store slider (`7528-7532`), game/route compact slider (`8682`) all use
  `step={1}`, min 0, max 30, value `Math.round(...)`, `valueSuffix="s"`.
  Handlers clamp `0..30` without rounding (`~6368`, `6481`, `8056`), backend
  `clamp_seconds` accepts float (`main.py:56`), normalization passes float
  (`src/index.tsx:1548`, `1618`, `3772-3775`, `3803-3806`), and `applyStartOffsetToActiveTrack`
  sets `currentTime` with a float (`src/index.tsx:1758-1766`). Backend seek
  args (`mpv --start`, `ffmpeg -ss`, `ffplay -ss`, `main.py:220-233`) accept
  seconds but need decimal formatting/precision verification for every player
  path. Note: the `mpg123` backend fallback intentionally ignores start offset
  (`main.py:244-247`), so it cannot honor fractional skips without a separate
  change. `SliderField` display should avoid `Math.round` hiding 0.25 precision.
- **Acceptance criteria:** All three start-skip sliders allow 0.25 s steps
  (e.g., 0.25, 0.5, …), display/persist exact value through `tracks.json`
  (`start_offset`), apply fractional skip on active playback and after
  reload/restart in both browser and backend playback; existing integer values
  still load/round-trip and max remains 30 s (or changes only if coordinated
  with PR #34); tests cover persistence/normalization and rounding/formatting.
- **Likely source:** `src/index.tsx` `SliderField` definitions and handlers
  for global/store/route, `applyStartOffsetToActiveTrack`, backend adapter
  `play_track_backend`/`play_track` in `main.py:200-335`, normalization.
- **Actionable/blocker:** Actionable, small. Coordinate with PR #34, which
  modifies same sliders and raises max to song length. Confirm decimal label
  formatting expected (e.g. `0.25s`) and backend player precision.

### #40 Playlist volume should work when Master Volume Override != 100% (dreadmore0, 2026-11-09)
- **Reported problem/requirements:** Current behavior makes all playlist/song
  volumes ignored whenever Master Volume Override is not 100%. Requests inverse
  priority: if target song volume != 100%, it overrides master (case 1: song
  100% uses master e.g. 35%; case 2: song 45% outputs 45%). Suggests optional
  toggle of which volume gets priority. Also proposes master% × playlist% ×
  Steam Deck volume and allowing boost up to 200% for quiet songs.
- **Current evidence/status:** **Partial / Decision.** Current
  `getEffectiveTrackVolume` (`src/index.tsx:910-917`): `masterVolumeRuntime < 1`
  returns master, else clamp(trackVolume); README explicitly documents override
  semantics. `masterVolume` slider `min=1 max=100 step=1` (`7549-7560`);
  per-game/global/store sliders 0–100 (`7416-7422`, `7515-7521`, `8681`);
  backend `clamp` 0..1 (`main.py:51-52`, `220-287`). No priority toggle, no
  multiplication mode, no boost >100%.
- **Acceptance criteria (depends on chosen design):**
  - Confirm semantic model with owner: either (A) add explicit priority setting
    (`Master overrides tracks` vs `Track overrides master` vs `Multiply`);
    default should preserve existing 4.2.1 behavior for existing users, or clearly
    document breaking change. (B) If multiply: output volume =
    effective master × track/scope volume (clamped 0..1 unless boost approved),
    including updates to active audio and backend player and README.
  - Per-game, global ambient, and store controls all obey same rule;
    `applyVolumeToActiveTrack`/`applyMasterVolumeToActiveTrack` update live
    without restart; persisted track volumes untouched.
  - If boost >100% included: define safe cap/user warning, implement consistent
    amplification in browser and backend (not clipped to 1.0), and tests.
  - Tests for combinations (master 100/35, track 100/45/0) in both playback
    paths and documentation updated.
- **Likely source:** `src/index.tsx` `getEffectiveTrackVolume`,
  `masterVolumeRuntime`, `applyVolumeToActiveTrack`,
  `applyMasterVolumeToActiveTrack`, sliders/handlers; `main.py` `clamp`,
  player command volume scaling.
- **Actionable/blocker:** Decision needed from owner/product (reporter gave
  alternatives, not a single spec) plus answer on >100% boost and backward
  compatibility. Large-ish only for boost; multiply/toggle is bounded. Pair
  with #38.

### #38 Option for separate ambient music / game music volume sliders (kuba-orlik, 2026-11-06)
- **Reported problem/requirements:** Wants separate volume for game music and
  ambient music: ambient at 10%, game at 50%. Reports only seeing ambient
  slider while game music blasts at 100%; lowering master to 50% lowers both.
- **Current evidence/status:** **Partial.** Per-game volume exists in Playlist
  settings (`src/index.tsx:8681`, saved via `set_volume`), global ambient
  volume (`7416-7422`) and store volume (`7515-7521`) exist, so per-game 50% is
  possible but hidden/not global; default game track volume is 1.0 and there is
  no global game-music slider/default. Master override overrides all rather
  than mixing. Reporter may be on an older version or missed per-game control.
- **Acceptance criteria:** A clear global control for ambient music level and
  game music level (and decision for store music: separate or grouped with
  game), so ambient 10% / game 50% works without manually editing every game;
  per-game overrides remain possible and are not silently lost; store/global
  scopes behave predictably; live volume changes affect active track; persisted
  preferences survive restart; README explains precedence with master override
  (coordinate with #40); tests cover scope defaults and per-game overrides.
- **Likely source:** `src/index.tsx` volume settings UI (`PanelSection` around
  7352-7570), `getEffectiveTrackVolume`, `getTrackVolumeForPlaybackState`,
  `applyVolumeToActiveTrack`, localStorage preference helpers; backend already
  stores per-track volume, may add default game volume preference/frontend
  only application.
- **Actionable/blocker:** Decision on UX/precedence with #40; otherwise
  bounded. Ask reporter to confirm whether per-game Volume slider in Playlist
  settings was visible in their version and whether they want a global default
  in addition to per-game overrides.

### #23 Non-Steam games in auto-download (realfarriswheel, 2026-07-12)
- **Reported problem/requirements:** Auto-download music for library only grabs
  Steam games and skips Non-Steam games.
- **Current evidence/status:** **Missing backend support.** `main.py`
  `_read_steam_library_games` scans localconfig and appmanifests only; no
  `shortcuts.vdf` parsing anywhere. Frontend `loadLibrary` scans
  `SteamClient.Apps`/`appStore` collections and may include non-Steam shortcuts
  if Steam exposes them, but backend scan/tests and auto-assign reliance mean
  behavior is incomplete/unreliable. Open PR #32 implements binary
  `shortcuts.vdf` reader, backend call, UI toggles, launcher filtering and
  tests; it is DIRTY and older than current main, closes #23.
- **Acceptance criteria:** Bulk auto-assign can include non-Steam shortcuts from
  all Steam users' `shortcuts.vdf` (multiple users/libraries; Linux Deck and
  Windows; avoid duplicates/negative IDs where app IDs are generated);
  launcher/app shortcuts (EA, Ubisoft, Rockstar, etc.) can be skipped via
  option; names cleaned for search; manual per-game assignment still works;
  existing Steam-only behavior unchanged; tests for parser/vdf edge cases,
  launcher detection, dedupe, missing file; reporter-visible game list shows
  shortcuts and auto-download assigns music to them.
- **Likely source:** `main.py` `_read_steam_library_games`, `get_local_file_roots`
  / new shortcut reader, `src/index.tsx` `loadLibrary`, auto-assign UI
  (`7135-7350`), tests. Reuse/rebase PR #32.
- **Actionable/blocker:** Actionable; no true blocker. Rebase PR #32; verify
  frontend library representation (32-bit unsigned IDs/negative shortcut IDs)
  and Windows paths. Ask reporter for example shortcut names, whether they
  appear in “Show games without music”, and Deck/Windows/Steam version.

### #21 Double songs (Mromerolillo, 2026-07-09)
- **Reported problem/requirements:** “Sometimes the plugin automatically
  downloads game songs that play over the ones already assigned.”
- **Current evidence/status:** **Unclear / likely guard exists but need repro.**
  `_append_track` intentionally supports playlists and avoids duplicate exact
  paths (`main.py:447-456`); bulk auto-assign filters `!latestTracks[appid]`
  and rechecks after search (`src/index.tsx:6000-6220`); manual Download & Add
  appends by design. Could be old version pre-4.0/3.x, a different assignment
  key (shortcut/negative or missing app ID), both tracks in playlist advancing
  over each other (expected playlist behavior), duplicate downloads with
  different filenames, or an auto-download feature from another PR/branch.
  No logs/repro provided.
- **Acceptance criteria (after repro):** Reproduce the reported sequence and
  identify whether it is (a) auto-assign assigning despite existing track,
  (b) duplicate playlist entry, (c) overlapping playback from two audio paths/
  global+game/store, or (d) expected playlist behavior; fix root cause so an
  existing assignment is never replaced/overlapped by automatic download
  without explicit user action; add regression test (backend idempotence and
  frontend skip/overwrite behavior); if intended playlist behavior, clarify UI
  (“Download & Add” vs replace) and close.
- **Likely source:** `src/index.tsx` `handleBulkAssign` / `handleYouTubeDownload`
  / normalization; `main.py` `_append_track`, `set_track`,
  `_download_youtube_audio` (calls `set_track` after download), playlist
  playback `playlistForScope`/`movePlaylist`; possibly `playTrack` overlap
  guards.
- **Actionable/blocker:** Blocked on reporter repro (version, exact trigger,
  whether auto-assign/bulk or per-game download, assigned song vs downloaded
  song, UI/tracks.json sanitized example, logs). Not blocked by effort.

### #19 Slight lag when audio stops (Tears0fCyanide, 2026-06-13)
- **Reported problem/requirements:** Minor regression: older versions stopped
  audio immediately after game launch; now audio hangs ~1–1.5 s after launch
  for fast-loading games (e.g., Stardew Valley) while heavy games (Monster
  Hunter World) stop almost immediately.
- **Current evidence/status:** **Partial/needs reproduction.** Current launch
  logic has explicit `LaunchStopMode` (`launch_start` default vs
  `game_started`) and `LAUNCH_FINISH_FALLBACK_MS = 8000`, polls running games
  every `RUNNING_APP_POLL_MS = 1250` plus Steam app subscriptions and 250 ms
  menu poll; `setRunningGameAppId` stops playback with fade (8 × 40 ms =
  320 ms) (`src/index.tsx:486-490`, `2400-2530`, `1400-1435`, `6630-6810`
  UI). Fast games may change launch state detection timing; logging exists
  (`stop_playback_invoked` and playback start logs) and launch mode option may
  mitigate if set to `launch_start` vs `game_started`. Issue predates v4.x but
  still open; no version/settings details.
- **Acceptance criteria:** Reproduce with fast-launching and slow-launching
  games; define acceptable stop latency; ensure default `launch_start` stops
  music at the first reliable launch signal (not waiting for game-started poll
  or fallback), while `game_started` still waits as documented; fade ≤
  configured expected behavior; verify no double-stop/restart or ambient resume
  during launch; add timing/log-based regression test if feasible and document
  setting. If behavior is expected polling limit, explain and consider reducing
  latency/using Steam event subscription.
- **Likely source:** `src/index.tsx` `RUNNING_APP_POLL_MS`,
  `LAUNCH_FINISH_FALLBACK_MS`, `readRunningGameAppId`,
  `setRunningGameAppId`, `startRunningGameWatcher`,
  `stopPlayback` fade/timing, launch stop settings UI.
- **Actionable/blocker:** Needs reporter details (version when “older versions”
  worked, current version, launch stop setting, background music setting,
  game installed on internal/SD, logs), and ideally on-device timing test.
  Bounded once reproduced.

### #17 Tracks to play before other tracks / loop points (All-StarsDev, 2026-05-27)
- **Reported problem/requirements:** Some tracks have intros/outros unsuitable
  for whole-track looping. Wants either an intro track played before a looped
  track, or loop points specifying where to loop; loop point selection should
  be more precise than 1-second start skip.
- **Current evidence/status:** **Missing loop points/intro sequencing.**
  Playlists (up to unlimited songs, advance in order, loop playlist toggle)
  exist (`additional_tracks`, `AssignedPlaylist`, `playlistForScope`,
  `movePlaylist`, README “Build and adjust playlists”), and per-track start
  skip 0–30 s exists, but no per-song loop-start/loop-end points, no
  intro-then-loop sequence behavior, no end-skip, and playlists advance
  through songs rather than looping a designated later track. Open PR #34
  (“Loop a section of each game's track with fades”) adds clip length starting
  at start skip with fades, per-game override, start-skip max to song length,
  and backend `clip_length`; it overlaps loop-section part but not arbitrary
  out points or intro tracks. It is open/DIRTY.
- **Acceptance criteria:** Decide product shape:
  - Either **loop points** (per track: loop start and loop end in seconds or
    sub-second precision, validated start < end <= duration; browser seeking
    and backend playback loop behavior; persistence/backward compatibility) OR
  - **intro track / play-once-then-loop** (playlist or per-scope setting:
    designate tracks that play once before entering a looped track; UI to set
    order/role; survives reload; clear behavior with loop off/single track).
  - If PR #34 lands, ensure its clip-length UI/model and new #17 fields don't
    conflict and existing start skip/loop settings remain compatible; tests
    for seeking/looping boundaries and backend; documentation.
- **Likely source:** `src/index.tsx` playlist/playback (`playlistForScope`,
  `selectedPlaylistTrack`, `movePlaylist`, `playTrack`, audio loop/timeupdate
  handling, sliders 7416-7540, 8681-8683), `AssignedPlaylist`, `main.py`
  playlist methods (`_playlist_entries`, `_keep_playlist_entries`,
  `set_start_offset`/loop/player args) and storage schema. Coordinate PR #34.
- **Actionable/blocker:** Actionable but needs product decision and detail on
  precision/UX; not blocked by effort. Coordinate PR #34 and #42. Ask reporter
  for preferred model and examples/loop timestamps.

### #15 Navidrome (Subsonic API) server integration (TesterHere06, 2026-05-15; 1 comment)
- **Reported problem/requirements:** Keep tracks on a Navidrome/Subsonic server
  (e.g., Museck plugin can retrieve songs); wants to use those tracks as theme
  music since server is nearby. Comment adds: maybe ability to use yt-dlp for
  links other than YouTube, e.g. Bandcamp.
- **Current evidence/status:** **Missing both parts.** ThemeDeck supports local
  audio files (`list_directory`, `AUDIO_EXTENSIONS`) and YouTube via yt-dlp
  search/preview/download. `main.py:_normalize_youtube_url` rejects non-YouTube
  hosts (`Only YouTube links are supported`); `search_youtube` uses
  `ytsearch`; download/persist metadata includes youtube_id. No Subsonic/
  Navidrome client, no credentials/settings, no remote streaming/download
  caching. PR #30 speeds YouTube download/preview only (DIRTY).
- **Acceptance criteria (split):**
  - **Non-YouTube yt-dlp links:** input URL (Bandcamp/etc.) accepted for
    preview/download/assign with host allow/validation dress, no YouTube-ID
    assumptions; metadata/thumbnail handling degrades gracefully; failures
    show actionable errors; works on local files and playlist append; tests
    with fake yt-dlp invocation; docs update.
  - **Navidrome/Subsonic:** configurable server URL/username/password or token
    stored securely (not in logs/tracks public exports if avoidable); browse or
    search songs/albums/artists or direct stream/download; choose track and
    assign to game/global/store/playlist; playback must work with browser
    audio/backend cache/download; handle server unreachable/TLS/auth errors;
    prefer direct stream URL or download to managed ThemeDeck dir (decide
    offline behavior); test with mocked Subsonic endpoints; docs.
  - Keep secrets out of diagnostic logs, README, and backlog artifacts.
- **Likely source:** `main.py` `_normalize_youtube_url`,
  `_prepare_youtube_preview`, `_download_youtube_audio`, new Subsonic client/
  settings/callable; `src/index.tsx` `ChangeTheme` search/download UI and
  settings; `main.py` `get_yt_dlp_status`/download functions; tests.
- **Actionable/blocker:** Actionable, split into two groups. Need reporter/
  owner decision on Navidrome access method and requirements: direct stream
  URL vs Subsonic API with credentials, auth type (API key/token/password),
  caching/download vs streaming, playlist/library browsing expectation, TLS/
  local network constraints, and explicit list of desired non-YouTube sites.
  Ask whether direct URL yt-dlp support alone would help immediately. Do not
  ask reporter for secrets in public issue.

### #13 Music selection near top / quicker changes / store music on Home (Warrior-Wanderer, 2026-05-03)
- **Reported problem/requirements:** Three points: (1) wish selecting music
  for main library/store pages more convenient; Audio Loader had quick
  dropdown of downloaded tracks; ThemeDeck requires clicking folders and
  folder directory isn't saved (always starts at `/var/home`); (2) music
  selection tabs should be toward top instead of scrolling in plugin tab;
  (3) store music continues playing when going to library via Home button,
  stops only when using Esc/B/Circle back.
- **Current evidence/status:** **Partial.**
  - Placement/quick search: Current `ChangeTheme` page is one compact picker
    with “Search YouTube • Add music” first (`src/index.tsx:8241`), no old tabs;
    playlist and settings/files/storage are collapsed buttons, so the
    scroll-to-selection complaint is largely obsolete on 4.2.1. Still no quick
    dropdown/select of all previously downloaded local tracks; only
    `AssignedPlaylist` lists currently assigned songs (`3428-3459`), and local
    browser has folder buttons + file grid. Directory always initializes to
    home (`initBrowser` lines 7764-7781; `get_local_file_roots`/
    `list_directory` in `main.py:849-900`) — no saved last directory.
  - Store music on Home: `isStorePath()` uses `storeContextActive ||
    isStorePathSync()` (`4041`); broad `detectStoreFromWindowState`/DOM probe/
    tab probe (`3868-4085`) can retain true from a retained store window/iframe
    or DOM href. `resolveAutoTrackFromContext` checks `isStorePath()` and
    returns store track before global (`4304-4340`). The hover route rule
    (`isHoverPlaybackRoute`, ~`4140-4146`) already notes concrete Home/Library
    route must win over broad store false positives, but auto-play store
    selection lacks that authority; 750 ms polling (`4829`) means stale state
    can persist. Likely fixable; needs repro confirmation on 4.2.1.
  - #13's reporter may be on older UI/version; don't close until store routing
    bug resolved/clarified.
- **Acceptance criteria:**
  - Route bug: leaving Store to Home/Library (via Steam Home button, not only
    Back) switches away from store-only track to the correct game/global/hover
    track within one poll/transition; no stale store context from retained
    store windows/frames/DOM links; both browser and backend playback; add
    test for stale store signal vs concrete Home/Library route.
  - UX: remembered last local directory per scope/user (or global) so reopening
    Browse local files starts there (fallback home if unavailable), plus a
    quick picker of available downloaded/local tracks (assigned/all downloads)
    or documented decision. Search/selection remains near top; validate on
    Deck controller navigation.
- **Likely source:** `src/index.tsx` `isStorePathSync`/`isStorePath`/
  `detectStoreFromWindowState`/`detectStoreFromTabs`/`refreshStoreContext`/
  `resolveAutoTrackFromContext`/`applyAutoPlaybackFromContext`;
  `ChangeTheme` `initBrowser`/`refreshDirectory`/local files/YouTube panel;
  `main.py` `get_local_file_roots`/`list_directory`; localStorage preference
  helpers.
- **Actionable/blocker:** Split into actionable bug fix (store stale route) and
  bounded UX enhancements. Needs reporter current version and reproduction
  details for Home-button store music, and UX confirmation (quick picker source,
  whether per-game folder persistence needed). Not blocked by effort.

### #12 Option to mute/pause Ambient/Store-Only Theme when video plays (NedVedSed, 2026-05-01)
- **Reported problem/requirements:** Wants ThemeDeck to pause itself whenever a
  video or audio plays in Game Mode; likes ambient/game page transitions but
  ambient doesn't stop for videos/audio.
- **Current evidence/status:** **Missing media detection.** Existing global/
  ambient interruption option handles when game/store music interrupts ambient
  (`ambientInterruptionMode` stop/pause/mute, UI label “Global/ambient
  interruption behavior”, `src/index.tsx:6985-7045`), and store-only track
  toggle/default ambient disable-store exists (`6962-6980`). There is no
  detection of arbitrary Steam UI video/audio playback (Store trailers, menu
  videos, webviews) to pause/mute ambient. #48 is same bug specifically for
  Store videos. No tests for media interruption. `ambientInterruptionMode`
  default `stop`; pause/mute preserve resume snapshot for global ambient
  (`captureGlobalAmbientResumeSnapshot`, `getGlobalAmbientResumeTime`,
  `1236-1330`) — reusable for media interruption.
- **Acceptance criteria:** Add opt-in setting (default preserving current
  behavior) to pause/mute/stop ThemeDeck ambient (and possibly store-only? scope
  decision) when a video/audio element is actively playing audible media in
  Steam UI/Store; resume/restore behavior per chosen mode when media pauses/
  ends/navigates; ignore ThemeDeck's own shared audio/preview/visualizer
  elements to avoid self-trigger loops; ignore muted/zero-volume media
  (decide with reporter); work in Game Mode Big Picture and Store; clear tests
  for detection/ignore-self/resume; docs/README update; integrate with #48 and
  existing interruption preference without breaking game/store track logic.
- **Likely source:** `src/index.tsx` ambient interruption snapshot helpers
  (`captureGlobalAmbientResumeSnapshot` etc. lines ~1236-1330),
  `resolveAutoTrackFromContext`/`applyAutoPlaybackFromContext`,
  `ambientInterruptionMode` UI ~6985-7045, `ensureAudio` shared audio
  (`window.__themedeckSharedAudio`) and preview audio refs; new media observer
  over Steam documents/webviews/store view if available.
- **Actionable/blocker:** Actionable once scope/UX decided with #48. Needs
  reporter details: which videos/audio trigger it (Store trailers? Steam menu
  videos? browser/YouTube? game launch intro?), desired mute vs pause vs stop,
  whether all ThemeDeck music or only ambient/store should pause, version.
  Not blocked by effort.

---

## Prioritized bounded implementation groups

### Group 0 — Quick correctness/maintenance (small, mostly independent)
1. **#50**: Stop probing nonexistent CEF tabs periodically (cache responsive
   targets / restrict to valid tabs like `SharedJSContext`, add negative-cache
   or route-based store detection), with logs/show no repeated Decky errors;
   add test. Likely low-risk and highest visible annoyance.
2. **#13 store-route bug**: Make concrete Home/Library router route authoritative
   in `isStorePath` / auto-play selection; ignore retained Store frames/windows
   for store-track selection; test route transition store → Home/Library.
3. **#42**: 0.25 s start-skip step across three sliders and fractional display/
   persistence; verify backend/browser seek precision. Do together with or
   before PR #34 to avoid conflicts.
4. **#43**: Decide label rename; update all labels/ARIA/docs/tests in same
   change; coordinate PR #46/#41.

### Group 1 — Volume model (design once, then bounded)
5. **#40 + #38**: Hold owner/product decision; implement one coherent model:
   separate ambient/game/store global levels × per-track volumes, priority
   toggle / multiply behavior, optional master. Keep >100% boost as a separate
   follow-up unless explicitly approved (browser/backend gain work). Update
   README/tests. This resolves both issues together.

### Group 2 — Library & auto-download correctness
6. **#23**: Rebase/review PR #32 (shortcut VDF reader, toggles, launcher
   filtering, tests) onto main; verify frontend library/ID behavior; update docs.
7. **#21**: Obtain reporter repro; add regression tests around auto-assign skip
   and playlist append/overlap; fix whichever path allows duplicate/overlap.
   Audit PR #35/#33 interactions before adding new automatic paths.
8. **#13 UX remainder**: Persist last local directory; add quick picker of
   downloaded/local tracks if approved; confirm UI already addresses top
   placement. Can follow store-route fix separately.

### Group 3 — Media-aware interruption
9. **#12 + #48**: Implement opt-in media detection (Store video first; scope to
   ambient/global + store) using existing stop/pause/mute snapshot model;
   ignore own audio/muted media; tests and README. Split Store-specific
   detection/reporter validation from general Game Mode media if needed.

### Group 4 — Playback/playlist enhancements
10. **#17 + PR #34 + #42**: Decide loop model (clip length vs arbitrary loop
    points vs intro track + loop); coordinate/close/supersede PR #34; implement
    validated loop points/intro semantics with backend+browser persistence and
    tests. Keep #42 step work compatible.
11. **#19**: Reproduce launch stop latency with fast/slow games and launch
    settings; tighten event-based stop or document/behavior; add timing test if
    practical.

### Group 5 — Source integrations & upstream maintenance
12. **#51**: Owner decides dependency/approach; implement v5 + v4 compatibility
    via API package or structural v5 branches; preserve optionality, source/
    filter/sort IDs, aliases; tests for both contracts; README. Can accept
    contributor PR after review.
13. **#15**: Split: (a) non-YouTube yt-dlp URL support (bounded, can do after
    PR #30/rebase); (b) Navidrome/Subsonic integration requires spec/security
    design and settings UI; implement mocked tests and docs. No secrets in
    issues/logs/exports.

### Existing PR coordination summary (do not merge yet)
- **PR #46** (`src/app-menu-hook.ts`, `src/index.tsx`, tests): overlaps #43 label
  and menu hook; DIRTY. Current main already has #47 `BuildManageSubmenu`
  patch; determine whether PR #46 is still needed/superseded before touching
  menu code.
- **PR #41** French localization (`src/i18n.ts`, `src/locales/fr.ts`, many
  strings): touches nearly all UI text including #43/#42/#38/#13 strings and
  README; coordinate translations/tests; not an issue implementation itself.
- **PR #37** bulk remove/cleanup (depends on #36): overlaps storage/auto-assign
  UX; keep endpoints/tests consistent with #23/#21/#35.
- **PR #36** now-playing play bar + D-pad choices: overlaps settings UI where
  #40/#38/#43/#13 controls live; watch merge conflicts and button/radio patterns.
- **PR #35** auto-download newly installed games (depends #32/#33): increases
  automatic assignment paths; must honor #21 skip/exclude guarantees.
- **PR #34** clip loop/fades (overlaps #17/#42; DIRTY): decide extend vs
  supersede for loop points/intro.
- **PR #33** smarter search (overlaps auto-assign #23/#21 area; DIRTY):
  adds Wikidata/network dependency and search changes; evaluate independently.
- **PR #32** non-Steam shortcuts (closes #23; DIRTY): primary implementation to
  rebase/reuse.
- **PR #30** faster YouTube preview/download (DIRTY): overlaps #15 downloader
  path and PR #33/#34; check later.

## Concrete questions for reporters / owner

Reporter questions should be posted as issue comments **later**, not in this
task; keep them concise, ask for sanitized logs (no tokens/paths/cookies).

- **#51 (to maintainer/contributor and owner):** Which `@deck-shelves/api`
  version should ThemeDeck target, and is adding that dependency acceptable
  given Deck Shelves must stay optional? Can you confirm v5 typed fields/aliases
  preserve existing saved filter IDs (`themedeck.has-music`, `no-music`) and
  sort ID (`themedeck.recent-music`) and that v4 + v5 can coexist in one build?
  Owner: do you want to accept a contributor PR for this?
- **#50 (reporter):** Confirm whether errors persist with ThemeDeck 4.2.1 on
  Steam Deck / Windows and whether only `SharedJSContext` exists; any Decky
  update changed? (You supplied target list; enough to implement, but useful for
  verification.)
- **#48 (reporter):** Which track was playing (Store-only track vs global/
  ambient)? Which Steam version/Deck or desktop? Does the Store trailer video
  start automatically or after pressing play? Should ThemeDeck pause and resume
  ambient after the video, or just stop/mute? Are muted videos supposed to
  count? (Same answers feed #12.)
- **#43 (owner):** Accept rename `Choose ThemeDeck music...` → `Choose Music...`
  everywhere (menu, Now Playing gear, docs), or keep ThemeDeck branding? If
  accepted, coordinate PR #46/#41 and docs/AGENTS wording.
- **#42 (reporter/owner):** Should the value display show decimals (e.g.,
  `0.25s`)? Is 0.25 s step sufficient or do you want 0.1 s? Keep 30 s max or
  extend to song length (as PR #34 proposes)?
- **#40 (reporter/owner):** Pick behavior: (1) add a priority toggle between
  master and per-song volume, (2) multiply master × song, or (3) change default
  to song-overrides-master? Should existing 4.2.1 users keep old behavior by
  default? Do you need >100% boost, and are you okay with clipping/risk limits?
- **#38 (reporter):** Did you see the per-game **Volume** slider in Playlist
  settings? Would a global “Game music volume” slider/default (with per-game
  overrides) solve it, or do you need independent ambient and game master
  sliders? How should Master Volume Override interact (see #40)?
- **#23 (reporter):** Does “Show games without music” list your non-Steam
  shortcuts? Which launcher/games and platform (Deck/Windows)? Can you share
  sanitized shortcut names (no paths)? Did manual assignment work for them?
- **#21 (reporter):** Which ThemeDeck version? Did this happen via bulk
  auto-assign or tapping Download on a game? Were both songs in one playlist or
  separate scopes (game/ambient/store)? Does rerunning auto-assign reproduce it?
  Share sanitized `tracks.json` entries/log lines showing download/assignment
  (no usernames/paths).
- **#19 (reporter):** Which ThemeDeck version was “older” and which are you on
  now? What is your launch stop setting (`launch start` vs `game started`) and
  background-app music setting? Is it Big Picture/Gaming Mode or desktop?
  Sanitized log lines with `stop_playback_invoked`/`playback`
  timestamps for a fast vs slow game would pin the delay.
- **#17 (reporter):** Prefer intro track then loop another track, or per-track
  loop start/end points? What precision/points did you have in mind (examples),
  and is this per game/playlist? Does PR #34's clip-length loop model fit, or
  do you need arbitrary end points + intro sequencing?
- **#15 (reporter):** Which Navidrome/Subsonic connection/features do you need:
  direct stream/download URLs or API login (token/password), searching/
  browsing library or pasting a song link, caching/offline playback? For
  non-YouTube yt-dlp links, which sites besides Bandcamp? Do not share server
  credentials in the public issue.
- **#13 (reporter):** Are you on 4.2.1? For the Store music on Home bug: are
  you using a **Store-only** track or ambient/global track, exact path (Store →
  Home button → Library), and is it still reproducible? For UX: should ThemeDeck
  remember the last local folder per scope and offer a quick picker of all
  downloaded files (not only assigned)?
- **#12 (reporter):** Which videos/audio should interrupt music (Store trailers,
  Steam menu videos, YouTube/browser, game launch videos)? Pause, mute, or stop
  ambient/global — and should store-only/game tracks also pause? Should it
  resume afterward? Which ThemeDeck version?

## Verification / outstanding for this backlog

- This inventory is documentation only; no GitHub posts, no code edits, no
  device access, no PR merges.
- Snapshot files were fetched with paginated issue comments; all 14 open issues
  had 0 comments except #15 (1 comment), captured. All 9 open PR bodies/files
  captured.
- Next step: parent/owner selects groups, answers product decisions, obtains
  reporter answers above, then implement/test group by group; update this file
  and snapshot references as issues are verified/closed.
