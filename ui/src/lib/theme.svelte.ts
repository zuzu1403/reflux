// The theme presets, selected from one picker and persisted to localStorage (a pure UI preference,
// no backend round-trip). Each is a full token set (background, card, sidebar, radius, …) for light
// AND dark, defined as a `.theme-<id>` class in layout.css and applied by toggling that class on
// <html>. 'default' is the exception: its tokens are the :root/.dark block itself, so `theme-default`
// is on <html> with no rule behind it.
//
// There used to be a second kind, five accent presets that only overrode --primary/--accent. The
// Primary Accent picker below does that with every colour instead of five, so they are gone (see
// LEGACY_ACCENTS for what happens to a stored one).
//
// On top of whichever preset is selected sits the *custom* layer (accent colour, background tint,
// roundness, fonts). It's inline styles too, applied after the preset, so it wins over the class
// and survives switching presets. Anything the user hasn't touched stays null and the preset shows
// through — the customization is a set of overrides, not a rival theme to maintain.

import { convertFileSrc } from '@tauri-apps/api/core';
import { logUi } from './errlog';
import { brightness, hexToHsv, hexToOklch, hsvToHex, isLight } from './color';
import { artworkAccent, toAccent, warmAccent } from './artcolor';
import {
	allowFontFile,
	getMatugenTheme,
	onMatugenThemeChanged,
	startMatugenWatcher,
	stopMatugenWatcher
} from './api';

export type ThemeId =
	| 'default'
	| 'obsidian'
	| 'pearl'
	| 'aurora'
	| 'solaris'
	| 'sakura'
	| 'crimson'
	| 'monochrome'
	| 'arctic'
	| 'dual-tone';

// `color` is just the picker swatch.
type Theme = { id: ThemeId; label: string; color: string; desc?: string };

export const THEMES: Theme[] = [
	{ id: 'default', label: 'Reflux Liquid', color: '#a855f7' },
	{ id: 'obsidian', label: 'Obsidian Velvet', color: '#8b5cf6' },
	{ id: 'pearl', label: 'Frosted Pearl', color: '#4f46e5' },
	{ id: 'aurora', label: 'Aurora Vinyl', color: '#10b981' },
	{ id: 'solaris', label: 'Solaris Amber', color: '#f59e0b' },
	{ id: 'sakura', label: 'Sakura Mist', color: '#ec4899' },
	{ id: 'crimson', label: 'Đỏ (Crimson)', color: '#b91c3a' },
	{ id: 'monochrome', label: 'Đen trắng thuần', color: '#171717' },
	{ id: 'arctic', label: 'Gam lạnh (Arctic)', color: '#0284c7' },
	{ id: 'dual-tone', label: 'Tự chọn 2 màu', color: '#6366f1' }
];

// A removed accent preset falls back to the default palette, carrying its colour over as a custom
// accent so someone who picked Blue stays blue. Rose was the default palette's own colour, so it
// carries nothing over. Hex, because that is what the custom accent layer stores.
const LEGACY_ACCENTS: Record<string, string | null> = {
	rose: null,
	blue: '#1a4eda',
	lime: '#85cc23',
	purple: '#9336ea',
	teal: '#54e9d2'
};

/** Font stacks bundled with the app (defined in layout.css). "System" needs no font file. */
export const FONTS: { label: string; value: string }[] = [
	{ label: 'NeuePower', value: "'NeuePower', 'Google Sans Variable', sans-serif" },
	{ label: 'Google Sans', value: "'Google Sans Variable', sans-serif" },
	{ label: 'SVN-Gilroy', value: "'SVN-Gilroy', 'Google Sans Variable', sans-serif" },
	{ label: 'Montserrat', value: "'Montserrat', 'Google Sans Variable', sans-serif" },
	{ label: 'Samsung Sharp Sans', value: "'Samsung Sharp Sans', 'Google Sans Variable', sans-serif" },
	{ label: 'iCiel Panton', value: "'iCiel Panton', 'Google Sans Variable', sans-serif" },
	{ label: 'System', value: 'ui-sans-serif, system-ui, sans-serif' }
];

const REMOVED_FONT_FAMILIES = new Set([
	'Oxanium Variable',
	'Oxanium',
	'IBM Plex Sans Variable',
	'IBM Plex Sans',
	'Outfit Variable',
	'Outfit',
	'DM Sans Variable',
	'DM Sans'
]);

function migrateStoredFont(stack: string, kind: 'fontSans' | 'fontHeading'): string {
	const primary = familyName(stack);
	if (REMOVED_FONT_FAMILIES.has(primary)) {
		return kind === 'fontHeading' ? FONTS[0].value : FONTS[1].value;
	}
	if (primary === 'Montserrat Variable') {
		return FONTS[3].value;
	}
	if (primary === 'NeuePower') {
		return FONTS[0].value;
	}
	return stack;
}

export const DUAL_TONE_DEFAULTS = {
	primary: '#6366f1',
	secondary: '#ec4899'
} as const;

/** The custom layer. `null` = untouched, so the selected preset decides. */
export type Custom = {
	accent: string | null; // hex
	dualPrimary: string; // hex for dual-tone custom theme
	dualSecondary: string; // hex for dual-tone custom theme
	hue: number | null; // 0–360, tints the default palette's neutrals
	radius: number | null; // rem
	fontSans: string | null; // a CSS font-family value
	fontHeading: string | null;
	// Font files the user loaded from disk, by absolute path. Not an override — a small library that
	// both font rows can then choose from, which is why `resetCustom` leaves it alone.
	fontFiles: string[];
};

