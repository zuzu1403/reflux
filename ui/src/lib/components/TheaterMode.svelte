<script lang="ts">
	// Theater mode: the window goes fullscreen and the app is replaced by a stage. The stage holds
	// the picture (the cover, or the music video) and the words, nothing else; every control lives
	// in the dock along the bottom, and the dock, the top strip and the pointer fade out after a few
	// still seconds while the music plays. Beside the picture, the lyrics, the queue, or both (#297).
	// Neither is the spotlight, the picture alone in the middle of the screen.
	// Mounted by +layout behind `ui.theaterOpen`, so mounting is what turns fullscreen on and
	// unmounting is what turns it back off. That keeps the flag the only switch: nothing else has
	// to remember to undo the window state.
	//
	// PERFORMANCE, read before adding anything pretty. WebKitGTK re-runs a filter for the *damaged*
	// region on every repaint, and the region here holds lyrics that repaint every frame (the
	// karaoke sweep). Everything below has already been measured against that once, so the bans are
	// the design, not a preference:
	//   - no `filter` / `backdrop-filter` on anything full-screen (the cover wash is baked into a
	//     small canvas once per track instead, see `artroom.svelte.ts`, and upscaled, which is free);
	//   - no `mask-image` on the lyrics scroller (buffers the whole thing offscreen per frame);
	//   - no large-radius `box-shadow` over the backdrop (re-blurred on every repaint under it);
	//   - nothing full-screen animates. A moving viewport-sized layer damages the whole viewport
	//     every frame and drags every other repaint with it.
	// Depth comes from radial gradients, which are painted fills and cost nothing.
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { beforeNavigate, goto } from '$app/navigation';
	import { fade, fly, scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { CharacterPhoneticIcon, TextFontIcon, TranslateIcon } from '@hugeicons/core-free-icons';
	import { Icons } from '$lib/icons';
	import LogoMark from './LogoMark.svelte';
	import * as api from '$lib/api';
	import * as Popover from '$lib/components/ui/popover';
	import {
		closeTheaterMode,
		commitVolume,
		cycleRepeat,
		dragVolume,
		openAddToPlaylist,
		playback,
		prefs,
		SKIP_SECS,
		skipBy,
		skipNextTrack,
		skipPrevTrack,
		toggleMute,
		toggleNowPlayingRating,
		togglePlayPause,
		ui,
		wheelVolume
	} from '$lib/player.svelte';
	import {
		canSwitch,
		cinema as cinemaOn,
		claimVideo,
		parkVideo,
		pickVersion,
		setHole,
		showVideo,
		video,
		videoSide
	} from '$lib/video.svelte';
	import { artRoom } from '$lib/artroom.svelte';
	import { appearance, setAppearance } from '$lib/theme.svelte';
	import { isMissingThumb, thumb } from '$lib/thumb';
	import { currentLocale, t } from '$lib/i18n.svelte';
	import LiveBadge from './LiveBadge.svelte';
	import { keyOf, typing } from '$lib/shortcuts';
	import ArtistLine from './ArtistLine.svelte';
	import LyricsView, {
		LYRICS_SIZES,
		lyricsSize,
		nudgeLyricsSize,
		prefs as lyricsPrefs,
		toggle as toggleLyricsPref
	} from './LyricsView.svelte';
	import QueueList from './QueueList.svelte';
	import SpeedPicker from './SpeedPicker.svelte';
	import TrackMenu from './TrackMenu.svelte';
	import Ambient from './Ambient.svelte';
	import TheaterClock from './TheaterClock.svelte';

	const close = () => closeTheaterMode();

	// Clicking an artist goes to their page, and a fullscreen view over it would just hide it. Same
	// rule the now-playing view and the expanded lyrics panel use: navigating anywhere closes this.
	beforeNavigate(close);

	// Fullscreen goes through Rust, not `getCurrentWindow().setFullscreen`: on Windows the window
	// has to be un-maximized first and its frame recalculated after, in that order and on the main
	// thread, or it lands under the taskbar with a border around it (#139). Rust also puts the
	// maximized state back when theater closes.
	onMount(() => {
		api.theaterFullscreen(true).catch((e) => console.error('theater fullscreen failed', e));
		return () => {
			api.theaterFullscreen(false).catch(() => {});
			// Cinema is per opening, not a setting: theater always starts in its normal layout.
			video.cinema = false;
		};
	});

	// Calm: after a few still seconds the dock, the top strip and the pointer fade out and the stage
	// is all that is left, the way every full-screen player does it. Not while paused (a paused
	// screen with no controls on it reads as frozen) and not while the pointer rests on the dock.
	// Any movement or key brings it all back; Esc works whether the chrome is on screen or not.
	let idle = $state(false);
	let overDock = $state(false);
	let idleTimer: ReturnType<typeof setTimeout>;
	function wake() {
		idle = false;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => (idle = true), 3500);
	}
	// Only a pointer that went somewhere wakes it. WebKit sends a pointermove of its own when content
	// scrolls under a still pointer, so every lyrics line brought the dock and the pointer back (#573).
	let lastX = NaN;
	let lastY = NaN;
	function onPointerMove(e: PointerEvent) {
		if (e.screenX === lastX && e.screenY === lastY) return;
		lastX = e.screenX;
		lastY = e.screenY;
		wake();
	}
	onMount(() => {
		wake();
		return () => clearTimeout(idleTimer);
	});
	const calm = $derived(idle && !playback.paused && !overDock);
	// Cinema: the picture fills the screen, the title, lyrics and queue step aside and the header
	// and dock float over it.
	const cinema = $derived(cinemaOn());
	// Over a video the ink has to be light whatever the theme: the scrims under the header and the
	// dock are black. Only the neutrals change, so the accent (custom, artwork or the theme's own)
	// stays what it is everywhere else. `.dark` would reset it to the default palette's.
	const CINEMA_INK =
		'[--foreground:oklch(0.985_0_0)] [--muted-foreground:oklch(0.985_0_0/0.8)] [--background:oklch(0.145_0_0)] [--muted:oklch(1_0_0/0.3)]';
	function toggleCinema() {
		video.cinema = !video.cinema;
		wake();
	}

	// The dock floats over the bottom of the stage. Once it has faded out, the lyrics and the queue
	// grow down into its room until they end as far from the bottom edge as they start from the top
	// (the header's height), instead of stopping over an empty band (#468). Not to the edge: that cut
	// lines in half against the progress line. The picture keeps its size. Growing the columns at
	// the bottom moves nothing already on screen, it only shows more of them. Waits out the dock's
	// fade so the two never overlap, and gives the room back the moment the dock comes back.
	let dockH = $state(0);
	let roomFree = $state(false);
	$effect(() => {
		if (!calm) {
			roomFree = false;
			return;
		}
		const timer = setTimeout(() => (roomFree = true), 500);
		return () => clearTimeout(timer);
	});

	function onKey(e: KeyboardEvent) {
		wake();
		// A dialog or menu open over this one (the palette, the shortcut sheet, a track menu) already
		// took the key: bits-ui listens on the document and preventDefaults it, and its Escape should
		// only close itself, not the view underneath.
		if (e.defaultPrevented) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			close();
		}
		// F toggles cinema. keyOf reads the physical key for non-Latin layouts, like the app-wide
		// shortcuts do.
		if (
			keyOf(e) === 'f' &&
			!e.ctrlKey &&
			!e.metaKey &&
			!e.altKey &&
			!e.repeat &&
			showVideo() &&
			!typing(e.target)
		) {
			e.preventDefault();
			toggleCinema();
		}
	}

	// Same stepped-down artwork as the now-playing view: Google's CDN doesn't serve every rewritten
	// size for every image, and at this size a broken glyph is the whole screen.
	let attempt = $state(0);
	$effect(() => {
		playback.now?.thumbnail; // re-arm on every track change
		attempt = 0;
	});
	const srcs = $derived([720, 400, 120].map((px) => thumb(playback.now?.thumbnail, px)));
	const src = $derived(srcs[attempt]);

	// The cover's colour and its baked wash (`artroom.svelte.ts`, shared with the player view).
	const room = artRoom();

	const fmt = (secs: number) => {
		if (!secs || secs < 0) return '0:00';
		const s = Math.floor(secs);
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const mm = h ? String(m).padStart(2, '0') : `${m}`;
		return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
	};

	// Seek, same hold-while-dragging trick as the player bar: incoming mpv ticks must not yank the
	// thumb back out from under the pointer.
	let seekDrag = $state<number | null>(null);
	// Display playback seconds at the selected tempo; mpv seeks still take track seconds.
	const shownPosition = $derived((seekDrag ?? playback.position) / playback.speed);
	const shownDuration = $derived(playback.duration / playback.speed);
	const pct = $derived(shownDuration ? (shownPosition / shownDuration) * 100 : 0);

	const shuffleOn = $derived(playback.queue.shuffle ?? false);
	const repeat = $derived(playback.queue.repeat ?? 'off');
	// Same podcast transport as the player bar (#500): speed for shuffle, 15-second skips round play.
	const episode = $derived(!!playback.now?.isEpisode);
	const local = $derived(!!playback.now && api.isLocalId(playback.now.videoId));
	// The queue row for what's playing: it carries the album link and what the ⋮ menu needs, which
	// the now-playing event does not. Matched on videoId so a mid-advance mismatch can't point
	// either at the previous song.
	const currentSong = $derived.by(() => {
		const cur = playback.queue.items[playback.queue.currentIndex];
		return cur?.video_id === playback.now?.videoId ? cur : null;
	});
	const album = $derived(playback.now?.album ?? currentSong?.album);
	const albumId = $derived(!local ? currentSong?.album_id : undefined);

	// Lyrics and queue, each a sticky switch (lyrics on by default). Below lg there is no room for
	// either beside a picture this size, so the spotlight is all there is and the switches hide.
	// Both fit only from 90rem: below that the lyrics column would be ~20 characters wide at this
	// size, so the two share one column and turning one on turns the other off. A pair saved on a
	// wider screen shows the queue here, the one that had to be asked for.
	const wide = new MediaQuery('(min-width: 64rem)');
	const roomy = new MediaQuery('(min-width: 90rem)');
	// A short screen (768 and 800px laptops) gets a slimmer dock and top strip: at full size the
	// two took a third of the height away from the picture and the lyrics (#469).
	const short = new MediaQuery('(max-height: 50rem)');
	const headerH = $derived(short.current ? '4rem' : '5rem');
	const queueShown = $derived(wide.current && appearance.theaterQueue);
	const lyricsShown = $derived(
		wide.current && appearance.theaterLyrics && (!queueShown || roomy.current)
	);
	// A song with nothing to read (no lyrics found, or instrumental) gets the spotlight instead of a
	// half-screen column with one line at its top. The lyrics stay mounted, hidden, to fetch the next
	// song's, and the layout moves only once a fetch has answered, never for the loading in between.
	// Forgotten while no lyrics are mounted to keep it current.
	let noLyrics = $state(false);
	$effect(() => {
		if (!lyricsShown) noLyrics = false;
	});
	const lyricsColumn = $derived(lyricsShown && !noLyrics);
	// The column rises in when it appears, as the queue does with `in:fly`, and again each time a
	// song with lyrics follows one without, which `in:` can't do for a column that was only hidden.
	// Transform and opacity only (tw-animate's `animate-in` also animates `filter`).
	let lyricsCol: HTMLElement | undefined = $state();
	$effect(() => {
		if (lyricsColumn && lyricsCol)
			lyricsCol.animate([{ opacity: 0, transform: 'translateY(24px)' }, {}], {
				duration: 400,
				easing: 'cubic-bezier(0.33, 1, 0.68, 1)' // cubicOut
			});
	});
	const both = $derived(lyricsColumn && queueShown);
	/** A column beside the picture: it moves over to the left and its title gets smaller. */
	const columns = $derived(lyricsColumn || queueShown);
	function toggleLyrics() {
		const on = !lyricsShown;
		setAppearance({ theaterLyrics: on, ...(on && !roomy.current && { theaterQueue: false }) });
	}
	function toggleQueue() {
		const on = !queueShown;
		setAppearance({ theaterQueue: on, ...(on && !roomy.current && { theaterLyrics: false }) });
	}

	let lyricsCanRomanize = $state(false);
	let lyricsCanTranslate = $state(false);
	let lyricsCanResize = $state(false);
	const lyricsSizeLabel = $derived(
		new Intl.NumberFormat(currentLocale.id, { style: 'percent' }).format(lyricsSize.value)
	);
	const lyricsSizeChanged = $derived(lyricsSize.value !== 1);

	// Header left textwidth on theater mode
	let headerTextEl = $state<HTMLElement | null>(null);
	let headerTextWidth = $state(0);

	$effect(() => {
		if (!headerTextEl || !appearance.theaterClock) {
			headerTextWidth = 0;
			return;
		}
		const ro = new ResizeObserver((entries) => {
			for (const entry of entries) {
				headerTextWidth = entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width;
			}
		});
		ro.observe(headerTextEl);
		return () => ro.disconnect();
	});

	// The picture's side. A square spends whichever is smaller of its column's width and the height
	// the title block leaves; a video spends that height at 16:9 instead. The spotlight is bigger
	// and its title is set larger, so it budgets more for it.
	// ponytail: 8rem / 6.5rem are the title blocks at their largest, measured, not computed. Raise
	// them if the block under the picture grows.
	// A title too long for one line gets a second instead of an ellipsis (the "feat." credits are
	// what the ellipsis used to eat), and only then does the picture give up a line's height for it:
	// 2.25rem / 3rem at leading 1.15. Measured at one line (does it overflow?) or at two (did it
	// wrap?), so the answer can't flip back and forth: the room it takes only narrows the line.
	let titleEl: HTMLElement | undefined = $state();
	let twoLines = $state(false);
	$effect(() => {
		const el = titleEl;
		if (!el) return;
		const ro = new ResizeObserver(() => {
			twoLines = twoLines
				? el.scrollHeight > parseFloat(getComputedStyle(el).lineHeight) * 1.5
				: el.scrollWidth > el.clientWidth + 1;
		});
		ro.observe(el);
		return () => ro.disconnect();
	});
	const titleRoom = $derived(
		`${columns ? 6.5 : 8}rem - ${twoLines ? (columns ? 2.6 : 3.5) : 0}rem`
	);
	const side = $derived(
		columns
			? showVideo()
				? `min(100cqw, (100cqh - ${titleRoom}) * 16 / 9)`
				: `min(100cqw, 100cqh - ${titleRoom}, 34rem)`
			: showVideo()
				? `min(100cqw, (100cqh - ${titleRoom}) * 16 / 9, 96rem)`
				: `min(100cqw, 100cqh - ${titleRoom}, 44rem)`
	);

	// Clicking the picture toggles playback and flashes the action just taken over it. Read `paused`
	// before the toggle: the event that flips it is a round trip away.
	let flash: 'play' | 'pause' | null = $state(null);
	let flashTimer: ReturnType<typeof setTimeout>;
	function toggle() {
		flash = playback.paused ? 'play' : 'pause';
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => (flash = null), 220);
		api.togglePause();
	}

	// Scrolling the picture is the volume, as in Now Playing. Only the picture: on the whole view,
	// scrolling the lyrics or the empty backdrop changed the volume too (#344). It wakes the dock,
	// whose slider then shows the level.
	function onArtWheel(e: WheelEvent) {
		wheelVolume(e);
		wake();
	}

	let justLiked = $state(false);
	function toggleLike() {
		if (playback.rating !== 'like') justLiked = true;
		toggleNowPlayingRating();
	}

	// The last seconds of a track say what comes after it, in a corner, so a screen nobody is
	// touching still answers "what's next". Not with the queue on screen, which already says it,
	// and not on repeat-one, where nothing does come next.
	const next = $derived.by(() => {
		if (repeat === 'one') return null;
		const { items, currentIndex } = playback.queue;
		return items[currentIndex + 1] ?? (repeat === 'all' ? items[0] : null);
	});
	const upNext = $derived(
		!queueShown &&
			playback.duration > 30 &&
			playback.duration - playback.position <= 15
			? next
			: null
	);

	/** The picture's box, for the ambient light to glow around. */
	let picBox = $state<HTMLElement | null>(null);

	// Linux and Windows: mpv draws the music video under the page and the box below is a hole it
	// shows through (see `setHole` and the player view, which does the same). Not while the view
	// fades in: +layout hides the app under theater once there is a hole, and doing that while the
	// fade still shows the app through would flash the desktop. Taken away when the fade out starts,
	// for the same reason, and only by this view: by the time this is destroyed the player view
	// underneath may already hold the hole again.
	let view: HTMLElement;
	let settled = $state(false);
	let released = false;
	let holding = false;
	$effect(() => {
		// Mounted without a fade (none is coming), so no introend either.
		const frame = requestAnimationFrame(() => {
			if (!view.getAnimations().length) settled = true;
		});
		return () => cancelAnimationFrame(frame);
	});
	function leave() {
		released = true;
		if (holding) setHole(null);
	}
	function holeFor(el: HTMLElement) {
		if (!settled) return;
		holding = true;
		const measure = () => {
			if (released) return;
			if (document.hidden) return setHole(null);
			const r = el.getBoundingClientRect();
			setHole({ x: r.left, y: r.top, w: r.width, h: r.height });
		};
		// The box, the window (fullscreen lands after mount), and the picture's column, whose size
		// changes with every switch of the side column and is what moves the box without resizing it.
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		ro.observe(document.documentElement);
		const col = el.closest('[data-theater-pic]');
		if (col) ro.observe(col);
		document.addEventListener('visibilitychange', measure);
		return () => {
			ro.disconnect();
			document.removeEventListener('visibilitychange', measure);
			holding = false;
			if (!released) setHole(null);
		};
	}
