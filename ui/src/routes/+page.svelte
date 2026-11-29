<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import { Button } from '$lib/components/ui/button';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import HomeHero from '$lib/components/HomeHero.svelte';
	import Shortcuts from '$lib/components/Shortcuts.svelte';
	import RecentRail from '$lib/components/RecentRail.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import VinylFolderCard from '$lib/components/VinylFolderCard.svelte';
	import HighlightCarousel from '$lib/components/HighlightCarousel.svelte';
	import FamiliarArtists from '$lib/components/FamiliarArtists.svelte';
	import LiveNow from '$lib/components/LiveNow.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem, HomeChip, HomePage, HomeSection } from '$lib/api';
	import { asSong, openItem, playItem } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import {
		auth,
		library,
		personal,
		playback,
		playSong,
		seedOnRepeatPick,
		toast,
		togglePinToHome
	} from '$lib/player.svelte';
	import { currentLocale, t } from '$lib/i18n.svelte';
	import { classifyMoodKey, curateHomeChips, isBlockedCategoryTitle, type MoodKey } from '$lib/curated';
	import { HOME_KINDS, freshen, interleave, recentItems } from '$lib/personal';
	import { getCached, putCached } from '$lib/pagecache';
	import { pageHeader } from '$lib/pageheader.svelte';

	let home = $state<HomePage | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	// The mood chips + which one is active. Kept out of `home` so the row survives a filter switch's
	// loading state (every home response carries the same chips anyway).
	let chips = $state<HomeChip[]>([]);
	let selected = $state<string | null>(null);
	let loadingMore = $state(false);
	let moreError = $state(false);
	// Anything already on the Shortcuts grid is dropped: a shortcut is something you play, so the two
	// lists otherwise converge on the same handful of items and the top of home shows them twice in
	// two different shapes. Recents earn their space by being what Shortcuts *isn't*. Nine survivors
	// = three full columns; the window is generous because most of it gets filtered away.
	const pinned = $derived(new Set(personal.picks.map((p) => p.id)));
	// Same snapshot problem as the Shortcuts tiles: the stored card is what it looked like when it
	// was last played from, so the live library row wins where there is one (#67).
	const recent = $derived(
		recentItems(personal, 100)
			.filter((r) => !pinned.has(r.id))
			.slice(0, 9)
			.map((r) => freshen(r, library.items))
	);

	// Sliding liquid pill indicator + magnetic hover ghost pill for the home mood/filter chips
	const ALL_CHIP_KEY = '__all__';
	const chipNodes = new Map<string, HTMLButtonElement>();
	let pillLeft = $state(0);
	let pillWidth = $state(0);
	let pillVisible = $state(false);
	let pillAnimated = $state(false);
	let pillStretching = $state(false);
	let pillStretchTimer: ReturnType<typeof setTimeout> | undefined;

	let hoverChipKey = $state<string | null>(null);
	let hoverLeft = $state(0);
	let hoverWidth = $state(0);
	let hoverAnimated = $state(false);

	function setHoverChip(key: string | null) {
		hoverChipKey = key;
		if (!key) return;
		const el = chipNodes.get(key);
		if (!el) return;
		hoverLeft = el.offsetLeft;
		hoverWidth = el.offsetWidth;
		if (!hoverAnimated) {
			requestAnimationFrame(() => {
				hoverAnimated = true;
			});
		}
	}

	function chipNode(node: HTMLButtonElement, key: string) {
		chipNodes.set(key, node);
		return {
			update(nextKey: string) {
				if (nextKey !== key) {
					chipNodes.delete(key);
					key = nextKey;
					chipNodes.set(key, node);
				}
			},
			destroy() {
				if (chipNodes.get(key) === node) chipNodes.delete(key);
			}
		};
	}

	function syncActivePill(withMotion: boolean) {
		const key = selected ?? ALL_CHIP_KEY;
		const el = chipNodes.get(key);
		if (!el) {
			pillVisible = false;
			return;
		}
		const nextLeft = el.offsetLeft;
		const nextWidth = el.offsetWidth;
		const moved = pillVisible && (Math.abs(nextLeft - pillLeft) > 1 || Math.abs(nextWidth - pillWidth) > 1);
		pillLeft = nextLeft;
		pillWidth = nextWidth;
		pillVisible = true;
		if (withMotion && pillAnimated && moved) {
			pillStretching = true;
			clearTimeout(pillStretchTimer);
			pillStretchTimer = setTimeout(() => {
				pillStretching = false;
			}, 260);
		}
		if (!pillAnimated) {
			requestAnimationFrame(() => {
				pillAnimated = true;
			});
		}
	}

	let chipRail = $state<HTMLDivElement | null>(null);
	let canChipLeft = $state(false);
	let canChipRight = $state(false);
	let chipScrollRaf = 0;

	function updateChipEdges() {
		const el = chipRail;
		if (!el) {
			canChipLeft = false;
			canChipRight = false;
			return;
		}
		canChipLeft = el.scrollLeft > 2;
		canChipRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
	}

	function stopChipGlide() {
		if (chipScrollRaf) {
			cancelAnimationFrame(chipScrollRaf);
			chipScrollRaf = 0;
		}
	}

	function scrollChips(dir: -1 | 1) {
		const el = chipRail;
		if (!el) return;
		stopChipGlide();
		const step = Math.max(220, Math.round(el.clientWidth * 0.65));
		const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
		const target = Math.max(0, Math.min(maxScroll, el.scrollLeft + dir * step));
		const start = el.scrollLeft;
		const delta = target - start;
		if (Math.abs(delta) < 1) return;
		const startTime = performance.now();
		const duration = 380;
		const stepFrame = (now: number) => {
			const t = Math.min(1, (now - startTime) / duration);
			const ease = 1 - Math.pow(1 - t, 3);
			el.scrollLeft = start + delta * ease;
			updateChipEdges();
			if (t < 1) {
				chipScrollRaf = requestAnimationFrame(stepFrame);
			} else {
				chipScrollRaf = 0;
			}
		};
		chipScrollRaf = requestAnimationFrame(stepFrame);
	}

	function observeChipRail(node: HTMLDivElement) {
		updateChipEdges();
		const ro = new ResizeObserver(() => updateChipEdges());
		ro.observe(node);
		return {
			destroy() {
				ro.disconnect();
				stopChipGlide();
			}
		};
	}

	function observeChipTrack(node: HTMLElement) {
		const ro = new ResizeObserver(() => {
			syncActivePill(false);
			updateChipEdges();
		});
		ro.observe(node);
		return {
			destroy() {
				ro.disconnect();
				clearTimeout(pillStretchTimer);
			}
		};
	}

	$effect(() => {
		selected;
		chips.length;
		showChips;
		const raf = requestAnimationFrame(() => {
			syncActivePill(true);
			updateChipEdges();
		});
		return () => cancelAnimationFrame(raf);
	});

	const MOOD_ICONS: Record<MoodKey, IconSvgElement> = {
		focus: Icons.headphones,
		chill: Icons.moon,
		energy: Icons.zap,
		workout: Icons.dumbbell,
		happy: Icons.sun,
		romance: Icons.heart,
		sad: Icons.cloudRain,
		party: Icons.sparkles,
		other: Icons.musicNote
	};

	const chipClass = (active: boolean) =>
		`ease-liquid relative z-10 inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-[color,background-color,border-color,transform] duration-300 active:scale-95 ${
			active
				? 'border-transparent bg-transparent font-semibold text-primary-foreground'
				: 'border-black/[0.07] bg-white/72 font-medium text-neutral-700 hover:-translate-y-[1px] hover:bg-white/90 hover:text-[#111114] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/[0.13] dark:hover:text-white'
		}`;

	// Editorial highlight carousel items derived directly from the live home feed + library
	const highlightItems = $derived.by(() => {
		const out: BrowseItem[] = [];
		const seen = new Set<string>();
		for (const s of home?.sections ?? []) {
			for (const item of s.items) {
				if (item.thumbnail && !seen.has(item.id) && (item.kind === 'playlist' || item.kind === 'album' || item.kind === 'song')) {
					seen.add(item.id);
					out.push(item);
					if (out.length >= 7) return out;
				}
			}
		}
		for (const item of library.items) {
			if (item.thumbnail && !seen.has(item.id)) {
				seen.add(item.id);
				out.push(item);
				if (out.length >= 7) return out;
			}
		}
		return out;
	});

	const vinylFolders = $derived.by(() => {
		const out: BrowseItem[] = [];
		const seen = new Set<string>();
		for (const s of home?.sections ?? []) {
			for (const item of s.items) {
				if ((item.kind === 'playlist' || item.kind === 'album') && !seen.has(item.id)) {
					seen.add(item.id);
					out.push(item);
					if (out.length >= 10) return out;
				}
			}
		}
		for (const item of library.items) {
			if ((item.kind === 'playlist' || item.kind === 'album') && !seen.has(item.id)) {
				seen.add(item.id);
				out.push(item);
				if (out.length >= 10) return out;
			}
		}
		return out;
	});

	const dailyTracks = $derived.by(() => {
		const out: BrowseItem[] = [];
		const seen = new Set<string>();
		for (const s of home?.sections ?? []) {
			for (const item of s.items) {
				if (item.kind === 'song' && !seen.has(item.id)) {
					seen.add(item.id);
					out.push(item);
					if (out.length >= 6) return out;
				}
			}
		}
		return out;
	});

	function playDailyTrack(item: BrowseItem) {
		const song = asSong(item);
		playSong(song);
	}

	const showChips = $derived(chips.length > 0);
	$effect(() => {
		pageHeader.snippet = homeHeader;
		pageHeader.fadeHeight = 48;
		return () => {
			if (pageHeader.snippet === homeHeader) {
				pageHeader.snippet = null;
				pageHeader.fadeHeight = 0;
			}
		};
	});

	const isForgotten = (s: HomeSection) => s.kind === 'forgotten';
	const homeKinds = new Set<string>(HOME_KINDS);
	const everything = $derived(!!selected || auth.account?.signedIn === false);
	const feed = $derived(
		home?.sections.filter(
			(s) => !isForgotten(s) && !isBlockedCategoryTitle(s.title) && (everything || homeKinds.has(s.kind!))
		) ?? []
	);

	const SHORTCUTS = '@shortcuts';
	const RECENT = '@recent';
	const FAMILIAR = '@familiar';
	const LIVE = '@live';
	type Block =
		| { id: string; key: string; title: string; shelf?: undefined }
		| { id: string; key: string; title: string; shelf: HomeSection };
	const local = $derived<Block[]>([
		{ id: SHORTCUTS, key: SHORTCUTS, title: t('home.shortcuts') },
		{ id: RECENT, key: RECENT, title: t('home.jump_back_in') },
		{ id: FAMILIAR, key: FAMILIAR, title: t('home.familiar_artists') },
		{ id: LIVE, key: LIVE, title: t('home.live_now') }
	]);
	const blocks = $derived.by(() => {
		const shelves: Block[] = feed.map((s, i) => ({
			id: `${i}:${s.title}`,
			key: s.kind ?? s.title,
			title: s.kind === 'quick_picks' && !selected ? t('home.kinds.quick_picks') : s.title,
			shelf: s
		}));
		return selected ? shelves : [...local, ...shelves];
	});
	const visible = $derived(blocks);

	function showMore(section: { title: string; moreBrowseId?: string; moreParams?: string }) {
		const q = new URLSearchParams({ id: section.moreBrowseId!, title: section.title });
		if (section.moreParams) q.set('params', section.moreParams);
		goto(`/list?${q.toString()}`);
	}

	// One key per view of the feed — the base feed, or this mood chip's filter of it.
	const homeKey = () => (selected ? `home:${selected}` : 'home');
	let loadSeq = 0;

	async function load(params: string | null = selected) {
		selected = params;
		const seq = ++loadSeq;
		const key = homeKey();
		const hit = getCached<HomePage>(key);
		if (hit) {
			home = hit;
			loading = false;
			cater(hit, params);
			return;
		}
		loading = true;
		error = null;
		try {
			const fresh = await api.getHome(params ?? undefined);
			if (seq !== loadSeq || selected !== params) return;
			home = fresh;
			putCached(key, fresh);
			cater(fresh, params);
		} catch (e) {
			if (seq !== loadSeq || selected !== params) return;
			if (!hit) error = String(e);
		} finally {
			if (seq === loadSeq && selected === params) loading = false;
		}
	}

	async function loadMore() {
		const token = home?.continuation;
		if (!token || loadingMore) return;
		loadingMore = true;
		moreError = false;
		const params = selected; // guard against chip switches mid-flight
		try {
			const more = await api.getHomeMore(token);
			if (selected !== params || home?.continuation !== token) return; // stale
			home = {
				...home!,
				sections: [...home!.sections, ...more.sections],
				// An empty page would leave the sentinel in view with nothing to show — treat it as the end.
				continuation: more.sections.length ? more.continuation : undefined
			};
			// The appended pages live only in the response otherwise — cache the whole feed, or a
			// back-navigation off the first page shows a stub of home and the restore clamps early.
			putCached(homeKey(), home);
		} catch (e) {
			// Stop auto-loading and offer a retry — auto-retrying a visible sentinel would spin.
			moreError = true;
			toast.error(t('toasts.could_not_load_more'));
		} finally {
			loadingMore = false;
		}
	}

	// One page per approach to the bottom: the observer only fires when the sentinel *enters* view, so
	// an appended page that pushes it back out is required before the next fetch. rootMargin starts
	// the fetch early enough that the content is usually there by the time you scroll to it.
	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), {
			rootMargin: '400px 0px'
		});
		io.observe(node);
		return () => io.disconnect();
	}

	/**
	 * YouTube's "From the community" shelf is already account-personalized, but it isn't tied to what
	 * the user actually plays *in Limusic*. Swap its items for community playlists searched from
	 * their top artists, keeping the shelf's title and position. With no listening signal yet — or if
	 * the searches fail — YouTube's own items are left exactly as they came. Best-effort: this can
	 * never fail the page.
	 */
	async function cater(page: HomePage, params: string | null) {
		if (params) return; // a mood-filtered feed is the chip's, not the user's
		if (!page.sections.some((s) => s.kind === 'community')) return;
		const artists = (await api.topArtists(3).catch(() => [])).map((a) => a.name);
		if (!artists.length) return;
		const key = `community:${artists.join('|')}`;
		let items = getCached<BrowseItem[]>(key);
		if (!items) {
			const lists = await Promise.all(
				artists.map((a) => api.searchCards(a, 'playlists').catch(() => [] as BrowseItem[]))
			);
			items = interleave(lists, 20);
			if (!items.length) return;
			putCached(key, items);
		}
		if (selected !== params) return; // the user clicked away to a mood feed
		// Re-locate the shelf instead of patching the page we were handed: `home` has very likely moved
		// on while the searches ran (a revalidation, or the Forgotten favourites crawl appending pages).
		const idx = home?.sections.findIndex((s) => s.kind === 'community') ?? -1;
		if (idx < 0) return;
		home = { ...home!, sections: home!.sections.map((s, i) => (i === idx ? { ...s, items } : s)) };
	}

	// Chips only refresh when a response actually carries them (never blank the row mid-switch).
	$effect(() => {
		if (home?.chips?.length) chips = curateHomeChips(home.chips, currentLocale.id);
	});

	onMount(() => load(null));

	// On Repeat crosses its threshold while you listen, so re-check on every track change rather
	// than once per visit: sitting on home through your fifth song should be enough to see the tile.
	// The check is a local SQLite read, and `seedPick` is what actually decides.
	$effect(() => {
		playback.now?.videoId;
		seedOnRepeatPick();
	});
