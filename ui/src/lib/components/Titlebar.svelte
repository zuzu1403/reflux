<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { getCurrentWindow } from '@tauri-apps/api/window';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import refluxIcon from '$lib/assets/reflux-icon.png';
	import AccountMenu from './AccountMenu.svelte';
	import PlayerModeMenu from './PlayerModeMenu.svelte';
	import { refreshView, ui } from '$lib/player.svelte';
	import { win } from '$lib/win.svelte';
	import { lt } from '$lib/lt.svelte';
	import { t } from '$lib/i18n.svelte';

	const w = getCurrentWindow();

	let depth = $state(0);
	let deepest = $state(0);
	afterNavigate((nav) => {
		if (nav.type === 'enter') depth = deepest = 0;
		else if (nav.delta !== undefined) depth = Math.max(0, depth + nav.delta);
		else deepest = depth += 1;
	});
</script>

<header
	data-tauri-drag-region
	class="pointer-events-auto relative {ui.theaterOpen
		? 'z-0'
		: 'z-50'} flex h-12 shrink-0 select-none items-center justify-between gap-3 border-b border-white/40 bg-white/68 px-3 backdrop-blur-md transition-colors duration-300 dark:border-white/[0.08] dark:bg-[#0D0D12]/76"
>
	<!-- Left: Reflux Brand + Navigation History Controls -->
	<div class="flex items-center gap-2 {win.chrome === 'overlay' ? 'pl-[70px]' : ''}">
		<a
			href="/"
			class="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
		>
			<img src={refluxIcon} alt="Reflux" class="h-6 w-6 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(17,17,20,0.22)]" />
			<span class="font-heading text-base font-bold tracking-tight text-[#111114] dark:text-white">
				Reflux
			</span>
		</a>

		<div class="flex items-center gap-0.5">
			<button
				type="button"
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.06] hover:text-[#111114] disabled:pointer-events-none disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
				onclick={() => history.back()}
				disabled={depth === 0}
				title={t('common.back')}
				aria-label={t('common.back')}
			>
				<HugeiconsIcon icon={Icons.arrowLeft} strokeWidth={2.15} class="h-[18px] w-[18px]" />
			</button>
			<button
				type="button"
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.06] hover:text-[#111114] disabled:pointer-events-none disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
				onclick={() => history.forward()}
				disabled={depth === deepest}
				title={t('common.forward')}
				aria-label={t('common.forward')}
			>
				<HugeiconsIcon icon={Icons.arrowRight} strokeWidth={2.15} class="h-[18px] w-[18px]" />
			</button>
			<button
				type="button"
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.06] hover:text-[#111114] dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
				onclick={refreshView}
				title={t('common.refresh')}
				aria-label={t('common.refresh')}
			>
				<HugeiconsIcon icon={Icons.refresh} strokeWidth={2.15} class="h-[17px] w-[17px]" />
			</button>
		</div>
	</div>

	<!-- Right: Quick Actions, Account & Window Controls (No fixed search input!) -->
	<div class="flex items-center gap-1">
		<a
			href="/library"
			title={t('nav.library')}
			aria-label={t('nav.library')}
			class="flex size-8 items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.05] hover:text-rose-500 dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-primary"
		>
			<HugeiconsIcon icon={Icons.heart} strokeWidth={2.15} class="h-[18px] w-[18px]" />
		</a>

		<button
			type="button"
			class="hidden size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.05] hover:text-[#111114] md:flex dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
			onclick={() => (ui.linkOpen = true)}
			title={t('dialogs.link.title')}
			aria-label={t('dialogs.link.title')}
		>
			<HugeiconsIcon icon={Icons.link} strokeWidth={2.15} class="h-[18px] w-[18px]" />
		</button>

		<button
			type="button"
			class="hidden size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.05] hover:text-[#111114] md:flex dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white {lt.role !==
			'none'
				? 'text-emerald-500'
				: ''}"
			onclick={() => (ui.ltOpen = true)}
			title={t('nav.listen_together')}
			aria-label={t('nav.listen_together')}
		>
			<HugeiconsIcon icon={Icons.headphones} strokeWidth={2.15} class="h-[18px] w-[18px]" />
		</button>

		<PlayerModeMenu />

		<AccountMenu />

		{#if win.chrome === 'off'}
			<div class="mx-1 h-4 w-px bg-black/[0.08] dark:bg-white/[0.1]"></div>

			{#if win.minimize}
				<button
					type="button"
					class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.06] hover:text-[#111114] dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
					data-window-control
					onclick={() => w.minimize()}
					aria-label={t('common.minimize')}
				>
					<HugeiconsIcon icon={Icons.minus} strokeWidth={2.15} class="h-4 w-4" />
				</button>
			{/if}
			{#if win.maximize}
				<button
					type="button"
					class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-black/[0.06] hover:text-[#111114] dark:text-neutral-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
					data-window-control
					onclick={() => w.toggleMaximize()}
					aria-label={win.maximized ? t('common.restore') : t('common.maximize')}
				>
					<HugeiconsIcon
						icon={Icons.square}
						altIcon={Icons.copy}
						showAlt={win.maximized}
						strokeWidth={2.15}
						class="h-3.5 w-3.5 {win.maximized ? 'rotate-180' : ''}"
					/>
				</button>
			{/if}
			<button
				type="button"
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition hover:bg-rose-500/15 hover:text-rose-500 dark:text-neutral-300 dark:hover:bg-rose-500/20 dark:hover:text-rose-400"
				data-window-control
				onclick={() => w.close()}
				aria-label={t('common.close')}
			>
				<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="h-4 w-4" />
			</button>
		{/if}
	</div>
</header>