</script>

<svelte:window onkeydown={onKey} onpointermove={onPointerMove} />

<!-- Above the whole app including the titlebar (the chrome tops out at z-20): fullscreen means
     fullscreen. Below the dialogs and menus (z-50 and up) and the toast/update banners (z-100),
     which have to stay reachable from in here: Ctrl+K opened the palette behind this view.
     Transparent while mpv's picture shows through it; `inert:` is the fade out, when Svelte stops
     updating classes here and the background has to come back on its own.
     Calm hides the pointer on everything inside, not just here: a `cursor-pointer` child (a lyrics
     line, the cover, cinema's play/pause) overrides an inherited `cursor-none` (#573). -->
<section
	bind:this={view}
	transition:fade={{ duration: 220 }}
	onintroend={() => (settled = true)}
	onoutrostart={leave}
	class="fixed inset-0 z-40 flex flex-col overflow-hidden text-foreground inert:bg-background {video.hole
		? ''
		: cinema
			? 'bg-black'
			: 'bg-background'} {cinema ? CINEMA_INK : ''} {calm ? 'cursor-none [&_*]:cursor-none' : ''}"
>
	{#if showVideo()}
		<!-- The video lights the room itself (Settings > Video > ambient light), and nothing else
		     does: on Linux every layer here would paint over mpv's picture. -->
		{#if prefs.ambient && picBox && !cinema}<Ambient box={picBox} />{/if}
	{:else}
		<!-- === Backdrop, three layers, none of which repaint with the content over them ===
		     1. the cover, pre-blurred into a small bitmap once per track and upscaled. No live
		        filter. Behind the artwork-background setting, so it is still a one-click ablation.
		        Stretched to the window (`100% 100%`) rather than cropped: at this blur nobody can see
		        the square has been stretched, and `cover` would throw away its top and bottom.
		        A new track's wash crossfades with the last one's: an entrance alone dropped the old
		        one at once and dipped the room to the bare background on every song. -->
		{#if appearance.artworkBackground && room.wash}
			{#key room.wash}
				<div
					transition:fade={{ duration: 700 }}
					style="background-image:url({room.wash});background-size:100% 100%;{room.washVars}"
					class="pointer-events-none absolute inset-0 opacity-[min(0.5,var(--wash-light))] dark:opacity-[min(0.6,var(--wash-dark))]"
				></div>
			{/key}
		{/if}
		<!-- 2. the room light: soft blobs off the cover's own colour. Painted fills and STATIC: an
		        earlier version drifted this on a keyframe, and a full-viewport element moving every
		        frame damages the whole screen every frame. -->
		<div class="pointer-events-none absolute -inset-[15%]" style="background-image:{room.mesh}"></div>
		<!-- 3. the vignette, centred on the picture, and the floor under the dock: the two things that
		        keep text legible over whatever the cover happened to be. -->
		<div
			class="pointer-events-none absolute inset-0"
			style="background-image:radial-gradient(110% 90% at {columns
				? '28%'
				: '50%'} 42%, transparent 25%, var(--background) 100%)"
		></div>
		<div
			class="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-background to-transparent"
		></div>
	{/if}

	<!-- === Top strip: frosted glass source pill + circular frosted close button === -->
	<header
		class="{cinema
			? 'absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 via-black/28 to-transparent'
			: 'relative z-10'} flex shrink-0 items-center justify-between gap-6 px-8 transition-opacity duration-500 xl:px-14 {calm
			? 'opacity-0'
			: ''}"
		style="height:{headerH}"
	>
		<div
			bind:this={headerTextEl}
			class="min-w-0 {appearance.theaterClock ? 'w-fit max-w-[34vw]' : 'max-w-[50vw]'}"
		>
			{#if !queueShown}
				<div
					class="inline-flex max-w-full items-center gap-2.5 rounded-full border px-4 py-2 backdrop-blur-xl transition-colors {cinema
						? 'border-white/18 bg-black/52 text-white shadow-[0_10px_28px_rgba(0,0,0,0.45)]'
						: 'border-white/70 bg-white/68 text-[#111114] shadow-[0_8px_24px_rgba(15,15,24,0.08),inset_0_1px_0_rgba(255,255,255,0.86)] dark:border-white/14 dark:bg-[#141522]/68 dark:text-white dark:shadow-[0_10px_28px_rgba(0,0,0,0.48)]'}"
				>
					<span
						aria-hidden="true"
						class="size-2 shrink-0 rounded-full bg-primary shadow-[0_0_8px_var(--primary)]"
					></span>
					<span
						class="shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] {cinema
							? 'text-white/75'
							: 'text-foreground/65'}"
					>
						{playback.queue.sourceName ? `${t('player.playing_from')}:` : t('player.now_playing')}
					</span>
					{#if playback.queue.sourceName}
						<span class="min-w-0 truncate text-sm font-semibold">{playback.queue.sourceName}</span>
					{/if}
				</div>
			{/if}
		</div>
		<button
			type="button"
			onclick={close}
			class="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border backdrop-blur-xl transition-[transform,background-color,border-color,color] duration-200 ease-[var(--ease-liquid)] hover:scale-105 active:scale-95 {cinema
				? 'border-white/18 bg-black/52 text-white hover:bg-black/72'
				: 'border-white/70 bg-white/68 text-[#111114] shadow-[0_8px_24px_rgba(15,15,24,0.08),inset_0_1px_0_rgba(255,255,255,0.86)] hover:bg-white/90 dark:border-white/14 dark:bg-[#141522]/68 dark:text-white dark:hover:bg-[#1d1e30]/86'}"
			title="{t('player.exit_theater')} (Esc)"
			aria-label={t('player.exit_theater')}
		>
			<HugeiconsIcon icon={Icons.close} strokeWidth={2.2} class="size-4.5" />
		</button>
	</header>

	{#if appearance.theaterClock}
		<TheaterClock
			height={headerH}
			{calm}
			hasHeaderText={!queueShown}
			textWidth={headerTextWidth}
		/>
	{/if}

	<!-- === The stage. The picture and what's playing, and beside it at most one column. ===
	     A stacking context of its own (z-10), so the light behind the picture (-z-10) stays above the
	     backdrop instead of sinking under it. -->
	{#if !cinema}
		<div
			class="relative z-10 mx-auto flex min-h-0 w-full max-w-[110rem] flex-1 gap-10 px-8 xl:px-14 {both
				? 'xl:gap-12'
				: 'xl:gap-20'}"
		>
			<!-- A size container, so the picture is sized against the space actually left for it
			     (cqw/cqh) instead of guessing at the window. -->
			<div
				class="flex min-w-0 flex-1 items-center justify-center [container-type:size]"
				style="padding-bottom:{dockH}px"
				data-theater-pic
			>
				<div style="--side:{side};width:var(--side)">
					<!-- svelte-ignore a11y_no_static_element_interactions -- wheel is the volume gesture -->
					<div bind:this={picBox} class="relative" onwheel={onArtWheel}>
						{#if !showVideo()}
							<!-- The light the cover sits in: bigger than it and behind it, so it reads as a
							     spill, where a shadow this size would be re-blurred on every repaint. -->
							<div
								class="pointer-events-none absolute -inset-[18%] -z-10 opacity-80"
								style="background-image:{room.glow}"
							></div>
						{/if}
						<button
							type="button"
							onclick={toggle}
							aria-label={t('a11y.play_pause')}
							class="relative block w-full cursor-pointer"
						>
							{#if flash}
								<!-- Transform and opacity only: no backdrop-blur on the plate. -->
								<div
									in:scale={{ start: 0.7, duration: 150, easing: cubicOut }}
									out:scale={{ start: 1.3, duration: 320, easing: cubicOut }}
									class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
								>
									<div class="rounded-full border border-white/25 bg-black/55 p-4 text-white backdrop-blur-xl">
										<HugeiconsIcon
											icon={flash === 'play' ? Icons.play : Icons.pause}
											class="h-8 w-8"
										/>
									</div>
								</div>
							{/if}
							<!-- The music video. VideoSurface owns the element (or mpv draws it, on Linux and
							     Windows) and this borrows it while theater is up, the same way the player
							     view does; the player view hands it over and takes it back. -->
							{#if prefs.nativeVideo}
								{#if showVideo()}
									<div
										class="aspect-video w-full rounded-3xl inert:bg-black {video.hole ? '' : 'bg-black'}"
										{@attach holeFor}
									></div>
								{/if}
							{:else}
								<div
									class="contents"
									{@attach (box: HTMLElement) => {
										claimVideo(box);
										return () => parkVideo(box);
									}}
								></div>
							{/if}
							{#if !showVideo()}
								<!-- A new track's cover settles in from a little smaller: the one motion on
								     the stage, and it says the song changed. -->
								{#key playback.now?.videoId}
									<div in:scale={{ start: 0.94, duration: 420, easing: cubicOut }} class="relative">
										{#if src && attempt < srcs.length}
											<!-- The 120 underneath is the one the player bar already has, so it
											     paints on the frame the track changes (#77). -->
											<img
												{src}
												alt=""
												onerror={() => attempt++}
												onload={(e) => isMissingThumb(e) && attempt++}
												style={srcs[2] ? `background-image:url(${srcs[2]})` : undefined}
												class="aspect-square w-full rounded-3xl bg-cover object-cover shadow-[0_24px_60px_-14px_rgba(15,15,24,0.34)] dark:shadow-[0_28px_72px_-12px_rgba(0,0,0,0.68)]"
											/>
										{:else}
											<div
												class="flex aspect-square w-full items-center justify-center rounded-3xl bg-muted text-muted-foreground/25 shadow-[0_24px_60px_-14px_rgba(15,15,24,0.22)]"
											>
												<LogoMark class="size-3/5" />
											</div>
										{/if}
										<!-- A crisp inner glass rim round the cover artwork -->
										<div
											class="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-inset ring-white/50 dark:ring-white/15"
										></div>
									</div>
								{/key}
							{/if}
						</button>
					</div>

					<!-- What's playing. The title scales with the picture so it reads as part of it, set
					     big enough to read from across the room. Rises in with each new track. -->
					{#key playback.now?.videoId}
						<div
							in:fly={{ y: 10, duration: 420, easing: cubicOut }}
							class={columns ? 'mt-6' : 'mt-8 text-center'}
						>
							<h1
								bind:this={titleEl}
								class="font-heading py-0.5 leading-[1.2] font-bold tracking-tight text-foreground {twoLines
									? 'line-clamp-2 [overflow-wrap:anywhere]'
									: 'truncate'}"
								style="font-size:clamp(1.5rem, var(--side) * {columns ? 0.065 : 0.07}, {columns
									? '2.25rem'
									: '3rem'})"
								title={playback.now?.title}
							>
								{playback.now?.title ?? t('player.not_playing')}
							</h1>
							<p
								class="mt-1.5 flex min-w-0 items-baseline gap-2 {columns
									? 'text-base'
									: 'justify-center text-lg'}"
							>
								<ArtistLine
									runs={playback.now?.artistRuns}
									text={playback.now?.artists ?? ''}
									class="font-medium text-foreground/80"
								/>
								{#if album}
									<span class="shrink-0 text-foreground/45" aria-hidden="true">·</span>
									<!-- There is no page per song, so the album is where "more about this" goes. -->
									{#if albumId}
										<button
											type="button"
											onclick={() => goto(`/album/${encodeURIComponent(albumId)}`)}
											class="min-w-0 cursor-pointer truncate text-foreground/68 transition-colors hover:text-foreground hover:underline"
										>
											{album}
										</button>
									{:else}
										<span class="min-w-0 truncate text-foreground/68">{album}</span>
									{/if}
								{/if}
							</p>
						</div>
					{/key}
				</div>
			</div>

			<!-- === Lyrics, straight on the backdrop with Reflux LyricsView style + smooth rAF scroll & edge fade === -->
			{#if lyricsShown}
				<div
					bind:this={lyricsCol}
					class="min-h-0 min-w-0 flex-[1.2] flex-col overflow-hidden 2xl:[&_[data-line]]:text-[2.25em] [&_*]:[scrollbar-width:none] [&_*::-webkit-scrollbar]:hidden {noLyrics
						? 'hidden'
						: 'flex'}"
					style="padding-bottom:{roomFree ? headerH : `${dockH}px`}"
				>
					<LyricsView
						expanded
						theater
						hideFooter
						bind:missing={noLyrics}
						bind:canRomanize={lyricsCanRomanize}
						bind:canTranslate={lyricsCanTranslate}
						bind:canResize={lyricsCanResize}
					/>
				</div>
			{/if}
			<!-- === The queue, on the backdrop like the lyrics and for the same reason. === -->
			{#if queueShown}
				<div
					in:fly={{ y: 24, duration: 400, easing: cubicOut }}
					class="relative z-0 flex min-h-0 shrink-0 flex-col overflow-hidden {both
						? 'w-[22rem]'
						: 'w-[28rem] xl:w-[34rem]'}"
					style="padding-bottom:{roomFree ? headerH : `${dockH}px`}"
				>
					<QueueList />
				</div>
			{/if}

			<!-- What comes next, in the last seconds of a track. Stays up through calm. -->
			{#if upNext}
				<button
					type="button"
					transition:fly={{ x: 24, duration: 350, easing: cubicOut }}
					onclick={() => skipNextTrack()}
					style="bottom:{dockH + 8}px"
					class="absolute right-8 z-20 flex w-80 cursor-pointer items-center gap-3 rounded-2xl border border-white/70 bg-white/78 p-2.5 pr-4 text-left shadow-[0_14px_34px_-12px_rgba(15,15,24,0.2)] backdrop-blur-2xl transition-colors hover:bg-white/92 xl:right-14 dark:border-white/14 dark:bg-[#141522]/80 dark:hover:bg-[#1c1d2e]/90"
					aria-label="{t('player.up_next')}: {upNext.title}"
				>
					{#if upNext.thumbnail}
						<img
							src={thumb(upNext.thumbnail, 120)}
							alt=""
							class="size-12 shrink-0 rounded-xl bg-muted object-cover"
						/>
					{/if}
					<div class="min-w-0">
						<p class="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">
							{t('player.up_next')}
						</p>
						<p class="truncate text-sm font-semibold">{upNext.title}</p>
						<p class="truncate text-xs text-muted-foreground">{upNext.artists}</p>
					</div>
				</button>
			{/if}
		</div>
	{:else}
		<!--
			Cinema. This wrapper has to stay transparent while mpv draws under the page
			(video.hole), or its black would hide the picture.
		-->
		<!-- svelte-ignore a11y_no_static_element_interactions -- wheel is the volume gesture -->
		<div class="absolute inset-0 z-0 {video.hole ? '' : 'bg-black'}" onwheel={onArtWheel}>
			<button
				type="button"
				onclick={toggle}
				class="block h-full w-full cursor-pointer"
				aria-label={t('a11y.play_pause')}
			>
				{#if prefs.nativeVideo}
					<div class="h-full w-full inert:bg-black {video.hole ? '' : 'bg-black'}" {@attach holeFor}></div>
				{:else}
					<div
						class="contents"
						{@attach (box: HTMLElement) => {
							claimVideo(box);
							return () => parkVideo(box);
						}}
					></div>
				{/if}
			</button>
		</div>
	{/if}

	<!-- === Reflux Floating Glass Dock === -->
	{#if cinema}
		<div
			class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-56 bg-gradient-to-t from-black/80 via-black/42 to-transparent transition-opacity duration-500 {calm
				? 'opacity-0'
				: ''}"
		></div>
	{/if}
	<div
		bind:clientHeight={dockH}
		class="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-6 pt-2 transition-opacity duration-500 xl:px-12 {short.current
			? 'pb-4'
			: 'pb-6'} {calm ? 'opacity-0' : ''}"
	>
		<div
			role="group"
			onpointerenter={() => (overDock = true)}
			onpointerleave={() => (overDock = false)}
			class="pointer-events-auto w-full max-w-5xl rounded-3xl border backdrop-blur-2xl transition-colors {short.current
				? 'px-5 py-3'
				: 'px-6 py-4'} {cinema
				? 'border-white/18 bg-black/58 text-white shadow-[0_24px_60px_-14px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.14)]'
				: 'border-white/75 bg-white/74 shadow-[0_20px_54px_-16px_rgba(15,15,24,0.2),inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/14 dark:bg-[#11121e]/74 dark:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.1)]'}"
		>
			<!-- Row 1: High-Contrast Liquid Progress Slider -->
			{#if playback.now?.live}
				<div class="flex h-4 items-center justify-center">
					<LiveBadge onArt={cinema} />
				</div>
			{:else}
				<div
					class="flex items-center gap-3.5 text-xs font-semibold tabular-nums {cinema
						? 'text-white/85'
						: 'text-foreground/75'}"
				>
					<span class="min-w-[5ch] text-right">{fmt(shownPosition)}</span>
					<input
						type="range"
						class="range theater-dock-range min-w-0 flex-1 {cinema ? 'on-art' : ''}"
						style="--pct:{pct}%"
						min="0"
						max={shownDuration || 0}
						value={shownPosition}
						oninput={(e) => (seekDrag = Number(e.currentTarget.value) * playback.speed)}
						onchange={(e) => {
							const v = Number(e.currentTarget.value) * playback.speed;
							playback.position = v;
							seekDrag = null;
							api.seek(v);
						}}
						aria-label={t('player.seek')}
					/>
					<span class="min-w-[5ch]">{fmt(shownDuration)}</span>
				</div>
			{/if}

			<!-- Row 2: 3-Zone Frosted Transport, Stage/Lyrics Controls & Volume -->
			<div
				class="grid grid-cols-[1fr_auto_1fr] items-center gap-4 {short.current ? 'mt-2' : 'mt-3'}"
			>
				<!-- Left: Heart, Menu & Song/Video Switch -->
				<div class="flex min-w-0 items-center gap-1">
					{#if playback.now && !local}
						<button
							type="button"
							onclick={toggleLike}
							class="flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-foreground/10 hover:text-foreground"
							aria-label={t('common.like')}
							aria-pressed={playback.rating === 'like'}
						>
							<span
								class="inline-flex"
								class:animate-heart-pop={justLiked}
								onanimationend={() => (justLiked = false)}
							>
								<HugeiconsIcon
									icon={Icons.heart}
									strokeWidth={2.15}
									class="size-[19px] {playback.rating === 'like' ? 'text-primary [&_path]:fill-current' : ''}"
								/>
							</span>
						</button>
					{/if}
					{#if currentSong}
						<TrackMenu
							song={currentSong}
							linksOnly
							playlistId={playback.queue.sourceId}
							queueIndex={playback.queue.currentIndex}
							onAdd={() => openAddToPlaylist(currentSong!)}
							triggerClass="flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-foreground/10 hover:text-foreground"
						/>
					{/if}
					{#if canSwitch()}
						<div class="ml-1.5 flex rounded-full border border-foreground/10 bg-foreground/[0.06] p-1" role="group">
							{@render mode(false, t('player.song'))}
							{@render mode(true, t('player.video'))}
						</div>
					{/if}
				</div>

				<!-- Center: Transport Controls with Theme-Accented Elevated Glass Play/Pause -->
				<div class="flex items-center gap-1.5 xl:gap-2.5">
					{#if episode}
						<SpeedPicker
							class="flex h-9 min-w-9 items-center justify-center rounded-full px-1 text-sm font-medium transition-colors hover:bg-foreground/10 aria-expanded:bg-foreground/10"
						/>
					{:else}
						<button
							type="button"
							onclick={() => api.toggleShuffle()}
							class="flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10 {shuffleOn
								? 'bg-primary/14 text-primary'
								: 'text-foreground/75 hover:text-foreground'}"
							aria-label={t('player.shuffle')}
							aria-pressed={shuffleOn}
						>
							<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="size-[18px]" />
						</button>
					{/if}
					<button
						type="button"
						onclick={() => skipPrevTrack()}
						class="flex cursor-pointer items-center justify-center rounded-full text-foreground/90 transition-colors hover:bg-foreground/10 hover:text-foreground {short.current
							? 'size-9'
							: 'size-10'}"
						aria-label={t('player.previous')}
					>
						<HugeiconsIcon icon={Icons.skipBack} strokeWidth={2.15} class={short.current ? 'size-[19px]' : 'size-[21px]'} />
					</button>
					{#if episode}
						<button
							type="button"
							onclick={() => skipBy(-SKIP_SECS)}
							class="flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground/90 transition-colors hover:bg-foreground/10 hover:text-foreground"
							aria-label={t('player.skip_back', { seconds: SKIP_SECS })}
							title={t('player.skip_back', { seconds: SKIP_SECS })}
						>
							<HugeiconsIcon icon={Icons.skipBack15} strokeWidth={2.15} class="size-[19px]" />
						</button>
					{/if}
					<button
						type="button"
						data-theater-play
						data-playing={playback.paused ? 'false' : 'true'}
						onclick={() => togglePlayPause()}
						class="elevated-glass-play mx-1 flex cursor-pointer items-center justify-center rounded-full border transition-transform duration-150 hover:scale-[1.06] active:scale-95 {short.current
							? 'size-11'
							: 'size-13'}"
						aria-label={playback.paused ? t('player.play') : t('player.pause')}
					>
						{#if playback.paused}
							<HugeiconsIcon icon={Icons.play} class={short.current ? 'size-5 translate-x-[1px]' : 'size-6 translate-x-[1px]'} />
						{:else}
							<HugeiconsIcon icon={Icons.pause} class={short.current ? 'size-5' : 'size-6'} />
						{/if}
					</button>
					{#if episode}
						<button
							type="button"
							onclick={() => skipBy(SKIP_SECS)}
							class="flex size-9 cursor-pointer items-center justify-center rounded-full text-foreground/90 transition-colors hover:bg-foreground/10 hover:text-foreground"
							aria-label={t('player.skip_forward', { seconds: SKIP_SECS })}
							title={t('player.skip_forward', { seconds: SKIP_SECS })}
						>
							<HugeiconsIcon icon={Icons.skipForward15} strokeWidth={2.15} class="size-[19px]" />
						</button>
					{/if}
					<button
						type="button"
						onclick={() => skipNextTrack()}
						class="flex cursor-pointer items-center justify-center rounded-full text-foreground/90 transition-colors hover:bg-foreground/10 hover:text-foreground {short.current
							? 'size-9'
							: 'size-10'}"
						aria-label={t('player.next')}
					>
						<HugeiconsIcon icon={Icons.skipForward} strokeWidth={2.15} class={short.current ? 'size-[19px]' : 'size-[21px]'} />
					</button>
					<button
						type="button"
						onclick={cycleRepeat}
						class="flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10 {repeat !==
						'off'
							? 'bg-primary/14 text-primary'
							: 'text-foreground/75 hover:text-foreground'}"
						aria-label={t('player.repeat_state', {
							state:
								repeat === 'off'
									? t('player.repeat_off')
									: repeat === 'one'
										? t('player.repeat_one')
										: t('player.repeat_all')
						})}
						aria-pressed={repeat !== 'off'}
					>
						{#if repeat === 'one'}
							<HugeiconsIcon icon={Icons.repeatOne} strokeWidth={2.15} class="size-[18px]" />
						{:else}
							<HugeiconsIcon icon={Icons.repeat} strokeWidth={2.15} class="size-[18px]" />
						{/if}
					</button>
				</div>

				<!-- Right: Lyrics / Romanize / Text Size / Queue + Volume + Cinema Toggle -->
				<div class="flex min-w-0 items-center justify-end gap-2.5">
					<div
						class="hidden items-center gap-0.5 rounded-full border border-foreground/10 bg-foreground/[0.06] p-1 {cinema
							? ''
							: 'lg:flex'}"
					>
						{@render sideButton(Icons.mic, t('player.lyrics'), lyricsShown, toggleLyrics)}
						{@render sideButton(Icons.queue, t('player.queue'), queueShown, toggleQueue)}
						{@render sideButton(Icons.sliders, t('dialogs.tempo_pitch.title'), ui.tempoPitchOpen, () => {
							ui.tempoPitchOpen = !ui.tempoPitchOpen;
							wake();
						})}
						{#if lyricsShown && !noLyrics && (lyricsCanTranslate || lyricsCanRomanize || lyricsCanResize)}
							<span class="mx-0.5 h-4 w-px bg-foreground/15" aria-hidden="true"></span>
							{#if lyricsCanTranslate}
								{@render sideButton(
									TranslateIcon,
									t('lyrics.translation'),
									lyricsPrefs.translated,
									() => {
										toggleLyricsPref('translated');
										wake();
									}
								)}
							{/if}
							{#if lyricsCanRomanize}
								{@render sideButton(
									CharacterPhoneticIcon,
									t('lyrics.romanize'),
									lyricsPrefs.romanized,
									() => {
										toggleLyricsPref('romanized');
										wake();
									}
								)}
							{/if}
							{#if lyricsCanResize}
								<Popover.Root>
									<Popover.Trigger
										class="relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors {lyricsSizeChanged
											? 'bg-primary/15 text-primary'
											: 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'} data-[state=open]:bg-foreground/12 data-[state=open]:text-foreground"
										title={t('lyrics.text_size')}
										aria-label={t('lyrics.text_size')}
										onclick={wake}
									>
										<HugeiconsIcon icon={TextFontIcon} strokeWidth={2.15} class="size-4" />
									</Popover.Trigger>
									<Popover.Content side="top" align="end" sideOffset={14} class="w-auto rounded-2xl border border-white/60 bg-white/86 p-0 shadow-xl backdrop-blur-2xl dark:border-white/15 dark:bg-[#141524]/88">
										<div class="flex items-center gap-3 px-4 py-3">
											<HugeiconsIcon icon={TextFontIcon} strokeWidth={2.15} class="size-4 shrink-0 text-muted-foreground" />
											<span class="text-xs font-semibold text-foreground">{t('lyrics.text_size')}</span>
											<div class="flex shrink-0 items-center rounded-full border border-foreground/10 bg-foreground/[0.06] p-0.5">
												<button
													type="button"
													class="flex size-7 cursor-pointer items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
													disabled={lyricsSize.value === LYRICS_SIZES[0]}
													aria-label={t('lyrics.text_size_smaller')}
													title={t('lyrics.text_size_smaller')}
													onclick={() => {
														nudgeLyricsSize(-1);
														wake();
													}}
												>
													<HugeiconsIcon icon={Icons.minus} strokeWidth={2.15} class="size-3.5" />
												</button>
												<span
													class="w-12 text-center text-xs font-semibold tabular-nums {lyricsSizeChanged
														? 'text-primary'
														: 'text-foreground'}"
													aria-live="polite"
												>
													{lyricsSizeLabel}
												</span>
												<button
													type="button"
													class="flex size-7 cursor-pointer items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
													disabled={lyricsSize.value === LYRICS_SIZES[LYRICS_SIZES.length - 1]}
													aria-label={t('lyrics.text_size_larger')}
													title={t('lyrics.text_size_larger')}
													onclick={() => {
														nudgeLyricsSize(1);
														wake();
													}}
												>
													<HugeiconsIcon icon={Icons.plus} strokeWidth={2.15} class="size-3.5" />
												</button>
											</div>
										</div>
									</Popover.Content>
								</Popover.Root>
							{/if}
						{/if}
					</div>
					<!-- svelte-ignore a11y_no_static_element_interactions -- wheel is the volume gesture -->
					<div class="flex items-center gap-1.5" onwheel={wheelVolume}>
						<button
							type="button"
							class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10 {cinema
								? 'text-white/85 hover:text-white'
								: 'text-foreground/75 hover:text-foreground'}"
							onclick={toggleMute}
							aria-label={playback.volume === 0 ? t('player.unmute') : t('player.mute')}
						>
							{#if playback.volume === 0}
								<HugeiconsIcon icon={Icons.volumeMute} strokeWidth={2.15} class="size-[18px]" />
							{:else if playback.volume < 50}
								<HugeiconsIcon icon={Icons.volumeLow} strokeWidth={2.15} class="size-[18px]" />
							{:else}
								<HugeiconsIcon icon={Icons.volumeHigh} strokeWidth={2.15} class="size-[18px]" />
							{/if}
						</button>
						<input
							type="range"
							class="range theater-dock-range theater-vol-range w-24 xl:w-28 {cinema ? 'on-art' : ''}"
							style="--pct:{playback.volume}%"
							min="0"
							max="100"
							value={playback.volume}
							oninput={(e) => dragVolume(Number(e.currentTarget.value))}
							onchange={(e) => commitVolume(Number(e.currentTarget.value))}
							aria-label={t('player.volume')}
						/>
					</div>
					{#if showVideo()}
						<button
							type="button"
							onclick={toggleCinema}
							class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/10 {cinema
								? 'text-white/85 hover:text-white'
								: 'text-foreground/75 hover:text-foreground'}"
							aria-label={cinema ? t('player.exit_fullscreen_video') : t('player.fullscreen_video')}
							title="{cinema ? t('player.exit_fullscreen_video') : t('player.fullscreen_video')} (F)"
						>
							{#if cinema}
								<HugeiconsIcon icon={Icons.minimize} strokeWidth={2.15} class="size-[18px]" />
							{:else}
								<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="size-[18px]" />
							{/if}
						</button>
					{/if}
				</div>
			</div>
		</div>
	</div>

	<!-- In calm, the dock's scrubber comes down to a hairline along the bottom edge. -->
	<div
		class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[3px] {cinema
			? 'bg-white/25'
			: 'bg-black/15 dark:bg-white/20'} transition-opacity duration-500 {calm
			? ''
			: 'opacity-0'}"
	>
		<div
			class="h-full origin-left {cinema
				? 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)]'
				: 'bg-primary'}"
			style="transform:scaleX({pct / 100})"
		></div>
	</div>
</section>

{#snippet mode(on: boolean, label: string)}
	<button
		type="button"
		onclick={() => pickVersion(on)}
		aria-pressed={videoSide() === on}
		class="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-[transform,background-color,color,box-shadow] duration-200 ease-[var(--ease-liquid)] {videoSide() ===
		on
			? 'bg-background text-foreground shadow-sm'
			: 'text-foreground/70 hover:text-foreground'}"
	>
		{label}
	</button>
{/snippet}

{#snippet sideButton(
	icon: IconSvgElement,
	label: string,
	on: boolean,
	onToggle: () => void
)}
	<button
		type="button"
		onclick={onToggle}
		class="relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors {on
			? 'bg-primary/15 text-primary'
			: 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}"
		aria-label={label}
		aria-pressed={on}
		title={label}
	>
		<HugeiconsIcon {icon} strokeWidth={2.15} class="size-4" />
	</button>
{/snippet}

<style>
	/* High-Contrast Glass Dock Range Sliders (Seek & Volume) */
	input[type='range'].range.theater-dock-range::-webkit-slider-runnable-track {
		height: 6px;
		border-radius: 9999px;
		background: linear-gradient(
			to right,
			var(--primary) var(--pct, 0%),
			rgba(17, 17, 20, 0.16) var(--pct, 0%)
		);
		box-shadow: inset 0 0 0 1px rgba(17, 17, 20, 0.08);
	}
	:global(.dark) input[type='range'].range.theater-dock-range::-webkit-slider-runnable-track {
		background: linear-gradient(
			to right,
			var(--primary) var(--pct, 0%),
			rgba(255, 255, 255, 0.24) var(--pct, 0%)
		);
		box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
	}
	input[type='range'].range.theater-dock-range::-webkit-slider-thumb {
		opacity: 1;
		width: 14px;
		height: 14px;
		margin-top: -4px;
		border-radius: 9999px;
		border: 2px solid var(--primary);
		background: #ffffff;
		box-shadow: 0 2px 8px rgba(15, 15, 24, 0.26);
		transition: transform 150ms ease;
	}
	input[type='range'].range.theater-dock-range.theater-vol-range::-webkit-slider-runnable-track {
		height: 5px;
	}
	input[type='range'].range.theater-dock-range.theater-vol-range::-webkit-slider-thumb {
		width: 13px;
		height: 13px;
		margin-top: -4px;
	}
	input[type='range'].range.theater-dock-range:hover::-webkit-slider-thumb,
	input[type='range'].range.theater-dock-range:active::-webkit-slider-thumb {
		transform: scale(1.22);
	}
	/* Cinema overlay inherits pure-white contrast over dark frosted dock */
	input[type='range'].range.theater-dock-range.on-art::-webkit-slider-runnable-track,
	:global(.dark) input[type='range'].range.theater-dock-range.on-art::-webkit-slider-runnable-track {
		background: linear-gradient(
			to right,
			#ffffff var(--pct, 0%),
			rgb(255 255 255 / 0.26) var(--pct, 0%)
		);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.16);
	}
	input[type='range'].range.theater-dock-range.on-art::-webkit-slider-thumb {
		border-color: rgba(255, 255, 255, 0.9);
		background: #ffffff;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4), 0 0 10px rgba(255, 255, 255, 0.45);
	}
</style>
