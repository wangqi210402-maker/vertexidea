---
name: vertexidea-acceptance
description: >-
  Runs Vertexidea high-bar acceptance scoring and writes docs/acceptance records.
  Use when finishing a version claim, gating a PR, or after FAIL rework —
  ACCEPTANCE FAIL forces rework.
---

# Vertexidea acceptance

## Policy

**Any FAIL blocks done.** Do not waive, delete criteria, or abuse N/A to escape. Loop: fix → re-score → update report until applicable items PASS → conclusion `ACCEPTED`.

## Procedure

```
Acceptance progress:
- [ ] 1. Confirm scope + version slug (e.g. v0.0.0-foundation)
- [ ] 2. Open/create docs/acceptance/vX.Y.Z-<slug>.md
- [ ] 3. Score A1–A10 (+ F* extras if foundation) with evidence each
- [ ] 4. Run pnpm lint / typecheck / test / build as required
- [ ] 5. If any FAIL → rework, then re-score (do not claim done)
- [ ] 6. Set Status ACCEPTED | REJECTED | IN_PROGRESS
```

## Evidence per row

Command summary, file path, or observable behavior — empty checkboxes = invalid.

## Template pointer

Criteria tables and report rules: [ACCEPTANCE.md](../../standards/ACCEPTANCE.md).

## Stop conditions

- Missing report for a “done” claim → not done.
- `REJECTED` or `IN_PROGRESS` → do not merge as version-complete.
