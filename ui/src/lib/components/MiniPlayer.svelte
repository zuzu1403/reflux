<script lang="ts">
	// Floating Mini Player window (Rust `mini.rs`). Runs the same SPA in a transparent,
	// always-on-top WebView2/GTK window so it shares `playback`, themes, and `libmpv` commands.
	// Two modes sized by Rust: full (580x196) and compact (336x92).
	import { onMount } from 'svelte';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { fade, fly } from 'svelte/transition';
	import { cubicInOut, cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import * as api from '$lib/api';
	import {
		playback,
		commitVolume,
		cycleRepeat,
		dragVolume,
		SKIP_SECS,
		skipBy,
		skipNextTrack,
		skipPrevTrack,
		toggleMute,
		toggleNowPlayingRating,
		togglePlayPause,
		wheelVolume
	} from '$lib/player.svelte';
	import { appVisibility, appearance } from '$lib/theme.svelte';
	import { thumb } from '$lib/thumb';
	import { lyricsFor, nowLyrics, setNowLyrics } from '$lib/nowlyrics.svelte';
	import { getLyricsWaitState } from '$lib/lyricswait';
	import { liquidMorph } from '$lib/transitions';
	import LyricsWaitDots from './LyricsWaitDots.svelte';
	import LogoMark from './LogoMark.svelte';
	import Marquee from './Marquee.svelte';
	import LiveBadge from './LiveBadge.svelte';
	import { t } from '$lib/i18n.svelte';

	let tab = $state<'lyrics' | 'queue'>('lyrics');
	let mounted = $state(false);
	let closing = $state(false);

	const now = $derived(playback.now);
	const artUrl = $derived(now?.thumbnail ? thumb(now.thumbnail, 480) : null);
	const smallArtUrl = $derived(now?.thumbnail ? thumb(now.thumbnail, 200) : null);
	const shuffleOn = $derived(playback.queue.shuffle ?? false);
	const repeat = $derived(playback.queue.repeat ?? 'off');
	const episode = $derived(!!now?.isEpisode);
	const likeable = $derived(!!now && !api.isLocalId(now.videoId));
	const isPlaying = $derived(!!now && !playback.paused);

	let width = $state(window.innerWidth);
	const compact = $derived(width < 440);
	const setCompact = (on: boolean) => api.setMiniCompact(on).catch(() => {});

	const upcoming = $derived.by(() => {
		const { items, currentIndex } = playback.queue;
		return items
			.slice(currentIndex + 1, currentIndex + 5)
			.map((item, k) => ({ item, index: currentIndex + 1 + k }));
	});

	// Reveal window smoothly after the first paint so WebView2 never flashes white.
	onMount(() => {
		const win = getCurrentWindow();
		const raf = requestAnimationFrame(() => {
			win.show().catch(() => {});
			win.setFocus().catch(() => {});
			mounted = true;
		});
		return () => cancelAnimationFrame(raf);
	});

	function closeToMain() {
		if (closing) return;
		closing = true;
		setTimeout(() => {
			api.closeMini().catch(() => {});
		}, 150);
	}

	// Turntable rotation for the circular disc cover (22 deg/s while playing, frozen at exact angle on pause)
	let discEl = $state<HTMLDivElement | null>(null);
	let discAngle = 0;
	let discTrackId = '';
	let prevDiscPos = 0;

	function applyDiscTransform() {
		if (discEl) {
			discEl.style.transform = `rotate3d(0, 0, 1, ${discAngle.toFixed(2)}deg)`;
		}
	}

	function resetDiscAngle() {
		discAngle = 0;
		applyDiscTransform();
	}

	function bindDisc(node: HTMLDivElement) {
		discEl = node;
		applyDiscTransform();
		return {
			destroy() {
				if (discEl === node) discEl = null;
			}
		};
	}

	$effect(() => {
		const id = now?.videoId ?? '';
		if (id !== discTrackId) {
			discTrackId = id;
			prevDiscPos = 0;
			resetDiscAngle();
		}
	});

	$effect(() => {
		const pos = playback.position;
		if (pos < 0.75 && prevDiscPos > 2.0) resetDiscAngle();
		prevDiscPos = pos;
	});

	$effect(() => {
		const el = discEl;
		if (!el || !isPlaying || !appVisibility.visible) return;
		let raf = 0;
		let last = performance.now();
		function step(ts: number) {
			const dt = Math.min((ts - last) / 1000, 0.1);
			last = ts;
			discAngle = (discAngle + dt * 22) % 360;
			el!.style.transform = `rotate3d(0, 0, 1, ${discAngle.toFixed(2)}deg)`;
			raf = requestAnimationFrame(step);
		}
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});

	// Seek bar state (Light Gradient bar matching main player)
	let seekDrag = $state<number | null>(null);
	let lastSeek = $state<number | null>(null);
	let lastSeekTrack = '';
	$effect(() => {
		const id = now?.videoId ?? '';
		if (id !== lastSeekTrack) {
			lastSeekTrack = id;
			lastSeek = null;
			seekDrag = null;
		}
	});
	$effect(() => {
		if (lastSeek !== null && Math.abs(playback.position - lastSeek) < 2) lastSeek = null;
	});

	const rawPosition = $derived(seekDrag ?? lastSeek ?? playback.position);
	const shownPosition = $derived(rawPosition / playback.speed);
	const shownDuration = $derived(playback.duration / playback.speed);
	const seekPct = $derived(
		shownDuration > 0 ? Math.min(1, Math.max(0, shownPosition / shownDuration)) : 0
	);

	function fmt(s: number) {
		if (!Number.isFinite(s) || s < 0) return '0:00';
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	let draggingSeek = $state(false);

	function pctFromPointer(e: PointerEvent, el: HTMLElement): number {
		const rect = el.getBoundingClientRect();
		if (rect.width <= 0) return 0;
		return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
	}
	function onSeekDown(e: PointerEvent) {
		if (!now || playback.duration <= 0) return;
		const el = e.currentTarget as HTMLElement;
		draggingSeek = true;
		el.setPointerCapture(e.pointerId);
		seekDrag = pctFromPointer(e, el) * playback.duration;
	}
	function onSeekMove(e: PointerEvent) {
		if (!draggingSeek || !now || playback.duration <= 0) return;
		const el = e.currentTarget as HTMLElement;
		seekDrag = pctFromPointer(e, el) * playback.duration;
	}
	function onSeekUp(e: PointerEvent) {
		if (!draggingSeek) return;
		draggingSeek = false;
		const el = e.currentTarget as HTMLElement;
		const target = pctFromPointer(e, el) * playback.duration;
		seekDrag = null;
		if (playback.duration > 0) {
			if (target < 0.75) resetDiscAngle();
			lastSeek = target;
			playback.position = target;
			api.seek(target);
		}
	}
	function onSeekKeydown(e: KeyboardEvent) {
		if (!now || playback.duration <= 0) return;
		const step = (e.shiftKey ? 15 : 5) * playback.speed;
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
			e.preventDefault();
			const target = Math.min(playback.duration, rawPosition + step);
			lastSeek = target;
			api.seek(target);
		} else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
			e.preventDefault();
			const target = Math.max(0, rawPosition - step);
			if (target < 0.75) resetDiscAngle();
			lastSeek = target;
			api.seek(target);
		}
	}

	// Hover/drag volume popover slider
	let volHover = $state(false);
	let volDragging = $state(false);
	const volOpen = $derived(volHover || volDragging);

	let justLiked = $state(false);
	function toggleLike() {
		if (!likeable) return;
		if (playback.rating !== 'like') justLiked = true;
		toggleNowPlayingRating();
	}

	// Synced Live Liquid Lyrics state + 60fps phase-locked clock
	$effect(() => {
		if (!now || now.streamClient === 'loading' || nowLyrics.id === now.videoId) return;
		lyricsFor(now).then(
			(l) => setNowLyrics(now.videoId, l),
			() => {}
		);
	});
	$effect(() => {
		const sub = api.onLyricsUpdated((id) => {
			if (playback.now?.videoId === id) {
				lyricsFor(playback.now).then(
					(l) => setNowLyrics(id, l),
					() => {}
				);
			}
		});
		return () => void sub.then((u) => u());
	});

	const lyrics = $derived(nowLyrics.id === now?.videoId ? nowLyrics.lyrics : null);
	const hasLyrics = $derived(!!(lyrics && !lyrics.instrumental && lyrics.lines.length > 0));

	let livePos = $state(playback.position);
	let lastLyricTrackId = '';
	$effect(() => {
		const id = now?.videoId ?? '';
		const pos = playback.position;
		if (
			id !== lastLyricTrackId ||
			Math.abs(pos - livePos) > 0.4 ||
			playback.paused ||
			tab !== 'lyrics' ||
			compact
		) {
			lastLyricTrackId = id;
			livePos = pos;
		}
	});
	$effect(() => {
		if (compact || tab !== 'lyrics' || !hasLyrics || !lyrics?.synced || playback.paused || !appVisibility.visible) return;
		let lastTime = performance.now();
		let raf = 0;
		function tick(ts: number) {
			const dt = Math.min(0.1, (ts - lastTime) / 1000);
			lastTime = ts;
			const speed = playback.speed || 1;
			let next = livePos + dt * speed;
			const err = playback.position - next;
			if (Math.abs(err) > 0.45) next = playback.position;
			else if (Math.abs(err) > 0.04) next += err * 0.08;
			livePos = next;
			raf = requestAnimationFrame(tick);
		}
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	const currentMs = $derived(livePos * 1000 - (lyrics?.offset_ms ?? 0));
	const activeIdx = $derived.by(() => {
		if (!hasLyrics || !lyrics) return -1;
		if (!lyrics.synced) return 0;
		let idx = -1;
		for (let i = 0; i < lyrics.lines.length; i++) {
			const tMs = lyrics.lines[i].time_ms;
			if (tMs === undefined) continue;
			if (tMs > currentMs) break;
			idx = i;
		}
		return idx;
	});
	const effActiveIdx = $derived(activeIdx >= 0 ? activeIdx : 0);
	const prevLine = $derived(
		hasLyrics && lyrics && effActiveIdx > 0 ? (lyrics.lines[effActiveIdx - 1]?.text ?? '') : ''
	);
	const activeLine = $derived.by(() => {
		if (!hasLyrics || !lyrics) return '';
		return lyrics.lines[effActiveIdx]?.text ?? '';
	});
	const nextLine = $derived.by(() => {
		if (!hasLyrics || !lyrics) return '';
		return lyrics.lines[effActiveIdx + 1]?.text ?? '';
	});
	const waitState = $derived(getLyricsWaitState(lyrics, currentMs, activeIdx));
	const lyricsEffect = $derived(appearance.lyricsEffect);

	const iconBtn =
		'ease-liquid flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-600 transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] hover:text-[#111114] active:scale-95 dark:text-neutral-300 dark:hover:bg-white/[0.1] dark:hover:text-white';
</script>

<svelte:window bind:innerWidth={width} onpointerup={() => (volDragging = false)} />

<div
	data-tauri-drag-region="deep"
	class="group relative flex h-screen w-screen select-none overflow-hidden rounded-3xl border border-white/50 bg-white/82 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-2xl transition-[transform,opacity,background-color] duration-300 ease-[var(--ease-fluid)] will-change-transform dark:border-white/15 dark:bg-[#13131E]/86 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] {mounted &&
	!closing
		? 'translate-y-0 scale-100 opacity-100'
		: 'translate-y-1.5 scale-[0.95] opacity-0'}"
>
	<!-- Unified Liquid Glass Ambient Cover Glow + Soft Translucent Contrast Veil -->
	<div
		aria-hidden="true"
		class="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-3xl"
	>
		{#key now?.videoId}
			{#if smallArtUrl ?? artUrl}
				<img
					src={smallArtUrl ?? artUrl}
					alt=""
					in:fade={{ duration: 360 }}
					class="h-full w-full scale-125 object-cover opacity-[0.26] blur-[48px] dark:opacity-[0.36]"
					draggable="false"
				/>
			{/if}
		{/key}
		<div
			class="absolute inset-0 bg-gradient-to-br from-white/62 via-white/44 to-white/68 dark:from-[#171724]/64 dark:via-[#12121C]/56 dark:to-[#0E0E16]/76"
		></div>
	</div>

	<div class="relative z-10 flex min-h-0 min-w-0 flex-1">
		{#key compact}
			<div
				in:liquidMorph={{ startScale: 0.96, duration: 280 }}
				out:fade={{ duration: 140 }}
				class="absolute inset-0 flex min-h-0 min-w-0"
			>
				{#if compact}
					<!-- COMPACT MODE (336x92): Spinning Disc + Title/Artist + Glass Transport + Light Gradient Line -->
					<div class="relative z-10 flex min-w-0 flex-1 items-center gap-3 px-3.5 py-2.5">
						<button
							type="button"
							onclick={() => togglePlayPause()}
							disabled={!now}
							title={playback.paused ? t('player.play') : t('player.pause')}
							aria-label={playback.paused ? t('player.play') : t('player.pause')}
							class="ease-liquid relative flex size-13 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/65 bg-white/45 p-1 shadow-[0_8px_20px_rgba(15,15,24,0.16)] backdrop-blur-md transition-transform duration-400 hover:scale-[1.04] active:scale-95 disabled:opacity-50 dark:border-white/18 dark:bg-white/[0.08]"
						>
							<div
								use:bindDisc
								class="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#111116] ring-1 ring-white/30 will-change-transform"
							>
								{#if artUrl}
									<img src={smallArtUrl ?? artUrl} alt="" class="h-full w-full object-cover" draggable="false" />
								{:else}
									<LogoMark class="size-6 text-white/50" />
								{/if}
								<span
									aria-hidden="true"
									class="pointer-events-none absolute left-1/2 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-white/90 dark:border-white/30 dark:bg-[#14141E]"
								></span>
							</div>
						</button>

						<div class="flex min-w-0 flex-1 flex-col justify-center gap-1">
							<div class="flex items-center gap-1.5">
								<div class="min-w-0 flex-1">
									<Marquee
										text={now?.title ?? t('player.not_playing')}
										class="font-heading text-[13.5px] font-bold leading-tight text-[#111114] dark:text-white"
									/>
									<Marquee
										text={now?.artists ?? 'Reflux'}
										class="text-[11.5px] font-medium leading-tight text-neutral-600 dark:text-neutral-400"
									/>
								</div>

								<button
									type="button"
									class={iconBtn}
									onclick={() => setCompact(false)}
									title={t('player.mini_expand')}
									aria-label={t('player.mini_expand')}
								>
									<HugeiconsIcon icon={Icons.expand} strokeWidth={2.15} class="h-3.5 w-3.5" />
								</button>
								<button
									type="button"
									class={iconBtn}
									onclick={closeToMain}
									title={t('common.back')}
									aria-label={t('common.back')}
								>
									<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="h-3.5 w-3.5" />
								</button>
							</div>

							<div class="flex items-center gap-1">
								<button
									type="button"
									class={iconBtn}
									onclick={() => skipPrevTrack()}
									disabled={!now}
									aria-label={t('a11y.previous')}
								>
									<HugeiconsIcon icon={Icons.skipBack} strokeWidth={2.15} class="h-4 w-4" />
								</button>
								<button
									type="button"
									class="elevated-glass-play ease-liquid relative flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border backdrop-blur-xl transition-transform duration-300 hover:scale-[1.06] active:scale-95 disabled:opacity-45"
									onclick={() => togglePlayPause()}
									disabled={!now}
									aria-label={playback.paused ? t('player.play') : t('player.pause')}
								>
									{#if playback.loading}
										<svg
											aria-hidden="true"
											viewBox="0 0 36 36"
											data-raw-svg
											class="pointer-events-none absolute inset-[2px] z-20 h-[calc(100%-4px)] w-[calc(100%-4px)] animate-spin"
											style="animation-duration: 900ms;"
										>
											<circle
												cx="18"
												cy="18"
												r="15.5"
												fill="none"
												stroke="currentColor"
												stroke-opacity="0.22"
												stroke-width="1.8"
											/>
											<circle
												cx="18"
												cy="18"
												r="15.5"
												fill="none"
												stroke="currentColor"
												stroke-width="1.8"
												stroke-linecap="round"
												stroke-dasharray="32 98"
											/>
										</svg>
									{/if}
									<HugeiconsIcon
										icon={Icons.pause}
										altIcon={Icons.play}
										showAlt={playback.paused}
										class="relative z-10 h-4 w-4 transition-[opacity,transform] duration-200 {playback.loading ? 'scale-90 opacity-70' : ''} {playback.paused ? 'translate-x-[1px]' : ''}"
									/>
								</button>
								<button
									type="button"
									class={iconBtn}
									onclick={() => skipNextTrack()}
									disabled={!now}
									aria-label={t('a11y.next')}
								>
									<HugeiconsIcon icon={Icons.skipForward} strokeWidth={2.15} class="h-4 w-4" />
								</button>

								{#if likeable}
									<button
										type="button"
										class="{iconBtn} ml-auto"
										onclick={toggleLike}
										aria-label={playback.rating === 'like'
											? t('player.remove_from_liked')
											: t('player.save_to_liked')}
									>
										<span
											class="flex"
											class:animate-heart-pop={justLiked}
											onanimationend={() => (justLiked = false)}
										>
											<HugeiconsIcon
												icon={Icons.heart}
												strokeWidth={2.15}
												class="h-4 w-4 {playback.rating === 'like'
													? 'fill-current text-rose-500 dark:text-primary'
													: ''}"
											/>
										</span>
									</button>
								{/if}
							</div>
						</div>
					</div>

					{#if !now?.live}
						<div class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] overflow-hidden bg-black/15 dark:bg-white/20">
							<div
								class="light-bar-fill h-full w-full origin-left"
								style="transform: scaleX({seekPct});"
							></div>
						</div>
					{/if}
				{:else}
					<!-- FULL MODE (580x196): 45% Left Playback Column | 55% Right 3-Line Liquid Lyrics / Queue -->
					<div class="relative z-10 flex w-[45%] shrink-0 flex-col justify-between p-3.5 pr-3">
						<!-- Top: Spinning Cover Disc + Song Title & Artist -->
						<div class="flex items-center gap-3">
							<button
								type="button"
								onclick={() => togglePlayPause()}
								disabled={!now}
								title={playback.paused ? t('player.play') : t('player.pause')}
								aria-label={playback.paused ? t('player.play') : t('player.pause')}
								class="ease-liquid relative flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/65 bg-white/48 p-1 shadow-[0_10px_24px_rgba(15,15,24,0.16),inset_0_1px_1px_rgba(255,255,255,0.75)] backdrop-blur-md transition-transform duration-400 will-change-transform hover:scale-[1.04] active:scale-95 disabled:opacity-50 dark:border-white/18 dark:bg-white/[0.08] dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
							>
								<div
									use:bindDisc
									class="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#111116] ring-1 ring-white/30 will-change-transform"
								>
									{#if artUrl}
										<img src={smallArtUrl ?? artUrl} alt="" class="h-full w-full object-cover" draggable="false" />
									{:else}
										<div class="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#d9d2f8] via-[#f6d5d9] to-[#f8dec2] dark:from-[#211e33] dark:to-[#12121a]">
											<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-4.5 w-4.5 text-black/30 dark:text-white/35" />
										</div>
									{/if}
									<span
										aria-hidden="true"
										class="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-white/10 via-transparent to-white/25"
									></span>
									<span
										aria-hidden="true"
										class="pointer-events-none absolute left-1/2 top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-white/90 shadow-inner dark:border-white/30 dark:bg-[#14141E]/95"
									></span>
								</div>
							</button>

							<div class="min-w-0 flex-1">
								<Marquee
									text={now?.title ?? t('player.not_playing')}
									class="font-heading text-[14.5px] font-bold leading-snug tracking-tight text-[#111114] dark:text-white"
								/>
								<Marquee
									text={now?.artists ?? 'Reflux'}
									class="mt-0.5 text-[11.5px] font-medium text-neutral-600 dark:text-neutral-300/80"
								/>
							</div>
						</div>

			<!-- Middle: Light Gradient Progress Bar + Tabular Time -->
			{#if now?.live}
				<div class="flex h-7 items-center justify-center">
					<LiveBadge />
				</div>
			{:else}
				<div class="flex flex-col gap-1">
					<div
						role="slider"
						tabindex="0"
						data-tauri-drag-region="false"
						onmousedown={(e) => e.stopPropagation()}
						aria-label={t('a11y.seek')}
						aria-valuemin={0}
						aria-valuemax={Math.round(shownDuration)}
						aria-valuenow={Math.round(shownPosition)}
						onpointerdown={onSeekDown}
						onpointermove={onSeekMove}
						onpointerup={onSeekUp}
						onpointercancel={onSeekUp}
						onkeydown={onSeekKeydown}
						class="group/wave relative flex h-5 w-full cursor-pointer select-none items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
					>
						<div
							class="ease-liquid relative h-[4px] w-full overflow-hidden rounded-full bg-black/15 transition-transform duration-400 will-change-transform group-hover/wave:scale-y-150 dark:bg-white/20 {draggingSeek
								? 'scale-y-150'
								: 'scale-y-100'}"
						>
							<div
								class="light-bar-fill relative h-full overflow-hidden rounded-full"
								style="width: {seekPct * 100}%;"
							>
								<div
									aria-hidden="true"
									class="light-bar-shimmer ease-liquid pointer-events-none absolute inset-y-0 left-0 w-1/2 transition-opacity duration-500 {isPlaying
										? 'opacity-80'
										: 'opacity-0'}"
								></div>
							</div>
						</div>

						{#if now}
							<div
								class="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
								style="left: {seekPct * 100}%;"
							>
								<div
									class="ease-liquid size-2.5 rounded-full bg-white ring-1 ring-black/15 transition-transform duration-400 group-hover/wave:scale-125 dark:ring-white/65 {draggingSeek
										? 'scale-[1.35]'
										: ''}"
									style="box-shadow: 0 0 8px rgba(255,255,255,0.92), 0 0 14px oklch(0.72 0.16 var(--art-h) / 0.7);"
								></div>
							</div>
						{/if}
					</div>
					<div class="flex items-center justify-between text-[10.5px] font-medium tabular-nums text-neutral-600 dark:text-neutral-400">
						<span>{fmt(shownPosition)}</span>
						<span>{fmt(shownDuration)}</span>
					</div>
				</div>
			{/if}

			<!-- Bottom: Balanced Liquid Glass Transport Row -->
			<div class="flex items-center justify-between">
				{#if episode}
					<button
						type="button"
						class={iconBtn}
						onclick={() => skipBy(-SKIP_SECS)}
						aria-label={t('player.skip_back', { seconds: SKIP_SECS })}
						title={t('player.skip_back', { seconds: SKIP_SECS })}
					>
						<HugeiconsIcon icon={Icons.skipBack15} strokeWidth={2.15} class="h-[18px] w-[18px]" />
					</button>
				{:else}
					<button
						type="button"
						class="ease-liquid relative flex size-7 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] {shuffleOn
							? 'text-primary'
							: 'text-neutral-500 dark:text-neutral-400'}"
						onclick={() => api.toggleShuffle()}
						aria-label={t('player.shuffle')}
						aria-pressed={shuffleOn}
					>
						<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="h-[17px] w-[17px]" />
						{#if shuffleOn}
							<span aria-hidden="true" class="pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"></span>
						{/if}
					</button>
				{/if}

				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => skipPrevTrack()}
						disabled={!now}
						aria-label={t('a11y.previous')}
						class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full border border-white/50 bg-white/55 text-[#111114] shadow-xs backdrop-blur-md transition-transform duration-300 hover:scale-105 hover:bg-white/85 active:scale-95 disabled:opacity-40 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
					>
						<HugeiconsIcon icon={Icons.skipBack} strokeWidth={2.15} class="h-4 w-4" />
					</button>

					<button
						type="button"
						onclick={() => togglePlayPause()}
						disabled={!now}
						aria-label={playback.paused ? t('player.play') : t('player.pause')}
						class="group/play elevated-glass-play ease-liquid relative flex size-10 cursor-pointer items-center justify-center overflow-hidden rounded-full border backdrop-blur-xl transition-transform duration-300 hover:scale-[1.06] active:scale-95 disabled:opacity-45"
					>
						<span
							aria-hidden="true"
							class="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/30 via-white/[0.05] to-transparent"
						></span>
						{#if playback.loading}
							<svg
								aria-hidden="true"
								viewBox="0 0 36 36"
								data-raw-svg
								class="pointer-events-none absolute inset-[2px] z-20 h-[calc(100%-4px)] w-[calc(100%-4px)] animate-spin"
								style="animation-duration: 900ms;"
							>
								<circle
									cx="18"
									cy="18"
									r="15.5"
									fill="none"
									stroke="currentColor"
									stroke-opacity="0.22"
									stroke-width="1.8"
								/>
								<circle
									cx="18"
									cy="18"
									r="15.5"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-dasharray="32 98"
								/>
							</svg>
						{/if}
						<HugeiconsIcon
							icon={Icons.pause}
							altIcon={Icons.play}
							showAlt={playback.paused}
							class="relative z-10 h-5 w-5 transition-[opacity,transform] duration-200 {playback.loading ? 'scale-90 opacity-70' : ''} {playback.paused ? 'translate-x-[1.5px]' : ''}"
						/>
					</button>

					<button
						type="button"
						onclick={() => skipNextTrack()}
						disabled={!now}
						aria-label={t('a11y.next')}
						class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full border border-white/50 bg-white/55 text-[#111114] shadow-xs backdrop-blur-md transition-transform duration-300 hover:scale-105 hover:bg-white/85 active:scale-95 disabled:opacity-40 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
					>
						<HugeiconsIcon icon={Icons.skipForward} strokeWidth={2.15} class="h-4 w-4" />
					</button>
				</div>

				{#if episode}
					<button
						type="button"
						class={iconBtn}
						onclick={() => skipBy(SKIP_SECS)}
						aria-label={t('player.skip_forward', { seconds: SKIP_SECS })}
						title={t('player.skip_forward', { seconds: SKIP_SECS })}
					>
						<HugeiconsIcon icon={Icons.skipForward15} strokeWidth={2.15} class="h-[18px] w-[18px]" />
					</button>
				{:else}
					<button
						type="button"
						class="ease-liquid relative flex size-7 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] {repeat !==
						'off'
							? 'text-primary'
							: 'text-neutral-500 dark:text-neutral-400'}"
						onclick={cycleRepeat}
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
						<HugeiconsIcon
							icon={Icons.repeat}
							altIcon={Icons.repeatOne}
							showAlt={repeat === 'one'}
							strokeWidth={2.15}
							class="h-[17px] w-[17px]"
						/>
						{#if repeat !== 'off'}
							<span aria-hidden="true" class="pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"></span>
						{/if}
					</button>
				{/if}
			</div>
		</div>

		<!-- Right Column (~55%): Utility Actions + 3-Line Live Liquid Lyrics / Queue Toggle View -->
		<div class="relative z-10 flex min-w-0 flex-1 flex-col border-l border-black/[0.06] p-3.5 dark:border-white/[0.08]">
			<!-- Top Utility Row: [Lyrics | Queue] pill on left, Heart / Volume / Compact / Back-to-main on right -->
			<div class="flex items-center justify-between gap-1.5">
				<div class="flex shrink-0 items-center rounded-full border border-black/[0.06] bg-white/55 p-0.5 backdrop-blur-md dark:border-white/[0.1] dark:bg-white/[0.06]">
					<button
						type="button"
						onclick={() => (tab = 'lyrics')}
						title={t('player.lyrics')}
						aria-label={t('player.lyrics')}
						aria-pressed={tab === 'lyrics'}
						class="ease-liquid flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-semibold transition-[transform,background-color,color,box-shadow] duration-200 {tab ===
						'lyrics'
							? 'bg-[#111114] text-white shadow-xs dark:bg-primary dark:text-primary-foreground'
							: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
					>
						<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="h-3.5 w-3.5 shrink-0" />
						{#if tab === 'lyrics'}
							<span>Lyrics</span>
						{/if}
					</button>
					<button
						type="button"
						onclick={() => (tab = 'queue')}
						title={t('player.queue')}
						aria-label={t('player.queue')}
						aria-pressed={tab === 'queue'}
						class="ease-liquid flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-semibold transition-[transform,background-color,color,box-shadow] duration-200 {tab ===
						'queue'
							? 'bg-[#111114] text-white shadow-xs dark:bg-primary dark:text-primary-foreground'
							: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
					>
						<HugeiconsIcon icon={Icons.queue} strokeWidth={2.15} class="h-3.5 w-3.5 shrink-0" />
						{#if tab === 'queue'}
							<span>Queue</span>
						{/if}
					</button>
				</div>

				<div class="relative flex items-center gap-0.5">
					{#if likeable}
						<button
							type="button"
							class={iconBtn}
							onclick={toggleLike}
							aria-label={playback.rating === 'like'
								? t('player.remove_from_liked')
								: t('player.save_to_liked')}
						>
							<span
								class="flex"
								class:animate-heart-pop={justLiked}
								onanimationend={() => (justLiked = false)}
							>
								<HugeiconsIcon
									icon={Icons.heart}
									strokeWidth={2.15}
									class="h-4 w-4 {playback.rating === 'like'
										? 'fill-current text-rose-500 dark:text-primary'
										: ''}"
								/>
							</span>
						</button>
					{/if}

					<!-- Expandable Volume Hover Pill -->
					<div
						class="relative flex items-center"
						role="group"
						data-tauri-drag-region="false"
						aria-label={t('a11y.volume')}
						onpointerenter={() => (volHover = true)}
						onpointerleave={() => (volHover = false)}
					>
						{#if volOpen}
							<div
								transition:fade={{ duration: 180 }}
								class="liquid-glass-surface absolute right-7 top-1/2 z-30 flex h-7 -translate-y-1/2 items-center rounded-full border border-white/60 bg-white/94 px-2.5 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#191926]/95"
							>
								<input
									type="range"
									class="range reflux-seek w-18 min-w-0"
									style="--pct:{playback.volume}%"
									min="0"
									max="100"
									value={playback.volume}
									onmousedown={(e) => e.stopPropagation()}
									onpointerdown={() => (volDragging = true)}
									oninput={(e) => dragVolume(Number(e.currentTarget.value))}
									onchange={(e) => commitVolume(Number(e.currentTarget.value))}
									onwheel={wheelVolume}
									aria-label={t('a11y.volume')}
								/>
							</div>
						{/if}
						<button
							type="button"
							class={iconBtn}
							onclick={toggleMute}
							aria-label={playback.volume === 0 ? t('player.unmute') : t('player.mute')}
						>
							{#if playback.volume === 0}
								<HugeiconsIcon icon={Icons.volumeMute} strokeWidth={2.15} class="h-4 w-4" />
							{:else if playback.volume < 50}
								<HugeiconsIcon icon={Icons.volumeLow} strokeWidth={2.15} class="h-4 w-4" />
							{:else}
								<HugeiconsIcon icon={Icons.volumeHigh} strokeWidth={2.15} class="h-4 w-4" />
							{/if}
						</button>
					</div>

					<button
						type="button"
						class={iconBtn}
						onclick={() => setCompact(true)}
						title={t('player.mini_shrink')}
						aria-label={t('player.mini_shrink')}
					>
						<HugeiconsIcon icon={Icons.shrink} strokeWidth={2.15} class="h-3.5 w-3.5" />
					</button>

					<button
						type="button"
						class={iconBtn}
						onclick={closeToMain}
						title={t('common.back')}
						aria-label={t('common.back')}
					>
						<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="h-3.5 w-3.5" />
					</button>
				</div>
			</div>

			<!-- Right Content Pane: Synced 3-Line Live Liquid Lyrics or Queue -->
			{#if tab === 'lyrics'}
				<div
					class="relative mt-2 flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/45 bg-white/38 px-3 py-1.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] backdrop-blur-md dark:border-white/[0.08] dark:bg-white/[0.04]"
					style="mask-image: linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%); -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%);"
				>
					{#if waitState.waiting}
						<LyricsWaitDots paused={playback.paused} tone="accent" size="sm" />
					{:else if hasLyrics && activeLine}
						{#key `${now?.videoId}:${activeIdx}:${lyricsEffect}`}
							{#if lyricsEffect === 'soft-focus'}
								<div
									in:fade={{ duration: 480, easing: cubicInOut }}
									out:fade={{ duration: 340, easing: cubicInOut }}
									class="absolute inset-x-3 flex flex-col items-center justify-center gap-1 text-center"
								>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/42 blur-[0.45px]">
										{prevLine}
									</p>
									<p class="line-clamp-2 font-heading text-[13.5px] font-semibold leading-snug tracking-tight text-foreground/92 blur-[0.15px]">
										{activeLine}
									</p>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/42 blur-[0.45px]">
										{nextLine}
									</p>
								</div>
							{:else if lyricsEffect === 'spotlight'}
								<div
									in:fly={{ y: 12, duration: 400, easing: cubicOut }}
									out:fly={{ y: -12, duration: 260, easing: cubicOut }}
									class="absolute inset-x-3 flex flex-col items-center justify-center gap-1 text-center"
								>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/40">
										{prevLine}
									</p>
									<p
										class="line-clamp-2 scale-[1.03] font-heading text-[13.5px] font-extrabold leading-snug tracking-tight text-primary"
										style="filter: drop-shadow(0 0 10px color-mix(in oklab, var(--primary) 42%, transparent));"
									>
										{activeLine}
									</p>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/40">
										{nextLine}
									</p>
								</div>
							{:else if lyricsEffect === 'clean-fade'}
								<div
									in:fly={{ y: 8, duration: 320, easing: cubicOut }}
									out:fly={{ y: -8, duration: 220, easing: cubicOut }}
									class="absolute inset-x-3 flex flex-col items-center justify-center gap-1 text-center"
								>
									<p class="min-h-[15px] line-clamp-1 text-[11px] leading-tight text-foreground/42">
										{prevLine}
									</p>
									<p class="line-clamp-2 font-sans text-[13.5px] font-semibold leading-snug text-foreground/90">
										{activeLine}
									</p>
									<p class="min-h-[15px] line-clamp-1 text-[11px] leading-tight text-foreground/42">
										{nextLine}
									</p>
								</div>
							{:else}
								<div
									in:fly={{ y: 12, duration: 440, easing: cubicOut }}
									out:fly={{ y: -12, duration: 320, easing: cubicOut }}
									class="absolute inset-x-3 flex flex-col items-center justify-center gap-1 text-center"
								>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/42">
										{prevLine}
									</p>
									<p class="line-clamp-2 font-heading text-[13.5px] font-bold leading-snug tracking-tight text-foreground">
										{activeLine}
									</p>
									<p class="min-h-[15px] line-clamp-1 text-[11px] font-medium leading-tight text-foreground/42">
										{nextLine}
									</p>
								</div>
							{/if}
						{/key}
					{:else}
						<div class="flex flex-col items-center gap-1.5 px-2 text-center text-neutral-500 dark:text-neutral-400">
							<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-4 w-4 opacity-50" />
							<span class="line-clamp-2 text-[11px] font-medium leading-snug">{t('lyrics.none_found')}</span>
						</div>
					{/if}
				</div>
			{:else}
				<div
					class="mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-hidden"
					style="mask-image: linear-gradient(to bottom, #000 0%, #000 80%, transparent 100%); -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 80%, transparent 100%);"
				>
					{#each upcoming as { item, index } (item.video_id + index)}
						<button
							type="button"
							class="ease-liquid flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-1.5 py-1 text-left transition-colors duration-250 hover:bg-white/65 dark:hover:bg-white/[0.08]"
							onclick={() => api.playIndex(index)}
							title={item.title}
						>
							{#if item.thumbnail}
								<img
									src={thumb(item.thumbnail, 64)}
									alt=""
									style="max-width:none"
									class="h-6 w-6 shrink-0 rounded-md object-cover shadow-2xs"
								/>
							{:else}
								<div class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-black/[0.06] text-neutral-400 dark:bg-white/[0.08]">
									<LogoMark class="size-4" />
								</div>
							{/if}
							<div class="min-w-0 flex-1">
								<div class="truncate text-[11.5px] font-semibold leading-tight text-[#111114] dark:text-white">
									{item.title}
								</div>
								<div class="truncate text-[10px] leading-tight text-neutral-500 dark:text-neutral-400">
									{item.artists}
								</div>
							</div>
						</button>
					{:else}
						<div class="flex flex-1 items-center justify-center text-[11px] text-neutral-500 dark:text-neutral-400">
							{t('player.empty_queue')}
						</div>
					{/each}
				</div>
			{/if}
		</div>
				{/if}
			</div>
		{/key}
	</div>
</div>
