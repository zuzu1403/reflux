<script lang="ts">
	import { listened, tagOf, type Bar } from '$lib/stats';
	import { currentLocale, t } from '$lib/i18n.svelte';

	let {
		bars,
		monthly,
		peak
	}: { bars: Bar[]; monthly: boolean; peak?: string } = $props();

	const tag = $derived(tagOf(currentLocale.id));
	const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, opts);

	const step = $derived(Math.ceil(Math.max(1, bars.length) / (monthly ? 12 : 7)));
	const ticks = $derived(
		new Set(bars.filter((_, i) => (bars.length - 1 - i) % step === 0).map((b) => b.key))
	);
	const spansYears = $derived(
		bars.length > 1 && bars[0].date.getFullYear() !== bars[bars.length - 1].date.getFullYear()
	);
	const tickLabel = $derived(
		monthly
			? fmt(spansYears ? { month: 'short', year: '2-digit' } : { month: 'short' })
			: bars.length <= 7
				? fmt({ weekday: 'short' })
				: fmt({ month: 'short', day: 'numeric' })
	);
	const tipLabel = $derived(
		monthly
			? fmt({ month: 'long', year: 'numeric' })
			: fmt({ weekday: 'long', month: 'long', day: 'numeric' })
	);

	const maxSecs = $derived(Math.max(1, ...bars.map((b) => b.secs)));
	const hasData = $derived(bars.some((b) => b.secs > 0));
	const dense = $derived(bars.length > 35);
	const animKey = $derived(`${bars.length}:${bars[0]?.key ?? ''}:${bars[bars.length - 1]?.key ?? ''}`);

	let hoveredIdx = $state<number | null>(null);
	const hoveredBar = $derived(hoveredIdx !== null ? (bars[hoveredIdx] ?? null) : null);
	const tooltipPct = $derived(
		hoveredIdx !== null && bars.length > 0
			? Math.min(88, Math.max(12, ((hoveredIdx + 0.5) / bars.length) * 100))
			: 50
	);
</script>

