<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { cubicInOut, cubicOut } from 'svelte/easing';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import * as api from '$lib/api';
	import type { BrowseItem, HomePage } from '$lib/api';
	import { getCached } from '$lib/pagecache';
	import {
		commitVolume,
		dragVolume,
		formatSleepCountdown,
		library,
		personal,
		playback,
		playQueueIndex,
		seekTo,
		setSleepTimer,
		skipNextTrack,
		skipPrevTrack,
		sleepTimer,
		toggleNowPlayingRating,
		togglePlayPause,
		ui,
		type SleepTimerPreset
	} from '$lib/player.svelte';
	import * as Popover from '$lib/components/ui/popover';
	import { QUEUE_ROW_MIME } from '$lib/dnd';
	import { moveTarget } from '$lib/queue';
	import { lt } from '$lib/lt.svelte';
	import { openItem, playItem } from '$lib/browse';
	import { recentItems } from '$lib/personal';
	import { appVisibility, appearance } from '$lib/theme.svelte';
	import { thumb } from '$lib/thumb';
	import { lyricsFor, nowLyrics, setNowLyrics } from '$lib/nowlyrics.svelte';
	import { getLyricsWaitState } from '$lib/lyricswait';
	import { t } from '$lib/i18n.svelte';
	import { smoothScroll } from '$lib/smoothscroll';
	import { liquidMorph } from '$lib/transitions';
	import ArtistLine from './ArtistLine.svelte';
	import KaraokeLiveLyrics from './KaraokeLiveLyrics.svelte';
	import LyricsWaitDots from './LyricsWaitDots.svelte';
	import Marquee from './Marquee.svelte';

	export type PlayerMode = 'sidebar' | 'mini' | 'fullscreen';

	let {
		mode = 'sidebar',
		onModeChange,
		onToggleQueue,
		queueOpen = false,
		onToggleLyrics,
		lyricsOpen = false,
		onToggleComments,
		commentsOpen = false
	}: {
		mode?: PlayerMode;
		onModeChange: (next: PlayerMode) => void;
		onToggleQueue: () => void;
		queueOpen?: boolean;
		onToggleLyrics: () => void;
		lyricsOpen?: boolean;
		onToggleComments: () => void;
		commentsOpen?: boolean;
	} = $props();

	const repeat = $derived(playback.queue.repeat ?? 'off');
	const shuffleOn = $derived(playback.queue.shuffle ?? false);
	const artUrl = $derived(playback.now?.thumbnail ? thumb(playback.now.thumbnail, 600) : null);
	const smallArtUrl = $derived(playback.now?.thumbnail ? thumb(playback.now.thumbnail, 200) : null);

	// Seeking state
	let seekDrag = $state<number | null>(null);
	let lastSeek = $state<number | null>(null);
	let lastSeekTrack = '';
	$effect(() => {
		const id = playback.now?.videoId ?? '';
		if (id !== lastSeekTrack) {
			lastSeekTrack = id;
			lastSeek = null;
			seekDrag = null;
		}
	});
	$effect(() => {
		if (lastSeek !== null && Math.abs(playback.position - lastSeek) < 2) lastSeek = null;
	});

	const shownPosition = $derived(seekDrag ?? lastSeek ?? playback.position);
	const shownDuration = $derived(playback.duration);
	const seekPct = $derived(shownDuration > 0 ? Math.min(1, Math.max(0, shownPosition / shownDuration)) : 0);
	const isPlaying = $derived(!!playback.now && !playback.paused);

	function fmt(s: number) {
		if (!Number.isFinite(s) || s < 0) return '0:00';
		const m = Math.floor(s / 60);
		const sec = Math.floor(s % 60);
		return `${m}:${sec.toString().padStart(2, '0')}`;
	}

	let draggingWave = $state(false);
	let waveHoverPct = $state<number | null>(null);
	const waveTooltipPct = $derived(draggingWave ? seekPct : waveHoverPct);
	const waveTooltipTime = $derived(waveTooltipPct !== null ? waveTooltipPct * shownDuration : 0);

	function pctFromPointer(e: PointerEvent, el: HTMLElement): number {
		const rect = el.getBoundingClientRect();
		if (rect.width <= 0) return 0;
		return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
	}
	function onWaveDown(e: PointerEvent) {
		if (!playback.now || shownDuration <= 0) return;
		const el = e.currentTarget as HTMLElement;
		draggingWave = true;
		el.setPointerCapture(e.pointerId);
		const pct = pctFromPointer(e, el);
		waveHoverPct = pct;
		seekDrag = pct * shownDuration;
	}
	function onWaveMove(e: PointerEvent) {
		if (!playback.now || shownDuration <= 0) return;
		const el = e.currentTarget as HTMLElement;
		const pct = pctFromPointer(e, el);
		waveHoverPct = pct;
		if (draggingWave) {
			seekDrag = pct * shownDuration;
		}
	}
	function onWaveUp(e: PointerEvent) {
		if (!draggingWave) return;
		draggingWave = false;
		const el = e.currentTarget as HTMLElement;
		const target = pctFromPointer(e, el) * shownDuration;
		seekDrag = null;
		if (shownDuration > 0) {
			if (target < 0.75) resetVinylAngle();
			lastSeek = target;
			seekTo(target);
		}
	}
	function onWaveLeave() {
		if (!draggingWave) waveHoverPct = null;
	}
	function onWaveKeydown(e: KeyboardEvent) {
		if (!playback.now || shownDuration <= 0) return;
		const step = e.shiftKey ? 15 : 5;
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
			e.preventDefault();
			const target = Math.min(shownDuration, shownPosition + step);
			lastSeek = target;
			seekTo(target);
		} else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
			e.preventDefault();
			const target = Math.max(0, shownPosition - step);
			if (target < 0.75) resetVinylAngle();
			lastSeek = target;
			seekTo(target);
		}
	}

	// Turntable rotation driver for the Mini Player vinyl disc:
	// - Rotates smoothly & slowly (22 deg/s) while playing via rAF (immune to CSS animation quirks)
	// - Freezes at the EXACT angle when paused (zero snapback)
	// - Resets to 0deg ONLY when switching tracks or seeking back to 0:00
	let miniVinylEl = $state<HTMLDivElement | null>(null);
	let vinylAngle = 0;
	let vinylTrackId = '';
	let prevVinylPos = 0;

	function applyVinylTransform() {
		if (miniVinylEl) {
			miniVinylEl.style.transform = `rotate3d(0, 0, 1, ${vinylAngle.toFixed(2)}deg)`;
		}
	}

	function resetVinylAngle() {
		vinylAngle = 0;
		applyVinylTransform();
	}

	function bindMiniVinyl(node: HTMLDivElement) {
		miniVinylEl = node;
		applyVinylTransform();
		return {
			destroy() {
				if (miniVinylEl === node) miniVinylEl = null;
			}
		};
	}

	$effect(() => {
		const id = playback.now?.videoId ?? '';
		if (id !== vinylTrackId) {
			vinylTrackId = id;
			prevVinylPos = 0;
			resetVinylAngle();
		}
	});

	$effect(() => {
		const pos = playback.position;
		// Detect external seek back to 0:00 (e.g. restarting current song from keyboard/mpv)
		if (pos < 0.75 && prevVinylPos > 2.0) {
			resetVinylAngle();
		}
		prevVinylPos = pos;
	});

	$effect(() => {
		const el = miniVinylEl;
		if (!el || !isPlaying || !appVisibility.visible) return;
		let raf = 0;
		let last = performance.now();
		const DEG_PER_SEC = 22; // ~16.4s per full rotation: calm, slow vinyl spin
		function step(now: number) {
			const dt = Math.min((now - last) / 1000, 0.1);
			last = now;
			vinylAngle = (vinylAngle + dt * DEG_PER_SEC) % 360;
			el!.style.transform = `rotate3d(0, 0, 1, ${vinylAngle.toFixed(2)}deg)`;
			raf = requestAnimationFrame(step);
		}
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});

	// Volume (Liquid Pill Slider + Mute)
	let showVol = $state(false);
	let draggingVol = $state(false);
	let unmuteTo = 80;
	let volWheelTimer: ReturnType<typeof setTimeout> | undefined;
	function clampVol(raw: number): number {
		const v = Math.round(Math.min(100, Math.max(0, raw)));
		if (v > 0) unmuteTo = v;
		return v;
	}
	function onVolDown(e: PointerEvent) {
		const el = e.currentTarget as HTMLElement;
		draggingVol = true;
		el.setPointerCapture(e.pointerId);
		dragVolume(clampVol(pctFromPointer(e, el) * 100));
	}
	function onVolMove(e: PointerEvent) {
		if (!draggingVol) return;
		const el = e.currentTarget as HTMLElement;
		dragVolume(clampVol(pctFromPointer(e, el) * 100));
	}
	function onVolUp(e: PointerEvent) {
		if (!draggingVol) return;
		draggingVol = false;
		const el = e.currentTarget as HTMLElement;
		commitVolume(clampVol(pctFromPointer(e, el) * 100));
	}
	function onVolKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
			e.preventDefault();
			commitVolume(clampVol(playback.volume + 5));
		} else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
			e.preventDefault();
			commitVolume(clampVol(playback.volume - 5));
		}
	}
	function onVolWheel(e: WheelEvent) {
		e.preventDefault();
		const next = clampVol(playback.volume + (e.deltaY < 0 ? 5 : -5));
		dragVolume(next);
		clearTimeout(volWheelTimer);
		volWheelTimer = setTimeout(() => commitVolume(playback.volume), 350);
	}
	function toggleMute() {
		const next =
			playback.volume > 0 ? ((unmuteTo = playback.volume), 0) : unmuteTo || 80;
		commitVolume(next);
	}

	function cycleRepeat() {
		const next = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
		api.setRepeat(next);
	}

	function toggleLike() {
		const id = playback.now?.videoId;
		if (!id || api.isLocalId(id)) return;
		toggleNowPlayingRating();
	}

	// Live Lyrics for Editorial Fullscreen view
	$effect(() => {
		const now = playback.now;
		if (!now || now.streamClient === 'loading' || nowLyrics.id === now.videoId) return;
		lyricsFor(now).then(
			(l) => setNowLyrics(now.videoId, l),
			() => {}
		);
	});
	$effect(() => {
		const sub = api.onLyricsUpdated((id) => {
			const now = playback.now;
			if (now?.videoId === id) {
				lyricsFor(now, true).then(
					(l) => setNowLyrics(id, l),
					() => {}
				);
			}
		});
		return () => void sub.then((u) => u());
	});

	const lyrics = $derived(nowLyrics.id === playback.now?.videoId ? nowLyrics.lyrics : null);
	const hasLyrics = $derived(!!(lyrics && !lyrics.instrumental && lyrics.lines.length > 0));
	let showCoverLyrics = $state(true);
	let showMiniLyrics = $state(true);

	// Synced 1-2 line Live Lyrics state for the Mini Player
	const miniActiveIdx = $derived.by(() => {
		if (!hasLyrics || !lyrics) return -1;
		const list = lyrics.lines;
		if (!lyrics.synced) return 0;
		const ms = shownPosition * 1000 - (lyrics.offset_ms ?? 0);
		let idx = -1;
		for (let i = 0; i < list.length; i++) {
			const tMs = list[i].time_ms;
			if (tMs === undefined) continue;
			if (tMs > ms) break;
			idx = i;
		}
		return idx;
	});
	const miniCurrentLine = $derived.by(() => {
		if (!hasLyrics || !lyrics) return '';
		const idx = miniActiveIdx >= 0 ? miniActiveIdx : 0;
		return lyrics.lines[idx]?.text ?? '';
	});
	const miniWaitState = $derived(
		getLyricsWaitState(
			lyrics,
			shownPosition * 1000 - (lyrics?.offset_ms ?? 0),
			miniActiveIdx
		)
	);

	// Suggested playlists / albums for Fullscreen right-column 2x2 disc grid
	const suggestedDiscs = $derived.by(() => {
		const out: BrowseItem[] = [];
		const seen = new Set<string>();
		const pushUnique = (item: BrowseItem) => {
			if (out.length >= 4 || !item.thumbnail || seen.has(item.id)) return;
			if (item.kind !== 'playlist' && item.kind !== 'album') return;
			seen.add(item.id);
			out.push(item);
		};
		for (const item of library.items) pushUnique(item);
		for (const item of library.albums) pushUnique(item);
		for (const item of personal.picks) pushUnique(item);
		for (const item of recentItems(personal, 24)) pushUnique(item);
		if (out.length < 4 && mode === 'fullscreen') {
			const cachedHome = getCached<HomePage>('home');
			for (const sec of cachedHome?.sections ?? []) {
				for (const item of sec.items) {
					pushUnique(item);
					if (out.length >= 4) break;
				}
				if (out.length >= 4) break;
			}
		}
		return out;
	});

	const queueItems = $derived(playback.queue.items ?? []);
	const currentQueueIndex = $derived(playback.queue.currentIndex ?? -1);
	const canEditQueue = $derived(lt.role !== 'guest');

	let fsDragFrom = $state<number | null>(null);
	let fsDropAt = $state<number | null>(null);
	const canDragFsRow = (idx: number) => canEditQueue && idx > currentQueueIndex;

	function onFsDragStart(e: DragEvent, idx: number) {
		if (!e.dataTransfer || !canDragFsRow(idx)) return;
		e.dataTransfer.setData(QUEUE_ROW_MIME, String(idx));
		e.dataTransfer.effectAllowed = 'move';
		fsDragFrom = idx;
	}
	function onFsDragOver(e: DragEvent, idx: number) {
		if (fsDragFrom === null || !e.dataTransfer?.types.includes(QUEUE_ROW_MIME)) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		fsDropAt = e.clientY < r.top + r.height / 2 ? idx : idx + 1;
	}
	function onFsDrop() {
		const to = fsDragFrom !== null && fsDropAt !== null ? moveTarget(fsDragFrom, fsDropAt) : null;
		if (to !== null) api.moveInQueue(fsDragFrom!, to);
		fsDragFrom = null;
		fsDropAt = null;
	}
	function onFsDragEnd() {
		fsDragFrom = null;
		fsDropAt = null;
	}

	let sleepMenuOpen = $state(false);
	const SLEEP_OPTIONS: { preset: SleepTimerPreset; label: string }[] = [
		{ preset: 15, label: '15 phút' },
		{ preset: 30, label: '30 phút' },
		{ preset: 45, label: '45 phút' },
		{ preset: 60, label: '1 tiếng' },
		{ preset: 'end-of-track', label: 'Dừng sau khi phát hết bài này' }
	];
	function pickSleep(preset: SleepTimerPreset) {
		setSleepTimer(preset);
		sleepMenuOpen = false;
	}

	let showFullscreenLyrics = $state(true);

	function onFullscreenKey(e: KeyboardEvent) {
		if (mode === 'fullscreen' && e.key === 'Escape' && !ui.fullLyricsOpen) {
			e.preventDefault();
			onModeChange('sidebar');
		}
	}
