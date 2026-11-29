<script lang="ts">
	import { cn } from '$lib/utils';

	let {
		label = 'UPDATE',
		size = 'sm',
		class: className = ''
	}: {
		label?: string;
		size?: 'sm' | 'md';
		class?: string;
	} = $props();
</script>

<span
	class={cn(
		'reflux-update-badge inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-bold uppercase select-none',
		size === 'sm'
			? 'reflux-update-badge-sm gap-1.5 px-2 py-[2px] text-[9.5px] tracking-[0.08em]'
			: 'gap-2 px-2.5 py-[3px] text-[10.5px] tracking-[0.09em]',
		className
	)}
>
	<span
		aria-hidden="true"
		class={cn(
			'relative flex shrink-0 items-center justify-center',
			size === 'sm' ? 'size-1.5' : 'size-2'
		)}
	>
		<span class="reflux-update-ping absolute inline-flex h-full w-full rounded-full"></span>
		<span
			class={cn(
				'reflux-update-dot relative inline-flex rounded-full',
				size === 'sm' ? 'size-1.5' : 'size-2'
			)}
		></span>
	</span>
	<span>{label}</span>
</span>
