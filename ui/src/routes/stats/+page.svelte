<script lang="ts" module>
	import type { Range } from '$lib/stats';
	// Kept for the session: whoever checks the month comes back to the month.
	let lastRange: Range = 'month';
</script>

<script lang="ts">
	// Listening stats (#396): how much, what and when, from the plays this device has counted. One
	// local query per visit, range switch or new song (`listening_stats` in Rust); the only network
	// is the top artists' photos, through the same cache as the artist pages.
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import {
		ArrowDownRight01Icon,
		ArrowUpRight01Icon,
		Chart02Icon,
		Clock01Icon,
		Delete02Icon,
		FireIcon,
		MusicNote01Icon,
		PlayCircleIcon,
		UserIcon,
		UserMultipleIcon,
		UserStar01Icon,
		Vynil03Icon
	} from '@hugeicons/core-free-icons';
	import * as AlertDialog from '$lib/components/ui/alert-dialog';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import SectionHeading from '$lib/components/SectionHeading.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import MediaCard from '$lib/components/MediaCard.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import ListeningChart from '$lib/components/ListeningChart.svelte';
	import ListeningHours from '$lib/components/ListeningHours.svelte';
	import ListeningDayparts from '$lib/components/ListeningDayparts.svelte';
	import * as api from '$lib/api';
	import type { ListeningStats, TopArtist } from '$lib/api';
	import { artistPage, hrefFor } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import { openAddToPlaylist, openPlayer, playback, toast } from '$lib/player.svelte';
	import {
		RANGES,
		bars as toBars,
		bigDuration,
		change,
		listened,
		rangeStart,
		tagOf,
		type Bar,
		type Daypart
	} from '$lib/stats';
	import { currentLocale, t } from '$lib/i18n.svelte';

	// A touch heavier than HugeIcons' 1.5 on every icon on this page: the thin default read faint
	// next to the big numbers and the charts.
	const STROKE = 2;

	let range = $state<Range>(lastRange);
	let stats = $state.raw<ListeningStats | null>(null);
	// The range `stats` answers. The tabs move on the click, the numbers when the answer lands, and
	// everything drawn from `stats` reads this one so the two never mix.
	let shown = $state<Range>(lastRange);
	let error = $state<string | null>(null);

	let seq = 0;
	async function load(r: Range) {
		const mine = ++seq;
		try {
			const s = await api.listeningStats(rangeStart(r));
			if (mine !== seq) return; // a newer range or song asked since
			stats = s;
			shown = r;
			error = null;
		} catch (e) {
			if (mine === seq) error = String(e);
		}
	}

	// A song's time heard is settled when the next one starts, so each new song refreshes the page
	// as well as each range switch. The old numbers stay up meanwhile: a local query is quicker than
	// a skeleton would be.
	$effect(() => {
		playback.now?.videoId;
		const r = range;
		lastRange = r;
		untrack(() => load(r));
	});

	const tag = $derived(tagOf(currentLocale.id));
	const num = $derived(new Intl.NumberFormat(tag));
	const percent = $derived(new Intl.NumberFormat(tag, { style: 'percent' }));
	const signed = $derived(
		new Intl.NumberFormat(tag, { style: 'percent', signDisplay: 'exceptZero' })
	);
	const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, opts);

	const chart = $derived(stats ? toBars(stats.days, shown) : []);
	const monthly = $derived(chart[0]?.key.length === 7);
	const average = $derived(chart.length ? (stats?.secs ?? 0) / chart.length : 0);
	const peak = $derived(
		chart.reduce<Bar | undefined>((top, b) => (b.secs > (top?.secs ?? 0) ? b : top), undefined)
	);
	const delta = $derived(stats ? change(stats.secs, stats.prevSecs) : null);
	const total = $derived(bigDuration(stats?.secs ?? 0, tag));
	let hoveredWhenDaypart = $state<Daypart | null>(null);
	// The rows carry our play count where an album page's carry YouTube's.
	const songs = $derived(
		stats?.topSongs.map((s) => ({ ...s.song, play_count: num.format(s.plays) })) ?? []
	);
	const nowId = $derived(playback.now?.videoId);
	const cover = $derived(stats?.topSongs[0]?.song.thumbnail ?? stats?.topArtists[0]?.thumbnail);

	const summary = $derived(
		shown === 'all'
			? t('stats.listened.all', {
					date: fmt({ dateStyle: 'long' }).format(new Date((stats?.firstAt ?? 0) * 1000))
				})
			: t(`stats.listened.${shown}`)
	);

	// A decorative backdrop degrades to nothing rather than a broken-image glyph (HomeHero).
	let artFailed = $state(false);
	$effect(() => {
		cover; // re-arm when the artwork changes
		artFailed = false;
	});

	// Artist photos only live on their pages. Eight at most, asked once each per visit.
	let photos = $state<Record<string, string>>({});
	let failed = $state<Record<string, boolean>>({});
	const asked = new Set<string>();
	$effect(() => {
		for (const { id } of stats?.topArtists ?? []) {
			if (!id?.startsWith('UC') || asked.has(id)) continue;
			asked.add(id);
			artistPage(id).then((p) => {
				const src = p?.avatar ?? p?.thumbnail;
				if (src) photos = { ...photos, [id]: src };
			});
		}
	});

	function play(i: number) {
		openPlayer();
		api.playPlaylist(songs, i, undefined, t('stats.top_songs'));
	}

	const openArtist = (a: TopArtist) =>
		a.id && goto(hrefFor({ kind: 'artist', id: a.id, title: a.name }));

	let confirming = $state(false);
	let clearing = $state(false);
	async function clearHistory() {
		clearing = true;
		try {
			await api.clearListeningHistory();
			confirming = false;
			toast.success(t('stats.cleared'));
			await load(range);
		} catch (e) {
			toast.error(String(e));
		} finally {
			clearing = false;
		}
	}

	// Sliding active pill indicator for range filter tabs
	const rangeNodes = new Map<Range, HTMLButtonElement>();
	let rangePillX = $state(0);
	let rangePillW = $state(0);
	let rangePillAnimated = $state(false);
	let rangeAnimRaf = 0;

	function syncRangePill(animate: boolean) {
		const el = rangeNodes.get(range);
		if (!el) return;
		rangePillX = el.offsetLeft;
		rangePillW = el.offsetWidth;
		if (!animate) {
			rangePillAnimated = false;
			cancelAnimationFrame(rangeAnimRaf);
			rangeAnimRaf = requestAnimationFrame(() => {
				rangePillAnimated = true;
			});
		}
	}

	function rangeButton(node: HTMLButtonElement, r: Range) {
		rangeNodes.set(r, node);
		if (r === range) syncRangePill(false);
		return {
			update(nextR: Range) {
				if (nextR !== r) {
					rangeNodes.delete(r);
					r = nextR;
					rangeNodes.set(r, node);
				}
			},
			destroy() {
				if (rangeNodes.get(r) === node) rangeNodes.delete(r);
			}
		};
	}

	function observeRangeTrack(node: HTMLElement) {
		const ro = new ResizeObserver(() => syncRangePill(false));
		ro.observe(node);
		return {
			destroy() {
				cancelAnimationFrame(rangeAnimRaf);
				ro.disconnect();
			}
		};
	}

	$effect(() => {
		const _r = range;
		void _r;
		if (stats?.firstAt && rangeNodes.has(range)) {
			syncRangePill(rangePillAnimated);
		}
	});
