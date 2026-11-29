<script lang="ts">
	import { scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';

	let {
		paused = false,
		tone = 'surface',
		size = 'md',
		align = 'center',
		class: className = ''
	}: {
		paused?: boolean;
		tone?: 'on-art' | 'surface' | 'accent';
		size?: 'sm' | 'md' | 'lg';
		align?: 'left' | 'center';
		class?: string;
	} = $props();

	const dotSize = $derived(
		size === 'sm' ? 'size-1.5' : size === 'lg' ? 'size-2.5' : 'size-2'
	);
	const gapClass = $derived(
		size === 'sm' ? 'gap-1.5' : size === 'lg' ? 'gap-2.5' : 'gap-2'
	);
	const toneClass = $derived(
		tone === 'on-art'
			? 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.75)]'
			: tone === 'accent'
				? 'bg-[#111114] shadow-[0_0_10px_oklch(0.68_0.16_var(--art-h)/0.45)] dark:bg-[#D4F258] dark:shadow-[0_0_12px_rgba(212,242,88,0.7)]'
				: 'bg-[#111114]/75 shadow-[0_0_10px_rgba(17,17,20,0.2)] dark:bg-white/90 dark:shadow-[0_0_12px_rgba(212,242,88,0.45)]'
	);
</script>

<div
	role="status"
	aria-label="Instrumental"
	in:scale={{ start: 0.78, opacity: 0, duration: 360, easing: cubicOut }}
	out:scale={{ start: 0.72, opacity: 0, duration: 280, easing: cubicOut }}
	class="inline-flex items-center {gapClass} {align === 'center' ? 'justify-center' : 'justify-start'} {className}"
>
	{#each [0, 1, 2] as idx (idx)}
		<span
			class="liquid-wait-dot rounded-full {dotSize} {toneClass}"
			style="animation-delay: {idx * 220}ms; animation-play-state: {paused ? 'paused' : 'running'};"
		></span>
	{/each}
</div>

<style>
	@keyframes liquid-dot-wave {
		0%,
		100% {
			transform: translate3d(0, 1.5px, 0) scale(0.84);
			opacity: 0.42;
		}
		42% {
			transform: translate3d(0, -3.5px, 0) scale(1.16);
			opacity: 1;
		}
		75% {
			transform: translate3d(0, 0.5px, 0) scale(0.94);
			opacity: 0.65;
		}
	}

	.liquid-wait-dot {
		animation: liquid-dot-wave 1.7s ease-in-out infinite;
		will-change: transform, opacity;
	}
</style>
