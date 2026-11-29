<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import refluxIcon from '$lib/assets/reflux-icon.png';
	import UpdateBadge from './UpdateBadge.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { APP_BUILD, APP_CHANNEL, APP_DISPLAY_VERSION, APP_NAME } from '$lib/appversion';
	import { liquidMorph } from '$lib/transitions';
	import {
		closeUpdateModal,
		installUpdate,
		openReleasesFallback,
		updateState
	} from '$lib/updater.svelte';

	let activeTab = $state<'new' | 'fixes'>('new');
	let tabDir = $state<1 | -1>(1);

	function switchTab(next: 'new' | 'fixes') {
		if (next === activeTab) return;
		tabDir = next === 'fixes' ? 1 : -1;
		activeTab = next;
	}

	const info = $derived(updateState.available);
	const features = $derived(
		info?.features?.length
			? info.features
			: ['Nâng cấp giao diện kính lỏng, tối ưu hiệu năng phát nhạc và trải nghiệm ổn định hơn.']
	);
	const fixes = $derived(
		info?.fixes?.length
			? info.fixes
			: ['Khắc phục các lỗi hiển thị nhỏ và cải thiện độ ổn định luồng phát âm thanh.']
	);

	function formatMb(bytes: number): string {
		if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function formatSpeed(bps: number): string {
		if (!Number.isFinite(bps) || bps <= 0) return 'Đang đo tốc độ...';
		const mbps = bps / (1024 * 1024);
		if (mbps >= 1) return `${mbps.toFixed(1)} MB/s`;
		return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
	}

	const busy = $derived(updateState.phase === 'downloading' || updateState.phase === 'launching');
</script>

<Dialog.Root
	bind:open={updateState.modalOpen}
	onOpenChange={(next) => {
		if (!next && busy) {
			updateState.modalOpen = true;
		}
	}}
>
	<Dialog.Content
		showCloseButton={false}
		onInteractOutside={(e) => {
			if (busy) e.preventDefault();
		}}
		onEscapeKeydown={(e) => {
			if (busy) e.preventDefault();
		}}
		overlayClass="bg-black/30 backdrop-blur-md dark:bg-black/55"
		class="w-[min(540px,92vw)] max-w-none gap-0 overflow-hidden rounded-3xl border border-white/70 bg-white/86 p-0 text-[#111114] shadow-[0_32px_90px_rgba(12,12,24,0.26),inset_0_1px_0_rgba(255,255,255,0.88)] ring-0 backdrop-blur-2xl sm:max-w-none dark:border-white/15 dark:bg-[#141620]/90 dark:text-white dark:shadow-[0_36px_96px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.1)]"
	>
		<Dialog.Description class="sr-only">Thông báo cập nhật phiên bản mới cho Reflux</Dialog.Description>

		<!-- Ambient Prismatic Header -->
		<div class="relative overflow-hidden border-b border-black/[0.06] px-6 pt-6 pb-5 dark:border-white/[0.08]">
			<div
				aria-hidden="true"
				class="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full opacity-55 dark:opacity-35"
				style="background: radial-gradient(circle, color-mix(in oklab, var(--primary) 42%, #a855f7) 0%, transparent 70%);"
			></div>
			<div class="relative z-10 flex items-center gap-4">
				<img
					src={refluxIcon}
					alt={APP_NAME}
					class="size-14 shrink-0 object-contain drop-shadow-[0_10px_22px_rgba(17,17,20,0.28)]"
				/>
				<div class="min-w-0 flex-1">
					<div class="flex flex-wrap items-center gap-2">
						<Dialog.Title class="font-heading text-xl font-bold tracking-tight text-[#111114] dark:text-white">
							{info?.releaseName ?? 'Bản cập nhật mới sẵn sàng'}
						</Dialog.Title>
						{#if info}
							<UpdateBadge
								label={`v${info.version}${info.build !== undefined ? ` • Build ${info.build}` : ''}`}
								size="md"
							/>
						{/if}
					</div>
					<p class="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
						Hiện tại: <span class="font-semibold tabular-nums">v{APP_DISPLAY_VERSION} ({APP_CHANNEL} · Build {APP_BUILD})</span>
						{#if info?.releaseDate}
							<span class="mx-1.5 opacity-50">•</span>
							<span>{info.releaseDate}</span>
						{/if}
					</p>
				</div>
			</div>

			{#if updateState.phase === 'idle'}
				<!-- 2 Pill Tabs with Smooth Sliding Indicator -->
				<div class="relative z-10 mt-5 grid w-full grid-cols-2 rounded-full border border-black/[0.06] bg-black/[0.04] p-1 dark:border-white/[0.1] dark:bg-white/[0.05]">
					<span
						aria-hidden="true"
						class="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-xs transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform dark:bg-white/[0.15]"
						style="transform: translate3d({activeTab === 'new' ? '0%' : '100%'}, 0, 0);"
					></span>
					<button
						type="button"
						onclick={() => switchTab('new')}
						class="relative z-10 flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeTab === 'new'
							? 'text-[#111114] dark:text-white'
							: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
					>
						<HugeiconsIcon icon={Icons.sparkles} strokeWidth={2.15} class="size-3.5 text-primary" />
						<span>Có gì mới</span>
					</button>
					<button
						type="button"
						onclick={() => switchTab('fixes')}
						class="relative z-10 flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeTab === 'fixes'
							? 'text-[#111114] dark:text-white'
							: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
					>
						<HugeiconsIcon icon={Icons.settings} strokeWidth={2.15} class="size-3.5 text-primary" />
						<span>Sửa lỗi &amp; Cải tiến</span>
					</button>
				</div>
			{/if}
		</div>

		<!-- Body: Smoothly switches between Release Notes, Live Download Progress, and Error Recovery -->
		<div class="px-6 py-5">
			{#key updateState.phase}
				<div in:liquidMorph={{ y: 6, startScale: 0.99, duration: 220 }}>
					{#if updateState.phase === 'idle'}
						<div class="max-h-[260px] overflow-y-auto pr-1">
							{#key activeTab}
								<ul in:liquidMorph={{ x: tabDir * 8, y: 0, startScale: 0.995, duration: 200 }} class="space-y-2.5">
									{#each activeTab === 'new' ? features : fixes as line, idx (idx)}
										<li class="flex items-start gap-2.5 text-[13px] leading-relaxed text-neutral-700 dark:text-neutral-200">
											<span
												aria-hidden="true"
												class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary shadow-[0_0_8px_color-mix(in_oklab,var(--primary)_60%,transparent)]"
											></span>
											<span>{line}</span>
										</li>
									{/each}
								</ul>
							{/key}
						</div>
					{:else if updateState.phase === 'downloading' || updateState.phase === 'launching'}
						<div class="rounded-2xl border border-black/[0.06] bg-white/60 p-4 dark:border-white/[0.1] dark:bg-white/[0.04]">
							<div class="flex items-center justify-between gap-3">
								<div class="flex min-w-0 items-center gap-2.5">
									<span
										aria-hidden="true"
										class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/14 text-primary"
									>
										<HugeiconsIcon
											icon={updateState.phase === 'launching' ? Icons.check : Icons.refresh}
											strokeWidth={2.15}
											class="size-4 {updateState.phase === 'downloading' ? 'animate-spin' : ''}"
										/>
									</span>
									<div class="min-w-0">
										<div class="truncate text-sm font-semibold text-[#111114] dark:text-white">
											{updateState.phase === 'launching'
												? 'Đang khởi chạy trình cài đặt...'
												: 'Đang tải bản cập nhật trực tiếp...'}
										</div>
										<div class="mt-0.5 text-xs text-muted-foreground tabular-nums">
											{#if updateState.phase === 'launching'}
												Reflux sẽ tự đóng để trình cài đặt cập nhật hoàn tất.
											{:else if updateState.total > 0}
												{formatMb(updateState.downloaded)} / {formatMb(updateState.total)} • {formatSpeed(updateState.speedBps)}
											{:else}
												{formatMb(updateState.downloaded)} • {formatSpeed(updateState.speedBps)}
											{/if}
										</div>
									</div>
								</div>
								<span class="shrink-0 font-heading text-lg font-bold text-primary tabular-nums">
									{Math.round(updateState.percent)}%
								</span>
							</div>

							<!-- Smooth Frosted Progress Track -->
							<div class="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
								<div
									class="relative h-full overflow-hidden rounded-full bg-primary transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
									style="width: {Math.max(updateState.phase === 'launching' ? 100 : 2, updateState.percent)}%;"
								>
									<span
										aria-hidden="true"
										class="light-bar-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 opacity-75"
									></span>
								</div>
							</div>
						</div>
					{:else}
						<div class="rounded-2xl border border-destructive/25 bg-destructive/[0.07] p-4 dark:border-destructive/35 dark:bg-destructive/[0.12]">
							<div class="flex items-start gap-3">
								<span
									aria-hidden="true"
									class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-destructive/15 text-destructive"
								>
									<HugeiconsIcon icon={Icons.info} strokeWidth={2.15} class="size-4" />
								</span>
								<div class="min-w-0 flex-1">
									<div class="text-sm font-semibold text-[#111114] dark:text-white">
										Không thể hoàn tất tải cập nhật
									</div>
									<p class="mt-1 text-xs leading-relaxed text-neutral-700 dark:text-neutral-200">
										{updateState.errorMessage}
									</p>
									<button
										type="button"
										onclick={openReleasesFallback}
										class="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-primary underline-offset-4 hover:underline"
									>
										<span>Mở trang GitHub Releases dự phòng trên trình duyệt</span>
									</button>
								</div>
							</div>
						</div>
					{/if}
				</div>
			{/key}
		</div>

		<!-- Action Footer -->
		<div class="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.02] px-6 py-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
			{#if updateState.phase === 'idle'}
				<button
					type="button"
					onclick={closeUpdateModal}
					class="cursor-pointer rounded-full border border-black/[0.08] bg-white/70 px-4 py-2 text-xs font-semibold text-neutral-700 transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white hover:text-[#111114] active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12] dark:hover:text-white"
				>
					Để sau
				</button>
				<button
					type="button"
					onclick={installUpdate}
					class="elevated-glass-play inline-flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2 text-xs font-bold transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.02] active:scale-[0.98]"
				>
					<HugeiconsIcon icon={Icons.sparkles} strokeWidth={2.15} class="size-3.5" />
					<span>Cập nhật ngay</span>
				</button>
			{:else if updateState.phase === 'error'}
				<button
					type="button"
					onclick={closeUpdateModal}
					class="cursor-pointer rounded-full border border-black/[0.08] bg-white/70 px-4 py-2 text-xs font-semibold text-neutral-700 transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white hover:text-[#111114] active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12] dark:hover:text-white"
				>
					Để sau
				</button>
				<button
					type="button"
					onclick={installUpdate}
					class="elevated-glass-play inline-flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2 text-xs font-bold transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.02] active:scale-[0.98]"
				>
					<HugeiconsIcon icon={Icons.refresh} strokeWidth={2.15} class="size-3.5" />
					<span>Thử lại</span>
				</button>
			{:else}
				<span class="text-xs font-medium text-muted-foreground">
					{updateState.phase === 'launching'
						? 'Vui lòng chờ trình cài đặt xuất hiện...'
						: 'Đang tải trực tiếp từ GitHub Releases...'}
				</span>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
