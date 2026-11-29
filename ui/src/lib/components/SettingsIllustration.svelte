<script lang="ts">
	import { cn } from '$lib/utils';

	export type IllustrationKind =
		| 'language'
		| 'window-frame'
		| 'theme-palette'
		| 'glass-layers'
		| 'performance'
		| 'typography'
		| 'theater-clock'
		| 'audio-eq'
		| 'crossfade-mini'
		| 'lyrics-lines'
		| 'lyrics-sources'
		| 'blocked-filter'
		| 'hotkeys-global'
		| 'hotkeys-app'
		| 'media-control'
		| 'volume-control'
		| 'window-focus'
		| 'cache-storage'
		| 'local-folder'
		| 'backup-sync';

	let {
		kind,
		active = true,
		level = 'high',
		subline = false,
		class: className = ''
	}: {
		kind: IllustrationKind;
		active?: boolean;
		level?: 'low' | 'balanced' | 'high';
		subline?: boolean;
		class?: string;
	} = $props();
</script>

{#if kind === 'language'}
	<svg viewBox="0 0 56 26" class={cn('h-6 w-12 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="4"
			y="5"
			width="21"
			height="16"
			rx="5"
			fill="currentColor"
			fill-opacity="0.06"
			stroke="currentColor"
			stroke-opacity="0.16"
			stroke-width="1.2"
			class="si-anim"
			class:si-card-swap={active}
		/>
		<path
			d="M11 16.5L14.5 9L18 16.5M12.2 14.3H16.8"
			stroke="currentColor"
			stroke-opacity="0.6"
			stroke-width="1.4"
			stroke-linecap="round"
			stroke-linejoin="round"
			class="si-anim"
			class:si-card-swap={active}
		/>
		<rect
			x="29"
			y="5"
			width="23"
			height="16"
			rx="5"
			fill="var(--primary)"
			fill-opacity={active ? '0.14' : '0.07'}
			stroke="var(--primary)"
			stroke-opacity={active ? '0.58' : '0.28'}
			stroke-width="1.2"
			class="si-anim si-card-swap-delay"
			class:si-card-swap={active}
		/>
		<circle
			cx="40.5"
			cy="13"
			r="4.2"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.85' : '0.45'}
			stroke-width="1.2"
			class="si-anim si-card-swap-delay"
			class:si-card-swap={active}
		/>
		<path
			d="M36.3 13H44.7M40.5 8.8C41.8 10.2 41.8 15.8 40.5 17.2"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.78' : '0.4'}
			stroke-width="1.1"
			stroke-linecap="round"
			class="si-anim si-card-swap-delay"
			class:si-card-swap={active}
		/>
	</svg>
{:else if kind === 'window-frame'}
	<svg viewBox="0 0 64 28" class={cn('h-7 w-16 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="60"
			height="24"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.14"
			stroke-width="1.2"
		/>
		<path d="M2 9.5H62" stroke="currentColor" stroke-opacity="0.12" stroke-width="1.1" />
		<circle cx="8" cy="5.8" r="1.4" fill="var(--primary)" fill-opacity="0.85" />
		<circle cx="13" cy="5.8" r="1.3" fill="currentColor" fill-opacity="0.24" />
		<line
			x1="19"
			y1="5.8"
			x2="52"
			y2="5.8"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.62' : '0.25'}
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-dasharray="6 10"
			class="si-anim"
			class:si-dash-flow-slow={active}
		/>
		<rect
			x="8"
			y="14"
			width="16"
			height="7"
			rx="2.5"
			fill="var(--primary)"
			fill-opacity="0.18"
			class="si-anim"
			class:si-breathe={active}
		/>
		<rect x="28" y="14" width="26" height="3" rx="1.5" fill="currentColor" fill-opacity="0.14" />
		<rect x="28" y="19" width="18" height="2" rx="1" fill="currentColor" fill-opacity="0.1" />
	</svg>
{:else if kind === 'theme-palette'}
	<svg viewBox="0 0 76 28" class={cn('h-7 w-[76px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="72"
			height="24"
			rx="7"
			fill="currentColor"
			fill-opacity="0.04"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<rect
			x="8"
			y="6"
			width="24"
			height="16"
			rx="4"
			fill="currentColor"
			fill-opacity="0.06"
			stroke="currentColor"
			stroke-opacity="0.16"
			stroke-width="1.1"
			class="si-anim"
			class:si-card-swap={active}
		/>
		<rect
			x="16"
			y="8"
			width="24"
			height="14"
			rx="4"
			fill="var(--primary)"
			fill-opacity="0.16"
			stroke="var(--primary)"
			stroke-opacity="0.45"
			stroke-width="1.1"
			class="si-anim si-card-swap-delay"
			class:si-card-swap={active}
		/>
		<circle cx="51" cy="14" r="3.4" fill="var(--primary)" fill-opacity="0.82" class="si-anim" class:si-breathe={active} />
		<circle cx="59" cy="11" r="2.6" fill="#38bdf8" fill-opacity="0.72" class="si-anim" class:si-float-y={active} />
		<circle cx="65" cy="16" r="2.8" fill="#10b981" fill-opacity="0.72" class="si-anim" class:si-float-x={active} />
	</svg>
{:else if kind === 'glass-layers'}
	<svg viewBox="0 0 76 28" class={cn('h-7 w-[76px] shrink-0', className)} fill="none" aria-hidden="true">
		<circle cx="24" cy="14" r="8" fill="var(--primary)" fill-opacity="0.22" class="si-anim" class:si-float-x={active} />
		<circle cx="48" cy="15" r="7" fill="var(--primary)" fill-opacity="0.15" class="si-anim" class:si-float-y={active} />
		<rect
			x="8"
			y="4"
			width="38"
			height="19"
			rx="6"
			fill="currentColor"
			fill-opacity="0.06"
			stroke="currentColor"
			stroke-opacity="0.16"
			stroke-width="1.2"
		/>
		<rect
			x="28"
			y="6"
			width="40"
			height="18"
			rx="6"
			fill="var(--primary)"
			fill-opacity="0.12"
			stroke="var(--primary)"
			stroke-opacity="0.46"
			stroke-width="1.2"
			class="si-anim"
			class:si-breathe={active}
		/>
		<line x1="35" y1="12" x2="58" y2="12" stroke="var(--primary)" stroke-opacity="0.65" stroke-width="1.8" stroke-linecap="round" />
		<line x1="35" y1="17" x2="50" y2="17" stroke="currentColor" stroke-opacity="0.24" stroke-width="1.5" stroke-linecap="round" />
	</svg>
{:else if kind === 'performance'}
	{@const accentColor = level === 'low' ? '#10b981' : level === 'balanced' ? '#f59e0b' : 'var(--primary)'}
	{@const animateBars = active && level !== 'low'}
	<svg viewBox="0 0 40 40" class={cn('size-9 shrink-0', className)} fill="none" aria-hidden="true">
		<circle
			cx="20"
			cy="20"
			r="16.5"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="2.2"
		/>
		<circle
			cx="20"
			cy="20"
			r="16.5"
			stroke={accentColor}
			stroke-opacity="0.88"
			stroke-width="2.2"
			stroke-linecap="round"
			stroke-dasharray={level === 'low' ? '34 104' : level === 'balanced' ? '66 104' : '92 104'}
			transform="rotate(-115 20 20)"
			style="transition: stroke-dasharray 320ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease;"
		/>
		<rect
			x="11"
			y={level === 'low' ? 21 : level === 'balanced' ? 17 : 14}
			width="3.2"
			height={level === 'low' ? 6 : level === 'balanced' ? 10 : 13}
			rx="1.6"
			fill={accentColor}
			fill-opacity="0.72"
			class="si-anim si-eq-bar-1"
			class:si-eq-bar={animateBars}
		/>
		<rect
			x="16"
			y={level === 'low' ? 19 : level === 'balanced' ? 14 : 11}
			width="3.2"
			height={level === 'low' ? 8 : level === 'balanced' ? 13 : 16}
			rx="1.6"
			fill={accentColor}
			fill-opacity="0.92"
			class="si-anim si-eq-bar-2"
			class:si-eq-bar={animateBars}
		/>
		<rect
			x="21"
			y={level === 'low' ? 20 : level === 'balanced' ? 16 : 12.5}
			width="3.2"
			height={level === 'low' ? 7 : level === 'balanced' ? 11 : 14.5}
			rx="1.6"
			fill={accentColor}
			class="si-anim si-eq-bar-3"
			class:si-eq-bar={animateBars}
		/>
		<rect
			x="26"
			y={level === 'low' ? 22 : level === 'balanced' ? 18.5 : 15.5}
			width="3.2"
			height={level === 'low' ? 5 : level === 'balanced' ? 8.5 : 11.5}
			rx="1.6"
			fill={accentColor}
			fill-opacity="0.78"
			class="si-anim si-eq-bar-4"
			class:si-eq-bar={animateBars}
		/>
	</svg>
{:else if kind === 'typography'}
	<div
		class={cn(
			'flex h-9 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/12 text-primary transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/typo:scale-105',
			className
		)}
		aria-hidden="true"
	>
		<div class="flex items-baseline gap-[1.5px]">
			<span class="si-anim font-heading text-[16px] leading-none font-bold" class:si-float-y={active}>A</span>
			<span class="si-anim font-sans text-[13px] leading-none font-semibold opacity-80" class:si-breathe={active}>a</span>
		</div>
	</div>
{:else if kind === 'theater-clock'}
	<svg viewBox="0 0 68 28" class={cn('h-7 w-[68px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="4"
			width="36"
			height="20"
			rx="5"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.14"
			stroke-width="1.2"
		/>
		<rect x="7" y="9" width="14" height="10" rx="2.5" fill="var(--primary)" fill-opacity="0.18" />
		<line x1="25" y1="12" x2="34" y2="12" stroke="currentColor" stroke-opacity="0.28" stroke-width="1.5" stroke-linecap="round" />
		<line x1="25" y1="16" x2="31" y2="16" stroke="currentColor" stroke-opacity="0.18" stroke-width="1.5" stroke-linecap="round" />
		<circle
			cx="54"
			cy="14"
			r="9.5"
			fill="var(--primary)"
			fill-opacity={active ? '0.12' : '0.05'}
			stroke="var(--primary)"
			stroke-opacity={active ? '0.62' : '0.24'}
			stroke-width="1.3"
			class="si-anim"
			class:si-breathe={active}
		/>
		<path
			d="M54 9.5V14L57 15.8"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.92' : '0.35'}
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{:else if kind === 'audio-eq'}
	{@const animateBars = active && level !== 'low'}
	<svg viewBox="0 0 64 24" class={cn('h-6 w-16 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="60"
			height="20"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<rect x="13" y="10" width="3.5" height="9" rx="1.75" fill="var(--primary)" fill-opacity={level === 'low' ? '0.45' : '0.78'} class="si-anim si-eq-bar-1" class:si-eq-bar={animateBars} />
		<rect x="21" y="6" width="3.5" height="13" rx="1.75" fill="var(--primary)" fill-opacity={level === 'low' ? '0.55' : '0.95'} class="si-anim si-eq-bar-2" class:si-eq-bar={animateBars} />
		<rect x="29" y="8" width="3.5" height="11" rx="1.75" fill="var(--primary)" fill-opacity={level === 'low' ? '0.5' : '0.88'} class="si-anim si-eq-bar-3" class:si-eq-bar={animateBars} />
		<rect x="37" y="5" width="3.5" height="14" rx="1.75" fill="var(--primary)" fill-opacity={level === 'low' ? '0.55' : '0.95'} class="si-anim si-eq-bar-4" class:si-eq-bar={animateBars} />
		<rect x="45" y="9" width="3.5" height="10" rx="1.75" fill="var(--primary)" fill-opacity={level === 'low' ? '0.45' : '0.75'} class="si-anim si-eq-bar-5" class:si-eq-bar={animateBars} />
	</svg>
{:else if kind === 'crossfade-mini'}
	<svg viewBox="0 0 76 24" class={cn('h-6 w-[76px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="72"
			height="20"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<path
			d="M9 7H24C34 7, 42 17, 52 17H67"
			stroke="currentColor"
			stroke-opacity="0.32"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
		<path
			d="M9 17H24C34 17, 42 7, 52 7H67"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.4' : '0.28'}
			stroke-width="1.8"
			stroke-linecap="round"
		/>
		{#if active}
			<path
				d="M9 17H24C34 17, 42 7, 52 7H67"
				stroke="var(--primary)"
				stroke-width="2"
				stroke-linecap="round"
				stroke-dasharray="10 14"
				class="si-anim si-dash-flow"
			/>
		{/if}
		<circle
			cx="38"
			cy="12"
			r="2.4"
			fill="var(--primary)"
			fill-opacity={active ? '0.92' : '0.35'}
			class="si-anim"
			class:si-breathe={active}
		/>
	</svg>
{:else if kind === 'lyrics-lines'}
	<svg viewBox="0 0 68 24" class={cn('h-6 w-[68px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="64"
			height="20"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<rect
			x="10"
			y="6"
			width="34"
			height="2.6"
			rx="1.3"
			fill="var(--primary)"
			class="si-anim si-lyric-line-1"
			class:si-lyric-line={active}
		/>
		<rect
			x="10"
			y="10.7"
			width="46"
			height="2.8"
			rx="1.4"
			fill="var(--primary)"
			class="si-anim si-lyric-line-2"
			class:si-lyric-line={active}
		/>
		<rect
			x="10"
			y={subline ? 14.8 : 15.6}
			width={subline ? 28 : 38}
			height={subline ? 2 : 2.6}
			rx="1.2"
			fill={subline ? 'currentColor' : 'var(--primary)'}
			fill-opacity={subline ? '0.35' : '1'}
			class="si-anim si-lyric-line-3"
			class:si-lyric-line={active}
		/>
		{#if subline}
			<rect x="42" y="14.8" width="14" height="2" rx="1" fill="var(--primary)" fill-opacity="0.6" />
		{/if}
	</svg>
{:else if kind === 'lyrics-sources'}
	<svg viewBox="0 0 64 26" class={cn('h-6 w-16 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="60"
			height="22"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<circle cx="11" cy="8" r="1.8" fill="var(--primary)" class="si-anim si-block-1" class:si-block-pulse={active} />
		<rect x="16" y="6.8" width="36" height="2.4" rx="1.2" fill="currentColor" fill-opacity="0.22" />
		<circle cx="11" cy="13" r="1.8" fill="var(--primary)" class="si-anim si-block-2" class:si-block-pulse={active} />
		<rect x="16" y="11.8" width="28" height="2.4" rx="1.2" fill="currentColor" fill-opacity="0.2" />
		<circle cx="11" cy="18" r="1.8" fill="var(--primary)" class="si-anim si-block-3" class:si-block-pulse={active} />
		<rect x="16" y="16.8" width="32" height="2.4" rx="1.2" fill="currentColor" fill-opacity="0.18" />
	</svg>
{:else if kind === 'blocked-filter'}
	<svg viewBox="0 0 56 26" class={cn('h-6 w-14 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="52"
			height="22"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<circle
			cx="20"
			cy="13"
			r="5.5"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.78' : '0.35'}
			stroke-width="1.4"
			class="si-anim"
			class:si-breathe={active}
		/>
		<path d="M16.5 16.5L23.5 9.5" stroke="var(--primary)" stroke-opacity={active ? '0.82' : '0.35'} stroke-width="1.4" stroke-linecap="round" />
		<line x1="30" y1="10.5" x2="45" y2="10.5" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.8" stroke-linecap="round" />
		<line x1="30" y1="15.5" x2="40" y2="15.5" stroke="currentColor" stroke-opacity="0.15" stroke-width="1.8" stroke-linecap="round" />
	</svg>
{:else if kind === 'hotkeys-global'}
	<svg viewBox="0 0 84 28" class={cn('h-7 w-[84px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="80"
			height="24"
			rx="7"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<g class="si-anim" class:si-key-press={active}>
			<rect
				x="8"
				y="6"
				width="28"
				height="15"
				rx="4.5"
				fill="var(--primary)"
				fill-opacity={active ? '0.16' : '0.07'}
				stroke="var(--primary)"
				stroke-opacity={active ? '0.58' : '0.24'}
				stroke-width="1.2"
			/>
			<line x1="15" y1="13.5" x2="29" y2="13.5" stroke="var(--primary)" stroke-opacity={active ? '0.88' : '0.36'} stroke-width="1.7" stroke-linecap="round" />
		</g>
		<text x="41" y="16.5" fill="currentColor" fill-opacity="0.35" font-size="9" font-weight="700">+</text>
		<g class="si-anim si-key-press-delay" class:si-key-press={active}>
			<rect
				x="51"
				y="6"
				width="25"
				height="15"
				rx="4.5"
				fill="currentColor"
				fill-opacity="0.07"
				stroke="currentColor"
				stroke-opacity={active ? '0.28' : '0.16'}
				stroke-width="1.2"
			/>
			<path d="M61.5 10.5L66.5 13.5L61.5 16.5V10.5Z" fill="var(--primary)" fill-opacity={active ? '0.88' : '0.35'} />
		</g>
	</svg>
{:else if kind === 'hotkeys-app'}
	<svg viewBox="0 0 76 26" class={cn('h-6 w-[76px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="72"
			height="22"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<g class="si-anim" class:si-key-press={active}>
			<rect x="8" y="6" width="26" height="13" rx="3.8" fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.1" />
			<line x1="14" y1="12.5" x2="28" y2="12.5" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.6" stroke-linecap="round" />
		</g>
		<line x1="39" y1="12.5" x2="43" y2="12.5" stroke="currentColor" stroke-opacity="0.3" stroke-width="1.4" stroke-linecap="round" />
		<line x1="41" y1="10.5" x2="41" y2="14.5" stroke="currentColor" stroke-opacity="0.3" stroke-width="1.4" stroke-linecap="round" />
		<g class="si-anim si-key-press-delay" class:si-key-press={active}>
			<rect x="47" y="6" width="21" height="13" rx="3.8" fill="var(--primary)" fill-opacity="0.15" stroke="var(--primary)" stroke-opacity="0.52" stroke-width="1.1" />
			<path d="M55 9.5V15.5M55 12.5L59.5 9.8M55 12.5L59.8 15.3" stroke="var(--primary)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
		</g>
	</svg>
{:else if kind === 'media-control'}
	<svg viewBox="0 0 60 22" class={cn('h-5 w-14 shrink-0', className)} fill="none" aria-hidden="true">
		{#if active}
			<circle cx="19" cy="11" r="6" stroke="var(--primary)" stroke-opacity="0.5" stroke-width="1.1" class="si-anim si-ripple" />
			<circle cx="19" cy="11" r="6" stroke="var(--primary)" stroke-opacity="0.35" stroke-width="1" class="si-anim si-ripple si-ripple-delay" />
		{/if}
		<circle cx="19" cy="11" r="6.5" fill="var(--primary)" fill-opacity={active ? '0.16' : '0.08'} stroke="var(--primary)" stroke-opacity={active ? '0.6' : '0.28'} stroke-width="1.1" />
		<path d="M17.5 8.6L21.8 11L17.5 13.4V8.6Z" fill="var(--primary)" fill-opacity={active ? '0.92' : '0.45'} />
		<path d="M34 8.5L38 11L34 13.5M40 8.5V13.5" stroke="currentColor" stroke-opacity={active ? '0.62' : '0.3'} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
{:else if kind === 'volume-control'}
	<svg viewBox="0 0 54 22" class={cn('h-5 w-12 shrink-0', className)} fill="none" aria-hidden="true">
		<path
			d="M12 9H15.2L19.5 5.8V16.2L15.2 13H12C11.4 13 11 12.6 11 12V10C11 9.4 11.4 9 12 9Z"
			fill="var(--primary)"
			fill-opacity={active ? '0.22' : '0.1'}
			stroke="var(--primary)"
			stroke-opacity={active ? '0.78' : '0.32'}
			stroke-width="1.2"
		/>
		<path
			d="M24 8.2C25.6 9.8 25.6 12.2 24 13.8"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.85' : '0.32'}
			stroke-width="1.5"
			stroke-linecap="round"
			class="si-anim"
			class:si-breathe={active}
		/>
		<path
			d="M28 6C30.8 8.8 30.8 13.2 28 16"
			stroke="var(--primary)"
			stroke-opacity={active ? '0.52' : '0.2'}
			stroke-width="1.4"
			stroke-linecap="round"
			class="si-anim"
			class:si-twinkle={active}
		/>
	</svg>
{:else if kind === 'window-focus'}
	<svg viewBox="0 0 54 22" class={cn('h-5 w-12 shrink-0', className)} fill="none" aria-hidden="true">
		<rect x="8" y="6" width="22" height="13" rx="3.5" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.18" stroke-width="1.1" />
		<rect
			x="22"
			y="3"
			width="24"
			height="15"
			rx="4"
			fill="var(--primary)"
			fill-opacity={active ? '0.16' : '0.07'}
			stroke="var(--primary)"
			stroke-opacity={active ? '0.62' : '0.24'}
			stroke-width="1.2"
			class="si-anim"
			class:si-float-y={active}
		/>
		<circle cx="27" cy="7" r="1.1" fill="var(--primary)" />
	</svg>
{:else if kind === 'cache-storage'}
	<svg viewBox="0 0 72 24" class={cn('h-6 w-[72px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="68"
			height="20"
			rx="6"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<rect x="8" y="6.5" width="12" height="11" rx="3" fill="var(--primary)" fill-opacity="0.82" class="si-anim si-block-1" class:si-block-pulse={active} />
		<rect x="23" y="6.5" width="12" height="11" rx="3" fill="#0ea5e9" fill-opacity="0.72" class="si-anim si-block-2" class:si-block-pulse={active} />
		<rect x="38" y="6.5" width="12" height="11" rx="3" fill="#10b981" fill-opacity="0.72" class="si-anim si-block-3" class:si-block-pulse={active} />
		<rect x="53" y="6.5" width="11" height="11" rx="3" fill="currentColor" fill-opacity="0.16" class="si-anim si-block-4" class:si-block-pulse={active} />
	</svg>
{:else if kind === 'local-folder'}
	<svg viewBox="0 0 68 28" class={cn('h-7 w-[68px] shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="64"
			height="24"
			rx="7"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<path
			d="M11 8.5C11 7.6 11.7 7 12.5 7H20L22.5 9.2H33.5C34.3 9.2 35 9.9 35 10.7V19.5C35 20.3 34.3 21 33.5 21H12.5C11.7 21 11 20.3 11 19.5V8.5Z"
			fill="var(--primary)"
			fill-opacity="0.14"
			stroke="var(--primary)"
			stroke-opacity="0.58"
			stroke-width="1.2"
		/>
		<g class="si-anim" class:si-float-y={active}>
			<circle cx="48" cy="17.5" r="2.2" fill="var(--primary)" fill-opacity={active ? '0.9' : '0.45'} />
			<path d="M50 17.5V9.5L56 8V15.5" stroke="var(--primary)" stroke-opacity={active ? '0.88' : '0.45'} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			<circle cx="54" cy="16" r="2" fill="var(--primary)" fill-opacity={active ? '0.9' : '0.45'} />
		</g>
	</svg>
{:else if kind === 'backup-sync'}
	<svg viewBox="0 0 84 28" class={cn('h-7 w-20 shrink-0', className)} fill="none" aria-hidden="true">
		<rect
			x="2"
			y="2"
			width="80"
			height="24"
			rx="7"
			fill="currentColor"
			fill-opacity="0.05"
			stroke="currentColor"
			stroke-opacity="0.12"
			stroke-width="1.1"
		/>
		<rect
			x="8"
			y="7"
			width="16"
			height="14"
			rx="4"
			fill="var(--primary)"
			fill-opacity="0.16"
			stroke="var(--primary)"
			stroke-opacity="0.55"
			stroke-width="1.1"
		/>
		<rect x="12" y="11.5" width="8" height="2" rx="1" fill="var(--primary)" />
		<rect x="12" y="15.5" width="5" height="2" rx="1" fill="var(--primary)" fill-opacity="0.55" />
		<line
			x1="27"
			y1="14"
			x2="57"
			y2="14"
			stroke="var(--primary)"
			stroke-opacity="0.55"
			stroke-width="1.4"
			stroke-linecap="round"
			stroke-dasharray="3 3"
			class="si-anim"
			class:si-dash-flow={active}
		/>
		<g class="si-anim" class:si-spin-sync={active}>
			<circle cx="42" cy="14" r="5.5" fill="var(--background)" stroke="var(--primary)" stroke-opacity="0.55" stroke-width="1.2" />
			<path d="M39.5 13A2.7 2.7 0 0 1 44.3 12M44.5 15A2.7 2.7 0 0 1 39.7 16" stroke="var(--primary)" stroke-width="1.3" stroke-linecap="round" />
		</g>
		<rect
			x="60"
			y="7"
			width="16"
			height="14"
			rx="4"
			fill="currentColor"
			fill-opacity="0.07"
			stroke="currentColor"
			stroke-opacity="0.24"
			stroke-width="1.1"
		/>
		<path d="M64.5 13.5L68 17L71.5 13.5" stroke="currentColor" stroke-opacity="0.65" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
{/if}