</script>

{#snippet tile(icon: IconSvgElement, label: string, value: string, hint?: string)}
	<div class="rounded-2xl border border-white/65 bg-white/68 p-4 shadow-[0_10px_28px_rgba(15,15,24,0.05),inset_0_1px_0_rgba(255,255,255,0.78)] dark:border-white/[0.11] dark:bg-white/[0.06] dark:shadow-[0_14px_34px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.06)]">
		<div class="flex items-center gap-2.5 text-xs font-medium text-muted-foreground">
			<span class="flex size-7 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/15">
				<HugeiconsIcon strokeWidth={STROKE} {icon} class="h-4 w-4 shrink-0" />
			</span>
			<span class="truncate">{label}</span>
		</div>
		<div class="mt-2.5 flex min-w-0 items-baseline gap-2">
			<span class="font-heading text-2xl font-bold tracking-tight text-[#111114] tabular-nums sm:text-[26px] dark:text-white">{value}</span>
			{#if hint}<span class="truncate text-xs text-muted-foreground">{hint}</span>{/if}
		</div>
	</div>
{/snippet}

{#snippet fact(label: string, value: string, detail?: string)}
	<div class="flex flex-col gap-0.5">
		<span class="text-xs text-muted-foreground">{label}</span>
		<span class="text-sm font-semibold">
			{value}{#if detail}<span class="font-normal text-muted-foreground"> · {detail}</span>{/if}
		</span>
	</div>
{/snippet}

{#snippet avatar(a: TopArtist)}
	<!-- Their photo, else the cover of their most-heard song, else a silhouette. -->
	{@const src = [a.id ? photos[a.id] : undefined, a.thumbnail].find((s) => s && !failed[s])}
	{#if src}
		<img
			src={thumb(src, 400)}
			alt=""
			class="h-full w-full object-cover object-[center_22%]"
			loading="lazy"
			draggable="false"
			onerror={() => (failed = { ...failed, [src]: true })}
		/>
	{:else}
		<div class="flex h-full w-full items-center justify-center text-muted-foreground/50">
			<HugeiconsIcon strokeWidth={STROKE} icon={UserIcon} class="h-1/3 w-1/3" />
		</div>
	{/if}
{/snippet}

<!-- isolate: radial-feathered ambient wash melts straight into Liquid Mesh (zero rectangular cutoff) -->
<div class="relative isolate">
	<div
		class="art-wash pointer-events-none absolute inset-x-0 top-0 -z-10 h-[26rem] overflow-hidden"
		aria-hidden="true"
		style="-webkit-mask-image: radial-gradient(ellipse 82% 74% at 24% 0%, black 0%, rgba(0,0,0,0.45) 48%, transparent 82%); mask-image: radial-gradient(ellipse 82% 74% at 24% 0%, black 0%, rgba(0,0,0,0.45) 48%, transparent 82%);"
	>
		{#if cover && !artFailed}
			<img
				src={thumb(cover, 96)}
				alt=""
				class="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl dark:opacity-30"
				onerror={() => (artFailed = true)}
			/>
		{:else}
			<div
				class="absolute inset-0 opacity-[0.18]"
				style="background: radial-gradient(85% 70% at 14% 0%, var(--primary) 0%, transparent 72%);"
			></div>
		{/if}
	</div>

	<div class="flex flex-col gap-6 px-6 pb-10 pt-8">
		{#if stats?.firstAt}
			<!-- Liquid Glass Bento Hero Card + 4 Stat Cards + Sliding Glass Range Switcher -->
			<section class="isolate rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_14px_40px_rgba(15,15,24,0.06),inset_0_1px_0_rgba(255,255,255,0.82)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_46px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.06)]">
				<div class="flex flex-wrap items-center justify-between gap-4">
					<h1 class="font-heading text-2xl font-bold tracking-tight text-[#111114] dark:text-white">
						{t('stats.title')}
					</h1>

					<div
						role="tablist"
						aria-label={t('stats.title')}
						use:observeRangeTrack
						class="no-scrollbar relative inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto whitespace-nowrap rounded-full border border-white/65 bg-white/65 p-1 shadow-xs dark:border-white/[0.14] dark:bg-white/[0.07]"
					>
						{#if rangePillW > 0}
							<span
								aria-hidden="true"
								class="stats-range-pill pointer-events-none absolute bottom-1 left-0 top-1 z-0 rounded-full bg-primary shadow-[0_6px_16px_color-mix(in_oklab,var(--primary)_34%,transparent)] will-change-transform {rangePillAnimated
									? 'is-animated'
									: ''}"
								style="width: {rangePillW}px; transform: translate3d({rangePillX}px, 0, 0);"
							></span>
						{/if}
						{#each RANGES as r (r)}
							{@const active = range === r}
							<button
								type="button"
								role="tab"
								aria-selected={active}
								use:rangeButton={r}
								onclick={() => (range = r)}
								class="relative z-10 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] {active
									? 'text-primary-foreground'
									: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
							>
								{t(`stats.ranges.${r}`)}
							</button>
						{/each}
					</div>
				</div>

				{#key range}
					<div class="stagger-children">
						<div class="pt-6">
							<p class="font-heading text-5xl font-bold leading-none tracking-tight text-[#111114] tabular-nums sm:text-6xl lg:text-7xl dark:text-white">
								{#each total as part, i (i)}
									<span>{part.n}</span><span
										class="ml-1 mr-4 text-2xl font-semibold text-muted-foreground last:mr-0 sm:text-3xl lg:text-4xl"
										>{part.unit}</span
									>
								{/each}
							</p>
							<p class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
								<span>{summary}</span>
								{#if delta !== null && shown !== 'all'}
									<span
										class="inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums {delta >=
										0
											? 'bg-primary/14 text-primary'
											: 'bg-foreground/[0.06] text-foreground/70'}"
									>
										<HugeiconsIcon
											icon={ArrowUpRight01Icon}
											strokeWidth={STROKE}
											altIcon={ArrowDownRight01Icon}
											showAlt={delta < 0}
											class="h-3.5 w-3.5"
										/>
										{signed.format(delta / 100)}
									</span>
									<span>{t(`stats.compared.${shown}`)}</span>
								{/if}
							</p>
						</div>

						<div class="stagger-children grid grid-cols-2 gap-3.5 pt-6 lg:grid-cols-4">
							{@render tile(PlayCircleIcon, t('stats.plays'), num.format(stats.plays))}
							{@render tile(
								MusicNote01Icon,
								t('common.songs'),
								num.format(stats.songs),
								shown !== 'all' && stats.newSongs
									? t('stats.new_songs', { count: num.format(stats.newSongs) })
									: undefined
							)}
							{@render tile(UserMultipleIcon, t('common.artists'), num.format(stats.artists))}
							{@render tile(
								FireIcon,
								t('stats.streak'),
								num.format(stats.streak),
								stats.bestStreak > stats.streak
									? t('stats.best_streak', { count: num.format(stats.bestStreak) })
									: undefined
							)}
						</div>
					</div>
				{/key}
			</section>
		{:else if !stats && !error}
			<section class="isolate rounded-3xl border border-white/65 bg-white/66 p-6 dark:border-white/[0.11] dark:bg-white/[0.055]" aria-hidden="true">
				<Skeleton class="h-8 w-52 rounded-lg" />
				<Skeleton class="mt-6 h-16 w-72 rounded-lg" />
				<Skeleton class="mt-4 h-4 w-56 rounded" />
				<div class="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
					{#each Array(4) as _, i (i)}<Skeleton class="h-[5.75rem] rounded-2xl" />{/each}
				</div>
				<Skeleton class="mt-8 h-56 w-full rounded-2xl" />
			</section>
		{/if}

		{#if error && !stats}
			<div><ErrorState message={error} onRetry={() => load(range)} /></div>
		{:else if stats && !stats.firstAt}
			<div class="content-in isolate flex flex-col items-center gap-3 rounded-3xl border border-white/65 bg-white/66 px-6 py-24 text-center dark:border-white/[0.1] dark:bg-white/[0.05]">
				<div class="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/12 text-primary">
					<HugeiconsIcon strokeWidth={STROKE} icon={Chart02Icon} class="h-8 w-8" />
				</div>
				<h2 class="font-heading text-xl font-bold tracking-tight">{t('stats.empty_title')}</h2>
				<p class="max-w-sm text-sm text-muted-foreground">{t('stats.empty')}</p>
				<p class="max-w-sm text-xs text-muted-foreground/70">{t('stats.on_device')}</p>
			</div>
		{:else if stats}
			<div class="content-in @container flex flex-col gap-6">
				<!-- Activity Chart Liquid Glass Card -->
				<section class="isolate rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.055),inset_0_1px_0_rgba(255,255,255,0.78)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
					<div class="mb-5 flex flex-wrap items-end justify-between gap-4">
						<SectionHeading strokeWidth={STROKE} title={t('stats.activity')} icon={Chart02Icon} />
						<div class="flex flex-wrap gap-x-8 gap-y-2">
							{@render fact(
								t(monthly ? 'stats.monthly_average' : 'stats.daily_average'),
								listened(average, tag)
							)}
							{#if peak}
								{@render fact(
									t(monthly ? 'stats.busiest_month' : 'stats.busiest_day'),
									fmt(
										monthly
											? { month: 'long', year: 'numeric' }
											: { weekday: 'short', month: 'short', day: 'numeric' }
									).format(peak.date),
									listened(peak.secs, tag)
								)}
							{/if}
						</div>
					</div>
					<ListeningChart bars={chart} {monthly} peak={peak?.key} />
					{#if !stats.plays}
						<p class="mt-4 text-sm text-muted-foreground">{t('stats.nothing_in_range')}</p>
					{/if}
				</section>

				{#if stats.plays}
					<div class="grid gap-6 @[960px]:grid-cols-2">
						{#if stats.topArtists.length}
							{@const top = stats.topArtists[0]}
							<section class="isolate min-w-0 rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.055),inset_0_1px_0_rgba(255,255,255,0.78)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
								<SectionHeading strokeWidth={STROKE} title={t('stats.top_artists')} icon={UserStar01Icon} />
								<button
									class="flex w-full items-center gap-5 rounded-2xl border border-white/55 bg-white/52 p-4 text-left shadow-xs transition-colors enabled:cursor-pointer enabled:hover:bg-white/80 dark:border-white/[0.08] dark:bg-white/[0.045] dark:enabled:hover:bg-white/[0.08]"
									disabled={!top.id}
									onclick={() => openArtist(top)}
								>
									<div class="h-24 w-24 shrink-0 overflow-hidden rounded-full bg-muted shadow-lg ring-2 ring-white/55 dark:ring-white/15">
										{@render avatar(top)}
									</div>
									<div class="min-w-0 flex-1">
										<div class="text-xs font-semibold tabular-nums text-primary">01</div>
										<div class="truncate font-heading text-2xl font-bold tracking-tight">{top.name}</div>
										<div class="mt-1 truncate text-sm text-muted-foreground">
											{listened(top.secs, tag)} · {t('library.play_count', {
												count: num.format(top.plays)
											})}
										</div>
										{#if stats.secs}
											<div class="mt-0.5 truncate text-sm text-muted-foreground">
												{t('stats.share', { percent: percent.format(top.secs / stats.secs) })}
											</div>
										{/if}
									</div>
								</button>
								<ol class="mt-2">
									{#each stats.topArtists.slice(1) as a, i (a.name)}
										<li>
											<button
												class="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left enabled:cursor-pointer enabled:hover:bg-white/55 dark:enabled:hover:bg-white/[0.05]"
												disabled={!a.id}
												onclick={() => openArtist(a)}
											>
												<span class="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
													{String(i + 2).padStart(2, '0')}
												</span>
												<div class="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-muted">
													{@render avatar(a)}
												</div>
												<div class="min-w-0 flex-1">
													<div class="truncate text-sm font-medium">{a.name}</div>
													<div class="mt-1.5 h-1 overflow-hidden rounded-full bg-foreground/[0.06]">
														<div
															class="h-full rounded-full bg-primary/65"
															style="width:{top.secs ? (a.secs / top.secs) * 100 : 0}%"
														></div>
													</div>
												</div>
												<span class="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
													{listened(a.secs, tag)}
												</span>
											</button>
										</li>
									{/each}
								</ol>
							</section>
						{/if}
						<section class="isolate min-w-0 rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.055),inset_0_1px_0_rgba(255,255,255,0.78)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
							<SectionHeading strokeWidth={STROKE} title={t('stats.top_songs')} icon={MusicNote01Icon} />
							{#each songs as song, i (song.video_id)}
								<TrackRow
									{song}
									index={i}
									showPlayCount
									active={song.video_id === nowId}
									onplay={() => play(i)}
									onAdd={() => openAddToPlaylist(song)}
								/>
							{/each}
						</section>
					</div>

					{#if stats.topAlbums.length}
						<section class="isolate rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.055),inset_0_1px_0_rgba(255,255,255,0.78)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
							<SectionHeading strokeWidth={STROKE} title={t('stats.top_albums')} icon={Vynil03Icon} />
							<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
								{#each stats.topAlbums as al (al.id)}
									<MediaCard
										item={{
											kind: 'album',
											id: al.id,
											title: al.title,
											subtitle: [al.artist, listened(al.secs, tag)].filter(Boolean).join(' · '),
											thumbnail: al.thumbnail ?? undefined
										}}
									/>
								{/each}
							</div>
						</section>
					{/if}

					<section class="isolate rounded-3xl border border-white/65 bg-white/66 p-5 shadow-[0_12px_36px_rgba(15,15,24,0.055),inset_0_1px_0_rgba(255,255,255,0.78)] sm:p-6 dark:border-white/[0.11] dark:bg-white/[0.055] dark:shadow-[0_18px_44px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
						<SectionHeading strokeWidth={STROKE} title={t('stats.when')} icon={Clock01Icon} />
						<div class="grid items-stretch gap-6 @3xl:grid-cols-[18rem_minmax(0,1fr)] @5xl:grid-cols-[19.5rem_minmax(0,1fr)]">
							<ListeningDayparts hours={stats.hours} bind:hoveredDaypart={hoveredWhenDaypart} />
							<div class="min-w-0">
								<ListeningHours hours={stats.hours} highlightedDaypart={hoveredWhenDaypart} />
							</div>
						</div>
					</section>
				{/if}

				<footer class="flex flex-wrap items-center justify-between gap-3 pt-2">
					<p class="text-xs text-muted-foreground">{t('stats.on_device')}</p>
					<Button
						variant="ghost"
						size="sm"
						class="gap-1.5 text-muted-foreground hover:text-destructive"
						onclick={() => (confirming = true)}
					>
						<HugeiconsIcon strokeWidth={STROKE} icon={Delete02Icon} class="h-4 w-4" />
						{t('stats.clear')}
					</Button>
				</footer>
			</div>
		{/if}
	</div>
</div>

<style>
	.stats-range-pill.is-animated {
		transition:
			transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
			width 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}
</style>

<AlertDialog.Root bind:open={() => confirming, (v) => !clearing && (confirming = v)}>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Media class="bg-destructive/10 text-destructive">
				<HugeiconsIcon strokeWidth={STROKE} icon={Delete02Icon} />
			</AlertDialog.Media>
			<AlertDialog.Title>{t('stats.clear_title')}</AlertDialog.Title>
			<AlertDialog.Description>{t('stats.clear_desc')}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel disabled={clearing}>{t('common.cancel')}</AlertDialog.Cancel>
			<AlertDialog.Action variant="destructive" onclick={clearHistory} disabled={clearing}>
				{clearing ? t('common.loading') : t('stats.clear_confirm')}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
