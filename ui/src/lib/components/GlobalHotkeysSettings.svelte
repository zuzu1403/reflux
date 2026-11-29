<script lang="ts">
	// Unified Hotkeys & In-App Shortcuts Bento tab:
	// Left (col-span-7): System-Wide Global Hotkeys with soft dimmed preview when toggled OFF.
	// Right (col-span-5): Full In-App Shortcuts reference (all Ctrl+H combos) rendered as 3D glass keycaps.
	import { onDestroy, onMount } from 'svelte';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { KeyboardIcon, Cancel01Icon } from '@hugeicons/core-free-icons';
	import { Icons } from '$lib/icons';
	import SettingsIllustration from '$lib/components/SettingsIllustration.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
	import { t } from '$lib/i18n.svelte';
	import { HELP_KEY, IS_MAC, SEEK_SECS } from '$lib/shortcuts';
	import {
		hotkeys,
		HOTKEY_ACTIONS,
		eventToShortcut,
		splitShortcut,
		type HotkeyActionDef
	} from '$lib/hotkeys.svelte';

	onMount(() => {
		hotkeys.load();
	});

	function handleKeyDown(e: KeyboardEvent) {
		if (!hotkeys.recordingAction) return;

		e.preventDefault();
		e.stopPropagation();

		if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
			hotkeys.recordingAction = null;
			return;
		}

		const combo = eventToShortcut(e);
		if (combo) {
			hotkeys.setBinding(hotkeys.recordingAction, combo);
		}
	}

	$effect(() => {
		if (hotkeys.recordingAction) {
			window.addEventListener('keydown', handleKeyDown, { capture: true });
			return () => {
				window.removeEventListener('keydown', handleKeyDown, { capture: true });
			};
		}
	});

	onDestroy(() => {
		hotkeys.recordingAction = null;
	});

	const PREVIEW_DEFAULTS: Record<string, string> = {
		play_pause: 'Ctrl+Alt+Space',
		next_track: 'Ctrl+Alt+Right',
		prev_track: 'Ctrl+Alt+Left',
		seek_forward: 'Ctrl+Alt+PageUp',
		seek_backward: 'Ctrl+Alt+PageDown',
		toggle_shuffle: 'Ctrl+Alt+S',
		toggle_repeat: 'Ctrl+Alt+R',
		volume_up: 'Ctrl+Alt+Up',
		volume_down: 'Ctrl+Alt+Down',
		mute_toggle: 'Ctrl+Alt+M',
		show_app: 'Ctrl+Alt+H'
	};

	const MOD_CAP = IS_MAC ? '⌘' : 'Ctrl';

	const IN_APP_GROUPS: { title: string; rows: { label: string; keys: string[]; sep?: string }[] }[] = $derived([
		{
			title: 'Điều khiển phát nhạc',
			rows: [
				{ label: t('dialogs.shortcuts.play_pause'), keys: ['Space', ';'], sep: '/' },
				{ label: t('dialogs.shortcuts.next_song'), keys: [MOD_CAP, 'F'] },
				{ label: t('dialogs.shortcuts.previous_song'), keys: [MOD_CAP, 'D'] },
				{ label: t('player.skip_back', { seconds: SEEK_SECS }), keys: ['←'] },
				{ label: t('player.skip_forward', { seconds: SEEK_SECS }), keys: ['→'] },
				{ label: t('dialogs.shortcuts.shuffle_queue'), keys: [MOD_CAP, 'S'] },
				{ label: t('dialogs.shortcuts.toggle_repeat'), keys: [MOD_CAP, 'R'] },
				{ label: t('dialogs.shortcuts.like_song'), keys: [MOD_CAP, 'L'] }
			]
		},
		{
			title: 'Âm lượng',
			rows: [
				{
					label: t('dialogs.shortcuts.mute_unmute'),
					keys: IS_MAC ? [MOD_CAP, '⇧', 'M'] : [MOD_CAP, 'M']
				},
				{ label: t('dialogs.shortcuts.volume_up'), keys: [MOD_CAP, '>'] },
				{ label: t('dialogs.shortcuts.volume_down'), keys: [MOD_CAP, '<'] }
			]
		},
		{
			title: 'Điều hướng & Giao diện',
			rows: [
				{ label: t('dialogs.shortcuts.search_anywhere'), keys: [MOD_CAP, 'K'] },
				{ label: t('dialogs.shortcuts.toggle_now_playing'), keys: [MOD_CAP, 'E'] },
				{ label: t('dialogs.shortcuts.refresh_page'), keys: ['F5'] },
				{ label: t('dialogs.shortcuts.zoom_in'), keys: [MOD_CAP, '+'] },
				{ label: t('dialogs.shortcuts.zoom_out'), keys: [MOD_CAP, '-'] },
				{ label: t('dialogs.shortcuts.reset_zoom'), keys: [MOD_CAP, '0'] },
				{ label: t('dialogs.shortcuts.show_this_list'), keys: [MOD_CAP, HELP_KEY] },
				{ label: t('dialogs.shortcuts.quit_app'), keys: [MOD_CAP, 'Q'] }
			]
		}
	]);

	const LABEL =
		'mb-2 px-1 font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400';
	const CARD =
		'divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] dark:divide-white/[0.06] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]';

	const playbackActions = $derived(HOTKEY_ACTIONS.filter((a) => a.section === 'playback'));
	const audioActions = $derived(HOTKEY_ACTIONS.filter((a) => a.section === 'audio'));
	const windowActions = $derived(HOTKEY_ACTIONS.filter((a) => a.section === 'window'));
