<script lang="ts">
	import { onDestroy } from 'svelte';
	import * as api from '$lib/api';
	import { playback, ui } from '$lib/player.svelte';
	import { appVisibility, appearance } from '$lib/theme.svelte';
	import { getLyricsWaitState } from '$lib/lyricswait';
	import { wordGlowFilter, wordMotionTransform } from '$lib/lyricmotion';
	import { smoothScroll } from '$lib/smoothscroll';
	import BilingualToggle from './BilingualToggle.svelte';
	import LyricsWaitDots from './LyricsWaitDots.svelte';

	interface WordSpan {
		text: string;
		startMs: number;
		endMs: number;
	}

	let {
		lyrics,
		visible = true,
		variant = 'on-art',
		compact = false,
		immersive = false,
		hideBilingualButton = false
	}: {
		lyrics: api.Lyrics | null;
		visible?: boolean;
		variant?: 'on-art' | 'surface';
		compact?: boolean;
		immersive?: boolean;
		hideBilingualButton?: boolean;
	} = $props();

	const lines = $derived(lyrics && !lyrics.instrumental ? lyrics.lines : []);
	const synced = $derived(!!lyrics?.synced && lines.length > 0);
	const hasBilingual = $derived(
		lines.some(
			(l) =>
				(l.romanized && l.romanized.trim() && l.romanized.trim() !== l.text.trim()) ||
				(l.translation && l.translation.trim() && l.translation.trim() !== l.text.trim())
		)
	);

	// Phase-locked 60fps local playback clock — avoids 250ms mpv tick micro-snaps!
	let livePos = $state(playback.position);
	let lastTrackId = '';

	$effect(() => {
		const id = playback.now?.videoId ?? '';
		const pos = playback.position;
		if (id !== lastTrackId || Math.abs(pos - livePos) > 0.4 || playback.paused || !visible) {
			lastTrackId = id;
			livePos = pos;
		}
	});

	$effect(() => {
		if (
			!visible ||
			!synced ||
			playback.paused ||
			(!immersive && (ui.theaterOpen || ui.fullLyricsOpen)) ||
			!appVisibility.visible
		) {
			return;
		}

		let lastTime = performance.now();
		let raf = 0;

		function tick(now: number) {
			const dt = Math.min(0.1, (now - lastTime) / 1000);
			lastTime = now;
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

	const activeIndex = $derived.by(() => {
		if (!lines.length) return -1;
		if (!synced) return 0;
		let idx = -1;
		for (let i = 0; i < lines.length; i++) {
			const t = lines[i].time_ms;
			if (t === undefined) continue;
			if (t > currentMs) break;
			idx = i;
		}
		return idx;
	});

	const timedLines = $derived.by<WordSpan[][]>(() => {
		return lines.map((line, idx) => {
			if (line.words?.length) {
				const lead = line.words.filter((w) => !w.bg);
				const src = lead.length ? lead : line.words;
				return src.map((w) => ({
					text: w.text,
					startMs: w.start_ms,
					endMs: Math.max(w.start_ms + 80, w.end_ms)
				}));
			}

			if (appearance.enhancedLyrics && !appearance.enhancedLyricsLineSync) {
				return [];
			}

			const raw = line.text.trim();
			if (!raw) return [];
			const tokens = raw.split(/\s+/);
			const startMs = line.time_ms ?? 0;
			const nextStart = lines[idx + 1]?.time_ms;
			const rawEnd =
				line.end_time_ms ??
				(nextStart !== undefined && nextStart > startMs ? nextStart : startMs + 3200);
			const duration = Math.max(450, Math.min(rawEnd - startMs, 6200));
			const sweepSpan = duration * 0.9;

			const weights = tokens.map((tok) => Math.max(1.5, tok.length));
			const totalWeight = weights.reduce((a, b) => a + b, 0);

			let cursor = startMs;
			return tokens.map((tok, i) => {
				const slice = (weights[i] / totalWeight) * sweepSpan;
				const wStart = cursor;
				const wEnd = cursor + Math.max(90, slice);
				cursor = wEnd;
				return {
					text: i < tokens.length - 1 ? `${tok} ` : tok,
					startMs: wStart,
					endMs: wEnd
				};
			});
		});
	});

	function wordProgress(w: WordSpan): number {
		if (!synced) return 100;
		if (currentMs <= w.startMs) return 0;
		if (currentMs >= w.endMs) return 100;
		return ((currentMs - w.startMs) / Math.max(1, w.endMs - w.startMs)) * 100;
	}

	function activeWordStyle(w: WordSpan, pct: number, singing: boolean): string {
		const pVar = `--p: ${pct.toFixed(2)};`;
		if (!appearance.enhancedLyrics) return pVar;
		if (appearance.lyricsAnim === 'none') {
			return `${pVar} transform: translate3d(0,0,0); filter: none;`;
		}
		const reduceMotion =
			typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
		const tf = reduceMotion
			? 'translate3d(0,0,0)'
			: wordMotionTransform(
					appearance.lyricsAnim,
					appearance.lyricsAnimStrength,
					currentMs - w.startMs,
					w.endMs - w.startMs
				);
		const flt = wordGlowFilter(appearance.lyricsGlow, pct / 100, singing, variant);
		return `${pVar} transform: ${tf}; filter: ${flt};`;
	}

	const SCROLL_LAMBDA = 6.8;
	let containerEl = $state<HTMLDivElement | null>(null);
	let userScrolling = false;
	let userScrollTimer: ReturnType<typeof setTimeout> | undefined;
	let lastPositionedKey = '';

	let scrollRaf = 0;
	let scrollTarget = 0;
	let scrollCurrent = 0;
	let scrollLastTime = 0;
	let scrollActive = false;

	function stopAutoScroll() {
		if (scrollRaf) {
			cancelAnimationFrame(scrollRaf);
			scrollRaf = 0;
		}
		scrollActive = false;
	}

	function stepScroll(now: number) {
		scrollRaf = 0;
		const el = containerEl;
		if (!el || !visible || userScrolling) {
			scrollActive = false;
			return;
		}
		const dt = scrollLastTime ? Math.min(0.05, Math.max(0.001, (now - scrollLastTime) / 1000)) : 1 / 60;
		scrollLastTime = now;

		const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
		scrollTarget = Math.max(0, Math.min(maxScroll, scrollTarget));
		const diff = scrollTarget - scrollCurrent;

		if (Math.abs(diff) < 0.35) {
			scrollCurrent = scrollTarget;
			el.scrollTop = scrollTarget;
			scrollActive = false;
			return;
		}

		const factor = 1 - Math.exp(-SCROLL_LAMBDA * dt);
		scrollCurrent += diff * factor;
		el.scrollTop = scrollCurrent;
		scrollRaf = requestAnimationFrame(stepScroll);
	}

	function animateScrollTo(el: HTMLElement, targetTop: number, instant: boolean) {
		const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
		scrollTarget = Math.max(0, Math.min(maxScroll, targetTop));
		if (instant || document.documentElement.dataset.reduceMotion === 'true') {
			stopAutoScroll();
			el.scrollTop = scrollTarget;
			scrollCurrent = scrollTarget;
			return;
		}
		if (!scrollActive) {
			scrollCurrent = el.scrollTop;
			scrollLastTime = performance.now();
			scrollActive = true;
			scrollRaf = requestAnimationFrame(stepScroll);
		}
	}

	function onUserScrollIntent() {
		stopAutoScroll();
		userScrolling = true;
		clearTimeout(userScrollTimer);
		userScrollTimer = setTimeout(() => {
			userScrolling = false;
		}, 3000);
	}

	onDestroy(() => {
		stopAutoScroll();
		clearTimeout(userScrollTimer);
	});

	const waitState = $derived(getLyricsWaitState(lyrics, currentMs, activeIndex));
	const isWaiting = $derived(waitState.waiting);
	const waitAfterIndex = $derived(waitState.afterIndex);

	$effect(() => {
		const idx = activeIndex;
		const waiting = isWaiting;
		const afterIdx = waitAfterIndex;
		const mode = effectMode;
		const subline = appearance.lyricsSubline;
		const fontSize = appearance.lyricsFontSize;
		const el = containerEl;
		const trackKey = `${playback.now?.videoId ?? ''}:${lines.length}`;
		if (!visible || !el) {
			stopAutoScroll();
			return;
		}
		if (userScrolling) return;

		const measureRaf = requestAnimationFrame(() => {
			if (!el.isConnected) return;
			const row = waiting
				? el.querySelector<HTMLElement>('[data-wait-dots]') ??
					(idx >= 0 ? el.querySelector<HTMLElement>(`[data-lyric-idx="${idx}"]`) : null)
				: idx >= 0
					? el.querySelector<HTMLElement>(`[data-lyric-idx="${idx}"]`)
					: null;
			if (!row) return;

			let top = 0;
			let n: HTMLElement | null = row;
			let reachedEl = false;
			while (n && n !== el) {
				top += n.offsetTop;
				const p = n.offsetParent as HTMLElement | null;
				if (p === el) {
					reachedEl = true;
					break;
				}
				if (!p || !el.contains(p)) break;
				n = p;
			}
			const offsetInEl = reachedEl ? top : row.offsetTop;
			const targetTop = offsetInEl + row.offsetHeight / 2 - el.clientHeight / 2;

			const isInitialForTrack = lastPositionedKey !== trackKey;
			lastPositionedKey = trackKey;
			animateScrollTo(el, targetTop, isInitialForTrack);
		});

		void afterIdx;
		void mode;
		void subline;
		void fontSize;
		return () => cancelAnimationFrame(measureRaf);
	});

	function seekToLine(line: api.LyricLine) {
		if (line.time_ms === undefined) return;
		userScrolling = false;
		clearTimeout(userScrollTimer);
		api.seek(line.time_ms / 1000);
	}

	const effectMode = $derived(appearance.lyricsEffect);
	const alignCenter = $derived(appearance.lyricsAlign === 'center');
	const sizeClass = $derived.by(() => {
		const s = appearance.lyricsFontSize;
		if (immersive) {
			if (s === 'sm') return 'text-[22px] sm:text-[26px]';
			if (s === 'lg') return 'text-[28px] sm:text-[34px]';
			return 'text-[25px] sm:text-[30px]';
		}
		if (variant === 'on-art') {
			if (s === 'sm') return 'text-[15px]';
			if (s === 'lg') return 'text-[20px]';
			return 'text-[17px]';
		}
		if (s === 'sm') return 'text-[14.5px]';
		if (s === 'lg') return 'text-[18.5px]';
		return 'text-base';
	});

	function lineStyle(idx: number): string {
		if (!synced || activeIndex < 0) return 'filter: none; opacity: 0.92; transform: scale(1);';
		const dist = Math.abs(idx - activeIndex);

		if (!appearance.lyricsDimInactive) {
			if (dist === 0) return 'filter: none; opacity: 1; transform: scale(1.03);';
			return 'filter: none; opacity: 0.78; transform: scale(1);';
		}

		if (effectMode === 'soft-focus') {
			if (dist === 0) return 'filter: blur(0px); opacity: 1; transform: scale(1.02);';
			if (dist === 1) return 'filter: blur(2.6px); opacity: 0.45; transform: scale(0.985);';
			return 'filter: blur(5.2px); opacity: 0.16; transform: scale(0.96);';
		}

		if (effectMode === 'spotlight') {
			if (dist === 0) {
				return 'filter: drop-shadow(0 0 18px var(--k-glow)); opacity: 1; transform: scale(1.12);';
			}
			if (dist === 1) return 'filter: none; opacity: 0.22; transform: scale(0.93);';
			return 'filter: none; opacity: 0.09; transform: scale(0.9);';
		}

		if (effectMode === 'clean-fade') {
			if (dist === 0) {
				return 'filter: none; opacity: 1; transform: translate3d(0, -2px, 0) scale(1);';
			}
			if (dist === 1) {
				return 'filter: none; opacity: 0.38; transform: translate3d(0, 0, 0) scale(0.99);';
			}
			return 'filter: none; opacity: 0.15; transform: translate3d(0, 2px, 0) scale(0.98);';
		}

		// Default: 'liquid-karaoke'
		if (dist === 0) return 'filter: blur(0px); opacity: 1; transform: scale(1.03);';
		if (dist === 1) return 'filter: blur(1.4px); opacity: 0.56; transform: scale(1);';
		return 'filter: blur(3.2px); opacity: 0.26; transform: scale(0.98);';
	}

	function sublineFor(line: api.LyricLine): { primary: string; secondary?: string } | null {
		if (!appearance.lyricsSubline) return null;
		const orig = line.text.trim();
		const rom = line.romanized?.trim();
		const tr = line.translation?.trim();
		const validRom = rom && rom !== orig ? rom : undefined;
		const validTr = tr && tr !== orig && tr !== validRom ? tr : undefined;
		if (validRom && validTr) return { primary: validRom, secondary: validTr };
		if (validTr) return { primary: validTr };
		if (validRom) return { primary: validRom };
		return null;
	}
</script>

{#if visible && (lines.length > 0 || lyrics?.instrumental)}
	<div class="group/kwrap relative h-full w-full">
		{#if !hideBilingualButton && hasBilingual}
			<div
				onclick={(e) => e.stopPropagation()}
				role="presentation"
				class="absolute right-3 top-2.5 z-20"
			>
				<BilingualToggle {variant} size="sm" />
			</div>
		{/if}

		<!-- svelte-ignore a11y_no_static_element_interactions -- handlers only pause auto-scroll while manually reading lyrics -->
		<div
			bind:this={containerEl}
			data-lyrics-effect={effectMode}
			onwheel={onUserScrollIntent}
			ontouchstart={onUserScrollIntent}
			onpointerdown={onUserScrollIntent}
			use:smoothScroll
			class="karaoke-scroll relative h-full w-full overflow-y-auto {immersive
				? 'px-6 py-16 sm:px-10'
				: 'px-5 py-12'} {variant === 'on-art'
				? 'karaoke-on-art'
				: 'karaoke-surface'} {alignCenter ? 'text-center is-centered' : 'text-left is-left'}"
			style="-webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%); mask-image: linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%);"
		>
			{#if lyrics?.instrumental}
				<div class="flex h-full min-h-[120px] items-center justify-center">
					<LyricsWaitDots
						paused={playback.paused}
						tone={variant === 'on-art' ? 'on-art' : 'accent'}
						size={compact ? 'md' : 'lg'}
					/>
				</div>
			{:else}
				<div
					class="flex flex-col {immersive
						? 'mx-auto w-full max-w-3xl gap-6 py-[30vh]'
						: compact
							? 'gap-3.5 py-12'
							: 'gap-4 py-14'}"
				>
					{#if waitState.waiting && waitState.kind === 'intro'}
						<div
							data-wait-dots
							class="flex py-2 {alignCenter ? 'justify-center' : 'justify-start px-2'}"
						>
							<LyricsWaitDots
								paused={playback.paused}
								tone={variant === 'on-art' ? 'on-art' : 'accent'}
								size={compact ? 'md' : 'lg'}
								align={alignCenter ? 'center' : 'left'}
							/>
						</div>
					{/if}
					{#each lines as line, idx (idx)}
						{@const isActive = synced && idx === activeIndex && !waitState.waiting}
						{@const words = timedLines[idx] ?? []}
						{@const sub = sublineFor(line)}
						<button
							type="button"
							data-lyric-idx={idx}
							onclick={() => seekToLine(line)}
							disabled={line.time_ms === undefined}
							style={lineStyle(idx)}
							class="karaoke-line block w-full cursor-pointer rounded-xl px-2 py-0.5 font-heading leading-snug tracking-tight disabled:cursor-default {sizeClass} {alignCenter
								? 'text-center'
								: 'text-left'} {variant === 'on-art'
								? 'font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]'
								: 'font-semibold text-[#111114] dark:text-white'} {isActive ? 'is-active' : ''}"
						>
							{#if effectMode === 'liquid-karaoke' && isActive && words.length > 0}
								{#each words as w, wi (wi)}
									{@const pct = wordProgress(w)}
									{@const singing = pct > 0 && pct < 100}
									<span
										class="karaoke-word {appearance.enhancedLyrics ? 'is-enhanced' : ''} {singing ? 'is-singing' : ''} {pct >= 100 ? 'is-lit' : ''}"
										style={activeWordStyle(w, pct, singing)}
									>{w.text}</span>{#if !w.text.endsWith(' ')}{' '}{/if}
								{/each}
							{:else}
								<span>{line.text || '\u00A0'}</span>
							{/if}

							{#if sub}
								<span
									class="mt-1 block font-sans text-[0.74em] font-medium leading-snug tracking-normal {variant === 'on-art'
										? 'text-white/78'
										: 'text-neutral-600 dark:text-neutral-300'}"
								>
									{sub.primary}
								</span>
								{#if sub.secondary}
									<span
										class="mt-0.5 block font-sans text-[0.70em] font-normal leading-snug tracking-normal {variant === 'on-art'
											? 'text-white/64'
											: 'text-neutral-500 dark:text-neutral-400'}"
									>
										{sub.secondary}
									</span>
								{/if}
							{/if}
						</button>
						{#if waitState.waiting && waitState.kind === 'break' && waitState.afterIndex === idx}
							<div
								data-wait-dots
								class="flex py-2 {alignCenter ? 'justify-center' : 'justify-start px-2'}"
							>
								<LyricsWaitDots
									paused={playback.paused}
									tone={variant === 'on-art' ? 'on-art' : 'accent'}
									size={compact ? 'md' : 'lg'}
									align={alignCenter ? 'center' : 'left'}
								/>
							</div>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.karaoke-scroll {
		scroll-behavior: auto;
		scrollbar-width: none;
	}
	.karaoke-scroll::-webkit-scrollbar {
		display: none;
	}

	.karaoke-line {
		transition:
			filter 520ms var(--ease-fluid, cubic-bezier(0.42, 0, 0.2, 1)),
			opacity 520ms var(--ease-fluid, cubic-bezier(0.42, 0, 0.2, 1)),
			transform 520ms var(--ease-fluid, cubic-bezier(0.42, 0, 0.2, 1));
		will-change: transform, opacity, filter;
		transform-origin: center center;
	}

	.is-left .karaoke-line {
		transform-origin: left center;
	}

	.karaoke-on-art {
		--k-lit: #ffffff;
		--k-dim: rgba(255, 255, 255, 0.36);
		--k-glow: rgba(255, 255, 255, 0.62);
	}

	.karaoke-surface {
		--k-lit: #111114;
		--k-dim: rgba(17, 17, 20, 0.28);
		--k-glow: color-mix(in oklab, var(--lyric-glow-color, var(--primary)) 60%, transparent);
	}

	:global(.dark) .karaoke-surface {
		--k-lit: #ffffff;
		--k-dim: rgba(255, 255, 255, 0.34);
		--k-glow: color-mix(in oklab, var(--lyric-glow-color, var(--primary)) 65%, transparent);
	}

	.karaoke-word {
		display: inline-block;
		white-space: pre-wrap;
		background-image: linear-gradient(
			90deg,
			var(--k-lit) 0%,
			var(--k-lit) calc(var(--p, 0) * 1% - 6%),
			var(--k-dim) calc(var(--p, 0) * 1% + 8%),
			var(--k-dim) 100%
		);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		transition:
			transform 300ms var(--ease-fluid, cubic-bezier(0.42, 0, 0.2, 1)),
			filter 300ms var(--ease-fluid, cubic-bezier(0.42, 0, 0.2, 1));
	}

	.karaoke-word.is-enhanced {
		transition: none;
		will-change: transform, filter;
	}

	.karaoke-word.is-singing {
		transform: translate3d(0, -1.5px, 0);
		filter: drop-shadow(0 0 12px var(--k-glow));
	}

	.karaoke-word.is-lit {
		transform: translate3d(0, 0, 0);
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--k-glow) 45%, transparent));
	}
</style>
