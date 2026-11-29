<script module lang="ts">
	// Survive remounts (module scope), so coming back to /search, from a result you clicked or from
	// the sidebar, shows the last search on the tab it was on instead of a blank page. The results
	// themselves come back from the page cache, so the rerun paints instantly and just revalidates.
	type Cat = 'all' | 'songs' | 'videos' | 'albums' | 'artists' | 'playlists';
	let lastQuery = '';
	let lastCat: Cat = 'all';
</script>

<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import MediaCard from '$lib/components/MediaCard.svelte';
	import SearchSuggest from '$lib/components/SearchSuggest.svelte';
	import SectionHeading from '$lib/components/SectionHeading.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import TopResult from '$lib/components/TopResult.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import TrackSelectionBar from '$lib/components/TrackSelectionBar.svelte';
	import TrackSelectButton from '$lib/components/TrackSelectButton.svelte';
	import { trackSelection, type TrackSelection } from '$lib/selection.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem, Mood, MoodSection, SearchResults, SongItem } from '$lib/api';
	import { getCached, putCached } from '$lib/pagecache';
	import {
		auth,
		clearSearches,
		forgetSearch,
		noteSearch,
		openAddToPlaylist,
		personal,
		playSong,
		playback
	} from '$lib/player.svelte';
	import { asSong } from '$lib/browse';
	import { VPOP_SYNTHETIC_PARAMS, curateMoodSections } from '$lib/curated';
	import { thumb } from '$lib/thumb';
	import { currentLocale, t } from '$lib/i18n.svelte';
	import { pageHeader } from '$lib/pageheader.svelte';

	type Cached = { res: SearchResults; songs: SongItem[]; videos: SongItem[] };
	type CardCat = 'albums' | 'artists' | 'playlists';

	let query = $state(lastQuery);
	let res = $state<SearchResults | null>(null);
	// The Songs list comes from the songs-filtered search, not from `res.songs`: an unfiltered
	// response gives a song row either its artist or its length, never both, so those rows land
	// duration-less. The filtered endpoint returns "Artist • Album • 3:58" on every row.
	let songs = $state<SongItem[]>([]);
	// Videos have no unfiltered fallback: the mixed response's video rows are the ones YouTube
	// already folded into `res.songs`, so an empty list here just hides the section and its chip.
	let videos = $state<SongItem[]>([]);
	let searched = $state('');
	let searching = $state(false);
	let error = $state<string | null>(null);
	let cat = $state<Cat>(lastCat);

	// The query + AbortController of the most recent runSearch/loadCards call, so superseded IPC calls never clobber fresh state.
	let latest = '';
	let searchCtrl: AbortController | null = null;
	let searchSeq = 0;
	let cardsCtrl: AbortController | null = null;
	let cardsSeq = 0;

	async function runSearch() {
		if (!query.trim()) return;
		const q = query;
		latest = q;
		lastQuery = q;
		noteSearch(q);
		const key = `search:${q}`;
		const hit = getCached<Cached>(key);
		if (hit) {
			res = hit.res;
			songs = hit.songs;
			videos = hit.videos;
			searched = q;
			searching = false;
		} else {
			searching = true;
		}
		error = null;
		searchCtrl?.abort();
		const ctrl = new AbortController();
		searchCtrl = ctrl;
		const seq = ++searchSeq;
		try {
			// In parallel, and the filtered one may fail on its own: the list falls back to the
			// unfiltered rows rather than the whole search erroring out.
			const [fresh, freshSongs, freshVideos] = await Promise.all([
				// The one search the user actually asked for, so this is the one that goes to
				// YouTube signed in and lands in their search history (#203).
				api.searchAll(q, true),
				// Not recorded: the unfiltered search above already wrote this query to the
				// account's history, and recording it twice is two entries for one search.
				api.search(q, false).catch(() => [] as SongItem[]),
				api.searchVideos(q).catch(() => [] as SongItem[])
			]);
			if (ctrl.signal.aborted || seq !== searchSeq || latest !== q) return; // a newer search superseded this one
			res = fresh;
			songs = freshSongs;
			videos = freshVideos;
			searched = q;
			putCached(key, { res: fresh, songs: freshSongs, videos: freshVideos });
		} catch (e) {
			if (ctrl.signal.aborted || seq !== searchSeq || latest !== q) return;
			if (!hit) error = String(e);
		} finally {
			if (!ctrl.signal.aborted && seq === searchSeq && latest === q) searching = false;
		}
	}

	function searchFor(q: string) {
		query = q;
		submitSearch();
	}

	function submitSearch() {
		if (!query.trim()) return;
		const params = new URLSearchParams({ q: query });
		if (cat !== 'all') params.set('cat', cat);
		const href = `/search?${params}`;
		goto(href, { keepFocus: true, replaceState: href === page.url.pathname + page.url.search });
	}

	/** Back to the browse page. `latest` is reset too, so a search still in flight lands nowhere. */
	function clearSearch(input?: HTMLInputElement | null) {
		searchCtrl?.abort();
		searchCtrl = null;
		cardsCtrl?.abort();
		cardsCtrl = null;
		latest = '';
		lastQuery = '';
		query = '';
		searched = '';
		res = null;
		songs = [];
		videos = [];
		error = null;
		searching = false;
		setCat('all');
		input?.focus();
	}

	// Emptying the field by hand is the same as the X (#647): back to the browse page, not the old
	// results under an empty box.
	$effect(() => {
		if (query || !(res || searching || error)) return;
		untrack(() => {
			clearSearch();
			goto('/search', { keepFocus: true });
		});
	});

	function setCat(c: Cat) {
		cat = lastCat = c;
	}

	// A chip or a "See all": the tab starts at its top, not wherever the click was on the one before.
	// Only from a click: arriving by URL must leave the layout's scroll restore alone.
	let root = $state<HTMLElement | null>(null);
	function pickCat(c: Cat) {
		// `latest`, not `searched`: the chips show while a search is in flight, and `searched` is
		// still the previous query (or empty) until its results land.
		const params = new URLSearchParams({ q: latest });
		if (c !== 'all') params.set('cat', c);
		goto(`/search?${params}`, { keepFocus: true });
		root?.closest('main')?.scrollTo({ top: 0 });
	}

	// The URL owns submitted searches, so Back/Forward restore each query and category.
	// A fresh sidebar visit still opens the last search; Back to an empty search stays empty.
	afterNavigate(({ type }) => {
		const q = page.url.searchParams.get('q') ?? '';
		if (!q && type !== 'popstate' && lastQuery) {
			const params = new URLSearchParams({ q: lastQuery });
			if (lastCat !== 'all') params.set('cat', lastCat);
			goto(`/search?${params}`, { replaceState: true, keepFocus: true });
			return;
		}
		if (!q) {
			clearSearch();
			return;
		}
		const c = page.url.searchParams.get('cat');
		setCat(CATS.includes(c as Cat) ? c as Cat : 'all');
		if (latest !== q) {
			query = q;
			runSearch();
		}
	});

	// --- Albums / Artists / Playlists tabs: a filtered search of their own, fetched on open ----------
	let cards = $state<BrowseItem[]>([]);
	let cardsLoading = $state(false);
	let cardsError = $state<string | null>(null);

	async function loadCards(q: string, c: CardCat) {
		const key = `searchcat:${c}:${q}`;
		const hit = getCached<BrowseItem[]>(key);
		cards = hit ?? [];
		cardsLoading = !hit;
		cardsError = null;
		cardsCtrl?.abort();
		const ctrl = new AbortController();
		cardsCtrl = ctrl;
		const seq = ++cardsSeq;
		try {
			const fresh = await api.searchCards(q, c);
			if (ctrl.signal.aborted || seq !== cardsSeq || q !== searched || c !== cat) return; // the tab or the query moved on
			cards = fresh;
			putCached(key, fresh);
		} catch (e) {
			if (!ctrl.signal.aborted && seq === cardsSeq && q === searched && c === cat && !hit) {
				cardsError = String(e);
			}
		} finally {
			if (!ctrl.signal.aborted && seq === cardsSeq && q === searched && c === cat) {
				cardsLoading = false;
			}
		}
	}

	onDestroy(() => {
		searchCtrl?.abort();
		cardsCtrl?.abort();
	});

	$effect(() => {
		const q = searched;
		const c = cat;
		if (q && (c === 'albums' || c === 'artists' || c === 'playlists')) {
			untrack(() => loadCards(q, c));
		}
	});

	// --- Moods & Genres, the browse page under an empty field ---------------------------------------
	// Keyed by language: YouTube names the tiles in the `hl` it was asked in.
	const moodsKey = () => `moods:${currentLocale.id}`;
	let moods = $state<MoodSection[] | null>(getCached<MoodSection[]>(moodsKey()));
	const displayMoods = $derived(moods ? curateMoodSections(moods, currentLocale.id) : null);
	let moodsAsked = false;
	$effect(() => {
		// Only once the browse page is actually on screen: a return to a search never needs them.
		if (res || searching || moods || moodsAsked) return;
		moodsAsked = true;
		const key = moodsKey();
		api
			.getMoods()
			.then((m) => {
				moods = m;
				putCached(key, m);
			})
			.catch(() => (moods = [])); // the tiles just don't show; recent searches still do
	});

	// Which section is which, by position: the titles are in the user's language, and "For you"
	// only exists signed in. YouTube ends on Moods & moments, then Genres; anything before is ours.
	type MoodKind = 'for-you' | 'moods' | 'genres';
	const moodKind = (i: number, n: number): MoodKind =>
		i === n - 1 ? 'genres' : i === n - 2 ? 'moods' : 'for-you';
	const MOOD_ICON = { 'for-you': Icons.userStar, moods: Icons.smile, genres: Icons.guitar };

	function forYouSpan(idx: number, total: number): string {
		const rem = total % 4;
		if (rem === 1) {
			return idx < 2
				? 'col-span-6 md:col-span-6 xl:col-span-6'
				: 'col-span-6 md:col-span-4 xl:col-span-4';
		}
		if (rem === 2) {
			return idx < 2
				? 'col-span-6 md:col-span-6 xl:col-span-6'
				: 'col-span-6 md:col-span-3 xl:col-span-3';
		}
		if (rem === 3) {
			return idx < 3
				? 'col-span-6 md:col-span-4 xl:col-span-4'
				: 'col-span-6 md:col-span-3 xl:col-span-3';
		}
		return 'col-span-6 md:col-span-3 xl:col-span-3';
	}

	// Tile covers. localStorage rather than SQLite, like `personal`: only the webview reads them.
	// A category's first playlist changes over weeks, so a stale cover still shows while its
	// replacement is fetched, and a fresh one is never asked for twice.
	const ART_KEY = 'limusic:mood-art';
	const ART_TTL_MS = 7 * 24 * 3600_000;
	type ArtStore = Record<string, { url: string; at: number }>;
	let art = $state<Record<string, string>>({});
	let artAsked = false;

	async function loadArt(sections: MoodSection[]) {
		let store: ArtStore = {};
		try {
			store = JSON.parse(localStorage.getItem(ART_KEY) ?? '{}') ?? {};
		} catch {
			// unreadable or blocked: every cover is a miss this time
		}
		const now = Date.now();
		for (const [p, v] of Object.entries(store)) art[p] = v.url;
		// A section at a time, top first, so the covers on screen land before the ones below.
		for (const sec of sections) {
			const hasSyntheticVPop = sec.items.some((m) => m.params === VPOP_SYNTHETIC_PARAMS);
			if (
				hasSyntheticVPop &&
				(!store[VPOP_SYNTHETIC_PARAMS] || now - store[VPOP_SYNTHETIC_PARAMS].at > ART_TTL_MS)
			) {
				try {
					const lists = await api.searchCards('Nhạc Việt V-Pop', 'playlists').catch(() => []);
					let vpopThumb = lists.find((item) => item.thumbnail)?.thumbnail;
					if (!vpopThumb) {
						const vpopSongs = await api.search('Nhạc Việt V-Pop', false).catch(() => []);
						vpopThumb = vpopSongs.find((song) => song.thumbnail)?.thumbnail;
					}
					if (vpopThumb) {
						art[VPOP_SYNTHETIC_PARAMS] = vpopThumb;
						store[VPOP_SYNTHETIC_PARAMS] = { url: vpopThumb, at: now };
					}
				} catch {
					// Keep synthetic V-Pop card with its tint fallback if search fails
				}
			}

			const due = sec.items
				.map((m) => m.params)
				.filter(
					(p) => p !== VPOP_SYNTHETIC_PARAMS && (!store[p] || now - store[p].at > ART_TTL_MS)
				);
			if (!due.length) {
				if (hasSyntheticVPop && store[VPOP_SYNTHETIC_PARAMS]) {
					const fresh = Object.fromEntries(
						Object.entries(store).filter(([, v]) => now - v.at <= ART_TTL_MS)
					);
					try {
						localStorage.setItem(ART_KEY, JSON.stringify(fresh));
					} catch {
						// quota or a locked store: covers are decoration
					}
				}
				continue;
			}
			try {
				const got = await api.getMoodArt(due);
				for (const [p, url] of Object.entries(got)) {
					art[p] = url;
					store[p] = { url, at: now };
				}
			} catch {
				continue; // offline: the tiles keep their tint, and the next visit asks again
			}
			// Written back without anything past its TTL, so tiles YouTube dropped age out.
			const fresh = Object.fromEntries(
				Object.entries(store).filter(([, v]) => now - v.at <= ART_TTL_MS)
			);
			try {
				localStorage.setItem(ART_KEY, JSON.stringify(fresh));
			} catch {
				// quota or a locked store: covers are decoration
			}
		}
	}

	$effect(() => {
		if (!displayMoods?.length || artAsked) return;
		artAsked = true;
		const sections = displayMoods;
		untrack(() => loadArt(sections));
	});

	function openMood(m: Mood) {
		if (m.params === VPOP_SYNTHETIC_PARAMS) {
			searchFor(currentLocale.id.startsWith('vi') ? 'Nhạc Việt V-Pop' : 'V-Pop');
			return;
		}
		const q = new URLSearchParams({ id: api.MOODS_CATEGORY_ID, params: m.params, title: m.title });
		goto(`/list?${q.toString()}`);
	}

	// --- Results ----------------------------------------------------------------------------------
	const songRows = $derived(songs.length ? songs : (res?.songs ?? []).map(asSong));
	const top = $derived(res?.top[0]);
	// On "All", Songs shares the row with the top result, and five rows is about its height.
	const songList = $derived(cat === 'songs' ? songRows : songRows.slice(0, 5));
	const videoList = $derived(cat === 'videos' ? videos : videos.slice(0, 4));
	const selection = trackSelection(
		() => songList,
		() => songList,
		() => `${auth.epoch}:${cat}:${searched}`
	);
	// A second list means a second selection: one shared scope would let a bulk action from the
	// Songs bar act on video rows the user never checked.
	const videoSelection = trackSelection(
		() => videoList,
		() => videoList,
		() => `${auth.epoch}:videos:${cat}:${searched}`
	);
	const nothing = $derived(
		!!res &&
			!top &&
			!songRows.length &&
			!videos.length &&
			!res.albums.length &&
			!res.artists.length &&
			!res.playlists.length
	);

	const CATS: Cat[] = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists'];
	const LABEL = $derived<Record<Cat, string>>({
		all: t('common.all'),
		songs: t('common.songs'),
		videos: t('common.videos'),
		albums: t('common.albums'),
		artists: t('common.artists'),
		playlists: t('common.playlists')
	});
	const chipClass = (active: boolean) =>
		`shrink-0 cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] ${
			active
				? 'border-transparent bg-[#111114] text-white shadow-sm dark:bg-[#D4F258] dark:text-[#111114]'
				: 'border-black/[0.07] bg-white/60 text-neutral-700 backdrop-blur-md hover:bg-white/85 hover:text-[#111114] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/[0.12] dark:hover:text-white'
		}`;

	let formEl = $state<HTMLFormElement | null>(null);
	function focusSearchInput(replayAnimation = false) {
		if (replayAnimation && formEl) {
			formEl.classList.remove('search-slide-in');
			void formEl.offsetWidth;
			formEl.classList.add('search-slide-in');
		}
		tick().then(() => {
			requestAnimationFrame(() => {
				const input = formEl?.querySelector<HTMLInputElement>('input');
				input?.focus();
				input?.select();
			});
		});
	}

	$effect(() => {
		pageHeader.snippet = searchHeader;
		pageHeader.fadeHeight = 48;
		return () => {
			if (pageHeader.snippet === searchHeader) {
				pageHeader.snippet = null;
				pageHeader.fadeHeight = 0;
			}
		};
	});

	onMount(() => {
		focusSearchInput(false);
		const onTrigger = () => focusSearchInput(true);
		window.addEventListener('reflux:focus-search', onTrigger);
		return () => window.removeEventListener('reflux:focus-search', onTrigger);
	});