const KEY = 'primary-theme';
const CUSTOM_KEY = 'custom-theme';
const APPEARANCE_KEY = 'appearance';
const PALETTE_CLASSES = [
	'theme-default',
	'theme-obsidian',
	'theme-pearl',
	'theme-aurora',
	'theme-solaris',
	'theme-sakura',
	'theme-crimson',
	'theme-monochrome',
	'theme-arctic',
	'theme-dual-tone',
	'theme-catppuccin',
	'theme-tokyonight',
	'theme-caffeine',
	'theme-neon',
	'theme-breeze',
	'theme-amoled',
	'theme-material'
];
/** Set on <html> while the artwork tint is live; the fill rules in layout.css hang off it. */
const TINT_CLASS = 'art-tint';
const MATUGEN_STYLE_ID = 'limusic-matugen';
const ACCENT_VARS = ['--primary', '--primary-foreground', '--accent', '--accent-foreground'];
const DUAL_TONE_VARS = [
	'--accent-secondary',
	'--accent-secondary-foreground',
	'--dual-primary',
	'--dual-secondary',
	'--dual-gradient-foreground',
	'--sidebar-primary',
	'--sidebar-primary-foreground',
	'--ring',
	'--sidebar-ring',
	'--light-bar-from',
	'--light-bar-to',
	'--light-bar-glow'
];
const M3_SEED_VARS = ['--m3-seed-h', '--m3-c'];
const CUSTOM_VARS = ['--hue', '--radius', '--font-sans', '--font-heading', '--font-display'];
// Same two neutrals the preset accent themes pick between.
const ON_DARK = 'oklch(0.985 0 0)';
const ON_LIGHT = 'oklch(0.205 0 0)';

/** Reactive current selection, so the picker reflects it. */
export const theme = $state<{ id: ThemeId }>({ id: 'default' });
export const custom = $state<Custom>({
	accent: null,
	dualPrimary: DUAL_TONE_DEFAULTS.primary,
	dualSecondary: DUAL_TONE_DEFAULTS.secondary,
	hue: null,
	radius: null,
	fontSans: null,
	fontHeading: null,
	fontFiles: []
});

/** Enhanced lyrics' tuning (#591), what each reset icon in its settings card puts back. */
export const LYRICS_DEFAULTS = {
	enhancedLyricsLineSync: false,
	lyricsAnim: 'bounce' as LyricsAnim,
	lyricsStyle: 'feather' as LyricsStyle,
	lyricsAnimStrength: 100,
	lyricsGlow: 50
};

/**
 * Looks the UI reads directly rather than through a CSS token. Same store and same reasoning as
 * the theme above (a pure UI preference, no backend round-trip), which also means a component can
 * read it during its first render instead of flashing the default while a command round-trips.
 */
export const appearance = $state({
	/** Blur the playing track's artwork behind the now-playing view. */
	artworkBackground: true,
	/** Blur the cover behind a playlist's header. Sharp, a square cover stretched to the page's
	 *  width is often too small for it and shows its pixels (#461). */
	blurPlaylistHeader: false,
	/** The "Now playing" pill a list floats over its rows while the playing one is off screen, in
	 *  the queue and on a playlist (#366). Off for whoever finds it in the way. */
	nowPlayingPill: true,
	/** The original now-playing view, before the redesign (title and album under the picture, a
	 *  lit backdrop, a full-height queue/lyrics column) became the default. A new key rather than
	 *  `stagePlayer` flipped: that one was saved as `false` for everyone, so a new default would
	 *  never have reached them. */
	classicPlayer: false,
	/** The new layout's line under the cover reads in its romanization instead of the original
	 *  script. Apart from the lyrics tab's Romanized switch: that one adds a reading under each line,
	 *  this one swaps a line that only has room for one. */
	coverLyricRomanized: false,
	/**
	 * The now-playing view carries queue and lyrics itself, as tabs, and the player bar's two
	 * buttons switch between them while it's open. Off, those buttons only ever open the floating
	 * side panels, which then sit over the now-playing view like they sit over a page (#62).
	 */
	tabbedPlayer: true,
	/** Start playing immediately into the expanded player panel rather than staying on page. */
	openPlayerOnPlay: true,
	/** Empty clicks on the compact bar toggle the now-playing panel. */
	emptyClickTogglesPlayer: true,
	/** User-configured display name shown in the Home time-of-day greeting. */
	displayName: '',
	/** Take the accent colour from the playing track's cover, crossfading on each change. */
	artworkAccent: false,
	/** Theater mode's second and third columns (#297). Sticky, like every view toggle. */
	theaterLyrics: true,
	theaterQueue: false,
	/** Derive the whole palette from Matugen. Off by default. */
	matugen: false,
	/** Theater mode: a small clock in a top corner, for a screen that hides the system clock. */
	theaterClock: false,
	theaterClockSide: 'right' as 'left' | 'right',
	theaterClockFormat: 'auto' as 'auto' | '12' | '24',
	/** Live frosted glass blur radius in px (4..40). */
	glassBlur: 20,
	/** Live frosted glass background opacity percentage (38..96). */
	glassOpacity: 72,
	/** Whether to display the time-of-day greeting at the top of Home. */
	showHomeGreeting: true,
	/** Global animation cadence ('smooth' | 'snappy' | 'minimal'). */
	motionPace: 'smooth' as MotionPace,
	/** Toggle vinyl disc rotation across players and vinyl folder cards. */
	vinylSpin: true,
	/** Legacy flag kept in sync with resolved performanceTier !== 'high'. */
	gpuSaver: false,
	/** Adaptive 4-tier graphics/effect performance mode ('auto' | 'high' | 'balanced' | 'low'). */
	performanceMode: 'auto' as PerformanceMode,
	/** Preferred audio output device id ('auto' = system default). */
	audioDevice: 'auto',
	/** Cap startup volume to a safe ceiling when launching Reflux. */
	safeStartupVolume: false,
	safeStartupVolumeMax: 65,
	/** Automatic cache ceiling in MB (0 = unlimited). */
	cacheLimitMb: 0 as CacheLimitMb,
	/** Lyrics display customization across Sidebar, Large & Cinema views. */
	lyricsFontSize: 'md' as LyricsFontSize,
	lyricsAlign: 'center' as LyricsAlign,
	lyricsDimInactive: true,
	lyricsSubline: true,
	lyricsEffect: 'liquid-karaoke' as LyricsEffect,
	enhancedLyrics: false,
	...LYRICS_DEFAULTS
});

