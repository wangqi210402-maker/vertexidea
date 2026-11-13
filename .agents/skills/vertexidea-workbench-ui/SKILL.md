---
name: vertexidea-workbench-ui
description: >-
  QA checklist for Vertexidea workbench and shell UI — light monochrome, icon-first,
  summary-API-driven, no AI-slop. Use when building or reviewing workbench,
  AppShell, or primary nav UX.
---

# Vertexidea workbench UI

## Checklist

```
Workbench QA:
- [ ] Data from workbench summary (and related) APIs only — no local authority
- [ ] Light monochrome + single accent; no AI-slop visuals
- [ ] No native/system control chrome (custom Select/Menu/file trigger only; DS skins)
- [ ] Cross-platform (macOS/Windows/Linux): scoped onPaste/onDrop, not OS-only or window globals
- [ ] Icon-only for simple toolbar/nav actions; DS icons only
- [ ] Hero + CTA + capabilities + stats + notifications + active jobs + recent + guides (foundation scope)
- [ ] Empty / loading / error for each data region
- [ ] Mutations show pending → success/error
- [ ] Readable at 1280×720; primary CTA not clipped
- [ ] Transient read blips self-heal (backoff / last-good / visibility) — no stuck empty + “click retry/refresh” as primary recovery (A11)
- [ ] Confirm dialogs have no hollow empty body between header and footer (compact / omit body)
- [ ] No redundant comments in UI/style files
- [ ] Prototype used as IA reference only
```

## References

- [UI_QUALITY.md](../../standards/UI_QUALITY.md)
- Rule: `.cursor/rules/30-ui.mdc`
