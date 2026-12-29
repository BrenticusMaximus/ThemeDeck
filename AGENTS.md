# ThemeDeck project guide

Read this file and `PROGRESS.md` at the start of each session. At the end, update `PROGRESS.md` with completed work, decisions, verification, outstanding tasks, and the paths or release references needed to resume. Update this guide when architecture, coding conventions, or repeatable workflows change. Keep credentials out of both files.

## Architecture and coding rules

- ThemeDeck is a Decky Loader plugin. `src/index.tsx` is the Steam UI frontend; `main.py` is the Python backend. On Deck, assignments live in `/home/deck/homebrew/settings/ThemeDeck/tracks.json`; frontend preferences use `themedeck:*` keys in SharedJSContext localStorage. Preserve existing user settings and assignments.
- Use `getRouterPath()` for Steam routes; Big Picture’s browser pathname can stay `/index.html`. Hover detection uses `startHoverPlaybackWatcher`, `tileAppIdFromElement`, and `isHoverPlaybackRoute`. Hover music is opt-in (`themedeck:hoverPlay`); `themedeck:hoverShowNowPlaying` defaults on. Shared playback is available at `window.__themedeckSharedAudio`.
- Keep Deck Shelves optional (`src/deck-shelves.ts`). Game context-menu patches must coexist with Steam and other plugins, use the selected game’s app ID, and clean up on unload. In `patchAppMenuCreation`, current clients insert a sibling after `BuildManageSubmenu`; older clients retain the render fallback. The user-facing order is **Manage → Choose ThemeDeck music... → Properties...**; other plugins can add intervening entries. Check Home Start, Library Start, and game-page gear separately.
- Do not commit incidental `.baseline/`, staging directories, downloaded media, vendored local tools, or release ZIPs with source changes.
- Keep current work/branch/PR status in `PROGRESS.md`; do not describe an unmerged feature as released architecture. Read the progress file in the main project as well as the selected worktree because parallel worktrees can have older handoffs.
- For backlog work use focused branches and disjoint worktrees. Record exact commits and artifact hashes for tests. Treat agent reports as evidence to inspect, not automatic approval; builds and installs are not functional verification. Never merge, release or close an issue without owner approval.
- Run the local `node_modules/.bin/tsc --noEmit --skipLibCheck` for the established dependency setup; report plain-typecheck dependency failures separately. Do not use `npx tsc` to silently fetch an unrelated compiler. Run each test script separately and preserve known baseline failures in reporting.

## Live Steam Deck testing

- Use the owner-authorized `deck` SSH account on the LAN. Ask the owner for the current address; see `PROGRESS.md` for the deployed state. The Deck must be awake; live UI inspection also requires Gaming Mode and CEF remote debugging on Deck loopback port 8080.
- From a local terminal: `ssh -N -L 127.0.0.1:18047:127.0.0.1:8080 deck@DECK_IP`. Leave it open. Use an authorized SSH key or enter the owner-supplied password at the prompt. `curl -fsS http://127.0.0.1:18047/json` lists the live CEF targets. Connect a Chrome DevTools Protocol client to the target’s `webSocketDebuggerUrl` through the forwarded localhost port; obtain fresh target IDs after a reload.
- Use **Steam Big Picture Mode** for visible UI, `Input.dispatchKeyEvent` for navigation, and the focused tile’s `onMenuButton` for its Start action. Use **SharedJSContext** for Decky state; the main document is `SteamUIStore.WindowStore.GamepadUIMainWindowInstance.BrowserWindow.document`.
- Copy test files with `scp` to a writable staging location on Deck. Back up the installed file before replacing it with `sudo install` under `/home/deck/homebrew/plugins/ThemeDeck`; restart with `sudo systemctl restart plugin_loader`. Record what was actually installed and the backup location. End the tunnel when done.
- The owner's Deck is a personal gaming device: no OS/Steam/Decky/other-plugin updates, system-wide changes, game/save/account modifications, or unrelated file changes without separate approval. Limit writes to ThemeDeck files/settings/logs/testing. Serialize device access across agents.
- Before test deployments, back up plugin files, settings/data, and `themedeck:*` SharedJSContext preferences; verify archive integrity/checksums and preserve ownership/modes. Keep backups and displaced plugin trees **outside** `/home/deck/homebrew/plugins` to avoid duplicate loading. Before rollback also preserve current preferences/settings; retain displaced data until owner confirmation. Use fail-fast restoration steps and check disk space.
- Never embed credentials in scripts or documentation or change sudo policy for convenience. Use owner-authorized interactive authentication for privileged installs. Recheck baseline and staged artifact hashes before installing; settings must be preserved.
- Live Store navigation can use `/steamweb` with a wrapper `/index.html`, while Home uses `/library/home`. Do not assume `/store` is the only Store route or infer activity from retained windows alone. Test actual Store→Home transitions.
- Test using provided/authorized local library material or mocked media; do not fetch protected music. Cross-origin Store media may be inaccessible to SharedJSContext document inspection, so test and document that limitation rather than claiming generic media detection works.

## Releases

1. Bump `package.json`, run `npm run stamp` (updates `src/build-info.ts`), then `npm run build`.
2. Run each test script separately: `for f in tests/*.mjs; do node "$f" || exit 1; done`; likewise run each `tests/*.py` with `python3`. Record failures explicitly.
3. Keep `README.md` a detailed, task-oriented user guide with the existing screenshot, installation instructions, and current features. Link to `releases/latest` for the package and keep dated release notes on GitHub Releases.
4. Run `node scripts/sync-release.mjs`. ZIP `ThemeDeck/` from inside `release/`, excluding `.DS_Store`, and validate with `unzip -tq`.
5. When publishing is authorized, commit, tag `vX`, push branch and tag, and attach `ThemeDeck-vX.zip` to the GitHub release. Document fixes, testing, and installation. Mark stable releases Latest; use prerelease for betas.
