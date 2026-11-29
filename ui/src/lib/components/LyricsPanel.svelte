<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { beforeNavigate } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cancel01Icon,
		Maximize01Icon,
		Minimize01Icon
	} from '@hugeicons/core-free-icons';
	import LyricsView from './LyricsView.svelte';
	import BilingualToggle from './BilingualToggle.svelte';
	import { t } from '$lib/i18n.svelte';

	let { onClose, queueOpen = false }: { onClose: () => void; queueOpen?: boolean } = $props();

	let expanded = $state(false);

	beforeNavigate(() => {
		if (expanded) onClose();
	});

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<!-- Clickable backdrop scrim at ALL viewport widths so user is never trapped -->
<button
	type="button"
	class="absolute inset-0 z-30 cursor-default bg-black/25 backdrop-blur-[2px] dark:bg-black/45"
	onclick={onClose}
	aria-label={t('a11y.close_lyrics')}
	transition:fade={{ duration: 450, easing: cubicOut }}
></button>

<aside
	data-side-panel
	data-glass-surface
	transition:fly={{ x: 28, duration: 280, easing: cubicOut }}
	class="liquid-glass-surface pointer-events-auto absolute z-40 flex flex-col overflow-hidden rounded-[28px] border border-white/55 bg-white/88 backdrop-blur-2xl transition-[inset,width,right] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-white/15 dark:bg-[#14141D]/94 {expanded
		? `inset-3 ${queueOpen ? 'lg:right-[464px]' : ''}`
		: `inset-y-3 right-3 w-[360px] max-w-[88vw] ${queueOpen ? 'lg:right-[464px]' : ''}`}"
>
	<div
		data-side-panel-header
		class="flex items-center justify-between border-b border-black/[0.07] px-4 py-3.5 dark:border-white/[0.09]"
	>
		<h2 class="font-heading text-sm font-bold text-[#111114] dark:text-white">{t('lyrics.title')}</h2>
		<div class="flex items-center gap-1.5">
			<BilingualToggle variant="surface" size="sm" />
			<button
				type="button"
				onclick={() => (expanded = !expanded)}
				class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/[0.05] text-neutral-700 transition-[transform,background-color] duration-500 hover:scale-105 hover:bg-black/[0.1] active:scale-95 dark:bg-white/[0.08] dark:text-neutral-200 dark:hover:bg-white/[0.15]"
				aria-label={expanded ? t('a11y.shrink_lyrics') : t('a11y.expand_lyrics')}
			>
				<HugeiconsIcon
					icon={Maximize01Icon}
					altIcon={Minimize01Icon}
					showAlt={expanded}
					class="h-4 w-4"
				/>
			</button>
			<button
				type="button"
				onclick={onClose}
				title={t('a11y.close_lyrics')}
				aria-label={t('a11y.close_lyrics')}
				class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#111114] transition-[transform,background-color] duration-500 hover:scale-108 hover:bg-black/[0.12] active:scale-95 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
			>
				<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
			</button>
		</div>
	</div>
	<LyricsView {expanded} />
</aside>
