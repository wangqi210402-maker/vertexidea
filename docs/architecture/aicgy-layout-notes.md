# aicgy.com workspace — layout notes (reference only)

Source inspected: `https://www.aicgy.com/workspace?project=image` and `?project=video` (2026-11-06).  
Scope: **structure, hierarchy, density, motion** — not their brand palette. Vertexidea keeps **light monochrome + one cool accent**.

Captured surfaces: image composer hero, image template waterfall, video composer, video 9:16 template grid.

---

## Layout structure

### Shell
- **Narrow left rail** (~60px): icon-over-label items (首页 / 生图 / 视频 / 任务 / 作品中心). Active = soft filled rounded square (~10px radius), not a thick pill or glow bar.
- **Top bar** (~48px): product title left; secondary actions (客服, 登录) as light outlined pills right. No dense chrome.
- **Main column** fills the rest; first screen is a **centered stage** (composer ~900px wide), not a 3-pane IDE.

### Image gen — composer
Floating card class pattern: `generation-editor compact-composer`.

| Token | Observed |
|---|---|
| Width | ~900px centered |
| Radius | ~24–28px |
| Border | hairline ~`#e9ebe8` |
| Shadow | soft dual layer (`0 22px 55px` + light near shadow), no neon glow |
| Body | left **reference drop zone** + right **prompt textarea** |
| Toolbar | bottom row of compact selects (模型 / 精度 / 比例 / …) |
| Submit | circular icon CTA, bottom-right of toolbar |

Below composer: **workflow shortcut row** (7 icon+label actions, ~8px gap) — secondary modes, not primary nav.

### Video gen — composer
Same shell + centered card. Differences worth copying structurally:
- Dual media slots: **image** + **video** drop zones beside the prompt.
- Toolbar params shift to video (分辨率 / 时长 / 比例 / 音频) + optional “裁剪视频”.
- Fewer workflow shortcuts (~5), same icon-first row under the card.

### Template waterfall / case grid
Not true CSS masonry columns — **CSS grid** that *reads* like a waterfall of equal-width cards:

| Mode | Columns | Gap | Media aspect |
|---|---|---|---|
| Image (`.case-card-grid`) | **4** | `24px` row / `18px` col | **3:4** |
| Video (`.case-card-grid.is-video`) | **5** | same | **9:16** |

Section chrome above the grid:
- Section H2 (~27px, medium weight) + short muted subtitle + text CTA (“挑选案例…”) on the right.
- **Filter chips** (~35px tall, 10px radius, 8×14 padding): selected = soft fill + hairline border; idle = transparent, muted ink. Counts in label (“全部 179”).

Floating **discover hint** between composer and grid (`.case-discover-toggle`): ~388×80, radius ~22px, soft shadow, stacked thumb previews + chevron — invites scroll without competing with the composer.

### Card anatomy
- **Media shell** (`.case-card-media`): `border-radius: 16px`, muted paper fill, `overflow: hidden`, image `object-fit: cover`.
- **Badge** (optional, image): absolute bottom-left, dark translucent chip (`rgba(25,32,22,.72)`), 11px type — count like “18 张场景”.
- **Caption row**: below media (not overlaid); ID as `strong` ~13px; helper `small` ~11px muted; trailing chevron / actions.
- **Video extras**: centered play disc (~44px, dark translucent); footer actions **播放 / 使用** as quiet text buttons — no heavy card chrome.

---

## Hierarchy & density (premium cues)

1. **One job above the fold**: hero line (~42px) + one supporting sentence + composer. Waterfall is *below*, revealed by scroll / discover chip.
2. **Breathing room over dashboard density**: large negative space around the ~900px stage; grid gutters 18–24px keep cards readable without borders.
3. **Icon-first secondary actions**: rail + workflow row use thin line icons; text is caption-scale (10–12px).
4. **Hairlines + soft elevation**, not boxes stacked in boxes. Depth from one floating composer + discover chip; grid cards are flat media with radius only.
5. **Filter chips stay quiet** — selected state is a tint, not a saturated primary bar.

---

## Motion / hover worth copying

| Interaction | Behavior |
|---|---|
| Template media hover | `img { transform: scale(1.025); transition: 0.25s }` — subtle zoom inside clipped radius |
| Generate CTA hover | slight `translateY(-1px)` + shadow deepen (~0.15s) |
| Settings gear hover | soft bg + tiny `rotate(8deg)` |
| Discover chevron | `transform` on arrow disc (~0.2s) |
| Video play overlay hover | darken play disc background |
| Card action buttons hover | soft tint fill + olive ink (adapt to our cool accent) |
| Focus rings | soft accent wash, not neon outline |

Keep transitions short (~150–250ms). Prefer **scale/opacity/translate** over glow blooms.

---

## Palette — what to AVOID (do not copy)

Their live tokens lean **lime accent + sky radial canvas glows**, not classic purple — still treat as AI-tool chrome to reject:

- **AI purple / lilac / indigo** fills, gradients, or focus rings (they still ship `--reverse-lilac: #8c78f3` on reverse tools).
- **Neon accent glow** on CTAs (`box-shadow` with saturated lime/violet bloom).
- **Multi-stop radial “aurora” canvas** (soft blue/mint ellipses behind the stage).
- **High-chroma lime submit** as brand identity — map CTA to Vertexidea’s **single cool accent** on light monochrome paper.
- Glow-heavy glass / multi-layer neon shadows.

**Keep instead:** white/near-white paper, graphite ink, hairline neutrals, one cool accent for active rail + primary CTA + focus.

---

## Vertexidea takeaways (layout only)

1. Centered first-screen composer card (~900px, large radius, soft shadow) over a quiet canvas — not a cluttered multi-pane console.
2. Icon rail (~60px) + optional workflow shortcut row; modes switch without rebuilding the shell.
3. Template library as responsive equal-column grid (4 image / denser for video), 18×24 gaps, 16px media radius, caption under media.
4. Quiet filter chips + scroll-discover chip bridging composer → waterfall.
5. Motion: gentle media zoom and 1px CTA lift — never purple/glow aurora chrome.
6. **Route-switch chunk load:** Suspense fallbacks should echo the silhouette above (composer card + gallery grid bones), not a centered spinner — see `ModuleRouteSkeleton` / `docs/architecture/user-nav-transitions.md`.
