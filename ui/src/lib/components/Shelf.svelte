<script lang="ts" module>
	const rails = new WeakMap<Element, () => void>();
	const railSizes = new ResizeObserver((entries) => {
		for (const e of entries) rails.get(e.target)?.();
	});
</script>

<script lang="ts">
	// A horizontal shelf, drawn according to what it actually holds.
	//
	// Every shelf used to be the same row of square cards, which is exactly what YouTube Music does
	// and the reason a home feed reads as one undifferentiated wall. A square of artwork is the right
	// shape for an album and the wrong shape for everything else: a song needs its title and its
	// artist, an artist needs a face at a size you can see, a playlist needs to look like more than
	// one thing. So the shelf picks a form from the items:
	//
	//   songs     -> columns of readable, numbered rows you page through: no artwork worth showing,
	//                all information
	//   artists   -> tall poster frames with the name set on the photograph
	//   playlists -> a cover with the stack behind it showing
	//   anything else, or a mixed shelf -> the plain card, unchanged
	//
	// The rail, its arrows, the edge fades and the content-visibility budget are shared by all of
	// them; only the slot changes.
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import MediaCard from './MediaCard.svelte';
	import VinylFolderCard from './VinylFolderCard.svelte';
	import CommunityCard from './CommunityCard.svelte';
	import PortraitCard from './PortraitCard.svelte';
	import TrackRow from './TrackRow.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem } from '$lib/api';
	import type { CardSize } from '$lib/personal';
	import { asSong } from '$lib/browse';
	import { openAddToPlaylist, openPlayer, playSong, playback } from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';
	import { onDestroy, untrack } from 'svelte';

	let {
		title,
		items,
		onMore,
		community = false,
		icon,
		rich = true,
		queueAll = true,
		size = 'medium'
	}: {
		title?: string;
		items: BrowseItem[];
		/** Renders a "See all" button in the header when provided. */
		onMore?: () => void;
		/**
		 * Community playlist cards: four per row at most, stretching to fill the width instead of
		 * fitting more cards as the window grows. The arrows page through the rest.
		 */
		community?: boolean;
		/** Heading icon, for a shelf whose items don't pick one (a mixed "Listen again"). */
		icon?: IconSvgElement;
		/** Opt out of the per-kind forms and render plain cards. */
		rich?: boolean;
		/**
		 * Whether clicking a song row queues the rest of the shelf behind it. True for a shelf that
		 * is a set (an album's songs, an artist's top tracks). False on home, where a shelf is a pile
		 * of unrelated suggestions: clicking one there plays that one and lets autoplay take over.
		 */
		queueAll?: boolean;
		/** Card width, set in Edit home. Rows of songs and community cards keep their own. */
		size?: CardSize;
	} = $props();

	// A shelf is only worth a form of its own when it's overwhelmingly one kind of thing. Below the
	// threshold it's a mixed bag ("Listen again"), and the plain card is the honest way to draw it.
	const MOSTLY = 0.75;
	type Mode = 'song' | 'album' | 'artist' | 'playlist' | 'card';
	const mode = $derived.by<Mode>(() => {
		if (community || !rich || !items.length) return 'card';
		const counts = new Map<string, number>();
		for (const i of items) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1);
		const [kind, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
		return n / items.length >= MOSTLY ? (kind as Mode) : 'card';
	});

	const ICONS: Record<Mode, IconSvgElement | undefined> = {
		song: Icons.musicNote,
		album: Icons.disc,
		artist: Icons.users,
		playlist: Icons.playlist,
		card: undefined
	};

	// Song mode: four rows to a column, paged sideways. Twelve legible tracks per screenful against
	// the six anonymous squares that fitted before. A non-song can't be a row that queues with the
	// rest, so it leads the shelf as a plain card instead, the same thing the other modes do with an
	// item that doesn't fit their form. Search's "Top results" is exactly this shape (the artist you
	// searched for plus three of their songs), and dropping it hid the match entirely.
	const ROWS = 4;
	const songs = $derived(mode === 'song' ? items.filter((i) => i.kind === 'song').map(asSong) : []);
	const others = $derived(mode === 'song' ? items.filter((i) => i.kind !== 'song') : []);
	const columns = $derived(
		Array.from({ length: Math.ceil(songs.length / ROWS) }, (_, c) =>
			songs.slice(c * ROWS, c * ROWS + ROWS)
		)
	);
	// Clicking any row starts there and queues the whole shelf, so a shelf plays as the set it is.
	// Unless the shelf isn't a set (`queueAll={false}`), where only the clicked song plays.
	const play = (start: number) => {
		if (!queueAll) return playSong(songs[start]);
		openPlayer();
		return api.playPlaylist(songs, start, undefined, title);
	};
	// The header's Play button queues the whole shelf regardless of `queueAll` (#236): on home a row
	// click is "play this one", and this is the explicit way to ask for all of them.
	const playAll = () => {
		openPlayer();
		return api.playPlaylist(songs, 0, undefined, title);
	};

	// Slot width per form, and the height the rail reserves before it has been laid out. Songs are
	// columns of rows, so they take a share of the rail; everything else is a card of `size` width,
	// a playlist's a rem wider for the stack showing behind it. Inline widths, not w-* classes: a
	// stale dev stylesheet that hasn't generated one collapses the card to its artwork's size.
	const SONG_SLOT = 'basis-full sm:basis-1/2 xl:basis-1/3';
	const WIDTH: Record<CardSize, number> = { small: 7, medium: 8.25, large: 10 };
	const cardWidth = (playlist = false) => `width:${playlist ? WIDTH[size] : WIDTH[size] + 0.75}rem`;
	// A card is about its width plus 7.5rem of heading, caption and padding.
	const height = $derived(mode === 'song' ? '17rem' : `${WIDTH[size] + 7.5}rem`);

	let row = $state<HTMLDivElement | null>(null);
	let canLeft = $state(false);
	let canRight = $state(false);

	// A shelf mounts the cards the rail can show, not the twenty it holds. Every slot keeps its box,
	// so the rail's width, its snap points and the arrows don't change; a slot past the right edge
	// gets its card once the rail has scrolled to within a page of it, and keeps it. Every pass the
	// engine makes over the page (style, layout, layers) is priced per mounted element, and a home
	// feed was 160 cards with about fifteen of them on screen. perf/framecost.py, Home, WebKitGTK
	// 2.52: a wheel scroll held the main thread at 65% with 40% of frames over 20 ms and hitches to
	// 220 ms; with seven cards a shelf, 40%, 18% and 74 ms.
	//
	// The first count is an estimate, because reading the rail's width at mount is the forced
	// layout that made Home take 870 ms to come back (see `measured`). The window is never
	// narrower than the rail, so this over-counts by about the sidebar's worth of cards.
	const REM = 16;
	function firstScreen() {
		if (mode === 'song') return others.length + 4; // at most three columns show, plus one
		if (community) return 5; // at most four show
		const pitch = (WIDTH[size] + (mode === 'playlist' ? 1 : 0) + 0.5) * REM;
		return Math.ceil(window.innerWidth / pitch) + 1;
	}
	// ponytail: grow-only. A rail someone scrolled to the end keeps all its cards until the page is
	// left; window both edges if a shelf ever holds hundreds.
	let shown = $state(untrack(firstScreen));

	function update() {
		if (!row) return;
		canLeft = row.scrollLeft > 4;
		canRight = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
		// Every slot that starts before the rail's right edge plus 320px (two cards, or a column of
		// songs), so a card is there before it scrolls in. From the slots' own positions: a song
		// shelf leads with cards narrower than its columns, so no single pitch counts them. The
		// arrow's glide and a wheel both come through here a frame at a time, which spreads the
		// mounting out.
		const edge = row.scrollLeft + row.clientWidth + 320;
		const slots = row.children;
		let need = shown;
		while (need < slots.length && (slots[need] as HTMLElement).offsetLeft < edge) need++;
		if (need > shown) shown = need;
	}

	// Smooth rAF exponential-damped Carousel slide for < / > paging (avoids jerky WebView2 native smooth scroll)
	const CAROUSEL_LAMBDA = 8.5;
	let carouselRaf = 0;
	let carouselTarget = 0;
	let carouselCurrent = 0;
	let carouselLastTime = 0;
	let carouselActive = false;

	function stopCarousel() {
		if (carouselRaf) {
			cancelAnimationFrame(carouselRaf);
			carouselRaf = 0;
		}
		if (carouselActive && row) {
			row.style.scrollSnapType = '';
		}
		carouselActive = false;
	}

	function stepCarousel(now: number) {
		carouselRaf = 0;
		if (!row) {
			carouselActive = false;
			return;
		}
		const dt = carouselLastTime
			? Math.min(0.05, Math.max(0.001, (now - carouselLastTime) / 1000))
			: 1 / 60;
		carouselLastTime = now;

		const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
		carouselTarget = Math.max(0, Math.min(maxScroll, carouselTarget));
		const diff = carouselTarget - carouselCurrent;

		if (Math.abs(diff) < 0.5) {
			row.scrollLeft = carouselTarget;
			carouselCurrent = carouselTarget;
			row.style.scrollSnapType = '';
			carouselActive = false;
			update();
			return;
		}

		carouselCurrent += diff * (1 - Math.exp(-CAROUSEL_LAMBDA * dt));
		row.scrollLeft = carouselCurrent;
		update();
		carouselRaf = requestAnimationFrame(stepCarousel);
	}

	function page(dir: 1 | -1) {
		if (!row) return;
		const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
		if (maxScroll <= 0) return;

		const padLeft = parseFloat(getComputedStyle(row).paddingLeft) || 0;
		const base = carouselActive ? carouselTarget : row.scrollLeft;
		const step = Math.round(row.clientWidth * 0.84);
		let nextTarget = Math.max(0, Math.min(maxScroll, base + dir * step));

		if (dir === 1 && nextTarget >= maxScroll - 24) {
			nextTarget = maxScroll;
		} else if (dir === -1 && nextTarget <= 24) {
			nextTarget = 0;
		} else {
			let best = nextTarget;
			let bestDist = Infinity;
			const slots = row.children;
			for (let i = 0; i < slots.length; i++) {
				const slotLeft = Math.max(0, Math.min(maxScroll, (slots[i] as HTMLElement).offsetLeft - padLeft));
				if (dir === 1 ? slotLeft <= base + 32 : slotLeft >= base - 32) continue;
				const d = Math.abs(slotLeft - nextTarget);
				if (d < bestDist) {
					bestDist = d;
					best = slotLeft;
				}
			}
			nextTarget = best;
		}

		if (document.documentElement.dataset.reduceMotion === 'true') {
			stopCarousel();
			row.scrollLeft = nextTarget;
			update();
			return;
		}

		row.style.scrollSnapType = 'none';
		carouselTarget = nextTarget;
		if (!carouselActive) {
			carouselCurrent = row.scrollLeft;
			carouselLastTime = performance.now();
			carouselActive = true;
			carouselRaf = requestAnimationFrame(stepCarousel);
		}
	}

	function onRailWheel(e: WheelEvent) {
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
			stopCarousel();
		}
	}

	onDestroy(stopCarousel);

	// The rail is measured when its size changes, which is also when it is first laid out and when
	// content-visibility brings a skipped shelf back, and never at mount: a mount-time read of
	// scrollWidth runs before content-visibility has skipped anything and makes WebKitGTK lay out
	// every shelf on the page synchronously (going back to Home spent ~640 of its ~870 ms there with
	// 8 shelves, perf/navprobe.py). A ResizeObserver reports after layout, so its reads are free, and
	// one observer serves every shelf on the page.
	let laidOut = false;
	const measured = (el: HTMLElement) => {
		rails.set(el, () => {
			laidOut = true;
			update();
		});
		railSizes.observe(el);
		return () => {
			railSizes.unobserve(el);
			rails.delete(el);
		};
	};
	// Content or card size changed under a rail that is already laid out: its own size did not, so
	// nothing above fires.
	$effect(() => {
		items;
		size;
		if (laidOut) update();
	});
	const headingIcon = $derived(icon ?? ICONS[mode]);
	const hasPaging = $derived(canLeft || canRight);
	const isVinylRow = $derived(
		!community && mode !== 'song' && items.some((i) => i.kind === 'playlist' || i.kind === 'album')
	);
