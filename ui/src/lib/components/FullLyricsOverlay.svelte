<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import * as api from '$lib/api';
	import { playback } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { lyricsFor, nowLyrics, setNowLyrics } from '$lib/nowlyrics.svelte';
	import { liquidMorph } from '$lib/transitions';
	import BilingualToggle from './BilingualToggle.svelte';
	import KaraokeLiveLyrics from './KaraokeLiveLyrics.svelte';
	import LimusicLoader from './LimusicLoader.svelte';

	let { onClose }: { onClose: () => void } = $props();

	let loading = $state(false);
	let lastRequestedId = '';

	const track = $derived(playback.now);
	const artUrl = $derived(track?.thumbnail ? thumb(track.thumbnail, 200) : null);
	const lyrics = $derived(track && nowLyrics.id === track.videoId ? nowLyrics.lyrics : null);
	const hasRenderableLyrics = $derived(
		!!(lyrics && (lyrics.instrumental || lyrics.lines.length > 0))
	);

	$effect(() => {
		const now = playback.now;
		if (!now) {
			loading = false;
			return;
		}
		if (nowLyrics.id === now.videoId) {
			loading = false;
			return;
		}
		if (now.streamClient === 'loading' || lastRequestedId === now.videoId) return;
		lastRequestedId = now.videoId;
		loading = true;
		const reqId = now.videoId;
		lyricsFor(now)
			.then((res) => {
				setNowLyrics(reqId, res);
			})
			.catch(() => {})
			.finally(() => {
				if (playback.now?.videoId === reqId) {
					loading = false;
				}
			});
	});

	$effect(() => {
		const sub = api.onLyricsUpdated((id) => {
			const now = playback.now;
			if (now?.videoId !== id) return;
			loading = true;
			lyricsFor(now, true)
				.then((res) => setNowLyrics(id, res))
				.catch(() => {})
				.finally(() => {
					if (playback.now?.videoId === id) loading = false;
				});
		});
		return () => void sub.then((u) => u());
	});

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<div
	in:liquidMorph={{ y: 0, startScale: 0.97, duration: 280 }}
	out:liquidMorph={{ y: 0, startScale: 0.97, duration: 220 }}
	role="dialog"
	aria-modal="true"
	aria-label="Lời bài hát toàn màn hình"
	class="fixed inset-0 z-[75] flex flex-col overflow-hidden bg-white/82 text-[#111114] backdrop-blur-2xl dark:bg-[#0b0d14]/86 dark:text-white"
>
	<!-- Soft Ambient Cover Art Wash (automatically omitted in data-perf="low") -->
	{#if artUrl}
		<div aria-hidden="true" class="full-lyrics-ambient-blur pointer-events-none absolute inset-0 overflow-hidden">
			<img
				src={artUrl}
				alt=""
				draggable="false"
				class="h-full w-full scale-125 object-cover opacity-28 blur-[72px] saturate-150 dark:opacity-24"
			/>
			<div class="absolute inset-0 bg-gradient-to-b from-white/55 via-white/35 to-white/75 dark:from-[#0b0d14]/65 dark:via-[#0b0d14]/45 dark:to-[#0b0d14]/82"></div>
		</div>
	{/if}

	<!-- Compact Top Header -->
	<header class="relative z-10 flex shrink-0 items-center justify-between gap-4 border-b border-black/[0.06] px-6 py-4 sm:px-8 dark:border-white/[0.08]">
		<div class="flex min-w-0 items-center gap-3.5">
			{#if artUrl}
				<img
					src={artUrl}
					alt=""
					class="size-11 shrink-0 rounded-xl object-cover shadow-md ring-1 ring-black/[0.08] dark:ring-white/[0.14]"
				/>
			{:else}
				<div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-black/[0.06] text-neutral-500 dark:bg-white/[0.08] dark:text-neutral-300">
					<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="size-5" />
				</div>
			{/if}
			<div class="min-w-0">
				<h2 class="truncate font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
					{track?.title ?? 'Reflux'}
				</h2>
				<p class="truncate font-sans text-xs font-medium text-neutral-600 dark:text-neutral-300">
					{track?.artists ?? ''}
				</p>
			</div>
		</div>

		<div class="flex shrink-0 items-center gap-2.5">
			<BilingualToggle variant="surface" size="md" {loading} />
			<button
				type="button"
				onclick={onClose}
				title="Đóng (Esc)"
				aria-label="Đóng lời bài hát toàn màn hình"
				class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] bg-white/75 text-neutral-700 shadow-xs backdrop-blur-md transition-[transform,background-color,color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 hover:bg-white hover:text-[#111114] active:scale-95 dark:border-white/14 dark:bg-white/[0.08] dark:text-neutral-200 dark:hover:bg-white/[0.16] dark:hover:text-white"
			>
				<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-[18px]" />
			</button>
		</div>
	</header>

	<!-- Main Immersive Lyrics Body -->
	<main class="relative z-10 min-h-0 flex-1 overflow-hidden">
		{#if loading && !hasRenderableLyrics}
			<div class="flex h-full flex-col items-center justify-center gap-3.5 px-6 text-center">
				<LimusicLoader />
				<p class="font-sans text-sm font-medium text-neutral-600 dark:text-neutral-300">
					Đang tải lời bài hát...
				</p>
			</div>
		{:else if hasRenderableLyrics}
			<KaraokeLiveLyrics
				{lyrics}
				visible={true}
				variant="surface"
				immersive
				hideBilingualButton
			/>
		{:else}
			<div class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
				<div class="flex size-14 items-center justify-center rounded-2xl border border-black/[0.06] bg-black/[0.04] text-neutral-500 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-neutral-400">
					<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="size-6" />
				</div>
				<p class="font-heading text-lg font-semibold text-[#111114] dark:text-white">
					Chưa có lời cho bài hát này
				</p>
				<p class="max-w-sm font-sans text-xs text-neutral-500 dark:text-neutral-400">
					Lời bài hát đồng bộ hoặc lời đầy đủ chưa khả dụng cho bản phát hiện tại.
				</p>
			</div>
		{/if}
	</main>
</div>
