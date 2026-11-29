<script lang="ts">
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { TranslateIcon } from '@hugeicons/core-free-icons';
	import { appearance, setAppearance } from '$lib/theme.svelte';
	import { cn } from '$lib/utils';

	let {
		active = undefined,
		loading = false,
		disabled = false,
		variant = 'surface',
		size = 'md',
		label = 'Song ngữ',
		title = undefined,
		class: className = '',
		onclick = undefined
	}: {
		active?: boolean;
		loading?: boolean;
		disabled?: boolean;
		variant?: 'surface' | 'on-art';
		size?: 'sm' | 'md';
		label?: string;
		title?: string;
		class?: string;
		onclick?: (e: MouseEvent) => void;
	} = $props();

	const isActive = $derived(active ?? appearance.lyricsSubline);
	const resolvedTitle = $derived(
		title ?? (isActive ? 'Ẩn phiên âm / dịch phụ' : 'Hiện phiên âm / dịch phụ')
	);

	function handleClick(e: MouseEvent) {
		if (disabled) return;
		if (onclick) {
			onclick(e);
			return;
		}
		setAppearance({ lyricsSubline: !appearance.lyricsSubline });
	}
</script>

<button
	type="button"
	onclick={handleClick}
	{disabled}
	title={resolvedTitle}
	aria-label={resolvedTitle}
	aria-pressed={isActive}
	class={cn(
		'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border font-sans font-semibold backdrop-blur-md select-none transition-[background-color,border-color,color,box-shadow,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 disabled:pointer-events-none disabled:opacity-45',
		size === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs',
		variant === 'on-art'
			? isActive
				? 'border-white/50 bg-white/25 text-white shadow-[0_4px_16px_rgba(255,255,255,0.2)] hover:bg-white/32'
				: 'border-white/25 bg-black/35 text-white/85 hover:border-white/40 hover:bg-black/52 hover:text-white'
			: isActive
				? 'border-primary/45 bg-primary/14 text-primary shadow-[0_2px_12px_color-mix(in_oklab,var(--primary)_22%,transparent)] hover:bg-primary/20 dark:border-primary/50 dark:bg-primary/20 dark:text-primary'
				: 'border-black/[0.08] bg-white/70 text-neutral-700 hover:border-black/15 hover:bg-white/92 hover:text-[#111114] dark:border-white/14 dark:bg-white/[0.08] dark:text-neutral-200 dark:hover:border-white/25 dark:hover:bg-white/[0.15] dark:hover:text-white',
		className
	)}
>
	<span class="relative flex size-3.5 shrink-0 items-center justify-center">
		{#if loading}
			<span
				aria-hidden="true"
				class="size-3 animate-spin rounded-full border-[1.75px] border-current border-t-transparent"
			></span>
		{:else}
			<HugeiconsIcon icon={TranslateIcon} strokeWidth={2.15} class="size-3.5" />
		{/if}
	</span>
	<span>{label}</span>
</button>
