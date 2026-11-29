import type { Snippet } from 'svelte';

export const pageHeader = $state<{
	snippet: Snippet | null;
	fadeHeight: number;
}>({
	snippet: null,
	fadeHeight: 0
});
