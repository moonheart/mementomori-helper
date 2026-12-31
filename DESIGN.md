---
name: MementoMori 助手
description: Clothbound storybook workbench for multi-account MementoMori players.
colors:
  primary: "#8f2d3a"
  primary-dark: "#d9b25e"
  ribbon: "#8f2d3a"
  cloth: "#16333a"
  cloth-deep: "#0e2429"
  paper: "#f6efdf"
  card: "#fbf6e8"
  ink: "#2a2419"
  muted: "#75684f"
  border: "#d8c9a6"
  gold: "#c9a24b"
  night-bg: "#0f1c1f"
  night-card: "#142629"
  night-ink: "#f0e7d2"
  night-border: "#2b4347"
  success: "#2e6b4a"
  warning: "#a3732a"
  info: "#2f5f8a"
  violet: "#6b4c8f"
typography:
  display:
    fontFamily: "Noto Serif SC, Source Han Serif SC, Songti SC, STSong, SimSun, serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.15
  headline:
    fontFamily: "Noto Serif SC, Source Han Serif SC, Songti SC, STSong, SimSun, serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "Noto Serif SC, Source Han Serif SC, Songti SC, STSong, SimSun, serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Noto Sans SC, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Noto Sans SC, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "3px"
  md: "4px"
  lg: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#fdf4e3"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "36px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "20px"
  sidebar-active:
    backgroundColor: "#f2e8d2"
    textColor: "{colors.cloth}"
    rounded: "{rounded.sm}"
    padding: "3px 8px"
  bookmark-ribbon:
    backgroundColor: "{colors.ribbon}"
    textColor: "#fdf1dd"
    rounded: "{rounded.md}"
    padding: "10px 20px"
  status-pill:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "999px"
    padding: "2px 10px"
---

# Design System: MementoMori 助手

## Overview

**Creative North Star: "Clothbound Storybook"**

The helper is bound like a volume of the game's own storybook: a teal bookcloth spine carries the navigation, cream paper panes carry the work, and one ruby ribbon marks the page you are on and what remains today. The world enters only through type, palette, density and a single signature move — never through a game-screen layout or painted scenery.

The interface is first a working tool for multi-account players: navigation groups by task, the default view answers "今天还剩什么" before any long-term report, and failures, loading and zeros never pretend to be each other. Game-native sprites and names remain the recognition anchors; the visual direction stays a light borrowing of the game's watercolour/ink identity, not a reskin.

**Key Characteristics:**
- Teal cloth sidebar with gilt lettering and a ruby ribbon marker for the active page.
- Warm rag-paper panes with hairline tan rules and gold-tinted header bands.
- Serif display headings against a compact sans UI body.
- Ruby as the single action colour; gold reserved for rules, focus and quiet accents.
- Dark theme reads as the same book after dark: ink-blue cloth, deep teal paper, cream type.

## Colors

A warm paper-and-ink palette with a committed teal shell and ruby accent; state colours are few and always paired with a label or numeric count.