export type MotionPace = 'smooth' | 'snappy' | 'minimal';
export const MOTION_PACES: MotionPace[] = ['smooth', 'snappy', 'minimal'];
export type PerformanceMode = 'auto' | 'high' | 'balanced' | 'low';
export type ResolvedPerfTier = 'high' | 'balanced' | 'low';
export const PERFORMANCE_MODES: readonly PerformanceMode[] = ['auto', 'high', 'balanced', 'low'];

export function detectHardwarePerfTier(): ResolvedPerfTier {
	if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high';
	try {
		if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'low';
	} catch {
		// ignore matchMedia error
	}
	const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
	const mem = (navigator as { deviceMemory?: number }).deviceMemory;
	const lowMem = typeof mem === 'number' && mem > 0 && mem <= 4;
	const midMem = typeof mem === 'number' && mem > 0 && mem <= 8;
	if (cores <= 2 || lowMem || (cores <= 4 && lowMem)) return 'low';
	if (cores <= 4 || midMem) return 'balanced';
	return 'high';
}

export function resolvePerformanceTier(mode: PerformanceMode = appearance.performanceMode): ResolvedPerfTier {
	if (mode === 'high' || mode === 'balanced' || mode === 'low') return mode;
	return detectHardwarePerfTier();
}

export type CacheLimitMb = 250 | 500 | 1024 | 0;
export const CACHE_LIMIT_OPTIONS: CacheLimitMb[] = [250, 500, 1024, 0];

export type LyricsFontSize = 'sm' | 'md' | 'lg';
export type LyricsAlign = 'left' | 'center';
export const LYRICS_FONT_SIZES: LyricsFontSize[] = ['sm', 'md', 'lg'];
export const LYRICS_ALIGNS: LyricsAlign[] = ['left', 'center'];

export type LyricsEffect = 'liquid-karaoke' | 'soft-focus' | 'spotlight' | 'clean-fade';
export const LYRICS_EFFECTS: LyricsEffect[] = [
	'liquid-karaoke',
	'soft-focus',
	'spotlight',
	'clean-fade'
];
export type LyricsAnim = 'bounce' | 'float' | 'wave' | 'pop' | 'slide' | 'none';
export type LyricsStyle = 'feather' | 'accent' | 'crisp' | 'word';
export const LYRICS_ANIMS: LyricsAnim[] = ['bounce', 'float', 'wave', 'pop', 'slide', 'none'];
export const LYRICS_STYLES: LyricsStyle[] = ['feather', 'accent', 'crisp', 'word'];

export function applyGlassVars(): void {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;
	const blur = Math.min(40, Math.max(4, Math.round(appearance.glassBlur ?? 20)));
	const op = Math.min(96, Math.max(38, Math.round(appearance.glassOpacity ?? 72)));
	const strength = Math.min(200, Math.max(0, Math.round(appearance.lyricsAnimStrength ?? 100)));
	const glow = Math.min(100, Math.max(0, Math.round(appearance.lyricsGlow ?? 50)));
	const pace = MOTION_PACES.includes(appearance.motionPace) ? appearance.motionPace : 'smooth';
	const perf = resolvePerformanceTier(appearance.performanceMode);
	root.style.setProperty('--glass-blur', `${blur}px`);
	root.style.setProperty('--glass-opacity', (op / 100).toFixed(2));
	root.style.setProperty('--lyrics-anim-strength', (strength / 100).toFixed(2));
	root.style.setProperty('--lyrics-glow', (glow / 100).toFixed(2));
	root.style.setProperty('--motion-scale', pace === 'minimal' ? '0' : pace === 'snappy' ? '0.58' : '1');
	root.dataset.lyricsAnim = appearance.lyricsAnim;
	root.dataset.motionPace = pace;
	root.dataset.vinylSpin = appearance.vinylSpin !== false ? 'true' : 'false';
	root.dataset.perf = perf;
	root.dataset.gpuSaver = perf === 'high' ? 'false' : 'true';
	if (pace === 'minimal') root.dataset.reduceMotion = 'true';
	else delete root.dataset.reduceMotion;
}

let appearanceSaveTimer: ReturnType<typeof setTimeout> | undefined;
let appearanceDirty = false;

