<script lang="ts">
	// "When you listen": 24x7 weekday x hour heatmap grid with top summary pills, shared 24-column
	// daypart zone bands & aligned hour axis ticks, staggered wave entrance, and frosted tooltip.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Calendar03Icon, Clock01Icon } from '@hugeicons/core-free-icons';
	import { busiest, heat, listened, tagOf, type Daypart } from '$lib/stats';
	import { currentLocale, t } from '$lib/i18n.svelte';

	let {
		hours,
		highlightedDaypart = null
	}: {
		hours: number[];
		highlightedDaypart?: Daypart | null;
	} = $props();

	const tag = $derived(tagOf(currentLocale.id));
	const max = $derived(Math.max(0, ...hours));
	const peak = $derived(busiest(hours));
	const shortDay = $derived(new Intl.DateTimeFormat(tag, { weekday: 'short' }));
	const longDay = $derived(new Intl.DateTimeFormat(tag, { weekday: 'long' }));
	const day = (d: number, h = 0) => new Date(2026, 0, 4 + d, h);
	const pad = (n: number) => String(n).padStart(2, '0');

	const ROWS = [1, 2, 3, 4, 5, 6, 0];
	const SHADES = [
		'bg-foreground/[0.055] dark:bg-white/[0.055]',
		'bg-primary/24 dark:bg-primary/26',
		'bg-primary/48 dark:bg-primary/52',
		'bg-primary/74 dark:bg-primary/76',
		'bg-primary'
	];

	const ZONES: { key: Daypart; from: number; to: number; range: string; dot: string }[] = [
		{
			key: 'night',
			from: 0,
			to: 5,
			range: '00h–05h',
			dot: 'color-mix(in oklab, var(--primary) 48%, #6366f1 52%)'
		},
		{
			key: 'morning',
			from: 6,
			to: 11,
			range: '06h–11h',
			dot: 'color-mix(in oklab, var(--primary) 54%, #f59e0b 46%)'
		},
		{
			key: 'afternoon',
			from: 12,
			to: 17,
			range: '12h–17h',
			dot: 'var(--primary)'
		},
		{
			key: 'evening',
			from: 18,
			to: 23,
			range: '18h–23h',
			dot: 'color-mix(in oklab, var(--primary) 56%, #ec4899 44%)'
		}
	];

	const MAJOR_TICKS = new Set([0, 6, 12, 18]);
	const MINOR_TICKS = new Set([3, 9, 15, 21, 23]);

	const peakDaySecs = $derived(
		peak ? Array.from({ length: 24 }, (_, h) => hours[peak.day * 24 + h] ?? 0).reduce((a, b) => a + b, 0) : 0
	);
	const peakHourSecs = $derived(
		peak ? ROWS.reduce((sum, d) => sum + (hours[d * 24 + peak.hour] ?? 0), 0) : 0
	);

	interface HoveredCell {
		d: number;
		h: number;
		secs: number;
		x: number;
		y: number;
	}

	let wrapEl = $state<HTMLDivElement | null>(null);
	let hovered = $state<HoveredCell | null>(null);
	let revealed = $state(false);
	let waveSettled = $state(false);

	function isLowPerf(): boolean {
		return (
			typeof document !== 'undefined' &&
			(document.documentElement.dataset.perf === 'low' ||
				document.documentElement.dataset.motionPace === 'minimal' ||
				document.documentElement.dataset.reduceMotion === 'true')
		);
	}

	function observeReveal(node: HTMLElement) {
		if (isLowPerf() || typeof IntersectionObserver === 'undefined') {
			revealed = true;
			waveSettled = true;
			return;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const startWave = () => {
			if (revealed) return;
			revealed = true;
			timer = setTimeout(() => {
				waveSettled = true;
			}, 920);
		};
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					startWave();
					io.disconnect();
				}
			},
			{ threshold: 0.14 }
		);
		io.observe(node);
		return {
			destroy() {
				io.disconnect();
				if (timer) clearTimeout(timer);
			}
		};
	}

	function showCell(el: HTMLElement, d: number, h: number, secs: number) {
		if (!wrapEl) return;
		const r = el.getBoundingClientRect();
		const pr = wrapEl.getBoundingClientRect();
		const rawX = r.left - pr.left + r.width / 2;
		const margin = Math.min(96, pr.width * 0.25);
		const x = Math.min(Math.max(margin, rawX), Math.max(margin, pr.width - margin));
		const y = r.top - pr.top;
		hovered = { d, h, secs, x, y };
	}

	function activeZoneForHour(h: number | undefined): Daypart | null {
		if (h === undefined) return null;
		return ZONES.find((z) => h >= z.from && h <= z.to)?.key ?? null;
	}

	const activeZone = $derived<Daypart | null>(activeZoneForHour(hovered?.h) ?? highlightedDaypart);
</script>

