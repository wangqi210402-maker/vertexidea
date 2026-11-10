# User app — shared nav page transitions

Status: **IMPLEMENTED** (shell single-slot `PageTransitionOutlet` + page `data-nav-enter` + in-page choreography).  
Scope: authenticated **user** shell (`RootLayout` → `PageTransitionOutlet`), not `/admin`, not `/login`.

Two layers:

1. **Shell** — shared CSS single-slot outlet (`PageTransitionOutlet`): enter-only fade on **module** change (previous module unmounts immediately; no dual-page overlap).
2. **In-page** — richer per-module choreography (stagger, step fade, composer settle, gallery delay) that must stay inside the limits below and must not invent a second nav stack.

---

## Inventory (current)

Router (`apps/web/src/App.tsx`): under `RequireAuth` + `RootLayout`, routes are:

| Path | Nav title | Group | Page component | Layout / features |
|---|---|---|---|---|
| `/` | — | — | `Navigate` → `/workbench` | — |
| `/workbench` | 工作台 | 首页 | `WorkbenchPage` | `none` |
| `/replicate` → `/replicate/pack` | 商品复刻 | 首页 | `ReplicatePage` | `wizard`; features: `pack`, `product`, `template`, `generate`, `export` |
| `/replicate/:featureId` | ↑ | ↑ | ↑ | same page, feature segment |
| `/imagegen` → `/imagegen/creative` | 生图 | 生成 | `ImagegenPage` | `feature-tabs`; features: `one-to-one-replace`, `product-set`, `creative`, `bg-replace`, `white-bg` |
| `/imagegen/:featureId` | ↑ | ↑ | ↑ | same page, feature segment |
| `/videogen` → `/videogen/generate` | 视频生成 | 生成 | `VideogenPage` | default feature `generate` |
| `/videogen/:featureId` | ↑ | ↑ | ↑ | same page |
| `/products` | 商品库 | 资产 | `ProductsPage` | `none` |
| `/models` | 模板中心 | 资产 | `ModelsPage` | `none` |
| `/assets` | 素材库 | 资产 | `AssetsPage` | `none` |
| `/jobs` | 任务中心 | 系统 | `JobsPage` | `none` |
| `/profile` | 个人中心 | 系统 | `ProfilePage` | `none` |
| `/help` | 帮助 | 系统 | `HelpPage` | `none` |

Wiring today:

- Sidebar: `AppSidebar` → `navigate(\`/${mod.id}\`)` from `moduleIndex.ordered`.
- Page resolve: `ModuleRoute` + lazy loaders in `apps/web/src/registry/index.ts`.
- Shell chrome (`AppShell` / `Sidebar` / `ShellTopbar`) stays mounted; only `Viewport` main `PageTransitionOutlet` swaps module trees.

Out of scope for this system: admin routes, login, in-page drawers/modals, job-row micro-interactions.

---

## Goal

One **shared** module-switch transition for the user shell:

- Subtle, light monochrome, workbench-quality — no bounce, spring overshoot, blur, or glow.
- **Enter-only** single slot: previous module unmounts immediately; incoming page fades in. **No** concurrent dual-slot / absolute stacked full pages (that pattern left both layouts visible and unusable).
- Pages may opt into named enter **variants**; they must not invent private transition stacks.
- Align with existing DS motion tokens; do **not** add Framer Motion (not in `apps/web` deps). View Transitions API is **not** used today — do not adopt it for v1.

---

## Shared mechanism

### Ownership

| Layer | Responsibility |
|---|---|
| `RootLayout` | Mount a single transition host around `<Outlet />` (sidebar/topbar outside host). |
| `PageTransitionOutlet` (`apps/web/src/shell/`) | Detect **module-level** location change; remount keyed by `moduleId`; apply CSS enter animation only. |
| `ModuleRoute` / page roots | Remain route authority; optionally set `data-nav-enter` on the page root for variant selection. |
| `packages/ui` tokens + keyframes | Source of duration/easing and shared `@keyframes` (`vi-fade-up`, `vi-nav-fade-drift-in`, …); page CSS must not redefine **shell** nav timing. |