function flushAppearance(): void {
	if (!appearanceDirty || typeof localStorage === 'undefined') return;
	appearanceDirty = false;
	clearTimeout(appearanceSaveTimer);
	appearanceSaveTimer = undefined;
	try {
		localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
	} catch {
		// ignore quota errors
	}
}

if (typeof window !== 'undefined') {
	window.addEventListener('pagehide', flushAppearance);
	window.addEventListener('beforeunload', flushAppearance);
}

export function setAppearance(patch: Partial<typeof appearance>): void {
	Object.assign(appearance, patch);
	if (patch.performanceMode !== undefined && patch.gpuSaver === undefined) {
		appearance.gpuSaver = resolvePerformanceTier(patch.performanceMode) !== 'high';
	} else if (patch.gpuSaver !== undefined && patch.performanceMode === undefined) {
		appearance.performanceMode = patch.gpuSaver ? 'balanced' : 'high';
	}
	applyGlassVars();
	appearanceDirty = true;
	clearTimeout(appearanceSaveTimer);
	appearanceSaveTimer = setTimeout(flushAppearance, 250);
}

/**
 * What the tokens resolve to *after* the preset and the overrides are applied. The controls read
 * this so their starting position is wherever the current theme actually sits, instead of a
 * hardcoded default that goes stale the moment a preset moves it.
 */
export const effective = $state({
	hue: 326,
	radius: 0.45,
	accent: '#000000',
	fontSans: '',
	fontHeading: ''
});

/**
 * oklch/oklab/rgb/anything CSS -> hex. Painted and read back rather than taken from `fillStyle`,
 * which WebKitGTK hands straight back in whatever space it was given: reading the string only ever
 * worked for the hex accents, so every palette theme's picker opened on black. It matters more now
 * that `--primary` is a registered property (layout.css) and therefore computes to `oklab()` even
 * when it was written as a hex. '#000000' if the colour won't parse, same as before.
 */
let scratch: CanvasRenderingContext2D | null | undefined;
function toHex(color: string): string {
	// One scratch canvas, reused. A fresh 2D context per call is a native allocation the JS heap
	// measurement cannot see, and this runs on most track changes (via `applyArtworkAccent`).
	if (scratch === undefined) {
		const c = document.createElement('canvas');
		c.width = c.height = 1;
		scratch = c.getContext('2d', { willReadFrequently: true });
	}
	const ctx = scratch;
	if (!ctx) return '#000000';
	ctx.fillStyle = '#000000'; // stays, if the engine can't parse what comes next
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, 1, 1);
	const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
	return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

/**
 * Re-read the tokens. Called after every apply, and by the settings modal on open: toggling
 * light/dark doesn't route through here, and a palette's --primary differs between the two.
 */
export function readBack(): void {
	const cs = getComputedStyle(document.documentElement);
	const g = (n: string) => cs.getPropertyValue(n).trim();
	effective.hue = parseFloat(g('--hue')) || 0;
	effective.radius = parseFloat(g('--radius')) || 0;
	effective.accent = toHex(g('--primary'));
	effective.fontSans = g('--font-sans');
	effective.fontHeading = g('--font-heading');
}

/** Text colour for an accent fill. Also used by `ThemeMock`, which mirrors `apply` on a leaf. */
export const onAccent = (color: string) => (isLight(color) ? ON_LIGHT : ON_DARK);

/** Text colour over a blended 2-colour gradient button/fill. */
export const onDualAccent = (primary: string, secondary: string) =>
	(brightness(primary) + brightness(secondary)) / 2 > 0.58 ? ON_LIGHT : ON_DARK;

/** Normalize a valid CSS hex string (#rgb or #rrggbb) to lowercase #rrggbb, or null if invalid. */
export function normalizeHex(raw: string): string | null {
	const hsv = hexToHsv(raw);
	return hsv ? hsvToHex(hsv) : null;
}

export function m3Seed(color: string | null): { h: string; c: string } | null {
	const ok = color ? hexToOklch(color) : null;
	if (!ok) return null;
	return {
		h: ok.h.toFixed(1),
		c: Math.min(1.35, Math.max(0.15, ok.c / 0.1305)).toFixed(3)
	};
}

/** Write the accent quartet as inline vars on <html>, foreground picked for legibility on it. */
function setAccentVars(color: string): void {
	const root = document.documentElement;
	const fg = onAccent(color);
	root.style.setProperty('--primary', color);
	root.style.setProperty('--primary-foreground', fg);
	root.style.setProperty('--accent', color);
	root.style.setProperty('--accent-foreground', fg);
}

/** Apply primary & secondary dual-tone colors plus auto-contrast foregrounds and gradient bars. */
function setDualToneVars(primary: string, secondary: string): void {
	const root = document.documentElement;
	const pFg = onAccent(primary);
	const sFg = onAccent(secondary);
	const gFg = onDualAccent(primary, secondary);
	root.style.setProperty('--primary', primary);
	root.style.setProperty('--primary-foreground', pFg);
	root.style.setProperty('--accent', primary);
	root.style.setProperty('--accent-foreground', pFg);
	root.style.setProperty('--accent-secondary', secondary);
	root.style.setProperty('--accent-secondary-foreground', sFg);
	root.style.setProperty('--dual-primary', primary);
	root.style.setProperty('--dual-secondary', secondary);
	root.style.setProperty('--dual-gradient-foreground', gFg);
	root.style.setProperty('--sidebar-primary', primary);
	root.style.setProperty('--sidebar-primary-foreground', pFg);
	root.style.setProperty('--ring', `color-mix(in oklab, ${primary} 42%, transparent)`);
	root.style.setProperty('--sidebar-ring', `color-mix(in oklab, ${primary} 42%, transparent)`);
	root.style.setProperty('--light-bar-from', primary);
	root.style.setProperty('--light-bar-to', secondary);
	root.style.setProperty(
		'--light-bar-glow',
		`color-mix(in oklab, ${primary} 48%, ${secondary} 20%)`
	);
	const ok = hexToOklch(primary);
	if (ok) {
		root.style.setProperty('--hue', ok.h.toFixed(1));
		root.style.setProperty('--art-h', ok.h.toFixed(1));
	}
}

