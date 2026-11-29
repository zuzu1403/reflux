<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Cancel01Icon } from '@hugeicons/core-free-icons';
	import QueueList from './QueueList.svelte';
	import { t } from '$lib/i18n.svelte';

	let { onClose }: { onClose: () => void } = $props();

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<!-- Full backdrop scrim on ALL screen sizes so clicking outside ALWAYS dismisses cleanly -->
<button
	type="button"
	class="absolute inset-0 z-30 cursor-default bg-black/25 backdrop-blur-[2px] dark:bg-black/45"
	onclick={onClose}
	aria-label={t('a11y.close_queue')}
	transition:fade={{ duration: 240, easing: cubicOut }}
></button>

<aside
	data-side-panel
	transition:fly={{ x: 28, duration: 280, easing: cubicOut }}
	class="liquid-glass-surface pointer-events-auto absolute inset-y-3 right-3 z-40 flex w-[440px] max-w-[92vw] flex-col overflow-hidden rounded-[28px] border border-white/45 bg-white/88 backdrop-blur-2xl dark:border-white/15 dark:bg-[#14141D]/94"
>
	<div
		data-side-panel-header
		class="flex items-center justify-between border-b border-black/[0.07] px-4 py-3.5 dark:border-white/[0.09]"
	>
		<h2 class="font-heading text-sm font-bold text-[#111114] dark:text-white">{t('queue.title')}</h2>
		<button
			type="button"
			onclick={onClose}
			title={t('a11y.close_queue')}
			aria-label={t('a11y.close_queue')}
			class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#111114] transition-[transform,background-color] duration-200 hover:scale-105 hover:bg-black/[0.12] active:scale-95 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
		>
			<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
		</button>
	</div>
	<QueueList />
</aside>
