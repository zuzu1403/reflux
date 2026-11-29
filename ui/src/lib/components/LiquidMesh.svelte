<script lang="ts">
	import { mode } from 'mode-watcher';
	import { playback } from '$lib/player.svelte';
	import { artworkAccent, toAccent } from '$lib/artcolor';
	import { THEMES, custom, theme } from '$lib/theme.svelte';
	import { thumb } from '$lib/thumb';

	let {
		playerMode = 'sidebar',
		playerWidth = 400,
		isDesktop = true
	}: {
		playerMode?: 'sidebar' | 'mini' | 'fullscreen';
		playerWidth?: number;
		isDesktop?: boolean;
	} = $props();

	let rawArtColor = $state<string | null>(null);
	let artSeq = 0;

	$effect(() => {
		const url = playback.now?.thumbnail ? thumb(playback.now.thumbnail, 120) : null;
		const seq = ++artSeq;
		if (!url) {
			rawArtColor = null;
			return;
		}
		artworkAccent(url)
			.then((picked) => {
				if (seq === artSeq) rawArtColor = picked;
			})
			.catch(() => {
				if (seq === artSeq) rawArtColor = null;
			});
	});

	const glowFallback = $derived(
		theme.id === 'monochrome'
			? mode.current === 'dark'
				? '#d4d4d4'
				: '#525252'
			: (custom.accent ??
				(theme.id === 'dual-tone' ? custom.dualPrimary : null) ??
				THEMES.find((preset) => preset.id === theme.id)?.color ??
				'#a855f7')
	);
	const glowColor = $derived(
		theme.id === 'monochrome'
			? glowFallback
			: rawArtColor
				? toAccent(rawArtColor, mode.current === 'dark')
				: glowFallback
	);
	const hasTrack = $derived(!!playback.now);
	const glowMode = $derived(
		playerMode === 'fullscreen'
			? 'fullscreen'
			: playerMode === 'mini' || !isDesktop
				? 'mini'
				: 'sidebar'
	);
</script>

<!--
  Ultra-lightweight Theme-Synced Gradient Backdrop + Main Player Ambient Glow.
  Uses pure multi-stop CSS linear/radial gradients (ZERO blur filters, ZERO continuous keyframes)
  so GPU fill-rate stays near zero while keeping a soft luminous aura radiating under the player.
-->
<div
	aria-hidden="true"
	data-liquid-mesh
	class="liquid-mesh pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
>
	<div class="reflux-bg-surface"></div>
	<div
		class="player-ambient-glow"
		data-mode={glowMode}
		data-active={hasTrack ? 'true' : 'false'}
		style="--player-glow-color: {glowColor}; --player-w: {playerWidth}px;"
	></div>
</div>

