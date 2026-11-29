<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import type { BrowseItem } from '$lib/api';
	import { openItem, playItem } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import LimusicLoader from './LimusicLoader.svelte';

	let { items }: { items: BrowseItem[] } = $props();

	let active = $state(0);
	let playingId = $state<string | null>(null);

	const count = $derived(items.length);

	$effect(() => {
		if (count > 0 && active >= count) active = 0;
	});

	function prev() {
		if (count <= 1) return;
		active = (active - 1 + count) % count;
	}

	function next() {
		if (count <= 1) return;
		active = (active + 1) % count;
	}

	function signedOffset(idx: number): number {
		if (count <= 1) return 0;
		let diff = idx - active;
		const half = Math.floor(count / 2);
		if (diff > half) diff -= count;
		if (diff < -half) diff += count;
		return diff;
	}

	function cardStyle(offset: number): string {
		const abs = Math.abs(offset);
		if (abs === 0) {
			return 'transform: translate3d(0, 0, 0) scale(1); opacity: 1; z-index: 30;';
		}
		if (abs === 1) {
			const x = offset > 0 ? 152 : -152;
			return `transform: translate3d(${x}px, 6px, 0) scale(0.84); opacity: 0.92; z-index: 20;`;
		}
		if (abs === 2) {
			const x = offset > 0 ? 276 : -276;
			return `transform: translate3d(${x}px, 12px, 0) scale(0.7); opacity: 0.58; z-index: 10;`;
		}
		const x = offset > 0 ? 340 : -340;
		return `transform: translate3d(${x}px, 16px, 0) scale(0.58); opacity: 0; z-index: 0; pointer-events: none;`;
	}

	async function handlePlay(item: BrowseItem) {
		if (playingId) return;
		playingId = item.id;
		try {
			await playItem(item);
		} finally {
			playingId = null;
		}
	}

	const activeItem = $derived(items[active] ?? null);
</script>

