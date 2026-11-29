<script lang="ts">
	// Enhanced lyrics (#591), in Playback -> Lyrics Studio. Supports embedded mode so it merges cleanly
	// into the unified Lyrics Studio Bento card alongside typography/alignment controls.
	import type { Snippet } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowTurnBackwardIcon } from '@hugeicons/core-free-icons';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
	import { Slider } from '$lib/components/ui/slider';
	import { t, type TranslationKey } from '$lib/i18n.svelte';
	import {
		LYRICS_ANIMS,
		LYRICS_DEFAULTS,
		appearance,
		setAppearance,
		type LyricsAnim
	} from '$lib/theme.svelte';

	let { embedded = false }: { embedded?: boolean } = $props();

	/** Only the sliders get a reset: a switch or a segmented pick is undone in one click anyway. */
	type Key = 'lyricsAnimStrength' | 'lyricsGlow';
</script>

{#snippet row(o: { title: string; desc: string; badge?: string; control?: Snippet; below?: Snippet })}
	<div class="px-4 py-3.5">
		<div class="flex items-center justify-between gap-6">
			<div class="min-w-0">
				<div class="flex flex-wrap items-center gap-2">
					<span class="text-sm font-medium">{o.title}</span>
					{#if o.badge}
						<span
							class="rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary"
						>
							{o.badge}
						</span>
					{/if}
				</div>
				<p class="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">{o.desc}</p>
			</div>
			{#if o.control}
				<div class="flex shrink-0 items-center gap-1">{@render o.control()}</div>
			{/if}
		</div>
		{#if o.below}
			<div class="mt-3">{@render o.below()}</div>
		{/if}
	</div>
{/snippet}

{#snippet reset(key: Key)}
	<Button
		variant="ghost"
		size="icon-sm"
		class="text-muted-foreground"
		disabled={appearance[key] === LYRICS_DEFAULTS[key]}
		aria-label={t('common.reset')}
		title={t('common.reset')}
		onclick={() => setAppearance({ [key]: LYRICS_DEFAULTS[key] })}
	>
		<HugeiconsIcon icon={ArrowTurnBackwardIcon} size={15} strokeWidth={2} />
	</Button>
{/snippet}

{#snippet segmented(options: readonly LyricsAnim[], prefix: string)}
	<div class="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-black/[0.06] bg-black/[0.04] p-1 dark:border-white/[0.08] dark:bg-white/[0.05]">
		{#each options as opt (opt)}
			{@const active = appearance.lyricsAnim === opt}
			<button
				type="button"
				onclick={() => setAppearance({ lyricsAnim: opt })}
				aria-pressed={active}
				class="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-200 active:scale-[0.97] {active
					? 'bg-white font-semibold text-[#111114] shadow-xs dark:bg-white/[0.16] dark:text-white'
					: 'text-neutral-600 hover:bg-white/50 hover:text-[#111114] dark:text-neutral-400 dark:hover:bg-white/[0.07] dark:hover:text-white'}"
			>
				{t(`${prefix}${opt}` as TranslationKey)}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet percent(key: 'lyricsAnimStrength' | 'lyricsGlow')}
	<span class="w-9 text-right font-mono text-xs text-muted-foreground tabular-nums">
		{appearance[key]}%
	</span>
	{@render reset(key)}
{/snippet}

{#snippet slider(key: 'lyricsAnimStrength' | 'lyricsGlow', label: string, min: number, max: number)}
	<Slider
		type="single"
		aria-label={label}
		{min}
		{max}
		step={5}
		value={appearance[key]}
		onValueChange={(v: number) => setAppearance({ [key]: v })}
	/>
{/snippet}

{#snippet enabledSwitch()}<Switch
		aria-label={t('settings.themes.enhanced_lyrics')}
		checked={appearance.enhancedLyrics}
		onCheckedChange={(on) => setAppearance({ enhancedLyrics: on })}
	/>{/snippet}
{#snippet lineSyncSwitch()}<Switch
		aria-label={t('settings.themes.enhanced_lyrics_line_sync')}
		checked={appearance.enhancedLyricsLineSync}
		onCheckedChange={(on) => setAppearance({ enhancedLyricsLineSync: on })}
	/>{/snippet}
{#snippet animPicker()}{@render segmented(LYRICS_ANIMS, 'settings.themes.lyrics_anim_')}{/snippet}
{#snippet strengthValue()}{@render percent('lyricsAnimStrength')}{/snippet}
{#snippet strengthSlider()}{@render slider('lyricsAnimStrength', t('settings.themes.lyrics_anim_strength'), 0, 200)}{/snippet}
{#snippet glowValue()}{@render percent('lyricsGlow')}{/snippet}
{#snippet glowSlider()}{@render slider('lyricsGlow', t('settings.themes.lyrics_glow'), 0, 100)}{/snippet}

<div
	class={embedded
		? 'divide-y divide-black/[0.05] dark:divide-white/[0.06]'
		: 'divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-white/65 bg-white/54 shadow-[0_6px_24px_rgba(15,15,24,0.04),inset_0_1px_0_rgba(255,255,255,0.7)] dark:divide-white/[0.06] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.05)]'}
>
	{@render row({
		title: t('settings.themes.enhanced_lyrics'),
		badge: t('settings.themes.experimental'),
		desc: t('settings.themes.enhanced_lyrics_hint'),
		control: enabledSwitch
	})}
	<!-- Smooth CSS Grid expand/collapse sub-rows (zero snap on toggle) -->
	<div
		class="smooth-collapse {appearance.enhancedLyrics ? 'is-open' : ''}"
		inert={!appearance.enhancedLyrics}
	>
		<div class="smooth-collapse-inner">
			<div class="divide-y divide-black/[0.05] border-t border-black/[0.05] bg-black/[0.02] dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.025]">
				{@render row({
					title: t('settings.themes.enhanced_lyrics_line_sync'),
					desc: t('settings.themes.enhanced_lyrics_line_sync_hint'),
					control: lineSyncSwitch
				})}
				{@render row({
					title: t('settings.themes.lyrics_anim'),
					desc: t('settings.themes.lyrics_anim_hint'),
					below: animPicker
				})}
				<div
					class="smooth-collapse {appearance.lyricsAnim !== 'none' ? 'is-open' : ''}"
					inert={appearance.lyricsAnim === 'none'}
				>
					<div class="smooth-collapse-inner">
						<div class="grid grid-cols-1 divide-y divide-black/[0.05] border-t border-black/[0.05] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.06]">
							{@render row({
								title: t('settings.themes.lyrics_anim_strength'),
								desc: t('settings.themes.lyrics_anim_strength_hint'),
								control: strengthValue,
								below: strengthSlider
							})}
							{@render row({
								title: t('settings.themes.lyrics_glow'),
								desc: t('settings.themes.lyrics_glow_hint'),
								control: glowValue,
								below: glowSlider
							})}
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
