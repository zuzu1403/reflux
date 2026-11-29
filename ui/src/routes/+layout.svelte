<script lang="ts">
	import './layout.css';
	import refluxIcon from '$lib/assets/reflux-icon.png';
	import { ModeWatcher, mode } from 'mode-watcher';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		CheckmarkCircle02Icon,
		AlertCircleIcon
	} from '@hugeicons/core-free-icons';
	import { Icons } from '$lib/icons';
	import { browser } from '$app/environment';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { cancelRestore, restoreTo } from '$lib/scrollrestore';
	import { onMount } from 'svelte';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import {
		appearance,
		applyArtworkAccent,
		initVisibilityHibernation,
		prewarmArtworkAccent,
		refreshArtworkAccent,
		initTheme
	} from '$lib/theme.svelte';
	import { loadAppIcon } from '$lib/appicon.svelte';
	import { watchLimusic } from '$lib/limusic.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import { blockForeignDrag, dragScroll } from '$lib/dnd';
	import { smoothScroll, smoothScrollTo } from '$lib/smoothscroll';
	import { pageHeader } from '$lib/pageheader.svelte';
	import { notePress, skipSelectClick, suppressNative } from '$lib/menu';
	import FloatingDock from '$lib/components/FloatingDock.svelte';
	import Titlebar from '$lib/components/Titlebar.svelte';
	import LiquidMesh from '$lib/components/LiquidMesh.svelte';
	import ResizeBorders from '$lib/components/ResizeBorders.svelte';
	import NowPlayingPanel from '$lib/components/NowPlayingPanel.svelte';
	import QueuePanel from '$lib/components/QueuePanel.svelte';
	import LyricsPanel from '$lib/components/LyricsPanel.svelte';
	import CommentsPanel from '$lib/components/CommentsPanel.svelte';
	import AddToPlaylist from '$lib/components/AddToPlaylist.svelte';
	import NewPlaylistDialog from '$lib/components/NewPlaylistDialog.svelte';
	import SettingsDialog from '$lib/components/SettingsDialog.svelte';
	import TempoPitchDialog from '$lib/components/TempoPitchDialog.svelte';
	import ShareDialog from '$lib/components/ShareDialog.svelte';
	import ChannelPicker from '$lib/components/ChannelPicker.svelte';
	import ListenTogether from '$lib/components/ListenTogether.svelte';
	import LinkDialog from '$lib/components/LinkDialog.svelte';
	import ImportDialog from '$lib/components/ImportDialog.svelte';
	import UpdateModal from '$lib/components/UpdateModal.svelte';
	import { checkForUpdatesQuiet } from '$lib/updater.svelte';
	import { handleImportDrop, initImport } from '$lib/import.svelte';
	import MiniPlayer from '$lib/components/MiniPlayer.svelte';
	import NowPlaying from '$lib/components/NowPlaying.svelte';
	import TheaterMode from '$lib/components/TheaterMode.svelte';
	import FullLyricsOverlay from '$lib/components/FullLyricsOverlay.svelte';
	import VideoSurface from '$lib/components/VideoSurface.svelte';
	import CommandPalette from '$lib/components/CommandPalette.svelte';
	import KeyboardShortcuts from '$lib/components/KeyboardShortcuts.svelte';
	import { auth, initApp, np, playback, prefs, switchPlayerMode, ui } from '$lib/player.svelte';
	import { isLocalId, onUiVisible, setWebviewOpaque } from '$lib/api';
	import { video } from '$lib/video.svelte';
	import { initWin, windowCorners } from '$lib/win.svelte';
	import { initZoom } from '$lib/zoom.svelte';
	import { initShortcuts } from '$lib/shortcuts';
	import { initErrorLog } from '$lib/errlog';
	import { liquidMorph } from '$lib/transitions';

	$effect(() => {
		if (!playback.now && ui.fullLyricsOpen) {
			ui.fullLyricsOpen = false;
		}
	});

	// SvelteKit's `snapshot` keys a saved scroll to the *history entry*: two visits to the same URL
	// each restore the position they left at, where a URL→scroll Map would collapse both onto the
	// last save. Kit 2.69 reads `.snapshot` off the bound component *instance* (the generated
	// root.svelte does `bind:this`), so it must be exported from this script, not the module. This
	// covers every route that scrolls `<main>` (`$lib/scrollrestore`); /playlist/[id] scrolls its
	// own container and exports a snapshot of its own.
	let scroller = $state<HTMLElement | null>(null);
	export const snapshot = {
		capture: () => (scroller ? scroller.scrollTop : null),
		restore: (y: unknown) => {
			if (!scroller || typeof y !== 'number') return;
			restoreTo(scroller, y);
		}
	};
	afterNavigate((nav) => {
		if (!scroller || !nav.to) return;
		// Kit invokes snapshot.restore after afterNavigate on its own, so back/forward needs
		// nothing here. Direct navigation (a link, the sidebar, a fresh history entry) starts at
		// the top instead.
		if (nav.type === 'popstate') return;
		// A direct navigation mid-restore must kill the settle loop — a link clicked while the
		// previous page's restore was still re-applying would otherwise keep writing y beneath it.
		cancelRestore();
		scroller.scrollTop = 0;
	});

	let { children } = $props();
	// Queue and lyrics toggle independently and both float over the page rather than docking into
	// it — two docked columns squeezed the content down to an unusable strip. At lg+ they sit side
	// by side over the content; narrower, they stack (see QueuePanel / LyricsPanel).
	// Comments take the lyrics' slot rather than a third column, so the two are exclusive with each
	// other (opening one closes the other) and everything that offsets for "the lyrics panel" counts
	// either as that one slot.
	let queueOpen = $state(false);
	let lyricsOpen = $state(false);
	let commentsOpen = $state(false);
	// Two ways the now-playing view and these panels can divide the same two buttons, picked in
	// settings (#62). Tabbed (the default): the view carries queue and lyrics itself, so the panels
	// step aside for it and the bar's buttons switch its tabs. Off: these are the only owner, the
	// buttons always mean the panels, and the panels float over that view like they float over a
	// page, so opening it costs you nothing you had open.
	const tabbed = $derived(np.open && appearance.tabbedPlayer);
	// Stepping aside hides the panels without closing them, so closing the view brings back
	// whatever was open before it (#365).
	const showQueue = $derived(queueOpen && !tabbed);
	const showLyrics = $derived(lyricsOpen && !tabbed);
	const showComments = $derived(commentsOpen && !tabbed);
	// A local file has no YouTube comments, and the bar and the view hide their comments buttons for
	// it, so nothing could close them: comments count as closed. Docked, the panel goes; tabbed, the
	// view goes back to the tab that was open before comments. Opened again on a YouTube track as usual.
	let tabBeforeComments = $state<'queue' | 'lyrics'>('queue');
	$effect(() => {
		if (np.tab !== 'comments') tabBeforeComments = np.tab;
	});
	$effect(() => {
		if (!playback.now || !isLocalId(playback.now.videoId)) return;
		commentsOpen = false;
		if (np.tab === 'comments') np.tab = tabBeforeComments;
	});

	// "Adapt colors to artwork": re-run on every track change and on the toggle itself. The 120px
	// cover is the one the player bar has already loaded, so this costs no extra request. A Matugen
	// palette owns every colour while it's on, so the artwork stands down.
	const artworkTint = $derived(appearance.artworkAccent && !appearance.matugen);
	$effect(() => {
		applyArtworkAccent(artworkTint ? thumb(playback.now?.thumbnail, 120) : null);
	});
	// The accent is banded against the active theme (a cover's colour that reads on a light page is
	// mud on a dark one, #137), so flipping light/dark has to re-derive it from the same cover.
	$effect(() => {
		refreshArtworkAccent(mode.current === 'dark');
	});
	// Same colour, one track early. Reading it off the queue instead of the track change means the
	// palette starts moving on the frame the artwork swaps, not after a fetch and a decode.
	$effect(() => {
		if (!artworkTint) return;
		const q = playback.queue;
		prewarmArtworkAccent(thumb(q.items[q.currentIndex + 1]?.thumbnail, 120));
	});

	// The mini player runs this same SPA in a second window (Rust `mini.rs`), so the window label is
	// what tells the two apart: `mini` gets the widget instead of the app chrome, and none of the
	// routes below it are ever rendered. Constant for the window's lifetime.
	const isMini = browser && getCurrentWindow().label === 'mini';

	// Linux: the webview keeps an alpha channel so the desktop shows where the page paints nothing,
	// and GTK pays for that channel on every frame (lib.rs `set_webview_opaque`, 3.2 ms a frame
	// against 1.1). The page only leaves pixels empty at the corners it rounds and in the box mpv
	// draws a music video under, so the channel goes while neither is up: maximized, theater mode,
	// a system frame. Going back is not awaited: when the window un-maximizes, its corners are
	// black for the frame or two the call takes to land.
	$effect(() => {
		if (isMini) return;
		setWebviewOpaque(windowCorners() === '' && !video.hole).catch(() => {});
	});

	// Track main scroll position to toggle the Scroll-to-Top button and top-edge mask fade cleanly
	let mainScrolled = $state(false);
	let mainTopFade = $state(0);
	function onMainScroll() {
		const top = scroller?.scrollTop ?? 0;
		mainScrolled = top > 360;
		const maxFade = pageHeader.fadeHeight;
		mainTopFade = maxFade > 0 ? Math.min(maxFade, Math.round(top * 1.5)) : 0;
	}
	afterNavigate(() => {
		mainScrolled = false;
		mainTopFade = 0;
	});

	// 3-Mode docked player state in main window (`ui.playerMode`) + resizable right sidebar width
	let playerWidth = $state(400);
	let resizingPlayer = $state(false);
	let viewportWidth = $state(browser ? window.innerWidth : 1280);
	const isDesktop = $derived(viewportWidth >= 960);
	// Keep Sidebar mounted while Fullscreen is open so switching Sidebar <-> Fullscreen triggers
	// zero horizontal reflow of `<main>` (underlying workspace scales down smoothly instead).
	const showSidebar = $derived(
		!video.hole && !ui.theaterOpen && isDesktop && ui.playerMode !== 'mini'
	);
	const showMiniCard = $derived(
		!video.hole &&
			!ui.theaterOpen &&
			ui.playerMode !== 'fullscreen' &&
			(ui.playerMode === 'mini' || !isDesktop)
	);

	function startResizePlayer(e: PointerEvent) {
		e.preventDefault();
		resizingPlayer = true;
		const startX = e.clientX;
		const startW = playerWidth;
		const onMove = (ev: PointerEvent) => {
			const next = startW + (startX - ev.clientX);
			playerWidth = Math.min(560, Math.max(320, Math.round(next)));
		};
		const onUp = () => {
			resizingPlayer = false;
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onUp);
		};
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onUp);
	}

	// Keep left FloatingDock functional during Fullscreen: navigating to any route smoothly exits Fullscreen.
	let prevFullscreenPath = $state(page.url.pathname);
	$effect(() => {
		const path = page.url.pathname;
		if (path !== prevFullscreenPath) {
			prevFullscreenPath = path;
			if (ui.playerMode === 'fullscreen') ui.playerMode = ui.lastDockedMode;
		}
	});

	$effect(() => {
		if (ui.theaterOpen || ui.pipOpen) {
			queueOpen = false;
			lyricsOpen = false;
			commentsOpen = false;
		}
	});

	// Apply the saved accent color before the first paint (ssr=false → nothing renders until now).
	if (browser) initTheme();
	// The custom app icon (#173) is a file on disk, so the titlebar has to ask Rust for it.
	if (browser) loadAppIcon();

	// Wire the Tauri event bridge once for the whole app; teardown on destroy. Check for an update
	// on every app open (silent unless one exists).
	onMount(() => {
		// Before the mini-window bail-out: both windows run this SPA and both can throw.
		initErrorLog();
		const teardownVisibility = initVisibilityHibernation();
		if (isMini) {
			// The widget gets the transport keys too. No zoom: it is a fixed-size card.
			const teardownMiniApp = initApp(true);
			const teardownMiniKeys = initShortcuts(true);
			return () => {
				teardownVisibility();
				teardownMiniApp();
				teardownMiniKeys();
			};
		}
		// First: it reveals the window (see initWin).
		const teardownWin = initWin();
		const teardownApp = initApp();
		const teardownLimusic = watchLimusic();
		const teardownZoom = initZoom();
		const teardownShortcuts = initShortcuts();
		const idleHandles: Array<() => void> = [];
		const scheduleIdle = (fn: () => void, delayMs: number) => {
			let idleId: number | undefined;
			const timerId = setTimeout(() => {
				if (typeof requestIdleCallback === 'function') {
					idleId = requestIdleCallback(() => fn(), { timeout: 600 });
				} else {
					fn();
				}
			}, delayMs);
			idleHandles.push(() => {
				clearTimeout(timerId);
				if (idleId !== undefined && typeof cancelIdleCallback === 'function') {
					cancelIdleCallback(idleId);
				}
			});
		};
		scheduleIdle(() => initImport(), 800);
		scheduleIdle(() => void checkForUpdatesQuiet(), 1100);
		let disposed = false;
		let unlistenUiVisible: (() => void) | null = null;
		onUiVisible((visible) => {
			if (visible) ui.pipOpen = false;
		})
			.then((unlisten) => {
				if (disposed) unlisten();
				else unlistenUiVisible = unlisten;
			})
			.catch(() => {});
		return () => {
			disposed = true;
			idleHandles.splice(0).forEach((cancel) => cancel());
			unlistenUiVisible?.();
			teardownVisibility();
			teardownApp();
			teardownLimusic();
			teardownWin();
			teardownZoom();
			teardownShortcuts();
		};
	});
