<!--
	Filter box for a track list (playlist / album header).

	Purely client-side, over the rows already loaded. A long playlist arrives a page at a time, so
	the pages the sentinel hasn't fetched yet can't match. A list that pages passes `onfocus` and
	starts fetching the rest there, so the walk runs while the query is still being typed.
-->
<script module lang="ts">
	import type { SongItem } from '$lib/api';

	/** Substring match over title, artist and album. Empty query returns the list untouched. */
	export function filterTracks<T extends SongItem>(items: T[], query: string): T[] {
		const q = query.trim().toLowerCase();
		if (!q) return items;
		return items.filter(
			(t) =>
				t.title?.toLowerCase().includes(q) ||
				t.artists?.toLowerCase().includes(q) ||
				t.album?.toLowerCase().includes(q)
		);
	}
</script>

<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { SearchList01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
	import { t } from '$lib/i18n.svelte';

	let {
		value = $bindable(''),
		placeholder = t('common.search_this_list'),
		onfocus
	}: { value?: string; placeholder?: string; onfocus?: () => void } = $props();
</script>

<div
	class="flex max-w-full min-w-0 items-center gap-2 rounded-full border border-white/75 bg-white/84 py-1.5 pl-3.5 pr-2.5 text-foreground shadow-[0_6px_20px_rgba(15,15,24,0.08),inset_0_1px_0_rgba(255,255,255,0.88)] backdrop-blur-xl transition-colors focus-within:border-primary/60 dark:border-white/16 dark:bg-[#141522]/84 dark:shadow-[0_8px_24px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.08)]"
>
	<HugeiconsIcon
		icon={SearchList01Icon}
		strokeWidth={2.2}
		class="h-4 w-4 shrink-0 text-foreground/65"
	/>
	<input
		bind:value
		{placeholder}
		aria-label={placeholder}
		{onfocus}
		class="w-48 min-w-0 appearance-none border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-foreground/55"
		onkeydown={(e) => e.key === 'Escape' && (value = '')}
	/>
	<!-- Holds its 1rem either way, so typing doesn't resize the box without leaving an invisible layer over backdrop-blur. -->
	{#if value}
		<button
			class="w-4 shrink-0 cursor-pointer text-foreground/60 transition hover:text-foreground"
			onclick={() => (value = '')}
			aria-label={t('a11y.clear_search')}
		>
			<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2.2} class="h-4 w-4" />
		</button>
	{:else}
		<span class="w-4 shrink-0" aria-hidden="true"></span>
	{/if}
</div>
