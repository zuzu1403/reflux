<script lang="ts">
	// Redesigned Studio Appearance tab: Theme & Light/Dark selector with sliding pill,
	// Frosted Glass + Accent Color Bento paired with an Interactive Live Glass Preview Stage,
	// and unified Typography, Scale & Cinema Clock card.
	import { untrack, type Snippet } from 'svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { open } from '@tauri-apps/plugin-dialog';
	import { mode, setMode, userPrefersMode } from 'mode-watcher';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import SettingsIllustration from '$lib/components/SettingsIllustration.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Switch } from '$lib/components/ui/switch';
	import { Slider } from '$lib/components/ui/slider';
	import * as Select from '$lib/components/ui/select';
	import * as Popover from '$lib/components/ui/popover';
	import ColorPicker from '$lib/components/ColorPicker.svelte';
	import { LEVELS as ZOOM_LEVELS, setZoom, zoom } from '$lib/zoom.svelte';
	import { playback, toast } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';
	import {
		DUAL_TONE_DEFAULTS,
		FONTS,
		MOTION_PACES,
		PERFORMANCE_MODES,
		resolvePerformanceTier,
		theme,
		appearance,
		setAppearance,
		custom,
		effective,
		applyTheme,
		setCustom,
		setDualTone,
		resetDualTone,
		type PerformanceMode,
		isDefaultDualTone,
		normalizeHex,
		resetCustom,
		isDefaultCustom,
		readBack,
		familyName,
		fontAvailable,
		fileFonts,
		fileFamily,
		addFontFile,
		removeFontFile,
		registerFontFiles,
		onAccent,
		onDualAccent,
		type Custom,
		type MotionPace,
		type ThemeId
	} from '$lib/theme.svelte';

	const SIGNATURE_THEMES: { id: ThemeId; name: string; desc: string; swatch: string }[] = $derived([
		{
			id: 'default',
			name: 'Reflux Liquid',
			desc: 'Kính lỏng ánh sắc, nền pastel mesh dịu',
			swatch: 'linear-gradient(135deg, #c084fc 0%, #fb923c 55%, #d4f258 100%)'
		},
		{
			id: 'obsidian',
			name: 'Obsidian Velvet',
			desc: 'Tối sâu huyền bí, kính khói & tím bạc',
			swatch: 'linear-gradient(135deg, #1b1530 0%, #7c3aed 58%, #c4b5fd 100%)'
		},
		{
			id: 'pearl',
			name: 'Frosted Pearl',
			desc: 'Sáng trong trẻo kiểu gốm ngọc trai sắc nét',
			swatch: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 52%, #4f46e5 100%)'
		},
		{
			id: 'aurora',
			name: 'Aurora Vinyl',
			desc: 'Xanh cực quang ngọc lục bảo pha kính mờ',
			swatch: 'linear-gradient(135deg, #064e3b 0%, #10b981 55%, #5eead4 100%)'
		},
		{
			id: 'solaris',
			name: 'Solaris Amber',
			desc: 'Tông hổ phách hoàng hôn ấm áp dịu mắt',
			swatch: 'linear-gradient(135deg, #92400e 0%, #f59e0b 55%, #fde047 100%)'
		},
		{
			id: 'sakura',
			name: 'Sakura Mist',
			desc: 'Hồng phấn sương mờ pha ánh tím dịu nhẹ',
			swatch: 'linear-gradient(135deg, #be185d 0%, #f472b6 55%, #e879f9 100%)'
		},
		{
			id: 'crimson',
			name: 'Đỏ (Crimson)',
			desc: 'Đỏ ruby trầm sang trọng, nổi bật nhưng dịu mắt',
			swatch: 'linear-gradient(135deg, #4c0519 0%, #b91c3a 55%, #fb7185 100%)'
		},
		{
			id: 'monochrome',
			name: 'Đen trắng thuần',
			desc: 'Tối giản trắng – xám – đen thuần, sắc nét',
			swatch: 'linear-gradient(135deg, #0a0a0a 0%, #737373 50%, #fafafa 100%)'
		},
		{
			id: 'arctic',
			name: 'Gam lạnh (Arctic)',
			desc: 'Xanh băng, slate và cyan lạnh hiện đại, mát mắt',
			swatch: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 55%, #67e8f9 100%)'
		},
		{
			id: 'dual-tone',
			name: 'Tự chọn 2 màu',
			desc: 'Phối 2 màu chính & phụ tự do theo thời gian thực',
			swatch: `linear-gradient(135deg, ${custom.dualPrimary} 0%, ${custom.dualSecondary} 100%)`
		}
	]);

	const LABEL =
		'font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400';
	const CARD =
		'divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] dark:divide-white/[0.06] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]';

	const isDark = $derived(mode.current === 'dark');

	let draft = $state<{ accent?: string }>({});
	const live = $derived({
		accent: draft.accent ?? custom.accent,
		dualPrimary: custom.dualPrimary,
		dualSecondary: custom.dualSecondary,
		hue: custom.hue,
		radius: null,
		fontSans: custom.fontSans,
		fontHeading: custom.fontHeading
	});

	let dualHex = $state({
		primary: custom.dualPrimary.toUpperCase(),
		secondary: custom.dualSecondary.toUpperCase()
	});

	$effect(() => {
		dualHex.primary = custom.dualPrimary.toUpperCase();
		dualHex.secondary = custom.dualSecondary.toUpperCase();
	});

	function onDualHexInput(key: 'primary' | 'secondary', raw: string) {
		dualHex[key] = raw;
		if (normalizeHex(raw)) {
			setDualTone(key === 'primary' ? { primary: raw } : { secondary: raw }, true);
		}
	}

	function commit(patch: Partial<Custom>) {
		setCustom(patch);
		for (const k of Object.keys(patch)) delete draft[k as keyof typeof draft];
	}

	const previewTrack = $derived({
		title: playback.now?.title ?? 'Sweetest Escape',
		artist: playback.now?.artists ?? 'Reflux Audio',
		cover: thumb(playback.now?.thumbnail, 160)
	});
	let previewCoverFailed = $state(false);
	$effect(() => {
		void previewTrack.cover;
		previewCoverFailed = false;
	});

	const activeThemeColor = $derived(
		SIGNATURE_THEMES.find((x) => x.id === theme.id)?.swatch ?? '#7c3aed'
	);

	// Live preview tokens responding in real time to Blur, Opacity, Accent, and Artwork Accent
	const previewAccent = $derived.by(() => {
		if (appearance.artworkAccent && playback.now) return 'var(--primary)';
		if (live.accent) return live.accent;
		if (theme.id === 'dual-tone') return custom.dualPrimary;
		return effective.accent || '#7c3aed';
	});
	const previewAccentFg = $derived.by(() => {
		if (appearance.artworkAccent && playback.now) return 'var(--primary-foreground)';
		if (theme.id === 'dual-tone' && !live.accent) {
			return onDualAccent(custom.dualPrimary, custom.dualSecondary);
		}
		if (live.accent) return onAccent(live.accent);
		return 'var(--primary-foreground)';
	});
	const previewFillBg = $derived(
		theme.id === 'dual-tone' && !live.accent && !(appearance.artworkAccent && playback.now)
			? `linear-gradient(135deg, ${custom.dualPrimary} 0%, ${custom.dualSecondary} 100%)`
			: previewAccent
	);
	const previewCardBg = $derived(
		isDark
			? `rgba(18, 21, 32, ${((appearance.glassOpacity / 100) * 0.92).toFixed(2)})`
			: `rgba(255, 255, 255, ${(appearance.glassOpacity / 100).toFixed(2)})`
	);

	const ACCENTS = [
		'#e11d48',
		'#ea580c',
		'#d97706',
		'#16a34a',
		'#0d9488',
		'#2563eb',
		'#7c3aed',
		'#db2777'
	];
	const accentNow = $derived(live.accent?.toLowerCase() ?? null);
	const customAccent = $derived(accentNow && !ACCENTS.includes(accentNow) ? accentNow : null);
	let pickerOpen = $state(false);

	const MODES = $derived([
		{ id: 'light', label: t('settings.themes.mode_light'), icon: Icons.sun },
		{ id: 'dark', label: t('settings.themes.mode_dark'), icon: Icons.moon },
		{ id: 'system', label: t('settings.themes.mode_system'), icon: Icons.computer }
	] as const);
	const activeModeIdx = $derived(
		Math.max(0, MODES.findIndex((m) => m.id === userPrefersMode.current))
	);

	const zoomIndex = $derived(Math.max(0, ZOOM_LEVELS.indexOf(zoom.level)));
	const pct = (level: number) => `${Math.round(level * 100)}%`;

	type FontKey = 'fontSans' | 'fontHeading';
	const FONT_ROWS: { key: FontKey; label: string; hint: string }[] = $derived([
		{
			key: 'fontSans',
			label: t('settings.themes.interface_font_label'),
			hint: t('settings.themes.interface_font_short_hint')
		},
		{
			key: 'fontHeading',
			label: t('settings.themes.heading_font_label'),
			hint: t('settings.themes.heading_font_short_hint')
		}
	]);
	const fontOptions = $derived([...FONTS, ...fileFonts()]);
	const matchFont = (stack: string) =>
		fontOptions.find((f) => familyName(f.value) === familyName(stack))?.value ?? 'custom';
	const fontDisplayLabel = (stack: string) =>
		fontOptions.find((f) => familyName(f.value) === familyName(stack))?.label ?? familyName(stack);

	let isCustomFont = $state<Record<FontKey, boolean>>({ fontSans: false, fontHeading: false });
	let fontName = $state<Record<FontKey, string>>({ fontSans: '', fontHeading: '' });

	untrack(() => {
		readBack();
		registerFontFiles();
		for (const key of ['fontSans', 'fontHeading'] as FontKey[]) {
			isCustomFont[key] = matchFont(effective[key]) === 'custom';
			fontName[key] = isCustomFont[key] ? familyName(effective[key]) : '';
		}
	});

	function chooseFont(key: FontKey, value: string) {
		isCustomFont[key] = value === 'custom';
		if (value === 'custom') fontName[key] = familyName(effective[key]);
		else setCustom({ [key]: value } as Partial<Custom>);
	}

	const fontTimers: Record<FontKey, ReturnType<typeof setTimeout> | undefined> = {
		fontSans: undefined,
		fontHeading: undefined
	};

	function typeFont(key: FontKey, name: string) {
		fontName[key] = name;
		clearTimeout(fontTimers[key]);
		fontTimers[key] = setTimeout(() => {
			setCustom({ [key]: name.trim() ? `'${name.trim()}', sans-serif` : null } as Partial<Custom>);
		}, 300);
	}

	async function pickFontFiles() {
		const picked = await open({
			multiple: true,
			title: t('settings.themes.load_font_dialog'),
			filters: [{ name: t('settings.themes.font_filter'), extensions: ['ttf', 'otf', 'woff', 'woff2'] }]
		});
		for (const path of picked ?? []) {
			try {
				toast.success(t('toasts.font_loaded', { name: await addFontFile(path) }));
			} catch (e) {
				toast.error(String(e));
			}
		}
	}

	function resetAll() {
		resetCustom();
		setAppearance({ glassBlur: 20, glassOpacity: 72 });
		draft = {};
		isCustomFont = { fontSans: false, fontHeading: false };
		fontName = { fontSans: '', fontHeading: '' };
	}

	const glassIsDefault = $derived(appearance.glassBlur === 20 && appearance.glassOpacity === 72);

	const PACES: { id: MotionPace; label: string; badge: string }[] = [
		{ id: 'smooth', label: 'Mượt mà', badge: 'Mặc định' },
		{ id: 'snappy', label: 'Nhanh gọn', badge: 'Tức thì' },
		{ id: 'minimal', label: 'Tối giản', badge: 'Tĩnh' }
	];
	const activePaceIdx = $derived(Math.max(0, PACES.findIndex((p) => p.id === appearance.motionPace)));
	let demoShuttleRight = $state(false);
	function pickMotionPace(pace: MotionPace) {
		setAppearance({ motionPace: pace });
		demoShuttleRight = !demoShuttleRight;
	}
	const demoShuttleTransition = $derived(
		appearance.motionPace === 'minimal'
			? 'transition: none;'
			: appearance.motionPace === 'snappy'
				? 'transition: transform 180ms cubic-bezier(0.2, 0.9, 0.3, 1);'
				: 'transition: transform 540ms cubic-bezier(0.22, 1.16, 0.36, 1);'
	);

	const PERF_OPTIONS: { id: PerformanceMode; label: string; desc: string }[] = [
		{ id: 'auto', label: 'Tự động', desc: 'Tự chọn cấu hình phù hợp theo CPU, RAM và tùy chọn hệ thống.' },
		{ id: 'high', label: 'Đầy đủ', desc: 'Giữ trọn 100% kính mờ sâu, ánh sáng hào quang và micro-animation.' },
		{ id: 'balanced', label: 'Cân bằng', desc: 'Giới hạn bán kính kính mờ tối đa 12px, giảm nhẹ đổ bóng nặng.' },
		{ id: 'low', label: 'Siêu nhẹ', desc: 'Tắt làm mờ kính nặng & hiệu ứng nền để tối đa FPS trên máy yếu.' }
	];
	const activePerfIdx = $derived(
		Math.max(0, PERFORMANCE_MODES.indexOf(appearance.performanceMode))
	);
	const resolvedPerf = $derived(resolvePerformanceTier(appearance.performanceMode));
	const activePerfBadge = $derived.by(() => {
		const tierLabel =
			resolvedPerf === 'high' ? 'Đầy đủ' : resolvedPerf === 'balanced' ? 'Cân bằng' : 'Siêu nhẹ';
		return appearance.performanceMode === 'auto' ? `Tự động · ${tierLabel}` : tierLabel;
	});
	const activePerfDesc = $derived(
		PERF_OPTIONS.find((p) => p.id === appearance.performanceMode)?.desc ?? PERF_OPTIONS[0].desc
	);