</script>

<!-- oncontextmenu: the app's own menus handle their right-click and stop the event, so anything
     that reaches the window is a place where WebKit would have offered back / reload / inspect.
     Text fields and selections keep the native menu (see `suppressNative`). A click that ends a
     drag-select reaches nothing (`skipSelectClick`, #262). -->
<!-- A Spotify export, CSV or link dropped anywhere opens the import (#375); anything else foreign is
     refused as before. -->
<svelte:window
	bind:innerWidth={viewportWidth}
	ondragover={blockForeignDrag}
	ondrop={(e) => handleImportDrop(e) || blockForeignDrag(e)}
	oncontextmenu={suppressNative}
	onpointerdowncapture={notePress}
	onclickcapture={skipSelectClick}
	onkeydown={(e) => {
		if (
			e.key === 'Escape' &&
			!e.defaultPrevented &&
			ui.playerMode === 'fullscreen' &&
			!ui.theaterOpen &&
			!ui.settingsOpen &&
			!ui.paletteOpen &&
			!ui.shortcutsOpen &&
			!ui.addSongs &&
			!ui.share
		) {
			ui.playerMode = ui.lastDockedMode;
		}
	}}
/>

<svelte:head><link rel="icon" href={refluxIcon} /></svelte:head>
<ModeWatcher />

<!-- The mini player is the whole window when it is the window: no titlebar, no sidebar, no routes,
     and no toasts (a banner would cover most of a 560x180 widget). -->
{#if isMini}
	<MiniPlayer />
{:else}
	<!-- The window itself is transparent; this root paints the background and, when not maximized,
	     rounds the corners (the compositor can't round an undecorated window for us on Linux).
	     Theater mode counts as maximized here: it is fullscreen, and rounding it clips the corners
	     of a view that is meant to reach every edge (#139). With a system frame (win.chrome), or on
	     Windows 11, the compositor rounds for us, so ours would only fight it (#504).
	     Invisible while theater mode shows mpv's picture: theater is transparent over the hole, and
	     the titlebar, sidebar or player bar under it would paint over the video. -->
	<div
		data-app-shell
		data-video-hole={video.hole ? '' : undefined}
		class="relative flex h-screen flex-col overflow-hidden text-foreground {video.hole
			? ''
			: 'bg-background'} {windowCorners()} {ui.theaterOpen && video.hole ? 'invisible' : ''}"
	>
		{#if video.hole}
			<!-- Linux: mpv draws the music video underneath the page (nativevideo.rs), so the page
			     paints its background everywhere except the picture's box: a spread shadow, not a
			     blur, so it costs one static paint. At -z-10 it sits under everything else, and the
			     root's own background and <main> step aside while it is up (both paint the box). -->
			<div
				aria-hidden="true"
				class="pointer-events-none visible absolute -z-10 rounded-2xl"
				style="left:{video.hole.x}px;top:{video.hole.y}px;width:{video.hole.w}px;height:{video.hole
					.h}px;box-shadow:0 0 0 100vmax var(--background)"
			></div>
		{/if}
		{#if !video.hole}
			<LiquidMesh playerMode={ui.playerMode} {playerWidth} {isDesktop} />
			<!-- Light translucent veil keeps text crisp while letting theme backdrop & player ambient glow shine -->
			<div
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 z-0 bg-white/8 dark:bg-[#07070D]/14"
			></div>
		{/if}
		<ResizeBorders />
		<Titlebar />

		<!-- 3-Zone Editorial Desktop Layout: Vertical Left Nav + Main Content + Resizable 3-Mode Now Playing -->
		<div class="relative z-10 flex min-h-0 flex-1 overflow-hidden">
			{#if !video.hole}
				<FloatingDock />
			{/if}

			<!-- Right Workspace (Center Main Content + Sidebar + Fullscreen Overlay; leaves FloatingDock outside & interactive) -->
			<div class="relative isolate flex min-w-0 flex-1 overflow-hidden [backface-visibility:hidden]">
				<!-- Underlying Workspace Layer: smoothly recedes & dims when Fullscreen opens; relative so fixed-right Mini Card never drifts left on sidebar exit -->
				<div
					class="ease-fluid relative flex min-w-0 flex-1 overflow-hidden transition-[transform,opacity] duration-500 {ui.playerMode ===
					'fullscreen'
						? 'pointer-events-none scale-[0.97] opacity-40'
						: 'scale-100 opacity-100'}"
				>
					<!-- Center Main Workspace -->
					<div class="relative isolate flex min-w-0 flex-1 flex-col overflow-hidden [backface-visibility:hidden]">
						{#if pageHeader.snippet && !video.hole}
							<div class="relative z-30 shrink-0 overflow-visible pr-2">
								{@render pageHeader.snippet()}
							</div>
						{/if}
						<main
							data-app-main
							class="min-w-0 flex-1 overflow-x-hidden overflow-y-auto pr-2 {pageHeader.snippet
								? '-mt-2 pt-2'
								: ''} {ui.playerMode === 'mini'
								? 'pb-48'
								: 'pb-44 lg:pb-10'} {video.hole ? 'invisible' : ''}"
							style={pageHeader.snippet && mainTopFade > 0
								? `-webkit-mask-image: linear-gradient(to bottom, transparent 0px, transparent ${Math.round(mainTopFade * 0.2)}px, black ${mainTopFade}px, black 100%); mask-image: linear-gradient(to bottom, transparent 0px, transparent ${Math.round(mainTopFade * 0.2)}px, black ${mainTopFade}px, black 100%);`
								: undefined}
							bind:this={scroller}
							onscroll={onMainScroll}
							use:smoothScroll
							{@attach dragScroll}
						>
							{#key `${page.url.pathname}:${auth.epoch}:${ui.epoch}`}
								<div class="content-in">
									{@render children()}
								</div>
							{/key}
						</main>

						<!-- Scroll-to-Top Button anchored to Main Content wrapper -->
						{#if !video.hole && ui.playerMode !== 'fullscreen'}
							<button
								type="button"
								onclick={() => smoothScrollTo(scroller, 0)}
								aria-label={t('a11y.back_to_top')}
								title={t('a11y.back_to_top')}
								class="liquid-glass-surface ease-liquid absolute z-20 flex size-10 cursor-pointer items-center justify-center rounded-full border border-white/50 bg-[#111114]/90 text-white shadow-lg backdrop-blur-xl transition-[transform,opacity] duration-500 will-change-transform hover:scale-108 active:scale-95 dark:border-white/15 dark:bg-primary dark:text-primary-foreground {ui.playerMode ===
								'mini'
									? 'bottom-5 right-[342px] max-lg:bottom-[360px] max-lg:right-5'
									: 'bottom-6 right-5 max-lg:bottom-[360px]'} {mainScrolled
									? 'pointer-events-auto translate-y-0 opacity-100'
									: 'pointer-events-none translate-y-4 opacity-0'}"
							>
								<HugeiconsIcon icon={Icons.arrowUp} strokeWidth={2.15} class="h-4.5 w-4.5" />
							</button>
						{/if}
					</div>

					<!-- Mode 2 (Mini Player): direct child of Underlying Workspace Layer anchored to bottom-right -->
					{#if showMiniCard}
						<div
							in:liquidMorph={{ startScale: 0.95, duration: 320 }}
							out:liquidMorph={{ startScale: 0.95, duration: 220 }}
							class="pointer-events-none absolute bottom-4 right-5 z-30 flex origin-bottom-right justify-end max-lg:right-4"
						>
							<NowPlayingPanel
								mode="mini"
								onModeChange={(m) => switchPlayerMode(m)}
								onToggleQueue={() => (tabbed ? (np.tab = 'queue') : (queueOpen = !queueOpen))}
								queueOpen={tabbed ? np.tab === 'queue' : queueOpen}
								onToggleLyrics={() => {
									if (tabbed) np.tab = 'lyrics';
									else {
										lyricsOpen = !lyricsOpen;
										if (lyricsOpen) commentsOpen = false;
									}
								}}
								lyricsOpen={tabbed ? np.tab === 'lyrics' : lyricsOpen}
								onToggleComments={() => {
									if (tabbed) np.tab = 'comments';
									else {
										commentsOpen = !commentsOpen;
										if (commentsOpen) lyricsOpen = false;
									}
								}}
								commentsOpen={tabbed ? np.tab === 'comments' : commentsOpen}
							/>
						</div>
					{/if}

					<!-- Mode 1 (Default Resizable Right Sidebar, 320px–560px, default 400px) -->
					{#if showSidebar}
						<div
							in:liquidMorph={{ startScale: 0.96, duration: 320 }}
							out:liquidMorph={{ startScale: 0.96, duration: 200 }}
							class="relative isolate flex shrink-0 origin-right py-3.5 pr-3.5 pl-2 [backface-visibility:hidden] {resizingPlayer
								? 'select-none'
								: ''}"
							style="width: {playerWidth}px;"
						>
							<!-- Left-Edge Drag Resize Handle -->
							<div
								role="separator"
								aria-orientation="vertical"
								aria-label="Resize Now Playing panel"
								onpointerdown={startResizePlayer}
								class="group absolute inset-y-6 left-0 z-30 flex w-2 cursor-col-resize items-center justify-center"
							>
								<span
									class="h-10 w-[2px] rounded-full bg-transparent transition-colors duration-250 group-hover:bg-foreground/25 dark:group-hover:bg-primary/65"
								></span>
							</div>

							<NowPlayingPanel
								mode="sidebar"
								onModeChange={(m) => switchPlayerMode(m)}
								onToggleQueue={() => (tabbed ? (np.tab = 'queue') : (queueOpen = !queueOpen))}
								queueOpen={tabbed ? np.tab === 'queue' : queueOpen}
								onToggleLyrics={() => {
									if (tabbed) np.tab = 'lyrics';
									else {
										lyricsOpen = !lyricsOpen;
										if (lyricsOpen) commentsOpen = false;
									}
								}}
								lyricsOpen={tabbed ? np.tab === 'lyrics' : lyricsOpen}
								onToggleComments={() => {
									if (tabbed) np.tab = 'comments';
									else {
										commentsOpen = !commentsOpen;
										if (commentsOpen) lyricsOpen = false;
									}
								}}
								commentsOpen={tabbed ? np.tab === 'comments' : commentsOpen}
							/>
						</div>
					{/if}
				</div>

				<!-- Mode 3 (Fullscreen Editorial Player Overlay — covers ONLY the right workspace so left FloatingDock stays visible & active) -->
				{#if !video.hole && ui.playerMode === 'fullscreen'}
					<div
						in:liquidMorph={{ startScale: 0.95, duration: 360 }}
						out:liquidMorph={{ startScale: 0.96, duration: 240 }}
						class="pointer-events-auto absolute inset-0 z-40 origin-center"
					>
						<NowPlayingPanel
							mode="fullscreen"
							onModeChange={(m) => switchPlayerMode(m)}
							onToggleQueue={() => (queueOpen = !queueOpen)}
							{queueOpen}
							onToggleLyrics={() => (lyricsOpen = !lyricsOpen)}
							{lyricsOpen}
							onToggleComments={() => (commentsOpen = !commentsOpen)}
							{commentsOpen}
						/>
					</div>
				{/if}
			</div>

			{#if !prefs.nativeVideo}<VideoSurface />{/if}
			{#if np.open && playback.now}<NowPlaying
					queueOpen={showQueue}
					lyricsOpen={showLyrics || showComments}
					onLyrics={() => ((lyricsOpen = true), (commentsOpen = false))}
				/>{/if}
			{#if showLyrics}<LyricsPanel onClose={() => (lyricsOpen = false)} queueOpen={showQueue} />{/if}
			{#if showComments}<CommentsPanel
					onClose={() => (commentsOpen = false)}
					queueOpen={showQueue}
				/>{/if}
			{#if showQueue}<QueuePanel onClose={() => (queueOpen = false)} />{/if}
		</div>
	</div>

	<!-- Theater mode covers everything, titlebar included, and puts the window in fullscreen for as
	     long as it is mounted. Nothing playing means nothing to show, and that guard is also what
	     closes it (and leaves fullscreen) when the queue runs out. -->
	{#if ui.theaterOpen && playback.now}<TheaterMode />{/if}
	{#if ui.fullLyricsOpen && playback.now}
		<FullLyricsOverlay onClose={() => (ui.fullLyricsOpen = false)} />
	{/if}

	<CommandPalette />
	<KeyboardShortcuts />
	<AddToPlaylist />
	<NewPlaylistDialog />
	<ShareDialog />
	<SettingsDialog />
	<TempoPitchDialog bind:open={ui.tempoPitchOpen} />
	<ChannelPicker />
	<ListenTogether />
	<LinkDialog />
	<ImportDialog />
	<UpdateModal />

	{#if ui.toast}
		{@const t = ui.toast}
		<div
			transition:fly={{ y: 16, duration: 220, easing: cubicOut }}
			class="fixed bottom-40 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm shadow-lg"
		>
			<!-- Three branches instead of a ternary on `icon`: HugeiconsIcon freezes `icon` at mount, so a
			     new toast replacing a visible one would keep the old glyph. -->
			{#if t.kind === 'success'}
				<HugeiconsIcon icon={CheckmarkCircle02Icon} class="h-4 w-4 shrink-0 text-primary" />
			{:else if t.kind === 'error'}
				<HugeiconsIcon icon={AlertCircleIcon} class="h-4 w-4 shrink-0 text-destructive" />
			{:else}
				<HugeiconsIcon
					icon={Icons.info}
					strokeWidth={2.15}
					class="h-4 w-4 shrink-0 text-muted-foreground"
				/>
			{/if}
			{t.msg}
		</div>
	{/if}
{/if}
