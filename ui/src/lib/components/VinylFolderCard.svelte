<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon } from '@hugeicons/core-free-icons';
	import type { BrowseItem } from '$lib/api';
	import { thumb } from '$lib/thumb';
	import { setDragItem } from '$lib/dnd';
	import { openItem, playItem } from '$lib/browse';
	import { playback } from '$lib/player.svelte';
	import ItemMenu from './ItemMenu.svelte';
	import LimusicLoader from './LimusicLoader.svelte';
	import { t } from '$lib/i18n.svelte';

	let { item, paletteIndex }: { item: BrowseItem; paletteIndex?: number } = $props();

	const PALETTES = [
		{
			backFillLight: '#d8b4fe',
			backFillDark: '#6b21a8',
			pocket: 'from-violet-200/22 via-purple-200/45 to-fuchsia-200/72 dark:from-violet-500/12 dark:via-purple-500/24 dark:to-fuchsia-600/38',
			glow: '#a855f7',
			labelBg: '#c084fc',
			tag: 'text-purple-950/80 dark:text-purple-100/90'
		},
		{
			backFillLight: '#fdba74',
			backFillDark: '#9a3412',
			pocket: 'from-orange-200/22 via-orange-300/44 to-rose-300/70 dark:from-orange-500/12 dark:via-amber-500/24 dark:to-rose-500/38',
			glow: '#f97316',
			labelBg: '#fb923c',
			tag: 'text-orange-950/80 dark:text-orange-100/90'
		},
		{
			backFillLight: '#93c5fd',
			backFillDark: '#1e40af',
			pocket: 'from-blue-200/22 via-blue-300/45 to-indigo-300/72 dark:from-blue-500/12 dark:via-indigo-500/24 dark:to-sky-500/38',
			glow: '#2563eb',
			labelBg: '#60a5fa',
			tag: 'text-blue-950/80 dark:text-blue-100/90'
		},
		{
			backFillLight: '#7dd3fc',
			backFillDark: '#155e75',
			pocket: 'from-sky-200/22 via-cyan-200/45 to-teal-200/72 dark:from-cyan-500/12 dark:via-sky-500/24 dark:to-teal-500/38',
			glow: '#06b6d4',
			labelBg: '#38bdf8',
			tag: 'text-cyan-950/80 dark:text-cyan-100/90'
		},
		{
			backFillLight: '#fcd34d',
			backFillDark: '#92400e',
			pocket: 'from-amber-200/24 via-yellow-200/46 to-orange-200/72 dark:from-amber-500/12 dark:via-yellow-500/22 dark:to-orange-500/36',
			glow: '#f59e0b',
			labelBg: '#fbbf24',
			tag: 'text-amber-950/80 dark:text-amber-100/90'
		},
		{
			backFillLight: '#86efac',
			backFillDark: '#166534',
			pocket: 'from-emerald-200/24 via-green-200/46 to-lime-200/72 dark:from-emerald-500/12 dark:via-green-500/24 dark:to-lime-500/36',
			glow: '#22c55e',
			labelBg: '#4ade80',
			tag: 'text-emerald-950/80 dark:text-emerald-100/90'
		}
	] as const;

	function hashId(s: string): number {
		let h = 0;
		for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
		return Math.abs(h);
	}

	const palette = $derived(
		PALETTES[(paletteIndex !== undefined ? paletteIndex : hashId(item.id || item.title)) % PALETTES.length]
	);

	let attempt = $state(0);
	$effect(() => {
		item.thumbnail;
		attempt = 0;
	});
	const sized = $derived(thumb(item.thumbnail, 320));
	const src = $derived(attempt === 0 ? sized : item.thumbnail);
	const imgFailed = () => (attempt = attempt === 0 && sized !== item.thumbnail ? 1 : 2);

	let playing = $state(false);
	const isFolderActivePlaying = $derived(
		!playback.paused &&
			!!playback.now &&
			(playback.queue.sourceId === item.id ||
				playback.queue.sourceId === item.id.replace(/^VL/, '') ||
				playback.now.videoId === item.id)
	);
	async function playNow() {
		if (playing) return;
		playing = true;
		try {
			await playItem(item);
		} finally {
			playing = false;
		}
	}
</script>

