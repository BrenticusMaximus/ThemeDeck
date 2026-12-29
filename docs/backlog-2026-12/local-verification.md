# Local verification evidence

## Baseline `2e6e990`

Lead executed `npm run build`, then every `tests/*.mjs` with `node` and every `tests/*.py` with `python3`, separately.

- Build: passed.
- JS: background-playback, beta-menu, deck-shelves, error-message, hover-playback, song-storage-ui all passed (6 scripts).
- Python: downloader-runtime, song-backup, song-storage, test_playlists, test_youtube_support, windows-support, youtube-audio all passed (7 scripts).
- `assignment-dates.py` failed at line 32: `assert plugin._tracks['2']['assigned_at'] == 200`. Previously documented baseline failure; tester independently reproduced it. No change made to hide it.
- Storage tests intentionally print simulated disk-full failures while passing.

## Combined candidate `dbca2be`

Lead executed in `themedeck-test-batch`: `npm run build`, `tsc --noEmit --skipLibCheck`, each JS/Python script.

- Build and skipLibCheck typecheck: passed.
- JS: baseline 6 plus menu-label, start-skip, store-routing-log-spam all passed (9 scripts).
- Python: baseline 7 plus start-skip passed (8 scripts); same assignment-dates failure remained (1).
- Source code includes the lead's route-precedence correction for `/themedeck/store` and `/routes/themedeck/store`, covered in the routing regression test.
- Tester reported equivalent tests on preceding candidate `1bbfe25`, but its final reports were malformed/incomplete. Lead did not treat them as approval; independently reviewed/repaired the remaining route edge case and ran the exact corrected tree. No further retries launched for that failed reviewer assignment.
- Browser SliderField rendering still needs live verification; local tests verify values, steps, persistence and seek command arguments, not Steam's runtime-rendered decimal label.

Artifact SHA-256 at lead build:

| File | SHA-256 |
|---|---|
| `dist/index.js` | `7fb97f0b6fe3a8336d2d74f196f609a562865170cdd80c8682230eb96bcafc15` |
| `main.py` | `104da7f1bbcc38be9381d1766ee00f6460ba2787359b969cbc0586d96882f584` |
| `package.json` | `de50cc1d920824bb40b916e413a98a3f06f6e869e780d542cc6feb5dc2a49791` |
| `plugin.json` | `d873ce70a70f3506cff4191067fbd8e09887bebf5fddbb596d12598190614669` |

Device agent will independently identify/hash its staged build. No build or install result alone constitutes functional Deck verification.

## Deck Shelves `79b531b`

- Lead independently read the upstream v5.0.0 `src/contract.ts`: direct registration supports `apiRange` and `onUnmount`; `onTeardown` is a client helper, not a replacement for integration `onUnmount`.
- Lead ran `node tests/deck-shelves-v5.mjs`, `node tests/deck-shelves.mjs`, and `tsc --noEmit --skipLibCheck`: passed.
- Worker reports all 8 JS scripts and build passed.
- Independent subagent check and live API v5 host verification pending. No other plugin update authorized.
