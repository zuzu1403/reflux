<script lang="ts">
	// YouTube Music's play history (`FEmusic_history`), redesigned as a 2-column Glass Bento
	// Dashboard with an interactive Listening Activity SVG chart and transparent day dividers.
	import { onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import { Button } from '$lib/components/ui/button';
	import TrackFilter, { filterTracks } from '$lib/components/TrackFilter.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import * as api from '$lib/api';
	import type { HistoryGroup, SongItem } from '$lib/api';
	import { getCached, putCached } from '$lib/pagecache';
	import { thumb } from '$lib/thumb';
	import { auth, openAddToPlaylist, openPlayer, playback } from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';

	const KEY = 'history';

	let groups = $state.raw<HistoryGroup[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let query = $state('');

	const flat = $derived(groups.flatMap((g) => g.items));
	const filtering = $derived(!!query.trim());
	const matched = $derived(
		groups
			.map((g) => ({ title: g.title, items: filterTracks(g.items, query) }))
			.filter((g) => g.items.length)
	);
	const matchCount = $derived(matched.reduce((n, g) => n + g.items.length, 0));
	const nowId = $derived(playback.now?.videoId);

	const PAGE = 80;
	let shown = $state(PAGE);
	$effect(() => {
		query;
		shown = PAGE;
	});
	const visible = $derived.by(() => {
		let left = shown;
		const out: { title: string; items: SongItem[] }[] = [];
		for (const g of matched) {
			if (left <= 0) break;
			out.push({ title: g.title, items: g.items.slice(0, left) });
			left -= g.items.length;
		}
		return out;
	});

	const covers = $derived([
		...new Set(flat.slice(0, 45).flatMap((s) => (s.thumbnail ? [s.thumbnail] : [])))
	]);

	const fanTransforms = [
		'rotate(-6deg) translateY(4px)',
		'rotate(-3deg) translateY(1px)',
		'rotate(0deg) translateY(-1px)',
		'rotate(3deg) translateY(1px)',
		'rotate(6deg) translateY(4px)'
	];

	let artFailed = $state(false);
	$effect(() => {
		covers[0];
		artFailed = false;
	});

	// --- Listening Activity Chart data derived dynamically from actual history ---
	interface ChartPoint {
		label: string;
		shortLabel: string;
		count: number;
	}

	function shortenBucket(raw: string): string {
		const trimmed = raw.trim();
		if (trimmed.length <= 10) return trimmed;
		return `${trimmed.slice(0, 9)}…`;
	}

	const topArtistSummary = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const s of flat) {
			const name = s.artist_runs?.[0]?.text?.trim() || s.artists?.split(',')[0]?.trim();
			if (!name) continue;
			counts.set(name, (counts.get(name) ?? 0) + 1);
		}
		let best = '';
		let bestCount = 0;
		for (const [name, c] of counts) {
			if (c > bestCount) {
				best = name;
				bestCount = c;
			}
		}
		return best ? { name: best, count: bestCount } : null;
	});

	const todayCount = $derived(groups[0]?.items.length ?? 0);

	const chartData = $derived.by((): ChartPoint[] => {
		if (groups.length >= 2) {
			// Chronological left -> right so the newest day bucket ("Hôm nay") lands on the right edge
			return groups
				.slice(0, 7)
				.reverse()
				.map((g) => ({
					label: g.title,
					shortLabel: shortenBucket(g.title),
					count: g.items.length
				}));
		}
		if (flat.length > 0) {
			// Single day bucket fallback: visualize top artists from today's session
			const map = new Map<string, number>();
			for (const s of flat) {
				const a = s.artist_runs?.[0]?.text?.trim() || s.artists?.split(',')[0]?.trim() || 'Khác';
				map.set(a, (map.get(a) ?? 0) + 1);
			}
			return [...map.entries()]
				.sort((a, b) => b[1] - a[1])
				.slice(0, 6)
				.map(([name, count]) => ({
					label: name,
					shortLabel: shortenBucket(name),
					count
				}));
		}
		return [];
	});

	let hoveredIdx = $state<number | null>(null);

	const chartGeometry = $derived.by(() => {
		const pts = chartData;
		if (!pts.length) return null;
		const W = 380;
		const H = 122;
		const padX = 24;
		const padTop = 18;
		const padBottom = 26;
		const innerW = W - padX * 2;
		const innerH = H - padTop - padBottom;
		const maxVal = Math.max(1, ...pts.map((p) => p.count));
		const step = pts.length > 1 ? innerW / (pts.length - 1) : 0;

		const coords = pts.map((p, i) => {
			const x = pts.length === 1 ? W / 2 : padX + i * step;
			const norm = p.count / maxVal;
			const barH = Math.max(8, norm * innerH);
			const y = padTop + innerH - barH;
			return { ...p, x, y, barH, baseline: padTop + innerH };
		});

		let linePath = '';
		let areaPath = '';
		if (coords.length >= 2) {
			linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
			for (let i = 0; i < coords.length - 1; i++) {
				const cur = coords[i];
				const nxt = coords[i + 1];
				const cx = ((cur.x + nxt.x) / 2).toFixed(1);
				linePath += ` C ${cx} ${cur.y.toFixed(1)}, ${cx} ${nxt.y.toFixed(1)}, ${nxt.x.toFixed(1)} ${nxt.y.toFixed(1)}`;
			}
			const last = coords[coords.length - 1];
			areaPath = `${linePath} L ${last.x.toFixed(1)} ${last.baseline.toFixed(1)} L ${coords[0].x.toFixed(1)} ${coords[0].baseline.toFixed(1)} Z`;
		}

		return { W, H, padTop, innerH, coords, linePath, areaPath };
	});

	// Track which sticky day header is actively pinned to the top edge of main scroller
	let stuckMap = $state<Record<string, boolean>>({});

	function stickySentinel(node: HTMLElement, key: string) {
		const io = new IntersectionObserver(
			([entry]) => {
				stuckMap[key] = !entry.isIntersecting && entry.boundingClientRect.top < 80;
			},
			{ threshold: [0, 1] }
		);
		io.observe(node);
		return {
			destroy() {
				io.disconnect();
				delete stuckMap[key];
			}
		};
	}

	onMount(() => {
		const cached = getCached<HistoryGroup[]>(KEY);
		if (cached) {
			groups = cached;
			loading = false;
			return;
		}
		load();
	});

	async function load() {
		loading = true;
		error = null;
		try {
			groups = await api.getHistory();
			putCached(KEY, groups);
		} catch (e) {
			error = String(e);
		} finally {
			loading = false;
		}
	}

	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && (shown += PAGE), {
			rootMargin: '600px 0px'
		});
		io.observe(node);
		return () => io.disconnect();
	}

	function play(start: number | null, shuffle = false) {
		if (!flat.length) return;
		openPlayer();
		api.playPlaylist(flat, start, undefined, t('history.title'), shuffle);
	}