### Trigger granularity

| Navigation | Transition? |
|---|---|
| Module change (`/workbench` → `/imagegen/…`) | **Yes** — enter-only shell fade |
| Feature change same module (`/imagegen/creative` → `/imagegen/white-bg`) | **No** shell transition (page owns tabs/wizard UX) |
| Default-feature redirect (`/replicate` → `/replicate/pack`) | **No** (replace navigation; treat as same module mount) |
| First paint into shell | Enter-only (same as module change) |

Key for the transition host: first path segment (`moduleId`), not full pathname. This matches `ModuleRoute`’s existing `key={moduleId}` remount semantics.

### Enter-only model

1. On `moduleId` change, the previous child **unmounts immediately** (no outgoing sibling).
2. The new child mounts in a **single** slot keyed by `moduleId` and runs the enter animation.
3. Only one full page layout is in the tree at a time — no grid-stacked / absolute overlapping pages.
4. Pointer events and focus stay on the live page; no `aria-hidden` exit clone.
5. Host is normal block flow (`display: block`); no dual-slot stacking context.

Pseudo-structure:

```text
Viewport
  ShellTopbar          ← static
  viewportMain
    PageTransitionOutlet
      [current].slotEnter  ← current Outlet only (keyed by moduleId)
```

Implementation note: React Router keeps a single `<Outlet />`; the host remounts the wrapper on `moduleId` change so CSS enter re-fires — still CSS-driven, no animation library.

### Why not concurrent dual-slot / View Transitions / Framer

- **Dual-slot concurrent**: previously shipped; both pages stayed stacked in one grid cell and visually overlapped — **rejected** for product use. Do not reintroduce absolute/grid dual full-page stacks.
- **VT**: not present in codebase; browser support + RR `viewTransition` would dual-path motion and fight existing `vi-fade-*` tokens. Revisit only if we standardize VT app-wide later.
- **Framer / spring libs**: absent from `apps/web/package.json`; heavy for a 240ms opacity fade.

---

## Duration / easing tokens

Reuse `packages/ui` tokens (`tokens.css`); nav aliases:

| Token | Value | Role |
|---|---|---|
| `--vi-nav-duration` | `var(--vi-duration-med)` → **240ms** | Default enter wall-clock |
| `--vi-nav-duration-exit-compact` | **200ms** | Legacy exit-only token (unused by shell enter-only host; keep for in-page / future) |
| `--vi-nav-ease` | `var(--vi-ease-out)` → `cubic-bezier(0.16, 1, 0.3, 1)` | Enter |
| `--vi-nav-ease-exit` | `var(--vi-ease)` → `cubic-bezier(0.22, 1, 0.36, 1)` | Legacy exit easing (unused by shell host) |
| `--vi-nav-shift` | `6px` | Default Y translation (`fade-up`, matches `vi-fade-up`) |
| `--vi-nav-drift-enter` | `10px` | `fade-drift` enter translateY start |
| `--vi-nav-drift-exit` | `-8px` | Legacy drift exit (unused by shell host) |

Hard limits for this system:

- Shell enter duration **240ms**. In-page micro ∈ {**160ms**, ≤**40ms** delay}. Do not use `--vi-duration-slow` for module switches.
- Translation: default ≤ **6px** (`fade-up`); `fade-drift` enter ≤ **10px**. No other axis slides.
- Scale: shell root **never** scales. In-page composer settle may use scale ≥ **0.985** only (see AI生图). No rotate, no filter blur, no shadow grow.
- Stagger delays (`.shore-enter-delay-*`) remain **in-page** content choreography, not shell nav.

Existing / shared keyframes used by shell enter:

- Enter default: `vi-fade-up` (opacity + `translateY(6px → 0)`).
- Enter drift: `vi-nav-fade-drift-in` in `packages/ui`.
- Exit keyframes (`vi-nav-fade-out`, `vi-nav-fade-drift-out`, `vi-nav-fade-down`) remain in DS for possible in-page use; shell host does **not** mount an exit slot.

