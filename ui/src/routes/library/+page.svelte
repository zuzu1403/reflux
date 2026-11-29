<script module lang="ts">
	// Module scope, so returning to the library (back from an album you opened, or via the sidebar)
	// keeps the tab you were on instead of snapping to All.
	let lastTab = 'all';
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import {
		Add01Icon,
		CloudSyncIcon,
		CloudUploadIcon,
		DriveIcon,
		MusicNote01Icon,
		MusicNoteSquare02Icon,
		Playlist02Icon,
		SpotifyIcon,
		SquareStackIcon,
		UserCheck01Icon,
		UserSharingIcon
	} from '@hugeicons/core-free-icons';
	import { Icons } from '$lib/icons';
	import { Button } from '$lib/components/ui/button';
	import * as Tabs from '$lib/components/ui/tabs';
	import * as Tooltip from '$lib/components/ui/tooltip';
	import LibrarySongs from '$lib/components/LibrarySongs.svelte';
	import LocalMusic from '$lib/components/LocalMusic.svelte';
	import MediaCard from '$lib/components/MediaCard.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import * as api from '$lib/api';
	import { LIKED_MUSIC_ID, ON_REPEAT_ID, type BrowseItem } from '$lib/api';
	import { openItem, playItem } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import {
		auth,
		local,
		personal,
		toast,
		library,
		loadLibrary,
		loadLibraryExtras,
		loadUploadAlbums,
		openNewPlaylist,
		openPlayer,
		scanLocal,
		syncSavedToYouTube
	} from '$lib/player.svelte';
	import { mergeSaved, unsynced } from '$lib/personal';
	import { reveal } from '$lib/reveal.svelte';
	import { t, type TranslationKey } from '$lib/i18n.svelte';
	import { openImport } from '$lib/import.svelte';
	import ExperimentalBadge from '$lib/components/ExperimentalBadge.svelte';

	type LibraryTabId = 'all' | 'playlists' | 'albums' | 'artists' | 'songs' | 'uploads' | 'local';
	const LIBRARY_TABS: { id: LibraryTabId; labelKey: TranslationKey; icon: IconSvgElement }[] = [
		{ id: 'all', labelKey: 'common.all', icon: SquareStackIcon },
		{ id: 'playlists', labelKey: 'library.playlists_tab', icon: Playlist02Icon },
		{ id: 'albums', labelKey: 'library.albums_tab', icon: MusicNoteSquare02Icon },
		{ id: 'artists', labelKey: 'library.artists_tab', icon: UserSharingIcon },
		{ id: 'songs', labelKey: 'library.songs_tab', icon: MusicNote01Icon },
		{ id: 'uploads', labelKey: 'library.uploads_tab', icon: CloudUploadIcon },
		{ id: 'local', labelKey: 'library.local_tab', icon: DriveIcon }
	];

	let tab = $state<LibraryTabId>(
		(LIBRARY_TABS.some((x) => x.id === page.url.searchParams.get('tab'))
			? (page.url.searchParams.get('tab') as LibraryTabId)
			: null) ?? (lastTab as LibraryTabId)
	);
	$effect(() => {
		lastTab = tab;
	});
	let uploadTab = $state('all');
	let artistTab = $state('artists');

	// Quick filter & sort for card-grid tabs
	let filterQuery = $state('');
	let sortMode = $state<'default' | 'alpha'>('default');
	let defaultLabelEl = $state<HTMLSpanElement | null>(null);
	let alphaLabelEl = $state<HTMLSpanElement | null>(null);
	let defaultLabelW = $state(0);
	let alphaLabelW = $state(0);
	let sortWidthReady = $state(false);
	const activeSortLabelW = $derived(sortMode === 'alpha' ? alphaLabelW : defaultLabelW);

	$effect(() => {
		const defEl = defaultLabelEl;
		const alpEl = alphaLabelEl;
		if (!defEl || !alpEl) {
			sortWidthReady = false;
			return;
		}
		const measure = () => {
			const dw = Math.ceil(defEl.getBoundingClientRect().width);
			const aw = Math.ceil(alpEl.getBoundingClientRect().width);
			if (dw > 0) defaultLabelW = dw + 1;
			if (aw > 0) alphaLabelW = aw + 1;
			if (!sortWidthReady && dw > 0 && aw > 0) {
				requestAnimationFrame(() => {
					sortWidthReady = true;
				});
			}
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(defEl);
		ro.observe(alpEl);
		return () => ro.disconnect();
	});

	const playlists = $derived(mergeSaved(personal, library.items, 'playlist'));
	const albums = $derived(mergeSaved(personal, library.albums, 'album'));
	const artists = $derived(mergeSaved(personal, library.artists, 'artist'));
	const subscriptions = $derived(mergeSaved(personal, library.subscriptions, 'artist'));
	const all = $derived([...playlists, ...albums, ...artists]);

	const isGridTab = $derived(
		tab === 'all' || tab === 'playlists' || tab === 'albums' || tab === 'artists'
	);

	function applyFilterAndSort(items: BrowseItem[]): BrowseItem[] {
		const q = filterQuery.trim().toLowerCase();
		let out = q
			? items.filter(
					(it) =>
						it.title.toLowerCase().includes(q) || (it.subtitle?.toLowerCase().includes(q) ?? false)
				)
			: items;
		if (sortMode === 'alpha') {
			out = [...out].sort((a, b) => a.title.localeCompare(b.title));
		}
		return out;
	}

	// Quick-Access Bento collections for the top of "All" tab
	type BentoEntry =
		| {
				key: string;
				kind: 'item';
				item: BrowseItem;
				accent: string;
				icon: IconSvgElement;
				tag: string;
		  }
		| {
				key: string;
				kind: 'local';
				title: string;
				subtitle: string;
				accent: string;
				icon: IconSvgElement;
				tag: string;
		  };

	const quickBento = $derived.by((): BentoEntry[] => {
		const out: BentoEntry[] = [];
		const liked = playlists.find((p) => p.id === LIKED_MUSIC_ID || p.id === 'LM');
		if (liked) {
			out.push({
				key: liked.id,
				kind: 'item',
				item: liked,
				accent: '#ec4899',
				icon: Icons.heart,
				tag: 'Bộ sưu tập'
			});
		}
		const onRepeat = playlists.find((p) => p.id === ON_REPEAT_ID);
		if (onRepeat) {
			out.push({
				key: onRepeat.id,
				kind: 'item',
				item: onRepeat,
				accent: 'var(--primary)',
				icon: Icons.listRestart,
				tag: 'Tự động'
			});
		}
		const shorts = playlists.find((p) => p.id === 'VLSE' || p.id === 'SE');
		if (shorts) {
			out.push({
				key: shorts.id,
				kind: 'item',
				item: shorts,
				accent: '#f59e0b',
				icon: Icons.sparkles,
				tag: 'Shorts'
			});
		}
		if (local.songs.length > 0) {
			out.push({
				key: 'local-bento',
				kind: 'local',
				title: t('library.local_tab'),
				subtitle: t('local.songs_count', { count: local.songs.length }),
				accent: '#10b981',
				icon: DriveIcon,
				tag: 'Ngoại tuyến'
			});
		}
		return out;
	});

	const quickIdsSet = $derived(
		new Set(
			quickBento
				.filter((e): e is Extract<BentoEntry, { kind: 'item' }> => e.kind === 'item')
				.map((e) => e.item.id)
		)
	);

	const playlistsRest = $derived(
		applyFilterAndSort(
			filterQuery.trim() ? playlists : playlists.filter((p) => !quickIdsSet.has(p.id))
		)
	);
	const playlistsFiltered = $derived(applyFilterAndSort(playlists));
	const albumsFiltered = $derived(applyFilterAndSort(albums));
	const artistsFiltered = $derived(applyFilterAndSort(artists));
	const allFiltered = $derived(applyFilterAndSort(all));

	let bentoPlayingKey = $state<string | null>(null);
	async function playBentoEntry(entry: BentoEntry) {
		if (bentoPlayingKey) return;
		bentoPlayingKey = entry.key;
		try {
			if (entry.kind === 'item') {
				await playItem(entry.item);
			} else if (local.songs.length) {
				openPlayer();
				await api.playPlaylist(local.songs, 0, undefined, t('library.local_tab'));
			}
		} finally {
			bentoPlayingKey = null;
		}
	}

	// Sliding active pill & magnetic hover pill for the 7-tab Library switcher
	const tabNodes = new Map<LibraryTabId, HTMLButtonElement>();
	let pillLeft = $state(0);
	let pillWidth = $state(0);
	let pillVisible = $state(false);
	let pillAnimated = $state(false);
	let hoverTab = $state<LibraryTabId | null>(null);
	let hoverLeft = $state(0);
	let hoverWidth = $state(0);
	let hoverAnimated = $state(false);

	function syncTabPill() {
		const el = tabNodes.get(tab);
		if (!el) {
			pillVisible = false;
			return;
		}
		pillLeft = el.offsetLeft;
		pillWidth = el.offsetWidth;
		pillVisible = true;
		if (!pillAnimated) {
			requestAnimationFrame(() => {
				pillAnimated = true;
			});
		}
	}

	function setHoverTab(next: LibraryTabId | null) {
		hoverTab = next;
		if (!next) return;
		const el = tabNodes.get(next);
		if (!el) return;
		hoverLeft = el.offsetLeft;
		hoverWidth = el.offsetWidth;
		if (!hoverAnimated) {
			requestAnimationFrame(() => {
				hoverAnimated = true;
			});
		}
	}

	function registerTabBtn(node: HTMLButtonElement, id: LibraryTabId) {
		tabNodes.set(id, node);
		if (id === tab) requestAnimationFrame(syncTabPill);
		return {
			update(nextId: LibraryTabId) {
				if (nextId !== id) {
					tabNodes.delete(id);
					id = nextId;
					tabNodes.set(id, node);
				}
			},
			destroy() {
				if (tabNodes.get(id) === node) tabNodes.delete(id);
			}
		};
	}

	function observeTabTrack(node: HTMLElement) {
		const ro = new ResizeObserver(() => syncTabPill());
		ro.observe(node);
		return () => ro.disconnect();
	}

	$effect(() => {
		tab;
		const raf = requestAnimationFrame(syncTabPill);
		return () => cancelAnimationFrame(raf);
	});

	const rvAll = reveal();
	const rvAllPlaylists = reveal();
	const rvAllAlbums = reveal();
	const rvAllArtists = reveal();
	const rvPlaylists = reveal();
	const rvAlbums = reveal();
	const rvArtists = reveal();
	const rvSubscriptions = reveal();
	const rvUploadsAll = reveal();
	const rvUploadAlbums = reveal();
	const loading = $derived((library.loading || library.extrasLoading) && !all.length);
	const error = $derived(library.error ?? library.extrasError);
	const signedOut = $derived(!auth.account?.signedIn);
	const toSync = $derived(unsynced(personal));

	onMount(() => {
		load();
		if (!local.scanned) scanLocal();
	});

	$effect(() => {
		if (tab === 'uploads') untrack(() => loadUploadAlbums());
	});

	function load() {
		loadLibrary(true);
		loadLibraryExtras(true);
	}

	let syncing = $state(false);
	async function sync() {
		if (syncing) return;
		syncing = true;
		const n = toSync.length;
		try {
			const { synced, failed } = await syncSavedToYouTube();
			if (failed && synced) toast(t('toasts.synced_partial', { synced, total: n, failed }));
			else if (failed) toast.error(t('toasts.synced_none', { failed }));
			else toast.success(t('toasts.synced_all', { count: synced }));
		} catch (e) {
			toast.error(String(e));
		} finally {
			syncing = false;
		}
	}

	function tabCount(id: LibraryTabId): number {
		if (id === 'playlists') return playlists.length;
		if (id === 'albums') return albums.length;
		if (id === 'artists') return artists.length;
		return 0;
	}
</script>

{#snippet grid(items: BrowseItem[], empty: string, rv: ReturnType<typeof reveal>, nudge = false)}
	{#if items.length}
		<div class="card-grid stagger-children overflow-visible">
			{#each items.slice(0, rv.count(items.length)) as item (item.kind + item.id)}
				<MediaCard {item} />
			{/each}
		</div>
		{#if rv.more(items.length)}<div {@attach rv.sentinel}></div>{/if}
	{:else}
		<p class="text-sm text-muted-foreground">{empty}</p>
		{#if nudge && !filterQuery.trim()}
		<button
			class="mt-4 flex max-w-md cursor-pointer items-center gap-4 rounded-2xl border p-4 text-left transition-colors hover:bg-accent/10"
			onclick={() => openImport()}
		>
			<HugeiconsIcon icon={SpotifyIcon} class="h-8 w-8 shrink-0 text-primary" />
			<span class="min-w-0">
				<span class="flex flex-wrap items-center gap-2 text-sm font-medium">
					{t('import.nudge_title')}
					<ExperimentalBadge />
				</span>
				<span class="block text-xs text-muted-foreground">{t('import.nudge_desc')}</span>
			</span>
		</button>
		{/if}
	{/if}
{/snippet}

<div class="p-6">
	<div class="mb-5 flex flex-wrap items-center justify-between gap-3">
		<h1 class="font-heading text-2xl font-bold">{t('library.title')}</h1>
		<div class="flex flex-wrap items-center gap-2">
			{#if isGridTab}
				<div class="relative flex items-center">
					<HugeiconsIcon
						icon={Icons.search}
						strokeWidth={2.15}
						class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
					/>
					<input
						type="search"
						bind:value={filterQuery}
						placeholder="Lọc nhanh..."
						aria-label="Lọc nhanh thư viện"
						class="h-8 w-36 rounded-full border border-white/65 bg-white/65 pr-7 pl-8 text-xs font-medium text-[#111114] placeholder:text-muted-foreground/75 outline-none transition-[width,border-color,background-color] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus:w-48 focus:border-primary/45 focus:bg-white/90 sm:w-44 sm:focus:w-56 dark:border-white/12 dark:bg-white/[0.06] dark:text-white dark:focus:bg-white/[0.1]"
					/>
					{#if filterQuery}
						<button
							type="button"
							aria-label={t('a11y.clear_search')}
							onclick={() => (filterQuery = '')}
							class="absolute right-2 flex size-4.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[transform,background-color,color] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/10 hover:text-foreground active:scale-[0.94] dark:hover:bg-white/15"
						>
							<HugeiconsIcon icon={Icons.close} strokeWidth={2.3} class="size-3" />
						</button>
					{/if}
				</div>
				<Button
					variant="outline"
					size="sm"
					class="h-8 gap-1.5 rounded-full px-3 text-xs active:scale-[0.97]"
					aria-pressed={sortMode === 'alpha'}
					onclick={() => (sortMode = sortMode === 'default' ? 'alpha' : 'default')}
					title="Đổi thứ tự sắp xếp"
				>
					<HugeiconsIcon
						icon={Icons.sort}
						strokeWidth={2.15}
						class="size-3.5 text-primary transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] {sortMode === 'alpha'
							? 'rotate-180'
							: 'rotate-0'}"
					/>
					<span
						class="relative inline-flex h-4 items-center overflow-hidden {sortWidthReady
							? 'transition-[width] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
							: ''}"
						style={activeSortLabelW > 0 ? `width: ${activeSortLabelW}px;` : undefined}
					>
						{#if activeSortLabelW === 0}
							<span class="invisible whitespace-nowrap" aria-hidden="true">
								{sortMode === 'alpha' ? 'A–Z' : 'Mặc định'}
							</span>
						{/if}
						<span
							bind:this={defaultLabelEl}
							aria-hidden={sortMode !== 'default'}
							class="absolute inset-y-0 left-0 inline-flex items-center whitespace-nowrap transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] {sortMode === 'default'
								? 'translate-y-0 opacity-100'
								: 'pointer-events-none -translate-y-2 opacity-0'}"
						>
							Mặc định
						</span>
						<span
							bind:this={alphaLabelEl}
							aria-hidden={sortMode !== 'alpha'}
							class="absolute inset-y-0 left-0 inline-flex items-center whitespace-nowrap transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] {sortMode === 'alpha'
								? 'translate-y-0 opacity-100'
								: 'pointer-events-none translate-y-2 opacity-0'}"
						>
							A–Z
						</span>
					</span>
				</Button>
			{/if}

			{#if auth.account?.signedIn && toSync.length}
				<Tooltip.Provider delayDuration={150}>
					<Tooltip.Root>
						<Tooltip.Trigger>
							{#snippet child({ props })}
								<Button
									{...props}
									variant="outline"
									size="icon-sm"
									onclick={sync}
									disabled={syncing}
									aria-label={t('a11y.sync_to_ytm', { count: toSync.length })}
								>
									<span class="relative">
										<HugeiconsIcon
											icon={CloudSyncIcon}
											class="h-4 w-4 {syncing ? 'animate-pulse' : ''}"
										/>
										<span
											class="absolute -right-2 -top-1.5 min-w-3.5 rounded-full bg-accent px-[3px] text-[9px] font-semibold leading-[0.875rem] text-accent-foreground ring-[1.5px] ring-background"
										>
											{toSync.length}
										</span>
									</span>
								</Button>
							{/snippet}
						</Tooltip.Trigger>
						<Tooltip.Content side="bottom">
							{syncing
								? t('common.loading')
								: t('library.sync_idle_tooltip', { count: toSync.length })}
						</Tooltip.Content>
					</Tooltip.Root>
				</Tooltip.Provider>
			{/if}
			<Button
				variant="outline"
				size="sm"
				class="h-8 gap-2 rounded-full"
				title={t('import.button_tooltip')}
				onclick={() => openImport()}
			>
				<HugeiconsIcon icon={SpotifyIcon} class="h-4 w-4" /> {t('import.button')}
				<ExperimentalBadge />
			</Button>
			<Button variant="outline" size="sm" class="h-8 gap-2 rounded-full" onclick={() => openNewPlaylist()}>
				<HugeiconsIcon icon={Add01Icon} class="h-4 w-4" /> {t('nav.new_playlist')}
			</Button>
		</div>
	</div>

	<!-- Sliding Active Pill Navigation Rail -->
	<div class="no-scrollbar -mx-2 -my-3 mb-4 max-w-full overflow-x-auto px-2 py-3">
		<div
			{@attach observeTabTrack}
			role="tablist"
			tabindex="-1"
			aria-label={t('library.title')}
			onpointerleave={() => setHoverTab(null)}
			class="relative inline-flex flex-nowrap items-center gap-1 rounded-full border border-white/65 bg-white/70 p-1.5 shadow-2xs backdrop-blur-md dark:border-white/14 dark:bg-white/[0.07]"
		>
			{#if hoverWidth >= 30}
				{@const hCap = 15}
				{@const hMid = Math.max(0, hoverWidth - hCap * 2 + 1)}
				<div
					aria-hidden="true"
					class="ease-liquid pointer-events-none absolute inset-0 z-0 transition-opacity duration-200 {hoverTab &&
					hoverTab !== tab
						? 'opacity-100'
						: 'opacity-0'}"
				>
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-[15px] rounded-l-full bg-black/[0.06] dark:bg-white/[0.09] {hoverAnimated
							? 'ease-liquid transition-transform duration-250'
							: ''}"
						style="transform: translate3d({hoverLeft}px, 0, 0);"
					></span>
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-px origin-left bg-black/[0.06] dark:bg-white/[0.09] {hoverAnimated
							? 'ease-liquid transition-transform duration-250'
							: ''}"
						style="transform: translate3d({hoverLeft + hCap - 0.5}px, 0, 0) scaleX({hMid});"
					></span>
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-[15px] rounded-r-full bg-black/[0.06] dark:bg-white/[0.09] {hoverAnimated
							? 'ease-liquid transition-transform duration-250'
							: ''}"
						style="transform: translate3d({hoverLeft + hoverWidth - hCap}px, 0, 0);"
					></span>
				</div>
			{/if}

			{#if pillVisible && pillWidth >= 30}
				{@const capW = 16}
				{@const midScale = Math.max(0, pillWidth - capW * 2 + 1)}
				<div aria-hidden="true" class="pointer-events-none absolute inset-0 z-[1]">
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-[16px] rounded-l-full bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_34%,transparent)] {pillAnimated
							? 'ease-liquid transition-transform duration-[320ms]'
							: ''}"
						style="transform: translate3d({pillLeft}px, 0, 0);"
					></span>
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-px origin-left bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_26%,transparent)] {pillAnimated
							? 'ease-liquid transition-transform duration-[320ms]'
							: ''}"
						style="transform: translate3d({pillLeft + capW - 0.5}px, 0, 0) scaleX({midScale});"
					></span>
					<span
						class="absolute bottom-1.5 left-0 top-1.5 w-[16px] rounded-r-full bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_34%,transparent)] {pillAnimated
							? 'ease-liquid transition-transform duration-[320ms]'
							: ''}"
						style="transform: translate3d({pillLeft + pillWidth - capW}px, 0, 0);"
					></span>
				</div>
			{/if}

			{#each LIBRARY_TABS as item (item.id)}
				{@const active = tab === item.id}
				{@const count = tabCount(item.id)}
				<button
					type="button"
					role="tab"
					aria-selected={active}
					use:registerTabBtn={item.id}
					onpointerenter={() => setHoverTab(item.id)}
					onclick={() => (tab = item.id)}
					class="relative z-10 inline-flex flex-none shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] {active
						? 'font-semibold text-primary-foreground'
						: 'font-medium text-neutral-700 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
				>
					<HugeiconsIcon icon={item.icon} class="size-4 shrink-0" />
					<span>{t(item.labelKey)}</span>
					{#if count > 0}
						<span
							class="rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums {active
								? 'bg-white/20 text-primary-foreground'
								: 'bg-black/[0.06] text-muted-foreground dark:bg-white/[0.1]'}"
						>
							{count}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>

	{#if tab === 'songs'}
		{#if signedOut}
			<p class="text-sm text-muted-foreground">{t('library.songs_signed_out')}</p>
		{:else}
			<LibrarySongs />
		{/if}
	{:else if tab === 'uploads'}
		{#if signedOut}
			<p class="text-sm text-muted-foreground">{t('library.uploads_signed_out')}</p>
		{:else}
			<Tabs.Root bind:value={uploadTab}>
				<Tabs.List variant="line" class="no-scrollbar mb-4 max-w-full flex-nowrap overflow-x-auto whitespace-nowrap">
					<Tabs.Trigger value="all" class="flex-none shrink-0 whitespace-nowrap">
						<HugeiconsIcon icon={SquareStackIcon} class="h-4 w-4" /> {t('common.all')}
					</Tabs.Trigger>
					<Tabs.Trigger value="songs" class="flex-none shrink-0 whitespace-nowrap">
						<HugeiconsIcon icon={MusicNote01Icon} class="h-4 w-4" /> {t('common.songs')}
					</Tabs.Trigger>
					<Tabs.Trigger value="albums" class="flex-none shrink-0 whitespace-nowrap">
						<HugeiconsIcon icon={MusicNoteSquare02Icon} class="h-4 w-4" /> {t('common.albums')}
					</Tabs.Trigger>
				</Tabs.List>
				<Tabs.Content value="all">
					{#if uploadTab === 'all'}
						<LibrarySongs uploads limit={20} onSeeAll={() => (uploadTab = 'songs')} />
						{#if library.uploadAlbums.length}
							<h2 class="mb-3 mt-8 font-heading text-lg font-semibold">{t('common.albums')}</h2>
							{@render grid(library.uploadAlbums, '', rvUploadsAll)}
						{/if}
					{/if}
				</Tabs.Content>
				<Tabs.Content value="songs">
					{#if uploadTab === 'songs'}<LibrarySongs uploads />{/if}
				</Tabs.Content>
				<Tabs.Content value="albums">
					{#if uploadTab === 'albums'}
						{#if library.uploadAlbumsLoading && !library.uploadAlbums.length}
							<div class="flex min-h-[58vh] w-full items-center justify-center">
								<LimusicLoader class="size-11" />
							</div>
						{:else if library.uploadAlbumsError && !library.uploadAlbums.length}
							<ErrorState
								message={library.uploadAlbumsError}
								onRetry={() => loadUploadAlbums(true)}
							/>
						{:else}
							{@render grid(
								library.uploadAlbums,
								t('library.no_upload_albums'),
								rvUploadAlbums
							)}
						{/if}
					{/if}
				</Tabs.Content>
			</Tabs.Root>
		{/if}
	{:else if tab === 'local'}
		<LocalMusic />
	{:else if loading}
		<div class="flex min-h-[58vh] w-full items-center justify-center">
			<LimusicLoader class="size-11" />
		</div>
	{:else if error && !all.length}
		<ErrorState message={error} onRetry={load} />
	{:else if tab === 'all'}
		{#if !all.length && !local.songs.length}
			{@render grid([], signedOut ? t('library.empty_signed_out') : t('library.empty'), rvAll, true)}
		{:else if filterQuery.trim()}
			{@render grid(
				allFiltered,
				`Không có mục nào khớp "${filterQuery.trim()}".`,
				rvAll,
				false
			)}
		{:else}
			<div class="flex flex-col gap-7">
				<!-- Quick-Access Bento Row -->
				{#if quickBento.length}
					<section aria-label="Truy cập nhanh">
						<div class="mb-3 flex items-center justify-between">
							<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
								Truy cập nhanh
							</h2>
						</div>
						<div
							class="grid grid-cols-1 gap-3 sm:grid-cols-2 {quickBento.length >= 4
								? 'xl:grid-cols-4'
								: quickBento.length === 3
									? 'xl:grid-cols-3'
									: 'xl:grid-cols-2'}"
						>
							{#each quickBento as entry (entry.key)}
								{@const busy = bentoPlayingKey === entry.key}
								<div
									role="button"
									tabindex="0"
									onclick={() => (entry.kind === 'item' ? openItem(entry.item) : (tab = 'local'))}
									onkeydown={(e) => {
										if (e.target !== e.currentTarget) return;
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											if (entry.kind === 'item') openItem(entry.item);
											else tab = 'local';
										}
									}}
									class="ease-liquid group relative flex cursor-pointer items-center gap-3.5 overflow-hidden rounded-[22px] border border-white/65 bg-white/62 p-3 text-left transition-[background-color,border-color,transform] duration-300 hover:-translate-y-0.5 hover:border-white/95 hover:bg-white/86 dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:border-white/[0.2] dark:hover:bg-white/[0.09]"
								>
									<!-- Subtle Ambient Color Bloom -->
									<div
										aria-hidden="true"
										class="bento-ambient-glow pointer-events-none absolute -right-6 -top-6 size-32 rounded-full opacity-25 blur-2xl transition-opacity duration-300 group-hover:opacity-45"
										style="background: radial-gradient(circle, {entry.accent} 0%, transparent 72%);"
									></div>

									<div
										class="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-sm ring-1 ring-black/6 dark:ring-white/12"
										style="background: color-mix(in oklab, {entry.accent} 16%, transparent);"
									>
										{#if entry.kind === 'item' && entry.item.thumbnail && entry.item.id !== ON_REPEAT_ID}
											<img
												src={thumb(entry.item.thumbnail, 200)}
												alt=""
												loading="lazy"
												decoding="async"
												class="h-full w-full object-cover"
											/>
										{:else}
											<HugeiconsIcon
												icon={entry.icon}
												strokeWidth={2.15}
												class="size-7"
												style="color: {entry.accent};"
											/>
										{/if}
									</div>

									<div class="relative z-10 min-w-0 flex-1 pr-9">
										<span class="inline-block font-sans text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
											{entry.tag}
										</span>
										<div class="truncate font-heading text-sm font-bold text-[#111114] dark:text-white">
											{entry.kind === 'item' ? entry.item.title : entry.title}
										</div>
										<div class="mt-0.5 truncate font-sans text-xs text-muted-foreground">
											{entry.kind === 'item' ? (entry.item.subtitle || t('library.playlists_tab')) : entry.subtitle}
										</div>
									</div>

									<button
										type="button"
										disabled={!!bentoPlayingKey}
										aria-label={t('player.play')}
										onclick={(e) => {
											e.stopPropagation();
											playBentoEntry(entry);
										}}
										class="elevated-glass-play ease-liquid absolute right-3 bottom-3 z-10 flex size-9 translate-y-1.5 cursor-pointer items-center justify-center rounded-full opacity-0 transition-[opacity,transform] duration-250 group-hover:translate-y-0 group-hover:shown focus-visible:translate-y-0 focus-visible:shown {busy ? 'translate-y-0 shown!' : ''}"
									>
										{#if busy}
											<LimusicLoader class="size-5 text-primary-foreground" />
										{:else}
											<HugeiconsIcon icon={Icons.play} class="ml-0.5 size-4" />
										{/if}
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}

				{#if playlistsRest.length}
					<section>
						<div class="mb-3 flex items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
									{t('library.playlists_tab')}
								</h2>
								<span class="rounded-full bg-black/[0.05] px-2 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.08]">
									{playlistsRest.length}
								</span>
							</div>
							<button
								type="button"
								onclick={() => (tab = 'playlists')}
								class="cursor-pointer font-sans text-xs font-semibold text-primary hover:underline"
							>
								Xem tất cả
							</button>
						</div>
						{@render grid(playlistsRest, '', rvAllPlaylists, false)}
					</section>
				{/if}

				{#if albumsFiltered.length}
					<section>
						<div class="mb-3 flex items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
									{t('library.albums_tab')}
								</h2>
								<span class="rounded-full bg-black/[0.05] px-2 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.08]">
									{albumsFiltered.length}
								</span>
							</div>
							<button
								type="button"
								onclick={() => (tab = 'albums')}
								class="cursor-pointer font-sans text-xs font-semibold text-primary hover:underline"
							>
								Xem tất cả
							</button>
						</div>
						{@render grid(albumsFiltered, '', rvAllAlbums, false)}
					</section>
				{/if}

				{#if artistsFiltered.length}
					<section>
						<div class="mb-3 flex items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
									{t('library.artists_tab')}
								</h2>
								<span class="rounded-full bg-black/[0.05] px-2 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.08]">
									{artistsFiltered.length}
								</span>
							</div>
							<button
								type="button"
								onclick={() => (tab = 'artists')}
								class="cursor-pointer font-sans text-xs font-semibold text-primary hover:underline"
							>
								Xem tất cả
							</button>
						</div>
						{@render grid(artistsFiltered, '', rvAllArtists, false)}
					</section>
				{/if}
			</div>
		{/if}
	{:else if tab === 'playlists'}
		{@render grid(
			playlistsFiltered,
			filterQuery.trim() ? `Không có danh sách phát khớp "${filterQuery.trim()}".` : t('library.no_saved_playlists'),
			rvPlaylists,
			true
		)}
	{:else if tab === 'albums'}
		{@render grid(
			albumsFiltered,
			filterQuery.trim() ? `Không có album khớp "${filterQuery.trim()}".` : t('library.no_saved_albums'),
			rvAlbums
		)}
	{:else if tab === 'artists'}
		{#if signedOut}
			{@render grid(
				artistsFiltered,
				filterQuery.trim() ? `Không có nghệ sĩ khớp "${filterQuery.trim()}".` : t('library.no_saved_artists'),
				rvArtists
			)}
		{:else}
			<Tabs.Root bind:value={artistTab}>
				<Tabs.List variant="line" class="no-scrollbar mb-4 max-w-full flex-nowrap overflow-x-auto whitespace-nowrap">
					<Tabs.Trigger value="artists" class="flex-none shrink-0 whitespace-nowrap">
						<HugeiconsIcon icon={UserSharingIcon} class="h-4 w-4" /> {t('library.artists_tab')}
					</Tabs.Trigger>
					<Tabs.Trigger value="subscriptions" class="flex-none shrink-0 whitespace-nowrap">
						<HugeiconsIcon icon={UserCheck01Icon} class="h-4 w-4" /> {t('library.subscriptions_tab')}
					</Tabs.Trigger>
				</Tabs.List>
				<Tabs.Content value="artists">
					{#if artistTab === 'artists'}
						{@render grid(applyFilterAndSort(library.artists), t('library.no_artists'), rvArtists)}
					{/if}
				</Tabs.Content>
				<Tabs.Content value="subscriptions">
					{#if artistTab === 'subscriptions'}
						{@render grid(applyFilterAndSort(subscriptions), t('library.no_subscriptions'), rvSubscriptions)}
					{/if}
				</Tabs.Content>
			</Tabs.Root>
		{/if}
	{/if}
</div>
