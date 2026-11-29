---
name: Reflux
description: Tactile Liquid Glass & Vinyl desktop music player
colors:
  ink-obsidian: "#111114"
  electric-lime: "#d4f258"
  pearl-canvas: "#f5f5f7"
  pure-surface: "#ffffff"
  midnight-canvas: "#0d0d11"
  charcoal-card: "#14141b"
  muted-slate: "#6b7280"
  mist-silver: "#9ca3af"
typography:
  display:
    fontFamily: "Outfit Variable, DM Sans Variable, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Outfit Variable, DM Sans Variable, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Outfit Variable, DM Sans Variable, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "DM Sans Variable, Outfit Variable, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "DM Sans Variable, Outfit Variable, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.04em"
rounded:
  sm: "12px"
  md: "16px"
  lg: "26px"
  xl: "30px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-play-elevated:
    backgroundColor: "{colors.ink-obsidian}"
    textColor: "{colors.pure-surface}"
    rounded: "{rounded.pill}"
    size: "56px"
  button-transport-glass:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.pill}"
    size: "40px"
  chip-active:
    backgroundColor: "{colors.ink-obsidian}"
    textColor: "{colors.pure-surface}"
    rounded: "{rounded.pill}"
    padding: "6px 16px"
  chip-active-dark:
    backgroundColor: "{colors.electric-lime}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.pill}"
    padding: "6px 16px"
  card-glass-panel:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.xl}"
    padding: "20px"
  nav-dock-pill:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.ink-obsidian}"
    rounded: "{rounded.pill}"
    padding: "6px"
---

# Design System: Reflux

## Overview

**Creative North Star: "The Luminous Turntable"**

Reflux pairs weightless frosted Liquid Glass surfaces with the tactile warmth of physical vinyl records. A multi-stop ambient color mesh breathes gently beneath pearl-white translucent shells in Light Mode and obsidian-tinted glass in Dark Mode, allowing active track artwork to cast soft, unhurried color into the player horizon without overwhelming text contrast.

Every interaction obeys liquid physics: GPU-composited slides, smooth exponential scroll inertia, reversible 3D folder flaps, and an artwork-tinted Light Gradient progress bar. Restraint keeps the workspace breathable—surfaces stay calm so music typography, artist portraits, and synchronized karaoke lyrics take center stage.

**Key Characteristics:**
- Translucent frosted glass shells accented by crisp hairline top-left specular rims rather than heavy structural dividers.
- High-contrast dual-theme accents: deep Obsidian ink in Light Mode and Electric Lime in Dark Mode, complemented by dynamic artwork hue (`--art-h`).
- Tactile vinyl record geometry for collections (`VinylFolderCard`), mini-player turntables, and fullscreen album sleeves.
- Strict 60fps+ compositor discipline: `transform` and `opacity` only, with zero stacked full-screen blur readbacks.

## Colors

A quiet, high-contrast neutral foundation that lets album artwork and ambient pastel clouds supply the emotional color.

### Primary
- **Obsidian Ink** (`colors.ink-obsidian`): Primary active pills, light-mode headings, and high-contrast interactive controls.
- **Electric Lime** (`colors.electric-lime`): Signature dark-mode accent for active navigation indicators, active tab pills, liked states, and live karaoke glow.

### Neutral
- **Pearl Canvas** (`colors.pearl-canvas`): Light-mode application backdrop beneath the ambient liquid mesh.
- **Pure Surface** (`colors.pure-surface`): Base tint for light-mode frosted glass shells (used at 55%–80% translucency).
- **Midnight Canvas** (`colors.midnight-canvas`): Dark-mode application backdrop providing deep luminous contrast.
- **Charcoal Card** (`colors.charcoal-card`): Dark-mode surface base for cards, drawers, and elevated popovers.
- **Muted Slate** (`colors.muted-slate`): Secondary artist metadata and timestamps in Light Mode.
- **Mist Silver** (`colors.mist-silver`): Secondary metadata and inactive icon glyphs in Dark Mode.

**The Artwork Aura Rule.** Dynamic album hue (`--art-h`) glows only inside the Now Playing horizon, Light Gradient progress bar, and active button halos—never tinting body text or muting legibility.

## Typography

**Display Font:** Outfit Variable (with DM Sans Variable, sans-serif fallback)
**Body Font:** DM Sans Variable (with Outfit Variable, sans-serif fallback)
**Label/Mono Font:** System monospace (`tabular-nums` for live timers)

**Character:** Geometric, friendly, and unhurried—Outfit delivers crisp modern headlines for greetings, track titles, and section headings while DM Sans keeps dense artist credits, chips, and menus effortless to scan.

### Hierarchy
- **Display** (700, 32px, 1.15): Editorial hero greetings and fullscreen track titles.
- **Headline** (600, 20px, 1.25): Sidebar Now Playing track titles and primary section headers.
- **Title** (600, 15px, 1.35): Mini Player titles, feature cards, and drawer titles.
- **Body** (500, 14px, 1.45): Navigation labels, pill tabs, track list titles, and artist lines.
- **Label** (600, 12px, 1.2, uppercase tracking `0.04em`): Now Playing header tags, badges, and live playback timestamps (`tabular-nums`).

**The Tabular Clock Rule.** Every playback counter and duration readout enforces `tabular-nums` so seconds glide silently without horizontal jitter.

## Layout