### Primary
- **Ruby Ribbon** (#8f2d3a): primary buttons, bookmark ribbon, active nav marker, pending counts, key status.
- **Gilt Gold** (#c9a24b): focus rings, hairline rules on cloth, gem tips, headers' tinted band.

### Neutral
- **Bookcloth Teal** (#16333a): sidebar surface in light mode.
- **Deep Bookcloth** (#0e2429): sidebar depth and shadow tint.
- **Rag Paper** (#f6efdf): page ground.
- **Leaf Paper** (#fbf6e8): card and pane surfaces.
- **Ink** (#2a2419): primary text on paper.
- **Faded Ink** (#75684f): secondary text on paper.
- **Tan Rule** (#d8c9a6): borders and dividers.

### Night edition
- **Ink Night** (#0f1c1f): dark-mode page ground.
- **Night Leaf** (#142629): dark-mode panes.
- **Night Border** (#2b4347): dark-mode rules.
- **Cream Ink** (#f0e7d2): dark-mode text.
- **Night Gilt** (#d9b25e): dark-mode primary and focus.

### Status
- **Forest** (#2e6b4a), **Amber Ink** (#a3732a), **Harbour Blue** (#2f5f8a), **Amethyst** (#6b4c8f), **Teal Ink** (#2e7d7a): checklist category accents, alert tints and account states, always with text or counts.

## Typography

**Display Font:** Noto Serif SC, Source Han Serif SC, Songti SC, STSong, SimSun, serif.
**Body Font:** Noto Sans SC, PingFang SC, Hiragino Sans GB, Microsoft YaHei, Segoe UI, system-ui, sans-serif.

The serif stack supplies the storybook voice for page titles, card titles and the wordmark; it is rendered in weights 600–700 so it stays firm next to dense tables. Body copy stays in the system CJK sans stack for legibility at 13px and five languages.

### Hierarchy
- **Display** (700, 32–36px, line-height 1.15, tracking 0.01em): the page's answer line ("今天还剩什么") at the top of the default view.
- **Headline** (600, 20–24px, line-height 1.25): account and secondary page titles.
- **Title** (600, 15–16px, line-height 1.35): card and pane titles.
- **Body** (400/500, 13px, line-height 1.5): list rows, settings and copy.
- **Label** (500, 10.5–11px, tracking 0.1–0.22em where used as a group masthead): metadata, section labels, progress fractions.

## Layout

The app is a fixed-height shell: a 242px cloth sidebar on desktop (static from `md` up, a slide-in drawer below `md`) and a flexible main column with a paper header and a scrollable paper ground (`p-4` on phones, `px-7 py-6` from `md` up). Content is capped at 1400px and centered on wide screens. The default view leads with its answer strip and bookmark ribbon, then a two-column grid (`1.45fr / 1fr` from `xl` up, stacked below) with the daily ledger left and account/resource/shortcut panes right. Spacing rhythm uses 4 / 8 / 16 / 24 / 32px steps; card interior padding is 20px, header bands 14–16px.

## Elevation & Depth

Flat paper with restrained lift: cards use a 1px tan border, a 1px inner top highlight and one soft low shadow. Depth comes from tonal layering (paper ground → leaf pane → gold-tinted header band → cloth spine), not from stacked elevation levels or blur.

**Shadow Vocabulary**
- **Paper Lift** (`inset 0 1px 0 rgba(255,255,255,.45), 0 4px 12px rgba(14,36,41,.07)`): cards and panes in light mode.
- **Night Lift** (`inset 0 1px 0 rgba(255,255,255,.06), 0 4px 14px rgba(0,0,0,.28)`): panes in dark mode.
- **Ribbon Edge** (`0 3px 0 rgba(108,32,43,.7)`): the bookmark ribbon's lower edge.

## Shapes

Corners are tight and book-like: 3px on buttons, inputs and nav items; 4px on cards, panes and the ribbon; 6px on dialogs. Borders are 1px solid tan rules (or night border in dark mode); dividers inside ledgers are dashed hairlines. The only non-rectangular geometry is the small ribbon flag that extends from the active sidebar item and the bookmark ribbon's slight lower edge.

## Components

**Buttons** carry the action tone: ruby fill with cream text for primary, leaf-paper fill with tan border for outline, transparent for ghost; 36px default height, 32px small; 3px radius; 2px gold focus ring with 2px offset; disabled drops to 50% opacity.

**Cards / Panes** are leaf-paper rectangles with 4px radius and Paper Lift. `CardHeader` becomes a gold-tinted band with a bottom rule; `CardTitle` is an `<h2>` in serif 15px. Cards inside cards are avoided; use full-width ledger rows or divided sections instead.

**Sidebar (Cloth Spine)** is the signature navigation: teal repeating-weave texture, gilt serif wordmark, six chapter groups with small tracked labels, lucide icons at 16px, 13px labels. The active row is a cream slip with ruby text and a 9px ruby ribbon flag on its right edge. The footer is an account bookplate linking to `/accounts` with a square serif initial tile.

**Bookmark Ribbon** sits directly under the default-view answer line: ruby background, cream serif count label, the remaining items as underlined text buttons with their progress fractions, and an anchor to the full ledger. When nothing remains it reads as the all-done state instead of collapsing.

**Daily Ledger** lists items in task groups. Each group header carries a category icon in its accent colour plus a `done / total` fraction; each row is a 4px status circle (filled with the category accent and a check when done), the item name, tabular progress and a small outline "前往" button only when incomplete.

**Account Bookplates** are divided rows with a round serif initial, name, world/online line and a check for the current account; switching reloads the default view. The header account menu exposes the same quick switch.

**Status Pills and Alerts** use tinted full borders (never a one-sided stripe) with an icon and text; pills are rounded-full and 11px medium.

**Game Shortcut Grid** renders the real game sprites at 44px with 11px labels beneath, wrapped in real buttons with hover/focus background. Badges are small ruby dots, never bouncing.

## Do's and Don'ts

### Do:
- **Do** keep the teal cloth shell (#16333a), paper panes (#fbf6e8) and ruby action colour (#8f2d3a) as the fixed frame on every page.
- **Do** put "今天还剩什么" and its remaining-count ribbon in the first viewport of the default page.
- **Do** render loading, error and empty states as distinct panes; the dashboard error state must hide resources and checklist rather than showing zeros.
- **Do** use real `<button>` / `<a>` elements for every click target with a 2px gold focus ring.
- **Do** keep game sprites, item names and system names as the recognition anchors.
- **Do** pair colour with text, icon or numeric progress in every state.

### Don't:
- **Don't** reintroduce purple/pink gradients, gradient text, or bouncing notification icons.
- **Don't** turn the app into a literal game screen or cover it in watercolour scenery; the world enters as palette, type, density and the one ribbon/signature move.
- **Don't** use one-sided coloured bars on rounded boxes for alerts or status.
- **Don't** place cards inside cards or use equal-size icon-and-text card grids as the page structure.
- **Don't** use the default shadcn rounded-xl white card look or a neutral grey-on-white admin palette.
- **Don't** make the game's daily checklist secondary to long-term growth reports.