</script>

<!-- Complete Liquid Glass section card: crisp primary/secondary depth, zero clipped shapes,
     zero header/button overlap, scrollbar-free paging via top-right Dual Glass Pill (< >). -->
<section
	class="shelf-glass-card relative overflow-visible rounded-3xl border border-white/60 bg-white/64 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] sm:p-6 dark:border-white/[0.1] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.06)]"
>
	{#if title || onMore || songs.length || hasPaging}
		<div class="relative z-20 mb-4 flex flex-wrap items-center justify-between gap-3">
			<!-- Left: Icon Badge + Clear Section Title -->
			<div class="flex min-w-0 flex-1 items-center gap-2.5">
				{#if headingIcon}
					{#key headingIcon}
						<span
							class="flex size-8 shrink-0 items-center justify-center rounded-xl border border-white/65 bg-white/65 text-primary shadow-xs dark:border-white/12 dark:bg-white/[0.07]"
						>
							<HugeiconsIcon icon={headingIcon} strokeWidth={2.15} class="h-4.5 w-4.5" />
						</span>
					{/key}
				{/if}
				{#if onMore && title}
					<button
						type="button"
						class="min-w-0 cursor-pointer text-left"
						onclick={onMore}
						title="{t('common.see_all')} {title}"
					>
						<h2 class="truncate py-0.5 font-heading text-lg font-bold leading-[1.3] tracking-tight text-[#111114] hover:underline sm:text-xl dark:text-white">
							{title}
						</h2>
					</button>
				{:else if title}
					<h2 class="min-w-0 truncate py-0.5 font-heading text-lg font-bold leading-[1.3] tracking-tight text-[#111114] sm:text-xl dark:text-white">
						{title}
					</h2>
				{/if}
			</div>

			<!-- Right: Cleanly Separated Controls ("Phát tất cả" + Dual Glass Pill < > + "Xem tất cả") -->
			<div class="flex shrink-0 items-center gap-2">
				{#if songs.length}
					<button
						type="button"
						onclick={playAll}
						class="ease-liquid flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/55 bg-primary/12 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-xs backdrop-blur-md transition-[transform,background-color] duration-300 hover:scale-[1.03] hover:bg-primary/20 active:scale-95 dark:border-primary/25 dark:bg-primary/15 dark:hover:bg-primary/25"
					>
						<HugeiconsIcon icon={Icons.play} class="h-3.5 w-3.5" />
						<span>{t('common.play_all')}</span>
					</button>
				{/if}

				{#if hasPaging}
					<div
						class="inline-flex shrink-0 items-center overflow-hidden rounded-full border border-white/65 bg-white/62 p-0.5 shadow-xs backdrop-blur-md dark:border-white/14 dark:bg-white/[0.07]"
						role="group"
						aria-label="Chuyển trang"
					>
						<button
							type="button"
							aria-label={t('a11y.scroll_left')}
							disabled={!canLeft}
							onclick={() => page(-1)}
							class="ease-liquid flex size-7 cursor-pointer items-center justify-center rounded-full text-[#111114] transition-[background-color,opacity,transform] duration-250 hover:bg-black/[0.07] active:scale-92 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent dark:text-white dark:hover:bg-white/[0.14]"
						>
							<HugeiconsIcon icon={Icons.chevronLeft} strokeWidth={2.15} class="h-3.5 w-3.5" />
						</button>
						<span aria-hidden="true" class="mx-0.5 h-3.5 w-px bg-black/[0.08] dark:bg-white/[0.12]"></span>
						<button
							type="button"
							aria-label={t('a11y.scroll_right')}
							disabled={!canRight}
							onclick={() => page(1)}
							class="ease-liquid flex size-7 cursor-pointer items-center justify-center rounded-full text-[#111114] transition-[background-color,opacity,transform] duration-250 hover:bg-black/[0.07] active:scale-92 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent dark:text-white dark:hover:bg-white/[0.14]"
						>
							<HugeiconsIcon icon={Icons.chevronRight} strokeWidth={2.15} class="h-3.5 w-3.5" />
						</button>
					</div>
				{/if}

				{#if onMore}
					<button
						type="button"
						class="flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
						onclick={onMore}
					>
						<span>{t('common.see_all')}</span>
						<HugeiconsIcon icon={Icons.chevronRight} strokeWidth={2.15} class="h-3.5 w-3.5" />
					</button>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Scrollbar-free horizontal rail with generous top/side/bottom breathing room for Vinyl Folder glows -->
	<div class="relative overflow-visible">
		<!-- svelte-ignore a11y_no_static_element_interactions -- handlers only stop automated carousel glide on manual interaction -->
		<div
			class="shelf-rail flex snap-x overflow-x-auto {isVinylRow
				? '-mx-5 -mb-6 -mt-12 px-6 pb-8 pt-18 scroll-pl-6 sm:-mx-6 sm:px-7 sm:scroll-pl-7'
				: 'pb-1 pt-0.5'} {mode === 'song' ? 'gap-0' : 'gap-3'}"
			bind:this={row}
			onscroll={update}
			onwheel={onRailWheel}
			onpointerdown={stopCarousel}
			ontouchstart={stopCarousel}
			{@attach measured}
		>
			{#if mode === 'song'}
				{#each others as item, i (item.id)}
					<div class="min-w-0 shrink-0 snap-start pr-4" style={cardWidth()}>
						{#if i < shown}<MediaCard {item} />{/if}
					</div>
				{/each}
				{#each columns as col, c (c)}
					<div class="min-w-0 shrink-0 snap-start {SONG_SLOT} pr-5">
						{#each others.length + c < shown ? col : [] as song, r (song.video_id + ':' + r)}
							<TrackRow
								{song}
								compact
								index={c * ROWS + r}
								active={playback.now?.videoId === song.video_id}
								onplay={() => play(c * ROWS + r)}
								onAdd={() => openAddToPlaylist(song)}
							/>
						{/each}
					</div>
				{/each}
			{:else}
				{#each items as item, i (item.id + ':' + i)}
					{@const own = community ? item.kind === 'playlist' : item.kind === mode}
					<div
						class="min-w-0 shrink-0 snap-start overflow-visible {own && community
							? 'basis-full sm:basis-[calc((100%-0.75rem)/2)] lg:basis-[calc((100%-2.25rem)/4)]'
							: ''}"
						style={own && community ? undefined : cardWidth(own && mode === 'playlist')}
					>
						{#if i >= shown}
							<!-- an empty slot: see `shown` -->
						{:else if !own}
							{#if item.kind === 'playlist' || item.kind === 'album'}
								<VinylFolderCard {item} paletteIndex={i} />
							{:else}
								<MediaCard {item} />
							{/if}
						{:else if community}
							<CommunityCard {item} />
						{:else if mode === 'artist'}
							<PortraitCard {item} />
						{:else if mode === 'playlist' || mode === 'album'}
							<VinylFolderCard {item} paletteIndex={i} />
						{:else}
							<MediaCard {item} />
						{/if}
					</div>
				{/each}
			{/if}
		</div>
	</div>
</section>

<style>
	.shelf-glass-card {
		isolation: isolate;
		backface-visibility: hidden;
		transform: translateZ(0);
	}
	.shelf-rail {
		scrollbar-width: none;
		-ms-overflow-style: none;
	}
	.shelf-rail::-webkit-scrollbar {
		display: none;
	}
</style>