function apply(): void {
	const t = THEMES.find((x) => x.id === theme.id) ?? THEMES[0];
	const root = document.documentElement;
	// Reset first, so switching palettes (or clearing a custom override) never leaves the previous
	// choice's inline vars or class behind.
	[...ACCENT_VARS, ...M3_SEED_VARS, ...CUSTOM_VARS, ...DUAL_TONE_VARS, '--art-h'].forEach((v) =>
		root.style.removeProperty(v)
	);
	root.classList.remove(...PALETTE_CLASSES, TINT_CLASS);
	root.classList.add(`theme-${t.id}`);

	// The Matugen palette brings its own accent (its stylesheet sets it), so the custom one steps aside.
	if (t.id === 'dual-tone' && !appearance.matugen) {
		setDualToneVars(custom.dualPrimary, custom.dualSecondary);
	} else if (custom.accent && !appearance.matugen) {
		setAccentVars(custom.accent);
	}
	// Last, so the artwork wins while it's on and the user's own theme is back the moment it isn't.
	if (art) setArtVars(art);
	if (custom.hue !== null) {
		root.style.setProperty('--hue', String(custom.hue));
	}
	if (custom.radius !== null) root.style.setProperty('--radius', `${custom.radius}rem`);
	if (custom.fontSans) root.style.setProperty('--font-sans', custom.fontSans);
	if (custom.fontHeading) {
		root.style.setProperty('--font-heading', custom.fontHeading);
		root.style.setProperty('--font-display', custom.fontHeading);
	}
	applyGlassVars();

	readBack();
}

export function applyTheme(id: ThemeId): void {
	theme.id = THEMES.some((t) => t.id === id) ? id : THEMES[0].id;
	// Clear custom color/hue overrides when picking a preset so the preset palette applies immediately.
	custom.accent = null;
	custom.hue = null;
	persist();
	apply();
	localStorage.setItem(KEY, theme.id);
}

const persist = () => localStorage.setItem(CUSTOM_KEY, JSON.stringify(custom));

let dualSaveTimer: ReturnType<typeof setTimeout> | undefined;

/** Update custom dual-tone colors live and persist (debounced when dragging with `save = false`). */
export function setDualTone(
	patch: { primary?: string; secondary?: string },
	save = true
): void {
	let changed = false;
	if (patch.primary !== undefined) {
		const norm = normalizeHex(patch.primary);
		if (norm) {
			custom.dualPrimary = norm;
			changed = true;
		}
	}
	if (patch.secondary !== undefined) {
		const norm = normalizeHex(patch.secondary);
		if (norm) {
			custom.dualSecondary = norm;
			changed = true;
		}
	}
	if (!changed) return;
	custom.accent = null;
	apply();
	clearTimeout(dualSaveTimer);
	if (save) {
		persist();
	} else {
		dualSaveTimer = setTimeout(persist, 150);
	}
}

export function resetDualTone(): void {
	clearTimeout(dualSaveTimer);
	custom.dualPrimary = DUAL_TONE_DEFAULTS.primary;
	custom.dualSecondary = DUAL_TONE_DEFAULTS.secondary;
	custom.accent = null;
	apply();
	persist();
}

export function isDefaultDualTone(): boolean {
	return (
		custom.dualPrimary.toLowerCase() === DUAL_TONE_DEFAULTS.primary &&
		custom.dualSecondary.toLowerCase() === DUAL_TONE_DEFAULTS.secondary
	);
}

export function setCustom(patch: Partial<Custom>): void {
	Object.assign(custom, patch);
	apply();
	persist();
}

/** Drops the overrides. Loaded font *files* stay: they're assets, not a setting. */
export function resetCustom(): void {
	setCustom({ accent: null, hue: null, radius: null, fontSans: null, fontHeading: null });
}

/** True when nothing is overridden, so the UI can disable the reset. */
export function isDefaultCustom(): boolean {
	return !custom.accent && custom.hue === null && custom.radius === null && !custom.fontSans && !custom.fontHeading;
}

// --- Font files loaded from disk -------------------------------------------------------------
// Each file becomes an @font-face keyed on its filename, so it shows up in both font dropdowns
// like a bundled family. Only the path is stored: re-reading the file each launch keeps a 4 MB
// variable font out of localStorage, at the cost of the entry going dead if the file moves.

const FONT_STYLE_ID = 'custom-font-files';

/** Family name for a loaded file: its base name, minus extension and anything CSS-unsafe. */
export function fileFamily(path: string): string {
	const base = path.split(/[\\/]/).pop() ?? path;
	// ponytail: two files with the same name collide on one family — last one registered wins.
	return base.replace(/\.[^.]+$/, '').replace(/[^\w \-]/g, '').trim() || 'Custom font';
}

