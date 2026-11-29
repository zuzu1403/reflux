<script lang="ts">
	import { t } from '$lib/i18n.svelte';
	import { cn } from '$lib/utils';

	// Minimalist 5-bar Fluid Audio Wave loader synced to Reflux accent color (`currentColor`).
	// ScaleY transform keeps layout static at both full-page size (`size-11`) and inline icon sizes.
	let { class: className = '' }: { class?: string } = $props();
</script>

<svg
	viewBox="0 0 40 40"
	role="status"
	aria-label={t('common.loading')}
	class={cn('size-11 shrink-0 text-primary', className)}
>
	<rect class="wave-bar wave-bar-1" x="5.2" y="7" width="3.6" height="26" rx="1.8" fill="currentColor" />
	<rect class="wave-bar wave-bar-2" x="11.7" y="7" width="3.6" height="26" rx="1.8" fill="currentColor" />
	<rect class="wave-bar wave-bar-3" x="18.2" y="7" width="3.6" height="26" rx="1.8" fill="currentColor" />
	<rect class="wave-bar wave-bar-4" x="24.7" y="7" width="3.6" height="26" rx="1.8" fill="currentColor" />
	<rect class="wave-bar wave-bar-5" x="31.2" y="7" width="3.6" height="26" rx="1.8" fill="currentColor" />
</svg>

<style>
	.wave-bar {
		transform-box: fill-box;
		transform-origin: center;
		animation: wave-pulse 1.05s cubic-bezier(0.4, 0, 0.2, 1) infinite;
	}

	.wave-bar-1 { animation-delay: 0s; }
	.wave-bar-2 { animation-delay: 0.12s; }
	.wave-bar-3 { animation-delay: 0.24s; }
	.wave-bar-4 { animation-delay: 0.36s; }
	.wave-bar-5 { animation-delay: 0.48s; }

	@keyframes wave-pulse {
		0%,
		100% {
			transform: scaleY(0.28);
			opacity: 0.45;
		}
		50% {
			transform: scaleY(1);
			opacity: 1;
		}
	}

	:global(:root[data-perf='low']) .wave-bar {
		animation: none;
		opacity: 0.8;
	}
	:global(:root[data-perf='low']) .wave-bar-1,
	:global(:root[data-perf='low']) .wave-bar-5 {
		transform: scaleY(0.45);
	}
	:global(:root[data-perf='low']) .wave-bar-2,
	:global(:root[data-perf='low']) .wave-bar-4 {
		transform: scaleY(0.75);
	}
	:global(:root[data-perf='low']) .wave-bar-3 {
		transform: scaleY(1);
	}

	:global(:root[data-reduce-motion='true']) .wave-bar {
		animation: none;
		opacity: 0.85;
	}
	:global(:root[data-reduce-motion='true']) .wave-bar-1,
	:global(:root[data-reduce-motion='true']) .wave-bar-5 {
		transform: scaleY(0.45);
	}
	:global(:root[data-reduce-motion='true']) .wave-bar-2,
	:global(:root[data-reduce-motion='true']) .wave-bar-4 {
		transform: scaleY(0.75);
	}
	:global(:root[data-reduce-motion='true']) .wave-bar-3 {
		transform: scaleY(1);
	}
</style>