<div class="vinyl-folder-card gpu-card group relative z-10 flex w-full flex-col overflow-visible hover:z-30" data-ctx>
	<div
		role="button"
		tabindex="0"
		draggable="true"
		ondragstart={(e) => setDragItem(e, item)}
		onclick={() => openItem(item)}
		onkeydown={(e) => {
			if (e.target !== e.currentTarget) return;
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				openItem(item);
			}
		}}
		title={item.subtitle ? `${item.title} — ${item.subtitle}` : item.title}
		class="flex cursor-pointer flex-col gap-1.5 overflow-visible rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
	>
		<!-- 3D Perspective Vinyl Folder Stage (perspective: 900px, generous headroom for larger rising disc) -->
		<div class="vinyl-folder-stage relative aspect-[1.02/1] w-full select-none overflow-visible pt-7">
			<!-- Single seamless SVG path for Back Folder + Top-Left Tab -->
			<svg
				viewBox="0 0 200 165"
				preserveAspectRatio="none"
				aria-hidden="true"
				class="pointer-events-none absolute inset-x-0.5 bottom-0.5 h-[74%] w-[calc(100%-4px)] drop-shadow-xs"
			>
				<path
					d="M 18 4 L 64 4 C 73 4 78 12 85 18 C 88 20.5 92 22 97 22 L 182 22 C 191 22 198 29 198 38 L 198 147 C 198 156 191 163 182 163 L 18 163 C 9 163 2 156 2 147 L 2 20 C 2 11 9 4 18 4 Z"
					fill={palette.backFillLight}
					fill-opacity="0.82"
					stroke="rgba(255,255,255,0.65)"
					stroke-width="1.5"
					class="dark:hidden"
				/>
				<path
					d="M 18 4 L 64 4 C 73 4 78 12 85 18 C 88 20.5 92 22 97 22 L 182 22 C 191 22 198 29 198 38 L 198 147 C 198 156 191 163 182 163 L 18 163 C 9 163 2 156 2 147 L 2 20 C 2 11 9 4 18 4 Z"
					fill={palette.backFillDark}
					fill-opacity="0.48"
					stroke="rgba(255,255,255,0.16)"
					stroke-width="1.5"
					class="hidden dark:block"
				/>
			</svg>

			<!-- Soft Ambient Disc Glow (shifted +8px right to match larger vinyl, static blur-xl, SNAP opacity only) -->
			<div
				aria-hidden="true"
				class="vinyl-folder-glow pointer-events-none absolute top-[32%] z-[5] h-22 w-22 rounded-full blur-xl"
				style="left: calc(50% + 8px); background: {palette.glow};"
			></div>

			<!-- Static Horizontal Anchor (+8px right to expose top-left folder tab cleanly, 15% larger disc w-[76%]) -->
			<div
				class="pointer-events-none absolute -top-1 z-10 aspect-square w-[76%] -translate-x-1/2 overflow-visible"
				style="left: calc(50% + 8px);"
			>
				<!-- Outer Layer: Pure Vertical Lift & Scale (SNAP curve 650ms, ZERO overriding Tailwind utilities) -->
				<div class="vinyl-folder-disc-lift h-full w-full">
					<!-- Inner Layer: Smooth Reversible Rotation (SNAP curve 650ms, 0deg <-> 44deg) -->
					<div
						class="vinyl-folder-disc-spin relative h-full w-full rounded-full bg-[#0b0b10] shadow-[0_10px_24px_rgba(0,0,0,0.42)] ring-1 ring-white/20"
					>
						<div
							class="vinyl-spin-continuous relative h-full w-full rounded-full {isFolderActivePlaying
								? 'is-spinning'
								: ''}"
						>
							<div class="vinyl-grooves absolute inset-0 rounded-full"></div>
							<!-- Clear 54% Center Label Thumbnail -->
							<div
								class="absolute left-1/2 top-1/2 flex h-[54%] w-[54%] -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full shadow-inner ring-[1.5px] ring-white/55 dark:ring-white/35"
								style="background: {palette.labelBg};"
							>
								{#if item.thumbnail && attempt < 2}
									<img
										{src}
										alt=""
										class="h-full w-full object-cover"
										loading="lazy"
										decoding="async"
										draggable="false"
										onerror={imgFailed}
									/>
								{/if}
								<span class="absolute h-1.5 w-1.5 rounded-full bg-[#0b0b10]/90 ring-1 ring-white/50"></span>
							</div>
						</div>
					</div>
				</div>
			</div>

			<!-- Clean Translucent Frosted Liquid Glass Flap (zero per-card backdrop-blur readback -> locked 120fps scrolling & hover!) -->
			<div
				class="vinyl-folder-flap liquid-glass-surface absolute inset-x-0 bottom-0 z-20 h-[60%] overflow-hidden rounded-xl border border-white/65 bg-gradient-to-b {palette.pocket} dark:border-white/20"
			>
				<div
					class="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/48 via-white/14 to-transparent dark:from-white/18 dark:via-white/6"
				></div>

				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						playNow();
					}}
					disabled={playing}
					aria-label={t('player.play')}
					class="vinyl-folder-play absolute right-2 bottom-2 flex size-6.5 cursor-pointer items-center justify-center rounded-full bg-[#111114]/90 text-white shadow-sm dark:bg-[#D4F258] dark:text-[#111114]"
				>
					{#if playing}
						<LimusicLoader class="size-3.5" />
					{:else}
						<HugeiconsIcon icon={PlayIcon} class="ml-0.5 h-3 w-3 fill-current" />
					{/if}
				</button>
			</div>
		</div>

		<!-- Compact Metadata -->
		<div class="flex items-start justify-between gap-1 px-0.5">
			<div class="min-w-0 flex-1">
				<div class="truncate font-heading text-xs font-semibold text-foreground">{item.title}</div>
				{#if item.subtitle}
					<div class="truncate text-[11px] text-muted-foreground">{item.subtitle}</div>
				{/if}
			</div>
			<ItemMenu
				{item}
				triggerClass="ease-liquid flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-55 transition-[opacity,background-color] duration-500 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
			/>
		</div>
	</div>
</div>
