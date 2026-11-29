<script lang="ts">
	// Unified Audio Effects & 10-Band Equalizer + Vocal Cut panel, opened from the Sliders button
	// right beside the Heart icon on the player.
	import { tick, untrack } from 'svelte';
	import { RadioGroup } from 'bits-ui';
	import { liquidMorph } from '$lib/transitions';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import {
		ArrowDown01Icon,
		ArrowTurnBackwardIcon,
		ArrowUp01Icon,
		Bookmark02Icon,
		BookmarkAdd02Icon,
		Cancel01Icon,
		GuitarIcon,
		Moon02Icon,
		MusicNote01Icon,
		PreferenceVerticalIcon,
		SparklesIcon,
		TheaterIcon
	} from '@hugeicons/core-free-icons';
	import { Icons } from '$lib/icons';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Switch } from '$lib/components/ui/switch';
	import { Slider } from '$lib/components/ui/slider';
	import * as Dialog from '$lib/components/ui/dialog';
	import { DEFAULT_EQUALIZER, EQ_FREQS, EQ_PRESETS, type Reverb } from '$lib/api';
	import { inRoom } from '$lib/lt.svelte';
	import { playback, setTempoPitch, updateEqualizer } from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';
	import {
		BUILTIN_PRESETS,
		EFFECT_PRESETS_KEY,
		ORIGINAL,
		PRESET_NAME_MAX,
		ROOMS,
		ROOM_DECAYS,
		presetSettings,
		readEffectPresets,
		sameEffects,
		sameSound,
		withRoom,
		type BuiltinId,
		type EffectPreset,
		type EffectSettings
	} from '$lib/effect-presets';

	let { open = $bindable(false) }: { open: boolean } = $props();

	let activeSection = $state<'eq' | 'effects'>('eq');
	let tabDir = $state<1 | -1>(1);
	let bodyEl = $state<HTMLDivElement | null>(null);

	function switchSection(next: 'eq' | 'effects') {
		if (next === activeSection) return;
		tabDir = next === 'effects' ? 1 : -1;
		activeSection = next;
		if (bodyEl) bodyEl.scrollTop = 0;
	}

	const FREQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'] as const;

	const eq = $derived(playback.equalizer);
	const eqIsDefault = $derived(
		!eq.enabled && !eq.vocalCut && eq.bands.every((b) => Math.abs(b) < 0.05)
	);

	const activeEqPresetId = $derived.by(() => {
		if (!eq.enabled && eq.bands.every((b) => Math.abs(b) < 0.05)) return 'flat';
		for (const p of EQ_PRESETS) {
			if (p.bands.every((val, i) => Math.abs((eq.bands[i] ?? 0) - val) < 0.15)) {
				return p.id;
			}
		}
		return null;
	});

	function selectEqPreset(id: string) {
		const found = EQ_PRESETS.find((p) => p.id === id);
		if (!found) return;
		const isFlat = id === 'flat';
		updateEqualizer(
			{
				enabled: isFlat ? false : true,
				bands: [...found.bands]
			},
			true
		);
	}

	function setBandGain(index: number, rawDb: number, immediate = false) {
		const clamped = Math.max(-12, Math.min(12, Math.round(rawDb * 2) / 2));
		const nextBands = [...(eq.bands.length === 10 ? eq.bands : DEFAULT_EQUALIZER.bands)];
		nextBands[index] = clamped;
		const anyNonZero = nextBands.some((g) => Math.abs(g) >= 0.05);
		updateEqualizer(
			{
				enabled: anyNonZero ? true : eq.enabled,
				bands: nextBands
			},
			immediate
		);
	}

	function startVerticalFaderDrag(e: PointerEvent, idx: number) {
		const track = e.currentTarget as HTMLElement;
		track.setPointerCapture(e.pointerId);
		const updateFromPointer = (ev: PointerEvent, done: boolean) => {
			const rect = track.getBoundingClientRect();
			const ratio = 1 - Math.max(0, Math.min(1, (ev.clientY - rect.top) / Math.max(1, rect.height)));
			const db = -12 + ratio * 24;
			setBandGain(idx, db, done);
		};
		updateFromPointer(e, false);
		const onMove = (ev: PointerEvent) => updateFromPointer(ev, false);
		const onUp = (ev: PointerEvent) => {
			updateFromPointer(ev, true);
			track.removeEventListener('pointermove', onMove);
			track.removeEventListener('pointerup', onUp);
			track.removeEventListener('pointercancel', onUp);
		};
		track.addEventListener('pointermove', onMove);
		track.addEventListener('pointerup', onUp);
		track.addEventListener('pointercancel', onUp);
	}

	function formatDb(val: number): string {
		const r = Math.round(val * 10) / 10;
		if (Math.abs(r) < 0.05) return '0';
		return r > 0 ? `+${r}` : `${r}`;
	}

	// --- Tempo / Pitch / Reverb logic (preserved intact) -----------------------------------------
	const BUILTIN_ICONS: Record<BuiltinId, IconSvgElement> = {
		original: MusicNote01Icon,
		slowed: Moon02Icon,
		nightcore: SparklesIcon,
		practice: GuitarIcon,
		hall: TheaterIcon
	};
	const TEMPO = { min: 0.5, max: 2, step: 0.05 };
	const FINE = [
		{ key: 'dry', min: 0, max: 100, step: 1 },
		{ key: 'decay', min: 0.1, max: 10, step: 0.1 },
		{ key: 'preDelay', min: 0, max: 200, step: 1 },
		{ key: 'damping', min: 500, max: 20000, step: 100 },
		{ key: 'reflections', min: 0, max: 100, step: 1 }
	] as const;
	type FineKey = (typeof FINE)[number]['key'];
	const LABEL = 'mb-2 px-1 font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground';
	const TAILS = ROOM_DECAYS.map((decay) =>
		Array.from({ length: 9 }, (_, i) =>
			Math.max(2, Math.round(16 * Math.max(0, 1 - (i * 0.4) / (decay * 1.25)) ** 1.6))
		)
	);

	let presets = $state<EffectPreset[]>([]);
	let pending = $state<EffectSettings | null>(null);
	let draft = $state<{ speed?: number; semitones?: number }>({});
	let reverbDraft = $state<Partial<Reverb>>({});
	const base: EffectSettings = $derived(
		pending ?? { speed: playback.speed, semitones: playback.semitones, reverb: playback.reverb }
	);
	const view: EffectSettings = $derived({
		speed: draft.speed ?? base.speed,
		semitones: draft.semitones ?? base.semitones,
		reverb: { ...base.reverb, ...reverbDraft }
	});
	$effect(() => {
		void playback.reverb;
		untrack(() => (pending = null));
	});

	const roomLocked = $derived(inRoom());
	const here = (s: EffectSettings) => presetSettings(s, roomLocked);
	const activeBuiltin = $derived(BUILTIN_PRESETS.find((p) => sameSound(view, here(p)))?.id ?? null);
	const activeSaved = $derived(presets.find((p) => sameSound(view, here(p)))?.name ?? null);
	const nothingToSave = $derived(!!activeBuiltin || !!activeSaved);

	function commit(next: EffectSettings) {
		const settings = {
			speed: roomLocked ? 1 : next.speed,
			semitones: next.semitones,
			reverb: { ...next.reverb }
		};
		pending = settings;
		draft = {};
		reverbDraft = {};
		setTempoPitch(settings.speed, settings.semitones, settings.reverb);
	}
	const setReverb = (patch: Partial<Reverb>) => commit({ ...base, reverb: { ...base.reverb, ...patch } });

	let storageReady = $state(true);
	let presetError = $state('');
	let naming = $state(false);
	let presetName = $state('');
	const trimmed = $derived(presetName.trim());
	const existing = $derived(presets.find((p) => p.name.toLowerCase() === trimmed.toLowerCase()));

	$effect(() => {
		if (!open) {
			untrack(closeNaming);
			return;
		}
		try {
			presets = readEffectPresets(localStorage.getItem(EFFECT_PRESETS_KEY));
			storageReady = true;
			presetError = '';
		} catch {
			storageReady = false;
		}
	});

	function persistPresets(next: EffectPreset[]) {
		if (!storageReady) return false;
		try {
			localStorage.setItem(EFFECT_PRESETS_KEY, JSON.stringify(next));
			presets = next;
			presetError = '';
			return true;
		} catch {
			presetError = t('dialogs.tempo_pitch.preset_save_error');
			return false;
		}
	}

	function savePreset() {
		if (!trimmed || trimmed.length > PRESET_NAME_MAX) return;
		const preset: EffectPreset = {
			name: trimmed,
			speed: roomLocked ? (existing?.speed ?? 1) : view.speed,
			semitones: view.semitones,
			reverb: { ...view.reverb }
		};
		const next = existing
			? presets.map((p) => (p.name === existing.name ? preset : p))
			: [...presets, preset];
		if (persistPresets(next)) closeNaming();
	}
	function closeNaming() {
		naming = false;
		presetName = '';
	}
	const deletePreset = (name: string) => persistPresets(presets.filter((p) => p.name !== name));

	const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
	const roomName = (preset: number) => t(`dialogs.tempo_pitch.reverb_types.${ROOMS[preset - 1]}`);
	function summary(p: EffectSettings) {
		const parts = [];
		if (p.speed !== 1) parts.push(`${p.speed.toFixed(2)}×`);
		if (p.semitones) parts.push(t('dialogs.tempo_pitch.pitch_short', { n: signed(p.semitones) }));
		if (p.reverb.enabled) parts.push(roomName(p.reverb.preset));
		return parts.join(', ') || t('dialogs.tempo_pitch.builtin.original');
	}
	const fmt = (secs: number) => {
		const s = Math.round(secs);
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const ss = String(s % 60).padStart(2, '0');
		return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
	};
	const tempoNote = $derived(
		roomLocked
			? t('dialogs.tempo_pitch.tempo_room_locked')
			: view.speed !== 1 && playback.duration > 0
				? t('dialogs.tempo_pitch.song_length', { time: fmt(playback.duration / view.speed) })
				: ''
	);
	function fineValue(key: FineKey, v: number) {
		if (key === 'decay') return `${v.toFixed(1)} s`;
		if (key === 'damping') return `${(v / 1000).toFixed(1)} kHz`;
		return key === 'preDelay' ? `${v} ms` : `${v}%`;
	}
	let fineOpen = $state(false);

	function resetEverything() {
		updateEqualizer({ ...DEFAULT_EQUALIZER, bands: [...DEFAULT_EQUALIZER.bands] }, true);
		commit(ORIGINAL);
	}