---

## Reduced motion

Honor `prefers-reduced-motion: reduce` (already global in `packages/ui` `global.css`):

1. Shell host: **instant swap** — no enter animation class / remount animation.
2. Do not rely solely on the global `animation-duration: 0.01ms` hammer for correctness; skip animated remount so focus and scroll position stay predictable.
3. Pages must not re-enable motion under reduced-motion via local `!important`.
4. In-page stagger / composer settle / step fades also collapse to instant under the same media query.

---

## What each page may customize

Pages customize **enter variants** and **in-page choreography**, not a second timing engine.

### Contract

On the page root element (first node returned by `*Page`):

```html
<div data-nav-enter="fade-up" …>
```

| Attribute | Allowed values | Default if omitted |
|---|---|---|
| `data-nav-enter` | `fade-up` \| `fade` \| `fade-drift` \| `fade-down` \| `none` | `fade-up` |

`data-nav-exit` / `data-nav-exit-duration` may still appear on page roots for documentation parity / future sequential exit, but the **current shell host ignores them** (enter-only).

Semantics:

| Variant | Behavior |
|---|---|
| `fade-up` | Opacity 0→1 + `translateY(var(--vi-nav-shift) → 0)` |
| `fade` | Opacity only |
| `fade-drift` | Opacity + pan-biased Y drift: enter `translateY(+10px → 0)`. Videogen primary; other modules should not use unless product asks. |
| `fade-down` | Enter: reverse of fade-down keyframe (subtle from above). |
| `none` | No enter animation |

### Per-module shell defaults

| Module | `data-nav-enter` | Notes |
|---|---|---|
| `workbench` | `fade-up` | Dense summary; shell soft; stagger is in-page |
| `replicate` | `fade-up` | Wizard heavy; shell enter only |
| `imagegen` | `fade-up` | Drop redundant root `vi-fade-up` once shell owns enter; composer settle is in-page |
| `videogen` | **`fade-drift`** | Pan-biased enter |
| `products` / `models` / `assets` | `fade-up` | List/grid surfaces |
| `jobs` / `profile` / `help` | `fade` | Utility pages; quieter |

---

## Per-module in-page choreography (richer variants)

These run **inside** the module after (or coordinated with) the shell enter. They are **not** a second dual-slot nav system.

### 工作台 (`workbench`)

Shell: `fade-up`.

In-page stagger (already partially wired via `.shore-enter` + delays on `WorkbenchPage`):

| Order | Section | Utility | Delay |
|---|---|---|---|
| 1 | Hero | `.shore-enter` | 0 |
| 2 | 能力 (caps) | `.shore-enter-delay-1` | 40ms |
| 3 | 统计 (stat row) | `.shore-enter-delay-2` | 80ms |
| 4 | 双列 (cols) | `.shore-enter-delay-3` | 120ms |

Constraints: reuse DS `.shore-enter*` only; do not lengthen delays past existing tokens; no extra shell motion on the page root once `PageTransitionOutlet` owns enter.

### 商品复刻 (`replicate`)

Shell: `fade-up` enter.

In-page (feature / wizard step change — **not** shell):

- Step-internal transition: **160ms** (`--vi-duration`), **opacity only** (no Y shift, no scale).
- Wizard chrome (step rail) stays put; only step body crossfades.
- Do not trigger `PageTransitionOutlet` on `/replicate/:featureId` changes.

### AI生图 (`imagegen`)

Shell: `fade-up` at 240ms. After shell lands, remove duplicate root `animation: vi-fade-up` on `.root`.

In-page:

| Piece | Motion | Limit |
|---|---|---|
| Composer settle | Optional opacity + scale **0.985 → 1** | Duration ≤ 240ms; scale never &lt; 0.985; shell root does not scale |
| Gallery / results | Enter delay ≤ **40ms** behind composer | Same fade-up or fade; no longer cascade |
| Feature-tab change | In-page crossfade (opacity) | No shell dual-slot; ≤ 240ms |

### 视频生成 (`videogen`)

