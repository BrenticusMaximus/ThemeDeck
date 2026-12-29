# ThemeDeck handoff — 2026-12-27

Read `AGENTS.md` for project conventions, remote access, and release instructions.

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

- 2026-12-29 full backlog mission started with owner authorization for ThemeDeck-only test deployments and GitHub PRs/comments, but no merges, releases, or issue closures. Persistent tracker and assignment ledger: `docs/backlog-2026-12/coordination.md`; issue inventory and device backup evidence are being prepared in the same directory. Safe device backup must precede deployments. Initial inventory contains 14 open issues.
- Baseline backup completed and integrity verified at `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline` (plugin, settings, logs, data, 16 frontend preference keys). Rollback/evidence: `docs/backlog-2026-12/baseline.md`. Installed 4.1.0 is loaded; no deployment/restart performed. Privileged installation remains gated on interactive sudo authentication. Lead corrected rollback instructions to move displaced plugin outside Decky's plugin discovery directory.
- Draft PRs #52 (Store routing/log spam), #53 (fractional skip), #54 (menu label), #55 (remember local folder) created; none merged. Combined first-three candidate `dbca2be` in `themedeck-test-batch` worktree passed build, skipLibCheck typecheck, 9 JS and 8/9 Python scripts (known assignment-date failure only); device staging underway, no install. #51 implementation `79b531b` completed with worker contract tests, independent verification pending. #38/#40 implementation underway. Tester response quality failed twice on first batch; lead inspected remaining route edge case, repaired `/themedeck/store` precedence, and reran exact-tree checks rather than repeatedly relaunching it. Detailed ledger and artifacts under `docs/backlog-2026-12/`.

- 2026-12-29 access check: GitHub API authenticated as `BrenticusMaximus` and confirmed read, push, and admin permissions on `BrenticusMaximus/ThemeDeck`. Owner established password-authenticated SSH control socket `~/.ssh/themedeck-control` to `192.168.0.241`, forwarding local port 18047 to CEF port 8080. Verified the master is running, remote `id -un` returns `deck`, and `/home/deck/homebrew/plugins/ThemeDeck` exists. Forwarded CEF target listing includes `Steam Big Picture Mode` and `SharedJSContext`; no interactive UI testing performed. Remote `hostname` command was unavailable. No device or GitHub changes made; existing untracked artifacts preserved. Owner-created tunnel left running for follow-up work; close when finished.

- No remaining work requested for #47. If testing a full install or upgrade later, use the release ZIP and verify the installed manifest separately from frontend behavior.
- Investigate the assignment-date test independently. A previous handoff also noted missing hover detection in Deck Shelves `ds-card` rows; this was not retested in the #47 session. Do not confuse shelf-row hover detection with the verified context-menu integration.