</script>

<div class="history-page-wrap p-6">
	{#if loading}
		<div class="flex min-h-[62vh] w-full items-center justify-center">
			<LimusicLoader class="size-11" />
		</div>
	{:else if error}
		<ErrorState message={error} onRetry={load} />
	{:else}
		<!-- 2-Column Glass Bento Hero using CSS Container Queries so buttons never clip at any width -->
		<div class="history-bento-grid mb-7">
			<!-- Left Bento Block: Art Stack, Title, Playback Actions & Filter -->
			<section
				data-glass-surface
				class="history-left-card liquid-glass-surface relative isolate flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/70 bg-white/72 p-5 sm:p-6 dark:border-white/12 dark:bg-[#131622]/76"
			>
				<div aria-hidden="true" class="art-wash pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
					{#if covers[0] && !artFailed}
						<img
							src={thumb(covers[0], 96)}
							alt=""
							class="absolute -inset-10 h-[calc(100%+5rem)] w-[calc(100%+5rem)] max-w-none object-cover opacity-45 blur-2xl dark:opacity-35"
							onerror={() => (artFailed = true)}
						/>
					{/if}
					<div
						class="absolute inset-0 bg-gradient-to-br from-white/75 via-white/55 to-white/35 dark:from-[#121520]/82 dark:via-[#121520]/66 dark:to-[#121520]/45"
					></div>
				</div>

				<div class="history-hero-inner">
					{#if covers.length}
						<div class="history-cover-fan flex max-w-full shrink-0 items-center py-1 pl-2 pr-1">
							{#each covers.slice(0, 5) as cover, i (cover)}
								<div
									style="z-index:{5 - i}; transform: {fanTransforms[i] ?? 'none'};"
									class="history-cover-slot group/sleeve relative first:ml-0 transition-transform duration-300 ease-[var(--ease-liquid)] hover:z-20 hover:-translate-y-1.5 hover:scale-105"
								>
									<img
										src={thumb(cover, 400)}
										alt=""
										class="history-cover-img rounded-2xl object-cover shadow-[0_12px_26px_-8px_rgba(15,15,24,0.32)] ring-2 ring-white/85 dark:ring-white/20 dark:shadow-[0_14px_30px_-8px_rgba(0,0,0,0.65)]"
									/>
								</div>
							{/each}
						</div>
					{:else}
						<div
							class="flex size-20 shrink-0 items-center justify-center rounded-2xl border border-white/65 bg-primary/12 text-primary dark:border-white/12"
						>
							<HugeiconsIcon icon={Icons.history} strokeWidth={2.15} class="size-8" />
						</div>
					{/if}

					<div class="min-w-0 flex-1">
						<h1 class="font-heading text-2xl leading-tight font-bold tracking-tight text-[#111114] sm:text-[1.7rem] dark:text-white">
							{t('history.title')}
						</h1>
						<p class="mt-1 text-xs leading-relaxed font-medium text-neutral-600 sm:text-[13px] dark:text-neutral-300">
							{filtering
								? t('history.matching', { count: matchCount.toLocaleString() })
								: t('history.subtitle')}
						</p>
						<div class="mt-3.5 flex flex-wrap items-center gap-2.5">
							<Button
								class="elevated-glass-play h-9 shrink-0 gap-2 whitespace-nowrap rounded-full border px-4 text-xs font-bold transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
								disabled={!flat.length}
								onclick={() => play(null, true)}
							>
								<HugeiconsIcon icon={Icons.shuffle} strokeWidth={2.15} class="size-4" />
								<span>{t('common.shuffle_all')}</span>
							</Button>
							<Button
								variant="outline"
								class="h-9 shrink-0 gap-2 whitespace-nowrap rounded-full border-white/75 bg-white/72 px-4 text-xs font-semibold text-[#111114] backdrop-blur-md transition-[transform,background-color,border-color,color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/95 active:scale-[0.97] dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.15]"
								disabled={!flat.length}
								onclick={() => play(0)}
							>
								<HugeiconsIcon icon={Icons.play} class="size-3.5" />
								<span>{t('common.play_all')}</span>
							</Button>
						</div>
					</div>
				</div>

				{#if flat.length}
					<div class="mt-4 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
						<TrackFilter bind:value={query} placeholder={t('history.search')} />
					</div>
				{/if}
			</section>

			<!-- Right Bento Block: Listening Activity SVG Chart & Summary Badges -->
			<section
				data-glass-surface
				class="liquid-glass-surface relative isolate flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-white/70 bg-white/72 p-5 sm:p-6 dark:border-white/12 dark:bg-[#131622]/76"
			>
				<div
					aria-hidden="true"
					class="pointer-events-none absolute -top-16 -right-16 -z-10 size-48 rounded-full opacity-40 dark:opacity-28"
					style="background: radial-gradient(circle, color-mix(in oklab, var(--primary) 34%, transparent) 0%, transparent 72%);"
				></div>

				<div class="flex flex-wrap items-start justify-between gap-2">
					<div class="flex items-center gap-2">
						<div class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
							<HugeiconsIcon icon={Icons.stats} strokeWidth={2.15} class="size-[17px]" />
						</div>
						<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
							Nhịp độ nghe nhạc
						</h2>
					</div>

					{#if hoveredIdx !== null && chartData[hoveredIdx]}
						<div
							class="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/12 px-3 py-1 text-xs font-semibold text-primary tabular-nums"
						>
							<span class="truncate max-w-[120px]">{chartData[hoveredIdx].label}:</span>
							<span class="font-bold">{chartData[hoveredIdx].count} bài</span>
						</div>
					{:else}
						<div class="flex flex-wrap items-center gap-1.5">
							<span
								class="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-white/68 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 tabular-nums dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-200"
							>
								<span>{groups[0]?.title ?? 'Gần đây'}:</span>
								<strong class="text-primary">{todayCount}</strong>
							</span>
							<span
								class="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-white/68 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 tabular-nums dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-200"
							>
								<span>Tổng:</span>
								<strong>{flat.length.toLocaleString()}</strong>
							</span>
						</div>
					{/if}
				</div>

				{#if chartGeometry && chartGeometry.coords.length}
					<div class="mt-3 w-full select-none">
						<svg
							viewBox="0 0 {chartGeometry.W} {chartGeometry.H}"
							class="h-[124px] w-full overflow-visible"
							role="img"
							aria-label="Biểu đồ phân bổ bài hát đã nghe"
							onpointerleave={() => (hoveredIdx = null)}
						>
							<defs>
								<linearGradient id="historyAreaFill" x1="0" y1="0" x2="0" y2="1">
									<stop offset="0%" stop-color="var(--primary)" stop-opacity="0.30" />
									<stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02" />
								</linearGradient>
								<linearGradient id="historyBarFill" x1="0" y1="0" x2="0" y2="1">
									<stop offset="0%" stop-color="var(--primary)" stop-opacity="0.88" />
									<stop offset="100%" stop-color="var(--primary)" stop-opacity="0.32" />
								</linearGradient>
							</defs>

							<!-- Subtle horizontal guide lines -->
							{#each [0.25, 0.62, 1] as ratio (ratio)}
								{@const gy = chartGeometry.padTop + chartGeometry.innerH * ratio}
								<line
									x1="14"
									x2={chartGeometry.W - 14}
									y1={gy}
									y2={gy}
									stroke="currentColor"
									stroke-opacity="0.08"
									stroke-dasharray="3 4"
								/>
							{/each}

							{#if chartGeometry.areaPath}
								<path d={chartGeometry.areaPath} fill="url(#historyAreaFill)" />
							{/if}

							<!-- Rounded vertical bars + wide invisible hover hit-zones -->
							{#each chartGeometry.coords as pt, idx (pt.label + idx)}
								{@const isHovered = hoveredIdx === idx}
								{@const barW = Math.min(26, Math.max(14, Math.floor(220 / chartGeometry.coords.length)))}
								<g
									role="presentation"
									class="cursor-pointer"
									onpointerenter={() => (hoveredIdx = idx)}
								>
									<rect
										x={pt.x - barW / 2}
										y={pt.y}
										width={barW}
										height={pt.barH}
										rx="6"
										fill="url(#historyBarFill)"
										opacity={hoveredIdx === null || isHovered ? 0.92 : 0.42}
										class="transition-opacity duration-200"
									/>
									<circle
										cx={pt.x}
										cy={pt.y}
										r={isHovered ? 4.5 : 3}
										fill="var(--primary)"
										stroke="white"
										stroke-width="1.5"
										opacity={hoveredIdx === null || isHovered ? 1 : 0.55}
									/>
									<text
										x={pt.x}
										y={chartGeometry.H - 6}
										text-anchor="middle"
										class="fill-neutral-500 text-[9.5px] font-semibold dark:fill-neutral-400"
									>
										{pt.shortLabel}
									</text>
									<rect
										x={pt.x - Math.max(barW, 24)}
										y="0"
										width={Math.max(barW * 2, 48)}
										height={chartGeometry.H}
										fill="transparent"
									/>
								</g>
							{/each}

							{#if chartGeometry.linePath}
								<path
									d={chartGeometry.linePath}
									fill="none"
									stroke="var(--primary)"
									stroke-width="2.2"
									stroke-linecap="round"
									pointer-events="none"
								/>
							{/if}
						</svg>
					</div>
				{:else}
					<div class="flex flex-1 items-center justify-center py-6 text-xs text-muted-foreground">
						Chưa có dữ liệu hoạt động nghe nhạc gần đây.
					</div>
				{/if}

				{#if topArtistSummary}
					<div class="mt-2 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 text-xs dark:border-white/[0.08]">
						<span class="text-neutral-500 dark:text-neutral-400">Nghệ sĩ nghe nhiều nhất</span>
						<span class="truncate font-heading font-bold text-[#111114] dark:text-white">
							{topArtistSummary.name}
							<span class="ml-1 font-sans text-[11px] font-medium text-primary tabular-nums">
								({topArtistSummary.count} bài)
							</span>
						</span>
					</div>
				{/if}
			</section>
		</div>

		{#if visible.length}
			<div class="content-in space-y-5">
				{#each visible as group (group.title)}
					{@const isStuck = !!stuckMap[group.title]}
					<div class="relative">
						<div use:stickySentinel={group.title} aria-hidden="true" class="h-px w-full"></div>
						<!-- Clean transparent day divider; softens into a rounded glass capsule ONLY while stuck at top -->
						<h2
							class="sticky top-2 z-10 mb-2 flex items-center gap-3.5 transition-[background-color,border-color,padding,box-shadow] duration-250 ease-[var(--ease-liquid)] {isStuck
								? 'rounded-2xl border border-white/70 bg-white/86 px-3.5 py-2 shadow-[0_10px_28px_-12px_rgba(15,15,24,0.16)] backdrop-blur-xl dark:border-white/12 dark:bg-[#141722]/88 dark:shadow-[0_12px_30px_-12px_rgba(0,0,0,0.55)]'
								: 'border border-transparent bg-transparent px-1 py-2'}"
						>
							<span class="font-heading text-lg font-bold tracking-tight text-[#111114] dark:text-white">
								{group.title}
							</span>
							<span aria-hidden="true" class="h-px flex-1 bg-black/[0.08] dark:bg-white/[0.1]"></span>
							<span
								class="shrink-0 rounded-full border border-black/[0.06] bg-white/62 px-3 py-0.5 text-xs font-semibold text-neutral-600 tabular-nums backdrop-blur-md dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-300"
							>
								{t('history.songs_count', { count: group.items.length.toLocaleString() })}
							</span>
						</h2>
						<div>
							{#each group.items as song, i (song.video_id + i)}
								<TrackRow
									{song}
									lazy
									active={song.video_id === nowId}
									onplay={() => play(flat.indexOf(song))}
									onAdd={() => openAddToPlaylist(song)}
								/>
							{/each}
						</div>
					</div>
				{/each}
			</div>
			{#if shown < matchCount}<div {@attach sentinel}></div>{/if}
		{:else}
			<p class="text-sm text-muted-foreground">
				{filtering
					? t('common.no_matches')
					: auth.account?.signedIn
						? t('history.empty')
						: t('history.signed_out')}
			</p>
		{/if}
	{/if}
</div>

<style>
	.history-page-wrap {
		container-type: inline-size;
		container-name: history-page;
	}

	.history-bento-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1rem;
	}

	@container history-page (min-width: 900px) {
		.history-bento-grid {
			grid-template-columns: minmax(0, 1.14fr) minmax(0, 0.86fr);
		}
	}

	.history-left-card {
		container-type: inline-size;
		container-name: history-hero;
	}

	.history-hero-inner {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1rem;
	}

	.history-cover-slot:not(:first-child) {
		margin-left: -1.15rem;
	}

	.history-cover-img {
		width: clamp(60px, 14cqi, 78px);
		height: clamp(60px, 14cqi, 78px);
	}

	@container history-hero (min-width: 560px) {
		.history-hero-inner {
			flex-direction: row;
			align-items: center;
			gap: 1.25rem;
		}

		.history-cover-slot:not(:first-child) {
			margin-left: -1.35rem;
		}

		.history-cover-img {
			width: clamp(64px, 11.5cqi, 86px);
			height: clamp(64px, 11.5cqi, 86px);
		}
	}
</style>
