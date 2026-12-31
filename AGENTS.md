# ThemeDeck project guide

Read this file and `PROGRESS.md` at the start of each session. At the end, update `PROGRESS.md` with completed work, decisions, verification, outstanding tasks, and the paths or release references needed to resume. Update this guide when architecture, coding conventions, or repeatable workflows change. Keep credentials out of both files.

## Architecture and coding rules

- ThemeDeck is a Decky Loader plugin. `src/index.tsx` is the Steam UI frontend; `main.py` is the Python backend. On Deck, assignments live in `/home/deck/homebrew/settings/ThemeDeck/tracks.json`; frontend preferences use `themedeck:*` keys in SharedJSContext localStorage. Preserve existing user settings and assignments.
- Use `getRouterPath()` for Steam routes; Big Picture’s browser pathname can stay `/index.html`. Hover detection uses `startHoverPlaybackWatcher`, `tileAppIdFromElement`, and `isHoverPlaybackRoute`. Hover music is opt-in (`themedeck:hoverPlay`); `themedeck:hoverShowNowPlaying` defaults on. Shared playback is available at `window.__themedeckSharedAudio`.
- The hover watcher retains `hoveredGameElement`; the compact hover strip portals into that tile's document and follows its top edge without accepting input. It includes a blue border, shared audio visualizer, and title marquee. Keep the full game-page card separate.
- Keep Deck Shelves optional (`src/deck-shelves.ts`). Game context-menu patches must coexist with Steam and other plugins, use the selected game’s app ID, and clean up on unload. In `patchAppMenuCreation`, current clients insert a sibling after `BuildManageSubmenu`; older clients retain the render fallback. The user-facing order is **Manage → Choose ThemeDeck music... → Properties...**; other plugins can add intervening entries. Check Home Start, Library Start, and game-page gear separately.
- Do not commit incidental `.baseline/`, staging directories, downloaded media, vendored local tools, or release ZIPs with source changes.
- Settings navigation: `QuickSettings` is the Decky panel; `/themedeck/settings` uses `SettingsLayout` and categorized `Content`. Keep single-choice controls on the shared native `SettingsChoice` dropdown, preserve existing preference keys, and register specific routes before `/:appid`.
- Automatic restore (`restore_song_backup`/`list_song_backups`, `SongBackup`) validates backup ZIPs and extracts under managed `downloads/restored/`; updater (`check_plugin_update`/`prepare_plugin_update`, `PluginUpdateBanner`) checks the fixed GitHub stable release, verifies digest/ZIP, backs up plugin files, and hands the staged `file://` ZIP to Decky Loader's `utilities/install_plugin`/`confirm_plugin_install` (plugin backend is unprivileged and cannot replace root-owned plugin files). Update checks must use `_plugin_https_context()` because Decky's embedded Python lacks default CA paths. Never test restore/update on personal assignments without owner approval; use temp fixtures/mocks.

## Live Steam Deck testing

- Use the owner-authorized `deck` SSH account on the LAN. Ask the owner for the current address; see `PROGRESS.md` for the deployed state. The Deck must be awake; live UI inspection also requires Gaming Mode and CEF remote debugging on Deck loopback port 8080.
- From a local terminal: `ssh -N -L 127.0.0.1:18047:127.0.0.1:8080 deck@DECK_IP`. Leave it open. Use an authorized SSH key or enter the owner-supplied password at the prompt. `curl -fsS http://127.0.0.1:18047/json` lists the live CEF targets. Connect a Chrome DevTools Protocol client to the target’s `webSocketDebuggerUrl` through the forwarded localhost port; obtain fresh target IDs after a reload.
- Use **Steam Big Picture Mode** for visible UI, `Input.dispatchKeyEvent` for navigation, and the focused tile’s `onMenuButton` for its Start action. Use **SharedJSContext** for Decky state; the main document is `SteamUIStore.WindowStore.GamepadUIMainWindowInstance.BrowserWindow.document`.
- Copy test files with `scp` to a writable staging location on Deck. Back up the installed file before replacing it with `sudo install` under `/home/deck/homebrew/plugins/ThemeDeck`; restart with `sudo systemctl restart plugin_loader`. Record what was actually installed and the backup location. End the tunnel when done.

## Releases

1. Bump `package.json`, run `npm run stamp` (updates `src/build-info.ts`), then `npm run build`.
2. Run each test script separately: `for f in tests/*.mjs; do node "$f" || exit 1; done`; likewise run each `tests/*.py` with `python3`. Record failures explicitly.
3. Keep `README.md` a detailed, task-oriented user guide with the existing screenshot, installation instructions, and current features. Link to `releases/latest` for the package and keep dated release notes on GitHub Releases.
4. Run `node scripts/sync-release.mjs`. ZIP `ThemeDeck/` from inside `release/`, excluding `.DS_Store`, and validate with `unzip -tq`.
5. When publishing is authorized, commit, tag `vX`, push branch and tag, and attach `ThemeDeck-vX.zip` to the GitHub release. Document fixes, testing, and installation. Mark stable releases Latest; use prerelease for betas.