/** Loaded files as font-dropdown entries, so they sit alongside the bundled ones. */
export function fileFonts(): { label: string; value: string }[] {
	return custom.fontFiles.map((p) => ({
		label: fileFamily(p),
		value: `'${fileFamily(p)}', sans-serif`
	}));
}

/** Drop a path from the library, and clear any font row still pointing at its family. */
function forget(path: string): void {
	custom.fontFiles = custom.fontFiles.filter((p) => p !== path);
	const gone = `'${fileFamily(path)}', sans-serif`;
	if (custom.fontSans === gone) custom.fontSans = null;
	if (custom.fontHeading === gone) custom.fontHeading = null;
}

/**
 * (Re)build the `@font-face` rules, and forget any file that has since been deleted or moved —
 * the grant is what tells us, since it checks the file exists. Without the pruning, a font that is
 * no longer on disk keeps its dropdown entry and its row keeps *claiming* to use it while the app
 * silently renders the fallback. Runs at startup and whenever the settings modal opens.
 */
export async function registerFontFiles(): Promise<void> {
	const rules: string[] = [];
	const missing: string[] = [];
	for (const path of custom.fontFiles) {
		try {
			// Grant the URL before the rule exists: a font that 403s once is never retried.
			await allowFontFile(path);
		} catch {
			missing.push(path);
			continue;
		}
		rules.push(
			`@font-face { font-family: '${fileFamily(path)}'; src: url('${convertFileSrc(path)}'); }`
		);
	}
	if (missing.length) {
		missing.forEach(forget);
		persist();
		apply(); // a row that pointed at a missing font falls back to the preset's, visibly
	}
	let el = document.getElementById(FONT_STYLE_ID);
	if (!el) {
		el = document.createElement('style');
		el.id = FONT_STYLE_ID;
		document.head.append(el);
	}
	el.textContent = rules.join('\n');
}

/** Load a font file the user picked. Throws (for the caller to report) if it can't be granted. */
export async function addFontFile(path: string): Promise<string> {
	await allowFontFile(path);
	if (!custom.fontFiles.includes(path)) custom.fontFiles.push(path);
	persist();
	await registerFontFiles();
	return fileFamily(path);
}

export function removeFontFile(path: string): void {
	forget(path);
	persist();
	apply();
	registerFontFiles();
}