<div class="relative w-full select-none pt-3">
	<!-- Floating Liquid Glass Tooltip -->
	{#if hoveredBar}
		<div
			role="status"
			class="pointer-events-none absolute -top-2 z-30 -translate-x-1/2 rounded-2xl border border-white/75 bg-white/90 px-3.5 py-2 text-xs shadow-[0_14px_34px_rgba(15,15,24,0.16)] backdrop-blur-xl dark:border-white/15 dark:bg-[#141520]/92 dark:shadow-[0_16px_38px_rgba(0,0,0,0.56)]"
			style="left: {tooltipPct}%;"
		>
			<div class="whitespace-nowrap font-semibold text-[#111114] dark:text-white">
				{tipLabel.format(hoveredBar.date)}
			</div>
			<div class="mt-0.5 flex items-center gap-2 whitespace-nowrap">
				<span class="stat-tooltip-dot size-2 shrink-0 rounded-full"></span>
				<span class="font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
					{listened(hoveredBar.secs, tag)}
				</span>
			</div>
		</div>
	{/if}

	<!-- Chart Stage + Dashed Hairline Gridlines -->
	<div class="relative h-52 w-full">
		<div aria-hidden="true" class="pointer-events-none absolute inset-0 flex flex-col justify-between">
			<div class="relative border-t border-dashed border-black/[0.08] dark:border-white/[0.09]">
				{#if hasData}
					<span class="absolute right-0 -top-4 text-[10px] font-medium tabular-nums text-muted-foreground/75">
						{listened(maxSecs, tag)}
					</span>
				{/if}
			</div>
			<div class="border-t border-dashed border-black/[0.07] dark:border-white/[0.08]"></div>
			<div class="border-t border-dashed border-black/[0.07] dark:border-white/[0.08]"></div>
			<div class="border-t border-black/[0.08] dark:border-white/[0.1]"></div>
		</div>

		{#key animKey}
			<div
				role="list"
				aria-label={t('stats.activity')}
				class="relative z-10 flex h-full items-end {dense ? 'gap-[3px]' : 'gap-1.5 sm:gap-2'}"
			>
				{#each bars as bar, i (bar.key)}
					{@const isPeak = bar.secs > 0 && (!peak || bar.key === peak)}
					{@const isHovered = hoveredIdx === i}
					{@const heightPct = bar.secs > 0 ? Math.max(5, Math.min(100, (bar.secs / maxSecs) * 100)) : 0}
					<button
						type="button"
						onclick={() => (hoveredIdx = isHovered ? null : i)}
						onpointerenter={() => (hoveredIdx = i)}
						onpointerleave={() => {
							if (hoveredIdx === i) hoveredIdx = null;
						}}
						onfocus={() => (hoveredIdx = i)}
						onblur={() => {
							if (hoveredIdx === i) hoveredIdx = null;
						}}
						aria-label="{tipLabel.format(bar.date)}: {listened(bar.secs, tag)}"
						class="group relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center focus:outline-none"
					>
						<span
							aria-hidden="true"
							class="pointer-events-none absolute inset-0 rounded-xl bg-black/[0.035] transition-opacity duration-200 dark:bg-white/[0.05] {isHovered
								? 'opacity-100'
								: 'opacity-0'}"
						></span>

						{#if bar.secs > 0}
							{#if isPeak}
								<span
									aria-hidden="true"
									class="stat-peak-aura pointer-events-none absolute -inset-x-0.5 bottom-0 rounded-t-xl opacity-[0.18] blur-[6px] dark:opacity-[0.22]"
									style="height: {heightPct}%;"
								></span>
							{/if}
							<span
								class="stat-bar relative block w-full {dense ? 'rounded-t-md' : 'rounded-t-xl'} {isPeak
									? 'is-peak'
									: ''} {isHovered ? 'is-hovered' : ''}"
								style="height: {heightPct}%;"
							></span>
						{:else}
							<span
								class="block h-1 w-full rounded-full transition-colors duration-200 {isHovered
									? 'bg-black/20 dark:bg-white/25'
									: 'bg-black/[0.06] dark:bg-white/[0.08]'}"
							></span>
						{/if}
					</button>
				{/each}
			</div>
		{/key}
	</div>

	<!-- X-Axis Date Labels -->
	<div class="relative mt-2.5 flex h-5 items-center {dense ? 'gap-[3px]' : 'gap-1.5 sm:gap-2'}">
		{#each bars as bar, i (bar.key)}
			{@const isTick = ticks.has(bar.key)}
			{@const edgeAlign =
				i <= 1 ? 'left-0' : i >= bars.length - 2 ? 'right-0' : 'left-1/2 -translate-x-1/2'}
			<div class="relative min-w-0 flex-1">
				{#if isTick}
					<span
						class="absolute top-0 whitespace-nowrap text-[11px] font-medium text-muted-foreground {edgeAlign}"
					>
						{tickLabel.format(bar.date)}
					</span>
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.stat-bar,
	.stat-peak-aura,
	.stat-tooltip-dot {
		background: linear-gradient(
			to top,
			var(--light-bar-from, var(--primary)) 0%,
			color-mix(in oklab, var(--primary) 62%, var(--light-bar-to, white) 38%) 100%
		);
	}

	:global(:root.theme-default:not(.dark):not([style*='--primary'])) .stat-bar,
	:global(:root.theme-default:not(.dark):not([style*='--primary'])) .stat-peak-aura,
	:global(:root.theme-default:not(.dark):not([style*='--primary'])) .stat-tooltip-dot {
		background: linear-gradient(
			to top,
			oklch(0.56 0.2 var(--art-h, 326)) 0%,
			oklch(0.68 0.17 calc(var(--art-h, 326) + 34)) 65%,
			oklch(0.76 0.14 calc(var(--art-h, 326) + 56)) 100%
		);
	}

	.stat-bar {
		opacity: 0.74;
		transform-origin: bottom center;
		animation: stat-bar-rise 520ms var(--ease-liquid, cubic-bezier(0.22, 1, 0.36, 1)) both;
		transition:
			opacity 220ms var(--ease-liquid, cubic-bezier(0.22, 1, 0.36, 1)),
			filter 220ms var(--ease-liquid, cubic-bezier(0.22, 1, 0.36, 1)),
			transform 240ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1));
	}

	.stat-bar.is-peak {
		opacity: 1;
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.38),
			0 2px 10px color-mix(in oklab, var(--light-bar-glow, var(--primary)) 26%, transparent);
	}

	:global(.dark) .stat-bar.is-peak {
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.24),
			0 2px 12px color-mix(in oklab, var(--light-bar-glow, var(--primary)) 32%, transparent);
	}

	.stat-bar.is-hovered {
		opacity: 1;
		filter: brightness(1.08);
		transform: scaleY(1.025);
	}

	@keyframes stat-bar-rise {
		from {
			transform: scaleY(0.04);
			opacity: 0;
		}
		to {
			transform: scaleY(1);
		}
	}
</style>
