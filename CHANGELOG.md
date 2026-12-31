# Changelog

## 4.5.3 - 2026-12-31
- Adopts Deck Shelves feedback from santojon: "Games without music" reads Steam's `appStore.allApps` when available (with older `m_mapAppOverview`/backend fallback), reports a failed first assignment read so Deck Shelves retries, removes duplicated `ThemeDeck:` field prefixes and duplicate filter entry, and adds Brazilian Portuguese names via `registerTranslations`. Source/filter/sort/field IDs and optional Deck Shelves integration are unchanged.

## 4.5.2 - 2026-12-31
- Adds a permanent **ThemeDeck version** panel at the top of quick settings showing version, build date, latest-version status, and a check/update button; its update button opens the expanded settings directly to **Updates**.
- Adds an **Updates** settings category and moves YouTube support status, yt-dlp update, and Firefox cookies there from Support & about; the expanded settings version panel can perform the update.

## 4.5.1 - 2026-12-31
- Fixes one-click updates by preparing the verified release ZIP and handing it to Decky Loader's native installer, instead of trying to write root-owned plugin files from the unprivileged ThemeDeck backend.
- Preserves the pre-update plugin backup and updates Decky Loader's normal plugin permissions and reload flow.

## 4.5.0 - 2026-12-31
- Splits backup controls into their own **Backup & restore** settings category directly below **Music & library** (renamed from **Music & storage**); song-storage cleanup stays in Music & library.
- Adds automatic restore from ThemeDeck backup ZIPs, including validation, audio extraction into managed storage, playlist/settings restoration, missing-audio warnings, and rollback on failure.
- Checks GitHub for new stable ThemeDeck releases and shows an update alert with a one-click update button at the top of both quick and full settings; updates download with checksum verification, back up the installed plugin, validate files, and restart Decky Loader.
- Adds current Steam Deck screenshots for the compact hover Now Playing strip, game-page Now Playing card, and reorganized settings page.

## 4.4.0 - 2026-12-31
- Adds a compact quick-access panel: master volume first, playback switches, ambient/Store shortcuts, and Open Settings.
- Adds a full-page settings screen with Playback, Appearance, Volume, Music & storage, and Support & about categories.
- Uses native Steam dropdowns for single-choice settings instead of text-based radio markers.
- Moves diagnostics and build details to Support & about; hides advanced explanations behind More info.
- Removes duplicated ambient/Store playlist editors in favor of the shared music chooser while preserving existing preferences and assignments.
- Makes card positioning conditional on card visibility and bulk assignment a scope selection plus Start/STOP controls.

## 4.3.1 - 2026-12-30
- Replaces the full-size hover Now Playing card with a compact strip inside the top of the selected game poster.
- Adds a blue outline, audio-reactive equalizer, and scrolling song titles to keep hover playback readable over varied artwork.
- Keeps poster navigation unobstructed and preserves the full Now Playing card on game pages.