</script>

{#snippet card(
	label: string,
	desc: string,
	icon: IconSvgElement,
	active: boolean,
	onclick: () => void,
	disabled = false,
	dashed = false,
	extraClass = ''
)}
	<button
		type="button"
		class="flex w-full cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 {dashed
			? 'border-dashed'
			: ''} {active
			? 'border-primary bg-primary/10 text-foreground'
			: 'border-black/[0.06] bg-white/50 text-muted-foreground enabled:hover:border-foreground/25 enabled:hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.03]'} {extraClass}"
		aria-pressed={dashed ? undefined : active}
		title={desc}
		{disabled}
		{onclick}
	>
		<HugeiconsIcon {icon} class="h-4 w-4 shrink-0 {active ? 'text-primary' : ''}" />
		<span class="min-w-0 truncate">{label}</span>
	</button>
{/snippet}

{#snippet scale(low: string, high: string, normalAt: number)}
	<div class="relative mt-2 h-5 text-[11px] text-muted-foreground">
		<span class="absolute left-0 top-1">{low}</span>
		<span class="absolute top-0 -translate-x-1/2 text-center" style="left:{normalAt}%">
			<span class="mx-auto block h-1 w-px bg-muted-foreground/50"></span>
			{t('dialogs.tempo_pitch.normal')}
		</span>
		<span class="absolute right-0 top-1">{high}</span>
	</div>
{/snippet}

{#snippet valueRow(label: string, value: string, changed: boolean, reset?: () => void)}
	<div class="mb-3 flex items-center gap-2">
		<span class="flex-1 text-sm font-medium">{label}</span>
		{#if reset}
			<button
				type="button"
				class="cursor-pointer rounded px-1 text-xs text-primary outline-none transition-colors hover:text-primary/80 focus-visible:ring-2 focus-visible:ring-ring {changed
					? ''
					: 'invisible'}"
				onclick={reset}
			>
				{t('common.reset')}
			</button>
		{/if}
		<span class="min-w-[4.5rem] rounded-lg bg-black/[0.05] px-2 py-0.5 text-center text-sm font-semibold tabular-nums dark:bg-white/[0.08]">
			{value}
		</span>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		overlayClass="bg-black/25 backdrop-blur-md dark:bg-black/45"
		class="flex h-[min(672px,86vh)] w-[min(640px,94vw)] max-w-none flex-col gap-0 overflow-hidden rounded-3xl border border-white/70 bg-white/84 p-0 text-[#111114] shadow-[0_32px_90px_rgba(12,12,24,0.24),inset_0_1px_0_rgba(255,255,255,0.86)] backdrop-blur-2xl sm:max-w-none dark:border-white/15 dark:bg-[#131622]/88 dark:text-white"
	>
		<!-- Header + Top Pill Section Switcher -->
		<div class="shrink-0 border-b border-black/[0.06] px-6 pt-5 pb-4 dark:border-white/[0.08]">
			<div class="flex items-center justify-between gap-3">
				<div class="flex items-center gap-3">
					<span
						class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary"
					>
						<HugeiconsIcon icon={PreferenceVerticalIcon} class="size-5" />
					</span>
					<div class="min-w-0">
						<Dialog.Title class="font-heading text-base font-bold tracking-tight">
							Bộ chỉnh âm &amp; Hiệu ứng âm thanh
						</Dialog.Title>
						<Dialog.Description class="text-xs text-muted-foreground">
							Equalizer 10 dải tần, tách lời nhạc nền và phòng vang thời gian thực qua libmpv.
						</Dialog.Description>
					</div>
				</div>
				<Dialog.Close
					aria-label={t('common.close')}
					class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/70 bg-white/68 text-neutral-600 transition-colors hover:bg-white hover:text-[#111114] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/[0.15]"
				>
					<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-4" />
				</Dialog.Close>
			</div>

			<div class="relative mt-4 grid w-full grid-cols-2 rounded-full border border-black/[0.06] bg-black/[0.04] p-1 dark:border-white/[0.1] dark:bg-white/[0.05]">
				<span
					aria-hidden="true"
					class="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-xs transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform dark:bg-white/[0.16]"
					style="transform: translate3d({activeSection === 'eq' ? '0%' : '100%'}, 0, 0);"
				></span>
				<button
					type="button"
					onclick={() => switchSection('eq')}
					aria-pressed={activeSection === 'eq'}
					class="group relative z-10 flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeSection === 'eq'
						? 'text-[#111114] dark:text-white'
						: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
				>
					<HugeiconsIcon
						icon={Icons.audioWave}
						strokeWidth={2.15}
						class="size-3.5 text-primary transition-transform duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] {activeSection === 'eq'
							? 'scale-105'
							: 'scale-100'}"
					/>
					<span
						class="transition-transform duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] {activeSection === 'eq'
							? 'scale-[1.02]'
							: 'scale-100'}"
					>
						Equalizer &amp; Vocal
					</span>
				</button>
				<button
					type="button"
					onclick={() => switchSection('effects')}
					aria-pressed={activeSection === 'effects'}
					class="group relative z-10 flex cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeSection === 'effects'
						? 'text-[#111114] dark:text-white'
						: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
				>
					<HugeiconsIcon
						icon={Icons.sparkles}
						strokeWidth={2.15}
						class="size-3.5 text-primary transition-transform duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] {activeSection === 'effects'
							? 'scale-105'
							: 'scale-100'}"
					/>
					<span
						class="transition-transform duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] {activeSection === 'effects'
							? 'scale-[1.02]'
							: 'scale-100'}"
					>
						Tốc độ, Cao độ &amp; Phòng vang
					</span>
				</button>
			</div>
		</div>

		<div bind:this={bodyEl} class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-4">
			{#key activeSection}
				<div in:liquidMorph={{ x: tabDir * 10, y: 0, startScale: 0.995, duration: 220 }}>
					{#if activeSection === 'eq'}
				<!-- Preset Chips Row + Enable Switch -->
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap items-center gap-1.5">
						{#each EQ_PRESETS as preset (preset.id)}
							{@const active = activeEqPresetId === preset.id}
							<button
								type="button"
								onclick={() => selectEqPreset(preset.id)}
								aria-pressed={active}
								class="cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-[background-color,border-color,color] duration-200 {active
									? 'border-primary/60 bg-primary text-primary-foreground shadow-xs'
									: 'border-black/[0.07] bg-white/65 text-neutral-700 hover:bg-white dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-neutral-200 dark:hover:bg-white/[0.12]'}"
							>
								{preset.label}
							</button>
						{/each}
					</div>
					<div class="flex items-center gap-2">
						<span class="text-xs font-medium text-muted-foreground">Bật EQ</span>
						<Switch
							checked={eq.enabled}
							onCheckedChange={(on) => updateEqualizer({ enabled: on }, true)}
							aria-label="Bật Equalizer 10 dải tần"
						/>
					</div>
				</div>

				<!-- 10-Band Vertical Fader Bank -->
				<div class="rounded-2xl border border-white/65 bg-white/58 p-3.5 shadow-2xs dark:border-white/[0.1] dark:bg-white/[0.04]">
					<div class="grid grid-cols-10 gap-1.5 sm:gap-2.5">
						{#each EQ_FREQS as hz, i (hz)}
							{@const gain = eq.bands[i] ?? 0}
							{@const norm = (gain + 12) / 24}
							{@const zeroPct = 50}
							{@const topPct = gain >= 0 ? (1 - norm) * 100 : 50}
							{@const heightPct = Math.abs(norm - 0.5) * 100}
							<div class="flex flex-col items-center select-none">
								<span class="mb-1.5 h-4 font-sans text-[10px] font-semibold text-muted-foreground tabular-nums">
									{formatDb(gain)}
								</span>

								<!-- Tactile Vertical Track (pointer drag + double-click to zero) -->
								<div
									role="slider"
									tabindex="0"
									aria-label="{FREQ_LABELS[i]} Hz"
									aria-valuemin={-12}
									aria-valuemax={12}
									aria-valuenow={gain}
									ondblclick={() => setBandGain(i, 0, true)}
									onpointerdown={(e) => startVerticalFaderDrag(e, i)}
									onkeydown={(e) => {
										if (e.key === 'ArrowUp') {
											e.preventDefault();
											setBandGain(i, gain + 1, true);
										} else if (e.key === 'ArrowDown') {
											e.preventDefault();
											setBandGain(i, gain - 1, true);
										} else if (e.key === 'Home' || e.key === '0') {
											e.preventDefault();
											setBandGain(i, 0, true);
										}
									}}
									class="group relative flex h-32 w-7 cursor-ns-resize items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
								>
									<!-- Track Rail -->
									<div class="relative h-full w-1.5 rounded-full bg-black/[0.1] dark:bg-white/[0.14]">
										<!-- 0 dB center line -->
										<span
											aria-hidden="true"
											class="absolute left-1/2 top-1/2 h-px w-3.5 -translate-x-1/2 -translate-y-1/2 bg-black/20 dark:bg-white/25"
										></span>
										<!-- Active Bipolar Fill from 0dB -->
										<div
											class="absolute inset-x-0 rounded-full bg-primary transition-[opacity] duration-150 {eq.enabled
												? 'opacity-100'
												: 'opacity-40'}"
											style="top: {topPct}%; height: {heightPct}%;"
										></div>
									</div>

									<!-- Fader Thumb -->
									<span
										aria-hidden="true"
										class="pointer-events-none absolute left-1/2 size-4 -translate-x-1/2 translate-y-1/2 rounded-full border-[1.5px] border-primary bg-white shadow-[0_2px_8px_rgba(0,0,0,0.22)] transition-transform duration-150 group-hover:scale-115 dark:bg-white"
										style="bottom: {norm * 100}%; {zeroPct === norm * 100 ? '' : ''}"
									></span>
								</div>

								<span class="mt-2 text-[10.5px] font-semibold text-neutral-600 tabular-nums dark:text-neutral-300">
									{FREQ_LABELS[i]}
								</span>
							</div>
						{/each}
					</div>
					<p class="mt-2.5 text-center text-[11px] text-muted-foreground">
						Mẹo: Nhấp đúp vào từng cần gạt để đưa dải tần đó về <span class="font-sans font-semibold tabular-nums">0 dB</span>.
					</p>
				</div>

				<!-- Vocal Cut (Instrumental Mode) Card -->
				<div
					class="mt-3 flex items-center justify-between gap-4 rounded-2xl border border-white/65 bg-white/58 px-4 py-3 shadow-2xs dark:border-white/[0.1] dark:bg-white/[0.04]"
				>
					<div class="min-w-0">
						<div class="flex items-center gap-2">
							<HugeiconsIcon icon={Icons.mic} strokeWidth={2.15} class="size-4 text-primary" />
							<span class="text-sm font-semibold">Vocal Cut (Chế độ Tách lời / Instrumental)</span>
						</div>
						<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
							Khử giọng hát chính ở kênh trung tâm theo thời gian thực qua bộ lọc <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">lavfi</code> trong khi vẫn bảo toàn trọn vẹn lực dải trầm &amp; trống nền.
						</p>
					</div>
					<Switch
						checked={eq.vocalCut}
						onCheckedChange={(on) => updateEqualizer({ vocalCut: on }, true)}
						aria-label="Vocal Cut (Instrumental Mode)"
					/>
				</div>
			{:else}
				<h3 class={LABEL}>{t('dialogs.tempo_pitch.presets')}</h3>
				<div class="mb-5">
					<div class="grid grid-cols-3 gap-2">
						{#each BUILTIN_PRESETS as preset (preset.id)}
							{@render card(
								t(`dialogs.tempo_pitch.builtin.${preset.id}`),
								t(`dialogs.tempo_pitch.builtin_hints.${preset.id}`),
								BUILTIN_ICONS[preset.id],
								activeBuiltin === preset.id,
								() => commit(here(preset))
							)}
						{/each}
						{#each presets as preset (preset.name)}
							<div class="group relative">
								{@render card(
									preset.name,
									summary(preset),
									Bookmark02Icon,
									activeSaved === preset.name,
									() => commit(here(preset)),
									false,
									false,
									'pr-8'
								)}
								<button
									type="button"
									class="invisible absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:visible focus-visible:ring-2 focus-visible:ring-ring group-hover:visible group-focus-within:visible disabled:pointer-events-none"
									aria-label={t('dialogs.tempo_pitch.preset_delete', { name: preset.name })}
									disabled={!storageReady}
									onclick={() => deletePreset(preset.name)}
								>
									<HugeiconsIcon icon={Cancel01Icon} class="h-3 w-3" />
								</button>
							</div>
						{/each}
						{@render card(
							t('dialogs.tempo_pitch.preset_save'),
							nothingToSave
								? t('dialogs.tempo_pitch.preset_save_none')
								: t('dialogs.tempo_pitch.preset_save_hint'),
							BookmarkAdd02Icon,
							naming,
							() => (naming = true),
							!storageReady || nothingToSave,
							true
						)}
					</div>
					<div class="smooth-collapse {naming ? 'is-open' : ''}" inert={!naming}>
						<div class="smooth-collapse-inner">
							<form
								class="mt-3 flex items-center gap-2"
								onsubmit={(e) => {
									e.preventDefault();
									savePreset();
								}}
							>
								<Input
									bind:value={presetName}
									class="h-9 min-w-0 flex-1"
									maxlength={PRESET_NAME_MAX}
									placeholder={t('dialogs.tempo_pitch.preset_name')}
									aria-label={t('dialogs.tempo_pitch.preset_name')}
									onkeydown={(e) => {
										if (e.key === 'Escape') {
											e.stopPropagation();
											closeNaming();
										}
									}}
									{@attach (node: HTMLElement) => {
										if (naming) node.focus();
									}}
								/>
								<Button type="submit" size="sm" disabled={!trimmed}>
									{existing ? t('dialogs.tempo_pitch.preset_replace') : t('common.save')}
								</Button>
								<Button type="button" size="sm" variant="ghost" onclick={closeNaming}>
									{t('common.cancel')}
								</Button>
							</form>
							{#if existing}
								<p class="mt-1.5 px-1 text-xs text-muted-foreground">
									{t('dialogs.tempo_pitch.preset_duplicate')}
								</p>
							{/if}
						</div>
					</div>
					{#if !storageReady || presetError}
						<p class="mt-2 px-1 text-xs text-destructive" role="alert">
							{!storageReady ? t('dialogs.tempo_pitch.preset_load_error') : presetError}
						</p>
					{/if}
					{#if roomLocked}
						<p class="mt-2 px-1 text-xs leading-relaxed text-muted-foreground">
							{t('dialogs.tempo_pitch.preset_room_hint')}
						</p>
					{/if}
				</div>

				<h3 class={LABEL}>{t('dialogs.tempo_pitch.adjust')}</h3>
				<div class="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-white/65 bg-white/58 dark:divide-white/[0.08] dark:border-white/[0.1] dark:bg-white/[0.04]">
					<div class="px-4 py-4">
						{@render valueRow(
							t('dialogs.tempo_pitch.tempo'),
							view.speed === 1 ? t('dialogs.tempo_pitch.normal') : `${view.speed.toFixed(2)}×`,
							view.speed !== 1 && !roomLocked,
							() => commit({ ...base, speed: 1 })
						)}
						<Slider
							type="single"
							min={TEMPO.min}
							max={TEMPO.max}
							step={TEMPO.step}
							value={view.speed}
							disabled={roomLocked}
							onValueChange={(v) => (draft = { speed: Math.round(v * 20) / 20 })}
							onValueCommit={(v) => commit({ ...base, speed: Math.round(v * 20) / 20 })}
							aria-label={t('dialogs.tempo_pitch.tempo')}
						/>
						{@render scale(
							t('dialogs.tempo_pitch.slower'),
							t('dialogs.tempo_pitch.faster'),
							((1 - TEMPO.min) / (TEMPO.max - TEMPO.min)) * 100
						)}
						{#if tempoNote}
							<p class="mt-2 text-xs leading-relaxed text-muted-foreground">{tempoNote}</p>
						{/if}
					</div>

					<div class="px-4 py-4">
						{@render valueRow(
							t('dialogs.tempo_pitch.pitch'),
							view.semitones === 0 ? t('dialogs.tempo_pitch.normal') : signed(view.semitones),
							view.semitones !== 0,
							() => commit({ ...base, semitones: 0 })
						)}
						<Slider
							type="single"
							min={-12}
							max={12}
							step={1}
							value={view.semitones}
							onValueChange={(v) => (draft = { semitones: v })}
							onValueCommit={(v) => commit({ ...base, semitones: v })}
							aria-label={t('dialogs.tempo_pitch.pitch')}
						/>
						{@render scale(t('dialogs.tempo_pitch.lower'), t('dialogs.tempo_pitch.higher'), 50)}
					</div>

					<div class="px-4 py-4">
						<div class="flex items-center justify-between gap-4">
							<div class="min-w-0">
								<div class="text-sm font-medium">{t('dialogs.tempo_pitch.reverb')}</div>
								<p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
									{t('dialogs.tempo_pitch.reverb_hint')}
								</p>
							</div>
							<Switch
								checked={view.reverb.enabled}
								onCheckedChange={(on) => setReverb({ enabled: on })}
								aria-label={t('dialogs.tempo_pitch.reverb')}
							/>
						</div>
						<div
							class="smooth-collapse {view.reverb.enabled ? 'is-open' : ''}"
							inert={!view.reverb.enabled}
						>
							<div class="smooth-collapse-inner">
								<div class="pt-4">
									<div class="text-xs font-medium text-muted-foreground">
										{t('dialogs.tempo_pitch.reverb_room')}
									</div>
									<RadioGroup.Root
										value={String(view.reverb.preset)}
										onValueChange={(v) => v && commit({ ...base, reverb: withRoom(base.reverb, Number(v)) })}
										aria-label={t('dialogs.tempo_pitch.reverb_room')}
										class="mt-2 grid grid-cols-3 gap-2"
									>
										{#each ROOMS as room, i (room)}
											<RadioGroup.Item
												value={String(i + 1)}
												class="group flex cursor-pointer items-center gap-2.5 rounded-xl border border-black/[0.06] bg-white/50 px-2.5 py-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary/10 data-checked:text-foreground dark:border-white/[0.08] dark:bg-white/[0.03]"
											>
												<span class="flex h-4 shrink-0 items-end gap-[2px]" aria-hidden="true">
													{#each TAILS[i] as height, j (j)}
														<span
															class="w-[2px] rounded-full bg-muted-foreground/35 transition-colors group-data-checked:bg-primary"
															style="height:{height}px"
														></span>
													{/each}
												</span>
												<span class="min-w-0 truncate">{roomName(i + 1)}</span>
											</RadioGroup.Item>
										{/each}
									</RadioGroup.Root>

									<div class="mt-4">
										{@render valueRow(t('dialogs.tempo_pitch.reverb_amount'), `${view.reverb.wet}%`, false)}
										<Slider
											type="single"
											min={0}
											max={100}
											step={1}
											value={view.reverb.wet}
											onValueChange={(v) => (reverbDraft = { wet: v })}
											onValueCommit={(v) => setReverb({ wet: v })}
											aria-label={t('dialogs.tempo_pitch.reverb_amount')}
										/>
									</div>

									<button
										type="button"
										class="-mx-1 mt-4 flex cursor-pointer items-center gap-1 rounded px-1 text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
										aria-expanded={fineOpen}
										onclick={() => (fineOpen = !fineOpen)}
									>
										{t('dialogs.tempo_pitch.reverb_fine_tune')}
										<HugeiconsIcon
											icon={ArrowDown01Icon}
											altIcon={ArrowUp01Icon}
											showAlt={fineOpen}
											class="h-3.5 w-3.5"
										/>
									</button>
									<div class="smooth-collapse {fineOpen ? 'is-open' : ''}" inert={!fineOpen}>
										<div class="smooth-collapse-inner">
											<div class="mt-3 grid gap-5 rounded-xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
												{#each FINE as control (control.key)}
													<div>
														<div class="mb-2.5 flex items-baseline justify-between gap-3">
															<span class="text-sm">
																{t(`dialogs.tempo_pitch.reverb_controls.${control.key}`)}
															</span>
															<span class="text-xs text-muted-foreground">
																{fineValue(control.key, view.reverb[control.key])}
															</span>
														</div>
														<Slider
															type="single"
															min={control.min}
															max={control.max}
															step={control.step}
															value={view.reverb[control.key]}
															onValueChange={(v) => (reverbDraft = { [control.key]: v })}
															onValueCommit={(v) =>
																setReverb({ [control.key]: control.key === 'decay' ? Math.round(v * 10) / 10 : v })}
															aria-label={t(`dialogs.tempo_pitch.reverb_controls.${control.key}`)}
														/>
														<p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
															{t(`dialogs.tempo_pitch.reverb_control_hints.${control.key}`)}
														</p>
													</div>
												{/each}
											</div>
										</div>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			{/if}
				</div>
			{/key}
		</div>

		<div class="flex shrink-0 items-center justify-between gap-2 border-t border-black/[0.06] bg-black/[0.02] px-6 py-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
			<Button
				variant="ghost"
				size="sm"
				class="gap-1.5 rounded-full"
				disabled={sameEffects(view, ORIGINAL) && eqIsDefault}
				onclick={resetEverything}
			>
				<HugeiconsIcon icon={ArrowTurnBackwardIcon} class="h-4 w-4" />
				{t('dialogs.tempo_pitch.reset_all')}
			</Button>
			<Button size="sm" class="rounded-full px-5" onclick={() => (open = false)}>{t('common.done')}</Button>
		</div>
	</Dialog.Content>
</Dialog.Root>