<style>
	.liquid-mesh {
		contain: strict;
	}

	/* =====================================================================
	   Layer 1: Lightweight Theme-Synced Gradient Surface (Light & Dark x 6 Themes)
	   ===================================================================== */
	.reflux-bg-surface {
		position: absolute;
		inset: 0;
		background-color: #f6f5fa;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(196, 181, 253, 0.34) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(253, 186, 116, 0.24) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(165, 243, 252, 0.28) 0%, transparent 72%),
			linear-gradient(145deg, #f8f7fc 0%, #f4f3f9 48%, #f9f6f8 100%);
		transition: background 420ms ease;
	}
	:global(html.dark) .reflux-bg-surface {
		background-color: #0b0b10;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(139, 92, 246, 0.16) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(212, 242, 88, 0.08) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(56, 189, 248, 0.1) 0%, transparent 72%),
			linear-gradient(155deg, #0d0d13 0%, #09090d 55%, #0e0c14 100%);
	}

	/* Obsidian Velvet */
	:global(html.theme-obsidian) .reflux-bg-surface {
		background-color: #ebe8f4;
		background-image:
			radial-gradient(62% 58% at 10% 10%, rgba(167, 139, 250, 0.32) 0%, transparent 72%),
			radial-gradient(54% 52% at 90% 18%, rgba(217, 70, 239, 0.14) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 92%, rgba(129, 140, 248, 0.22) 0%, transparent 72%),
			linear-gradient(145deg, #efecf8 0%, #e8e4f3 52%, #eeeaf7 100%);
	}
	:global(html.theme-obsidian.dark) .reflux-bg-surface {
		background-color: #090810;
		background-image:
			radial-gradient(64% 58% at 12% 10%, rgba(124, 58, 237, 0.22) 0%, transparent 74%),
			radial-gradient(54% 50% at 88% 18%, rgba(192, 132, 252, 0.13) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(79, 70, 229, 0.16) 0%, transparent 72%),
			linear-gradient(155deg, #0c0a16 0%, #08070f 56%, #100c1b 100%);
	}

	/* Frosted Pearl */
	:global(html.theme-pearl) .reflux-bg-surface {
		background-color: #f8f9fc;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(165, 180, 252, 0.24) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(125, 211, 252, 0.2) 0%, transparent 70%),
			radial-gradient(58% 54% at 22% 94%, rgba(203, 213, 225, 0.24) 0%, transparent 72%),
			linear-gradient(145deg, #fafbfe 0%, #f3f6fb 54%, #f7f8fc 100%);
	}
	:global(html.theme-pearl.dark) .reflux-bg-surface {
		background-color: #0f131b;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(99, 102, 241, 0.17) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(56, 189, 248, 0.12) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(148, 163, 184, 0.12) 0%, transparent 72%),
			linear-gradient(155deg, #101520 0%, #0c1018 55%, #121726 100%);
	}

	/* Aurora Vinyl */
	:global(html.theme-aurora) .reflux-bg-surface {
		background-color: #ebf7f3;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(52, 211, 153, 0.26) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(56, 189, 248, 0.2) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(94, 234, 212, 0.24) 0%, transparent 72%),
			linear-gradient(145deg, #effaf6 0%, #e7f6f1 52%, #edf8f7 100%);
	}
	:global(html.theme-aurora.dark) .reflux-bg-surface {
		background-color: #061312;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(16, 185, 129, 0.2) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(45, 212, 191, 0.13) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(56, 189, 248, 0.12) 0%, transparent 72%),
			linear-gradient(155deg, #071614 0%, #05100f 55%, #081817 100%);
	}

	/* Solaris Amber */
	:global(html.theme-solaris) .reflux-bg-surface {
		background-color: #fbf5ec;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(251, 191, 36, 0.28) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(251, 113, 133, 0.18) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(253, 186, 116, 0.24) 0%, transparent 72%),
			linear-gradient(145deg, #fdf8f0 0%, #faf2e6 54%, #fcf5ec 100%);
	}
	:global(html.theme-solaris.dark) .reflux-bg-surface {
		background-color: #140d07;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(245, 158, 11, 0.2) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(234, 88, 12, 0.14) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(251, 113, 133, 0.1) 0%, transparent 72%),
			linear-gradient(155deg, #170f08 0%, #110b06 55%, #1a1008 100%);
	}

	/* Sakura Mist */
	:global(html.theme-sakura) .reflux-bg-surface {
		background-color: #fcf1f6;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(244, 114, 182, 0.26) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(192, 132, 252, 0.2) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(251, 168, 212, 0.24) 0%, transparent 72%),
			linear-gradient(145deg, #fdf3f8 0%, #faeef4 54%, #fbf1f7 100%);
	}
	:global(html.theme-sakura.dark) .reflux-bg-surface {
		background-color: #150b12;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(236, 72, 153, 0.2) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(168, 85, 247, 0.14) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(244, 63, 94, 0.11) 0%, transparent 72%),
			linear-gradient(155deg, #180c14 0%, #120910 55%, #1c0e18 100%);
	}

	/* Đỏ (Crimson) */
	:global(html.theme-crimson) .reflux-bg-surface {
		background-color: #faf2f3;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(225, 29, 72, 0.2) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(244, 63, 94, 0.14) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(251, 113, 133, 0.2) 0%, transparent 72%),
			linear-gradient(145deg, #fcf5f6 0%, #f8eef0 54%, #fbf2f4 100%);
	}
	:global(html.theme-crimson.dark) .reflux-bg-surface {
		background-color: #12080b;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(185, 28, 58, 0.22) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(225, 29, 72, 0.14) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(159, 18, 57, 0.16) 0%, transparent 72%),
			linear-gradient(155deg, #16090d 0%, #10070a 55%, #190a0f 100%);
	}

	/* Đen trắng thuần (Pure Monochrome) */
	:global(html.theme-monochrome) .reflux-bg-surface {
		background-color: #f5f5f5;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(255, 255, 255, 0.8) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(212, 212, 212, 0.42) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(229, 229, 229, 0.5) 0%, transparent 72%),
			linear-gradient(145deg, #fafafa 0%, #f2f2f2 54%, #f7f7f7 100%);
	}
	:global(html.theme-monochrome.dark) .reflux-bg-surface {
		background-color: #080808;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(255, 255, 255, 0.08) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(163, 163, 163, 0.06) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(212, 212, 212, 0.06) 0%, transparent 72%),
			linear-gradient(155deg, #0b0b0b 0%, #070707 55%, #0d0d0d 100%);
	}

	/* Gam lạnh (Arctic) */
	:global(html.theme-arctic) .reflux-bg-surface {
		background-color: #eef6fa;
		background-image:
			radial-gradient(62% 58% at 10% 8%, rgba(56, 189, 248, 0.24) 0%, transparent 72%),
			radial-gradient(54% 52% at 92% 16%, rgba(103, 232, 249, 0.22) 0%, transparent 70%),
			radial-gradient(58% 54% at 24% 94%, rgba(148, 163, 184, 0.2) 0%, transparent 72%),
			linear-gradient(145deg, #f3f9fc 0%, #ebf4f9 54%, #eef7fa 100%);
	}
	:global(html.theme-arctic.dark) .reflux-bg-surface {
		background-color: #071119;
		background-image:
			radial-gradient(64% 56% at 12% 10%, rgba(2, 132, 199, 0.22) 0%, transparent 74%),
			radial-gradient(52% 48% at 88% 18%, rgba(34, 211, 238, 0.14) 0%, transparent 70%),
			radial-gradient(56% 52% at 20% 92%, rgba(56, 189, 248, 0.12) 0%, transparent 72%),
			linear-gradient(155deg, #091520 0%, #060f16 55%, #0a1824 100%);
	}

	/* Tự chọn 2 màu (Custom Dual-Tone) */
	:global(html.theme-dual-tone) .reflux-bg-surface {
		background-color: color-mix(in oklab, var(--dual-primary, #6366f1) 6%, #f6f6fb 94%);
		background-image:
			radial-gradient(
				62% 58% at 10% 8%,
				color-mix(in oklab, var(--dual-primary, #6366f1) 24%, transparent) 0%,
				transparent 72%
			),
			radial-gradient(
				54% 52% at 92% 16%,
				color-mix(in oklab, var(--dual-secondary, #ec4899) 22%, transparent) 0%,
				transparent 70%
			),
			radial-gradient(
				58% 54% at 24% 94%,
				color-mix(in oklab, var(--dual-secondary, #ec4899) 16%, transparent) 0%,
				transparent 72%
			),
			linear-gradient(145deg, #f9f9fd 0%, #f3f4fa 54%, #f8f7fc 100%);
	}
	:global(html.theme-dual-tone.dark) .reflux-bg-surface {
		background-color: color-mix(in oklab, var(--dual-primary, #6366f1) 8%, #090910 92%);
		background-image:
			radial-gradient(
				64% 56% at 12% 10%,
				color-mix(in oklab, var(--dual-primary, #6366f1) 24%, transparent) 0%,
				transparent 74%
			),
			radial-gradient(
				52% 48% at 88% 18%,
				color-mix(in oklab, var(--dual-secondary, #ec4899) 18%, transparent) 0%,
				transparent 70%
			),
			radial-gradient(
				56% 52% at 20% 92%,
				color-mix(in oklab, var(--dual-secondary, #ec4899) 12%, transparent) 0%,
				transparent 72%
			),
			linear-gradient(155deg, #0d0d15 0%, #09090e 55%, #0f0d16 100%);
	}

	/* =====================================================================
	   Layer 2: Soft Radial Ambient Glow behind/under Main Player
	   (pure multi-stop radial-gradient, ZERO filter: blur() for max FPS)
	   ===================================================================== */
	.player-ambient-glow {
		--glow-x: 72%;
		--glow-y: 48%;
		--glow-tint: color-mix(in oklab, var(--player-glow-color) 76%, white 24%);
		position: absolute;
		pointer-events: none;
		will-change: transform, opacity;
		background: radial-gradient(
			ellipse 68% 66% at var(--glow-x) var(--glow-y),
			color-mix(in oklab, var(--glow-tint) 38%, transparent) 0%,
			color-mix(in oklab, var(--glow-tint) 24%, transparent) 26%,
			color-mix(in oklab, var(--glow-tint) 11%, transparent) 52%,
			color-mix(in oklab, var(--glow-tint) 3.5%, transparent) 76%,
			transparent 100%
		);
		transition:
			--player-glow-color 900ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 500ms ease,
			transform 500ms cubic-bezier(0.22, 1, 0.36, 1),
			width 400ms ease,
			height 400ms ease;
	}

	:global(html.dark) .player-ambient-glow {
		--glow-tint: var(--player-glow-color);
		background: radial-gradient(
			ellipse 68% 66% at var(--glow-x) var(--glow-y),
			color-mix(in oklab, var(--glow-tint) 42%, transparent) 0%,
			color-mix(in oklab, var(--glow-tint) 26%, transparent) 26%,
			color-mix(in oklab, var(--glow-tint) 12%, transparent) 52%,
			color-mix(in oklab, var(--glow-tint) 4%, transparent) 76%,
			transparent 100%
		);
	}

	.player-ambient-glow[data-mode='sidebar'] {
		top: 50%;
		right: -64px;
		width: calc(var(--player-w, 400px) + 460px);
		height: min(92vh, 880px);
		transform: translate3d(0, -50%, 0);
		--glow-x: 72%;
		--glow-y: 48%;
	}

	.player-ambient-glow[data-mode='mini'] {
		top: 100%;
		right: -48px;
		width: 620px;
		height: 520px;
		transform: translate3d(0, -450px, 0);
		--glow-x: 66%;
		--glow-y: 66%;
	}

	.player-ambient-glow[data-mode='fullscreen'] {
		top: 50%;
		right: -4vw;
		width: 100vw;
		height: 92vh;
		transform: translate3d(0, -50%, 0);
		--glow-x: 52%;
		--glow-y: 48%;
	}

	.player-ambient-glow[data-active='false'] {
		opacity: 0.72;
	}
	.player-ambient-glow[data-active='true'] {
		opacity: 1;
	}
</style>
