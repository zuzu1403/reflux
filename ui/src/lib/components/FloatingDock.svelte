<script lang="ts">
	import { flushSync, tick } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { toggleMode } from 'mode-watcher';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import { openNewPlaylist, ui } from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';

	const navItems = $derived([
		{ id: 'home', href: '/', label: t('nav.home'), icon: Icons.home },
		{ id: 'library', href: '/library', label: t('nav.library'), icon: Icons.library },
		{ id: 'search', href: '/search', label: t('nav.search'), icon: Icons.search },
		{ id: 'stats', href: '/stats', label: t('nav.stats'), icon: Icons.stats }
	]);

	const activeIndex = $derived.by(() => {
		const p = page.url.pathname;
		if (p === '/') return 0;
		if (p.startsWith('/library') || p.startsWith('/playlist') || p.startsWith('/album')) return 1;
		if (p.startsWith('/search')) return 2;
		if (p.startsWith('/stats')) return 3;
		return -1;
	});

	// Magnetic floating hover halo tracking pointer smoothly along Y-axis (pure GPU translate3d)
	let hoverIndex = $state<number | null>(null);
	let lastHoverY = $state(0);

	function setHover(idx: number) {
		hoverIndex = idx;
		lastHoverY = idx * 50;
	}

	async function handleSearchClick() {
		if (!page.url.pathname.startsWith('/search')) {
			await goto('/search');
		}
		window.dispatchEvent(new CustomEvent('reflux:focus-search'));
	}

	async function handleThemeToggle(e: MouseEvent) {
		const reduceMotion = document.documentElement.dataset.reduceMotion === 'true';
		const startVT = document.startViewTransition?.bind(document);

		if (reduceMotion || !startVT) {
			toggleMode();
			return;
		}

		const btn = e.currentTarget as HTMLElement | null;
		const rect = btn?.getBoundingClientRect();
		const x = rect ? rect.left + rect.width / 2 : e.clientX;
		const y = rect ? rect.top + rect.height / 2 : e.clientY;
		const endRadius = Math.hypot(
			Math.max(x, window.innerWidth - x),
			Math.max(y, window.innerHeight - y)
		);

		const nextIsDark = !document.documentElement.classList.contains('dark');
		const transition = startVT(async () => {
			flushSync(() => {
				toggleMode();
			});
			// Apply `.dark` immediately inside the View Transition callback so the new-root
			// snapshot always captures the toggled theme (mode-watcher defers DOM class toggle to rAF).
			document.documentElement.classList.toggle('dark', nextIsDark);
			document.documentElement.style.colorScheme = nextIsDark ? 'dark' : 'light';
			await tick();
		});

		try {
			await transition.ready;
		} catch {
			return;
		}

		document.documentElement.animate(
			{
				clipPath: [
					`circle(0px at ${x}px ${y}px)`,
					`circle(${endRadius}px at ${x}px ${y}px)`
				]
			},
			{
				duration: 700,
				easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
				pseudoElement: '::view-transition-new(root)'
			}
		);
	}
</script>

<!-- 3-row vertical layout places the Vertical Navigation Capsule dead-center along the horizontal midline -->
<aside
	aria-label="Primary navigation"
	data-floating-dock
	class="relative z-[45] grid h-full shrink-0 select-none grid-rows-[1fr_auto_1fr] items-center justify-items-center overflow-visible py-3.5 pl-3 pr-1.5"