</script>

{#snippet homeHeader()}
	<HomeHero />
	<div class="flex items-center gap-2.5 px-6 pb-2.5 pt-1">
		<div class="min-w-0 flex-1 overflow-visible">
			{#if showChips}
				<!-- svelte-ignore a11y_no_static_element_interactions -- stops button glide animation when the user grabs or wheels the rail directly -->
				<div
					bind:this={chipRail}
					use:observeChipRail
					onscroll={updateChipEdges}
					onwheel={stopChipGlide}
					onpointerdown={stopChipGlide}
					class="no-scrollbar -mx-3 -my-4 overflow-x-auto px-3 py-4"
					style={canChipLeft || canChipRight
						? `-webkit-mask-image: linear-gradient(to right, ${canChipLeft ? 'transparent 0%, black 28px' : 'black 0%'}, ${canChipRight ? 'black calc(100% - 28px), transparent 100%' : 'black 100%'}); mask-image: linear-gradient(to right, ${canChipLeft ? 'transparent 0%, black 28px' : 'black 0%'}, ${canChipRight ? 'black calc(100% - 28px), transparent 100%' : 'black 100%'});`
						: undefined}
				>
					<div
						role="group"
						aria-label="Mood filters"
						use:observeChipTrack
						onpointerleave={() => setHoverChip(null)}
						class="relative inline-flex items-center gap-2"
					>
						<!-- Magnetic Translucent Hover Ghost Pill gliding smoothly across tabs (100% GPU transform-only) -->
						{#if hoverWidth >= 34}
							{@const hCap = 17}
							{@const hMid = Math.max(0, hoverWidth - hCap * 2 + 1)}
							{@const activeKey = selected ?? ALL_CHIP_KEY}
							<div
								aria-hidden="true"
								class="ease-liquid pointer-events-none absolute inset-0 z-0 transition-opacity duration-[380ms] {hoverChipKey &&
								hoverChipKey !== activeKey
									? 'opacity-100'
									: 'opacity-0'}"
							>
								<span
									class="absolute bottom-0 left-0 top-0 w-[17px] rounded-l-full bg-white/88 shadow-[0_4px_14px_rgba(0,0,0,0.06)] will-change-transform dark:bg-white/[0.13] {hoverAnimated
										? 'ease-liquid transition-transform duration-[440ms]'
										: ''}"
									style="transform: translate3d({hoverLeft}px, 0, 0);"
								></span>
								<span
									class="absolute bottom-0 left-0 top-0 w-px origin-left bg-white/88 will-change-transform dark:bg-white/[0.13] {hoverAnimated
										? 'ease-liquid transition-transform duration-[440ms]'
										: ''}"
									style="transform: translate3d({hoverLeft + hCap - 0.5}px, 0, 0) scaleX({hMid});"
								></span>
								<span
									class="absolute bottom-0 left-0 top-0 w-[17px] rounded-r-full bg-white/88 shadow-[0_4px_14px_rgba(0,0,0,0.06)] will-change-transform dark:bg-white/[0.13] {hoverAnimated
										? 'ease-liquid transition-transform duration-[440ms]'
										: ''}"
									style="transform: translate3d({hoverLeft + hoverWidth - hCap}px, 0, 0);"
								></span>
							</div>
						{/if}

						<!-- 100% GPU Transform-Only Sliding Liquid Pill Indicator (ZERO width animation, 60fps locked) -->
						{#if pillVisible && pillWidth >= 34}
							{@const capW = 17}
							{@const midScale = Math.max(0, pillWidth - capW * 2 + 1)}
							<div
								aria-hidden="true"
								class="ease-liquid pointer-events-none absolute inset-0 z-[1] transition-transform duration-[340ms] {pillStretching
									? 'scale-y-[0.92]'
									: 'scale-y-100'}"
							>
								<!-- Left semicircle cap -->
								<span
									class="absolute bottom-0 left-0 top-0 w-[17px] rounded-l-full bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_36%,transparent)] will-change-transform {pillAnimated
										? 'ease-liquid transition-transform duration-[580ms]'
										: ''}"
									style="transform: translate3d({pillLeft}px, 0, 0);"
								></span>
								<!-- Center stretchable GPU body -->
								<span
									class="absolute bottom-0 left-0 top-0 w-px origin-left bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_28%,transparent)] will-change-transform {pillAnimated
										? 'ease-liquid transition-transform duration-[580ms]'
										: ''}"
									style="transform: translate3d({pillLeft + capW - 0.5}px, 0, 0) scaleX({midScale});"
								></span>
								<!-- Right semicircle cap -->
								<span
									class="absolute bottom-0 left-0 top-0 w-[17px] rounded-r-full bg-primary shadow-[0_5px_14px_-2px_color-mix(in_oklab,var(--primary)_36%,transparent)] will-change-transform {pillAnimated
										? 'ease-liquid transition-transform duration-[580ms]'
										: ''}"
									style="transform: translate3d({pillLeft + pillWidth - capW}px, 0, 0);"
								></span>
							</div>
						{/if}

						<!-- An explicit "All" is the way out of a filter. Clicking the active chip again also
						     clears it, but nobody discovers that, and nothing else on screen says you're filtered. -->
						<button
							type="button"
							aria-pressed={!selected}
							use:chipNode={ALL_CHIP_KEY}
							onpointerenter={() => setHoverChip(ALL_CHIP_KEY)}
							onclick={() => load(null)}
							class={chipClass(!selected)}
						>
							<HugeiconsIcon icon={Icons.grid} strokeWidth={2.15} class="size-3.5 shrink-0" />
							<span>{t('common.all')}</span>
						</button>
						{#each chips as chip (chip.params)}
							{@const moodIcon = MOOD_ICONS[classifyMoodKey(chip.title)]}
							<button
								type="button"
								aria-pressed={selected === chip.params}
								use:chipNode={chip.params}
								onpointerenter={() => setHoverChip(chip.params)}
								onclick={() => load(selected === chip.params ? null : chip.params)}
								class={chipClass(selected === chip.params)}
							>
								<HugeiconsIcon icon={moodIcon} strokeWidth={2.15} class="size-3.5 shrink-0" />
								<span>{chip.title}</span>
							</button>
						{/each}

						{#if personal.homePins.length}
							<span aria-hidden="true" class="mx-1 h-5 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.15]"></span>
							{#each personal.homePins as pin (pin.id)}
								{@const isPinPlaying =
									!playback.paused &&
									(playback.now?.videoId === pin.id || playback.queue.sourceId === pin.id)}
								<div
									class="group/pin relative z-10 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/30 bg-white/82 py-1 pr-2.5 pl-1.5 shadow-2xs backdrop-blur-md transition-[background-color,border-color,transform] duration-250 hover:-translate-y-[1px] hover:border-primary/55 hover:bg-white dark:border-primary/35 dark:bg-white/[0.1] dark:hover:bg-white/[0.16]"
								>
									<button
										type="button"
										onclick={() => (pin.kind === 'song' ? playDailyTrack(pin) : openItem(pin))}
										title="{pin.title}{pin.subtitle ? ` — ${pin.subtitle}` : ''}"
										class="flex cursor-pointer items-center gap-2 text-left"
									>
										<span
											class="vinyl-spin-continuous relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 ring-1 ring-black/10 dark:ring-white/20 {isPinPlaying
												? 'is-spinning'
												: ''}"
										>
											{#if pin.thumbnail}
												<img
													src={thumb(pin.thumbnail, 80)}
													alt=""
													class="size-full object-cover"
													loading="lazy"
													decoding="async"
												/>
											{:else}
												<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="size-3.5 text-primary" />
											{/if}
										</span>
										<span class="max-w-[132px] truncate text-xs font-semibold text-[#111114] dark:text-white">
											{pin.title}
										</span>
									</button>
									<button
										type="button"
										onclick={(e) => {
											e.stopPropagation();
											togglePinToHome(pin);
										}}
										title="Bỏ ghim khỏi Trang chủ"
										aria-label="Bỏ ghim {pin.title}"
										class="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 opacity-65 transition-colors hover:bg-black/[0.08] hover:text-[#111114] hover:opacity-100 dark:hover:bg-white/[0.15] dark:hover:text-white"
									>
										<HugeiconsIcon icon={Icons.close} strokeWidth={2.3} class="size-3" />
									</button>
								</div>
							{/each}
						{/if}
					</div>
				</div>
			{:else if loading}
				<!-- Hold the chips' place on a cold load: they arrive with the feed. -->
				<div class="flex gap-2 overflow-hidden" aria-hidden="true">
					{#each ['w-10', 'w-16', 'w-20', 'w-14', 'w-24', 'w-16'] as w, i (i)}
						<Skeleton class="h-8 shrink-0 rounded-full {w}" />
					{/each}
				</div>
			{/if}
		</div>
		{#if showChips && (canChipLeft || canChipRight)}
			<div
				class="relative z-10 inline-flex shrink-0 items-center overflow-hidden rounded-full border border-white/65 bg-white/62 p-0.5 shadow-xs backdrop-blur-md dark:border-white/14 dark:bg-white/[0.07]"
				role="group"
				aria-label="Cuộn danh mục"
			>
				<button
					type="button"
					aria-label={t('a11y.scroll_left')}
					disabled={!canChipLeft}
					onclick={() => scrollChips(-1)}
					class="ease-liquid flex size-7 cursor-pointer items-center justify-center rounded-full text-[#111114] transition-[background-color,opacity,transform] duration-250 hover:bg-black/[0.07] active:scale-92 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent dark:text-white dark:hover:bg-white/[0.14]"
				>
					<HugeiconsIcon icon={Icons.chevronLeft} strokeWidth={2.15} class="h-3.5 w-3.5" />
				</button>
				<span aria-hidden="true" class="mx-0.5 h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.12]"></span>
				<button
					type="button"
					aria-label={t('a11y.scroll_right')}
					disabled={!canChipRight}
					onclick={() => scrollChips(1)}
					class="ease-liquid flex size-7 cursor-pointer items-center justify-center rounded-full text-[#111114] transition-[background-color,opacity,transform] duration-250 hover:bg-black/[0.07] active:scale-92 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent dark:text-white dark:hover:bg-white/[0.14]"
				>
					<HugeiconsIcon icon={Icons.chevronRight} strokeWidth={2.15} class="h-3.5 w-3.5" />
				</button>
			</div>
		{/if}
	</div>
{/snippet}

<!-- isolate: the header's artwork canvas sits at -z-10 and must stay inside this page, above the
     window's background rather than behind it. -->
<div class="relative isolate">
	<div class="px-6 pb-8 pt-3">
		<!-- One ordered column, so the sections the app builds itself sit among YouTube's shelves
		     instead of above them, and a drag in Edit home can put any of them anywhere.
		     Space is the only thing between sections, no rules (#319), so it has to be generous:
		     any closer than gap-12 and a heading reads as the caption of the row above it. -->
		{#key `${selected ?? '__all__'}:${loading ? 'loading' : 'ready'}`}
		<div class="flex flex-col gap-8 {loading ? '' : 'stagger-children'}">
			<!-- Cover-flow / Stacked Highlight Carousel (inspired by image_bb8203.jpg in Liquid Glass) -->
			{#if highlightItems.length && !loading}
				<HighlightCarousel items={highlightItems} />
			{/if}

			<!-- Compact Frosted Vinyl Folder Grid (exact 8.25rem / 132px card size synced with Shelf below) -->
			{#if vinylFolders.length && !loading}
				<section class="relative z-10 flex flex-col gap-3 overflow-visible">
					<div class="relative z-20 flex items-center justify-between">
						<h2 class="py-0.5 font-heading text-base font-bold leading-[1.3] tracking-tight text-[#111114] dark:text-white">
							Vinyl Folders
						</h2>
						<span class="text-xs font-medium text-muted-foreground">
							{vinylFolders.length} collections
						</span>
					</div>
					<div class="-mx-6 -mb-5 -mt-8 grid grid-cols-[repeat(auto-fill,minmax(124px,132px))] gap-x-3 gap-y-6 overflow-visible px-6 pb-8 pt-14">
						{#each vinylFolders as folder, idx (folder.id)}
							<VinylFolderCard item={folder} paletteIndex={idx} />
						{/each}
					</div>
				</section>
			{/if}

			<!-- Editorial Top Daily Tracks List (GPU-isolated, lightweight translucent surface for 60fps scroll) -->
			{#if dailyTracks.length && !loading}
				<section class="@container flex flex-col gap-3">
					<div class="flex items-center justify-between">
						<h2 class="py-0.5 font-heading text-base font-bold leading-[1.3] tracking-tight text-[#111114] dark:text-white">
							Top daily tracks
						</h2>
					</div>
					<div class="grid grid-cols-1 gap-2.5 @[540px]:grid-cols-2">
						{#each dailyTracks as item (item.id)}
							{@const isNow = playback.now?.videoId === item.id}
							<div
								role="button"
								tabindex="0"
								onclick={() => playDailyTrack(item)}
								onkeydown={(e) => {
									if (e.target !== e.currentTarget) return;
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										playDailyTrack(item);
									}
								}}
								class="gpu-row ease-fluid group flex min-w-0 cursor-pointer items-center gap-3.5 overflow-hidden rounded-2xl border p-2.5 transition-colors duration-300 {isNow
									? 'border-black/10 bg-white/85 shadow-sm dark:border-[#D4F258]/35 dark:bg-white/[0.1]'
									: 'border-black/[0.06] bg-white/65 hover:bg-white/90 dark:border-white/[0.07] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]'}"
							>
								{#if item.thumbnail}
									<img
										src={thumb(item.thumbnail, 120)}
										alt=""
										class="size-12 shrink-0 rounded-xl object-cover shadow-xs"
										loading="lazy"
										decoding="async"
									/>
								{:else}
									<div class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-black/5 dark:bg-white/10">
										<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-5 w-5 text-muted-foreground" />
									</div>
								{/if}
								<div class="min-w-0 flex-1">
									<div class="truncate font-heading text-sm font-semibold text-[#111114] dark:text-white">
										{item.title}
									</div>
									{#if item.subtitle}
										<div class="truncate text-xs text-muted-foreground">
											{item.subtitle}
										</div>
									{/if}
								</div>
								<button
									type="button"
									onclick={(e) => {
										e.stopPropagation();
										playDailyTrack(item);
									}}
									aria-label={t('player.play')}
									class="ease-liquid flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-500 hover:scale-105 active:scale-95 {isNow
										? 'bg-[#111114] text-white dark:bg-[#D4F258] dark:text-[#111114]'
										: 'bg-black/[0.06] text-[#111114] group-hover:bg-[#111114] group-hover:text-white dark:bg-white/10 dark:text-white dark:group-hover:bg-[#D4F258] dark:group-hover:text-[#111114]'}"
								>
									<HugeiconsIcon icon={Icons.play} class="ml-0.5 h-4 w-4" />
								</button>
							</div>
						{/each}
					</div>
				</section>
			{/if}

			{#if !loading}
			{#each visible as block (block.id)}
				{#if block.shelf}
					<Shelf
						title={block.title}
						items={block.shelf.items}
						queueAll={false}
						size="medium"
						community={block.shelf.kind === 'community'}
						icon={block.shelf.kind === 'listen_again' ? Icons.arrowTurnBack : undefined}
						onMore={block.shelf.moreBrowseId ? () => showMore(block.shelf!) : undefined}
					/>
				{:else if block.key === SHORTCUTS}
					<Shortcuts />
				{:else if block.key === RECENT}
					{#if recent.length}<RecentRail items={recent} />{/if}
				{:else if block.key === FAMILIAR}
					<FamiliarArtists />
				{:else if block.key === LIVE}
					<LiveNow />
				{/if}
			{/each}
			{/if}
			{#if loading}
				<div class="flex min-h-[60vh] w-full items-center justify-center">
					<LimusicLoader class="size-11" />
				</div>
			{:else if error}
				<ErrorState message={error} onRetry={() => load(selected)} />
			{:else if !home?.sections.length}
				<!-- A dead end needs a way out, not a sentence. Signed out, that's the sign-in that fills
				     this page; signed in, an empty feed is a bad response and retrying usually fixes it. -->
				<div class="flex flex-col items-center gap-3 py-20 text-center">
					<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-8 w-8 text-muted-foreground/40" />
					<p class="max-w-sm text-sm text-muted-foreground">
						{auth.account?.signedIn
							? t('home.feed_empty')
							: t('home.signed_out_hint')}
					</p>
					{#if auth.account?.signedIn}
						<Button variant="outline" size="sm" onclick={() => load(selected)}>{t('common.try_again')}</Button>
					{:else}
						<Button size="sm" onclick={() => api.loginWebview()}>{t('common.sign_in_google')}</Button>
					{/if}
				</div>
			{:else if home.continuation}
				{#if moreError}
					<div class="p-3 text-center">
						<Button variant="outline" size="sm" onclick={loadMore} disabled={loadingMore}>
							{loadingMore ? t('common.loading') : t('common.try_again')}
						</Button>
					</div>
				{:else}
					<!-- The loader only while a page is actually in flight; the sentinel above it is what
					     triggers the fetch when it scrolls into range. -->
					<div class="flex flex-col gap-12" aria-busy={loadingMore}>
						<!-- Remounted per page: a page whose shelves home doesn't show leaves the sentinel
						     in view, and the observer only fires on entering it. -->
						{#key home.sections.length}<div {@attach sentinel}></div>{/key}
						{#if loadingMore}<div class="flex items-center justify-center py-10"><LimusicLoader class="size-9" /></div>{/if}
					</div>
				{/if}
			{/if}
		</div>
		{/key}
	</div>
</div>
