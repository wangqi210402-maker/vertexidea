# UI_QUALITY

Vertexidea client targets a **desktop-first creative workbench** (prototype reference: selected V1 shell — left nav + top bar). Always-on UI enforcement when editing web/ui: `.cursor/rules/30-ui.mdc`. Workbench QA skill: `vertexidea-workbench-ui`.

## Visual direction (mandatory)

- **Light + monochrome**: near-white / pale-gray canvas, white surfaces, structure via hairline separators; shadows ≤2 layers at low opacity.
- **One accent**: a single low-saturation accent for primary action and selected state — no rainbow decoration.
- **No AI-slop**: purple/indigo gradient heroes, glassmorphism, glow, emoji decor, decorative blob walls, fat multi-shadow card grids, multi-color pill stacks, pointless motion cascades.
- **Typography**: one purposeful sans for UI; logo may use restrained serif. Avoid Inter/Roboto/Arial/system as the brand face.

## Icon system (`packages/ui` icons)

- Single source: consistent stroke, viewport (e.g. 24), end caps; named exports (`Search`, `Trash`, `Download`, `X`, `Settings`, `Upload`, …).
- Consume via `<IconButton icon={Search} label="搜索" />`. Sidebar/toolbar simple actions are **icon-only**.
- Forbidden: ad-hoc SVG in features, emoji icons, mixed icon styles/CDNs.
- New icons: add under the icons directory + barrel export; keep naming consistent.

## Native / system chrome ban

**Rule:** Product UI must never show operating-system or browser built-in control chrome. Interactive controls use `@vertexidea/ui` (or equivalently project-styled DS surfaces). This is **whole-product**, not Windows-only — every surface must work for macOS / Windows / Linux users with the same DS chrome.

**Forbidden (visible):**

- Native `<select>` / `<option>` popup menus (system blue highlight, OS menu chrome, default arrows).
- Unstyled / default-skinned `button`, `input`, `textarea`, `checkbox`, `radio`, `date` / `datetime-local`, and `input[type=file]` trigger buttons.
- Browser default focus rings replacing the DS `var(--vi-focus-ring)` on product controls.
- Unstyled browser scrollbars on primary workbench surfaces when they dominate the UI chrome (prefer DS-aligned styling where the surface is product-owned).
- Product flows that assume a single OS (e.g. Windows-only shortcuts, Windows-only APIs, or `window`/`document` global paste/drop listeners when a form/field surface can own the event).

**Allowed:**

- ARIA patterns (`listbox`, `combobox`, `menu`) and keyboard behavior modeled on native semantics.
- The OS file-picker **dialog** itself when the user must choose a file — the **trigger** must still be a DS button / custom control.
- Hidden native inputs used only as non-visible bridges (must never paint).
- Standard cross-browser web APIs (`ClipboardEvent`, `DragEvent`, `DataTransfer`) attached to **scoped** React handlers (`onPaste` / `onDrop` on the dialog form or upload field) — not OS-specific native widgets.

**Baseline:** `appearance: none` (or equivalent) plus an explicit DS visual layer is mandatory for every visible form control. Native chrome as the only skin is not a shortcut.

**FAIL:** Any screen that shows OS blue selection, system font menu bars, or an unstyled native select arrow/popup. Any upload/paste UX that only works on one OS or that paints default file-button chrome.

## Dialog density

Confirm / alert dialogs (`title` + optional `description` + `footer`, no form body) must be **compact**: omit empty `dialogBody`. Do not leave a padded hollow strip between header and footer (“空腰”).

- Use DS `@vertexidea/ui` `Dialog` — it skips body and applies compact panel when `children` is absent.
- Content / form dialogs keep a real body with fields; do not fake an empty body for spacing.
- Prefer `description` on the header for short copy; put actions in `footer`.

## Bar

1. **One job per view**: clear title, primary action, no competing hero CTAs.
2. **Density control**: respect size tiers (大/中/小/详) where grids exist; do not hard-code a single card size.
3. **Empty / loading / error**: every list and detail has intentional empty and failure states — not blank white.
4. **Keyboard**: focusable controls; Esc closes overlays; do not trap focus incorrectly.
5. **Feedback**: mutations show pending → success/error; never silent fail.
6. **Tokens**: use design-system tokens from `@vertexidea/ui`; avoid one-off hex sprawl in feature CSS.
7. **Motion**: purposeful, short (hover ≤150ms); honor reduced motion; ≤2–3 intentional motions per surface.
8. **Copy**: Chinese product UI matching prototype tone; error codes mapped to human text.
9. **Comments**: UI/style source has **no redundant comments**.
10. **Dialog density**: confirm dialogs must not show an empty body waist — see Dialog density above.

## Prototype vs product

The folder `ShoesShore客户端UI原型-20261105/` is **visual/IA reference only**. Do not copy its inline DATA mocks into production packages; wire through `/api/v0` → `apps/api`.

## Workbench scope (foundation)

Hero + primary CTA + capability entries + stats + notifications (expand / mark-all-read) + active jobs + recent generations + guides — driven by summary API. Judge modern clarity, not pixel match to the prototype.

## FAIL

- Broken primary flows (login shell, navigate modules, open task/asset).
- Unreadable contrast or clipped critical actions at 1280×720.
- Using cards/overlays that obscure the only CTA without escape.
- Shipping AI-slop visuals or scattered non-DS icons.
- Visible native/system control chrome (select popup, default file button, unstyled form skins).
- **Manual recover as primary path for transient read failures** — requiring the user to click「刷新」「重试」or F5 after a blip (network / 5xx / timeout) on catalogs, lists, queue badge, or pickers. Self-heal via re-fetch (backoff + last-good + visibility/online); do not ship a retry button as the recovery design. See ACCEPTANCE **A11**. Business 4xx / auth / form validation are not “transient.”
- **Login gate UX** — need-login product actions without a dismissible LoginGate, or a gate that cannot be closed to continue preview. See ACCEPTANCE **A12**.
- **Hollow confirm dialog** — header/footer with an empty padded `dialogBody` between them (“空腰”). Confirm dialogs must omit body / use compact DS Dialog.
