<script lang="ts">
	// The search page's top result, drawn as a full-width Glassmorphism banner above Songs:
	// spacious avatar/cover on the left, full un-truncated display title + category badge + audience
	// stats in the center, Play + ⋯ action buttons on the right, and related songs neatly arranged
	// inside the card below.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import LogoMark from './LogoMark.svelte';
	import LimusicLoader from './LimusicLoader.svelte';
	import type { BrowseItem } from '$lib/api';
	import { asSong, openItem, playItem } from '$lib/browse';
	import { openAddToPlaylist, playSong, playback, startRadio } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import ExplicitIcon from './ExplicitIcon.svelte';
	import ItemMenu from './ItemMenu.svelte';
	import TrackRow from './TrackRow.svelte';

	let { item, related = [] }: { item: BrowseItem; related?: BrowseItem[] } = $props();

	const round = $derived(item.kind === 'artist');

	const kindFallbackLabel = $derived.by(() => {
		if (item.kind === 'song') return t('common.song_singular');
		if (item.kind === 'artist') return t('common.artists');
		if (item.kind === 'album') return 'Album';
		if (item.kind === 'playlist') return t('common.playlist_singular');
		return '';
	});

	// Extract category badge vs secondary metadata cleanly without duplicating labels.
	// Song subtitles arrive as "Artist • 3:45" (no leading kind word), whereas Artist / Album /
	// Playlist subtitles arrive from YouTube as "Nghệ sĩ • 32,2 Tr khán thính giả mỗi tháng".
	const metaParts = $derived.by(() => {
		if (item.kind === 'song') {
			return {
				badge: t('common.song_singular'),
				rest: item.subtitle?.trim() ?? ''
			};
		}
		const raw = item.subtitle?.trim() ?? '';
		if (!raw) return { badge: kindFallbackLabel, rest: '' };
		const segments = raw
			.split(/\s*•\s*/)
			.map((s) => s.trim())
			.filter(Boolean);
		if (segments.length >= 2) {
			return {
				badge: segments[0],
				rest: segments.slice(1).join(' • ')
			};
		}
		return {
			badge: segments[0] ?? kindFallbackLabel,
			rest: ''
		};
	});

	const rows = $derived(
		related
			.filter((r) => r.kind === 'song')
			.slice(0, 3)
			.map(asSong)
	);

	// MediaCard's retry chain: the sized URL, then the original once, then an icon tile.
	let attempt = $state(0);
	let washOk = $state(true);
	$effect(() => {
		item.thumbnail; // re-arm when a new search lands a different top result
		attempt = 0;
		washOk = true;
	});
	const sized = $derived(thumb(item.thumbnail, 400));
	const src = $derived(attempt === 0 ? sized : item.thumbnail);

	let busy = $state(false);
	async function play() {
		// An artist has nothing to fetch and play in order; its radio is what "play" means here.
		if (item.kind === 'artist') return startRadio('artist', item.id, item.title);
		if (busy) return;
		busy = true;
		try {
			await playItem(item);
		} finally {
			busy = false;
		}
	}
</script>

<div
	class="top-result-banner @container/top relative isolate w-full overflow-hidden rounded-3xl border border-white/65 bg-white/68 shadow-xl backdrop-blur-xl [backface-visibility:hidden] dark:border-white/15 dark:bg-[#141720]/74"
	data-ctx