## 4.3.0 - 2026-12-30
- Fixes stale Store routing and log spam: ThemeDeck no longer probes obsolete tabs and leaves Store music when returning to Home/Library (#13, #50).
- Allows 0.25-second steps for all start-skip controls while preserving 0–30 second ranges (#42).
- Remembers the last local music folder and adds **Reuse downloaded music** for quickly assigning existing ThemeDeck downloads (#13).
- Adds optional per-song loop start/end points in 0.25-second steps for game, global/ambient, and Store playlists, with intro-once loop behavior and single-play behavior when looping is off (#17).
- Adds **Master override (legacy)**, **Multiply**, and **Playlist priority** volume modes plus separate game, ambient, and Store level multipliers; levels stay capped at 100% (#38, #40).
- Adds opt-in pause or mute of ambient and Store music when accessible audio/video plays in Steam; ThemeDeck's own audio is ignored (#12). Cross-origin Store pages that block document access cannot be observed (see #48).
- Stops launch music promptly at launch start (faster polling and no fade), and guards bulk auto-downloads from replacing or duplicating an existing or newly made manual assignment (#19, #21).
- Adds optional Deck Shelves API v5 support while preserving v4 compatibility and existing shelf/filter/sort IDs (#51).
- Adds optional Navidrome/Subsonic library search, download, and assignment with token authentication, local credential storage, redacted logs, and caching (#15).
- Accepts public direct media URLs through yt-dlp in addition to YouTube (for example Bandcamp), while rejecting local and private-network URLs (#15).
- Bulk auto-assign can now include non-Steam shortcuts (read from `userdata/*/config/shortcuts.vdf`), behind an "Include non-Steam shortcuts" toggle (on by default) (#23).
- Adds a "Skip launcher and app shortcuts" toggle (on by default) so shortcuts like Battle.net, EA App or Ubisoft Connect are not given game music.
- Cleans shortcut names before searching YouTube (drops tags like "(USA)" or "[GOG]" and trademark symbols).

## 4.1.0 - 2026-12-22
- Adds optional play on hover for game tiles on Home, Recent Games, and in the Library.
- Adds a separate Now Playing card toggle for hover music.
- Fixes Big Picture route detection for hover playback and restores the game music chooser in Steam Client Beta menus.
- Owner reports compatibility with Steam stable on a Steam Deck showing version 3.9.10.
- Published as the latest stable release.

## 3.1.7 - 2026-11-02
- Adds a disabled-by-default, opt-in background-app music setting below the launch stop timing controls (issue #8).
- Allows game/global/store music in the full Steam menu while apps run; stops when gameplay regains focus.
- Preserves default suppression, launch timing, sleep, and Desktop Mode behavior.

## 3.1.6 - 2026-11-02
- Integrates DrRedBird's YouTube support work from PR #28 for issues #25 and #27.
- Installs yt-dlp with recommended dependencies and a checksum-verified managed Deno runtime when needed.
- Adds optional Firefox cookies, disabled by default, with persistent settings and explicit downloader arguments.
- Shows yt-dlp/Deno readiness and actionable sign-in/challenge/403 error guidance.
- Preserves verified fallback selection, OS-update runtime repair, native M4A audio, and song storage management.

## 3.1.5 - 2026-11-02
- Adds song storage management with usage totals, largest-file listing, download/preview/unused filters, and permanent deletion.
- Adds explicit downloaded-file deletion beside game/global/store assignments; clarifies that Unassign music keeps the file.
- Adds cleanup of unused files, cached previews, and missing-file assignments.
- Protects shared assignments, local music outside managed folders, active downloads, and symlink paths during deletion.
- Prevents repeated automatic playback errors for inaccessible files until assignments change or the user retries manually.
- Saves assignments atomically and propagates save failures before deleting files.

## 3.1.4 - 2026-11-01
- Fixes YouTube previews and downloads when FFmpeg or FFprobe is missing by downloading M4A audio directly instead of converting to MP3.
- Preserves existing MP3 tracks and music assignments.
- Verifies downloader runtimes, skips broken installations, and attempts repair when no working runtime is available.
- Displays preview and download errors on the page and records full preview tracebacks in the debug log.
- Includes the Deck Shelves integration and assignment-date improvements described below.

## 3.1.1 - 2026-10-08
- Recovers estimated assignment dates for older YouTube downloads from audio-file creation times when available.
- Preserves recorded assignment dates and marks recovered dates as estimated.
- Leaves local files and downloads without a readable creation date undated; never uses modified/change times.

## 3.1.0 - 2026-10-08
- Adds optional Deck Shelves sources for games with music, without music, and recently assigned music.
- Adds music assignment filters and a most-recently-assigned sort.
- Refreshes shelves after assignments change and supports either plugin load order.
- Records assignment dates for new/replaced tracks; older assignments retain unknown dates.

## 3.0.2 - 2026-09-06
- Stops and releases browser audio and visualizer resources before system sleep.
- Rebuilds playback state after wake and resumes eligible global ambient music.
- Recovers when Steam suspends the audio element but ThemeDeck's playback state is stale.

## 2.5.5 - 2026-04-21
- Adds a "Now Playing" overlay card that displays the active track while browsing game pages.
- Adds a real audio-reactive visualizer synced to active playback.
- Fixes visualizer reliability across game-to-game transitions by rebuilding analysis bindings when sources change.

## 2.4.2 - 2026-02-25
- Prevents global/ambient auto-play while inside ThemeDeck track-assignment screens.
- Stops global ambient playback when entering ThemeDeck assignment routes to avoid overlap during per-game selection.

## 2.4.1 - 2026-02-24
- Prevents ThemeDeck from playing any game/global/store music tracks while Steam is in Desktop Mode.

## 2.4.0 - 2026-02-24
- Adds an optional store-only track that plays only on Steam Store pages.
- Adds store-only track controls for preview, remove, volume, and start-truncation.
- Keeps existing game-page and global/ambient playback behavior while adding dedicated store context routing.

## 1.1.0 - 2025-11-18
- Fixes ThemeDeck context-menu injection so assigning music works again on SteamOS 3.7.17 (Steam Client build date Nov 17 2025).
- Displays build timestamp more clearly in the settings panel and bumps the published Decky version number.