</script>

{#snippet row(o: {
	title: string;
	desc?: string;
	badge?: string;
	control?: Snippet;
	below?: Snippet;
})}
	<div class="px-4 py-3.5">
		<div class="flex min-h-8 items-center justify-between gap-4">
			<div class="flex min-w-0 flex-wrap items-center gap-2">
				<span class="text-sm font-medium">{o.title}</span>
				{#if o.badge}
					<span
						class="shrink-0 whitespace-nowrap rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary"
					>
						{o.badge}
					</span>
				{/if}
			</div>
			{#if o.control}
				<div class="shrink-0">{@render o.control()}</div>
			{/if}
		</div>
		{#if o.desc}
			<p class="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">{o.desc}</p>
		{/if}
		{#if o.below}
			<div class="mt-3">{@render o.below()}</div>
		{/if}
	</div>
{/snippet}

<div class="flex flex-col gap-4 pb-1">
	<!-- Block 1 (col-span-12): Bộ sưu tập Chủ đề & Nút trượt Sáng/Tối/Hệ thống -->
	<section class="bento-reveal" style="--stagger: 0;">
		<div class="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
			<h3 class={LABEL}>Chủ đề</h3>
			{@render modePicker()}
		</div>

		<div
			data-settings-card
			class="overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]"
		>
			<div class="flex items-center justify-between gap-3 border-b border-black/[0.05] bg-black/[0.015] px-4 py-2 dark:border-white/[0.06] dark:bg-white/[0.02]">
				<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
					Bộ sưu tập chủ đề
				</span>
				<SettingsIllustration kind="theme-palette" />
			</div>
			<div class="p-3.5 sm:p-4" role="group" aria-label={t('a11y.theme')}>
				<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
					{#each SIGNATURE_THEMES as preset (preset.id)}
						{@const active = theme.id === preset.id}
						<button
							type="button"
							onclick={() => {
								draft.accent = undefined;
								applyTheme(preset.id);
							}}
							aria-pressed={active}
							class="group relative flex cursor-pointer items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-[background-color,border-color,box-shadow,transform] duration-200 ease-[var(--ease-liquid)] active:scale-[0.98] {active
								? 'border-primary/65 bg-primary/10 shadow-[0_6px_18px_-6px_color-mix(in_oklab,var(--primary)_32%,transparent)] ring-1 ring-primary/35'
								: 'border-black/[0.06] bg-white/48 hover:border-primary/35 hover:bg-white/82 hover:shadow-[0_6px_18px_-8px_rgba(15,15,24,0.12)] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-primary/40 dark:hover:bg-white/[0.08]'}"
						>
							<span
								class="size-7 shrink-0 rounded-xl shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.65),0_3px_8px_rgba(0,0,0,0.16)] ring-1 ring-white/55 transition-transform duration-200 ease-[var(--ease-liquid)] group-hover:scale-105 dark:ring-white/20"
								style="background: {preset.swatch};"
							></span>
							<div class="min-w-0 flex-1 pr-3">
								<div class="truncate font-heading text-xs font-bold text-[#111114] dark:text-white">
									{preset.name}
								</div>
								<p class="mt-0.5 line-clamp-1 text-[10.5px] leading-snug text-neutral-500 dark:text-neutral-400">
									{preset.desc}
								</p>
							</div>
							<span
								aria-hidden="true"
								class="absolute right-2 top-2 flex size-4 origin-center items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs transition-[transform,opacity] duration-200 ease-[var(--ease-liquid)] {active
									? 'scale-100 opacity-100'
									: 'scale-[0.6] opacity-0'}"
							>
								<HugeiconsIcon icon={Icons.check} size={10} strokeWidth={2.75} />
							</span>
						</button>
					{/each}
				</div>
			</div>

			<div
				class="smooth-collapse {theme.id === 'dual-tone' ? 'is-open' : ''}"
				inert={theme.id !== 'dual-tone'}
			>
				<div class="smooth-collapse-inner">
					<div class="border-t border-black/[0.05] bg-black/[0.018] px-4 py-3.5 dark:border-white/[0.06] dark:bg-white/[0.025]">
						<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
							<div class="flex items-center gap-2.5">
								<span class="text-sm font-medium">Tự chọn 2 màu (Dual-Tone)</span>
								<span
									class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ring-1 ring-black/10 dark:ring-white/15"
									style="background: linear-gradient(135deg, {custom.dualPrimary} 0%, {custom.dualSecondary} 100%); color: {onDualAccent(custom.dualPrimary, custom.dualSecondary)};"
								>
									Aa
								</span>
							</div>
							<Button
								variant="ghost"
								size="sm"
								disabled={isDefaultDualTone()}
								onclick={resetDualTone}
								class="h-7 gap-1.5 px-2.5 text-xs text-muted-foreground"
							>
								<HugeiconsIcon icon={Icons.arrowTurnBack} size={13} strokeWidth={2.15} />
								<span>Đặt lại mặc định</span>
							</Button>
						</div>

						<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
							{#each [
								{
									key: 'primary' as const,
									label: 'Màu chính (Primary)',
									value: custom.dualPrimary,
									placeholder: DUAL_TONE_DEFAULTS.primary.toUpperCase()
								},
								{
									key: 'secondary' as const,
									label: 'Màu phụ (Secondary)',
									value: custom.dualSecondary,
									placeholder: DUAL_TONE_DEFAULTS.secondary.toUpperCase()
								}
							] as field (field.key)}
								<div
									class="flex items-center gap-3 rounded-xl border border-black/[0.06] bg-white/60 p-2.5 dark:border-white/[0.1] dark:bg-white/[0.04]"
								>
									<Popover.Root>
										<Popover.Trigger
											aria-label={field.label}
											title="{field.label}: {field.value.toUpperCase()}"
											class="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl shadow-xs ring-1 ring-black/12 transition-transform duration-200 ease-[var(--ease-liquid)] hover:scale-105 active:scale-95 dark:ring-white/20"
											style="background: {field.value}; color: {onAccent(field.value)};"
										>
											<span class="size-2 rounded-full bg-current opacity-85"></span>
										</Popover.Trigger>
										<Popover.Content side="bottom" align="start" class="w-auto p-3">
											<ColorPicker
												value={field.value}
												oninput={(hex) =>
													setDualTone(
														field.key === 'primary' ? { primary: hex } : { secondary: hex },
														false
													)}
												onchange={(hex) =>
													setDualTone(
														field.key === 'primary' ? { primary: hex } : { secondary: hex },
														true
													)}
											/>
										</Popover.Content>
									</Popover.Root>

									<div class="min-w-0 flex-1">
										<span class="block truncate text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
											{field.label}
										</span>
										<Input
											value={dualHex[field.key]}
											oninput={(e) => onDualHexInput(field.key, e.currentTarget.value)}
											onblur={() => (dualHex[field.key] = field.value.toUpperCase())}
											maxlength={7}
											placeholder={field.placeholder}
											spellcheck={false}
											aria-label="{field.label} HEX"
											class="mt-1 h-7 w-full bg-black/[0.04] px-2 font-sans text-xs font-medium uppercase tabular-nums shadow-none dark:bg-white/[0.07]"
										/>
									</div>
								</div>
							{/each}
						</div>
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- Block 2 (7 / 5 Asymmetric Bento): Frosted Glass + Accent Controls paired with Live Glass Preview Stage -->
	<div class="bento-reveal grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12" style="--stagger: 1;">
		<section class="flex flex-col lg:col-span-7">
			<h3 class="{LABEL} mb-2 px-1">Kính mờ &amp; Màu nhấn</h3>
			<div data-settings-card class="{CARD} flex-1">
				<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
					<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
						Bề mặt kính &amp; Sắc độ
					</span>
					<SettingsIllustration kind="glass-layers" />
				</div>
				<div class="px-4 py-3.5">
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div>
							<div class="mb-2 flex items-center justify-between gap-2">
								<span class="text-sm font-medium">Độ mờ kính (Blur)</span>
								<span class="rounded-lg bg-black/[0.05] px-2 py-0.5 font-sans text-xs font-semibold tabular-nums dark:bg-white/[0.08]">
									{appearance.glassBlur}px
								</span>
							</div>
							<Slider
								type="single"
								aria-label="Độ mờ kính (Blur)"
								min={4}
								max={40}
								step={1}
								value={appearance.glassBlur}
								onValueChange={(v) => setAppearance({ glassBlur: v })}
							/>
							<p class="mt-1.5 text-[11px] leading-snug text-muted-foreground">
								Bán kính tán xạ sương mờ trên các bề mặt kính.
							</p>
						</div>

						<div>
							<div class="mb-2 flex items-center justify-between gap-2">
								<span class="text-sm font-medium">Độ đặc nền (Opacity)</span>
								<span class="rounded-lg bg-black/[0.05] px-2 py-0.5 font-sans text-xs font-semibold tabular-nums dark:bg-white/[0.08]">
									{appearance.glassOpacity}%
								</span>
							</div>
							<Slider
								type="single"
								aria-label="Độ đặc nền (Opacity)"
								min={38}
								max={96}
								step={1}
								value={appearance.glassOpacity}
								onValueChange={(v) => setAppearance({ glassOpacity: v })}
							/>
							<p class="mt-1.5 text-[11px] leading-snug text-muted-foreground">
								Chỉnh độ rõ chữ hoặc độ xuyên thấu nền mesh.
							</p>
						</div>
					</div>
				</div>

				{@render row({
					title: t('settings.themes.primary_color'),
					desc: t('settings.themes.accent_hint'),
					below: accentSwatches
				})}

				{@render row({
					title: t('settings.themes.artwork_accent'),
					badge: t('settings.themes.experimental'),
					desc: t('settings.themes.artwork_accent_hint'),
					control: artworkAccentSwitch
				})}
			</div>
		</section>

		<section class="flex flex-col lg:col-span-5">
			<h3 class="{LABEL} mb-2 px-1">Xem trước</h3>
			<div
				data-settings-card
				class="flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]"
			>
				<!-- Animated Multi-Color Mesh Stage with High-Contrast Geometric Shapes Directly Behind Card -->
				<div class="glass-stage relative isolate flex flex-1 items-center justify-center overflow-hidden p-5">
					<div
						aria-hidden="true"
						class="si-anim glass-orb-a pointer-events-none absolute -left-8 -top-8 size-44 rounded-full opacity-75"
						style="background: radial-gradient(circle, {previewAccent} 0%, transparent 70%);"
					></div>
					<div
						aria-hidden="true"
						class="si-anim glass-orb-b pointer-events-none absolute -bottom-10 -right-8 size-48 rounded-full opacity-70"
						style="background: {activeThemeColor}; filter: saturate(1.2); mask-image: radial-gradient(circle, black 10%, transparent 72%); -webkit-mask-image: radial-gradient(circle, black 10%, transparent 72%);"
					></div>

					<!-- Crisp High-Contrast Geometric Layer Centered Directly Behind the Frosted Glass Card -->
					<div
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 z-0 flex items-center justify-center"
					>
						<!-- Bold angled multi-color gradient ribbon with sharp graphic stripes -->
						<div
							class="relative h-14 w-64 -rotate-12 overflow-hidden rounded-2xl opacity-90 shadow-sm"
							style="background: {activeThemeColor};"
						>
							<div
								class="absolute inset-0 opacity-65"
								style="background: repeating-linear-gradient(45deg, rgba(255,255,255,0.45) 0 6px, transparent 6px 14px);"
							></div>
						</div>
						<!-- Vivid geometric ring behind the left-center edge -->
						<div
							class="absolute size-20 -translate-x-20 -translate-y-6 rounded-full border-[6px] opacity-85"
							style="border-color: {previewAccent};"
						></div>
						<!-- Crisp accent capsule & contrast dot cluster behind the right-center edge -->
						<div class="absolute flex translate-x-20 translate-y-6 items-center gap-2">
							<span
								class="inline-flex h-6 w-14 items-center justify-center rounded-full text-[9px] font-black tracking-widest uppercase shadow-xs"
								style="background: {previewFillBg}; color: {previewAccentFg};"
							>
								HI-RES
							</span>
							<span class="grid grid-cols-3 gap-1">
								{#each { length: 9 } as _, i (i)}
									<span class="size-1.5 rounded-full bg-[#111114]/65 dark:bg-white/75"></span>
								{/each}
							</span>
						</div>
					</div>

					<div
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-br from-white/18 via-transparent to-black/12 dark:from-black/20 dark:to-black/45"
					></div>

					<!-- Simulated Mini Player Card reacting in real-time to Blur, Opacity & Accent -->
					<div
						class="relative z-10 w-full max-w-[300px] rounded-2xl border p-3.5 shadow-[0_18px_42px_-12px_rgba(12,12,24,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] transition-[border-color] duration-200 dark:border-white/18 dark:shadow-[0_20px_44px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.14)]"
						style="background-color: {previewCardBg}; backdrop-filter: blur({appearance.glassBlur}px) saturate(1.42); -webkit-backdrop-filter: blur({appearance.glassBlur}px) saturate(1.42); border-color: color-mix(in oklab, {previewAccent} 26%, rgba(255,255,255,0.68));"
					>
						<div class="flex items-center gap-3">
							<div class="relative size-12 shrink-0 overflow-hidden rounded-xl shadow-md ring-1 ring-white/50 dark:ring-white/15">
								{#if previewTrack.cover && !previewCoverFailed}
									<img
										src={previewTrack.cover}
										alt=""
										class="size-full object-cover"
										onerror={() => (previewCoverFailed = true)}
									/>
								{:else}
									<div
										class="flex size-full items-center justify-center"
										style="background: {previewFillBg}; color: {previewAccentFg};"
									>
										<HugeiconsIcon icon={Icons.disc} size={22} strokeWidth={2} />
									</div>
								{/if}
							</div>

							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-1.5">
									<span
										class="si-anim si-breathe inline-flex size-1.5 rounded-full"
										style="background: {previewAccent};"
									></span>
									<span class="text-[9.5px] font-bold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
										Đang phát
									</span>
								</div>
								<div class="mt-0.5 truncate font-heading text-sm font-bold text-[#111114] dark:text-white">
									{previewTrack.title}
								</div>
								<div class="truncate text-xs text-neutral-600 dark:text-neutral-300">
									{previewTrack.artist}
								</div>
							</div>

							<div
								aria-hidden="true"
								class="flex size-9 shrink-0 items-center justify-center rounded-full shadow-md"
								style="background: {previewFillBg}; color: {previewAccentFg};"
							>
								<HugeiconsIcon icon={Icons.play} size={15} />
							</div>
						</div>

						<!-- Mini Light Gradient Progress Track -->
						<div class="mt-3.5">
							<div class="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
								<div
									class="h-full w-[62%] rounded-full"
									style="background: {previewFillBg};"
								></div>
							</div>
							<div class="mt-1.5 flex items-center justify-between font-sans text-[10px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
								<span>02:14</span>
								<span>03:38</span>
							</div>
						</div>
					</div>
				</div>

				<!-- Footer Telemetry + Full Reset -->
				<div class="flex items-center justify-between gap-2 border-t border-black/[0.05] bg-black/[0.015] px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
					<div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tabular-nums">
						<span class="rounded-full border border-black/[0.07] bg-white/75 px-2.5 py-0.5 text-neutral-700 dark:border-white/10 dark:bg-white/[0.07] dark:text-neutral-200">
							Blur {appearance.glassBlur}px
						</span>
						<span class="rounded-full border border-black/[0.07] bg-white/75 px-2.5 py-0.5 text-neutral-700 dark:border-white/10 dark:bg-white/[0.07] dark:text-neutral-200">
							Nền {appearance.glassOpacity}%
						</span>
					</div>
					<Button
						variant="outline"
						size="sm"
						class="h-7.5 gap-1.5 rounded-full text-xs"
						disabled={isDefaultCustom() && glassIsDefault}
						onclick={resetAll}
					>
						<HugeiconsIcon icon={Icons.arrowTurnBack} size={13} strokeWidth={2.15} />
						<span>{t('common.reset')}</span>
					</Button>
				</div>
			</div>
		</section>
	</div>

	<!-- Block 3 (col-span-12): Chuyển động với minh họa trực quan -->
	<section class="bento-reveal" style="--stagger: 2;">
		<h3 class="{LABEL} mb-2 px-1">Chuyển động</h3>
		<div data-settings-card class={CARD}>
			<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
				<div class="min-w-0 flex-1">
					<div class="flex items-center gap-2">
						<span class="text-sm font-medium">Nhịp chuyển cảnh</span>
						<span class="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
							{PACES[activePaceIdx]?.badge}
						</span>
					</div>
					<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
						Tinh chỉnh tốc độ phản hồi và độ nảy hiệu ứng trên toàn giao diện.
					</p>
				</div>

				<div class="flex flex-wrap items-center gap-3">
					<!-- Interactive Mini Motion Shuttle Track -->
					<button
						type="button"
						onclick={() => (demoShuttleRight = !demoShuttleRight)}
						title="Nhấn để xem thử nhịp chuyển cảnh"
						aria-label="Chạy thử nhịp chuyển cảnh"
						class="relative flex h-7 w-28 cursor-pointer items-center rounded-full border border-black/[0.07] bg-black/[0.04] px-1.5 transition-colors hover:border-primary/40 dark:border-white/[0.1] dark:bg-white/[0.05]"
					>
						<span class="pointer-events-none h-0.5 w-full rounded-full bg-black/[0.08] dark:bg-white/[0.1]"></span>
						<span
							aria-hidden="true"
							class="pointer-events-none absolute left-1.5 size-4 rounded-full bg-primary shadow-[0_0_10px_color-mix(in_oklab,var(--primary)_60%,transparent)]"
							style="{demoShuttleTransition} transform: translate3d({demoShuttleRight ? 82 : 0}px, 0, 0);"
						></span>
					</button>

					<!-- 3-Mode Sliding Pill -->
					<div
						class="relative inline-grid grid-cols-3 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]"
						role="group"
						aria-label="Nhịp chuyển cảnh"
					>
						<span
							aria-hidden="true"
							class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-liquid)] dark:bg-white/[0.16]"
							style="transform: translate3d(calc({activePaceIdx} * 100%), 0, 0);"
						></span>
						{#each PACES as p (p.id)}
							{@const active = appearance.motionPace === p.id}
							<button
								type="button"
								onclick={() => pickMotionPace(p.id)}
								aria-pressed={active}
								class="relative z-10 cursor-pointer whitespace-nowrap rounded-[10px] px-3 py-1 text-xs font-medium transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] {active
									? 'font-semibold text-[#111114] dark:text-white'
									: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
							>
								{p.label}
							</button>
						{/each}
					</div>
				</div>
			</div>

			<div class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
				<!-- Vinyl Disc Spin Toggle + Live Mini Turntable SVG -->
				<div class="flex items-center justify-between gap-4 px-4 py-3.5">
					<div class="flex min-w-0 flex-1 items-center gap-3">
						<div class="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] dark:bg-white/[0.05]">
							<svg
								viewBox="0 0 36 36"
								class="si-anim size-8 vinyl-preview-disc {appearance.vinylSpin !== false ? 'is-spinning' : ''}"
								aria-hidden="true"
							>
								<circle cx="18" cy="18" r="16" fill="#18181f" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
								<circle cx="18" cy="18" r="12" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="0.8" />
								<circle cx="18" cy="18" r="9" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="0.8" />
								<circle cx="18" cy="18" r="5.5" style="fill: var(--primary);" />
								<path d="M18 3.5 A14.5 14.5 0 0 1 28 8" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.3" stroke-linecap="round" />
								<circle cx="18" cy="18" r="1.8" fill="#111114" />
							</svg>
						</div>
						<div class="min-w-0">
							<div class="text-sm font-medium">Hiệu ứng đĩa than xoay</div>
							<p class="mt-0.5 text-xs leading-snug text-muted-foreground">
								Xoay nhẹ đĩa nhạc trên trình phát và bìa thư mục Vinyl.
							</p>
						</div>
					</div>
					<Switch
						aria-label="Hiệu ứng đĩa than xoay"
						checked={appearance.vinylSpin !== false}
						onCheckedChange={(on) => setAppearance({ vinylSpin: on })}
					/>
				</div>

				<!-- Adaptive 4-Tier Performance Selector -->
				<div class="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
					<div class="flex min-w-0 flex-1 items-center gap-3">
						<div class="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] dark:bg-white/[0.05]">
							<SettingsIllustration kind="performance" level={resolvedPerf} class="size-9" />
						</div>
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<span class="text-sm font-medium">Chế độ hiệu năng</span>
								<span
									class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide {resolvedPerf === 'low'
										? 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400'
										: resolvedPerf === 'balanced'
											? 'bg-amber-500/14 text-amber-600 dark:text-amber-400'
											: 'bg-primary/12 text-primary'}"
								>
									{activePerfBadge}
								</span>
							</div>
							<p class="mt-0.5 text-xs leading-snug text-muted-foreground">
								{activePerfDesc}
							</p>
						</div>
					</div>

					<div
						class="relative inline-grid shrink-0 grid-cols-4 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]"
						role="group"
						aria-label="Chế độ hiệu năng"
					>
						<span
							aria-hidden="true"
							class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/4)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-liquid)] dark:bg-white/[0.16]"
							style="transform: translate3d(calc({activePerfIdx} * 100%), 0, 0);"
						></span>
						{#each PERF_OPTIONS as opt (opt.id)}
							{@const active = appearance.performanceMode === opt.id}
							<button
								type="button"
								onclick={() => setAppearance({ performanceMode: opt.id })}
								aria-pressed={active}
								class="relative z-10 cursor-pointer whitespace-nowrap rounded-[10px] px-2.5 py-1 text-xs font-medium transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] {active
									? 'font-semibold text-[#111114] dark:text-white'
									: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- Block 4 (col-span-12): Chữ & Hiển thị (Zero Layout Shift) -->
	<section class="bento-reveal" style="--stagger: 3;">
		<h3 class="{LABEL} mb-2 px-1">Chữ &amp; Hiển thị</h3>
		<div
			data-settings-card
			class="grid grid-cols-1 divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]"
		>
			<div class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
				<!-- Live Typography & Scale Specimen Strip -->
				<div class="group/typo flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2.5 dark:bg-white/[0.02]">
					<div class="flex items-center gap-2.5">
						<SettingsIllustration kind="typography" />
						<div class="min-w-0">
							<div class="text-xs font-semibold text-[#111114] dark:text-white">Mẫu chữ đang áp dụng</div>
							<div class="truncate text-[11px] text-muted-foreground">
								{fontDisplayLabel(effective.fontHeading)} · {fontDisplayLabel(effective.fontSans)}
							</div>
						</div>
					</div>
					<span class="shrink-0 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
						{pct(zoom.level)}
					</span>
				</div>
				{@render row({
					title: t('settings.themes.zoom'),
					desc: t('settings.themes.zoom_hint'),
					control: zoomStepper
				})}
				{#each FONT_ROWS as fr (fr.key)}
					<div class="px-4 py-3.5">
						<div class="flex min-h-8 items-center justify-between gap-4">
							<span class="min-w-0 text-sm font-medium">{fr.label}</span>
							<div class="shrink-0">{@render fontSelect(fr.key, fr.label)}</div>
						</div>
						<p class="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">{fr.hint}</p>
						<div
							class="smooth-collapse {isCustomFont[fr.key] ? 'is-open' : ''}"
							inert={!isCustomFont[fr.key]}
						>
							<div class="smooth-collapse-inner">
								<div class="pt-3">
									{@render fontInput(fr.key, fr.label)}
								</div>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<div class="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
				<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2.5 dark:bg-white/[0.02]">
					<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
						Tệp font &amp; Rạp hát
					</span>
					<SettingsIllustration kind="theater-clock" active={appearance.theaterClock} />
				</div>
				<div class="px-4 py-3.5">
					<div class="flex min-h-8 items-center justify-between gap-4">
						<span class="min-w-0 text-sm font-medium">{t('settings.themes.load_font_file')}</span>
						<div class="shrink-0">{@render addFontButton()}</div>
					</div>
					<p class="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
						{t('settings.themes.load_font_file_hint')}
					</p>
					<div
						class="smooth-collapse {custom.fontFiles.length ? 'is-open' : ''}"
						inert={!custom.fontFiles.length}
					>
						<div class="smooth-collapse-inner">
							<div class="pt-3">
								{@render fontFileList()}
							</div>
						</div>
					</div>
				</div>
				<div>
					{@render row({
						title: t('settings.themes.theater_clock'),
						desc: t('settings.themes.theater_clock_hint'),
						control: theaterClockSwitch
					})}
					<!-- Smooth CSS Grid expand/collapse sub-controls -->
					<div
						class="smooth-collapse {appearance.theaterClock ? 'is-open' : ''}"
						inert={!appearance.theaterClock}
					>
						<div class="smooth-collapse-inner">
							<div class="divide-y divide-black/[0.05] border-t border-black/[0.05] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.02]">
								{@render row({
									title: t('settings.themes.theater_clock_side'),
									control: theaterClockSideSelect
								})}
								{@render row({
									title: t('settings.themes.theater_clock_format'),
									control: theaterClockFormatSelect
								})}
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</section>
</div>

{#snippet modePicker()}
	<div
		class="relative inline-grid grid-cols-3 rounded-full border border-black/[0.07] bg-white/62 p-0.5 shadow-2xs backdrop-blur-md dark:border-white/[0.1] dark:bg-white/[0.06]"
		role="group"
		aria-label={t('settings.themes.mode')}
	>
		<span
			aria-hidden="true"
			class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-full bg-[#111114] shadow-xs transition-transform duration-[260ms] ease-[var(--ease-liquid)] will-change-transform dark:bg-white"
			style="transform: translate3d(calc({activeModeIdx} * 100%), 0, 0);"
		></span>
		{#each MODES as m (m.id)}
			{@const active = userPrefersMode.current === m.id}
			<button
				type="button"
				onclick={() => setMode(m.id)}
				aria-pressed={active}
				class="relative z-10 flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-[color,transform] duration-200 ease-[var(--ease-liquid)] active:scale-[0.98] {active
					? 'text-white dark:text-[#111114]'
					: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
			>
				<HugeiconsIcon icon={m.icon} size={13} strokeWidth={2.15} />
				<span>{m.label}</span>
			</button>
		{/each}
	</div>
{/snippet}

{#snippet accentSwatches()}
	<div
		class="flex flex-wrap items-center gap-2 transition-opacity duration-200 ease-[var(--ease-liquid)] {appearance.artworkAccent
			? 'opacity-50'
			: 'opacity-100'}"
	>
		<button
			type="button"
			onclick={() => commit({ accent: null })}
			aria-pressed={!accentNow}
			aria-label={t('settings.themes.accent_theme')}
			title={t('settings.themes.accent_theme')}
			class="theme-{theme.id} {isDark
				? 'dark'
				: ''} relative flex size-7 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground ring-offset-2 ring-offset-card transition-[transform,box-shadow] duration-200 ease-[var(--ease-liquid)] hover:scale-110 active:scale-95 {accentNow
				? ''
				: 'ring-2 ring-foreground/60'}"
		>
			<span
				aria-hidden="true"
				class="flex origin-center items-center justify-center transition-[transform,opacity] duration-200 ease-[var(--ease-liquid)] {!accentNow
					? 'scale-100 opacity-100'
					: 'scale-[0.6] opacity-0'}"
			>
				<HugeiconsIcon icon={Icons.check} size={14} strokeWidth={2.4} />
			</span>
		</button>
		<span class="mx-0.5 h-5 w-px bg-border"></span>
		{#each ACCENTS as hex (hex)}
			{@const isChosen = accentNow === hex}
			<button
				type="button"
				onclick={() => commit({ accent: hex })}
				aria-pressed={isChosen}
				aria-label="{t('a11y.choose_accent')}: {hex}"
				title={hex}
				class="relative flex size-7 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-card transition-[transform,box-shadow] duration-200 ease-[var(--ease-liquid)] hover:scale-110 active:scale-95 {isChosen
					? 'ring-2 ring-foreground/60'
					: ''}"
				style="background:{hex}; color:{onAccent(hex)}"
			>
				<span
					aria-hidden="true"
					class="flex origin-center items-center justify-center transition-[transform,opacity] duration-200 ease-[var(--ease-liquid)] {isChosen
						? 'scale-100 opacity-100'
						: 'scale-[0.6] opacity-0'}"
				>
					<HugeiconsIcon icon={Icons.check} size={14} strokeWidth={2.4} />
				</span>
			</button>
		{/each}
		<Popover.Root
			bind:open={pickerOpen}
			onOpenChange={(o) => {
				if (o) readBack();
				else draft.accent = undefined;
			}}
		>
			<Popover.Trigger
				aria-label={t('a11y.choose_accent')}
				title={t('a11y.choose_accent')}
				class="flex size-7 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-card transition-[transform,box-shadow] duration-200 ease-[var(--ease-liquid)] hover:scale-110 active:scale-95 {customAccent ||
				pickerOpen
					? 'ring-2 ring-foreground/60'
					: ''}"
				style={customAccent
					? `background:${customAccent}; color:${onAccent(customAccent)}`
					: 'background:conic-gradient(#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00); color:#fff'}
			>
				{#if customAccent}
					<HugeiconsIcon icon={Icons.check} size={14} strokeWidth={2.4} />
				{:else}
					<HugeiconsIcon icon={Icons.plus} size={14} strokeWidth={2.4} class="drop-shadow-sm" />
				{/if}
			</Popover.Trigger>
			<Popover.Content side="bottom" align="end" class="w-auto p-3">
				<ColorPicker
					value={custom.accent ?? effective.accent}
					oninput={(hex) => (draft.accent = hex)}
					onchange={(hex) => commit({ accent: hex })}
				/>
			</Popover.Content>
		</Popover.Root>
	</div>
	<p class="mt-2.5 min-h-[1.25rem] text-xs leading-5 text-muted-foreground">
		{appearance.artworkAccent
			? 'Đang tự động trích xuất màu nhấn từ ảnh bìa bài hát.'
			: 'Đang áp dụng màu nhấn thủ công bạn đã chọn.'}
	</p>
{/snippet}

{#snippet zoomStepper()}
	<div class="flex items-center rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
		<button
			type="button"
			onclick={() => setZoom(ZOOM_LEVELS[zoomIndex - 1])}
			disabled={zoomIndex === 0}
			aria-label={t('dialogs.shortcuts.zoom_out')}
			class="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
		>
			<HugeiconsIcon icon={Icons.minus} size={14} strokeWidth={2.15} />
		</button>
		<button
			type="button"
			onclick={() => setZoom(1)}
			aria-label="{t('a11y.zoom')}: {pct(zoom.level)}"
			title={t('dialogs.shortcuts.reset_zoom')}
			class="h-7 w-14 cursor-pointer rounded-md text-xs font-medium tabular-nums transition-colors hover:bg-background"
		>
			{pct(zoom.level)}
		</button>
		<button
			type="button"
			onclick={() => setZoom(ZOOM_LEVELS[zoomIndex + 1])}
			disabled={zoomIndex === ZOOM_LEVELS.length - 1}
			aria-label={t('dialogs.shortcuts.zoom_in')}
			class="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
		>
			<HugeiconsIcon icon={Icons.plus} size={14} strokeWidth={2.15} />
		</button>
	</div>
{/snippet}

{#snippet artworkAccentSwitch()}<Switch
		checked={appearance.artworkAccent}
		onCheckedChange={(on) => setAppearance({ artworkAccent: on })}
	/>{/snippet}
{#snippet theaterClockSwitch()}<Switch
		checked={appearance.theaterClock}
		onCheckedChange={(on) => setAppearance({ theaterClock: on })}
	/>{/snippet}

{#snippet theaterClockSideSelect()}
	<Select.Root
		type="single"
		value={appearance.theaterClockSide}
		onValueChange={(v) => setAppearance({ theaterClockSide: v as 'left' | 'right' })}
	>
		<Select.Trigger class="w-44 shrink-0" aria-label={t('settings.themes.theater_clock_side')}>
			<span class="min-w-0 flex-1 truncate text-left">
				{appearance.theaterClockSide === 'left'
					? t('settings.themes.theater_clock_left')
					: t('settings.themes.theater_clock_right')}
			</span>
		</Select.Trigger>
		<Select.Content>
			<Select.Item value="left" label={t('settings.themes.theater_clock_left')}>
				{t('settings.themes.theater_clock_left')}
			</Select.Item>
			<Select.Item value="right" label={t('settings.themes.theater_clock_right')}>
				{t('settings.themes.theater_clock_right')}
			</Select.Item>
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet theaterClockFormatSelect()}
	<Select.Root
		type="single"
		value={appearance.theaterClockFormat}
		onValueChange={(v) => setAppearance({ theaterClockFormat: v as 'auto' | '12' | '24' })}
	>
		<Select.Trigger class="w-44 shrink-0" aria-label={t('settings.themes.theater_clock_format')}>
			<span class="min-w-0 flex-1 truncate text-left">
				{t(`settings.themes.theater_clock_format_${appearance.theaterClockFormat}`)}
			</span>
		</Select.Trigger>
		<Select.Content>
			{#each ['auto', '12', '24'] as const as f (f)}
				<Select.Item value={f} label={t(`settings.themes.theater_clock_format_${f}`)}>
					{t(`settings.themes.theater_clock_format_${f}`)}
				</Select.Item>
			{/each}
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet fontSelect(key: FontKey, label: string)}
	<Select.Root
		type="single"
		value={isCustomFont[key] ? 'custom' : matchFont(effective[key])}
		onValueChange={(v) => chooseFont(key, v)}
	>
		<Select.Trigger class="w-44 shrink-0" aria-label={label}>
			<span class="min-w-0 flex-1 truncate text-left" style="font-family:{effective[key]}">
				{isCustomFont[key] ? t('common.custom') : fontDisplayLabel(effective[key])}
			</span>
		</Select.Trigger>
		<Select.Content class="max-w-64">
			{#each FONTS as f (f.value)}
				<Select.Item value={f.value} label={f.label}>
					<span class="block truncate" style="font-family:{f.value}">{f.label}</span>
				</Select.Item>
			{/each}
			{#if custom.fontFiles.length}
				<Select.Group>
					<Select.GroupHeading>{t('settings.themes.your_fonts')}</Select.GroupHeading>
					{#each fileFonts() as f (f.value)}
						<Select.Item value={f.value} label={f.label}>
							<span class="block truncate" style="font-family:{f.value}">{f.label}</span>
						</Select.Item>
					{/each}
				</Select.Group>
			{/if}
			<Select.Item value="custom" label={t('common.custom')}>{t('settings.themes.custom_font')}</Select.Item>
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet fontInput(key: FontKey, label: string)}
	<Input
		value={fontName[key]}
		oninput={(e) => typeFont(key, e.currentTarget.value)}
		placeholder={t('settings.themes.font_placeholder')}
		aria-label={t('settings.themes.font_aria', { label })}
		spellcheck={false}
		style="font-family:{effective[key]}"
	/>
	{#if fontName[key].trim() && !fontAvailable(familyName(effective[key]))}
		<p class="mt-1.5 text-xs text-muted-foreground">
			{t('settings.themes.font_not_installed')}
		</p>
	{/if}
{/snippet}

{#snippet addFontButton()}
	<Button variant="outline" size="sm" class="shrink-0" onclick={pickFontFiles}>{t('settings.themes.add_font')}</Button>
{/snippet}

{#snippet fontFileList()}
	<div class="flex flex-col gap-1.5">
		{#each custom.fontFiles as path (path)}
			<div
				transition:slide={{ duration: 220, easing: cubicOut }}
				class="flex items-center gap-3 rounded-lg bg-secondary/60 py-1.5 pr-1.5 pl-3 text-sm"
			>
				<span class="min-w-0 flex-1 truncate" style="font-family:'{fileFamily(path)}'" title={path}>
					{fileFamily(path)}
				</span>
				<button
					type="button"
					onclick={() => removeFontFile(path)}
					aria-label={t('a11y.remove_font', { name: fileFamily(path) })}
					class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
				>
					<HugeiconsIcon icon={Icons.close} size={14} strokeWidth={2.15} />
				</button>
			</div>
		{/each}
	</div>
{/snippet}

<style>
	@keyframes preview-orb-drift-a {
		0% { transform: translate3d(0, 0, 0) scale(1); }
		100% { transform: translate3d(28px, 16px, 0) scale(1.14); }
	}
	@keyframes preview-orb-drift-b {
		0% { transform: translate3d(0, 0, 0) scale(1); }
		100% { transform: translate3d(-24px, -18px, 0) scale(1.1); }
	}
	.glass-orb-a {
		animation: preview-orb-drift-a 7s ease-in-out infinite alternate;
		will-change: transform;
	}
	.glass-orb-b {
		animation: preview-orb-drift-b 8.5s ease-in-out infinite alternate;
		will-change: transform;
	}
	@keyframes vinyl-mini-rotate {
		from { transform: rotate(0deg); }
		to { transform: rotate(360deg); }
	}
	.vinyl-preview-disc {
		animation: vinyl-mini-rotate 4.5s linear infinite;
		animation-play-state: paused;
	}
	.vinyl-preview-disc.is-spinning {
		animation-play-state: running;
	}
	@keyframes gpu-bar-breathe {
		0%, 100% { transform: scaleY(0.78); opacity: 0.78; }
		50% { transform: scaleY(1); opacity: 1; }
	}
	.gpu-bar {
		transform-origin: bottom center;
		animation: gpu-bar-breathe 1.8s ease-in-out infinite;
	}
	.gpu-bar-2 { animation-delay: 0.28s; }
	.gpu-bar-3 { animation-delay: 0.56s; }
	:global(:root[data-perf='low']) .glass-orb-a,
	:global(:root[data-perf='low']) .glass-orb-b,
	:global(:root[data-perf='low']) .vinyl-preview-disc,
	:global(:root[data-perf='low']) .gpu-bar,
	:global(:root[data-motion-pace='minimal']) .glass-orb-a,
	:global(:root[data-motion-pace='minimal']) .glass-orb-b,
	:global(:root[data-motion-pace='minimal']) .vinyl-preview-disc,
	:global(:root[data-motion-pace='minimal']) .gpu-bar {
		animation: none;
	}
	@media (prefers-reduced-motion: reduce) {
		:global(:root:not([data-perf='high'])) .glass-orb-a,
		:global(:root:not([data-perf='high'])) .glass-orb-b,
		:global(:root:not([data-perf='high'])) .vinyl-preview-disc,
		:global(:root:not([data-perf='high'])) .gpu-bar {
			animation: none;
		}
	}
</style>
