<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ShuffleIcon,
		Radio02Icon,
		Add01Icon,
		Tick02Icon,
		MoreVerticalIcon,
		DashboardSquare02Icon,
		Share08Icon,
		UserBlock01Icon,
		BookmarkAdd02Icon,
		BookmarkCheck02Icon,
		ArrowRight01Icon
	} from '@hugeicons/core-free-icons';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import * as api from '$lib/api';
	import type { ArtistPage, BrowseItem, PlaylistPage } from '$lib/api';
	import {
		addPick,
		blockArtist,
		openShare,
		auth,
		isSaved,
		playback,
		openAddToPlaylist,
		playFrom,
		startRadio,
		toast,
		noteLibrary,
		toggleSaved
	} from '$lib/player.svelte';
	import { getCached, putCached } from '$lib/pagecache';
	import { anchorMenu, fitMenu, NO_ANCHOR, toBody } from '$lib/menu';
	import { t } from '$lib/i18n.svelte';

	let artist = $state<ArtistPage | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let expanded = $state(false);
	let subscribed = $state(false);
	let subBusy = $state(false);
	let shuffleBusy = $state(false);
	let appearsOn = $state<BrowseItem[]>([]);

	const id = $derived(page.params.id ?? '');
	const nowId = $derived(playback.now?.videoId);
	// Saved to the library on this machine (the signed-out counterpart of subscribing).
	const savedHere = $derived(isSaved(id));

	async function load(cid: string) {
		const key = `artist:${cid}`;
		const hit = getCached<ArtistPage>(key);
		if (hit) {
			artist = hit;
			subscribed = hit.subscribed;
			loading = false;
		} else {
			loading = true;
			artist = null;
		}
		error = null;
		expanded = false;
		appearsOn = getCached<BrowseItem[]>(`appears:${cid}`) ?? [];
		try {
			const fresh = await api.getArtist(cid);
			if (cid !== id) return; // superseded by navigation — drop the stale response
			artist = fresh;
			subscribed = fresh.subscribed;
			putCached(key, fresh);
			if (!appearsOn.length) loadAppearsOn(cid, fresh);
		} catch (e) {
			if (cid !== id) return;
			if (!hit) error = String(e);
		} finally {
			if (cid === id) loading = false;
		}
	}

	// Fetched after the page paints: it costs a second browse. Releases already on the artist's own
	// shelves (a single they co-lead) are dropped. A failure just leaves the shelf off.
	async function loadAppearsOn(cid: string, a: ArtistPage) {
		if (!a.topSongsId) return;
		try {
			const own = new Set(a.sections.flatMap((s) => s.items.map((i) => i.id)));
			const items = await api.getArtistAppearsOn(cid, a.topSongsId);
			if (cid !== id) return;
			appearsOn = items.filter((i) => !own.has(i.id));
			putCached(`appears:${cid}`, appearsOn);
		} catch {}
	}

	$effect(() => {
		if (id) load(id);
	});

	// ⋯ options menu, positioned `fixed` at the button so it isn't clipped (matches the album page).
	let menuOpen = $state(false);
	let anchor = $state(NO_ANCHOR);

	function openMenu(e: MouseEvent) {
		anchor = anchorMenu(e);
		menuOpen = true;
	}

	// This artist as a card, for the sidebar's last-played sort and the Shortcuts grid.
	const asItem = (): BrowseItem => ({
		kind: 'artist',
		id,
		title: artist?.name ?? t('common.artist_singular'),
		subtitle: artist?.subscribers,
		// Cards elsewhere carry the round avatar; the banner is only the fallback.
		thumbnail: artist?.avatar ?? artist?.thumbnail
	});

	// Shuffles the whole top-songs playlist (what "See all" opens), not just the 5 rows on this
	// page. The backend walks the continuation in the background, so playback starts immediately
	// on the first ~100. Artists without that playlist fall back to the visible rows.
	async function shuffle() {
		if (!artist || shuffleBusy) return;
		const pid = artist.topSongsId;
		if (pid) {
			const cid = id;
			shuffleBusy = true;
			try {
				const key = `playlist:${pid}`;
				const pl = getCached<PlaylistPage>(key) ?? (await api.getPlaylist(pid));
				if (cid !== id) return; // navigated away mid-fetch
				putCached(key, pl);
				if (pl.items.length) {
					playFrom(asItem(), pl.items, null, pid, true, pl.continuation);
					return;
				}
			} catch (e) {
				toast.error(String(e));
				return;
			} finally {
				shuffleBusy = false;
			}
		}
		if (artist.topSongs.length) playFrom(asItem(), artist.topSongs, null, undefined, true);
	}

	async function toggleSub() {
		if (!artist || subBusy) return;
		// Everything below the await names the artist this click was about, not whoever the page is
		// showing by the time YouTube answers (same guard as `shuffle`).
		const who = artist;
		const cid = id;
		const item = asItem();
		const next = !subscribed;
		subBusy = true;
		subscribed = next; // optimistic
		try {
			await api.subscribe(who.channelId, next);
			putCached(`artist:${cid}`, { ...who, subscribed: next }); // keep the cache truthful
			if (cid === id) subscribed = next; // left and came back: `load` repainted the old answer
			noteLibrary(item, next); // so every card's menu agrees the artist is in the library
			toast.success(
				next ? t('toasts.subscribed', { name: who.name ?? '' }) : t('toasts.unsubscribed')
			);
		} catch (e) {
			if (cid === id) subscribed = !next; // revert, unless we've since left that artist
			toast.error(String(e));
		} finally {
			subBusy = false;
		}
	}

	function showMore(section: { title: string; moreBrowseId?: string; moreParams?: string }) {
		const q = new URLSearchParams({ id: section.moreBrowseId!, title: section.title });
		if (section.moreParams) q.set('params', section.moreParams);
		goto(`/list?${q.toString()}`);
	}
