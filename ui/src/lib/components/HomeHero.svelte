<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import { auth } from '$lib/player.svelte';
	import { appearance } from '$lib/theme.svelte';
	import { thumb } from '$lib/thumb';
	import { currentLocale, t, type TranslationKey } from '$lib/i18n.svelte';
	import { dismissHomeUpdateBanner, openUpdateModal, updateState } from '$lib/updater.svelte';
	import { liquidMorph } from '$lib/transitions';
	import UpdateBadge from './UpdateBadge.svelte';

	let hour = $state(new Date().getHours());
	onMount(() => {
		const id = setInterval(() => {
			if (document.hidden) return;
			hour = new Date().getHours();
		}, 60_000);
		return () => clearInterval(id);
	});

	const daypart = $derived.by(() => {
		if (currentLocale.id === 'vi') {
			if (hour >= 5 && hour < 11) return 'Chào buổi sáng';
			if (hour >= 11 && hour < 14) return 'Chào buổi trưa';
			if (hour >= 14 && hour < 18) return 'Chào buổi chiều';
			return 'Chào buổi tối';
		}
		const key: TranslationKey =
			hour < 5
				? 'home.good_night'
				: hour < 12
					? 'home.good_morning'
					: hour < 18
						? 'home.good_afternoon'
						: 'home.good_evening';
		return t(key);
	});

	const customName = $derived(appearance.displayName.trim());
</script>

<header class="flex items-center justify-between gap-4 overflow-visible px-6 pb-1 pt-5">
	{#if appearance.showHomeGreeting !== false}
		<div class="flex min-w-0 items-center gap-3.5 overflow-visible">
			{#if auth.account?.signedIn && auth.account.thumbnail}
				<img
					src={thumb(auth.account.thumbnail, 128)}
					alt=""
					style="width:2.75rem;height:2.75rem;max-width:none"
					class="shrink-0 rounded-full object-cover shadow-md ring-2 ring-white/60 dark:ring-white/15"
				/>
			{/if}
			<div class="min-w-0 overflow-visible">
				<h1 class="truncate pt-1 pb-2 font-heading text-3xl font-bold leading-[1.35] tracking-tight text-[#111114] sm:text-4xl dark:text-white">
					{daypart}{customName ? `, ${customName}` : ''}
				</h1>
			</div>
		</div>
	{:else}
		<div aria-hidden="true"></div>
	{/if}

	<div class="flex shrink-0 items-center gap-2.5">
		{#if updateState.available && !updateState.dismissed}
			<div
				in:liquidMorph={{ y: -10, startScale: 0.96, duration: 300 }}
				out:liquidMorph={{ y: -6, startScale: 0.96, duration: 200 }}
				class="flex h-10 items-center gap-1 rounded-full border border-black/[0.08] bg-white/80 pl-1.5 pr-1 shadow-sm backdrop-blur-xl transition-[transform,background-color,border-color,box-shadow] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] hover:bg-white/95 hover:shadow-md active:scale-[0.97] dark:border-white/[0.14] dark:bg-white/[0.09] dark:hover:border-white/[0.22] dark:hover:bg-white/[0.14]"
			>
				<button
					type="button"
					onclick={openUpdateModal}
					title={`Cập nhật lên v${updateState.available.version}`}
					class="flex cursor-pointer items-center gap-2 rounded-full py-1 pl-0.5 pr-1.5 text-left"
				>
					<UpdateBadge label="UPDATE" size="sm" />
					<span class="font-sans text-xs font-semibold tracking-tight text-[#111114] tabular-nums dark:text-white">
						v{updateState.available.version}
					</span>
				</button>
				<button
					type="button"
					onclick={(e) => {
						e.stopPropagation();
						dismissHomeUpdateBanner();
					}}
					aria-label="Ẩn thông báo cập nhật"
					title="Ẩn trong phiên này"
					class="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-[background-color,color,transform] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/[0.07] hover:text-[#111114] active:scale-90 dark:text-neutral-400 dark:hover:bg-white/[0.14] dark:hover:text-white"
				>
					<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-3.5" />
				</button>
			</div>
		{/if}

		<button
			type="button"
			onclick={() => goto('/history')}
			aria-label={t('nav.history')}
			title={t('nav.history')}
			class="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white/70 text-neutral-700 shadow-xs backdrop-blur-xl transition hover:bg-white hover:text-[#111114] dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/[0.12] dark:hover:text-white"
		>
			<HugeiconsIcon icon={Icons.history} strokeWidth={2.15} class="h-4.5 w-4.5" />
		</button>
	</div>
</header>
