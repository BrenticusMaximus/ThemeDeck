# ThemeDeck live Deck baseline and rollback record — 2026-12-29

Scope: read-only baseline inspection and ThemeDeck-only backups on the owner's Steam Deck. No deploy, plugin restart, settings change, or rollback was performed. `docs/backlog-2026-12/baseline.md` is the only local source path written by this assignment.

## Access and ownership

- Device: Steam Deck at `192.168.0.241`, user `deck`, reached through the owner-created SSH control socket `~/.ssh/themedeck-control` (master check: running).
- CEF: loopback forward on `127.0.0.1:18047` -> Deck `127.0.0.1:8080`; `/json` listed `SharedJSContext` and `Steam Big Picture Mode`.
- Device ownership was held exclusively for this assignment and released when this record was written. The owner's control socket and tunnel were left as found.
- Privilege status: `sudo -n true` failed with `sudo: a password is required`. No password was attempted and no privilege escalation was performed. All commands ran as `deck`; root-only operations are called out below and in the rollback steps.

## Installed baseline

- Installed plugin directory: `/home/deck/homebrew/plugins/ThemeDeck` (owned `root:root`, mode `755`; files `644`, one `755` backup file).
- Installed manifest version: **4.1.0** (`/home/deck/homebrew/plugins/ThemeDeck/package.json`; Decky plugin loader also reports `version=4.1.0`). Local repo is at 4.2.1 (`src/build-info.ts` BUILD_ID `2026-12-27-104255-EST`); the installed frontend log reported build `2026-12-23-124000-EST`.
- Installed hashes (SHA-256):
  - `main.py`: `a2f828983052b0ccaea1e09df7bad325bf4cb47502631a10ebe26f0e0e1c5942`
  - `dist/index.js`: `4d979a556d565dc40a4dd99f0298320d847b52859322329776b392d810d266e0`
  - `package.json`: `ac35a5777b70c1259fddd1a3fc5058488809f114f181d5426012b92b12e29745`
  - `plugin.json`: `d873ce70a70f3506cff4191067fbd8e09887bebf5fddbb596d12598190614669`
- Installed files observed: `LICENSE`, `README.md`, `main.py`, `package.json`, `plugin.json`, `dist/index.js`, `dist/index.js.map`, `dist/index.js.pre-hoverfix` (preserved from earlier work).
- Installed frontend includes the partial #47 menu patch recorded in `PROGRESS.md`; its hash intentionally differs from the original December 23 build archive.
- Backend service: `plugin_loader` ActiveState=`active`, SubState=`running`, MainPID=`1172` at capture.
- ThemeDeck runtime log: `/home/deck/homebrew/logs/ThemeDeck/2026-12-27 10.52.31.log`; first line `[2026-12-27 10:52:31,859][INFO]: ThemeDeck backend ready`; 0 lines matching `error|exception|traceback` at capture. Log is active (mtime progressed during inspection).
- Decky SharedJSContext (via read-only CDP probe): URL `https://steamloopback.host/routes/library/home`, `deckyHasLoaded=true`, 15 plugins in `DeckyPluginLoader.plugins`. ThemeDeck entry: `name=ThemeDeck`, `version=4.1.0`, `loadType=1`, `content` type `object`, `titleView` present; present in `deckyState._installedPlugins` and not in `_disabledPlugins`. This confirms the plugin is loaded and its Decky UI entry is registered; the QAM panel was not opened or interacted with.
- `window.__themedeckSharedAudio` was `undefined` at rest (the frontend assigns it when playback initializes in `src/index.tsx`).
- Incidental read-only journal observation: `journalctl -u plugin_loader -n 5` ended with a PluginLoader `ValueError is not JSON serializable` traceback and a `SharedJSContext` socket-disconnect warning at 16:57:54. Not investigated or attributed to ThemeDeck; ThemeDeck's own log had no error lines.

## ThemeDeck configuration locations identified

- `/home/deck/homebrew/settings/ThemeDeck` — primary settings/data directory (~485M, owned `deck:deck`). Top-level files: `tracks.json` (mode `600`, 14,732 bytes) and `youtube-support.json` (mode `600`, 71 bytes); contents were not inspected or printed. Subdirectories: `bin`, `deno`, `downloads`, `previews`, `ytvenv`. The backend can also create `backend-player.log` here; it was not present at capture.
- `/home/deck/homebrew/logs/ThemeDeck` — plugin runtime logs (~384K, owned `deck:deck`).
- `/home/deck/homebrew/data/ThemeDeck` — empty plugin data directory (owned `deck:deck`).
- SharedJSContext localStorage, origin `https://steamloopback.host`: **16** `themedeck:*` keys (values backed up, not displayed):
  `themedeck:allowBackgroundMusic`, `themedeck:ambientDisableStore`, `themedeck:ambientInterruptionMode`, `themedeck:autoPlay`, `themedeck:controllerMode`, `themedeck:globalAmbientEnabled`, `themedeck:hoverPlay`, `themedeck:hoverShowNowPlaying`, `themedeck:launchStopMode`, `themedeck:masterVolume`, `themedeck:nowPlayingCardAnchor`, `themedeck:nowPlayingCardEnabled`, `themedeck:nowPlayingCardOffsetX`, `themedeck:nowPlayingCardOffsetY`, `themedeck:nowPlayingCardWidth`, `themedeck:storeTrackEnabled`.