Shell: `data-nav-enter="fade-drift"`.

Drift geometry (tokenized):

- Enter: opacity 0→1 + `translateY(+10px → 0)` via `--vi-nav-drift-enter`.

Implementation preference:

1. **Preferred** — shared `vi-nav-fade-drift-in` in `packages/ui` mapped by `data-nav-enter="fade-drift"` in the shell host.
2. **Allowed fallback** — module-local keyframes under `videogen.module.css` **only if** they reference the nav drift tokens, stay within +10px, and are disabled under reduced-motion.

In-page feature changes: same rule as imagegen (page-owned; no shell transition).

---

### Shared list / utility surfaces

#### 商品库 / 模板中心 / 素材库 (`products` / `models` / `assets`)

Shell: `fade-up` @ 240ms. Filter/density/grid morphs stay local; empty/loading panes may keep existing `vi-fade-in`.

Suggested attrs: `data-nav-enter="fade-up"`.

#### 任务中心 / 个人中心 / 帮助 (`jobs` / `profile` / `help`)

Shell: `fade` @ 240ms (quieter than creative modules). Tables, drawers, FAQ expand remain local.

Suggested attrs: `data-nav-enter="fade"`.

---

### Forbidden customizations

- Private `@keyframes` for module **switch**, except the documented videogen drift fallback above.
- Arbitrary per-page shell durations outside **240ms** enter.
- Directional “slide the whole app” left/right tied to sidebar order (reads as AI-slop / mobile-stack).
- Animating sidebar, topbar, or `AppShell` grid on nav.
- Scale on the shell transition root; bounce / spring / blur / glow.
- Reintroducing concurrent dual-slot / absolute stacked full-page layouts.

---

## Interaction with existing page motion

Several modules already apply `animation: vi-fade-up …` on their root/composer. After shell transitions land:

1. Prefer **shell owns module enter**; remove redundant root-level `vi-fade-up` on the same element to avoid double rise (critical for `imagegen` / `videogen` / `replicate`).
2. Keep staggered `.shore-enter` / delay utilities for **sections inside** the page (workbench Hero→能力→统计→双列).
3. **Chunk-load Suspense** (`ModuleRoute`): do **not** use centered「加载中」/ spinner. Show a per-module **skeleton silhouette** (`ModuleRouteSkeleton`) that matches the target layout (composer+gallery, wizard rail, asset grid, jobs list, profile/help). Bones use `@vertexidea/ui` `Skeleton` (light gray shimmer; `prefers-reduced-motion` → static blocks). Data-fetch skeletons inside pages (e.g. Workbench summary) stay page-owned.

---

## Acceptance sketch

- Module click in sidebar: single live page; incoming fades in ≤ 240ms; **no** two full layouts stacked/overlapping.
- Feature tabs / replicate wizard steps: no full-pane shell crossfade; replicate step body ≤ 160ms opacity-only.
- Workbench sections stagger Hero → 能力 → 统计 → 双列 via existing `.shore-enter*` delays.
- Imagegen: composer settle scale ≥ 0.985; gallery delay ≤ 40ms; feature crossfade in-page only.
- Videogen: `fade-drift` enter +10px (shared keyframes or constrained module-local).
- `prefers-reduced-motion: reduce`: instant module swap, no enter animation; in-page motion collapsed.
- No new animation dependency in `apps/web/package.json`.
- Admin shell unchanged.

---

## Implementation note

Landed in `apps/web/src/shell/PageTransitionOutlet.tsx` (CSS single-slot enter-only on `moduleId`). Dual-slot concurrent exit was removed because stacked pages overlapped and were unusable. Nav tokens + enter keyframes in `packages/ui`. Verify: click sidebar between modules — one page visible, enter fade only, chrome static.

**Route skeletons:** `ModuleRoute` Suspense → `apps/web/src/shell/ModuleRouteSkeleton.tsx` keyed by `moduleId`. DS primitive: `packages/ui` `Skeleton`. Hard-refresh or throttle network + click an uncached module to see the silhouette instead of a spinner.