{#if count > 0}
	<section class="relative flex flex-col gap-3 overflow-visible">
		<div class="flex items-center justify-between">
			<h2 class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
				Nổi bật hôm nay
			</h2>

			{#if count > 1}
				<div class="flex items-center gap-1.5">
					<button
						type="button"
						onclick={prev}
						aria-label={t('player.previous')}
						class="carousel-btn flex size-8 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] bg-white/70 text-[#111114] backdrop-blur-md hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
					>
						<HugeiconsIcon icon={Icons.chevronLeft} strokeWidth={2.15} class="h-4 w-4" />
					</button>
					<button
						type="button"
						onclick={next}
						aria-label={t('player.next')}
						class="carousel-btn flex size-8 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] bg-white/70 text-[#111114] backdrop-blur-md hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/[0.08] dark:text-white dark:hover:bg-white/[0.16]"
					>
						<HugeiconsIcon icon={Icons.chevronRight} strokeWidth={2.15} class="h-4 w-4" />
					</button>
				</div>
			{/if}
		</div>

		<!-- Cover-flow Stage (generous vertical padding so center card glow never clips) -->
		<div
			class="relative mx-auto flex h-[288px] w-full items-center justify-center overflow-x-clip overflow-y-visible py-3 sm:h-[316px]"
		>
			<!-- Soft ambient glow synced with active card artwork -->
			{#if activeItem?.thumbnail}
				<img
					src={thumb(activeItem.thumbnail, 160)}
					alt=""
					aria-hidden="true"
					loading="lazy"
					decoding="async"
					class="highlight-ambient-glow pointer-events-none absolute left-1/2 top-1/2 h-52 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full object-cover opacity-35 blur-3xl transition-opacity duration-500 dark:opacity-45"
				/>
			{/if}

			{#each items as item, idx (item.kind + ':' + item.id)}
				{@const offset = signedOffset(idx)}
				{@const isCenter = offset === 0}
				{@const visible = Math.abs(offset) <= 2}
				<div
					role="button"
					tabindex={visible ? 0 : -1}
					aria-hidden={!visible}
					onclick={() => {
						if (isCenter) openItem(item);
						else active = idx;
					}}
					onkeydown={(e) => {
						if (e.target !== e.currentTarget) return;
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							if (isCenter) openItem(item);
							else active = idx;
						}
					}}
					style={cardStyle(offset)}
					class="carousel-card group absolute h-[252px] w-[252px] cursor-pointer overflow-hidden rounded-[28px] border will-change-transform sm:h-[276px] sm:w-[276px] {isCenter
						? 'border-white/65 shadow-[0_24px_56px_rgba(15,15,24,0.28)] dark:border-white/25 dark:shadow-[0_28px_64px_rgba(0,0,0,0.62)]'
						: 'border-white/40 shadow-[0_14px_34px_rgba(15,15,24,0.16)] dark:border-white/12 dark:shadow-[0_16px_38px_rgba(0,0,0,0.45)]'}"
				>
					{#if item.thumbnail}
						<img
							src={thumb(item.thumbnail, 512)}
							alt=""
							class="h-full w-full object-cover select-none"
							loading="lazy"
							decoding="async"
							draggable="false"
						/>
					{:else}
						<div
							class="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#d9d2f8] via-[#f6d5d9] to-[#f8dec2] dark:from-[#211e33] dark:via-[#191826] dark:to-[#12121a]"
						>
							<HugeiconsIcon icon={Icons.musicNote} strokeWidth={2.15} class="h-14 w-14 text-black/25 dark:text-white/25" />
						</div>
					{/if}

					<!-- Subtle Liquid Glass specular rim -->
					<div
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 rounded-[28px] ring-1 ring-inset ring-white/35 dark:ring-white/18"
					></div>

					<!-- Soft dim on flanking cards for crisp center depth -->
					{#if !isCenter}
						<div
							aria-hidden="true"
							class="pointer-events-none absolute inset-0 bg-black/22 transition-opacity duration-400 group-hover:bg-black/10"
						></div>
					{/if}

					<!-- Center card Liquid Glass footer with title, subtitle & frosted Play button -->
					<div
						class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/78 via-black/38 to-transparent p-4 pt-14 transition-opacity duration-400 {isCenter
							? 'opacity-100'
							: 'opacity-0'}"
					>
						<div class="min-w-0 flex-1">
							<span
								class="mb-1.5 inline-block rounded-full border border-white/25 bg-white/18 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-white/95 uppercase backdrop-blur-md"
							>
								{item.kind}
							</span>
							<h3 class="truncate font-heading text-base font-bold leading-tight text-white drop-shadow-xs sm:text-lg">
								{item.title}
							</h3>
							{#if item.subtitle}
								<p class="mt-0.5 truncate text-xs font-medium text-white/78">
									{item.subtitle}
								</p>
							{/if}
						</div>

						<button
							type="button"
							onclick={(e) => {
								e.stopPropagation();
								handlePlay(item);
							}}
							disabled={playingId === item.id}
							aria-label={t('player.play')}
							class="carousel-play pointer-events-auto flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/45 bg-white/24 text-white shadow-[0_8px_24px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.45)] backdrop-blur-md hover:scale-108 hover:bg-white/36 active:scale-95 disabled:opacity-60"
						>
							{#if playingId === item.id}
								<LimusicLoader class="size-4.5 text-white" />
							{:else}
								<HugeiconsIcon icon={Icons.play} class="ml-0.5 h-4.5 w-4.5" />
							{/if}
						</button>
					</div>
				</div>
			{/each}
		</div>

		<!-- Subtle pagination pills -->
		{#if count > 1}
			<div class="flex items-center justify-center gap-1.5">
				{#each items as item, idx (item.kind + ':dot:' + item.id)}
					<button
						type="button"
						onclick={() => (active = idx)}
						aria-label={item.title}
						aria-current={idx === active ? 'true' : undefined}
						class="carousel-dot h-1.5 cursor-pointer rounded-full {idx === active
							? 'w-6 bg-[#111114] dark:bg-[#D4F258]'
							: 'w-1.5 bg-black/18 hover:bg-black/35 dark:bg-white/22 dark:hover:bg-white/45'}"
					></button>
				{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.carousel-card {
		transition:
			transform 560ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1)),
			opacity 460ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1));
	}

	.carousel-play,
	.carousel-btn {
		transition:
			transform 320ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1)),
			background-color 280ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1));
	}

	.carousel-dot {
		transition:
			width 400ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1)),
			background-color 300ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1));
	}
</style>