</script>

{#snippet rows(list: SongItem[], sel: TrackSelection, lazy = false)}
	<TrackSelectionBar selection={sel} />
	{#each list as song, i (JSON.stringify([song.video_id, i]))}
		<TrackRow
			{song}
			{lazy}
			selection={sel}
			selectionKey={sel.visibleKeys[i]}
			showPlayCount
			active={playback.now?.videoId === song.video_id}
			onplay={() => playSong(song)}
			onAdd={() => openAddToPlaylist(song)}
		/>
	{:else}
		<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
	{/each}
{/snippet}

{#snippet cover(params: string)}
	{@const url = art[params]}
	{#if url}
		<!-- 200 for 1x and 400 for 2x, the two sizes MediaCard verified against the CDN. A cover that
		     still fails is dropped for this visit, leaving the frame's tint. -->
		<img
			class="mood-art"
			src={thumb(url, 200)}
			srcset="{thumb(url, 200)} 1x, {thumb(url, 400)} 2x"
			alt=""
			loading="lazy"
			decoding="async"
			draggable="false"
			onload={(e) => e.currentTarget.classList.add('ready')}
			onerror={() => (art[params] = '')}
		/>
	{/if}
{/snippet}

{#snippet searchHeader()}
	<div class="px-6 pb-3 pt-4">
		<h1 class="pb-1 pt-2 font-heading text-3xl font-bold leading-[1.32] tracking-tight text-[#111114] dark:text-white">
			{t('common.search')}
		</h1>
		<form
			bind:this={formEl}
			id="search-form"
			class="search-slide-in group relative z-30 mt-3 max-w-3xl [backface-visibility:hidden]"
			onsubmit={(e) => {
				e.preventDefault();
				submitSearch();
			}}
		>
			<HugeiconsIcon
				icon={Icons.search}
				strokeWidth={2.15}
				class="pointer-events-none absolute left-4.5 top-1/2 z-10 size-[20px] -translate-y-1/2 text-neutral-500 transition-colors duration-300 group-focus-within:text-primary dark:text-neutral-400 dark:group-focus-within:text-primary"
			/>
			<SearchSuggest
				bind:value={query}
				placeholder={t('common.search_placeholder')}
				inputClass="h-[54px] rounded-full border border-white/80 bg-white/86 pl-13 pr-20 text-[15px] font-medium text-[#111114] placeholder:text-neutral-500 shadow-[0_8px_28px_-12px_rgba(17,17,20,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-300 hover:bg-white/94 focus:border-primary/60 focus:bg-white/96 focus:ring-4 focus:ring-primary/18 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/18 md:text-[15px] dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:placeholder:text-neutral-400 dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] dark:hover:bg-white/[0.12] dark:focus:border-primary/65 dark:focus:bg-white/[0.14] dark:focus:ring-primary/22"
				onpick={() => {
					lastQuery = query;
					noteSearch(query);
				}}
			/>
			{#if query}
				<button
					type="button"
					class="ease-liquid absolute right-3.5 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[transform,color,background-color] duration-[200ms] hover:scale-105 hover:bg-black/[0.08] hover:text-foreground active:scale-[0.94] dark:hover:bg-white/[0.12]"
					aria-label={t('a11y.clear_search')}
					title={t('a11y.clear_search')}
					onclick={(e) => {
						clearSearch(e.currentTarget.form?.querySelector('input'));
						goto('/search', { keepFocus: true });
					}}
				>
					<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="h-4 w-4" />
				</button>
			{/if}
		</form>
		{#if res || searching}
			<div class="relative z-10 mt-3 flex items-center gap-2">
				<div class="no-scrollbar -mx-2 -my-2 flex min-w-0 flex-1 gap-2 overflow-x-auto px-2 py-2" role="group" aria-label={t('search.filters')}>
					{#each CATS as c (c)}
						<!-- Hidden with music videos off: there is no such thing as a video search then. -->
						{#if c !== 'videos' || videos.length}
							<button
								class={chipClass(cat === c)}
								aria-pressed={cat === c}
								onclick={() => pickCat(c)}
							>
								{LABEL[c]}
							</button>
						{/if}
					{/each}
				</div>
				{#if cat === 'songs'}
					<TrackSelectButton {selection} />
				{:else if cat === 'videos'}
					<TrackSelectButton selection={videoSelection} />
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

<!-- Scrolls <main> like every other page, so the layout's scroll snapshot brings you back to where
     you were when you return from a result. isolate + backface-visibility prevent subpixel seams. -->
<div class="relative isolate [backface-visibility:hidden]" bind:this={root}>
	<div class="px-6 pb-10 pt-3">
		{#if error}
			<ErrorState message={error} onRetry={runSearch} />
		{:else if searching}
			<div class="flex min-h-[58vh] w-full items-center justify-center">
				<LimusicLoader class="size-11" />
			</div>
		{:else if res && nothing}
			<p class="text-sm text-muted-foreground">{t('common.no_results', { query: searched })}</p>
		{:else if res && cat === 'all'}
			{#key `${searched}:${cat}`}
			<div class="stagger-children @container flex flex-col gap-10">
				{#if top || songList.length}
					<div class="flex flex-col">
						{#if top}
							<section class="w-full min-w-0">
								<SectionHeading title={t('common.top_result')} icon={Icons.sparkles} />
								<TopResult item={top} related={res.top.slice(1)} />
							</section>
						{/if}
						{#if songList.length}
							<section class="w-full min-w-0 {top ? 'mt-8' : ''}">
								<SectionHeading
									title={t('common.songs')}
									icon={Icons.musicNote}
									onMore={() => pickCat('songs')}
								>
									<TrackSelectButton {selection} />
								</SectionHeading>
								{@render rows(songList, selection)}
							</section>
						{/if}
					</div>
				{/if}
				{#if res.albums.length}
					<Shelf title={t('common.albums')} items={res.albums} onMore={() => pickCat('albums')} />
				{/if}
				{#if res.artists.length}
					<Shelf title={t('common.artists')} items={res.artists} onMore={() => pickCat('artists')} />
				{/if}
				{#if videoList.length}
					<section>
						<SectionHeading
							title={t('common.videos')}
							icon={Icons.video}
							onMore={() => pickCat('videos')}
						>
							<TrackSelectButton selection={videoSelection} />
						</SectionHeading>
						{@render rows(videoList, videoSelection)}
					</section>
				{/if}
				{#if res.playlists.length}
					<Shelf
						title={t('common.playlists')}
						items={res.playlists}
						onMore={() => pickCat('playlists')}
					/>
				{/if}
			</div>
			{/key}
		{:else if res && cat === 'songs'}
			{#key `${searched}:songs`}
				<div class="stagger-children">{@render rows(songList, selection, true)}</div>
			{/key}
		{:else if res && cat === 'videos'}
			{#key `${searched}:videos`}
				<div class="stagger-children">{@render rows(videoList, videoSelection, true)}</div>
			{/key}
		{:else if res}
			{#if cardsLoading}
				<div class="flex min-h-[52vh] w-full items-center justify-center">
					<LimusicLoader class="size-11" />
				</div>
			{:else if cardsError}
				<ErrorState message={cardsError} onRetry={() => loadCards(searched, cat as CardCat)} />
			{:else if cards.length}
				{#key `${searched}:${cat}`}
					<div class="card-grid stagger-children overflow-visible">
						{#each cards as item (item.id + item.title)}
							<MediaCard {item} />
						{/each}
					</div>
				{/key}
			{:else}
				<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
			{/if}
		{:else}
			<div class="content-in isolate flex flex-col gap-10 [backface-visibility:hidden]">
				{#if personal.searches.length}
					<section>
						<SectionHeading title={t('search.recent')} icon={Icons.clock}>
							<button
								class="shrink-0 cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
								onclick={clearSearches}
							>
								{t('search.clear_recent')}
							</button>
						</SectionHeading>
						<div class="flex flex-wrap gap-2">
							{#each personal.searches as q (q)}
								<div
									class="flex items-center rounded-full bg-foreground/5 text-sm transition-colors hover:bg-foreground/10"
								>
									<button
										class="flex cursor-pointer items-center gap-2 py-1.5 pl-3.5 pr-1.5 font-medium text-foreground/80 hover:text-foreground"
										onclick={() => searchFor(q)}
									>
										<HugeiconsIcon icon={Icons.search} strokeWidth={2.15} class="h-3.5 w-3.5 text-muted-foreground" />
										{q}
									</button>
									<button
										class="mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
										aria-label={t('search.forget', { query: q })}
										title={t('search.forget', { query: q })}
										onclick={() => forgetSearch(q)}
									>
										<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="h-3 w-3" />
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if displayMoods === null}
					<div class="flex min-h-[52vh] w-full items-center justify-center">
						<LimusicLoader class="size-11" />
					</div>
				{:else}
					{#each displayMoods as sec, i (sec.title)}
						{@const kind = moodKind(i, displayMoods.length)}
						{@const kicker = kind === 'for-you' ? 'Khám phá' : kind === 'moods' ? 'Tâm trạng' : 'Thể loại'}
						{#if sec.items.length}
						<section>
							<SectionHeading title={sec.title} icon={MOOD_ICON[kind]} />
							<div class="mood-grid {kind}">
								{#each sec.items as m, idx (m.params)}
									<button
										type="button"
										class="mood {kind === 'for-you' ? forYouSpan(idx, sec.items.length) : ''}"
										style="--mood: {m.color}"
										onclick={() => openMood(m)}
									>
										<div class="mood-copy">
											<span class="mood-kicker">
												{#if kind === 'genres'}<span class="mood-dot"></span>{/if}{kicker}
											</span>
											<span class="mood-title">{m.title}</span>
										</div>
										<span class="mood-art-wrap" aria-hidden="true">
											{@render cover(m.params)}
										</span>
									</button>
								{/each}
							</div>
						</section>
						{/if}
					{/each}
					{#if !displayMoods.some((s) => s.items.length) && !personal.searches.length}
						<p class="text-sm text-muted-foreground">{t('common.search_prompt')}</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</div>
