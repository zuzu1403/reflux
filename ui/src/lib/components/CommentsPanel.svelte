<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Cancel01Icon } from '@hugeicons/core-free-icons';
	import CommentsView from './CommentsView.svelte';
	import { t } from '$lib/i18n.svelte';

	let { onClose, queueOpen = false }: { onClose: () => void; queueOpen?: boolean } = $props();

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<button
	type="button"
	class="absolute inset-0 z-30 cursor-default bg-black/25 backdrop-blur-[2px] dark:bg-black/45"
	onclick={onClose}
	aria-label={t('a11y.close_comments')}
	transition:fade={{ duration: 450, easing: cubicOut }}
></button>

<aside
	data-side-panel
	transition:fly={{ x: 28, duration: 280, easing: cubicOut }}
	class="liquid-glass-surface pointer-events-auto absolute inset-y-3 right-3 z-40 flex w-[440px] max-w-[92vw] flex-col overflow-hidden rounded-[28px] border border-white/45 bg-white/88 backdrop-blur-2xl transition-[right] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:border-white/15 dark:bg-[#14141D]/94 {queueOpen
		? 'lg:right-[464px]'
		: ''}"
>
	<div
		data-side-panel-header
		class="flex items-center justify-between border-b border-black/[0.07] px-5 py-3.5 dark:border-white/[0.09]"
	>
		<h2 class="font-heading text-base font-bold text-[#111114] dark:text-white">{t('comments.title')}</h2>
		<button
			type="button"
			onclick={onClose}
			title={t('a11y.close_comments')}
			aria-label={t('a11y.close_comments')}
			class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#111114] transition-[transform,background-color] duration-500 hover:scale-108 hover:bg-black/[0.12] active:scale-95 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
		>
			<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
		</button>
	</div>
	<CommentsView />
</aside>