</script>

<svelte:window onkeydown={onFullscreenKey} ondragend={onFsDragEnd} />

{#snippet sleepTimerControl(tone: 'default' | 'on-art' = 'default', compactBtn = false)}
	{@const active = sleepTimer.mode !== 'off'}
	<Popover.Root bind:open={sleepMenuOpen}>
		<Popover.Trigger
			title="Hẹn giờ tắt nhạc"
			aria-label="Hẹn giờ tắt nhạc"
			class="ease-liquid relative inline-flex cursor-pointer items-center justify-center gap-0 rounded-full transition-[transform,color,background-color] duration-[220ms] hover:scale-105 active:scale-[0.97] {compactBtn
				? 'h-7 px-1.5'
				: 'h-8 px-2'} {tone === 'on-art'
				? active
					? 'bg-white/22 text-[#D4F258]'
					: 'text-white/80 hover:bg-white/14'
				: active
					? 'bg-primary/12 text-primary'
					: 'text-neutral-500 hover:bg-black/[0.05] dark:text-neutral-400 dark:hover:bg-white/[0.1]'}"
		>
			<HugeiconsIcon icon={Icons.clock} strokeWidth={2.15} class={compactBtn ? 'size-4' : 'size-[17px]'} />
			<span
				aria-hidden={!active}
				class="inline-flex items-center overflow-hidden whitespace-nowrap font-mono text-[10px] font-bold tabular-nums transition-[max-width,opacity,margin-left] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] {active
					? 'ml-1 max-w-14 opacity-100'
					: 'ml-0 max-w-0 opacity-0'}"
			>
				{sleepTimer.mode === 'end-of-track'
					? '1 bài'
					: active
						? formatSleepCountdown(sleepTimer.remainingSecs)
						: ''}
			</span>
		</Popover.Trigger>
		<Popover.Content
			side="top"
			align="end"
			sideOffset={8}
			class="w-60 rounded-2xl border border-white/70 bg-white/92 p-1.5 text-[#111114] shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-[#151824]/95 dark:text-white"
		>
			<div class="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
				Hẹn giờ tắt nhạc
			</div>
			<div class="flex flex-col gap-0.5">
				{#each SLEEP_OPTIONS as opt (String(opt.preset))}
					{@const chosen = sleepTimer.preset === opt.preset && sleepTimer.mode !== 'off'}
					<button
						type="button"
						onclick={() => pickSleep(opt.preset)}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-[background-color,color,transform] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {chosen
							? 'bg-primary/12 font-semibold text-primary'
							: 'hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'}"
					>
						<span>{opt.label}</span>
						{#if chosen}
							<HugeiconsIcon icon={Icons.check} strokeWidth={2.3} class="size-3.5 text-primary" />
						{/if}
					</button>
				{/each}
				{#if active}
					<div class="my-1 h-px bg-black/[0.06] dark:bg-white/[0.08]"></div>
					<button
						type="button"
						onclick={() => pickSleep('off')}
						class="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-destructive transition-[background-color,color,transform] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-destructive/10 active:scale-[0.98]"
					>
						<span>Tắt hẹn giờ</span>
						<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-3.5" />
					</button>
				{/if}
			</div>
		</Popover.Content>
	</Popover.Root>
{/snippet}

<!-- Dynamic 3-state Speaker Icon (separate branches so HugeiconsIcon re-mounts cleanly) -->
{#snippet speakerIcon(cls: string)}
	{#if playback.volume === 0}
		<HugeiconsIcon icon={Icons.volumeMute} strokeWidth={2.15} class={cls} />
	{:else if playback.volume < 50}
		<HugeiconsIcon icon={Icons.volumeLow} strokeWidth={2.15} class={cls} />
	{:else}
		<HugeiconsIcon icon={Icons.volumeHigh} strokeWidth={2.15} class={cls} />
	{/if}
{/snippet}

<!-- Light Gradient Progress Bar (straight rounded-full 4px -> 6px on hover, glowing light gradient + subtle shimmer) -->
{#snippet liquidWaveBar(timeClass: string, tone: 'default' | 'on-art' = 'default')}
	<div class="flex flex-col gap-1.5">
		<div
			role="slider"
			tabindex="0"
			aria-label={t('player.seek')}
			aria-valuemin={0}
			aria-valuemax={Math.round(shownDuration)}
			aria-valuenow={Math.round(shownPosition)}
			onpointerdown={onWaveDown}
			onpointermove={onWaveMove}
			onpointerup={onWaveUp}
			onpointercancel={onWaveUp}
			onpointerleave={onWaveLeave}
			onkeydown={onWaveKeydown}
			class="group/wave relative flex h-7 w-full cursor-pointer select-none items-center rounded-full outline-none focus-visible:ring-2 {tone ===
			'on-art'
				? 'focus-visible:ring-white/55'
				: 'focus-visible:ring-[#111114]/30 dark:focus-visible:ring-[#D4F258]/40'}"
		>
			<!-- Floating hover / drag timestamp tooltip -->
			{#if waveTooltipPct !== null && shownDuration > 0}
				<div
					transition:fade={{ duration: 220, easing: cubicInOut }}
					class="pointer-events-none absolute -top-7 z-30 -translate-x-1/2 rounded-full border border-white/60 bg-white/88 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#111114] shadow-[0_6px_18px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/15 dark:bg-[#161622]/92 dark:text-white"
					style="left: {Math.min(92, Math.max(8, waveTooltipPct * 100))}%;"
				>
					{fmt(waveTooltipTime)}
				</div>
			{/if}

			<!-- Frosted glass track (4px -> smoothly expands to 6px on hover/drag via GPU scaleY, zero reflow) -->
			<div
				class="ease-liquid relative h-[4px] w-full rounded-full transition-transform duration-500 will-change-transform group-hover/wave:scale-y-150 {tone ===
				'on-art'
					? 'bg-white/25 ring-1 ring-inset ring-white/15'
					: 'overflow-hidden bg-black/15 dark:bg-white/20'} {draggingWave
					? 'scale-y-150'
					: 'scale-y-100'}"
			>
				<!-- Light Gradient Played Fill -->
				<div
					class="{tone === 'on-art'
						? `bg-gradient-to-r from-white/85 to-white shadow-[0_0_10px_rgba(255,255,255,0.45)] ${seekPct > 0 ? '' : 'opacity-0'}`
						: 'light-bar-fill'} relative h-full overflow-hidden rounded-full"
					style="width: {seekPct * 100}%;"
				>
					<!-- Ultra-gentle slow light shimmer while playing -->
					<div
						aria-hidden="true"
						class="light-bar-shimmer ease-liquid pointer-events-none absolute inset-y-0 left-0 w-1/2 transition-opacity duration-500 {isPlaying
							? 'opacity-80'
							: 'opacity-0'}"
					></div>
				</div>
			</div>

			<!-- Glowing Light Orb Playhead -->
			{#if playback.now}
				<div
					class="pointer-events-none absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
					style="left: {seekPct * 100}%;"
				>
					<div
						class="ease-liquid size-3 rounded-full bg-white transition-transform duration-500 will-change-transform group-hover/wave:scale-125 {tone ===
						'on-art'
							? 'ring-1 ring-black/10'
							: 'ring-1 ring-black/15 dark:ring-white/65'} {draggingWave
							? 'scale-[1.35]'
							: ''}"
						style={tone === 'on-art'
							? 'box-shadow: 0 0 10px rgba(255, 255, 255, 0.9), 0 2px 6px rgba(0, 0, 0, 0.34);'
							: 'box-shadow: 0 0 10px rgba(255, 255, 255, 0.92), 0 0 18px oklch(0.72 0.16 var(--art-h) / 0.7), 0 2px 6px rgba(0,0,0,0.18);'}
					></div>
				</div>
			{/if}
		</div>

		<div class="flex items-center justify-between font-medium tabular-nums {timeClass}">
			<span class="inline-flex items-center gap-1.5">
				<span>{fmt(shownPosition)}</span>
				{#if playback.now}
					<span
						aria-hidden="true"
						class="inline-flex h-2.5 items-end gap-[2px] {isPlaying ? 'is-playing' : ''}"
					>
						<span class="mini-eq-bar h-full w-[2px] rounded-full {tone === 'on-art' ? 'bg-white/85' : 'bg-primary'}"></span>
						<span class="mini-eq-bar h-full w-[2px] rounded-full {tone === 'on-art' ? 'bg-white/85' : 'bg-primary'}"></span>
						<span class="mini-eq-bar h-full w-[2px] rounded-full {tone === 'on-art' ? 'bg-white/85' : 'bg-primary'}"></span>
						<span class="mini-eq-bar h-full w-[2px] rounded-full {tone === 'on-art' ? 'bg-white/85' : 'bg-primary'}"></span>
					</span>
				{/if}
			</span>
			<span>{fmt(shownDuration)}</span>
		</div>
	</div>
{/snippet}

<!-- Minimalist Elevated Frosted Glass Transport Cluster (Clean Prev/Next + Elevated Frosted Play/Pause) -->
{#snippet vinylTransport(variant: 'sidebar' | 'mini' | 'fullscreen')}
	{@const sideSize = variant === 'mini' ? 'size-9' : 'size-10'}
	{@const playSize = variant === 'mini' ? 'size-11' : variant === 'fullscreen' ? 'size-13' : 'size-14'}
	{@const sideIcon = variant === 'mini' ? 'h-4 w-4' : 'h-5 w-5'}
	{@const playIcon = variant === 'mini' ? 'h-5 w-5' : 'h-[22px] w-[22px]'}
	<div class="flex items-center gap-3 px-1 py-0.5">
		<!-- Previous: Minimalist Frosted Glass -->
		<button
			type="button"
			onclick={() => skipPrevTrack()}
			disabled={!playback.now}
			aria-label={t('player.previous')}
			class="ease-liquid flex {sideSize} cursor-pointer items-center justify-center rounded-full border border-white/50 bg-white/55 text-[#111114] shadow-[0_6px_18px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md transition-[transform,background-color,opacity] duration-500 will-change-transform hover:scale-[1.06] hover:bg-white/82 active:scale-95 disabled:opacity-40 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:shadow-[0_6px_18px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.14)] dark:hover:bg-white/[0.16]"
		>
			<HugeiconsIcon icon={Icons.skipBack} strokeWidth={2.15} class={sideIcon} />
		</button>

		<!-- Play / Pause: Elevated Frosted Glass Sphere synced with active Theme accent + matching glow -->
		<button
			type="button"
			data-play-button
			onclick={() => togglePlayPause()}
			disabled={!playback.now}
			aria-label={playback.paused ? t('player.play') : t('player.pause')}
			class="group/play elevated-glass-play ease-liquid relative flex {playSize} cursor-pointer items-center justify-center overflow-hidden rounded-full border text-primary-foreground backdrop-blur-xl transition-[transform,opacity] duration-500 will-change-transform hover:-translate-y-[1px] hover:scale-[1.05] active:scale-95 disabled:opacity-40"
		>
			<!-- Subtle frosted dome specular reflection -->
			<span
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/32 via-white/[0.06] to-transparent dark:from-white/28"
			></span>
			<!-- GPU-only hover highlight sheen (opacity only, never animates box-shadow) -->
			<span
				aria-hidden="true"
				class="ease-liquid pointer-events-none absolute inset-0 rounded-full bg-white/12 opacity-0 transition-opacity duration-500 group-hover/play:opacity-100"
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
				class="relative z-10 {playIcon} transition-[opacity,transform] duration-200 {playback.loading ? 'scale-90 opacity-70' : ''} {playback.paused ? 'translate-x-[1.5px]' : ''}"
			/>
		</button>

		<!-- Next: Minimalist Frosted Glass -->
		<button
			type="button"
			onclick={() => skipNextTrack()}
			disabled={!playback.now}
			aria-label={t('player.next')}
			class="ease-liquid flex {sideSize} cursor-pointer items-center justify-center rounded-full border border-white/50 bg-white/55 text-[#111114] shadow-[0_6px_18px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md transition-[transform,background-color,opacity] duration-500 will-change-transform hover:scale-[1.06] hover:bg-white/82 active:scale-95 disabled:opacity-40 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:shadow-[0_6px_18px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.14)] dark:hover:bg-white/[0.16]"
		>
			<HugeiconsIcon icon={Icons.skipForward} strokeWidth={2.15} class={sideIcon} />
		</button>
	</div>
{/snippet}

<!-- Liquid Pill Volume Slider (expands smoothly via GPU scaleY on hover, thumb dot appears on hover/drag) -->
{#snippet liquidVolumeSlider(widthClass: string, tone: 'default' | 'on-art' = 'default')}
	<div
		role="slider"
		tabindex="0"
		aria-label={t('player.volume')}
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={playback.volume}
		onpointerdown={onVolDown}
		onpointermove={onVolMove}
		onpointerup={onVolUp}
		onpointercancel={onVolUp}
		onkeydown={onVolKeydown}
		onwheel={onVolWheel}
		class="group/vol relative flex h-6 cursor-pointer select-none items-center rounded-full outline-none focus-visible:ring-2 {tone ===
		'on-art'
			? 'focus-visible:ring-white/55'
			: 'focus-visible:ring-[#111114]/25 dark:focus-visible:ring-[#D4F258]/40'} {widthClass}"
	>
		<!-- Frosted glass pill track -->
		<div
			class="ease-liquid relative h-1.5 w-full rounded-full transition-transform duration-500 will-change-transform group-hover/vol:scale-y-[1.35] {tone ===
			'on-art'
				? 'bg-white/25 ring-1 ring-inset ring-white/15'
				: 'overflow-hidden bg-black/15 ring-1 ring-inset ring-black/[0.06] dark:bg-white/20 dark:ring-white/10'} {draggingVol
				? 'scale-y-[1.35]'
				: 'scale-y-100'}"
		>
			<!-- High-contrast gradient fill (pure luminous white on dynamic art, accent gradient on standard surfaces) -->
			<div
				class="h-full rounded-full {tone === 'on-art'
					? `bg-gradient-to-r from-white/85 to-white shadow-[0_0_10px_rgba(255,255,255,0.45)] ${playback.volume > 0 ? '' : 'opacity-0'}`
					: 'bg-gradient-to-r from-primary/80 via-primary/92 to-primary'}"
				style="width: {playback.volume}%;"
			></div>
		</div>

		<!-- Thumb dot: hidden at rest, reveals cleanly on hover or drag -->
		<span
			aria-hidden="true"
			class="ease-liquid pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white transition-[transform,opacity] duration-500 will-change-transform group-hover/vol:scale-100 group-hover/vol:opacity-100 {tone ===
			'on-art'
				? 'shadow-md shadow-black/35 ring-1 ring-black/10'
				: 'border-2 border-primary shadow-[0_2px_8px_rgba(0,0,0,0.24)] dark:border-primary dark:shadow-[0_0_10px_color-mix(in_oklab,var(--primary)_55%,transparent)]'} {draggingVol
				? 'scale-110 opacity-100'
				: 'scale-75 opacity-0'}"
			style="left: {playback.volume}%;"
		></span>
	</div>
{/snippet}

<!-- =========================================================================
     MODE 1: DEFAULT RIGHT SIDEBAR (Horizon Frosted Glass + Waveform Player)
     ========================================================================= -->
{#if mode === 'sidebar'}
	<aside
		data-now-playing-panel
		data-glass-surface
		class="liquid-glass-surface ease-fluid relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[30px] border border-white/50 bg-white/65 backdrop-blur-md transition-colors duration-500 dark:border-white/15 dark:bg-[#13131C]/86"
	>
		<!-- z-10: FULL-BLEED ARTWORK spanning deeply behind the lower glass with feathered vertical melt (ZERO hard cutoff!) -->
		<div
			aria-hidden="true"
			class="pointer-events-none absolute inset-x-0 top-0 z-10 h-[84%] overflow-hidden rounded-t-[30px]"
			style="-webkit-mask-image: linear-gradient(to bottom, black 54%, rgba(0,0,0,0.45) 76%, transparent 100%); mask-image: linear-gradient(to bottom, black 54%, rgba(0,0,0,0.45) 76%, transparent 100%);"
		>
			{#if artUrl}
				<img
					src={artUrl}
					alt=""
					class="ease-fluid h-full w-full object-cover object-center transition-[filter,transform] duration-500 {showCoverLyrics &&
					hasLyrics
						? 'scale-[1.06] blur-[6px]'
						: 'scale-100 blur-0'}"
					draggable="false"
				/>
			{:else}
				<div
					class="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#d9d2f8] via-[#f6d5d9] to-[#f8dec2] dark:from-[#1f1c2e] dark:via-[#171625] dark:to-[#111119]"
				>
					<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-14 w-14 text-black/20 dark:text-white/20" />
				</div>
			{/if}

			<!-- Soft top gradient scrim protecting the NOW PLAYING header over bright covers -->
			<div
				class="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/48 via-black/18 to-transparent"
			></div>

			<!-- Dynamic readability scrim: gently darkens behind live lyrics, clears when lyrics are hidden -->
			<div
				class="ease-fluid absolute inset-0 transition-colors duration-500 {showCoverLyrics && hasLyrics
					? 'bg-black/30'
					: 'bg-black/6'}"
			></div>
		</div>

		<!-- z-30: Floating Glass Header always sharp & legible above the full-bleed artwork -->
		<div class="relative z-30 flex shrink-0 items-center justify-between gap-2 px-4 pt-4">
			<div class="inline-flex items-center gap-2">
				<span
					aria-hidden="true"
					class="vinyl-spin-continuous relative flex size-5 shrink-0 items-center justify-center rounded-full bg-[#0d0e14] ring-1 ring-white/40 shadow-xs {isPlaying
						? 'is-spinning'
						: ''}"
				>
					{#if smallArtUrl}
						<img src={smallArtUrl} alt="" class="size-2.5 rounded-full object-cover" />
					{:else}
						<span class="size-1.5 rounded-full bg-white/75"></span>
					{/if}
				</span>
				<span class="font-heading text-xs font-semibold tracking-wider text-white uppercase drop-shadow-xs">
					Now Playing
				</span>
			</div>

			<div class="relative flex items-center gap-1.5">
				<button
					type="button"
					onclick={() => (hasLyrics ? (showCoverLyrics = !showCoverLyrics) : onToggleLyrics())}
					disabled={!playback.now}
					title={t('player.lyrics')}
					aria-label={t('player.lyrics')}
					aria-pressed={showCoverLyrics && hasLyrics}
					class="ease-fluid flex size-8 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-300 hover:scale-105 disabled:pointer-events-none disabled:opacity-35 {(showCoverLyrics &&
						hasLyrics) ||
					lyricsOpen
						? 'border-white/70 bg-white text-[#111114] dark:border-primary dark:bg-primary dark:text-primary-foreground'
						: 'border-white/25 bg-black/25 text-white hover:bg-black/40'}"
				>
					<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="h-[18px] w-[18px]" />
				</button>

				<button
					type="button"
					onclick={() => {
						if (playback.now) ui.fullLyricsOpen = true;
					}}
					disabled={!playback.now}
					title="Xem toàn bộ lời bài hát"
					aria-label="Xem toàn bộ lời bài hát"
					aria-pressed={ui.fullLyricsOpen}
					class="flex size-8 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition-[transform,background-color,color,border-color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 active:scale-95 disabled:pointer-events-none disabled:opacity-35 {ui.fullLyricsOpen
						? 'border-white/70 bg-white text-[#111114] dark:border-primary dark:bg-primary dark:text-primary-foreground'
						: 'border-white/25 bg-black/25 text-white hover:bg-black/40'}"
				>
					<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="h-[16px] w-[16px]" />
				</button>

				<button
					type="button"
					onclick={onToggleQueue}
					title={t('player.queue')}
					aria-label={t('player.queue')}
					class="ease-fluid flex size-8 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-300 hover:scale-105 {queueOpen
						? 'border-white/70 bg-white text-[#111114] dark:border-primary dark:bg-primary dark:text-primary-foreground'
						: 'border-white/25 bg-black/25 text-white hover:bg-black/40'}"
				>
					<HugeiconsIcon icon={Icons.queue} strokeWidth={2.15} class="h-[18px] w-[18px]" />
				</button>
			</div>
		</div>

		<!-- z-[15]: Live Blur + Karaoke Glow Lyrics floating directly over the Full-Bleed Artwork -->
		<div class="relative z-[15] flex min-h-0 flex-1 items-center justify-center overflow-hidden">
			{#if showCoverLyrics && (hasLyrics || lyrics?.instrumental)}
				<div
					in:liquidMorph={{ y: 8, startScale: 0.98, duration: 280 }}
					out:liquidMorph={{ y: 8, startScale: 0.98, duration: 220 }}
					class="h-full min-h-0 w-full"
				>
					<KaraokeLiveLyrics
						{lyrics}
						visible={mode === 'sidebar' && showCoverLyrics && !ui.fullLyricsOpen}
						variant="on-art"
						compact
					/>
				</div>
			{/if}
		</div>

		<!-- z-20: Seamless Feathered Frosted Glass Horizon (no hard border cut — melts smoothly from artwork into glass) -->
		<div class="relative z-20 flex shrink-0 flex-col px-5 pb-6 pt-10">
			<!-- Feathered progressive backdrop blur layer (backdrop-blur-xl = 24px kernel, 4x faster than 3xl while staying plush) -->
			<div
				aria-hidden="true"
				data-glass-horizon
				class="pointer-events-none absolute inset-x-0 -top-14 bottom-0 z-0 bg-gradient-to-b from-transparent via-white/66 via-32% to-white/90 backdrop-blur-xl dark:from-transparent dark:via-[#0E0E15]/72 dark:via-32% dark:to-[#0C0C12]/95"
				style="-webkit-mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 14%, black 34%, black 100%); mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 14%, black 34%, black 100%);"
			></div>

			<!-- Soft Diffused Artwork Glow (uses lightweight smallArtUrl + blur-3xl, 9x fewer GPU pixels) -->
			<div aria-hidden="true" class="pointer-events-none absolute inset-x-0 -top-14 z-0 flex justify-center">
				{#if smallArtUrl}
					<img
						src={smallArtUrl}
						alt=""
						class="h-44 w-72 rounded-full object-cover opacity-[0.38] blur-3xl dark:opacity-[0.42]"
					/>
				{/if}
			</div>

			<!-- z-30: Crisp Track Title, Artist, Liquid Wave Progress, Vinyl Transport & Liquid Pill Volume -->
			<div class="relative z-30 flex flex-col gap-4.5">
				<div class="flex w-full items-center justify-between gap-2">
					<button
						type="button"
						onclick={toggleLike}
						disabled={!playback.now || api.isLocalId(playback.now.videoId)}
						aria-label={t('common.like')}
						class="ease-fluid relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:scale-105 hover:bg-black/[0.05] active:scale-[0.94] disabled:opacity-35 dark:hover:bg-white/[0.1]"
					>
						<HugeiconsIcon
							icon={Icons.heart}
							strokeWidth={2.15}
							class="h-[19px] w-[19px] {playback.rating === 'like'
								? 'fill-current text-rose-500 dark:text-[#D4F258]'
								: 'text-neutral-600 dark:text-neutral-300'}"
						/>
						{#if playback.rating === 'like'}
							<span
								aria-hidden="true"
								class="pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)] dark:bg-[#D4F258] dark:shadow-[0_0_8px_rgba(212,242,88,0.85)]"
							></span>
						{/if}
					</button>

					<div class="min-w-0 flex-1 text-center">
						{#if playback.now}
							<Marquee
								text={playback.now.title}
								class="font-heading text-xl font-semibold tracking-tight text-[#111114] dark:text-white"
							/>
							<ArtistLine
								runs={playback.now.artistRuns}
								text={playback.now.artists}
								marquee
								class="mt-0.5 block text-sm font-medium text-[#111114]/60 dark:text-white/60"
							/>
						{:else}
							<div class="font-heading text-xl font-semibold text-[#111114] dark:text-white">Reflux</div>
							<div class="mt-0.5 text-sm text-[#111114]/60 dark:text-white/60">
								{t('player.not_playing')}
							</div>
						{/if}
					</div>

					<button
						type="button"
						onclick={() => (ui.tempoPitchOpen = !ui.tempoPitchOpen)}
						title={t('dialogs.tempo_pitch.title')}
						aria-label={t('dialogs.tempo_pitch.title')}
						aria-pressed={ui.tempoPitchOpen}
						class="ease-fluid relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:scale-105 hover:bg-black/[0.05] active:scale-[0.94] dark:hover:bg-white/[0.1] {ui.tempoPitchOpen
							? 'text-primary'
							: 'text-neutral-600 dark:text-neutral-300'}"
					>
						<HugeiconsIcon icon={Icons.sliders} strokeWidth={2.15} class="h-[19px] w-[19px]" />
						{#if ui.tempoPitchOpen}
							<span
								aria-hidden="true"
								class="pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_8px_color-mix(in_oklab,var(--primary)_70%,transparent)]"
							></span>
						{/if}
					</button>
				</div>

				<!-- Liquid Wave Progress Bar + Vinyl Transport + Symmetrical Liquid Pill Volume Row -->
				<div class="flex flex-col gap-3.5">
					{@render liquidWaveBar('text-[11px] text-neutral-600 dark:text-neutral-400')}

					<!-- Transport Row (Shuffle, [Vinyl Prev - Mini Vinyl Play/Pause - Vinyl Next], Repeat) -->
					<div class="flex items-center justify-between">
						<button
							type="button"
							onclick={() => api.toggleShuffle()}
							aria-label={t('player.shuffle')}
							aria-pressed={shuffleOn}
							class="ease-fluid relative flex size-9 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:bg-black/[0.05] active:scale-[0.94] dark:hover:bg-white/[0.1] {shuffleOn
								? 'text-primary'
								: 'text-neutral-500 dark:text-neutral-400'}"
						>
							<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="h-[19px] w-[19px]" />
							{#if shuffleOn}
								<span
									aria-hidden="true"
									class="pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_8px_color-mix(in_oklab,var(--primary)_70%,transparent)]"
								></span>
							{/if}
						</button>

						{@render vinylTransport('sidebar')}

						<button
							type="button"
							onclick={cycleRepeat}
							aria-label={t('player.repeat_all')}
							aria-pressed={repeat !== 'off'}
							class="ease-fluid relative flex size-9 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:bg-black/[0.05] active:scale-[0.94] dark:hover:bg-white/[0.1] {repeat !==
							'off'
								? 'text-primary'
								: 'text-neutral-500 dark:text-neutral-400'}"
						>
							<HugeiconsIcon
								icon={Icons.repeat}
								altIcon={Icons.repeatOne}
								showAlt={repeat === 'one'}
								strokeWidth={2.15}
								class="h-[19px] w-[19px]"
							/>
							{#if repeat !== 'off'}
								<span
									aria-hidden="true"
									class="pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_8px_color-mix(in_oklab,var(--primary)_70%,transparent)]"
								></span>
							{/if}
						</button>
					</div>

					<!-- Balanced Footer: Spacious Liquid Pill Volume Slider (Left) & Comments Button (Right) -->
					<div class="flex items-center gap-2.5 px-0.5 pt-1">
						<div class="flex min-w-0 flex-1 items-center gap-2.5">
							<button
								type="button"
								onclick={toggleMute}
								aria-label={playback.volume === 0 ? t('player.unmute') : t('player.mute')}
								class="ease-fluid flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:bg-black/[0.05] active:scale-[0.94] dark:hover:bg-white/[0.1] {playback.volume ===
								0
									? 'text-neutral-400 dark:text-neutral-500'
									: 'text-neutral-600 dark:text-neutral-300'}"
							>
								{@render speakerIcon('h-[18px] w-[18px]')}
							</button>
							{@render liquidVolumeSlider('flex-1')}
						</div>

						{@render sleepTimerControl('default', false)}

						{#if playback.now && !api.isLocalId(playback.now.videoId)}
							<button
								type="button"
								onclick={onToggleComments}
								title={t('player.comments')}
								aria-label={t('player.comments')}
								aria-pressed={commentsOpen}
								class="ease-fluid relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[transform,opacity,color,background-color] duration-[220ms] hover:bg-black/[0.05] active:scale-[0.94] dark:hover:bg-white/[0.1] {commentsOpen
									? 'text-primary'
									: 'text-neutral-500 dark:text-neutral-400'}"
							>
								<HugeiconsIcon icon={Icons.comment} strokeWidth={2.15} class="h-[18px] w-[18px]" />
								{#if commentsOpen}
									<span
										aria-hidden="true"
										class="pointer-events-none absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_8px_color-mix(in_oklab,var(--primary)_70%,transparent)]"
									></span>
								{/if}
							</button>
						{/if}
					</div>
				</div>
			</div>
		</div>
	</aside>

<!-- =========================================================================
     MODE 2: COMPACT FLOATING NOW PLAYING MINI CARD (inspired by image_bbfe22.jpg)
     Top: Spinning Disc with Cover Art & Center Hole (click to Play/Pause)
     Middle: Centered Title + Artist + 1-Line Liquid Lyrics (with Wait Dots) + Light Gradient Bar
     Bottom: Minimalist Shuffle / Prev / Frosted Play-Pause / Next / Repeat
     ========================================================================= -->
{:else if mode === 'mini'}
	<div
		data-mini-bar
		data-glass-surface
		class="liquid-glass-surface ease-liquid pointer-events-auto relative flex w-[min(92vw,312px)] flex-col items-center gap-3.5 rounded-[30px] border border-white/60 bg-white/82 px-5 pb-4 pt-3.5 shadow-[0_24px_54px_rgba(15,15,24,0.18)] backdrop-blur-xl transition-colors duration-500 dark:border-white/15 dark:bg-[#14141E]/88 dark:shadow-[0_28px_64px_rgba(0,0,0,0.58)]"
	>
		<!-- Clipped Inner Ambient Artwork Glow Layer (outer stays overflow-visible for Volume popover & seek tooltip) -->
		<div
			aria-hidden="true"
			class="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[30px]"
		>
			{#if artUrl}
				<img
					src={artUrl}
					alt=""
					class="h-full w-full scale-125 object-cover opacity-[0.2] blur-[50px] dark:opacity-[0.28]"
					draggable="false"
				/>
			{/if}
			<div
				class="absolute inset-0 bg-gradient-to-b from-white/55 via-white/38 to-white/68 dark:from-[#161622]/60 dark:via-[#12121B]/52 dark:to-[#0E0E16]/76"
			></div>
		</div>

		<!-- Top Micro Action Bar: Sleep Timer / Lyrics / Queue / Volume -->
		<div class="relative z-20 flex w-full items-center justify-between">
			<div>
				{@render sleepTimerControl('default', true)}
			</div>
			<div class="relative flex items-center gap-1">
				{#if hasLyrics || lyrics?.instrumental}
					<button
						type="button"
						onclick={() => (showMiniLyrics = !showMiniLyrics)}
						title={t('player.lyrics')}
						aria-label={t('player.lyrics')}
						aria-pressed={showMiniLyrics}
						class="ease-liquid relative flex size-7 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] {showMiniLyrics
							? 'text-primary'
							: 'text-neutral-500 dark:text-neutral-400'}"
					>
						<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="h-4 w-4" />
					</button>
				{/if}

				<button
					type="button"
					onclick={() => {
						if (playback.now) ui.fullLyricsOpen = true;
					}}
					disabled={!playback.now}
					title="Xem toàn bộ lời bài hát"
					aria-label="Xem toàn bộ lời bài hát"
					aria-pressed={ui.fullLyricsOpen}
					class="relative flex size-7 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 hover:bg-black/[0.06] active:scale-95 disabled:pointer-events-none disabled:opacity-35 dark:hover:bg-white/[0.1] {ui.fullLyricsOpen
						? 'text-primary'
						: 'text-neutral-500 dark:text-neutral-400'}"
				>
					<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="h-3.5 w-3.5" />
				</button>

				<button
					type="button"
					onclick={onToggleQueue}
					title={t('player.queue')}
					aria-label={t('player.queue')}
					class="ease-liquid flex size-7 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] {queueOpen
						? 'text-primary'
						: 'text-neutral-500 dark:text-neutral-400'}"
				>
					<HugeiconsIcon icon={Icons.queue} strokeWidth={2.15} class="h-4 w-4" />
				</button>

				<button
					type="button"
					onclick={() => (showVol = !showVol)}
					aria-label={t('player.volume')}
					class="ease-fluid flex size-7 cursor-pointer items-center justify-center rounded-full text-neutral-600 transition-[transform,color,background-color] duration-300 hover:scale-105 hover:bg-black/[0.06] dark:text-neutral-300 dark:hover:bg-white/[0.1]"
				>
					{@render speakerIcon('h-4 w-4')}
				</button>

				{#if showVol}
					<div
						data-glass-surface
						transition:fade={{ duration: 220, easing: cubicInOut }}
						class="liquid-glass-surface absolute right-0 top-9 z-30 flex items-center gap-2 rounded-full border border-white/60 bg-white/95 px-3 py-1.5 shadow-lg backdrop-blur-xl dark:border-white/15 dark:bg-[#191924]/95"
					>
						{@render liquidVolumeSlider('w-24')}
					</div>
				{/if}
			</div>
		</div>

		<!-- Center-Top: Smoothly Spinning Circular Disc with Cover Art & Center Hole (Click to Play/Pause) -->
		<div class="relative z-10 flex items-center justify-center pt-0.5">
			{#if artUrl}
				<img
					src={smallArtUrl ?? artUrl}
					alt=""
					aria-hidden="true"
					class="pointer-events-none absolute left-1/2 top-1/2 size-28 -translate-x-1/2 -translate-y-1/2 rounded-full object-cover opacity-55 blur-2xl dark:opacity-65"
					draggable="false"
				/>
			{/if}

			<button
				type="button"
				onclick={() => togglePlayPause()}
				disabled={!playback.now}
				title={playback.paused ? t('player.play') : t('player.pause')}
				aria-label={playback.paused ? t('player.play') : t('player.pause')}
				class="ease-liquid relative flex size-32 cursor-pointer items-center justify-center rounded-full border border-white/65 bg-white/45 p-1.5 shadow-[0_14px_34px_rgba(15,15,24,0.18),inset_0_1px_1px_rgba(255,255,255,0.75)] backdrop-blur-md transition-transform duration-500 will-change-transform hover:scale-[1.035] active:scale-[0.96] disabled:opacity-50 dark:border-white/18 dark:bg-white/[0.07] dark:shadow-[0_16px_38px_rgba(0,0,0,0.52)]"
			>
				<div
					use:bindMiniVinyl
					class="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#111116] shadow-inner ring-1 ring-white/30 will-change-transform"
				>
					{#if artUrl}
						<img src={smallArtUrl ?? artUrl} alt="" class="h-full w-full object-cover" draggable="false" />
					{:else}
						<div class="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#d9d2f8] via-[#f6d5d9] to-[#f8dec2] dark:from-[#211e33] dark:to-[#12121a]">
							<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-8 w-8 text-black/25 dark:text-white/30" />
						</div>
					{/if}
					<!-- Subtle circular disc sheen -->
					<span
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-white/15 via-transparent to-white/25"
					></span>
					<!-- Authentic CD/Vinyl center spindle hole -->
					<span
						aria-hidden="true"
						class="pointer-events-none absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/75 bg-white/88 shadow-inner backdrop-blur-md dark:border-white/25 dark:bg-[#14141E]/95"
					></span>
				</div>
			</button>
		</div>

		<!-- Centered Song Title & Artist -->
		<div class="relative z-10 w-full min-w-0 text-center">
			<div class="truncate font-heading text-[15px] font-bold leading-snug tracking-tight text-[#111114] dark:text-white">
				{playback.now?.title ?? 'Reflux'}
			</div>
			<div class="mt-0.5 truncate text-xs font-medium text-[#111114]/60 dark:text-white/60">
				{playback.now?.artists ?? t('player.not_playing')}
			</div>
		</div>

		<!-- Smoothly Collapsible 1-Line Liquid Glass Lyrics Pill (CSS grid-rows transition, zero jump!) -->
		{#if hasLyrics || lyrics?.instrumental}
			{@const miniEffect = appearance.lyricsEffect}
			<div
				class="relative z-10 grid w-full transition-[grid-template-rows,opacity,margin] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] {showMiniLyrics
					? 'grid-rows-[1fr] opacity-100'
					: '-my-1.5 pointer-events-none grid-rows-[0fr] opacity-0'}"
				inert={!showMiniLyrics}
			>
				<div class="min-h-0 overflow-hidden">
					<button
						type="button"
						onclick={onToggleLyrics}
						title={t('player.lyrics')}
						class="group/lyric relative flex h-8 w-full cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/60 bg-white/52 px-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-md transition-colors duration-300 hover:bg-white/72 dark:border-white/12 dark:bg-white/[0.07] dark:hover:bg-white/[0.11] {miniEffect === 'spotlight'
							? 'ring-1 ring-primary/35'
							: ''}"
					>
						{#if miniWaitState.waiting}
							<LyricsWaitDots paused={playback.paused} tone="accent" size="sm" />
						{:else if miniCurrentLine}
							{#key `${playback.now?.videoId}:${miniActiveIdx}:${miniEffect}`}
								{#if miniEffect === 'soft-focus'}
									<span
										in:fade={{ duration: 520, easing: cubicInOut }}
										out:fade={{ duration: 380, easing: cubicInOut }}
										class="absolute inset-x-3.5 flex items-center justify-center"
									>
										<span class="line-clamp-1 text-center font-heading text-xs font-medium tracking-tight text-foreground/85 blur-[0.2px]">
											{miniCurrentLine}
										</span>
									</span>
								{:else if miniEffect === 'spotlight'}
									<span
										in:fly={{ y: 10, duration: 420, easing: cubicOut }}
										out:fade={{ duration: 240, easing: cubicOut }}
										class="absolute inset-x-3.5 flex items-center justify-center"
									>
										<span
											class="line-clamp-1 scale-[1.06] text-center font-heading text-[12.5px] font-extrabold tracking-tight text-primary"
											style="filter: drop-shadow(0 0 10px color-mix(in oklab, var(--primary) 45%, transparent));"
										>
											{miniCurrentLine}
										</span>
									</span>
								{:else if miniEffect === 'clean-fade'}
									<span
										in:fly={{ y: 5, duration: 320, easing: cubicOut }}
										out:fly={{ y: -5, duration: 240, easing: cubicOut }}
										class="absolute inset-x-3.5 flex items-center justify-center"
									>
										<span class="line-clamp-1 text-center font-sans text-xs font-medium tracking-normal text-foreground/80">
											{miniCurrentLine}
										</span>
									</span>
								{:else}
									<span
										in:fly={{ y: 12, duration: 480, easing: cubicOut }}
										out:fly={{ y: -12, duration: 360, easing: cubicOut }}
										class="absolute inset-x-3.5 flex items-center justify-center"
									>
										<span class="line-clamp-1 text-center font-heading text-xs font-semibold tracking-tight text-foreground">
											{miniCurrentLine}
										</span>
									</span>
								{/if}
							{/key}
						{/if}
					</button>
				</div>
			</div>
		{/if}

		<!-- Thin Light Gradient Progress Bar + 2 Tabular Timestamps -->
		<div class="relative z-10 w-full">
			{@render liquidWaveBar('text-[10px] text-neutral-500 dark:text-neutral-400')}
		</div>

		<!-- Bottom Minimalist 5-Control Transport Row -->
		<div class="relative z-10 flex w-full items-center justify-between pt-0.5">
			<button
				type="button"
				onclick={() => api.toggleShuffle()}
				aria-label={t('player.shuffle')}
				aria-pressed={shuffleOn}
				class="ease-liquid relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-[220ms] hover:scale-105 hover:bg-black/[0.06] active:scale-[0.94] dark:hover:bg-white/[0.1] {shuffleOn
					? 'text-primary'
					: 'text-neutral-500 dark:text-neutral-400'}"
			>
				<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="h-4 w-4" />
				{#if shuffleOn}
					<span
						aria-hidden="true"
						class="pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"
					></span>
				{/if}
			</button>

			{@render vinylTransport('mini')}

			<button
				type="button"
				onclick={cycleRepeat}
				aria-label={t('player.repeat_all')}
				aria-pressed={repeat !== 'off'}
				class="ease-liquid relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,color,background-color] duration-[220ms] hover:scale-105 hover:bg-black/[0.06] active:scale-[0.94] dark:hover:bg-white/[0.1] {repeat !==
				'off'
					? 'text-primary'
					: 'text-neutral-500 dark:text-neutral-400'}"
			>
				<HugeiconsIcon
					icon={Icons.repeat}
					altIcon={Icons.repeatOne}
					showAlt={repeat === 'one'}
					strokeWidth={2.15}
					class="h-4 w-4"
				/>
				{#if repeat !== 'off'}
					<span
						aria-hidden="true"
						class="pointer-events-none absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"
					></span>
				{/if}
			</button>
		</div>
	</div>

<!-- =========================================================================
     MODE 3: FULLSCREEN EDITORIAL VIEW (inspired by {C3058160-FCEF-4E9F-9FA3-FC27862DAFC2}.png)
     Overlays ONLY the right workspace so left FloatingDock stays visible!
     Left Column: Elevated Dynamic Artwork-Gradient Card (Header + Controls + Live Lyrics)
     Right Column: Floating Pill Queue Rows (top) + 2x2 Disc-Style Suggested Playlists (bottom)
     ========================================================================= -->
{:else if mode === 'fullscreen'}
	<div
		data-fullscreen-player
		class="ease-fluid pointer-events-auto relative flex h-full w-full flex-col overflow-hidden bg-background/88 backdrop-blur-2xl transition-colors duration-500"
	>
		<!-- Soft Artwork Ambient Wash -->
		{#if artUrl}
			<img
				src={smallArtUrl ?? artUrl}
				alt=""
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-22 blur-[90px] dark:opacity-30"
			/>
		{/if}

		<!-- Clear Header with Prominent Back (←) / Minimize / Mini Controls -->
		<div class="flex shrink-0 items-center justify-between gap-3 px-6 pb-2 pt-4">
			<div class="flex items-center gap-3">
				<button
					type="button"
					onclick={() => onModeChange(ui.lastDockedMode)}
					title="Quay lại (Esc)"
					aria-label="Quay lại"
					class="ease-liquid flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/65 bg-white/75 px-3.5 text-xs font-semibold text-[#111114] shadow-xs backdrop-blur-md transition-[transform,background-color] duration-300 hover:scale-[1.03] hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]"
				>
					<HugeiconsIcon icon={Icons.arrowLeft} strokeWidth={2.15} class="h-[18px] w-[18px]" />
					<span>Quay lại</span>
				</button>
				<span class="hidden text-xs font-medium text-neutral-500 sm:inline dark:text-neutral-400">
					Now Playing · Esc để thu nhỏ
				</span>
			</div>

			<div class="flex items-center gap-2">
				<button
					type="button"
					onclick={() => onModeChange(ui.lastDockedMode)}
					title={t('common.close')}
					aria-label={t('common.close')}
					class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform duration-300 hover:scale-105 active:scale-95"
				>
					<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="h-[18px] w-[18px]" />
				</button>
			</div>
		</div>

		<!-- Main 2-Column Editorial Layout -->
		<div class="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto px-6 pb-6 pt-3 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
			<!-- LEFT COLUMN (5 cols): Elevated Artwork-Extracted Gradient Card (Hero + Controls + Live Lyrics) -->
			<div
				class="relative flex min-h-[500px] flex-col overflow-hidden rounded-[32px] border border-white/30 text-white shadow-[0_26px_64px_rgba(12,12,20,0.34)] lg:col-span-5 lg:h-full lg:min-h-0 dark:border-white/15 dark:shadow-[0_30px_72px_rgba(0,0,0,0.62)]"
				style="background: linear-gradient(155deg, oklch(0.40 0.14 var(--art-h) / 0.94) 0%, oklch(0.25 0.11 calc(var(--art-h) + 24) / 0.96) 52%, oklch(0.15 0.06 var(--art-h) / 0.98) 100%);"
			>
				<!-- Subtle blurred cover depth + specular rim inside gradient card -->
				{#if artUrl}
					<img
						src={smallArtUrl ?? artUrl}
						alt=""
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-28 blur-3xl"
					/>
				{/if}
				<div
					aria-hidden="true"
					class="pointer-events-none absolute inset-0 rounded-[32px] bg-gradient-to-b from-white/14 via-transparent to-black/30 ring-1 ring-inset ring-white/20"
				></div>

				<!-- Top Half: Artwork + Track Info + Light Gradient Bar + Frosted Controls -->
				<div class="relative z-10 flex shrink-0 flex-col gap-4 p-5 pb-4 sm:p-6 sm:pb-4">
					<div class="flex items-center gap-4">
						<div class="relative size-22 shrink-0 overflow-hidden rounded-2xl bg-black/20 shadow-[0_14px_32px_rgba(0,0,0,0.35)] ring-1 ring-white/30 sm:size-26">
							{#if artUrl}
								<img src={artUrl} alt="" class="h-full w-full object-cover" draggable="false" />
							{:else}
								<div class="flex h-full w-full items-center justify-center text-white/40">
									<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-10 w-10" />
								</div>
							{/if}
						</div>

						<div class="min-w-0 flex-1">
							<span class="inline-block rounded-full border border-white/25 bg-white/12 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-white/90 uppercase backdrop-blur-md">
								Now Playing
							</span>
							<h1 class="mt-1.5 line-clamp-2 py-0.5 font-heading text-xl font-bold leading-[1.3] tracking-tight text-white sm:text-2xl">
								{playback.now?.title ?? 'Reflux'}
							</h1>
							<p class="mt-1 truncate text-sm font-medium text-white/78">
								{playback.now?.artists ?? t('player.not_playing')}
							</p>
							{#if playback.now?.album}
								<p class="mt-0.5 truncate text-xs text-white/58">
									{playback.now.album}
								</p>
							{/if}
						</div>

						<div class="flex shrink-0 flex-col items-center gap-1.5">
							<button
								type="button"
								onclick={toggleLike}
								disabled={!playback.now || api.isLocalId(playback.now.videoId)}
								aria-label={t('common.like')}
								class="ease-liquid flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/12 text-white backdrop-blur-md transition-[transform,background-color] duration-300 hover:scale-105 hover:bg-white/22 disabled:opacity-35"
							>
								<HugeiconsIcon
									icon={Icons.heart}
									strokeWidth={2.15}
									class="h-4.5 w-4.5 {playback.rating === 'like' ? 'fill-current text-[#D4F258]' : 'text-white'}"
								/>
							</button>
							<button
								type="button"
								onclick={() => (ui.tempoPitchOpen = !ui.tempoPitchOpen)}
								title={t('dialogs.tempo_pitch.title')}
								aria-label={t('dialogs.tempo_pitch.title')}
								aria-pressed={ui.tempoPitchOpen}
								class="ease-liquid flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/12 backdrop-blur-md transition-[transform,background-color,color] duration-300 hover:scale-105 hover:bg-white/22 {ui.tempoPitchOpen
									? 'text-[#D4F258]'
									: 'text-white'}"
							>
								<HugeiconsIcon icon={Icons.sliders} strokeWidth={2.15} class="h-4.5 w-4.5" />
							</button>
						</div>
					</div>

					<!-- Light Gradient Progress Bar -->
					{@render liquidWaveBar('text-[11px] text-white/75', 'on-art')}

					<!-- Frosted Transport + Volume -->
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex items-center gap-1">
							<button
								type="button"
								onclick={() => api.toggleShuffle()}
								aria-label={t('player.shuffle')}
								aria-pressed={shuffleOn}
								class="ease-liquid relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,background-color] duration-300 hover:bg-white/14 {shuffleOn
									? 'text-[#D4F258]'
									: 'text-white/75'}"
							>
								<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="h-[19px] w-[19px]" />
							</button>
							<button
								type="button"
								onclick={cycleRepeat}
								aria-label={t('player.repeat_all')}
								aria-pressed={repeat !== 'off'}
								class="ease-liquid relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,background-color] duration-300 hover:bg-white/14 {repeat !==
								'off'
									? 'text-[#D4F258]'
									: 'text-white/75'}"
							>
								<HugeiconsIcon
									icon={Icons.repeat}
									altIcon={Icons.repeatOne}
									showAlt={repeat === 'one'}
									strokeWidth={2.15}
									class="h-[19px] w-[19px]"
								/>
							</button>
						</div>

						{@render vinylTransport('fullscreen')}

						<div class="flex items-center gap-1.5">
							{@render sleepTimerControl('on-art', false)}
							<button
								type="button"
								onclick={() => (showFullscreenLyrics = !showFullscreenLyrics)}
								title={t('player.lyrics')}
								aria-label={t('player.lyrics')}
								aria-pressed={showFullscreenLyrics}
								class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,background-color,color] duration-300 hover:bg-white/14 {showFullscreenLyrics
									? 'bg-white/20 text-[#D4F258]'
									: 'text-white/75'}"
							>
								<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="h-[17px] w-[17px]" />
							</button>
							<button
								type="button"
								onclick={() => {
									if (playback.now) ui.fullLyricsOpen = true;
								}}
								disabled={!playback.now}
								title="Xem toàn bộ lời bài hát"
								aria-label="Xem toàn bộ lời bài hát"
								aria-pressed={ui.fullLyricsOpen}
								class="flex size-8 cursor-pointer items-center justify-center rounded-full transition-[transform,background-color,color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 hover:bg-white/14 active:scale-95 disabled:pointer-events-none disabled:opacity-35 {ui.fullLyricsOpen
									? 'bg-white/20 text-[#D4F258]'
									: 'text-white/75'}"
							>
								<HugeiconsIcon icon={Icons.maximize} strokeWidth={2.15} class="h-[16px] w-[16px]" />
							</button>
							<button
								type="button"
								onclick={toggleMute}
								aria-label={playback.volume === 0 ? t('player.unmute') : t('player.mute')}
								class="ease-liquid flex size-8 cursor-pointer items-center justify-center rounded-full text-white/80 transition-[transform,background-color] duration-300 hover:bg-white/14"
							>
								{@render speakerIcon('h-[18px] w-[18px]')}
							</button>
							{@render liquidVolumeSlider('w-18', 'on-art')}
						</div>
					</div>
				</div>

				<!-- Bottom Half: Smoothly Collapsible Live Karaoke Glow Lyrics -->
				<div
					class="relative z-10 grid min-h-0 flex-1 transition-[grid-template-rows,opacity] duration-[300ms] ease-[cubic-bezier(0.22,1,0.36,1)] {showFullscreenLyrics
						? 'grid-rows-[1fr] border-t border-white/12 bg-black/14 opacity-100 max-lg:min-h-[240px]'
						: 'pointer-events-none grid-rows-[0fr] opacity-0'}"
					inert={!showFullscreenLyrics}
				>
					<div class="flex min-h-0 flex-col overflow-hidden">
						{#if hasLyrics || lyrics?.instrumental}
							<KaraokeLiveLyrics
								{lyrics}
								visible={mode === 'fullscreen' && showFullscreenLyrics && !ui.fullLyricsOpen}
								variant="on-art"
							/>
						{:else}
							<div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
								<LyricsWaitDots paused={playback.paused} tone="on-art" size="md" />
								<span class="text-xs font-medium text-white/60">{t('lyrics.title')}</span>
							</div>
						{/if}
					</div>
				</div>
			</div>

			<!-- RIGHT COLUMN (7 cols): 60% Queue + 40% 2x2 Playlists & Gợi ý -->
			<div class="flex min-h-0 flex-col gap-4 lg:col-span-7 lg:h-full">
				<!-- Top Section (60%): Queue (Floating Pill Rows) -->
				<section class="flex min-h-0 flex-[6] flex-col gap-2.5 overflow-hidden">
					<div class="flex shrink-0 items-center justify-between px-1">
						<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
							{t('queue.title')}
						</h2>
						<span class="rounded-full border border-black/[0.06] bg-white/65 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-neutral-600 backdrop-blur-md dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-300">
							{queueItems.length}
						</span>
					</div>

					<div use:smoothScroll class="min-h-0 flex-1 space-y-2 overflow-y-auto px-1 py-1">
						{#each queueItems as song, idx (song.video_id + ':' + idx)}
							{@const isCurr = idx === currentQueueIndex}
							{@const draggableRow = canDragFsRow(idx)}
							<div
								role="listitem"
								draggable={draggableRow}
								ondragstart={(e) => onFsDragStart(e, idx)}
								ondragover={(e) => onFsDragOver(e, idx)}
								ondrop={onFsDrop}
								class="group/fsq relative {fsDragFrom === idx ? 'opacity-45' : ''} {draggableRow
									? 'cursor-grab active:cursor-grabbing'
									: ''}"
							>
								{#if fsDropAt === idx}
									<div
										class="pointer-events-none absolute inset-x-4 -top-1 z-20 h-0.5 rounded-full bg-primary"
									></div>
								{:else if fsDropAt === idx + 1 && idx === queueItems.length - 1}
									<div
										class="pointer-events-none absolute inset-x-4 -bottom-1 z-20 h-0.5 rounded-full bg-primary"
									></div>
								{/if}

								<div
									class="ease-liquid flex w-full items-center gap-2 rounded-full border px-3 py-2 transition-[transform,background-color,border-color] duration-250 hover:-translate-y-[1px] {isCurr
										? 'border-primary/45 bg-white/92 text-[#111114] shadow-[0_10px_28px_rgba(15,15,24,0.12)] dark:border-primary/45 dark:bg-white/[0.14] dark:text-white dark:shadow-[0_10px_28px_rgba(0,0,0,0.42)]'
										: 'border-white/45 bg-white/52 text-[#111114] hover:border-white/80 hover:bg-white/80 dark:border-white/[0.08] dark:bg-white/[0.045] dark:text-white dark:hover:border-white/16 dark:hover:bg-white/[0.09]'}"
								>
									<button
										type="button"
										onclick={() => playQueueIndex(idx)}
										class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
									>
										{#if draggableRow}
											<span
												aria-hidden="true"
												class="shrink-0 text-neutral-400 opacity-0 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/fsq:opacity-100 dark:text-neutral-500"
											>
												<svg viewBox="0 0 10 16" class="h-3.5 w-2.5 fill-current">
													<circle cx="3" cy="3" r="1.2" /><circle cx="7" cy="3" r="1.2" />
													<circle cx="3" cy="8" r="1.2" /><circle cx="7" cy="8" r="1.2" />
													<circle cx="3" cy="13" r="1.2" /><circle cx="7" cy="13" r="1.2" />
												</svg>
											</span>
										{/if}

										<div class="relative size-10 shrink-0 overflow-hidden rounded-full bg-black/10 ring-1 ring-black/[0.08] dark:bg-white/10 dark:ring-white/15">
											{#if song.thumbnail}
												<img
													src={thumb(song.thumbnail, 100)}
													alt=""
													class="h-full w-full object-cover"
													loading="lazy"
													draggable="false"
												/>
											{:else}
												<div class="flex h-full w-full items-center justify-center text-muted-foreground">
													<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-4 w-4" />
												</div>
											{/if}
										</div>

										<div class="min-w-0 flex-1">
											<div class="truncate font-heading text-sm font-semibold">
												{song.title}
											</div>
											<div class="truncate text-xs text-neutral-500 dark:text-neutral-400">
												{song.artists}
											</div>
										</div>
									</button>

									<div class="flex shrink-0 items-center gap-2">
										{#if song.duration}
											<span class="min-w-[4.5ch] text-right text-xs font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
												{song.duration}
											</span>
										{/if}
										{#if canEditQueue && !isCurr}
											<button
												type="button"
												onclick={(e) => {
													e.stopPropagation();
													api.removeFromQueue(idx);
												}}
												title={t('player.remove_from_queue')}
												aria-label={t('player.remove_from_queue')}
												class="flex size-7 shrink-0 scale-90 cursor-pointer items-center justify-center rounded-full text-neutral-400 opacity-0 transition-[opacity,transform,background-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/fsq:scale-100 group-hover/fsq:opacity-100 group-focus-within/fsq:scale-100 group-focus-within/fsq:opacity-100 hover:scale-105 hover:bg-destructive/15 hover:text-destructive active:scale-95 dark:text-neutral-400"
											>
												<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-3.5" />
											</button>
										{:else if canEditQueue}
											<span aria-hidden="true" class="size-7 shrink-0"></span>
										{/if}
									</div>
								</div>
							</div>
						{:else}
							<div class="flex h-32 items-center justify-center rounded-3xl border border-dashed border-black/10 text-xs text-muted-foreground dark:border-white/10">
								{t('player.not_playing')}
							</div>
						{/each}
					</div>
				</section>

				<!-- Bottom Section (40%): 2x2 Grid of Disc-Style Suggested Playlists / Albums -->
				{#if suggestedDiscs.length > 0}
					<section class="flex min-h-0 flex-[4] flex-col gap-2.5 overflow-hidden">
						<div class="flex shrink-0 items-center justify-between px-1">
							<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
								Playlists &amp; Gợi ý
							</h2>
						</div>

						<div class="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2.5 sm:gap-3">
							{#each suggestedDiscs as item (item.kind + ':' + item.id)}
								<div
									role="button"
									tabindex="0"
									onclick={() => {
										onModeChange('sidebar');
										openItem(item);
									}}
									onkeydown={(e) => {
										if (e.target !== e.currentTarget) return;
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											onModeChange('sidebar');
											openItem(item);
										}
									}}
									class="ease-liquid group flex min-h-0 cursor-pointer items-center gap-3 rounded-3xl border border-white/55 bg-white/58 px-3 py-2.5 backdrop-blur-md transition-[transform,background-color,border-color] duration-300 hover:-translate-y-[1px] hover:border-white/85 hover:bg-white/82 dark:border-white/[0.09] dark:bg-white/[0.05] dark:hover:border-white/18 dark:hover:bg-white/[0.1]"
								>
									<!-- Circular Disc with Center Hole (click disc to play immediately) -->
									<button
										type="button"
										onclick={(e) => {
											e.stopPropagation();
											playItem(item);
										}}
										aria-label={`${t('player.play')} ${item.title}`}
										class="ease-liquid relative size-12 shrink-0 cursor-pointer overflow-hidden rounded-full shadow-[0_10px_24px_rgba(15,15,24,0.2)] ring-1 ring-white/50 transition-transform duration-500 will-change-transform group-hover:rotate-[18deg] group-hover:scale-[1.04] xl:size-14 dark:ring-white/20 dark:shadow-[0_12px_26px_rgba(0,0,0,0.52)]"
									>
										{#if item.thumbnail}
											<img
												src={thumb(item.thumbnail, 180)}
												alt=""
												class="h-full w-full object-cover"
												loading="lazy"
												draggable="false"
											/>
										{/if}
										<!-- Disc sheen -->
										<span
											aria-hidden="true"
											class="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-black/20 via-transparent to-white/25"
										></span>
										<!-- Authentic center spindle hole -->
										<span
											aria-hidden="true"
											class="pointer-events-none absolute left-1/2 top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/85 bg-[#F5F5F7] shadow-inner xl:size-4 dark:border-white/40 dark:bg-[#0D0D12]"
										></span>
									</button>

									<div class="min-w-0 flex-1">
										<div class="truncate font-heading text-sm font-bold text-[#111114] dark:text-white">
											{item.title}
										</div>
										<div class="mt-0.5 line-clamp-2 text-xs leading-snug text-neutral-500 dark:text-neutral-400">
											{item.subtitle || (item.kind === 'album' ? t('common.albums') : t('common.playlists'))}
										</div>
									</div>
								</div>
							{/each}
						</div>
					</section>
				{/if}
			</div>
		</div>
	</div>
{/if}