>
	<!-- Clipped internal artwork ambient wash -->
	{#if item.thumbnail && washOk}
		<div class="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
			<img
				src={thumb(item.thumbnail, 96)}
				alt=""
				class="absolute -inset-8 h-[calc(100%+4rem)] w-[calc(100%+4rem)] max-w-none object-cover opacity-55 blur-2xl dark:opacity-42"
				onerror={() => (washOk = false)}
			/>
			<div class="absolute inset-0 bg-white/70 backdrop-blur-2xl dark:bg-[#10131c]/72"></div>
			<div
				class="absolute inset-0 bg-gradient-to-r from-white/45 via-white/20 to-transparent dark:from-white/[0.04] dark:via-transparent dark:to-black/20"
			></div>
		</div>
	{/if}

	<!-- Main horizontal banner row -->
	<div class="relative z-10 flex flex-wrap items-center justify-between gap-5 p-5 sm:flex-nowrap sm:gap-6 sm:p-6">
		<div
			role="button"
			tabindex="0"
			class="flex min-w-0 flex-1 cursor-pointer items-center gap-5 sm:gap-6"
			onclick={() => openItem(item)}
			onkeydown={(e) => {
				if (e.target !== e.currentTarget) return;
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					openItem(item);
				}
			}}
			title={item.subtitle ? `${item.title} • ${item.subtitle}` : item.title}
		>
			<div
				class="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden bg-muted text-muted-foreground/20 shadow-xl ring-1 ring-white/55 sm:h-28 sm:w-28 dark:ring-white/15 {round
					? 'rounded-full'
					: 'rounded-2xl'}"
			>
				{#if item.thumbnail && attempt < 2}
					<img
						{src}
						alt=""
						class="h-full w-full object-cover"
						draggable="false"
						onerror={() => (attempt = attempt === 0 && sized !== item.thumbnail ? 1 : 2)}
					/>
				{:else}
					<LogoMark class="size-3/4" />
				{/if}
			</div>

			<div class="min-w-0 flex-1">
				{#if metaParts.badge || item.explicit}
					<div class="mb-2 flex flex-wrap items-center gap-2">
						{#if metaParts.badge}
							<span
								class="inline-flex shrink-0 items-center rounded-full border border-primary/25 bg-primary/12 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-primary uppercase dark:border-primary/35 dark:bg-primary/18"
							>
								{metaParts.badge}
							</span>
						{/if}
						{#if item.explicit}
							<ExplicitIcon class="h-3.5 w-3.5 shrink-0" />
						{/if}
						{#if metaParts.rest}
							<span class="min-w-0 text-sm font-medium text-neutral-600 dark:text-neutral-300">
								{metaParts.rest}
							</span>
						{/if}
					</div>
				{/if}

				<div
					class="py-0.5 font-heading text-2xl leading-[1.18] font-bold tracking-tight break-words text-[#111114] sm:text-3xl @3xl/top:text-[2.15rem] dark:text-white"
				>
					{item.title}
				</div>
			</div>
		</div>

		<div class="flex shrink-0 items-center gap-2.5">
			<button
				type="button"
				class="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_26px_color-mix(in_oklab,var(--primary)_36%,transparent)] transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
				disabled={busy}
				aria-label={item.kind === 'artist' ? t('player.start_radio') : t('player.play')}
				title={item.kind === 'artist' ? t('player.start_radio') : t('player.play')}
				onclick={play}
			>
				{#if busy}
					<LimusicLoader class="size-7 text-primary-foreground" />
				{:else}
					<HugeiconsIcon icon={Icons.play} class="h-5 w-5" />
				{/if}
			</button>
			<ItemMenu
				{item}
				triggerClass="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white/68 text-foreground/80 shadow-xs backdrop-blur-md transition-colors hover:bg-white/92 hover:text-foreground dark:border-white/14 dark:bg-white/[0.08] dark:text-white/80 dark:hover:bg-white/[0.16] dark:hover:text-white"
			/>
		</div>
	</div>

	{#if rows.length}
		<div
			class="relative z-10 grid grid-cols-1 gap-1.5 border-t border-black/[0.06] bg-white/30 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-black/14 {rows.length ===
			2
				? '@2xl/top:grid-cols-2'
				: rows.length >= 3
					? '@xl/top:grid-cols-2 @4xl/top:grid-cols-3'
					: ''}"
		>
			{#each rows as song, i (song.video_id + ':' + i)}
				<TrackRow
					{song}
					compact
					active={playback.now?.videoId === song.video_id}
					onplay={() => playSong(song)}
					onAdd={() => openAddToPlaylist(song)}
				/>
			{/each}
		</div>
	{/if}
</div>

<style>
	.top-result-banner {
		border-radius: 1.5rem;
		overflow: hidden;
		isolation: isolate;
		transform: translateZ(0);
		-webkit-clip-path: inset(0 round 1.5rem);
		clip-path: inset(0 round 1.5rem);
	}
</style>