<div bind:this={wrapEl} class="relative flex h-full flex-col justify-between select-none">
	<!-- Top 2 Compact Frosted Glass Summary Pills -->
	{#if peak}
		<div class="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<div
				class="flex min-w-0 items-center gap-3 rounded-2xl border border-white/65 bg-white/55 px-3.5 py-2.5 shadow-[0_6px_18px_rgba(15,15,24,0.035),inset_0_1px_0_rgba(255,255,255,0.72)] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_24px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]"
			>
				<span
					class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/15"
				>
					<HugeiconsIcon strokeWidth={2} icon={Calendar03Icon} class="size-4" />
				</span>
				<div class="min-w-0 flex-1">
					<div class="truncate text-[11px] font-medium text-muted-foreground">
						{t('stats.busiest_weekday')}
					</div>
					<div class="mt-0.5 flex min-w-0 items-baseline gap-1.5">
						<span class="truncate font-heading text-sm font-bold text-[#111114] dark:text-white">
							{longDay.format(day(peak.day))}
						</span>
						<span class="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
							· {listened(peakDaySecs, tag)}
						</span>
					</div>
				</div>
			</div>

			<div
				class="flex min-w-0 items-center gap-3 rounded-2xl border border-white/65 bg-white/55 px-3.5 py-2.5 shadow-[0_6px_18px_rgba(15,15,24,0.035),inset_0_1px_0_rgba(255,255,255,0.72)] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_24px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]"
			>
				<span
					class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/15"
				>
					<HugeiconsIcon strokeWidth={2} icon={Clock01Icon} class="size-4" />
				</span>
				<div class="min-w-0 flex-1">
					<div class="truncate text-[11px] font-medium text-muted-foreground">
						{t('stats.busiest_hour')}
					</div>
					<div class="mt-0.5 flex min-w-0 items-baseline gap-1.5">
						<span class="truncate font-heading text-sm font-bold tabular-nums text-[#111114] dark:text-white">
							{pad(peak.hour)}:00 – {pad((peak.hour + 1) % 24)}:00
						</span>
						<span class="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
							· {listened(peakHourSecs, tag)}
						</span>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- Frosted Glass Cell Tooltip -->
	{#if hovered}
		<div
			role="status"
			class="hm-tooltip pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full rounded-2xl border border-white/75 bg-white/90 px-3 py-1.5 text-xs shadow-[0_14px_34px_rgba(15,15,24,0.16)] backdrop-blur-xl dark:border-white/15 dark:bg-[#141520]/92 dark:shadow-[0_16px_38px_rgba(0,0,0,0.56)]"
			style="left: {hovered.x}px; top: {hovered.y - 8}px;"
		>
			<div class="whitespace-nowrap font-semibold text-[#111114] dark:text-white">
				{longDay.format(day(hovered.d))} · {pad(hovered.h)}:00 – {pad((hovered.h + 1) % 24)}:00
			</div>
			<div class="mt-0.5 flex items-center gap-1.5 whitespace-nowrap">
				<span class="size-2 shrink-0 rounded-full bg-primary"></span>
				<span class="font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
					{listened(hovered.secs, tag)}
				</span>
			</div>
		</div>
	{/if}

	<!-- Shared 24-Column CSS Grid: Zones + 7x24 Cells + Aligned Hour Axis -->
	<div
		use:observeReveal
		class="grid grid-cols-[auto_repeat(24,minmax(0,1fr))] items-center gap-1 xl:gap-1.5"
	>
		<!-- Band 1: 4 Daypart Zone Strips (aligned 6 columns each) -->
		<span></span>
		{#each ZONES as zone (zone.key)}
			{@const zoneActive = activeZone === zone.key}
			<div
				class="hm-zone col-span-6 mb-1 flex min-w-0 items-center justify-between gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-medium transition-colors duration-200 sm:px-2 {zoneActive
					? 'border-primary/35 bg-primary/12 text-[#111114] dark:border-primary/40 dark:bg-primary/18 dark:text-white'
					: 'border-black/[0.05] bg-black/[0.025] text-muted-foreground dark:border-white/[0.06] dark:bg-white/[0.025]'}"
			>
				<span class="flex min-w-0 items-center gap-1">
					<span class="size-1.5 shrink-0 rounded-full" style="background: {zone.dot};"></span>
					<span class="truncate">{t(`stats.dayparts.${zone.key}`)}</span>
				</span>
				<span class="hidden shrink-0 tabular-nums opacity-75 md:inline">{zone.range}</span>
			</div>
		{/each}

		<!-- Band 2: 7 Weekday Rows x 24 Hour Cells -->
		{#each ROWS as d (d)}
			{@const rowActive = hovered?.d === d}
			<span
				class="pr-2 text-right text-xs transition-colors duration-150 {rowActive
					? 'font-semibold text-primary'
					: 'text-muted-foreground'}"
			>
				{shortDay.format(day(d))}
			</span>
			{#each { length: 24 } as _, h (h)}
				{@const secs = hours[d * 24 + h] ?? 0}
				{@const level = heat(secs, max)}
				{@const isHovered = hovered?.d === d && hovered?.h === h}
				<button
					type="button"
					aria-label="{longDay.format(day(d))} {pad(h)}:00 – {pad((h + 1) % 24)}:00 · {listened(secs, tag)}"
					class="hm-cell relative aspect-square w-full cursor-pointer rounded-[3px] focus:outline-none xl:rounded-[5px] {SHADES[level]}"
					class:hm-cell-active={level > 0}
					class:is-revealed={revealed}
					class:is-settled={waveSettled}
					class:is-hovered={isHovered}
					style="--col: {h};"
					onpointerenter={(e) => showCell(e.currentTarget, d, h, secs)}
					onpointerleave={() => {
						if (hovered?.d === d && hovered?.h === h) hovered = null;
					}}
					onfocus={(e) => showCell(e.currentTarget, d, h, secs)}
					onblur={() => {
						if (hovered?.d === d && hovered?.h === h) hovered = null;
					}}
					onclick={(e) => {
						if (isHovered) hovered = null;
						else showCell(e.currentTarget, d, h, secs);
					}}
				></button>
			{/each}
		{/each}

		<!-- Band 3: 24-Column Aligned Hour Axis -->
		<span></span>
		{#each { length: 24 } as _, h (h)}
			{@const isHoverHour = hovered?.h === h}
			{@const isMajor = MAJOR_TICKS.has(h)}
			{@const isMinor = MINOR_TICKS.has(h)}
			{@const nearHovered = hovered !== null && !isHoverHour && Math.abs(hovered.h - h) === 1}
			<div class="relative flex h-6 flex-col items-center pt-0.5">
				<span
					aria-hidden="true"
					class="rounded-full transition-colors duration-150 {isHoverHour
						? 'h-2 w-[2px] bg-primary'
						: isMajor
							? 'h-1.5 w-[1.5px] bg-foreground/28 dark:bg-white/32'
							: isMinor
								? 'h-1.5 w-px bg-foreground/18 dark:bg-white/20'
								: 'h-1 w-px bg-foreground/[0.08] dark:bg-white/[0.1]'}"
				></span>
				{#if isHoverHour}
					<span
						class="mt-0.5 whitespace-nowrap text-[10.5px] font-bold leading-none tabular-nums text-primary"
					>
						{pad(h)}h
					</span>
				{:else if (isMajor || isMinor) && !nearHovered}
					<span
						class="mt-0.5 whitespace-nowrap leading-none tabular-nums transition-opacity duration-150 {isMajor
							? 'text-[10.5px] font-semibold text-foreground/78 dark:text-white/78'
							: 'hidden text-[10px] font-medium text-muted-foreground/75 sm:block'}"
					>
						{pad(h)}h
					</span>
				{/if}
			</div>
		{/each}
	</div>

	<!-- Bottom-Right Density Legend -->
	<div class="mt-3 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
		<span>{t('stats.less')}</span>
		{#each SHADES as shade (shade)}
			<span class="h-3 w-3 rounded-[3px] {shade}"></span>
		{/each}
		<span>{t('stats.more')}</span>
	</div>
</div>

<style>
	.hm-cell {
		transition:
			transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hm-cell-active {
		opacity: 0;
		transform: scale(0.85);
		transition:
			opacity 420ms cubic-bezier(0.22, 1, 0.36, 1) calc(var(--col, 0) * 18ms),
			transform 420ms cubic-bezier(0.22, 1, 0.36, 1) calc(var(--col, 0) * 18ms),
			box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hm-cell-active.is-revealed {
		opacity: 1;
		transform: scale(1);
	}

	.hm-cell-active.is-settled {
		transition:
			opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hm-cell.is-hovered {
		z-index: 20;
		opacity: 1;
		transform: scale(1.22);
		transition:
			opacity 160ms cubic-bezier(0.22, 1, 0.36, 1),
			transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
		box-shadow:
			0 0 0 2px color-mix(in oklab, var(--primary) 88%, white 12%),
			0 4px 12px color-mix(in oklab, var(--primary) 35%, transparent);
	}

	:global(.dark) .hm-cell.is-hovered {
		box-shadow:
			0 0 0 2px rgba(255, 255, 255, 0.88),
			0 4px 14px color-mix(in oklab, var(--primary) 42%, transparent);
	}

	/* Low-perf safeguards */
	:global(:root[data-perf='low']) .hm-cell-active {
		opacity: 1;
		transform: none;
	}

	:global(:root[data-perf='low']) .hm-cell {
		transition: none;
	}

	:global(:root[data-perf='low']) .hm-tooltip {
		backdrop-filter: none !important;
		-webkit-backdrop-filter: none !important;
	}
</style>
