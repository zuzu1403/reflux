<script lang="ts">
	import { fade } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { liquidMorph } from '$lib/transitions';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import { anchorMenu, fitMenu, NO_ANCHOR, toBody, type Anchor } from '$lib/menu';
	import {
		activePlayerMode,
		playback,
		switchPlayerMode,
		type UnifiedPlayerMode
	} from '$lib/player.svelte';

	interface ModeOption {
		id: UnifiedPlayerMode;
		label: string;
		description: string;
		icon: IconSvgElement;
	}

	const MODES: readonly ModeOption[] = [
		{
			id: 'sidebar',
			label: 'Chính (Tiêu chuẩn)',
			description: 'Giao diện chính kèm khung trình phát mặc định.',
			icon: Icons.layoutPanel
		},
		{
			id: 'fullscreen',
			label: 'Lớn',
			description: 'Trình phát nhạc lớn mở rộng.',
			icon: Icons.expandedPlayer
		},
		{
			id: 'mini',
			label: 'Thu gọn (Mini)',
			description: 'Chỉ hiện thanh phát nhỏ gọn.',
			icon: Icons.miniCard
		},
		{
			id: 'pip',
			label: 'Cửa sổ nổi (PiP)',
			description: 'Trình phát thu nhỏ luôn nổi trên cùng.',
			icon: Icons.pip
		},
		{
			id: 'cinema',
			label: 'Trình chiếu (Cinema)',
			description: 'Toàn màn hình ảnh bìa & lời bài hát.',
			icon: Icons.maximize
		}
	];

	let open = $state(false);
	let anchor = $state<Anchor>(NO_ANCHOR);
	let triggerEl = $state<HTMLButtonElement | null>(null);
	let menuEl = $state<HTMLDivElement | null>(null);

	const currentMode = $derived(activePlayerMode());

	function toggle(e: MouseEvent) {
		if (open) {
			open = false;
			return;
		}
		anchor = anchorMenu(e, { align: 'right' });
		open = true;
	}

	function select(mode: UnifiedPlayerMode) {
		if (mode === 'cinema' && !playback.now) return;
		open = false;
		switchPlayerMode(mode);
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (open && e.key === 'Escape') {
			e.preventDefault();
			open = false;
			triggerEl?.focus();
		}
	}}
	onpointerdown={(e) => {
		if (!open) return;
		const target = e.target as Node | null;
		if (target && (menuEl?.contains(target) || triggerEl?.contains(target))) return;
		open = false;
	}}
	onblur={() => {
		if (open) open = false;
	}}
/>

<button
	bind:this={triggerEl}
	type="button"
	onclick={toggle}
	class="relative flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition-[transform,background-color,color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/[0.05] hover:text-[#111114] active:scale-[0.95] aria-expanded:bg-black/[0.08] aria-expanded:text-[#111114] dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white dark:aria-expanded:bg-white/[0.14] dark:aria-expanded:text-white"
	title="Chế độ trình phát"
	aria-label="Chế độ trình phát"
	aria-haspopup="menu"
	aria-expanded={open}
>
	<HugeiconsIcon icon={Icons.layoutPanel} strokeWidth={2.15} class="h-[18px] w-[18px]" />
</button>

{#if open}
	<div data-menu bind:this={menuEl} {@attach toBody} {@attach fitMenu(anchor)} class="pointer-events-auto fixed z-[90]">
		<div
			role="menu"
			aria-label="Chế độ trình phát"
			in:liquidMorph={{ y: -4, startScale: 0.96, duration: 200 }}
			out:fade={{ duration: 160, easing: cubicOut }}
			class="w-[316px] origin-top-right rounded-2xl border border-white/75 bg-white/94 p-1.5 shadow-[0_22px_54px_-12px_rgba(17,17,20,0.26),0_0_0_1px_rgba(17,17,20,0.06)] backdrop-blur-2xl dark:border-white/14 dark:bg-[#141720]/95 dark:shadow-[0_26px_60px_-12px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.06)]"
		>
			<div
				class="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400"
			>
				Chế độ trình phát
			</div>

			<div class="flex flex-col gap-0.5">
				{#each MODES as item (item.id)}
					{@const active = currentMode === item.id}
					{@const disabled = item.id === 'cinema' && !playback.now}
					<button
						type="button"
						role="menuitemradio"
						aria-checked={active}
						{disabled}
						onclick={() => select(item.id)}
						class="group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-40 {active
							? 'bg-black/[0.07] text-[#111114] dark:bg-white/[0.11] dark:text-white'
							: 'text-neutral-800 hover:bg-black/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.06]'}"
					>
						<div
							class="flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-200 {active
								? 'border-black/[0.08] bg-white/90 text-[#111114] shadow-xs dark:border-white/15 dark:bg-white/[0.14] dark:text-white'
								: 'border-black/[0.05] bg-black/[0.03] text-neutral-600 group-hover:text-[#111114] dark:border-white/10 dark:bg-white/[0.05] dark:text-neutral-400 dark:group-hover:text-white'}"
						>
							<HugeiconsIcon icon={item.icon} strokeWidth={2.15} class="h-[17px] w-[17px]" />
						</div>

						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-1.5 text-[13px] leading-tight font-semibold">
								<span class="truncate">{item.label}</span>
							</div>
							<div class="mt-0.5 truncate text-[11px] leading-snug text-neutral-500 dark:text-neutral-400">
								{item.description}
							</div>
						</div>

						<span
							aria-hidden="true"
							class="flex size-5 shrink-0 origin-center items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] {active
								? 'scale-100 opacity-100'
								: 'scale-[0.6] opacity-0'}"
						>
							<HugeiconsIcon icon={Icons.check} strokeWidth={2.5} class="h-3 w-3" />
						</span>
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}