- Historical ThemeDeck backups/artifacts found and left untouched (not active config): `/home/deck/homebrew/plugin-backups/ThemeDeck-*`, `/home/deck/homebrew/ThemeDeck-backup-4.0.1-hover`, `/home/deck/homebrew/ThemeDeck-backup-before-hover-fix-20261223-125216`, `/home/deck/homebrew/themedeck-backup-20261222-103831.tar.gz`, `/home/deck/homebrew/ThemeDeck-build-2026-12-23-124000-EST-windows-hover-route-fix.zip`, `/var/tmp/themedeck-pre-47.js`.
- No ThemeDeck-named systemd units were found under `/home/deck/.config/systemd` or `/etc/systemd/system`.

## Backups

Backup directory (ThemeDeck-only): `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline` — `deck:deck`, mode `700`.

Created before baseline inspection/backup export and before any device state change (none made):

| File | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| `plugin-ThemeDeck.tar.gz` | 690,536 | `e2e1f923b8ec5228ba60ef967a736fc962fda9b4f9ca4ea27fb85fcc082cd4a6` |
| `settings-ThemeDeck.tar.gz` | 402,231,031 | `127a489b912a05e017bcfbfc3ec58ab369e002a1c841d298960f416cdb659f20` |
| `logs-ThemeDeck.tar.gz` | 10,765 | `87e6f0a8eb483b4010f98af899f60051366a6d8a227f82b37ca175b3a39b1cad` |
| `data-ThemeDeck.tar.gz` | 113 | `04cb02736f9805074e34d89a43843eaa48f92e57af17f83978e43c4327823e5b` |
| `localstorage-themedeck.json` | 696 | `10327119c46e9d5e86048c1943219d5262c97c3c51e8459abd51af21a2f4ce72` |
| `plugin-manifest.txt` | 714 | `5f8ad793cbeb6009f46a40e627a57bb8b1102c9b98645057161837c2983c92ee` |
| `settings-manifest.txt` | 619,700 | `becbe136bc68e72731692820b679aacc8415ded22fe2036f4274f36f1cc6a27c` |
| `logs-manifest.txt` | 460 | `939c9e7b1ca8d3ffcbb766e054e8ff207777d80f4fd5043fd38094e6525aed63` |
| `data-manifest.txt` | 56 | `2a64a51538572b09a3de1a65d1878f8026a1323e0f1b2265afe4da8ceadd3889` |

- Archives created with GNU tar as `deck`: `tar --numeric-owner -czpf ... -C <parent> ThemeDeck`. Because all installed files were readable, no root access was needed. Archive headers preserve numeric ownership and modes: plugin listings show `0/0` (`root:root`) for the plugin tree and `1000/1000` (`deck:deck`) for settings, with original modes (including `600` on `tracks.json`/`youtube-support.json` and `755` on executables).
- Manifests capture path, type, mode, owner:group, and size only. `SHA256SUMS` covers all four archives and all four manifests; `localstorage-SHA256` covers the localStorage JSON. Both checksum files are in the backup directory.
- Integrity verified: `gzip -t` and `tar -tzf ... >/dev/null` passed for all four archives; `sha256sum -c SHA256SUMS` and `sha256sum -c localstorage-SHA256` all returned `OK`.
- localStorage backup was captured through CEF `Runtime.evaluate` in the `SharedJSContext` target without calling `setItem`, `removeItem`, or `clear`; values were written only to the mode-`600` JSON file and are not reproduced here. `localstorage-themedeck.json` is mode `600`, `deck:deck`; values are stored as the exact `localStorage` strings.
- Privacy: settings include private config (`youtube-support.json` and assigned-track data); backup directory is mode `700` and archive contents were not displayed. Historical backups were not included; only active directories and localStorage were archived. Disk free at completion: 16G on `/home` (97% used).

## Precise rollback procedure (DO NOT execute unless authorized)

Everything below is ThemeDeck-only. Root commands require the owner to authorize/enter the Deck sudo password (or another owner-approved privileged method); no password was attempted or stored. Do not remove or alter other plugins/settings.

