# Backlog coordination — 2026-12-29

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
| worker / `ses_d3c31f220ffek9eDUwTyK5XmQ3` | Separate worktree `/private/var/folders/fy/gfbgb5013h12k8j321v8k8pw0000gn/T/opencode/themedeck-store`, branch `fix/store-routing-log-spam` | Inventory complete; implementing #50 and Store→Home routing portion of #13 with regression tests |
| tester / `ses_d3c2f7185ffe4xEXoVsMAKq2HQ` | Read-only baseline review | Independently reproduced baseline tests; rollback corrections incorporated by lead; no device access |
| Lead | Coordination, final review; separate `themedeck-skip` worktree | Implementing small #42 UI precision fix on `fix/quarter-second-start-skip`; backup/inventory complete |

## Review policy

Independent tester checks exact resulting working tree or commit. Lead performs final code review. One repair retry per failed issue check, then lead inspection or explicit blocker. Never infer functional verification from a successful build/install.

## Reporter communication

- #21 reproduction/log request: https://github.com/BrenticusMaximus/ThemeDeck/issues/21#issuecomment-8201258718
- #19 launch timing/settings/log request: https://github.com/BrenticusMaximus/ThemeDeck/issues/19#issuecomment-8201259019
- #15 authorized Navidrome library/auth/cache requirements: https://github.com/BrenticusMaximus/ThemeDeck/issues/15#issuecomment-8201259304
- All requests warn against posting credentials/private data. No issues closed.
- Tracker branch: `chore/backlog-2026-12-tracker`. Implementation worktrees branch from baseline rather than mixing documentation/unrelated untracked artifacts.