/** First family in a font stack, unquoted — what the UI shows and matches on. */
export function familyName(stack: string): string {
	return (stack.split(',')[0] ?? '').replace(/["']/g, '').trim();
}

/**
 * Is this font family installed? Renders a string in it and compares the width against a fallback.
 * ponytail: a custom font that happens to measure exactly like monospace reads as missing. It's a
 * hint next to the input, not a gate — the font is applied either way.
 */
export function fontAvailable(name: string): boolean {
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx || !name.trim()) return true;
	const probe = 'mmmmmmmmmmlli';
	ctx.font = '72px monospace';
	const base = ctx.measureText(probe).width;
	ctx.font = `72px "${name}", monospace`;
	return ctx.measureText(probe).width !== base;
}

// --- Artwork colours --------------------------------------------------------------------------
// The playing cover's colour, layered on top of the preset and the custom accent, so switching it
// off puts the user's own theme straight back. Not persisted: it's derived from whatever is
// playing, and the next track overwrites it.
//
// Two things come out of one colour: the accent quartet (inline vars, as everywhere else) and
// --art-h, the hue the fill rules in layout.css are derived from.
//
// Only fills are tinted. Tinting text and borders too is what made the app unusable after a night
// of playback (#217): a root custom property invalidates every element that inherits it, and
// repainting every text run in a new colour cost ~20 MB per track change that WebKitGTK never gave
// back. Measurements are in the `--- Artwork tint ---` comment in layout.css.
//
// The accent changes in one step. It used to crossfade (first a requestAnimationFrame loop, then a
// CSS transition over @property-registered vars), and both spent whole-document restyles on a
// decoration: see the comment where those registrations used to be in layout.css.

let art: { h: number; hex: string } | null = null;
let wanted = '';
// Light or dark, as mode-watcher reports it. Not read off the `.dark` class: mode-watcher flips that
// a frame after `mode.current` changes, so a re-band on the toggle read the old mode and gave light
// mode the dark accent and dark mode the light one until the next track.
let darkMode = false;

// The window can be closed to the tray with playback carrying on, and WebKitGTK does not tell the
// page (`document.visibilityState` stays "visible"), so Rust does: `ui-visible`, from tray.rs.
// Restyling the document for a window nobody can see is not just wasted work: the web process
// holds on to every one of those restyles until the window is mapped again, so a night in the tray
// grows unbounded and then hands it all back the moment the user opens the app.
export const appVisibility = $state({
	visible: true,
	windowVisible: true,
	docVisible: typeof document === 'undefined' ? true : !document.hidden
});
let restyleWanted = false;

function syncVisibilityState(): void {
	const next = appVisibility.windowVisible && appVisibility.docVisible;
	appVisibility.visible = next;
	if (typeof document !== 'undefined') {
		document.documentElement.dataset.hibernated = next ? 'false' : 'true';
	}
	if (next && restyleWanted) {
		restyleWanted = false;
		apply();
	}
}

/** Skip the artwork restyle while the window is hidden; run the last one when it comes back. */
function restyle(): void {
	if (!appVisibility.visible) {
		restyleWanted = true;
		return;
	}
	apply();
}

export function setUiVisible(visible: boolean): void {
	appVisibility.windowVisible = visible;
	syncVisibilityState();
}

export function initVisibilityHibernation(): () => void {
	if (typeof document === 'undefined') return () => {};
	const onVis = () => {
		appVisibility.docVisible = !document.hidden;
		syncVisibilityState();
	};
	onVis();
	document.addEventListener('visibilitychange', onVis);

	let mq: MediaQueryList | undefined;
	const onReducedMotion = () => {
		if (appearance.performanceMode === 'auto') applyGlassVars();
	};
	try {
		mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
		mq?.addEventListener?.('change', onReducedMotion);
	} catch {
		// ignore matchMedia error
	}

	return () => {
		document.removeEventListener('visibilitychange', onVis);
		mq?.removeEventListener?.('change', onReducedMotion);
	};
}

/**
 * Push the current artwork colour into the accent vars and the tint hue. The cover's colour is
 * stored raw and banded here, so the light/dark decision is re-made on every apply instead of being
 * frozen into the cache at decode time (#137).
 */
function setArtVars(c: { h: number; hex: string }): void {
	setAccentVars(toAccent(c.hex, darkMode));
	document.documentElement.style.setProperty('--art-h', c.h.toFixed(1));
	document.documentElement.classList.add(TINT_CLASS);
}

/**
 * Point the theme at a cover URL. `null`/undefined (setting off, nothing playing) drops the layer
 * immediately. An unreadable or colourless cover drops it too once decoded: keeping the last
 * track's colour paints this one in a cover it doesn't have (#522).
 */
export function applyArtworkAccent(url: string | undefined | null): void {
	wanted = url ?? '';
	if (!url) {
		if (art) {
			art = null;
			restyle();
		}
		return;
	}
	artworkAccent(url).then((hex) => {
		if (wanted !== url) return; // a faster track change already won
		const hsv = hex ? hexToHsv(hex) : null;
		const next = hsv ? { h: hsv.h, hex: hex! } : null;
		if (art?.hex === next?.hex) return; // same colour (a repeat, the queue moved), or theme already
		art = next;
		restyle(); // through the normal path, so `effective` and the pickers agree
	});
}

/** Re-band the artwork accent after a light/dark flip. No restyle when the setting is off. */
export function refreshArtworkAccent(dark: boolean): void {
	darkMode = dark;
	if (art) restyle();
}

/** Decode a cover the user is about to hear, so its colour is ready the instant the track flips. */
export function prewarmArtworkAccent(url: string | undefined | null): void {
	if (url) warmAccent(url);
}

function applyMatugenTheme(css: string | null): void {
	let style = document.getElementById(MATUGEN_STYLE_ID) as HTMLStyleElement | null;
	if (!css) {
		style?.remove();
		document.documentElement.classList.remove('matugen-theme');
		apply();
		return;
	}
	if (!style) {
		style = document.createElement('style');
		style.id = MATUGEN_STYLE_ID;
		document.head.prepend(style);
	}
	style.textContent = css;
	document.documentElement.classList.add('matugen-theme');
	apply();
}

let matugenUnlisten: (() => void) | null = null;
let matugenQueue = Promise.resolve();

/** Start or stop following the Matugen file to match the switch. Queued, so a fast off/on can't interleave. */
export function syncMatugen(): Promise<void> {
	matugenQueue = matugenQueue
		.then(async () => {
			if (appearance.matugen && !matugenUnlisten) {
				matugenUnlisten = await onMatugenThemeChanged(applyMatugenTheme);
				await startMatugenWatcher();
				applyMatugenTheme(await getMatugenTheme());
			} else if (!appearance.matugen && matugenUnlisten) {
				matugenUnlisten();
				matugenUnlisten = null;
				await stopMatugenWatcher();
				applyMatugenTheme(null);
			}
		})
		.catch((e) => logUi('error', `Matugen: ${String(e)}`));
	return matugenQueue;
}

/** Apply the stored theme + customization on startup (defaults to the default palette, no overrides). */
export function initTheme(): void {
	const stored = localStorage.getItem(KEY);
	theme.id = THEMES.some((t) => t.id === stored) ? (stored as ThemeId) : 'default';
	try {
		const saved = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '{}');
		// Only keys we know about, only the shape we expect: a hand-edited or older localStorage
		// entry must not be able to write arbitrary properties into the inline style.
		if (typeof saved?.accent === 'string') custom.accent = saved.accent;
		let migratedFont = false;
		for (const k of ['fontSans', 'fontHeading'] as const) {
			if (typeof saved?.[k] === 'string') {
				const migrated = migrateStoredFont(saved[k], k);
				custom[k] = migrated;
				if (migrated !== saved[k]) migratedFont = true;
			}
		}
		if (migratedFont) {
			try {
				localStorage.setItem(
					CUSTOM_KEY,
					JSON.stringify({ ...saved, fontSans: custom.fontSans, fontHeading: custom.fontHeading })
				);
			} catch {
				// ignore storage quota failure during migration
			}
		}
		if (typeof saved?.dualPrimary === 'string') {
			const norm = normalizeHex(saved.dualPrimary);
			if (norm) custom.dualPrimary = norm;
		}
		if (typeof saved?.dualSecondary === 'string') {
			const norm = normalizeHex(saved.dualSecondary);
			if (norm) custom.dualSecondary = norm;
		}
		for (const k of ['hue', 'radius'] as const) {
			if (typeof saved?.[k] === 'number') custom[k] = saved[k];
		}
		if (Array.isArray(saved?.fontFiles)) {
			custom.fontFiles = saved.fontFiles.filter((p: unknown) => typeof p === 'string');
		}
	} catch {
		// unparseable — start clean
	}
	if (stored && stored in LEGACY_ACCENTS) {
		const hex = LEGACY_ACCENTS[stored];
		if (hex && !custom.accent) {
			custom.accent = hex;
			persist();
		}
		localStorage.setItem(KEY, theme.id); // migrated once, not on every launch
	}
	try {
		const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}');
		for (const k of [
			'artworkBackground',
			'blurPlaylistHeader',
			'nowPlayingPill',
			'classicPlayer',
			'coverLyricRomanized',
			'tabbedPlayer',
			'openPlayerOnPlay',
			'emptyClickTogglesPlayer',
			'artworkAccent',
			'theaterLyrics',
			'theaterQueue',
			'matugen',
			'theaterClock',
			'enhancedLyrics',
			'enhancedLyricsLineSync',
			'lyricsDimInactive',
			'lyricsSubline',
			'showHomeGreeting',
			'vinylSpin',
			'gpuSaver',
			'safeStartupVolume'
		] as const) {
			if (typeof saved?.[k] === 'boolean') appearance[k] = saved[k];
		}
		// Not booleans, so they are not in the list above: one value each, checked on its own.
		if (typeof saved?.displayName === 'string') {
			appearance.displayName = saved.displayName.slice(0, 32);
		}
		if (MOTION_PACES.includes(saved?.motionPace)) {
			appearance.motionPace = saved.motionPace;
		}
		if (PERFORMANCE_MODES.includes(saved?.performanceMode)) {
			appearance.performanceMode = saved.performanceMode;
			appearance.gpuSaver = resolvePerformanceTier(saved.performanceMode) !== 'high';
		} else if (saved?.gpuSaver === true) {
			appearance.performanceMode = 'balanced';
		} else {
			appearance.gpuSaver = resolvePerformanceTier('auto') !== 'high';
		}
		if (typeof saved?.audioDevice === 'string' && saved.audioDevice.trim()) {
			appearance.audioDevice = saved.audioDevice;
		}
		if (typeof saved?.safeStartupVolumeMax === 'number' && Number.isFinite(saved.safeStartupVolumeMax)) {
			appearance.safeStartupVolumeMax = Math.min(95, Math.max(15, Math.round(saved.safeStartupVolumeMax)));
		}
		if (CACHE_LIMIT_OPTIONS.includes(saved?.cacheLimitMb)) {
			appearance.cacheLimitMb = saved.cacheLimitMb;
		}
		if (typeof saved?.glassBlur === 'number' && Number.isFinite(saved.glassBlur)) {
			appearance.glassBlur = Math.min(40, Math.max(4, Math.round(saved.glassBlur)));
		}
		if (typeof saved?.glassOpacity === 'number' && Number.isFinite(saved.glassOpacity)) {
			appearance.glassOpacity = Math.min(96, Math.max(38, Math.round(saved.glassOpacity)));
		}
		if (LYRICS_FONT_SIZES.includes(saved?.lyricsFontSize)) {
			appearance.lyricsFontSize = saved.lyricsFontSize;
		}
		if (LYRICS_ALIGNS.includes(saved?.lyricsAlign)) {
			appearance.lyricsAlign = saved.lyricsAlign;
		}
		if (saved?.theaterClockSide === 'left' || saved?.theaterClockSide === 'right')
			appearance.theaterClockSide = saved.theaterClockSide;
		if (['auto', '12', '24'].includes(saved?.theaterClockFormat))
			appearance.theaterClockFormat = saved.theaterClockFormat;
		if (LYRICS_EFFECTS.includes(saved?.lyricsEffect)) appearance.lyricsEffect = saved.lyricsEffect;
		if (LYRICS_ANIMS.includes(saved?.lyricsAnim)) appearance.lyricsAnim = saved.lyricsAnim;
		if (LYRICS_STYLES.includes(saved?.lyricsStyle)) appearance.lyricsStyle = saved.lyricsStyle;
		if (typeof saved?.lyricsAnimStrength === 'number') {
			appearance.lyricsAnimStrength = Math.min(200, Math.max(0, saved.lyricsAnimStrength));
		}
		if (typeof saved?.lyricsGlow === 'number') {
			appearance.lyricsGlow = Math.min(100, Math.max(0, saved.lyricsGlow));
		}
	} catch {
		// unparseable — keep the defaults
	}
	apply();
	if (appearance.matugen) syncMatugen();
	// Async (each file needs its URL granted first), so the app paints in the fallback font for a
	// frame or two before a loaded font swaps in.
	if (custom.fontFiles.length) registerFontFiles();
}

/** Restore theme, custom overrides, and appearance from an imported backup JSON object. */
export function restoreThemeFromBackup(data: {
	themeId?: unknown;
	custom?: unknown;
	appearance?: unknown;
}): void {
	if (typeof data.themeId === 'string' && THEMES.some((t) => t.id === data.themeId)) {
		localStorage.setItem(KEY, data.themeId);
	}
	if (data.custom && typeof data.custom === 'object') {
		localStorage.setItem(CUSTOM_KEY, JSON.stringify(data.custom));
	}
	if (data.appearance && typeof data.appearance === 'object') {
		localStorage.setItem(APPEARANCE_KEY, JSON.stringify(data.appearance));
	}
	initTheme();
}
