# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Personal desktop music listeners on Windows who want a fast, tactile, distraction-free native music player for streaming YouTube Music and playing local audio files side by side.

## Product Purpose

Reflux is a standalone desktop music player built on Tauri v2, `libmpv`, and SvelteKit. It unifies YouTube Music browsing, personal library management, search, listening statistics, queue management, and synchronized word-level karaoke lyrics inside a responsive three-zone desktop workspace. Success means effortless playback control, immediate visual feedback, and 60fps+ fluidity across Light and Dark modes.

## Positioning

Unlike browser tabs or generic Electron wrappers, Reflux pairs native `libmpv` audio playback and local library indexing with an expressive, tactile three-mode player (Resizable Sidebar, Floating Mini Player with interactive vinyl turntable, and Editorial Fullscreen) plus live synchronized karaoke lyrics.

## Operating Context

Runs natively on Windows via Tauri v2 WebView2 (`com.reflux.music`, v1.0.0) with a SvelteKit + Vite dev server (`http://localhost:5183/`) during development. Supports Vietnamese and multilingual localization (`$lib/i18n.svelte`), light/dark theme switching (`mode-watcher`), mouse wheel inertia scrolling, and keyboard navigation.

## Capabilities and Constraints

- **Preserved core playback engine:** All Rust Tauri commands, `libmpv` playback, `innertube`, `karaoke`, `player` crates, queue/shuffle/repeat, tempo/pitch controls, and audio pipeline must remain intact during UI iteration.
- **Standalone identity:** Reflux (`v1.0.0`, identifier `com.reflux.music`) is completely decoupled from upstream Limusic auto-updater, Discord RPC, and scrobbling.
- **Three player modes:** Resizable right Sidebar (`320px–560px`), Floating Mini Player, and Editorial Fullscreen view must all stay functional and visually synchronized.
- **Performance ceiling:** Animations and scrolling must maintain locked 60fps+ in Windows WebView2 using GPU-composited `transform` and `opacity` properties without layout thrashing or stacked full-screen blur readbacks.

## Brand Commitments

- **Product name:** Reflux (`v1.0.0`).
- **Icon asset:** `ui/src/lib/assets/reflux-icon.png` (and Tauri bundle icons in `src-tauri/icons/`).
- **Language:** Vietnamese primary UI copy in user-facing iterations, powered by existing i18n keys.

## Evidence on Hand

- Live SvelteKit frontend in `ui/src/` with Home (`+page.svelte`), Library (`library/+page.svelte`), Search (`search/+page.svelte`), Stats (`stats/+page.svelte`), Playlist/Album/Artist routes, `FloatingDock.svelte`, `NowPlayingPanel.svelte`, `VinylFolderCard.svelte`, and `KaraokeLiveLyrics.svelte`.
- Custom brand icon in `ui/src/lib/assets/reflux-icon.png` and `reflux-icon.png`.
- No external marketing testimonials, benchmarks, or pricing tiers exist; future work must not fabricate them.

## Product Principles

- **Playback first, chrome recedes:** Music controls, track clarity, and live lyrics remain immediately reachable and legible across all three player modes.
- **Physicality without heaviness:** Tactile vinyl and frosted glass metaphors should feel light, responsive, and unhurried rather than noisy or slow.
- **Consistent rhythm across modes:** Switching between Home tabs, Navigation views, and Sidebar / Mini / Fullscreen player states should feel like one continuous instrument.
- **Zero-jank responsiveness:** Every visual enhancement must stay strictly within WebView2 GPU compositing budgets.