Three-zone desktop composition framed inside a borderless custom-titlebar window:
1. **Left Vertical Navigation Rail (`FloatingDock`):** Vertically centered along the horizontal midline (`grid-rows-[1fr_auto_1fr]`) with a vertical navigation capsule in the center and a compact Theme/Settings capsule anchored at the bottom-left.
2. **Center Fluid Workspace (`<main>`):** Exponentially damped wheel scrolling (`smoothScroll`) with `24px` (`px-6`) horizontal rhythm, sticky frosted mood chip bar, editorial hero card, compact `132px` Vinyl Folder grid, daily track rows, and horizontal shelves with negative-margin overflow breathing room (`-mx-6 px-6 pt-10 -mt-7`).
3. **Right Resizable Player (`NowPlayingPanel`):** `320px–560px` (default `400px`) resizable Sidebar mode, collapsible to a centered `540px` Floating Mini Player (`65%` controls + frameless live lyric ticker / `35%` interactive spinning vinyl), or expandable to a 3-column Editorial Fullscreen view.

## Elevation & Depth

Reflux uses layered translucency paired with crisp inner hairline rims (`inset 0 1px 0`) and soft, wide ambient shadows rather than hard drop shadows or opaque gray borders. Depth communicates hierarchy: the ambient mesh sits furthest back, scrolling content floats cleanly above it, frosted navigation and Now Playing panels hover at mid-elevation, and drawers/popovers sit highest.

### Shadow Vocabulary
- **Liquid Glass Surface (Light):** `inset 0 1px 0 rgba(255,255,255,0.72), inset 1px 0 0 rgba(255,255,255,0.45), 0 12px 40px rgba(0,0,0,0.06)` — Used on panels, floating capsules, and cards.
- **Liquid Glass Surface (Dark):** `inset 0 1px 0 rgba(255,255,255,0.16), inset 1px 0 0 rgba(255,255,255,0.08), 0 16px 48px rgba(0,0,0,0.44)` — Used on dark glass panels.
- **Elevated Glass Play:** `inset 0 1px 1px rgba(255,255,255,0.42), 0 10px 28px rgba(0,0,0,0.2), 0 0 26px oklch(0.66 0.16 var(--art-h) / 0.34)` — Primary play/pause focal control.

**The Single-Pass Blur Rule.** Never stack full-screen `backdrop-blur` over animated backgrounds or apply `backdrop-blur` to dozens of scrolling cards; reserve real backdrop blur for primary floating chrome (`12px–24px` max kernel).

## Shapes

Generous, organic pill and squircle geometry throughout:
- **Outer Player Shells:** Soft large curvature (`30px` sidebar, `28px` drawers and mini player, `26px` hero card).
- **Navigation Capsules, Pills, Buttons, Sliders:** Full pill silhouettes (`9999px`).
- **Vinyl Folder Pockets & Thumbnails:** Clean soft corners (`12px–16px`) paired with true circular vinyl discs and `54%`-diameter circular artist labels.

## Components

### Buttons
- **Shape:** Full circle or pill (`9999px`).
- **Primary (Elevated Frosted Glass Play/Pause):** `56px` circular high-contrast frosted glass (`colors.ink-obsidian` glass in Light, translucent white glass in Dark) with top dome sheen and soft artwork-hued outer glow.
- **Secondary (Prev / Next):** `40px` minimalist frosted glass circles (`backdrop-blur-md`) with crisp inner highlight and smooth `500ms` hover elevation.
- **Icon Actions (Heart, Shuffle, Repeat, Lyrics, Queue, Comments):** Soft circular hover wash with a luminous `4px` active dot beneath the glyph when engaged.

### Chips
- **Style:** Full-pill mood filter buttons (`6px 16px` padding) riding over a 3-piece GPU transform-only sliding active pill and a sliding translucent hover ghost pill.
- **State:** Active text flips cleanly to pure white on Obsidian Ink (Light) or Obsidian Ink on Electric Lime (Dark).

### Navigation
- **FloatingDock:** Vertically centered left pill capsule (`44px` circular hit targets) with a pure-circle GPU sliding active orb, magnetic translucent hover orb, and crisp right-sliding glass tooltips.

### Vinyl Folders
- **Signature Component:** Single-path SVG folder back with exposed top-left tab, `+8px` right-shifted `76%` glossy black vinyl disc featuring a `54%` artist thumbnail center label, and a translucent gradient front flap that opens forward in 3D (`rotateX(-24deg)`) on hover using the SNAP curve (`cubic-bezier(0.87, 0, 0.13, 1)`).

### Light Gradient Progress Bar
- **Signature Component:** Straight `4px` rounded track expanding smoothly via GPU `scaleY(1.5)` on hover, filled with an artwork-hue-to-white light gradient, slow shimmer stream while playing, compact glowing playhead orb, and floating frosted timestamp tooltip.

## Do's and Don'ts

### Do:
- **Do** animate strictly with GPU `transform` and `opacity` using `--ease-liquid` (`cubic-bezier(0.22, 1, 0.36, 1)`) for UI motion and `--ease-snap` (`cubic-bezier(0.87, 0, 0.13, 1)`) for Vinyl Folder mechanics.
- **Do** give horizontal scrolling rails matching internal padding and negative margins (`pt-10 pb-6 px-6 -mt-7 -mb-4 -mx-6`) so rising vinyl discs and glows never clip.
- **Do** keep `animation-fill-mode: both` on route and tab reveal keyframes to prevent frame-0 flicker.

### Don't:
- **Don't** use `transition-all` or animate layout/paint properties (`width`, `height`, `top`, `left`, `box-shadow`, full-section `filter: blur()`).
- **Don't** attach infinite `@keyframes spin` directly to `:hover` (prevents snapback on pointer leave); use reversible `rotate()` transitions on folders and rAF angle tracking on the Mini Player turntable.
- **Don't** add text badges like `PLAYLIST` over the Vinyl Folder glass flap or box-frame the Mini Player single-line lyric ticker.
