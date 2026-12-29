# Backlog coordination — 2026-12-29

## Second pause checkpoint

Owner paused again. Latest authoritative state is `PROGRESS.md` section “Latest pause checkpoint.”
Draft PRs #52–#59 exist; no merge/release/closure/install. Picker `0427ea4` and repaired media `6346d37` independently passed local checks; evidence persisted in `independent-features.md`. Shortcuts `c48335a` now PR #58, media PR #59. Loop `361f1e4` is local-only; tester `ses_d3c1436a5ffeJs9BitPNC5QCzV` was told to stop and report checkpoint. SSH was not reconnected. Historical ledger below is superseded where conflicting.

## PAUSED — final checkpoint

Owner requested pause. All agents stopped; no further work authorized until resumed. **The authoritative current handoff is main-project `PROGRESS.md`**, including exact branches/commits/PRs and unfinished edits. Earlier ledger rows below are historical.

- Draft PRs #52–#57 exist, none merged.
- Local-only feature commits: shortcuts `c48335a`, media `59ffcca`.
- Folder picker is uncommitted/untested in `themedeck-folder` (`src/index.tsx`, new `src/downloaded-music-picker.tsx`).
- Loop worktree remains clean at `2e6e990`; investigation only.
- New independent tester checkpoint: `independent-features.md`; no test execution or final approval yet.
- Candidate `dbca2be` staged, not installed; installed frontend still matches known-good baseline at last direct check.
- SSH control connection/CEF tunnel closed at pause via `ssh -O exit`; reconnect on resume.

## Scope and acceptance

Resolve or document genuine blockers for every open issue. Read full discussions, preserve settings, use focused branches and PRs, verify exact resulting trees independently, and perform final lead review. Never merge, release, or close issues without owner approval. Device modifications are restricted to ThemeDeck. Only one device operator at a time.

## Baseline

- Initial source HEAD: `2e6e990` (main).
- Existing tracked change: access-check entry in `PROGRESS.md`.
- Existing untracked archives, media, release directories and tools must be preserved.
- Initial inventory: #51, #50, #48, #43, #42, #40, #38, #23, #21, #19, #17, #15, #13, #12.
- Baseline build passed. All 6 JS scripts passed; 7 of 8 Python scripts passed. Existing `tests/assignment-dates.py:32` failure reproduced (`assigned_at == 200`). This is baseline, not a regression. Full command output retained in shell job `sh_2c3ce20c90012iTwqe1ztEXG8S`.

## Assignment ledger

| Agent/session | Ownership | Status / next action |
|---|---|---|
| device-verifier / `ses_d3c3209adffeLgA4iohiRhS1xf` | `baseline.md`; device access released | Baseline backups and checksums verified; installed 4.1.0 loaded; sudo requires interactive authentication; no deploy |
| worker / `ses_d3c31f220ffek9eDUwTyK5XmQ3` | `themedeck-shelves` worktree, `feat/deck-shelves-api-v5` | Store fix committed; implementing #51 against actual upstream v4/v5 contracts |
| tester / `ses_d3c2f7185ffe4xEXoVsMAKq2HQ` | Read-only `themedeck-test-batch` at `1bbfe25` | Baseline review completed; first feature-verification response lacked evidence; one retry assigned for combined store/skip/menu tree |
| Lead | Coordination, final review; disjoint worktrees | #42, #43 and remembered-folder portion of #13 committed; draft PR creation underway |

## Review policy

Independent tester checks exact resulting working tree or commit. Lead performs final code review. One repair retry per failed issue check, then lead inspection or explicit blocker. Never infer functional verification from a successful build/install.

## Reporter communication

- #21 reproduction/log request: https://github.com/BrenticusMaximus/ThemeDeck/issues/21#issuecomment-8201258718
- #19 launch timing/settings/log request: https://github.com/BrenticusMaximus/ThemeDeck/issues/19#issuecomment-8201259019
- #15 authorized Navidrome library/auth/cache requirements: https://github.com/BrenticusMaximus/ThemeDeck/issues/15#issuecomment-8201259304
- All requests warn against posting credentials/private data. No issues closed.
- Tracker branch: `chore/backlog-2026-12-tracker`. Implementation worktrees branch from baseline rather than mixing documentation/unrelated untracked artifacts.

## Implementation artifacts (not live-verified)

Worktree parent: `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/`.

| Issues | Worktree / branch | Commit | Observed checks |
|---|---|---|---|
| #50, #13 routing | `themedeck-store` / `fix/store-routing-log-spam` | `760995f` | Worker: regression fails before fix; 7 JS scripts, build, typecheck pass; lead reviewed diff |
| #42 | `themedeck-skip` / `fix/quarter-second-start-skip` | `493d582` | Lead: focused JS + Python persistence tests, build pass |
| #43 | `themedeck-menu-label` / `ui/shorter-music-menu-label` | `7f949e6` | Lead: menu copy + beta-menu tests, build pass |
| #13 remembered folder | `themedeck-folder` / `feat/remember-music-folder` | `66d9b23` | Lead: preference tests and build pass; independent check pending |
| Combined first three | `themedeck-test-batch` / `test/backlog-first-batch` | `1bbfe25` | Independent verification pending; not deployed |

No functional Deck verification or resolution claimed for these changes. #13 quick downloaded-track picker remains outstanding.