>
	<!-- Top spacer to keep Main Navigation vertically centered -->
	<div aria-hidden="true"></div>

	<!-- Cluster 1: Main Vertical Navigation Capsule (Tactile Squish & Settle: 500ms elastic slide + jelly bounce on click) -->
	<div
		role="navigation"
		aria-label="Main menu"
		onpointerleave={() => (hoverIndex = null)}
		class="dock-squish relative isolate flex flex-col items-center gap-1.5 overflow-visible rounded-full p-1.5"
	>
		<span
			aria-hidden="true"
			data-glass-surface
			class="liquid-glass-surface pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-full border border-white/55 bg-white/76 backdrop-blur-md dark:border-white/15 dark:bg-[#161622]/84"
		></span>
		<div
			aria-hidden="true"
			class="dock-squish-hover pointer-events-none absolute left-1.5 top-1.5 z-0 size-11 rounded-full bg-black/[0.06] will-change-transform dark:bg-white/[0.1] {hoverIndex !== null && hoverIndex !== activeIndex ? 'opacity-100' : 'opacity-0'}"
			style="transform: translate3d(0, {lastHoverY}px, 0);"
		></div>

		{#if activeIndex >= 0}
			<div
				aria-hidden="true"
				class="dock-squish-active pointer-events-none absolute left-1.5 top-1.5 z-[1] size-11 will-change-transform"
				style="transform: translate3d(0, {activeIndex * 50}px, 0);"
			>
				{#key activeIndex}
					<div
						class="dock-squish-jelly h-full w-full rounded-full bg-primary ring-1 ring-inset ring-white/30 dark:ring-white/50"
						style="box-shadow: 0 8px 22px rgba(17, 17, 20, 0.22), 0 0 18px color-mix(in oklab, var(--primary) 35%, transparent);"
					>
						<span class="pointer-events-none block h-full w-full rounded-full bg-gradient-to-b from-white/28 via-transparent to-transparent dark:from-white/45"></span>
					</div>
				{/key}
			</div>
		{/if}

		{#each navItems as item, idx (item.id)}
			{@const active = activeIndex === idx}
			{#if item.id === 'search'}
				<button
					type="button"
					onclick={handleSearchClick}
					onpointerenter={() => setHover(idx)}
					onfocus={() => setHover(idx)}
					aria-label={item.label}
					aria-current={active ? 'page' : undefined}
					class="dock-squish-item relative z-10 flex size-11 cursor-pointer items-center justify-center rounded-full will-change-transform {active ? 'text-primary-foreground' : 'text-neutral-600 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
				>
					<HugeiconsIcon icon={item.icon} strokeWidth={2.15} class="h-5 w-5" />
					<span role="tooltip" class="dock-squish-tip pointer-events-none absolute left-full top-1/2 ml-3 whitespace-nowrap rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.1)] dark:border-white/15 dark:bg-[#191926]/95 dark:text-white">
						{item.label}
					</span>
				</button>
			{:else}
				<a
					href={item.href}
					onpointerenter={() => setHover(idx)}
					onfocus={() => setHover(idx)}
					aria-label={item.label}
					aria-current={active ? 'page' : undefined}
					class="dock-squish-item relative z-10 flex size-11 items-center justify-center rounded-full will-change-transform {active ? 'text-primary-foreground' : 'text-neutral-600 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
				>
					<HugeiconsIcon icon={item.icon} strokeWidth={2.15} class="h-5 w-5" />
					<span role="tooltip" class="dock-squish-tip pointer-events-none absolute left-full top-1/2 ml-3 whitespace-nowrap rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.1)] dark:border-white/15 dark:bg-[#191926]/95 dark:text-white">
						{item.label}
					</span>
				</a>
			{/if}
		{/each}

		<div class="my-0.5 h-px w-6 bg-black/[0.08] dark:bg-white/[0.1]"></div>

		<button
			type="button"
			onclick={() => openNewPlaylist()}
			onpointerenter={() => (hoverIndex = null)}
			aria-label={t('nav.new_playlist')}
			class="dock-squish-item group/add relative z-10 flex size-11 cursor-pointer items-center justify-center rounded-full text-neutral-600 will-change-transform hover:bg-black/[0.06] hover:text-[#111114] dark:text-neutral-300 dark:hover:bg-white/[0.09] dark:hover:text-primary"
		>
			<HugeiconsIcon icon={Icons.plus} strokeWidth={2.15} class="ease-liquid h-5 w-5 transition-transform duration-400 group-hover/add:rotate-90" />
			<span role="tooltip" class="dock-squish-tip pointer-events-none absolute left-full top-1/2 ml-3 whitespace-nowrap rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.1)] dark:border-white/15 dark:bg-[#191926]/95 dark:text-white">
				{t('nav.new_playlist')}
			</span>
		</button>
	</div>

	<!-- Cluster 2: System Capsule (Theme Toggle + Settings) anchored cleanly at bottom-left -->
	<div
		class="relative isolate flex flex-col items-center gap-1.5 self-end overflow-visible rounded-full p-1.5"
	>
		<span
			aria-hidden="true"
			data-glass-surface
			class="liquid-glass-surface ease-liquid pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-full border border-white/55 bg-white/75 backdrop-blur-md transition-colors duration-500 dark:border-white/15 dark:bg-[#161622]/82"
		></span>
		<button
			type="button"
			onclick={handleThemeToggle}
			aria-label={t('a11y.toggle_theme')}
			class="group/nav ease-liquid relative flex size-11 cursor-pointer items-center justify-center rounded-full text-neutral-700 transition-[transform,color,background-color] duration-400 will-change-transform hover:scale-[1.08] hover:bg-amber-400/20 hover:text-amber-600 active:scale-95 dark:text-primary dark:hover:bg-primary/15"
		>
			<HugeiconsIcon
				icon={Icons.sun}
				strokeWidth={2.15}
				class="ease-liquid h-5 w-5 transition-transform duration-400 group-hover/nav:rotate-[24deg] dark:hidden"
			/>
			<HugeiconsIcon
				icon={Icons.moon}
				strokeWidth={2.15}
				class="ease-liquid hidden h-5 w-5 transition-transform duration-400 group-hover/nav:-rotate-[18deg] dark:block"
			/>
			<span
				role="tooltip"
				class="ease-liquid pointer-events-none invisible absolute left-full top-1/2 ml-3 -translate-y-1/2 translate-x-[-6px] whitespace-nowrap rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.1)] transition-[transform,opacity] duration-[360ms] group-hover/nav:visible group-hover/nav:translate-x-0 group-hover/nav:opacity-100 dark:border-white/15 dark:bg-[#191926]/95 dark:text-white"
			>
				{t('a11y.toggle_theme')}
			</span>
		</button>

		<button
			type="button"
			onclick={() => (ui.settingsOpen = true)}
			aria-label={t('nav.settings')}
			class="group/nav ease-liquid relative flex size-11 cursor-pointer items-center justify-center rounded-full text-neutral-600 transition-[transform,color,background-color] duration-400 will-change-transform hover:scale-[1.08] hover:bg-black/[0.05] hover:text-[#111114] active:scale-95 dark:text-neutral-300 dark:hover:bg-white/[0.09] dark:hover:text-white"
		>
			<HugeiconsIcon
				icon={Icons.settings}
				strokeWidth={2.15}
				class="ease-liquid h-5 w-5 transition-transform duration-500 group-hover/nav:rotate-45"
			/>
			<span
				role="tooltip"
				class="ease-liquid pointer-events-none invisible absolute left-full top-1/2 ml-3 -translate-y-1/2 translate-x-[-6px] whitespace-nowrap rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs font-semibold text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.1)] transition-[transform,opacity] duration-[360ms] group-hover/nav:visible group-hover/nav:translate-x-0 group-hover/nav:opacity-100 dark:border-white/15 dark:bg-[#191926]/95 dark:text-white"
			>
				{t('nav.settings')}
			</span>
		</button>
	</div>
</aside>

<style>
	@keyframes dock-jelly-settle {
		0% {
			transform: scale(0.9, 1.08);
		}
		42% {
			transform: scale(1.12, 0.9);
		}
		70% {
			transform: scale(0.96, 1.04);
		}
		100% {
			transform: scale(1, 1);
		}
	}

	.dock-squish {
		--dock-dur: 500ms;
		--dock-ease: cubic-bezier(0.28, 1.28, 0.44, 1);
	}

	.dock-squish-active {
		transition: transform var(--dock-dur) var(--dock-ease);
	}

	.dock-squish-jelly {
		animation: dock-jelly-settle 460ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.dock-squish-hover {
		transition:
			transform 360ms var(--dock-ease),
			opacity 220ms ease;
	}

	.dock-squish-item {
		transition:
			transform 260ms var(--dock-ease),
			color 240ms ease;
	}

	.dock-squish-item:hover {
		transform: scale(1.1);
	}

	.dock-squish-item:active {
		transform: scale(0.84, 0.9);
	}

	.dock-squish-tip {
		visibility: hidden;
		transform: translate3d(-6px, -50%, 0) scale(0.94);
		transition:
			transform 320ms var(--dock-ease),
			opacity 220ms ease,
			visibility 0s linear 220ms;
	}

	.dock-squish-item:hover .dock-squish-tip {
		visibility: visible;
		transform: translate3d(0, -50%, 0) scale(1);
		opacity: 1;
		transition-delay: 0ms, 0ms, 0ms;
	}
</style>