</script>

{#if loading}
	<div class="flex min-h-[65vh] w-full items-center justify-center"><LimusicLoader class="size-11" /></div>
{:else if error}
	<div class="p-6"><ErrorState message={error} onRetry={() => load(id)} /></div>
{:else if artist}
	<div class="content-in p-6">
		<!-- Self-contained Glassmorphism Artist Hero Banner Card (zero bleed, zero right-edge streak on resize) -->
		<div class="rounded-3xl shadow-xl">
			<section
				class="artist-hero-card relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden rounded-3xl border border-white/20 sm:min-h-[380px] dark:border-white/10 {artist.thumbnail
					? 'bg-[#12141c]'
					: 'bg-white/68 dark:bg-[#141720]/72'}"
			>
				{#if artist.thumbnail}
					<img
						src={artist.thumbnail}
						alt=""
						aria-hidden="true"
						class="pointer-events-none absolute -inset-px z-0 h-[calc(100%+2px)] w-[calc(100%+2px)] max-w-none object-cover object-center"
					/>
					<div aria-hidden="true" class="artist-hero-scrim pointer-events-none absolute inset-0 z-[1]"></div>
				{/if}

				<div class="relative z-10 max-w-3xl p-7 sm:p-9">
					<h1
						class="py-0.5 font-heading text-5xl leading-[1.18] font-bold tracking-tight {artist.thumbnail
							? 'text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]'
							: 'text-[#111114] dark:text-white'}"
					>
						{artist.name}
					</h1>
					{#if artist.subscribers || artist.monthlyListeners}
						<p
							class="mt-2 text-sm font-medium {artist.thumbnail
								? 'text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]'
								: 'text-neutral-700 dark:text-neutral-300'}"
						>
							{#if artist.subscribers}{artist.subscribers}{/if}
							{#if artist.subscribers && artist.monthlyListeners}<br />{/if}
							{#if artist.monthlyListeners}{artist.monthlyListeners}{/if}
						</p>
					{/if}
					{#if artist.description}
						<p
							class="mt-3 max-w-lg text-sm leading-relaxed sm:max-w-[55%] {artist.thumbnail
								? 'text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]'
								: 'text-[#111114]/85 dark:text-white/85'} {expanded ? '' : 'line-clamp-2'}"
						>
							{artist.description}
						</p>
						<button
							class="mt-1 cursor-pointer text-xs font-semibold uppercase tracking-wide {artist.thumbnail
								? 'text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] hover:text-white'
								: 'text-neutral-700 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
							onclick={() => (expanded = !expanded)}
						>
							{expanded ? t('common.less') : t('common.more')}
						</button>
					{/if}
					<div class="mt-5 flex flex-wrap items-center gap-3">
						<button
							class="flex cursor-pointer items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_10px_28px_color-mix(in_oklab,var(--primary)_38%,transparent)] transition hover:brightness-108 active:scale-[0.97] disabled:opacity-50"
							onclick={shuffle}
							disabled={!artist.topSongs.length || shuffleBusy}
						>
							<HugeiconsIcon icon={ShuffleIcon} class="h-4 w-4" /> {t('common.shuffle')}
						</button>
						<!-- The deep counterpart to Shuffle above: that one is the finite top-songs playlist,
						     this one asks YouTube for the artist's own endless mix. -->
						<button
							class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition active:scale-[0.97] {artist.thumbnail
								? 'border-white/25 bg-black/30 text-white shadow-[0_6px_20px_rgba(0,0,0,0.18)] hover:bg-black/45'
								: 'border-white/70 bg-white/62 text-[#111114] shadow-[0_6px_20px_rgba(15,15,24,0.06),inset_0_1px_0_rgba(255,255,255,0.78)] hover:bg-white/85 dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]'}"
							onclick={() => startRadio('artist', id, artist?.name)}
						>
							<HugeiconsIcon icon={Radio02Icon} class="h-4 w-4" /> {t('common.radio')}
						</button>
						<!-- Subscribing is a YouTube write action. Signed out, the same slot saves the artist to
						     the local library instead of offering a button that can only fail. -->
						{#if auth.account?.signedIn}
							<button
								class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition active:scale-[0.97] disabled:opacity-60 {artist.thumbnail
									? subscribed
										? 'border-white/40 bg-black/45 text-white shadow-[0_6px_20px_rgba(0,0,0,0.22)] hover:bg-black/58'
										: 'border-white/25 bg-black/30 text-white shadow-[0_6px_20px_rgba(0,0,0,0.18)] hover:bg-black/45'
									: subscribed
										? 'border-primary/55 bg-primary/14 text-primary shadow-xs hover:bg-primary/20'
										: 'border-white/70 bg-white/62 text-[#111114] shadow-[0_6px_20px_rgba(15,15,24,0.06),inset_0_1px_0_rgba(255,255,255,0.78)] hover:bg-white/85 dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]'}"
								onclick={toggleSub}
								disabled={subBusy}
							>
								<HugeiconsIcon icon={Add01Icon} altIcon={Tick02Icon} showAlt={subscribed} class="h-4 w-4" />
								{subscribed ? t('artist.subscribed') : t('artist.subscribe')}
							</button>
						{:else}
							<button
								class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-md transition active:scale-[0.97] {artist.thumbnail
									? savedHere
										? 'border-white/40 bg-black/45 text-white shadow-[0_6px_20px_rgba(0,0,0,0.22)] hover:bg-black/58'
										: 'border-white/25 bg-black/30 text-white shadow-[0_6px_20px_rgba(0,0,0,0.18)] hover:bg-black/45'
									: savedHere
										? 'border-primary/55 bg-primary/14 text-primary shadow-xs hover:bg-primary/20'
										: 'border-white/70 bg-white/62 text-[#111114] shadow-[0_6px_20px_rgba(15,15,24,0.06),inset_0_1px_0_rgba(255,255,255,0.78)] hover:bg-white/85 dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]'}"
								onclick={() =>
									toast.success(
										toggleSaved(asItem()) ? t('library.in_library') : t('common.remove')
									)}
							>
								<HugeiconsIcon
									icon={BookmarkAdd02Icon}
									altIcon={BookmarkCheck02Icon}
									showAlt={savedHere}
									class="h-4 w-4"
								/>
								{savedHere ? t('library.in_library') : t('library.save_to_library')}
							</button>
						{/if}
						<button
							class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition {artist.thumbnail
								? 'border-white/25 bg-black/30 text-white shadow-[0_6px_20px_rgba(0,0,0,0.18)] hover:bg-black/45'
								: 'border-white/70 bg-white/62 text-neutral-700 shadow-[0_6px_20px_rgba(15,15,24,0.06)] hover:bg-white/85 hover:text-[#111114] dark:border-white/16 dark:bg-white/[0.09] dark:text-neutral-200 dark:hover:bg-white/[0.16] dark:hover:text-white'}"
							onclick={openMenu}
							aria-label={t('common.more')}
						>
							<HugeiconsIcon icon={MoreVerticalIcon} class="h-5 w-5" />
						</button>
					</div>
				</div>
			</section>
		</div>

		<!-- Content cleanly separated below Hero Banner Card -->
		<div class="mt-8 flex flex-col gap-8">
		{#if artist.topSongs.length}
			<section>
				<!-- Same header shape as Shelf: title and "See all" both navigate. -->
				<div class="mb-3 flex items-baseline justify-between gap-3">
					{#if artist.topSongsId}
						<button
							class="min-w-0 cursor-pointer text-left hover:underline"
							onclick={() => goto(`/playlist/${artist!.topSongsId}`)}
							title={t('common.see_all')}
						>
							<h2 class="truncate font-heading text-xl font-bold">{t('artist.top_songs')}</h2>
						</button>
						<button
							class="flex shrink-0 cursor-pointer items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
							onclick={() => goto(`/playlist/${artist!.topSongsId}`)}
						>
							{t('common.see_all')}
							<HugeiconsIcon icon={ArrowRight01Icon} class="h-3.5 w-3.5" />
						</button>
					{:else}
						<h2 class="truncate font-heading text-xl font-bold">{t('artist.top_songs')}</h2>
					{/if}
				</div>
				{#each artist.topSongs as song, i (song.video_id + i)}
					<TrackRow
						{song}
						showPlayCount
						active={song.video_id === nowId}
						onplay={() => playFrom(asItem(), artist!.topSongs, i)}
						onAdd={() => openAddToPlaylist(song)}
					/>
				{/each}
			</section>
		{/if}

		{#each artist.sections as section, i (i + ':' + section.title)}
			<Shelf
				title={section.title}
				items={section.items}
				onMore={section.moreBrowseId ? () => showMore(section) : undefined}
			/>
		{/each}

		{#if appearsOn.length}
			<Shelf title={t('artist.appears_on')} items={appearsOn} />
		{/if}
		</div>
	</div>
{/if}

{#if menuOpen}
	<button
		data-menu
		class="pointer-events-auto fixed inset-0 z-[70] cursor-default"
		onclick={() => (menuOpen = false)}
		oncontextmenu={(e) => {
			e.preventDefault();
			menuOpen = false;
		}}
		aria-label={t('common.close')}
		{@attach toBody}
	></button>
	<div
		data-menu
		class="pointer-events-auto fixed z-[80] min-w-52 animate-in rounded-2xl border border-white/75 bg-white/94 p-1.5 text-popover-foreground shadow-2xl backdrop-blur-2xl duration-150 fade-in-0 zoom-in-95 dark:border-white/14 dark:bg-[#141720]/95"
		style={anchor.style}
		{@attach toBody}
		{@attach fitMenu(anchor)}
	>
		<button
			class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
			onclick={() => {
				menuOpen = false;
				addPick(asItem());
			}}
		>
			<HugeiconsIcon icon={DashboardSquare02Icon} class="h-4 w-4" /> {t('home.add_shortcut')}
		</button>
		<button
			class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
			onclick={() => {
				menuOpen = false;
				openShare(asItem());
			}}
		>
			<HugeiconsIcon icon={Share08Icon} class="h-4 w-4" /> {t('player.share')}
		</button>
		{#if artist?.name}
			<button
				class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
				onclick={() => {
					menuOpen = false;
					blockArtist(id, artist!.name!);
				}}
			>
				<HugeiconsIcon icon={UserBlock01Icon} class="h-4 w-4" /> {t('player.block_artist')}
			</button>
		{/if}
	</div>
{/if}

<style>
	/* Hard-clipped rounded-3xl banner card + dark left-to-right gradient inside card (no blur/mask leaks). */
	.artist-hero-card {
		border-radius: 1.5rem;
		overflow: hidden;
		isolation: isolate;
		transform: translateZ(0);
		-webkit-clip-path: inset(0 round 1.5rem);
		clip-path: inset(0 round 1.5rem);
	}
	.artist-hero-scrim {
		background: linear-gradient(
			to right,
			rgba(0, 0, 0, 0.65) 0%,
			rgba(0, 0, 0, 0.28) 45%,
			transparent 78%
		);
	}
</style>
