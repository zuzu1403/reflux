<script lang="ts">
	// "When you listen", in four: interactive SVG donut for morning, afternoon, evening and night,
	// clockwise sweep + center % count-up on reveal, legend cross-hover, and an animated persona
	// bento sub-card underneath. Respects `data-perf="low"` without breaking Windows reduced-motion.
	import { untrack } from 'svelte';
	import { DAYPARTS, dayparts, listened, tagOf, type Daypart } from '$lib/stats';
	import { currentLocale, t } from '$lib/i18n.svelte';

	let {
		hours,
		hoveredDaypart = $bindable<Daypart | null>(null)
	}: {
		hours: number[];
		hoveredDaypart?: Daypart | null;
	} = $props();

	const tag = $derived(tagOf(currentLocale.id));
	const percent = $derived(new Intl.NumberFormat(tag, { style: 'percent' }));
	const hourFmt = $derived(new Intl.DateTimeFormat(tag, { hour: 'numeric' }));
	const at = (h: number) => hourFmt.format(new Date(2026, 0, 4, h));

	const PALETTE: Record<Daypart, { color: string; glow: string }> = {
		morning: {
			color: 'color-mix(in oklab, var(--primary) 54%, #f59e0b 46%)',
			glow: 'color-mix(in oklab, var(--primary) 45%, #f59e0b 55%)'
		},
		afternoon: {
			color: 'var(--primary)',
			glow: 'var(--primary)'
		},
		evening: {
			color: 'color-mix(in oklab, var(--primary) 56%, #ec4899 44%)',
			glow: 'color-mix(in oklab, var(--primary) 45%, #ec4899 55%)'
		},
		night: {
			color: 'color-mix(in oklab, var(--primary) 48%, #6366f1 52%)',
			glow: 'color-mix(in oklab, var(--primary) 42%, #6366f1 58%)'
		}
	};

	const config = $derived({
		morning: { label: t('stats.dayparts.morning'), ...PALETTE.morning },
		afternoon: { label: t('stats.dayparts.afternoon'), ...PALETTE.afternoon },
		evening: { label: t('stats.dayparts.evening'), ...PALETTE.evening },
		night: { label: t('stats.dayparts.night'), ...PALETTE.night }
	});

	const secs = $derived(dayparts(hours));
	const total = $derived(DAYPARTS.reduce((sum, p) => sum + secs[p.key], 0));
	const top = $derived(DAYPARTS.reduce((a, b) => (secs[b.key] > secs[a.key] ? b : a)));
	const activeKey = $derived<Daypart>(hoveredDaypart ?? top.key);
	const sharePct = (k: Daypart) => (total ? (secs[k] / total) * 100 : 0);
	const shareText = (k: Daypart) => percent.format(total ? secs[k] / total : 0);

	// Geometry for the 200x200 SVG donut ring.
	const CX = 100;
	const CY = 100;
	const R = 72;
	const GAP_DEG = 16; // Accommodates stroke-linecap="round" caps + visible hairline spacing.
	const MIN_SWEEP = 3;

	function polar(deg: number) {
		const rad = (deg * Math.PI) / 180;
		return {
			x: CX + R * Math.cos(rad),
			y: CY + R * Math.sin(rad)
		};
	}

	function arcPath(startDeg: number, endDeg: number): string {
		const s = polar(startDeg);
		const e = polar(endDeg);
		const largeArc = endDeg - startDeg > 180 ? 1 : 0;
		return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${R} ${R} 0 ${largeArc} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
	}

	interface Segment {
		key: Daypart;
		label: string;
		secs: number;
		color: string;
		glow: string;
		path: string;
		isTop: boolean;
		index: number;
	}

	const segments = $derived.by<Segment[]>(() => {
		const nonZero = DAYPARTS.filter((p) => secs[p.key] > 0);
		if (!nonZero.length || total <= 0) return [];
		if (nonZero.length === 1) {
			const only = nonZero[0];
			const fullPath = `M ${CX} ${CY - R} A ${R} ${R} 0 1 1 ${CX} ${CY + R} A ${R} ${R} 0 1 1 ${CX} ${CY - R}`;
			return [
				{
					key: only.key,
					label: config[only.key].label,
					secs: secs[only.key],
					color: config[only.key].color,
					glow: config[only.key].glow,
					path: fullPath,
					isTop: true,
					index: 0
				}
			];
		}

		const available = 360 - nonZero.length * GAP_DEG;
		const rawSweeps = nonZero.map((p) => Math.max(MIN_SWEEP, (secs[p.key] / total) * available));
		const rawSum = rawSweeps.reduce((a, b) => a + b, 0);
		const scale = available / rawSum;

		let cursor = -90 + GAP_DEG / 2;
		return nonZero.map((p, idx) => {
			const sweep = rawSweeps[idx] * scale;
			const start = cursor;
			const end = cursor + sweep;
			cursor = end + GAP_DEG;
			return {
				key: p.key,
				label: config[p.key].label,
				secs: secs[p.key],
				color: config[p.key].color,
				glow: config[p.key].glow,
				path: arcPath(start, end),
				isTop: p.key === top.key,
				index: idx
			};
		});
	});

	let revealed = $state(false);
	let initialCountDone = $state(false);
	let displayPct = $state(0);

	const targetPct = $derived(sharePct(activeKey));

	function isLowPerf(): boolean {
		return (
			typeof document !== 'undefined' &&
			(document.documentElement.dataset.perf === 'low' ||
				document.documentElement.dataset.motionPace === 'minimal' ||
				document.documentElement.dataset.reduceMotion === 'true')
		);
	}

	function observeDonut(node: HTMLElement) {
		if (isLowPerf()) {
			revealed = true;
			displayPct = targetPct;
			initialCountDone = true;
			return;
		}
		if (typeof IntersectionObserver === 'undefined') {
			revealed = true;
			return;
		}
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					revealed = true;
					io.disconnect();
				}
			},
			{ threshold: 0.18 }
		);
		io.observe(node);
		return {
			destroy() {
				io.disconnect();
			}
		};
	}

	$effect(() => {
		const target = targetPct;
		if (!revealed) {
			displayPct = 0;
			return;
		}
		if (isLowPerf()) {
			displayPct = target;
			initialCountDone = true;
			return;
		}
		const from = untrack(() => (initialCountDone ? displayPct : 0));
		const duration = initialCountDone ? 260 : 700;
		const start = performance.now();
		let raf = 0;

		const step = (now: number) => {
			const elapsed = Math.min(1, (now - start) / duration);
			const eased = 1 - Math.pow(1 - elapsed, 3);
			displayPct = from + (target - from) * eased;
			if (elapsed < 1) {
				raf = requestAnimationFrame(step);
			} else {
				displayPct = target;
				initialCountDone = true;
			}
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});

	function setHover(key: Daypart | null) {
		hoveredDaypart = key;
	}

	function toggleSelect(key: Daypart) {
		hoveredDaypart = hoveredDaypart === key ? null : key;
	}
</script>

<!-- h-full: stretches cleanly alongside the 24x7 heatmap card on wider viewports. -->
<div
	use:observeDonut
	class="flex h-full flex-col justify-between rounded-2xl border border-white/60 bg-white/52 p-4.5 shadow-[0_8px_24px_rgba(15,15,24,0.04),inset_0_1px_0_rgba(255,255,255,0.72)] sm:p-5 dark:border-white/[0.1] dark:bg-white/[0.042] dark:shadow-[0_12px_30px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.05)]"
>
	<!-- Interactive SVG Donut Chart -->
	<div class="relative mx-auto aspect-square w-full max-w-[13.5rem] select-none">
		<svg viewBox="0 0 200 200" class="h-full w-full overflow-visible" aria-hidden="true">
			<!-- Ambient Track Ring -->
			<circle
				cx={CX}
				cy={CY}
				r={R}
				fill="none"
				stroke-width="15"
				class="stroke-black/[0.055] dark:stroke-white/[0.075]"
			/>

			<!-- Subtle Soft Glow Behind Dominant Segment -->
			{#each segments as seg (seg.key)}
				{#if seg.isTop}
					<path
						d={seg.path}
						fill="none"
						stroke={seg.glow}
						stroke-width="23"
						stroke-linecap="round"
						pathLength="100"
						stroke-dasharray="100"
						stroke-dashoffset={revealed ? 0 : 100}
						class="donut-dominant-glow"
						class:is-revealed={revealed}
						class:is-hovered={hoveredDaypart === seg.key}
						class:is-dimmed={hoveredDaypart !== null && hoveredDaypart !== seg.key}
						style="--seg-delay: {seg.index * 45}ms;"
					/>
				{/if}
			{/each}

			<!-- Interactive Arcs -->
			{#each segments as seg (seg.key)}
				{@const isHovered = hoveredDaypart === seg.key}
				{@const isDimmed = hoveredDaypart !== null && hoveredDaypart !== seg.key}
				<g
					role="button"
					tabindex="0"
					aria-label="{seg.label}: {shareText(seg.key)} · {listened(seg.secs, tag)}"
					class="donut-seg-group cursor-pointer focus:outline-none"
					class:is-hovered={isHovered}
					class:is-dimmed={isDimmed}
					onpointerenter={() => setHover(seg.key)}
					onpointerleave={() => {
						if (hoveredDaypart === seg.key) setHover(null);
					}}
					onfocus={() => setHover(seg.key)}
					onblur={() => {
						if (hoveredDaypart === seg.key) setHover(null);
					}}
					onclick={() => toggleSelect(seg.key)}
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							toggleSelect(seg.key);
						}
					}}
				>
					<!-- Wider invisible hit target so thin arcs stay effortless to hover -->
					<path d={seg.path} fill="none" stroke="transparent" stroke-width="26" />
					<path
						d={seg.path}
						fill="none"
						stroke={seg.color}
						stroke-width="15"
						stroke-linecap="round"
						pathLength="100"
						stroke-dasharray="100"
						stroke-dashoffset={revealed ? 0 : 100}
						class="donut-arc"
						class:is-revealed={revealed}
						style="--seg-delay: {seg.index * 45}ms;"
					/>
				</g>
			{/each}
		</svg>

		<!-- Center Animated Count-Up & Active Label -->
		<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center">
			<span
				class="font-heading text-[30px] font-bold leading-none tracking-tight text-[#111114] tabular-nums dark:text-white"
			>
				{percent.format(Math.round(displayPct) / 100)}
			</span>
			<span class="mt-1 max-w-full truncate text-xs font-semibold text-foreground/85">
				{config[activeKey].label}
			</span>
			<span class="mt-0.5 max-w-full truncate text-[11px] font-medium tabular-nums text-muted-foreground">
				{listened(secs[activeKey], tag)}
			</span>
		</div>
	</div>

	<!-- 2x2 Synchronized Interactive Legend -->
	<div class="mt-3.5 grid grid-cols-2 gap-1.5">
		{#each DAYPARTS as p (p.key)}
			{@const isHovered = hoveredDaypart === p.key}
			{@const isDimmed = hoveredDaypart !== null && hoveredDaypart !== p.key}
			<button
				type="button"
				title="{at(p.from)} – {at(p.to)}"
				onpointerenter={() => setHover(p.key)}
				onpointerleave={() => {
					if (hoveredDaypart === p.key) setHover(null);
				}}
				onfocus={() => setHover(p.key)}
				onblur={() => {
					if (hoveredDaypart === p.key) setHover(null);
				}}
				onclick={() => toggleSelect(p.key)}
				class="legend-chip flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-transparent px-2.5 py-1.5 text-left text-xs focus:outline-none {isHovered
					? 'border-white/75 bg-white/85 shadow-xs dark:border-white/15 dark:bg-white/[0.1]'
					: 'hover:bg-white/55 dark:hover:bg-white/[0.06]'} {isDimmed ? 'opacity-50' : 'opacity-100'}"
			>
				<span
					class="h-2.5 w-2.5 shrink-0 rounded-[3.5px]"
					style="background: {config[p.key].color};"
				></span>
				<span class="truncate font-medium text-muted-foreground {isHovered ? 'text-foreground' : ''}">
					{config[p.key].label}
				</span>
				<span class="ml-auto shrink-0 font-semibold tabular-nums text-[#111114] dark:text-white">
					{shareText(p.key)}
				</span>
			</button>
		{/each}
	</div>

	<!-- Featured Persona Bento Sub-Card -->
	<div class="persona-card persona-{top.key} mt-4 rounded-2xl border p-3.5">
		<div class="flex items-start gap-3">
			<div
				class="persona-icon-box flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/60 bg-white/72 shadow-2xs dark:border-white/12 dark:bg-white/[0.08]"
				aria-hidden="true"
			>
				{#if top.key === 'night'}
					<!-- Crescent Moon swaying + twinkling stars -->
					<svg viewBox="0 0 28 28" class="size-5.5 overflow-visible" fill="none">
						<path
							class="si-anim persona-moon-sway"
							d="M19.8 16.9A7.4 7.4 0 0 1 11.1 8.2a7.5 7.5 0 1 0 8.7 8.7Z"
							fill="currentColor"
							fill-opacity="0.22"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linejoin="round"
						/>
						<circle class="si-anim persona-star-twinkle" cx="20.5" cy="7.5" r="1.25" fill="currentColor" />
						<circle
							class="si-anim persona-star-twinkle persona-delay-2"
							cx="16.2"
							cy="5.4"
							r="0.85"
							fill="currentColor"
						/>
					</svg>
				{:else if top.key === 'morning'}
					<!-- Sunrise rays rotating + horizon line -->
					<svg viewBox="0 0 28 28" class="size-5.5 overflow-visible" fill="none">
						<g class="si-anim persona-rays-spin">
							<path
								d="M14 4.2v2.2M6.9 7.1l1.5 1.5M21.1 7.1l-1.5 1.5M4.5 14h2.2M21.3 14h2.2"
								stroke="currentColor"
								stroke-width="1.6"
								stroke-linecap="round"
							/>
						</g>
						<path
							class="si-anim persona-core-breathe"
							d="M9.5 17a4.5 4.5 0 0 1 9 0"
							fill="currentColor"
							fill-opacity="0.24"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linecap="round"
						/>
						<path
							d="M5 19.5h18M8.5 22.5h11"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							opacity="0.7"
						/>
					</svg>
				{:else if top.key === 'afternoon'}
					<!-- Radiant sun + gentle floating cloud -->
					<svg viewBox="0 0 28 28" class="size-5.5 overflow-visible" fill="none">
						<g class="si-anim persona-rays-spin">
							<path
								d="M14 3.8v2.2M14 22v2.2M3.8 14H6M22 14h2.2M6.8 6.8l1.6 1.6M19.6 19.6l1.6 1.6M21.2 6.8l-1.6 1.6M8.4 19.6l-1.6 1.6"
								stroke="currentColor"
								stroke-width="1.55"
								stroke-linecap="round"
							/>
						</g>
						<circle
							cx="14"
							cy="14"
							r="4.2"
							fill="currentColor"
							fill-opacity="0.22"
							stroke="currentColor"
							stroke-width="1.75"
						/>
						<path
							class="si-anim persona-float-x"
							d="M11.5 20.5h7a2 2 0 0 0 0-4h-.3a2.6 2.6 0 0 0-5-.5 1.8 1.8 0 0 0-1.7 4.5Z"
							fill="var(--background)"
							fill-opacity="0.72"
							stroke="currentColor"
							stroke-width="1.35"
						/>
					</svg>
				{:else}
					<!-- Sunset dipping sun + evening twilight star -->
					<svg viewBox="0 0 28 28" class="size-5.5 overflow-visible" fill="none">
						<path
							class="si-anim persona-sun-dip"
							d="M9 16.5a5 5 0 0 1 10 0"
							fill="currentColor"
							fill-opacity="0.24"
							stroke="currentColor"
							stroke-width="1.75"
							stroke-linecap="round"
						/>
						<path
							d="M5 18.8h18M7.5 21.8h13"
							stroke="currentColor"
							stroke-width="1.55"
							stroke-linecap="round"
							opacity="0.75"
						/>
						<circle class="si-anim persona-star-twinkle" cx="21" cy="7.5" r="1.2" fill="currentColor" />
						<circle
							class="si-anim persona-star-twinkle persona-delay-2"
							cx="7"
							cy="8.8"
							r="0.9"
							fill="currentColor"
						/>
					</svg>
				{/if}
			</div>

			<div class="min-w-0 flex-1">
				<div class="font-heading text-[15px] font-bold leading-snug tracking-tight text-[#111114] dark:text-white">
					{t(`stats.persona.${top.key}`)}
				</div>
				<p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
					{t('stats.persona_hint', { from: at(top.from), to: at(top.to) })}
				</p>
			</div>
		</div>
	</div>
</div>

<style>
	.donut-seg-group {
		transform-box: view-box;
		transform-origin: 100px 100px;
		transition:
			transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.donut-seg-group.is-hovered {
		transform: scale(1.035);
	}

	.donut-seg-group.is-dimmed {
		opacity: 0.32;
	}

	.donut-arc {
		opacity: 0;
		transition:
			stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1) var(--seg-delay, 0ms),
			opacity 360ms cubic-bezier(0.22, 1, 0.36, 1) var(--seg-delay, 0ms);
	}

	.donut-arc.is-revealed {
		opacity: 1;
	}

	.donut-dominant-glow {
		opacity: 0;
		filter: blur(7px);
		transform-box: view-box;
		transform-origin: 100px 100px;
		transition:
			stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1) var(--seg-delay, 0ms),
			opacity 320ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.donut-dominant-glow.is-revealed {
		opacity: 0.28;
	}

	.donut-dominant-glow.is-hovered {
		opacity: 0.4;
		transform: scale(1.035);
	}

	.donut-dominant-glow.is-dimmed {
		opacity: 0.08;
	}

	.legend-chip {
		transition:
			background-color 200ms cubic-bezier(0.22, 1, 0.36, 1),
			border-color 200ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.legend-chip:active {
		transform: scale(0.98);
	}

	/* Persona Bento Sub-Card Themes (harmonious on both Light and Dark glass) */
	.persona-card {
		transition:
			background 300ms cubic-bezier(0.22, 1, 0.36, 1),
			border-color 300ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.persona-night {
		border-color: rgba(99, 102, 241, 0.22);
		background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.07) 100%);
	}
	.persona-night .persona-icon-box {
		color: #4f46e5;
	}

	.persona-morning {
		border-color: rgba(245, 158, 11, 0.24);
		background: linear-gradient(135deg, rgba(251, 191, 36, 0.13) 0%, rgba(249, 115, 22, 0.07) 100%);
	}
	.persona-morning .persona-icon-box {
		color: #d97706;
	}

	.persona-afternoon {
		border-color: color-mix(in oklab, var(--primary) 24%, transparent);
		background: linear-gradient(
			135deg,
			color-mix(in oklab, var(--primary) 13%, transparent) 0%,
			rgba(14, 165, 233, 0.08) 100%
		);
	}
	.persona-afternoon .persona-icon-box {
		color: var(--primary);
	}

	.persona-evening {
		border-color: rgba(236, 72, 153, 0.22);
		background: linear-gradient(135deg, rgba(244, 63, 94, 0.1) 0%, rgba(168, 85, 247, 0.08) 100%);
	}
	.persona-evening .persona-icon-box {
		color: #db2777;
	}

	:global(.dark) .persona-night {
		border-color: rgba(129, 140, 248, 0.22);
		background: linear-gradient(135deg, rgba(99, 102, 241, 0.16) 0%, rgba(139, 92, 246, 0.1) 100%);
	}
	:global(.dark) .persona-night .persona-icon-box {
		color: #a5b4fc;
	}

	:global(.dark) .persona-morning {
		border-color: rgba(251, 191, 36, 0.22);
		background: linear-gradient(135deg, rgba(245, 158, 11, 0.15) 0%, rgba(249, 115, 22, 0.08) 100%);
	}
	:global(.dark) .persona-morning .persona-icon-box {
		color: #fcd34d;
	}

	:global(.dark) .persona-afternoon {
		border-color: color-mix(in oklab, var(--primary) 26%, transparent);
		background: linear-gradient(
			135deg,
			color-mix(in oklab, var(--primary) 17%, transparent) 0%,
			rgba(56, 189, 248, 0.09) 100%
		);
	}
	:global(.dark) .persona-afternoon .persona-icon-box {
		color: color-mix(in oklab, var(--primary) 72%, white 28%);
	}

	:global(.dark) .persona-evening {
		border-color: rgba(244, 114, 182, 0.22);
		background: linear-gradient(135deg, rgba(236, 72, 153, 0.15) 0%, rgba(168, 85, 247, 0.1) 100%);
	}
	:global(.dark) .persona-evening .persona-icon-box {
		color: #f9a8d4;
	}

	/* Persona SVG Mini Motion (pure 60fps CSS keyframes; paused cleanly via .si-anim in layout.css) */
	.persona-moon-sway {
		transform-box: fill-box;
		transform-origin: center;
		animation: persona-moon-sway 4.4s ease-in-out infinite;
	}

	.persona-star-twinkle {
		transform-box: fill-box;
		transform-origin: center;
		animation: persona-star-twinkle 2.8s ease-in-out infinite;
	}

	.persona-delay-2 {
		animation-delay: 1.1s;
	}

	.persona-rays-spin {
		transform-box: view-box;
		transform-origin: 14px 14px;
		animation: persona-rays-spin 18s linear infinite;
	}

	.persona-core-breathe {
		transform-box: fill-box;
		transform-origin: bottom center;
		animation: persona-core-breathe 3.6s ease-in-out infinite;
	}

	.persona-float-x {
		animation: persona-float-x 4.2s ease-in-out infinite;
	}

	.persona-sun-dip {
		transform-box: fill-box;
		transform-origin: bottom center;
		animation: persona-sun-dip 3.8s ease-in-out infinite;
	}

	@keyframes persona-moon-sway {
		0%,
		100% {
			transform: rotate(-4deg);
		}
		50% {
			transform: rotate(5deg);
		}
	}

	@keyframes persona-star-twinkle {
		0%,
		100% {
			opacity: 0.35;
			transform: scale(0.8);
		}
		50% {
			opacity: 1;
			transform: scale(1.15);
		}
	}

	@keyframes persona-rays-spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes persona-core-breathe {
		0%,
		100% {
			transform: scale(0.95);
		}
		50% {
			transform: scale(1.06);
		}
	}

	@keyframes persona-float-x {
		0%,
		100% {
			transform: translateX(-1.2px);
		}
		50% {
			transform: translateX(1.6px);
		}
	}

	@keyframes persona-sun-dip {
		0%,
		100% {
			transform: translateY(0.8px) scale(0.97);
		}
		50% {
			transform: translateY(-0.6px) scale(1.04);
		}
	}

	/* Honor low-performance / reduced-motion flags without breaking Windows default reduced-motion */
	:global(:root[data-perf='low']) .donut-dominant-glow {
		display: none;
	}

	:global(:root[data-perf='low']) .donut-arc,
	:global(:root[data-motion-pace='minimal']) .donut-arc,
	:global(:root[data-reduce-motion='true']) .donut-arc {
		transition: none;
		opacity: 1;
	}

	:global(:root[data-perf='low']) .donut-seg-group {
		transition: opacity 120ms ease-out;
	}
</style>