</script>

<div class="grid grid-cols-1 items-start gap-4 pb-2 lg:grid-cols-12">
	<!-- Left Column (7/12): Phím nóng xuyên ứng dụng (Zero Layout Shift) -->
	<div class="bento-reveal flex flex-col gap-4 lg:col-span-7" style="--stagger: 0;">
		<section>
			<div data-settings-card class={CARD}>
				<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
					<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
						Phím tắt toàn hệ thống
					</span>
					<SettingsIllustration kind="hotkeys-global" active={hotkeys.enabled} />
				</div>
				<div class="flex items-center justify-between gap-4 p-4">
					<div class="flex min-w-0 flex-1 items-start gap-3">
						<div
							class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors {hotkeys.enabled
								? 'bg-primary/14 text-primary'
								: 'bg-black/[0.06] text-neutral-500 dark:bg-white/[0.08] dark:text-neutral-400'}"
						>
							<HugeiconsIcon icon={Icons.keyboard} strokeWidth={2.15} class="size-[18px]" />
						</div>
						<div class="min-w-0 flex-1 space-y-1">
							<div class="flex flex-wrap items-center gap-2">
								<span class="text-sm font-semibold">{t('settings.hotkeys.enable')}</span>
								<span
									class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide {hotkeys.enabled
										? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
										: 'bg-black/[0.06] text-neutral-500 dark:bg-white/[0.08] dark:text-neutral-400'}"
								>
									<span
										class="size-1.5 rounded-full {hotkeys.enabled
											? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]'
											: 'bg-neutral-400'}"
									></span>
									{hotkeys.enabled ? 'Đang hoạt động' : 'Đang tạm nghỉ'}
								</span>
							</div>
							<p class="text-xs leading-relaxed text-muted-foreground">
								{t('settings.hotkeys.description')}
							</p>
							{#if hotkeys.wayland}
								<p class="text-xs leading-relaxed text-muted-foreground">
									{t('settings.hotkeys.wayland_hint')}
								</p>
							{/if}
						</div>
					</div>
					<div class="shrink-0">
						<Switch
							checked={hotkeys.enabled}
							onCheckedChange={(val) => hotkeys.toggleEnabled(val)}
							disabled={hotkeys.saving}
						/>
					</div>
				</div>

				<!-- Permanent fixed-height status & reset bar (Zero Layout Shift) -->
				<div class="flex min-h-[44px] flex-wrap items-center justify-between gap-3 bg-black/[0.02] px-4 py-2 dark:bg-white/[0.025]">
					<span class="min-h-[1.25rem] text-xs leading-5 text-neutral-600 dark:text-neutral-300">
						{hotkeys.enabled
							? 'Sẵn sàng nhận tổ hợp phím trên toàn hệ thống Windows.'
							: 'Bố cục bên dưới đang ở chế độ xem trước — gạt công tắc để kích hoạt.'}
					</span>
					<Button
						variant="ghost"
						size="sm"
						class="h-7 shrink-0 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
						onclick={() => hotkeys.resetDefaults()}
						disabled={!hotkeys.enabled || hotkeys.saving}
					>
						{t('settings.hotkeys.reset')}
					</Button>
				</div>
			</div>
		</section>

		<div
			class="flex flex-col gap-4 transition-opacity duration-250 {hotkeys.enabled
				? 'opacity-100'
				: 'pointer-events-none select-none opacity-50'}"
			aria-disabled={!hotkeys.enabled}
		>
			<section>
				<div class="mb-2 flex items-center justify-between gap-2 px-1">
					<h3 class="font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400">
						{t('settings.hotkeys.section_playback')}
					</h3>
					<SettingsIllustration kind="media-control" active={hotkeys.enabled} />
				</div>
				<div data-settings-card class={CARD}>
					{#each playbackActions as action (action.id)}
						{@render hotkeyRow(action)}
					{/each}
				</div>
			</section>

			<section>
				<div class="mb-2 flex items-center justify-between gap-2 px-1">
					<h3 class="font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400">
						{t('settings.hotkeys.section_audio')}
					</h3>
					<SettingsIllustration kind="volume-control" active={hotkeys.enabled} />
				</div>
				<div data-settings-card class={CARD}>
					{#each audioActions as action (action.id)}
						{@render hotkeyRow(action)}
					{/each}
				</div>
			</section>

			<section>
				<div class="mb-2 flex items-center justify-between gap-2 px-1">
					<h3 class="font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400">
						{t('settings.hotkeys.section_window')}
					</h3>
					<SettingsIllustration kind="window-focus" active={hotkeys.enabled} />
				</div>
				<div data-settings-card class={CARD}>
					{#each windowActions as action (action.id)}
						{@render hotkeyRow(action)}
					{/each}
				</div>
			</section>
		</div>
	</div>

	<!-- Right Column (5/12): Phím tắt nhanh trong Reflux với Glass Keycaps 3D -->
	<div class="bento-reveal lg:col-span-5" style="--stagger: 1;">
		<section>
			<div class="mb-2 flex items-center justify-between gap-2 px-1">
				<h3 class="font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400">
					Phím tắt trong ứng dụng
				</h3>
				<span class="rounded-full bg-black/[0.06] px-2 py-0.5 font-sans text-[10px] font-semibold tabular-nums text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
					{MOD_CAP}+{HELP_KEY}
				</span>
			</div>

			<div data-settings-card class={CARD}>
				<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
					<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
						Thao tác nhanh
					</span>
					<SettingsIllustration kind="hotkeys-app" />
				</div>
				{#each IN_APP_GROUPS as grp (grp.title)}
					<div class="px-4 py-3.5">
						<div class="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-primary">
							<span>{grp.title}</span>
						</div>
						<div class="space-y-1">
							{#each grp.rows as sc (sc.label)}
								<div
									class="group/sc flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.04]"
								>
									<span class="min-w-0 flex-1 text-xs font-medium text-neutral-700 dark:text-neutral-200">
										{sc.label}
									</span>
									<div class="flex shrink-0 items-center gap-1">
										{#each sc.keys as keyCap, idx (keyCap + idx)}
											{#if idx > 0}
												<span class="text-[10px] font-semibold text-neutral-400">
													{sc.sep ?? '+'}
												</span>
											{/if}
											<kbd
												class="glass-keycap inline-flex min-w-[26px] items-center justify-center rounded-lg border border-b-[2.5px] border-white/85 border-b-black/18 bg-gradient-to-b from-white/98 to-neutral-100/90 px-2 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-[#111114] shadow-[0_2.5px_0_rgba(17,17,20,0.16),0_4px_10px_rgba(17,17,20,0.06),inset_0_1px_0_rgba(255,255,255,0.98)] transition-[transform,box-shadow] duration-150 select-none group-hover/sc:translate-y-[2px] group-hover/sc:shadow-[0_0.5px_0_rgba(17,17,20,0.16),inset_0_1px_0_rgba(255,255,255,0.9)] dark:border-white/20 dark:border-b-black/55 dark:from-white/[0.15] dark:to-white/[0.06] dark:text-white dark:shadow-[0_2.5px_0_rgba(0,0,0,0.6),0_4px_10px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.2)] dark:group-hover/sc:shadow-[0_0.5px_0_rgba(0,0,0,0.6)]"
											>
												{keyCap}
											</kbd>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</section>
	</div>
</div>

{#snippet hotkeyRow(action: HotkeyActionDef)}
	{@const combo = hotkeys.bindings[action.id] || (!hotkeys.enabled ? PREVIEW_DEFAULTS[action.id] : '')}
	{@const isRecording = hotkeys.enabled && hotkeys.recordingAction === action.id}
	{@const error = hotkeys.errors[action.id]}

	<div class="px-4 py-3 transition-colors sm:py-3.5">
		<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
			<div class="min-w-0 flex-1">
				<div class="text-sm font-medium leading-snug">{t(action.titleKey)}</div>
				<div class="mt-0.5 text-xs leading-relaxed text-muted-foreground">{t(action.hintKey)}</div>
			</div>

			<div class="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
				{#if isRecording}
					<div
						class="flex animate-pulse items-center gap-1.5 rounded-lg border border-primary/70 bg-primary/14 px-3 py-1.5 text-xs font-semibold text-primary ring-2 ring-primary/30 shadow-xs"
					>
						<HugeiconsIcon icon={KeyboardIcon} class="h-3.5 w-3.5 shrink-0" />
						<span class="text-xs">{t('settings.hotkeys.recording')}</span>
					</div>
					<Button
						variant="ghost"
						size="sm"
						class="h-7 px-2 text-xs"
						onclick={() => (hotkeys.recordingAction = null)}
					>
						{t('common.cancel')}
					</Button>
				{:else}
					{#if combo}
						<div class="flex flex-wrap items-center gap-1">
							{#each splitShortcut(combo) as key, idx (key + idx)}
								<kbd
									class="inline-flex min-w-[24px] items-center justify-center rounded-lg border border-b-[2px] border-white/80 border-b-black/16 bg-gradient-to-b from-white/95 to-neutral-100/85 px-2 py-0.5 font-sans text-[11px] font-semibold tabular-nums text-[#111114] shadow-[0_2px_0_rgba(17,17,20,0.14),inset_0_1px_0_rgba(255,255,255,0.95)] select-none dark:border-white/18 dark:border-b-black/50 dark:from-white/[0.14] dark:to-white/[0.06] dark:text-white dark:shadow-[0_2px_0_rgba(0,0,0,0.45)]"
								>
									{key}
								</kbd>
							{/each}
						</div>
					{:else}
						<span class="text-xs italic text-muted-foreground/70">
							{t('settings.hotkeys.off')}
						</span>
					{/if}

					<div class="flex items-center gap-1.5 transition-opacity duration-200 {hotkeys.enabled ? 'opacity-100' : 'opacity-35'}">
						<Button
							variant="outline"
							size="sm"
							class="h-7 cursor-pointer px-2.5 text-xs font-medium"
							onclick={() => (hotkeys.recordingAction = action.id)}
							disabled={!hotkeys.enabled || hotkeys.saving}
						>
							{t('settings.hotkeys.rebind')}
						</Button>

						{#if hotkeys.bindings[action.id]}
							<button
								type="button"
								class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
								title={t('settings.hotkeys.clear')}
								onclick={() => hotkeys.clearBinding(action.id)}
								disabled={!hotkeys.enabled || hotkeys.saving}
							>
								<HugeiconsIcon icon={Cancel01Icon} class="h-3.5 w-3.5" />
							</button>
						{/if}
					</div>
				{/if}
			</div>
		</div>

		{#if error && hotkeys.enabled}
			<div class="mt-1.5 text-[11px] font-medium text-destructive">
				{t('settings.hotkeys.failed_register')}
			</div>
		{/if}
	</div>
{/snippet}
