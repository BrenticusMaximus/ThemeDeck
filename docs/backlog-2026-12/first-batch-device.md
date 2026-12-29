# First candidate staging — 2026-12-29

Device-verifier session `ses_d3c3209adffeLgA4iohiRhS1xf` reported the following; lead reviewed the generated install script. No installation has been performed by the agents.

## Baseline reproduction

- Existing PluginLoader journal shows thousands of `ValueError is not JSON serializable` errors, increasing during inspection. Reported counts: 13,171+ matching lines initially, 14,739 later; latest observed at 17:10:18. ThemeDeck's own log had no error lines. This reproduces the reported loader-log symptom, not sole causal attribution.
- Home route: SharedJSContext `/routes/library/home`; focused history `/library/home`; wrapper `/index.html`.
- Store route: SharedJSContext `/routes/steamweb`; focused history `/steamweb`; wrapper `/index.html`.
- Returned to Home. No games launched or external music fetched. Store/global music were disabled at inspection; agent reports no assignment/preference changes.
- `/steamweb` remains an unknown route in the candidate and relies on existing window/DOM/tab fallback. Live Store behavior must be checked after install.

## Identified artifact

- Source commit: `dbca2be`, branch `test/backlog-first-batch`.
- Independently rebuilt in detached worktree `themedeck-stage-device-dbca2be` under the approved local temporary directory; build and focused routing/menu/skip tests passed.
- Artifact matched the lead-built batch byte-for-byte.
- Remote stage: `/home/deck/homebrew/ThemeDeck-staging-2026-12-29-dbca2be` (mode 700, outside plugin discovery).
- Frontend SHA-256: `7fb97f0b6fe3a8336d2d74f196f609a562865170cdd80c8682230eb96bcafc15`.
- Backend SHA-256: `104da7f1bbcc38be9381d1766ee00f6460ba2787359b969cbc0586d96882f584`.
- Install-script SHA-256: `9c4caa257b44c03f810986b43d2f10d9cf66e8a2213e4695556d320f459d93ed`.
- Other payload hashes are embedded in the install script and staging manifest. Only `main.py`, `dist/index.js`, `dist/index.js.map`, `package.json`, `plugin.json`, `README.md`, `LICENSE` are installed.
- macOS `._*` staging artifacts exist but are not in the install allowlist.

## Safety and install gate

- Baseline backup archive/manifests/preferences checksums verified again.
- Installed plugin still matches original baseline hashes. Service active; no restart performed.
- Approximately 16.35 GiB free; installer requires at least 1 GiB.
- Installer checks payload and baseline hashes, expected current installation, settings hashes before/after, ownership/modes, and uses fail-fast shell behavior.
- Installer requires an interactive terminal and sudo prompt; no credentials embedded or sudo-policy changes.
- A timestamped pre-install plugin tar is saved under `/home/deck/homebrew/ThemeDeck-install-backups/` before file replacement, outside plugin discovery.
- Rollback instructions: `baseline.md`; preserve current settings/preferences and displaced plugin before restoring. Installer does not perform automatic rollback on failure: stop and inspect its backup/error before retrying.

Owner command supplied (awaiting confirmation):

```sh
ssh -t -S ~/.ssh/themedeck-control deck@192.168.0.241 'bash /home/deck/homebrew/ThemeDeck-staging-2026-12-29-dbca2be/install-first-batch.sh'
```

## Next verification

After owner confirms installation, acquire exclusive device ownership, verify installed hashes, loaded version/backend readiness, then:

1. Measure new loader errors during Home/Library/Store navigation (#50).
2. Verify Store playback selection on `/steamweb`, Home-button exit, and return to Store (#13 routing).
3. Verify quarter-second display/controller adjustments and persistence without losing original settings (#42).
4. Verify label, placement, selected game identity on Home Start, Library Start, game-page gear (#43).
5. Restore temporary test preferences/assignments and document actual results. Do not equate install success with functional verification.