1. Re-establish authorized access and verify checksums before changing anything:
   ```sh
   ssh -S ~/.ssh/themedeck-control deck@192.168.0.241
   B=/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline
   cd "$B"
   sha256sum -c SHA256SUMS
   sha256sum -c localstorage-SHA256
   ```
2. Stop Decky plugin loader (requires root):
   ```sh
   sudo systemctl stop plugin_loader
   ```
3. Move current ThemeDeck directories aside (timestamped, ThemeDeck-only) and restore archives with numeric ownership and modes as root:
   ```sh
    TS=$(date +%Y%m%d-%H%M%S)
    set -e
    df -h /home/deck/homebrew
    # Confirm sufficient free space before proceeding; stop on any failed command.
    sudo mv /home/deck/homebrew/plugins/ThemeDeck "/home/deck/homebrew/ThemeDeck.pre-rollback-$TS"
   sudo tar --numeric-owner -xzpf "$B/plugin-ThemeDeck.tar.gz" -C /home/deck/homebrew/plugins
   sudo mv /home/deck/homebrew/settings/ThemeDeck "/home/deck/homebrew/settings/ThemeDeck.pre-rollback-$TS"
   sudo tar --numeric-owner -xzpf "$B/settings-ThemeDeck.tar.gz" -C /home/deck/homebrew/settings
   sudo mv /home/deck/homebrew/logs/ThemeDeck "/home/deck/homebrew/logs/ThemeDeck.pre-rollback-$TS"
   sudo tar --numeric-owner -xzpf "$B/logs-ThemeDeck.tar.gz" -C /home/deck/homebrew/logs
   sudo mv /home/deck/homebrew/data/ThemeDeck "/home/deck/homebrew/data/ThemeDeck.pre-rollback-$TS"
   sudo tar --numeric-owner -xzpf "$B/data-ThemeDeck.tar.gz" -C /home/deck/homebrew/data
   ```
    Running tar under `sudo` restores archived ownership (`0/0` for the plugin, `1000/1000` for settings/logs/data) and permissions; `--numeric-owner` avoids name lookup ambiguity. Keep the displaced plugin OUTSIDE the plugin discovery directory to prevent duplicate loading. Check free space first (~485M needed for settings). Keep `.pre-rollback-*` directories until the owner confirms they are no longer needed, even after verification passes. If any expected directory is absent, stop and adapt the procedure rather than bypassing a failed move.
    
    Before step 4: confirm CEF debugging on Deck port 8080 and the localhost:18047 SSH forward; retrieve a fresh SharedJSContext target and verify its origin. Export the CURRENT `themedeck:*` keys to a separate mode-600, timestamped pre-rollback JSON file before removing any keys. Retain that file until owner confirmation so post-baseline preferences remain recoverable.
4. Restore `themedeck:*` localStorage from `localstorage-themedeck.json` (mode `600`) through the **SharedJSContext** target on origin `https://steamloopback.host`, without printing values to logs. The JSON file has shape `{"origin": "...", "capturedAt": "...", "keys": {"themedeck:key": "string value"}}`; values were captured with `localStorage.getItem(key)`. Apply by: removing all current `localStorage` keys whose name starts with `themedeck:`, then calling `localStorage.setItem(k, v)` for every non-null string entry in `keys`. Copying the JSON to the Deck and applying it through a Node/CDP script that reads the file and evaluates in SharedJSContext is sufficient. Do not modify non-`themedeck:*` keys or the origin. After restoring, reload the Steam UI (or let plugin_loader/Steam restart) so the frontend re-reads preferences.
5. Restart Decky and verify (root restart):
   ```sh
   sudo systemctl restart plugin_loader
   systemctl is-active plugin_loader
   ```
   Then confirm:
   - `/home/deck/homebrew/plugins/ThemeDeck` files are `root:root` with modes from `plugin-manifest.txt`, and hashes match the four baseline hashes above (or use `sha256sum` against the restored files).
   - `/home/deck/homebrew/settings/ThemeDeck` is `deck:deck`; `tracks.json` and `youtube-support.json` are mode `600`; `tracks.json` still has 14,732 bytes and `youtube-support.json` 71 bytes.
   - In SharedJSContext, Decky loads `ThemeDeck` version `4.1.0` (`loadType=1`, content/titleView present, not disabled), `themedeck:*` localStorage has 16 keys, and the newest log contains `ThemeDeck backend ready` with no new errors.
6. Only after verification, optionally remove the `.pre-rollback-*` copies (not part of this procedure; requires explicit authorization). If only a later source deploy needs reverting, use this same baseline backup and hashes rather than the historical backups listed above.

## State left on device

- Created: `/home/deck/homebrew/ThemeDeck-backup-2026-12-29-baseline` and its files only.
- No plugin files, settings, localStorage, service state, or system packages were changed; no deploy/restart/rollback was run.
- Device ownership released.
