<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
	import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/svelte';
	import { Icons } from '$lib/icons';
	import refluxIcon from '$lib/assets/reflux-icon.png';
	import UpdateBadge from './UpdateBadge.svelte';
	import SettingsIllustration from './SettingsIllustration.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Switch } from '$lib/components/ui/switch';
	import { Slider } from '$lib/components/ui/slider';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Popover from '$lib/components/ui/popover';
	import * as Select from '$lib/components/ui/select';
	import { IS_MAC } from '$lib/shortcuts';
	import { copyText } from '$lib/clipboard';
	import * as api from '$lib/api';
	import {
		addLocalFolder,
		auth,
		blocked,
		getPersonalBackupSnapshot,
		local,
		playback,
		prefs,
		refreshLanguage,
		removeLocalFolder,
		restorePersonalFromBackup,
		scanLocal,
		setAutoplay,
		toast,
		ui,
		unblockArtist
	} from '$lib/player.svelte';
	import {
		appVisibility,
		appearance,
		CACHE_LIMIT_OPTIONS,
		custom,
		restoreThemeFromBackup,
		setAppearance,
		theme,
		type CacheLimitMb,
		type LyricsAlign,
		type LyricsEffect,
		type LyricsFontSize
	} from '$lib/theme.svelte';
	import { win } from '$lib/win.svelte';
	import { lt } from '$lib/lt.svelte';
	import { smoothScroll } from '$lib/smoothscroll';
	import { wordGlowFilter, wordMotionTransform } from '$lib/lyricmotion';
	import { thumb } from '$lib/thumb';
	import { liquidMorph } from '$lib/transitions';
	import AppearanceSettings from '$lib/components/AppearanceSettings.svelte';
	import { APP_CHANNEL, APP_DISPLAY_VERSION, APP_NAME } from '$lib/appversion';
	import { t, setLocale, currentLocale, LOCALES, type TranslationKey } from '$lib/i18n.svelte';
	import GlobalHotkeysSettings from '$lib/components/GlobalHotkeysSettings.svelte';
	import LyricsSourcesSettings from '$lib/components/LyricsSourcesSettings.svelte';
	import EnhancedLyricsSettings from '$lib/components/EnhancedLyricsSettings.svelte';
	import LanguagePicker from '$lib/components/LanguagePicker.svelte';
	import {
		checkForUpdatesInteractive,
		openUpdateModal,
		updateState
	} from '$lib/updater.svelte';

	type TabId = 'general' | 'themes' | 'playback' | 'hotkeys' | 'data' | 'about';

	const TABS = $derived<{ id: TabId; label: string; hint: string; icon: IconSvgElement }[]>([
		{ id: 'general', label: t('settings.tabs.general'), hint: t('settings.tabs.general_hint'), icon: Icons.settings },
		{ id: 'themes', label: t('settings.tabs.themes'), hint: t('settings.tabs.themes_hint'), icon: Icons.palette },
		{ id: 'playback', label: t('settings.tabs.playback'), hint: t('settings.tabs.playback_hint'), icon: Icons.playCircle },
		{ id: 'hotkeys', label: t('settings.tabs.hotkeys'), hint: t('settings.tabs.hotkeys_hint'), icon: Icons.keyboard },
		{ id: 'data', label: t('settings.tabs.data'), hint: t('settings.tabs.data_hint'), icon: Icons.database },
		{ id: 'about', label: t('settings.tabs.about'), hint: t('settings.tabs.about_hint'), icon: Icons.info }
	]);

	const LABEL =
		'mb-2 px-1 font-sans text-[11px] font-semibold uppercase tracking-[0.09em] text-neutral-500 dark:text-neutral-400';
	const CARD =
		'divide-y divide-black/[0.05] overflow-hidden rounded-2xl border border-white/65 bg-white/58 shadow-[0_8px_24px_rgba(15,15,24,0.045),inset_0_1px_0_rgba(255,255,255,0.75)] dark:divide-white/[0.06] dark:border-white/[0.1] dark:bg-white/[0.045] dark:shadow-[0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.05)]';

	let tab = $state<TabId>('general');
	let bodyScroller = $state<HTMLElement | null>(null);

	function selectTab(next: TabId) {
		if (tab === next) return;
		if (pillVisible && pillWidth > 0 && !pillAnimated) {
			pillAnimated = true;
		}
		tab = next;
		if (bodyScroller) bodyScroller.scrollTop = 0;
		tick().then(syncTabPill);
	}

	// --- Shared-element sliding active pill + translucent hover pill on Top Pill Bar ---
	const tabNodes = new Map<TabId, HTMLButtonElement>();
	let pillLeft = $state(0);
	let pillWidth = $state(0);
	let pillVisible = $state(false);
	let pillAnimated = $state(false);

	let hoverTab = $state<TabId | null>(null);
	let hoverLeft = $state(0);
	let hoverWidth = $state(0);
	let hoverAnimated = $state(false);

	function syncTabPill() {
		const el = tabNodes.get(tab);
		if (!el || !el.isConnected) {
			pillVisible = false;
			return;
		}
		const w = el.offsetWidth;
		const l = el.offsetLeft;
		if (w <= 0) {
			pillVisible = false;
			return;
		}
		pillLeft = l;
		pillWidth = w;
		pillVisible = true;
		if (!pillAnimated && ui.settingsOpen) {
			requestAnimationFrame(() => {
				if (ui.settingsOpen && pillVisible && pillWidth > 0) {
					pillAnimated = true;
				}
			});
		}
	}

	function setHoverTab(next: TabId | null) {
		hoverTab = next;
		if (!next) return;
		const el = tabNodes.get(next);
		if (!el || !el.isConnected) return;
		const w = el.offsetWidth;
		if (w <= 0) return;
		hoverLeft = el.offsetLeft;
		hoverWidth = w;
		if (!hoverAnimated) {
			requestAnimationFrame(() => {
				hoverAnimated = true;
			});
		}
	}

	function registerTabBtn(node: HTMLButtonElement, id: TabId) {
		tabNodes.set(id, node);
		const ro = new ResizeObserver(() => {
			if (id === tab) syncTabPill();
		});
		ro.observe(node);
		if (id === tab) requestAnimationFrame(syncTabPill);
		return {
			update(nextId: TabId) {
				if (nextId !== id) {
					tabNodes.delete(id);
					id = nextId;
					tabNodes.set(id, node);
				}
			},
			destroy() {
				ro.disconnect();
				if (tabNodes.get(id) === node) tabNodes.delete(id);
			}
		};
	}

	function observeTabTrack(node: HTMLElement) {
		const ro = new ResizeObserver(() => syncTabPill());
		ro.observe(node);
		return {
			destroy() {
				ro.disconnect();
			}
		};
	}

	$effect(() => {
		void tab;
		void currentLocale.id;
		void custom.fontSans;
		void custom.fontHeading;
		if (!ui.settingsOpen) {
			pillVisible = false;
			pillAnimated = false;
			hoverAnimated = false;
			hoverTab = null;
			return;
		}
		tick().then(() => {
			requestAnimationFrame(syncTabPill);
		});
		const onResize = () => syncTabPill();
		window.addEventListener('resize', onResize);
		if (typeof document !== 'undefined' && 'fonts' in document) {
			document.fonts.ready.then(() => {
				if (ui.settingsOpen) syncTabPill();
			});
		}
		return () => {
			window.removeEventListener('resize', onResize);
		};
	});

	const currentLocaleLabel = $derived(
		LOCALES.find((l) => l.id === currentLocale.id)?.nativeLabel ?? currentLocale.id
	);
	let langOpen = $state(false);
	let settings = $state<Record<string, string>>({});
	let proxyInput = $state('');
	const BLOCKED_PREVIEW = 5;
	let showAllBlocked = $state(false);

	// Live Greeting Preview for General Tab
	const greetingHour = new Date().getHours();
	const greetingPeriod = $derived<'morning' | 'noon' | 'afternoon' | 'evening'>(
		greetingHour >= 5 && greetingHour < 11
			? 'morning'
			: greetingHour >= 11 && greetingHour < 14
				? 'noon'
				: greetingHour >= 14 && greetingHour < 18
					? 'afternoon'
					: 'evening'
	);
	const greetingBase = $derived.by(() => {
		if (currentLocale.id === 'vi') {
			if (greetingHour >= 5 && greetingHour < 11) return 'Chào buổi sáng';
			if (greetingHour >= 11 && greetingHour < 14) return 'Chào buổi trưa';
			if (greetingHour >= 14 && greetingHour < 18) return 'Chào buổi chiều';
			return 'Chào buổi tối';
		}
		const key: TranslationKey =
			greetingHour < 5
				? 'home.good_night'
				: greetingHour < 12
					? 'home.good_morning'
					: greetingHour < 18
						? 'home.good_afternoon'
						: 'home.good_evening';
		return t(key);
	});
	const greetingDisplay = $derived.by(() => {
		const customName = appearance.displayName.trim();
		return customName ? `${greetingBase}, ${customName}` : greetingBase;
	});

	const tabDurationMs = $derived(
		appearance.motionPace === 'minimal' ? 0 : appearance.motionPace === 'snappy' ? 120 : 200
	);

	// Audio Output Device Discovery (safely falls back to system default)
	type AudioDeviceOption = { id: string; label: string };
	const DEFAULT_AUDIO_DEVICE: AudioDeviceOption = {
		id: 'auto',
		label: 'Mặc định hệ thống (libmpv)'
	};
	let audioDevices = $state<AudioDeviceOption[]>([DEFAULT_AUDIO_DEVICE]);
	let refreshingDevices = $state(false);
	const selectedAudioDeviceLabel = $derived(
		audioDevices.find((d) => d.id === appearance.audioDevice)?.label ?? DEFAULT_AUDIO_DEVICE.label
	);

	async function refreshAudioDevices(notify = false) {
		refreshingDevices = true;
		try {
			const next: AudioDeviceOption[] = [DEFAULT_AUDIO_DEVICE];
			if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
				const raw = await navigator.mediaDevices.enumerateDevices();
				const seen = new Set<string>(['auto', 'default', 'communications']);
				for (const dev of raw) {
					if (dev.kind !== 'audiooutput') continue;
					const id = dev.deviceId || '';
					const label = dev.label?.trim();
					if (!id || seen.has(id) || !label) continue;
					seen.add(id);
					next.push({ id, label });
				}
			}
			audioDevices = next;
			if (!next.some((d) => d.id === appearance.audioDevice)) {
				setAppearance({ audioDevice: 'auto' });
			}
			if (notify) {
				toast.success(
					next.length > 1
						? `Đã cập nhật ${next.length - 1} thiết bị âm thanh`
						: 'Đang sử dụng ngõ ra âm thanh mặc định'
				);
			}
		} catch {
			audioDevices = [DEFAULT_AUDIO_DEVICE];
			if (notify) toast('Đang dùng thiết bị mặc định hệ thống');
		} finally {
			setTimeout(() => {
				refreshingDevices = false;
			}, 260);
		}
	}

	async function copyBlocked() {
		try {
			await copyText(JSON.stringify(blocked.artists, null, 2));
			toast(t('toasts.blocked_copied', { count: blocked.artists.length }));
		} catch {
			toast(t('toasts.could_not_copy_link'));
		}
	}

	let loaded = $state(false);
	let clearing = $state(false);
	let clearSweepKey = $state(0);

	// Storage stats & Donut chart hover state
	let storageStats = $state<api.StorageStats | null>(null);
	let loadingStorage = $state(false);
	let backupBusy = $state(false);
	let hoveredStorage = $state<'cover' | 'audio' | 'data' | null>(null);
	let donutAnimKey = $state(0);

	async function refreshStorageStats() {
		loadingStorage = true;
		try {
			storageStats = await api.getStorageStats();
		} catch {
			// Non-fatal
		} finally {
			loadingStorage = false;
		}
	}

	function formatBytes(bytes: number): string {
		if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
		if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
		if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
		return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
	}

	const DONUT_R = 46;
	const DONUT_C = 2 * Math.PI * DONUT_R;

	const storageSegments = $derived.by(() => {
		const s = storageStats;
		const coverBytes = s?.coverBytes ?? 0;
		const audioBytes = s?.audioBytes ?? 0;
		const appDataBytes = s?.appDataBytes ?? 0;
		const sum = coverBytes + audioBytes + appDataBytes;
		if (!s || sum <= 0) {
			const cLen = DONUT_C * 0.34;
			const aLen = DONUT_C * 0.33;
			const dLen = DONUT_C - cLen - aLen;
			return {
				coverPct: 34,
				audioPct: 33,
				dataPct: 33,
				cacheTotal: 0,
				arcs: [
					{ id: 'cover' as const, label: 'Ảnh bìa', bytes: 0, pct: 34, len: cLen, offset: 0, color: '#38bdf8', dotClass: 'bg-sky-400' },
					{ id: 'audio' as const, label: 'Đệm âm thanh', bytes: 0, pct: 33, len: aLen, offset: -cLen, color: 'var(--primary)', dotClass: 'bg-primary' },
					{ id: 'data' as const, label: 'Dữ liệu App', bytes: 0, pct: 33, len: dLen, offset: -(cLen + aLen), color: '#10b981', dotClass: 'bg-emerald-500' }
				]
			};
		}
		const coverPct = Math.max(4, Math.round((coverBytes / sum) * 100));
		const audioPct = Math.max(4, Math.round((audioBytes / sum) * 100));
		const dataPct = Math.max(4, 100 - coverPct - audioPct);
		const normSum = coverPct + audioPct + dataPct;
		const cLen = (coverPct / normSum) * DONUT_C;
		const aLen = (audioPct / normSum) * DONUT_C;
		const dLen = Math.max(0, DONUT_C - cLen - aLen);

		return {
			coverPct,
			audioPct,
			dataPct,
			cacheTotal: coverBytes + audioBytes,
			arcs: [
				{ id: 'cover' as const, label: 'Ảnh bìa', bytes: coverBytes, pct: coverPct, len: cLen, offset: 0, color: '#38bdf8', dotClass: 'bg-sky-400' },
				{ id: 'audio' as const, label: 'Đệm âm thanh', bytes: audioBytes, pct: audioPct, len: aLen, offset: -cLen, color: 'var(--primary)', dotClass: 'bg-primary' },
				{ id: 'data' as const, label: 'Dữ liệu App', bytes: appDataBytes, pct: dataPct, len: dLen, offset: -(cLen + aLen), color: '#10b981', dotClass: 'bg-emerald-500' }
			]
		};
	});

	async function pickLocalMusicFolder() {
		const picked = await openDialog({
			directory: true,
			multiple: false,
			title: 'Chọn thư mục nhạc cục bộ'
		});
		if (typeof picked === 'string' && picked.trim()) {
			await addLocalFolder(picked);
			toast.success('Đã thêm thư mục nhạc cục bộ');
		}
	}

	async function handleExportBackup() {
		if (backupBusy) return;
		const dateStamp = new Date().toISOString().slice(0, 10);
		const target = await saveDialog({
			title: 'Xuất sao lưu thư viện & cài đặt Reflux',
			defaultPath: `Reflux_Backup_${dateStamp}.json`,
			filters: [{ name: 'JSON Backup', extensions: ['json'] }]
		});
		if (!target) return;
		backupBusy = true;
		try {
			const frontendPayload = {
				personal: getPersonalBackupSnapshot(),
				themeId: theme.id,
				custom: JSON.parse(JSON.stringify(custom)),
				appearance: JSON.parse(JSON.stringify(appearance))
			};
			await api.exportBackupFile(target, frontendPayload);
			toast.success('Đã xuất tệp sao lưu thành công');
		} catch (e) {
			toast.error(String(e));
		} finally {
			backupBusy = false;
		}
	}

	async function handleImportBackup() {
		if (backupBusy) return;
		const picked = await openDialog({
			multiple: false,
			title: 'Nhập tệp sao lưu Reflux (.json)',
			filters: [{ name: 'JSON Backup', extensions: ['json'] }]
		});
		if (typeof picked !== 'string' || !picked.trim()) return;
		backupBusy = true;
		try {
			const fe = await api.importBackupFile(picked);
			if (fe && typeof fe === 'object') {
				if ('personal' in fe) restorePersonalFromBackup(fe.personal);
				restoreThemeFromBackup({
					themeId: fe.themeId,
					custom: fe.custom,
					appearance: fe.appearance
				});
			}
			await load();
			toast.success('Đã phục hồi thư viện & cài đặt thành công');
		} catch (e) {
			toast.error(String(e));
		} finally {
			backupBusy = false;
		}
	}

	$effect(() => {
		if (!ui.settingsOpen) return;
		untrack(() => {
			if (
				ui.settingsFocus &&
				ui.settingsFocus !== 'devices' &&
				ui.settingsFocus !== 'karaoke' &&
				ui.settingsFocus !== 'scrobbling' &&
				ui.settingsFocus !== 'limusic'
			) {
				tab = 'playback';
				const id = `settings-${ui.settingsFocus}`;
				ui.settingsFocus = null;
				load().then(tick).then(() => {
					document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
				});
			} else {
				ui.settingsFocus = null;
				load();
			}
		});
	});

	$effect(() => {
		if (ui.settingsOpen && tab === 'data') {
			untrack(() => {
				donutAnimKey += 1;
				void refreshStorageStats();
				if (!local.scanned) void scanLocal();
			});
		} else if (ui.settingsOpen && tab === 'playback') {
			untrack(() => {
				void refreshAudioDevices(false);
			});
		}
	});

	// Interactive Live Lyrics Stage demo ticker (active ONLY while Playback tab is open)
	const DEMO_WORDS = ['Giữa', 'ngàn', 'giai', 'điệu', 'ngân', 'vang', 'trong', 'đêm'];
	const DEMO_WORD_MS = 520;
	let demoWordIdx = $state(2);
	let demoElapsedMs = $state(160);
	$effect(() => {
		if (!ui.settingsOpen || tab !== 'playback' || !appVisibility.visible) return;
		const totalMs = DEMO_WORDS.length * DEMO_WORD_MS;
		let startAt = performance.now() - 2 * DEMO_WORD_MS - 120;
		let raf = 0;
		function step(now: number) {
			const cycle = (now - startAt) % totalMs;
			demoWordIdx = Math.floor(cycle / DEMO_WORD_MS);
			demoElapsedMs = cycle % DEMO_WORD_MS;
			raf = requestAnimationFrame(step);
		}
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});

	const LYRICS_EFFECT_OPTIONS: { id: LyricsEffect; name: string; desc: string }[] = [
		{
			id: 'liquid-karaoke',
			name: 'Liquid Karaoke',
			desc: 'Quét sáng từng từ mượt mà kết hợp làm dịu các câu xung quanh.'
		},
		{
			id: 'soft-focus',
			name: 'Soft Focus',
			desc: 'Chuyển câu êm ái bằng độ nét và độ mờ dịu nhẹ.'
		},
		{
			id: 'spotlight',
			name: 'Spotlight',
			desc: 'Câu đang hát phóng lớn hơn nhẹ và sáng rõ.'
		},
		{
			id: 'clean-fade',
			name: 'Clean Fade',
			desc: 'Tối giản thuần túy, chuyển câu bằng fade và trượt nhẹ.'
		}
	];

	function stageWordStyle(isCurrent: boolean, isSung: boolean): string {
		const accentColor =
			isCurrent && appearance.lyricsEffect === 'liquid-karaoke'
				? 'color: var(--lyric-glow-color, var(--primary));'
				: '';
		if (!appearance.enhancedLyrics || (!isCurrent && !isSung)) return accentColor;
		if (appearance.lyricsAnim === 'none') {
			return `${accentColor} transform: translate3d(0,0,0); filter: none;`;
		}
		const tf = isCurrent
			? wordMotionTransform(
					appearance.lyricsAnim,
					appearance.lyricsAnimStrength,
					demoElapsedMs,
					DEMO_WORD_MS
				)
			: 'translate3d(0,0,0)';
		const progress01 = isCurrent ? Math.min(1, demoElapsedMs / DEMO_WORD_MS) : 1;
		const flt = wordGlowFilter(appearance.lyricsGlow, progress01, isCurrent, 'surface');
		return `${accentColor} transform: ${tf}; filter: ${flt}; will-change: transform, filter;`;
	}

	async function load() {
		try {
			const s = await api.getSettings();
			settings = s;
			proxyInput = s.proxy ?? '';
		} catch (e) {
			toast.error(String(e));
		}
		loaded = true;
	}

	const quality = $derived(settings.quality ?? 'HIGH');
	const historyOn = $derived(settings.enable_history !== 'false');
	const normalizeOn = $derived(settings.normalize_volume !== 'false');
	const crossfadeOn = $derived(settings.crossfade === 'true');
	const crossfadeSuspended = $derived(lt.role !== 'none');
	const crossfadeSecs = $derived.by(() => {
		const secs = Number(settings.crossfade_secs ?? '5');
		return Number.isFinite(secs) ? Math.min(12, Math.max(1, secs)) : 5;
	});
	const preventDuplicatesOn = $derived(settings.prevent_duplicates === 'true');
	const autoPauseOn = $derived(settings.auto_pause_other_audio === 'true');
	const stickyShuffleOn = $derived(settings.sticky_shuffle === 'true');
	const shuffleWholeOn = $derived(settings.shuffle_whole_queue === 'true');
	const trayOn = $derived(settings.close_to_tray !== 'false');
	const trackNotificationsOn = $derived(settings.track_notifications === 'true');
	const trackNotificationsFocusedOn = $derived(settings.track_notifications_focused === 'true');
	const playOnStartOn = $derived(settings.play_on_start === 'true');
	const autostartOn = $derived(settings.autostart === 'true');
	const startMinimizedOn = $derived(settings.start_minimized === 'true');
	const systemTitlebarOn = $derived(settings.native_chrome !== 'off');
	const systemTitlebarFixed = $derived(settings.native_chrome === 'overlay');
	const proxyActive = $derived(!!(settings.proxy ?? '').trim());

	const QUALITIES = [
		{ id: 'LOW', key: 'settings.playback.quality_low' },
		{ id: 'AUTO', key: 'settings.playback.quality_auto' },
		{ id: 'HIGH', key: 'settings.playback.quality_high' }
	] as const;
	const activeQualityIdx = $derived(Math.max(0, QUALITIES.findIndex((q) => q.id === quality)));
	const activeCacheLimitIdx = $derived(
		Math.max(0, CACHE_LIMIT_OPTIONS.indexOf(appearance.cacheLimitMb))
	);

	function formatCacheLimitLabel(mb: CacheLimitMb): string {
		if (mb === 0) return 'Không giới hạn';
		if (mb >= 1024) return `${mb / 1024} GB`;
		return `${mb} MB`;
	}

	function selectCacheLimit(mb: CacheLimitMb) {
		setAppearance({ cacheLimitMb: mb });
		void api.karaokeSetCacheLimitMb(mb).catch(() => {});
		toast.success(
			mb === 0 ? 'Đã gỡ giới hạn bộ nhớ đệm' : `Đã đặt trần bộ nhớ đệm ${formatCacheLimitLabel(mb)}`
		);
	}

	const LYRICS_SIZES: { id: LyricsFontSize; label: string }[] = [
		{ id: 'sm', label: 'Nhỏ' },
		{ id: 'md', label: 'Vừa' },
		{ id: 'lg', label: 'Lớn' }
	];
	const activeLyricsSizeIdx = $derived(
		Math.max(0, LYRICS_SIZES.findIndex((item) => item.id === appearance.lyricsFontSize))
	);

	const LYRICS_ALIGNS: { id: LyricsAlign; label: string }[] = [
		{ id: 'left', label: 'Trái' },
		{ id: 'center', label: 'Giữa' }
	];
	const activeLyricsAlignIdx = $derived(
		Math.max(0, LYRICS_ALIGNS.findIndex((item) => item.id === appearance.lyricsAlign))
	);

	// Dynamic Crossfade SVG curve coordinates (spans 0s..12s cleanly)
	const crossfadeCurve = $derived.by(() => {
		const effSecs = crossfadeOn ? crossfadeSecs : 0;
		const half = (effSecs / 12) * 96;
		const cx = 160;
		const x1 = +(cx - half).toFixed(1);
		const x2 = +(cx + half).toFixed(1);
		const outPath = `M 14 18 L ${x1} 18 C ${cx} 18, ${cx} 60, ${x2} 60 L 306 60`;
		const inPath = `M 14 60 L ${x1} 60 C ${cx} 60, ${cx} 18, ${x2} 18 L 306 18`;
		return {
			effSecs,
			x1,
			x2,
			spanW: Math.max(0, +(x2 - x1).toFixed(1)),
			outPath,
			inPath,
			outArea: `${outPath} L 306 68 L 14 68 Z`,
			inArea: `${inPath} L 306 68 L 14 68 Z`
		};
	});

	async function setQuality(q: string) {
		settings.quality = q;
		await api.setSetting('quality', q);
		await api.clearCaches();
		toast.success(t('toasts.quality_updated'));
	}

	async function setHistory(on: boolean) {
		settings.enable_history = on ? 'true' : 'false';
		await api.setSetting('enable_history', settings.enable_history);
	}

	async function setNormalize(on: boolean) {
		settings.normalize_volume = on ? 'true' : 'false';
		await api.setSetting('normalize_volume', settings.normalize_volume);
	}

	async function setCrossfade(on: boolean) {
		settings.crossfade = on ? 'true' : 'false';
		await api.setSetting('crossfade', settings.crossfade);
	}

	async function setCrossfadeSecs(secs: number) {
		settings.crossfade_secs = String(secs);
		await api.setSetting('crossfade_secs', settings.crossfade_secs);
	}

	async function setPreventDuplicates(on: boolean) {
		settings.prevent_duplicates = on ? 'true' : 'false';
		await api.setSetting('prevent_duplicates', settings.prevent_duplicates);
	}

	async function setAutoPause(on: boolean) {
		settings.auto_pause_other_audio = on ? 'true' : 'false';
		await api.setSetting('auto_pause_other_audio', settings.auto_pause_other_audio);
	}

	async function setStickyShuffle(on: boolean) {
		settings.sticky_shuffle = on ? 'true' : 'false';
		await api.setSetting('sticky_shuffle', settings.sticky_shuffle);
	}

	async function setShuffleWhole(on: boolean) {
		settings.shuffle_whole_queue = on ? 'true' : 'false';
		await api.setSetting('shuffle_whole_queue', settings.shuffle_whole_queue);
	}

	async function setTray(on: boolean) {
		settings.close_to_tray = on ? 'true' : 'false';
		await api.setSetting('close_to_tray', settings.close_to_tray);
	}

	async function setTrackNotifications(on: boolean) {
		settings.track_notifications = on ? 'true' : 'false';
		await api.setSetting('track_notifications', settings.track_notifications);
	}

	async function setTrackNotificationsFocused(on: boolean) {
		settings.track_notifications_focused = on ? 'true' : 'false';
		await api.setSetting('track_notifications_focused', settings.track_notifications_focused);
	}

	async function setSystemTitlebar(on: boolean) {
		const prev = win.chrome;
		settings.native_chrome = on ? 'on' : 'off';
		win.chrome = on ? 'on' : 'off';
		try {
			await api.setSetting('system_titlebar', on ? 'true' : 'false');
		} catch (e) {
			settings.native_chrome = prev;
			win.chrome = prev;
			toast.error(String(e));
		}
	}

	async function setPlayOnStart(on: boolean) {
		settings.play_on_start = on ? 'true' : 'false';
		await api.setSetting('play_on_start', settings.play_on_start);
	}

	async function setAutostart(on: boolean) {
		settings.autostart = on ? 'true' : 'false';
		try {
			await api.setSetting('autostart', settings.autostart);
		} catch (e) {
			settings.autostart = on ? 'false' : 'true';
			toast.error(String(e));
		}
	}

	async function setStartMinimized(on: boolean) {
		settings.start_minimized = on ? 'true' : 'false';
		try {
			await api.setSetting('start_minimized', settings.start_minimized);
		} catch (e) {
			settings.start_minimized = on ? 'false' : 'true';
			toast.error(String(e));
		}
	}

	async function saveProxy() {
		settings.proxy = proxyInput.trim();
		await api.setSetting('proxy', settings.proxy);
		toast.success(t('toasts.proxy_saved'));
	}

	async function doClearCaches() {
		clearing = true;
		try {
			await api.clearCaches();
			await refreshStorageStats();
			clearSweepKey += 1;
			donutAnimKey += 1;
			toast.success(t('toasts.caches_cleared'));
		} finally {
			clearing = false;
		}
	}

	async function handleManualUpdateCheck() {
		const res = await checkForUpdatesInteractive();
		if (res.error) toast.error(res.message);
		else if (!updateState.available) toast(res.message);
	}
</script>

{#snippet row(o: {
	title: string;
	desc?: string;
	badge?: string;
	icon?: IconSvgElement;
	iconActive?: boolean;
	extra?: Snippet;
	control?: Snippet;
	below?: Snippet;
	tall?: boolean;
	dimmed?: boolean;
	indented?: boolean;
})}
	<div
		class="px-4 py-3.5 transition-opacity duration-200 {o.dimmed ? 'opacity-45' : ''} {o.indented
			? 'bg-black/[0.015] pl-7 dark:bg-white/[0.02]'
			: ''}"
	>
		<div class="flex {o.tall ? 'items-start' : 'items-center'} justify-between gap-4">
			<div class="flex min-w-0 flex-1 items-start gap-3">
				{#if o.icon}
					<div
						class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 {o.iconActive
							? 'bg-primary/14 text-primary'
							: 'bg-black/[0.05] text-neutral-500 dark:bg-white/[0.07] dark:text-neutral-400'}"
					>
						<HugeiconsIcon icon={o.icon} strokeWidth={2.15} class="size-[16px]" />
					</div>
				{/if}
				<div class="min-w-0 flex-1">
					<div class="flex flex-wrap items-center gap-2">
						<span class="text-sm font-medium">{o.title}</span>
						{#if o.badge}
							<span
								class="shrink-0 whitespace-nowrap rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary"
							>
								{o.badge}
							</span>
						{/if}
						{#if o.extra}{@render o.extra()}{/if}
					</div>
					{#if o.desc}
						<p class="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">{o.desc}</p>
					{/if}
				</div>
			</div>
			{#if o.control}
				<div class="shrink-0">{@render o.control()}</div>
			{/if}
		</div>
		{#if o.below}
			<div class="mt-3">{@render o.below()}</div>
		{/if}
	</div>
{/snippet}

<Dialog.Root bind:open={ui.settingsOpen}>
	<Dialog.Content
		data-settings-dialog
		showCloseButton={false}
		overlayClass="bg-black/25 backdrop-blur-md dark:bg-black/45"
		class="h-[min(700px,86vh)] w-[min(1060px,95vw)] max-w-none grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden rounded-3xl border border-white/65 bg-white/78 p-0 text-[#111114] shadow-[0_32px_90px_rgba(12,12,24,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] ring-0 backdrop-blur-2xl sm:max-w-none dark:border-white/15 dark:bg-[#12141E]/80 dark:text-white dark:shadow-[0_36px_96px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.08)]"
	>
		<Dialog.Title class="sr-only">{t('settings.title')}</Dialog.Title>
		<Dialog.Description class="sr-only">{t('settings.title')}</Dialog.Description>

		<!-- Subtle corner Liquid Mesh ambient glow -->
		<div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-3xl">
			<div
				class="absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-55 dark:opacity-35"
				style="background: radial-gradient(circle, oklch(0.84 0.12 var(--art-h) / 0.55) 0%, transparent 70%);"
			></div>
			<div
				class="absolute -bottom-28 -right-20 h-80 w-80 rounded-full opacity-45 dark:opacity-30"
				style="background: radial-gradient(circle, oklch(0.76 0.13 calc(var(--art-h) + 54) / 0.45) 0%, transparent 72%);"
			></div>
		</div>

		<div class="relative flex h-full min-h-0 w-full min-w-0 flex-col">
			<!-- Full-Width Top Header: Sliding-Pill Horizontal Navigation Bar + Top-Right Version Capsule & Close -->
			<header
				data-settings-header
				class="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] bg-white/38 px-5 py-3 dark:border-white/[0.08] dark:bg-white/[0.02]"
			>
				<nav
					aria-label={t('settings.title')}
					class="no-scrollbar -mx-1 -my-1 flex min-w-0 flex-1 items-center overflow-x-auto px-1 py-1"
				>
					<div
						use:observeTabTrack
						role="tablist"
						tabindex="-1"
						aria-label={t('settings.title')}
						onpointerleave={() => setHoverTab(null)}
						class="relative inline-flex flex-nowrap items-center gap-1 rounded-full border border-white/75 bg-white/62 p-1 shadow-[0_4px_16px_-6px_rgba(15,15,24,0.08),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl dark:border-white/[0.1] dark:bg-white/[0.05] dark:shadow-none"
					>
						<!-- Translucent Hover Ghost Pill -->
						{#if hoverWidth > 0}
							<span
								aria-hidden="true"
								class="settings-tab-pill-hover pointer-events-none absolute bottom-1 left-0 top-1 z-0 rounded-full bg-black/[0.06] dark:bg-white/[0.09] {hoverTab && hoverTab !== tab ? 'opacity-100' : 'opacity-0'}"
								class:is-animated={hoverAnimated}
								style="width: {hoverWidth}px; transform: translate3d({hoverLeft}px, 0, 0);"
							></span>
						{/if}

						<!-- Single Clean Zero-Overshoot Sliding Active Pill Indicator -->
						{#if pillVisible && pillWidth > 0}
							<span
								aria-hidden="true"
								class="settings-tab-pill-active pointer-events-none absolute bottom-1 left-0 top-1 z-[1] rounded-full bg-[#111114] shadow-xs dark:bg-white"
								class:is-animated={pillAnimated}
								style="width: {pillWidth}px; transform: translate3d({pillLeft}px, 0, 0);"
							></span>
						{/if}

						{#each TABS as tb (tb.id)}
							{@const active = tab === tb.id}
							<button
								use:registerTabBtn={tb.id}
								type="button"
								role="tab"
								onclick={() => selectTab(tb.id)}
								onpointerenter={() => setHoverTab(tb.id)}
								aria-selected={active}
								class="group relative z-10 flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs transition-[color,transform] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] {active
									? 'font-semibold text-white dark:text-[#111114]'
									: 'font-medium text-neutral-600 hover:text-[#111114] dark:text-neutral-300 dark:hover:text-white'}"
							>
								<HugeiconsIcon
									icon={tb.icon}
									size={15}
									strokeWidth={2.15}
									class="transition-transform duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] {active
										? 'scale-110 text-current'
										: 'text-neutral-500 group-hover:scale-105 group-hover:text-[#111114] dark:text-neutral-400 dark:group-hover:text-white'}"
								/>
								<span>{tb.label}</span>
							</button>
						{/each}
					</div>
				</nav>

				<!-- Right Cluster: Compact Version Capsule + Close Button -->
				<div class="flex shrink-0 items-center gap-2.5">
					<button
						type="button"
						onclick={() => {
							if (updateState.available) openUpdateModal();
							else selectTab('about');
						}}
						title={updateState.available
							? `Có bản cập nhật mới v${updateState.available.version} — nhấn để xem`
							: `${APP_NAME} v${APP_DISPLAY_VERSION} · ${APP_CHANNEL}`}
						class="liquid-glass-surface group relative flex shrink-0 cursor-pointer items-center gap-2 overflow-hidden rounded-full border px-3 py-1.5 text-left backdrop-blur-xl transition-[transform,border-color,background-color] duration-250 hover:scale-[1.02] active:scale-[0.98] {updateState.available
							? 'update-capsule-glow border-primary/55 bg-white/90 dark:border-primary/60 dark:bg-white/[0.12]'
							: tab === 'about'
								? 'border-primary/45 bg-white/86 ring-1 ring-primary/20 dark:border-primary/45 dark:bg-white/[0.12]'
								: 'border-white/75 bg-white/68 hover:border-primary/35 hover:bg-white/90 dark:border-white/14 dark:bg-white/[0.07] dark:hover:bg-white/[0.12]'}"
					>
						<img
							src={refluxIcon}
							alt={APP_NAME}
							class="size-5 shrink-0 object-contain drop-shadow-xs"
						/>
						<span class="font-heading text-xs font-bold tracking-tight text-[#111114] tabular-nums dark:text-white">
							{APP_NAME} v{APP_DISPLAY_VERSION}
						</span>
						{#if updateState.available}
							<UpdateBadge label="UPDATE" size="sm" />
						{:else}
							<span class="stable-release-badge stable-release-badge-sm inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-[1.5px] text-[9.5px] font-bold uppercase tracking-[0.07em]">
								<span aria-hidden="true" class="stable-release-dot size-1.5 rounded-full"></span>
								{APP_CHANNEL}
							</span>
						{/if}
					</button>

					<Dialog.Close
						aria-label={t('common.close')}
						title={t('common.close')}
						class="flex size-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/70 bg-white/68 text-neutral-600 shadow-xs backdrop-blur-md transition-[transform,background-color,color] duration-250 hover:scale-105 hover:bg-white hover:text-[#111114] active:scale-95 dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/[0.16] dark:hover:text-white"
					>
						<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-[17px]" />
					</Dialog.Close>
				</div>
			</header>

			<!-- Unified Scrollable Body Container with Smooth Tab Transition (~200ms GPU morph) -->
			<div bind:this={bodyScroller} use:smoothScroll class="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-6 py-5">
				{#key tab}
					<div in:liquidMorph={{ y: 8, startScale: 0.992, duration: tabDurationMs }} class="min-h-full">
						{#if tab === 'themes'}
							<AppearanceSettings />
						{:else if !loaded}
							<p class="text-sm text-muted-foreground">{t('common.loading')}</p>
						{:else if tab === 'general'}
							<!-- Tab 1: 12-Column Asymmetric Bento Grid for Workspace & Identity -->
							<div class="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
								<!-- Row 1 Left (7/12): Personalization, Radiant Greeting SVG & Floating Language Popover -->
								<section class="bento-reveal flex flex-col lg:col-span-7" style="--stagger: 0;">
									<h3 class={LABEL}>Cá nhân hóa</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between">
										<!-- Live Greeting Preview Strip with Time-of-Day Radiant SVG -->
										<div class="relative overflow-hidden bg-gradient-to-br from-primary/[0.08] via-white/40 to-transparent px-4 py-3.5 dark:from-primary/[0.12] dark:via-white/[0.03] dark:to-transparent">
											<div class="flex items-center justify-between gap-3">
												<div class="flex min-w-0 items-center gap-3">
													{#if auth.account?.signedIn && auth.account.thumbnail}
														<img
															src={thumb(auth.account.thumbnail, 96)}
															alt=""
															class="size-10 shrink-0 rounded-full object-cover shadow-sm ring-2 ring-white/75 dark:ring-white/20"
														/>
													{:else}
														<div class="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/14 text-primary ring-2 ring-white/65 dark:ring-white/15">
															<HugeiconsIcon icon={Icons.userStar} strokeWidth={2.15} class="size-5" />
														</div>
													{/if}
													<div class="min-w-0">
														<div class="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-primary">
															<span>Lời chào Trang chủ</span>
															{#if !appearance.showHomeGreeting}
																<span class="rounded-full bg-black/[0.06] px-1.5 py-[1px] text-[9px] text-neutral-500 dark:bg-white/10 dark:text-neutral-300">
																	Đang ẩn
																</span>
															{/if}
														</div>
														<div
															class="mt-0.5 truncate font-heading text-lg font-bold tracking-tight text-[#111114] transition-opacity duration-200 dark:text-white {appearance.showHomeGreeting
																? 'opacity-100'
																: 'opacity-45'}"
														>
															{greetingDisplay}
														</div>
													</div>
												</div>

												<!-- Time-of-day Celestial SVG Icon -->
												<div
													aria-hidden="true"
													class="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-white/70 bg-white/60 shadow-2xs dark:border-white/10 dark:bg-white/[0.06]"
												>
													{#if greetingPeriod === 'morning' || greetingPeriod === 'noon'}
														<svg viewBox="0 0 32 32" class="size-7" fill="none">
															<circle cx="16" cy="16" r="6" fill="#f59e0b" class="si-anim si-breathe" />
															<g stroke="#f59e0b" stroke-width="2" stroke-linecap="round" class="si-anim si-spin-slow">
																<line x1="16" y1="4" x2="16" y2="7" />
																<line x1="16" y1="25" x2="16" y2="28" />
																<line x1="4" y1="16" x2="7" y2="16" />
																<line x1="25" y1="16" x2="28" y2="16" />
																<line x1="7.5" y1="7.5" x2="9.7" y2="9.7" />
																<line x1="22.3" y1="22.3" x2="24.5" y2="24.5" />
																<line x1="24.5" y1="7.5" x2="22.3" y2="9.7" />
																<line x1="9.7" y1="22.3" x2="7.5" y2="24.5" />
															</g>
														</svg>
													{:else if greetingPeriod === 'afternoon'}
														<svg viewBox="0 0 32 32" class="size-7" fill="none">
															<defs>
																<linearGradient id="sunsetGrad" x1="0" y1="0" x2="0" y2="1">
																	<stop offset="0%" stop-color="#fb923c" />
																	<stop offset="100%" stop-color="#f43f5e" />
																</linearGradient>
															</defs>
															<path d="M9 19a7 7 0 0 1 14 0" fill="url(#sunsetGrad)" class="si-anim si-float-y" />
															<line x1="5" y1="21" x2="27" y2="21" stroke="#fb923c" stroke-width="2" stroke-linecap="round" />
															<line x1="9" y1="25" x2="23" y2="25" stroke="currentColor" stroke-opacity="0.3" stroke-width="1.8" stroke-linecap="round" />
															<line x1="16" y1="6" x2="16" y2="9" stroke="#fb923c" stroke-width="2" stroke-linecap="round" class="si-anim si-breathe" />
														</svg>
													{:else}
														<svg viewBox="0 0 32 32" class="size-7" fill="none">
															<path
																d="M21.8 19.6A8 8 0 0 1 12.4 10.2a8 8 0 1 0 9.4 9.4Z"
																fill="#818cf8"
																class="si-anim si-moon-sway"
															/>
															<circle cx="22.5" cy="9.5" r="1.4" fill="#c7d2fe" class="si-anim si-twinkle" />
															<circle cx="25" cy="14" r="1" fill="#a5b4fc" class="si-anim si-twinkle si-twinkle-delay" />
														</svg>
													{/if}
												</div>
											</div>
										</div>

										{@render row({
											title: 'Gọi bạn là...',
											desc: 'Xuất hiện thân mật trong lời chào theo khung giờ ở Trang chủ.',
											icon: Icons.user,
											iconActive: !!appearance.displayName.trim(),
											control: displayNameInput
										})}
										{@render row({
											title: 'Hiện lời chào trên Trang chủ',
											desc: 'Tắt nếu muốn giao diện mở đầu tập trung trực tiếp vào âm nhạc.',
											control: showHomeGreetingSwitch
										})}
										{@render row({
											title: t('settings.general.language'),
											desc: t('settings.general.language_hint'),
											icon: Icons.globe,
											iconActive: true,
											extra: languageIllust,
											control: languageTrigger
										})}
									</div>
								</section>

								<!-- Row 1 Right (5/12): Notifications + Sliding Mini Glass Toast Preview -->
								<section class="bento-reveal flex flex-col lg:col-span-5" style="--stagger: 1;">
									<h3 class={LABEL}>Thông báo</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between">
										<!-- Fixed-Height Sliding Frosted Notification Toast Preview (Zero Layout Shift, Clean Rounded Corners) -->
										<div class="bg-black/[0.018] px-4 py-3.5 dark:bg-white/[0.02]">
											<div class="mb-2 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
												<span>Xem trước</span>
												<span class="inline-flex items-center gap-1.5 {trackNotificationsOn ? 'text-primary' : 'text-neutral-400'}">
													{#if trackNotificationsOn}
														<span aria-hidden="true" class="relative flex size-2 items-center justify-center">
															<span class="si-anim si-tray-ring absolute inline-flex h-full w-full rounded-full bg-primary/50"></span>
															<span class="si-anim notif-live-dot relative size-1.5 rounded-full bg-primary"></span>
														</span>
													{/if}
													{!trackNotificationsOn
														? 'Đang tắt'
														: trackNotificationsFocusedOn
															? 'Luôn hiện'
															: 'Chỉ khi chạy nền'}
												</span>
											</div>
											<div class="relative min-h-[66px] p-1">
												<div
													class="flex items-center gap-3 overflow-hidden rounded-2xl border border-black/[0.06] bg-white/94 p-2.5 shadow-[0_4px_14px_-6px_rgba(15,15,24,0.12)] transition-[transform,opacity] duration-300 ease-[var(--ease-spring)] dark:border-white/[0.12] dark:bg-[#191D2B]/94 dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45)] {trackNotificationsOn
														? 'translate-x-0 scale-100 opacity-100'
														: 'translate-x-4 scale-[0.96] opacity-35'}"
												>
													{#if playback.now?.thumbnail}
														<img
															src={thumb(playback.now.thumbnail, 80)}
															alt=""
															class="size-10 shrink-0 rounded-xl object-cover shadow-xs"
														/>
													{:else}
														<img
															src={refluxIcon}
															alt=""
															class="size-10 shrink-0 rounded-xl object-contain"
														/>
													{/if}
													<div class="min-w-0 flex-1">
														<div class="text-[9.5px] font-bold uppercase tracking-wider text-primary">
															Reflux • Đang phát
														</div>
														<div class="truncate font-heading text-xs font-bold text-[#111114] dark:text-white">
															{playback.now?.title ?? 'Sweetest Escape'}
														</div>
														<div class="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
															{playback.now?.artists ?? 'TOMORROW X TOGETHER'}
														</div>
													</div>
												</div>
											</div>
										</div>

										{@render row({
											title: t('settings.general.track_notifications'),
											desc: t('settings.general.track_notifications_hint'),
											control: trackNotificationsSwitch
										})}
										{@render row({
											title: t('settings.general.track_notifications_focused'),
											desc: t('settings.general.track_notifications_focused_hint'),
											control: trackNotificationsFocusedSwitch,
											dimmed: !trackNotificationsOn,
											indented: true
										})}
									</div>
								</section>

								<!-- Row 2 Left (5/12): Activity & Listening Flow with Rhythmic Wave SVG -->
								<section class="bento-reveal flex flex-col lg:col-span-5" style="--stagger: 2;">
									<h3 class={LABEL}>{t('settings.sections.activity')}</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between">
										<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2.5 dark:bg-white/[0.02]">
											<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
												{playOnStartOn ? 'Phát tiếp' : 'Mở mặc định'}
											</span>
											<svg
												viewBox="0 0 120 20"
												class="h-5 w-28 overflow-hidden"
												style="mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent); -webkit-mask-image: linear-gradient(90deg, transparent, black 12%, black 88%, transparent);"
												fill="none"
												aria-hidden="true"
											>
												<g class="si-anim" class:si-wave-flow={historyOn || playOnStartOn}>
													<path
														d="M -32 10 C -28 2, -20 2, -16 10 C -12 18, -4 18, 0 10 C 4 2, 12 2, 16 10 C 20 18, 28 18, 32 10 C 36 2, 44 2, 48 10 C 52 18, 60 18, 64 10 C 68 2, 76 2, 80 10 C 84 18, 92 18, 96 10 C 100 2, 108 2, 112 10 C 116 18, 124 18, 128 10 C 132 2, 140 2, 144 10 C 148 18, 156 18, 160 10"
														stroke={historyOn || playOnStartOn ? 'var(--primary)' : 'currentColor'}
														stroke-opacity={historyOn || playOnStartOn ? '0.88' : '0.25'}
														stroke-width="2"
														stroke-linecap="round"
													/>
												</g>
											</svg>
										</div>
										{@render row({
											title: 'Ghi lại hành trình nghe',
											desc: t('settings.playback.play_history_hint'),
											icon: Icons.history,
											iconActive: historyOn,
											control: historySwitch
										})}
										{@render row({
											title: t('settings.general.play_on_start'),
											desc: t('settings.general.play_on_start_hint'),
											icon: Icons.playCircle,
											iconActive: playOnStartOn,
											control: playOnStartSwitch
										})}
									</div>
								</section>

								<!-- Row 2 Right (7/12): Desktop Presence + Animated Taskbar Tray SVG (Zero Layout Shift) -->
								<section class="bento-reveal flex flex-col lg:col-span-7" style="--stagger: 3;">
									<h3 class={LABEL}>{t('settings.sections.system')}</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between">
										<!-- Mini Windows Desktop & Taskbar Tray Illustration -->
										<div class="group/tray flex items-center justify-between gap-4 bg-black/[0.015] px-4 py-2.5 dark:bg-white/[0.02]">
											<div class="min-w-0">
												<div class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
													Khay hệ thống
												</div>
												<div class="mt-0.5 text-xs font-medium text-[#111114] dark:text-white">
													{trayOn ? 'Giữ nhạc chạy êm trong khay hệ thống' : 'Thoát hoàn toàn khi đóng cửa sổ'}
												</div>
											</div>
											<svg viewBox="0 0 112 44" class="h-10 w-28 shrink-0" fill="none" aria-hidden="true">
												<rect x="2" y="2" width="108" height="40" rx="8" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.14" />
												<!-- Taskbar bottom strip -->
												<rect x="6" y="31" width="100" height="8" rx="3" fill="currentColor" fill-opacity="0.1" />
												<!-- App window floating + gentle tray tuck motion -->
												<g class="transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] {trayOn ? 'group-hover/tray:translate-x-[3px] group-hover/tray:translate-y-[2px]' : ''}">
													<rect
														x="16"
														y="7"
														width="38"
														height="21"
														rx="4"
														fill="var(--primary)"
														fill-opacity={trayOn ? '0.2' : '0.12'}
														stroke="var(--primary)"
														stroke-opacity={trayOn ? '0.6' : '0.3'}
														class="si-anim"
														class:si-tray-window={trayOn}
													/>
												</g>
												<!-- Expanding soft halo ring in tray when active -->
												{#if trayOn}
													<circle
														cx="92"
														cy="35"
														r="4.2"
														stroke="var(--primary)"
														stroke-opacity="0.65"
														stroke-width="1.2"
														class="si-anim si-tray-ring"
													/>
												{/if}
												<!-- System tray Reflux disc dot -->
												<circle
													cx={trayOn ? 92 : 35}
													cy={trayOn ? 35 : 17.5}
													r="3.2"
													fill={trayOn ? 'var(--primary)' : 'currentColor'}
													fill-opacity={trayOn ? '1' : '0.35'}
													class="si-anim transition-all duration-300 ease-[var(--ease-spring)]"
													class:si-tray-dot={trayOn}
												/>
											</svg>
										</div>

										{@render row({
											title: t('settings.general.close_to_tray'),
											desc: t('settings.general.close_to_tray_hint'),
											icon: Icons.pip,
											iconActive: trayOn,
											control: traySwitch
										})}
										{@render row({
											title: t('settings.general.autostart'),
											desc: t('settings.general.autostart_hint'),
											icon: Icons.cpu,
											iconActive: autostartOn,
											control: autostartSwitch
										})}
										{@render row({
											title: t('settings.general.start_minimized'),
											desc: t('settings.general.start_minimized_hint'),
											control: startMinimizedSwitch,
											dimmed: !autostartOn,
											indented: true
										})}
									</div>
								</section>

								<!-- Row 3 Full Width (12/12): Interactive Window Frame Card Picker (no redundant switch) -->
								{#if !systemTitlebarFixed}
									<section class="bento-reveal flex flex-col lg:col-span-12" style="--stagger: 4;">
										<h3 class={LABEL}>{t('settings.general.system_titlebar')}</h3>
										<div data-settings-card class="{CARD} p-4">
											<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
												<div class="flex items-center gap-2.5">
													<div class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/14 text-primary">
														<HugeiconsIcon icon={Icons.layoutPanel} strokeWidth={2.15} class="size-[16px]" />
													</div>
													<div>
														<div class="text-sm font-medium">Chọn kiểu khung hiển thị cửa sổ</div>
														<p class="text-xs text-muted-foreground">{t('settings.general.system_titlebar_hint')}</p>
													</div>
												</div>
												<div class="flex items-center gap-2.5">
													<span class="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-white/[0.08] dark:text-neutral-300">
														{systemTitlebarOn ? 'Khung chuẩn Windows' : 'Kính tràn viền Reflux'}
													</span>
													<SettingsIllustration kind="window-frame" active={true} />
												</div>
											</div>
											{@render titlebarWireframes()}
										</div>
									</section>
								{/if}
							</div>
						{:else if tab === 'playback'}
							<!-- Tab 3: 12-Column Asymmetric Bento Grid for Audio & Lyrics Studio (100% Vietnamese) -->
							<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
								<!-- Left Column (5/12): libmpv Engine + Crossfade & Ducking + Queue + Blocked Artists -->
								<div class="flex flex-col gap-4 lg:col-span-5">
									<section class="bento-reveal" style="--stagger: 0;">
										<h3 class={LABEL}>{t('settings.sections.audio')}</h3>
										<div data-settings-card class={CARD}>
											<!-- Compact Hi-Fi Spectrum Header Strip -->
											<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
												<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
													libmpv Hi-Fi
												</span>
												<div class="flex items-center gap-2.5">
													<span class="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-semibold text-primary">
														{quality === 'HIGH' ? 'Chất lượng tối đa' : quality === 'LOW' ? 'Tiết kiệm' : 'Tự động'}
													</span>
													<SettingsIllustration
														kind="audio-eq"
														level={quality === 'LOW' ? 'low' : quality === 'AUTO' ? 'balanced' : 'high'}
														active={normalizeOn || quality !== 'LOW'}
													/>
												</div>
											</div>
											{@render row({
												title: t('settings.playback.audio_quality'),
												desc: t('settings.playback.audio_quality_hint'),
												below: qualityPicker
											})}
											{@render row({
												title: 'Thiết bị phát âm thanh',
												desc: 'Chọn ngõ ra loa hoặc tai nghe ưu tiên trên Windows.',
												below: audioDeviceSelect
											})}
											{@render row({
												title: t('settings.playback.normalize_volume'),
												desc: t('settings.playback.normalize_volume_hint'),
												control: normalizeSwitch,
												tall: true
											})}
											{@render row({
												title: 'Âm lượng mở đầu an toàn',
												desc: 'Giới hạn mức âm lượng tối đa khi mới mở ứng dụng để tránh giật mình.',
												control: safeStartupVolumeSwitch,
												tall: true
											})}
											<div
												class="smooth-collapse {appearance.safeStartupVolume ? 'is-open' : ''}"
												inert={!appearance.safeStartupVolume}
											>
												<div class="smooth-collapse-inner">
													<div class="flex items-center justify-between gap-3 border-t border-black/[0.05] bg-black/[0.015] px-4 py-2.5 pl-7 dark:border-white/[0.06] dark:bg-white/[0.02]">
														<span class="text-xs font-medium text-neutral-600 dark:text-neutral-300">
															Trần âm lượng khởi động
														</span>
														{@render safeStartupVolumeSlider()}
													</div>
												</div>
											</div>
										</div>
									</section>

									<section class="bento-reveal" style="--stagger: 1;">
										<h3 class={LABEL}>Chuyển bài</h3>
										<div data-settings-card class={CARD}>
											<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
												<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
													Giao thoa &amp; Chuyển tiếp
												</span>
												<SettingsIllustration kind="crossfade-mini" active={crossfadeOn} />
											</div>
											<div class="px-4 py-3.5">
												<div class="flex items-start justify-between gap-4">
													<div class="min-w-0 flex-1">
														<div class="flex flex-wrap items-center gap-2">
															<span class="text-sm font-medium">{t('settings.playback.crossfade')}</span>
															<span class="shrink-0 whitespace-nowrap rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
																{t('settings.themes.experimental')}
															</span>
														</div>
														<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
															{crossfadeSuspended
																? t('settings.playback.crossfade_lt_paused')
																: t('settings.playback.crossfade_hint')}
														</p>
													</div>
													<div class="shrink-0">{@render crossfadeSwitch()}</div>
												</div>

												<!-- Smooth CSS Grid Crossfade Slider Row -->
												<div
													class="smooth-collapse {crossfadeOn ? 'is-open' : ''}"
													inert={!crossfadeOn}
												>
													<div class="smooth-collapse-inner">
														<div class="mt-3 flex items-center justify-between gap-3 rounded-xl bg-black/[0.025] px-3 py-2 dark:bg-white/[0.03]">
															<span class="text-xs font-medium text-neutral-600 dark:text-neutral-300">
																{t('settings.playback.crossfade_duration')}
															</span>
															{@render crossfadeSlider()}
														</div>
													</div>
												</div>

												<!-- Upgraded Luminous Dual-Wave Crossfade Intersection SVG Envelope -->
												<div class="relative mt-3 overflow-hidden rounded-xl border border-black/[0.06] bg-white/55 p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
													<div class="mb-1 flex items-center justify-between text-[10.5px] font-semibold">
														<span class="text-neutral-500 dark:text-neutral-400">Đồ thị giao thoa mượt</span>
														<span class="text-primary tabular-nums">
															{crossfadeOn ? `Giao thoa ${crossfadeSecs} giây` : '0 giây • Chuyển trực tiếp'}
														</span>
													</div>
													<svg viewBox="0 0 320 76" class="h-[68px] w-full overflow-visible" role="img" aria-label="Biểu đồ vùng giao thoa Crossfade">
														<defs>
															<linearGradient id="cfFadeIn" x1="0" y1="0" x2="0" y2="1">
																<stop offset="0%" stop-color="var(--primary)" stop-opacity="0.3" />
																<stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02" />
															</linearGradient>
															<linearGradient id="cfFadeOut" x1="0" y1="0" x2="0" y2="1">
																<stop offset="0%" stop-color="currentColor" stop-opacity="0.14" />
																<stop offset="100%" stop-color="currentColor" stop-opacity="0.01" />
															</linearGradient>
														</defs>
														{#if crossfadeCurve.spanW > 2}
															<rect
																x={crossfadeCurve.x1}
																y="10"
																width={crossfadeCurve.spanW}
																height="58"
																rx="6"
																fill="var(--primary)"
																fill-opacity="0.1"
															/>
															<line x1={crossfadeCurve.x1} x2={crossfadeCurve.x1} y1="12" y2="66" stroke="var(--primary)" stroke-opacity="0.38" stroke-dasharray="3 3" />
															<line x1={crossfadeCurve.x2} x2={crossfadeCurve.x2} y1="12" y2="66" stroke="var(--primary)" stroke-opacity="0.38" stroke-dasharray="3 3" />
															<line x1="160" x2="160" y1="14" y2="66" stroke="var(--primary)" stroke-opacity="0.65" stroke-width="1.5" class="si-anim crossfade-scan" />
														{/if}
														<path d={crossfadeCurve.outArea} fill="url(#cfFadeOut)" />
														<path d={crossfadeCurve.inArea} fill="url(#cfFadeIn)" />
														<path
															d={crossfadeCurve.outPath}
															fill="none"
															stroke="currentColor"
															stroke-opacity="0.4"
															stroke-width="2"
															stroke-linecap="round"
														/>
														<path
															d={crossfadeCurve.inPath}
															fill="none"
															stroke="var(--primary)"
															stroke-opacity={crossfadeOn ? '0.45' : '0.9'}
															stroke-width="2.5"
															stroke-linecap="round"
														/>
														{#if crossfadeOn}
															<path
																d={crossfadeCurve.inPath}
																fill="none"
																stroke="var(--primary)"
																stroke-width="2.6"
																stroke-linecap="round"
																stroke-dasharray="10 14"
																class="si-anim si-dash-flow"
															/>
															<circle cx="160" cy="39" r="3.2" fill="var(--primary)" class="si-anim si-breathe" />
														{/if}
														<text x="16" y="12" class="fill-neutral-500 text-[9px] font-semibold dark:fill-neutral-400">
															Bài trước
														</text>
														<text x="304" y="12" text-anchor="end" fill="var(--primary)" class="text-[9px] font-bold">
															Bài tiếp theo
														</text>
													</svg>
												</div>
											</div>

											{#if !IS_MAC}
												<div class="px-4 py-3.5">
													<div class="flex items-start justify-between gap-4">
														<div class="min-w-0 flex-1">
															<div class="text-sm font-medium">{t('settings.playback.auto_pause_other_audio')}</div>
															<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
																{t('settings.playback.auto_pause_other_audio_hint')}
															</p>
														</div>
														<div class="shrink-0">{@render autoPauseSwitch()}</div>
													</div>
													<!-- Mini Dual-Channel Smart Ducking EQ Strip -->
													<div class="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-black/[0.05] bg-white/50 px-3 py-1.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
														<span class="text-[10.5px] font-semibold text-neutral-500 dark:text-neutral-400">
															{autoPauseOn ? 'Reflux chủ động nhường tiếng' : 'Phát song song cùng ứng dụng khác'}
														</span>
														<div class="flex items-end gap-2">
															<div class="flex h-4 items-end gap-[2px]" aria-hidden="true">
																<span class="si-anim w-[3px] rounded-full bg-primary transition-[height,opacity] duration-300 ease-[var(--ease-liquid)] {autoPauseOn ? 'h-1.5 opacity-60' : 'duck-bar-a h-3.5'}"></span>
																<span class="si-anim w-[3px] rounded-full bg-primary transition-[height,opacity] duration-300 ease-[var(--ease-liquid)] {autoPauseOn ? 'h-2 opacity-60' : 'duck-bar-b h-4'}"></span>
																<span class="si-anim w-[3px] rounded-full bg-primary transition-[height,opacity] duration-300 ease-[var(--ease-liquid)] {autoPauseOn ? 'h-1 opacity-60' : 'duck-bar-a h-2.5'}"></span>
															</div>
															<span class="text-[9px] font-bold text-neutral-400">/</span>
															<div class="flex h-4 items-end gap-[2px]" aria-hidden="true">
																<span class="si-anim w-[3px] rounded-full bg-amber-400 transition-[height,opacity] duration-300 ease-[var(--ease-liquid)] {autoPauseOn ? 'duck-bar-b h-3.5' : 'h-1.5 opacity-45'}"></span>
																<span class="si-anim w-[3px] rounded-full bg-amber-400 transition-[height,opacity] duration-300 ease-[var(--ease-liquid)] {autoPauseOn ? 'duck-bar-a h-4' : 'h-2 opacity-45'}"></span>
															</div>
														</div>
													</div>
												</div>
											{/if}

											{@render row({
												title: t('settings.playback.autoplay'),
												desc: t('settings.playback.autoplay_hint'),
												control: autoplaySwitch,
												tall: true
											})}
										</div>
									</section>

									<section class="bento-reveal" style="--stagger: 2;">
										<h3 class={LABEL}>Hàng đợi &amp; Trộn bài</h3>
										<div data-settings-card class={CARD}>
											<!-- Minimalist Dual-Ribbon Queue & Shuffle Flow Strip -->
											<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2.5 dark:bg-white/[0.02]">
												<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
													{stickyShuffleOn || shuffleWholeOn ? 'Trộn bài linh hoạt' : 'Phát theo thứ tự'}
												</span>
												<svg viewBox="0 0 88 20" class="h-5 w-20 shrink-0" fill="none" aria-hidden="true">
													<path
														d="M 4 5 H 26 C 36 5, 42 15, 52 15 H 84"
														stroke="var(--primary)"
														stroke-opacity={stickyShuffleOn || shuffleWholeOn ? '0.85' : '0.3'}
														stroke-width="1.8"
														stroke-linecap="round"
														stroke-dasharray={stickyShuffleOn || shuffleWholeOn ? '5 4' : 'none'}
														class="si-anim {stickyShuffleOn || shuffleWholeOn ? 'queue-flow-path' : ''}"
													/>
													<path
														d="M 4 15 H 26 C 36 15, 42 5, 52 5 H 84"
														stroke="currentColor"
														stroke-opacity={stickyShuffleOn || shuffleWholeOn ? '0.45' : '0.2'}
														stroke-width="1.6"
														stroke-linecap="round"
													/>
													<circle cx="82" cy="5" r="2" fill="var(--primary)" fill-opacity={stickyShuffleOn || shuffleWholeOn ? '0.9' : '0.35'} class="si-anim" class:si-breathe={stickyShuffleOn || shuffleWholeOn} />
													<circle cx="82" cy="15" r="2" fill="var(--primary)" fill-opacity={stickyShuffleOn || shuffleWholeOn ? '0.9' : '0.35'} class="si-anim" class:si-breathe={stickyShuffleOn || shuffleWholeOn} />
												</svg>
											</div>
											{@render row({
												title: t('settings.playback.prevent_duplicates'),
												desc: t('settings.playback.prevent_duplicates_hint'),
												control: dupSwitch,
												tall: true
											})}
											{@render row({
												title: t('settings.playback.sticky_shuffle'),
												desc: t('settings.playback.sticky_shuffle_hint'),
												control: stickyShuffleSwitch,
												tall: true
											})}
											{@render row({
												title: t('settings.playback.shuffle_whole_queue'),
												desc: t('settings.playback.shuffle_whole_queue_hint'),
												control: shuffleWholeSwitch,
												tall: true
											})}
										</div>
									</section>

									<section class="bento-reveal" style="--stagger: 3;">
										<h3 class={LABEL}>{t('settings.sections.blocked')}</h3>
										<div data-settings-card class={CARD}>
											<div class="flex items-center justify-between gap-3 bg-black/[0.015] px-4 py-2 dark:bg-white/[0.02]">
												<span class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-neutral-500 dark:text-neutral-400">
													Bộ lọc chặn
												</span>
												<SettingsIllustration kind="blocked-filter" active={blocked.artists.length > 0} />
											</div>
											{@render row({
												title: t('settings.playback.blocked_artists'),
												desc: t('settings.playback.blocked_artists_hint'),
												below: blockedList
											})}
										</div>
									</section>
								</div>

								<!-- Right Column (7/12): Unified Lyrics Studio (Live Stage + All Controls) & Sources -->
								<div class="flex flex-col gap-4 lg:col-span-7">
									<section id="settings-lyrics" class="bento-reveal" style="--stagger: 1;">
										<h3 class={LABEL}>Lời bài hát</h3>
										<div data-settings-card class={CARD}>
											<!-- Interactive Live Lyrics Stage (adapts cleanly to both Light & Dark Mode) -->
											<div class="relative overflow-hidden border-b border-black/[0.06] bg-gradient-to-br from-white/90 via-[#f2edfc]/92 to-[#eef3ff]/90 p-4 text-[#111114] dark:border-white/[0.08] dark:from-[#161928] dark:via-[#1c1a30] dark:to-[#121622] dark:text-white">
												<div
													aria-hidden="true"
													class="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full opacity-28 dark:opacity-45"
													style="background: radial-gradient(circle, var(--lyric-glow-color, var(--primary)) 0%, transparent 70%);"
												></div>
												<div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
													<span class="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.09em] text-neutral-600 dark:text-white/65">
														<HugeiconsIcon icon={Icons.mic} size={12} strokeWidth={2.15} />
														Xem trước
													</span>
													<div class="flex items-center gap-1.5">
														{#if appearance.enhancedLyricsLineSync}
															<span class="rounded-full bg-primary/14 px-2 py-0.5 text-[9.5px] font-bold text-primary">
																Khớp từng câu
															</span>
														{/if}
														<span class="rounded-full border border-black/[0.07] bg-white/75 px-2 py-0.5 text-[10px] font-semibold text-neutral-700 dark:border-white/10 dark:bg-white/10 dark:text-white/80">
															{LYRICS_EFFECT_OPTIONS.find((e) => e.id === appearance.lyricsEffect)?.name ?? 'Liquid Karaoke'}
														</span>
														<SettingsIllustration kind="lyrics-lines" subline={appearance.lyricsSubline} class="h-5 w-14" />
													</div>
												</div>

												<div
													class="relative z-10 flex min-h-[124px] flex-col justify-center gap-2.5 py-1 transition-[text-align] duration-200 {appearance.lyricsAlign === 'center'
														? 'items-center text-center'
														: 'items-start text-left'}"
												>
													<!-- Line 1 (Past) -->
													<div
														class="transition-opacity duration-250 {appearance.lyricsDimInactive
															? appearance.lyricsEffect === 'soft-focus'
																? 'opacity-30'
																: 'opacity-45'
															: 'opacity-85'}"
													>
														<div
															class="font-heading font-semibold text-[#111114]/75 dark:text-white/80 {appearance.lyricsFontSize === 'sm'
																? 'text-xs'
																: appearance.lyricsFontSize === 'lg'
																	? 'text-[15px]'
																	: 'text-[13px]'}"
														>
															Ánh phố đêm lướt nhẹ ngoài ô kính
														</div>
														{#if appearance.lyricsSubline}
															<div class="mt-0.5 text-[11px] italic text-neutral-500 dark:text-white/50">
																Night city lights gliding past the glass
															</div>
														{/if}
													</div>

													<!-- Line 2 (Active singing line with live word-by-word highlight/motion & glow) -->
													<div
														class="transition-transform duration-300 ease-[var(--ease-liquid)] {appearance.lyricsEffect === 'spotlight'
															? 'scale-[1.04]'
															: 'scale-100'}"
														style="transform-origin: {appearance.lyricsAlign === 'center' ? 'center' : 'left center'};"
													>
														<div
															class="flex flex-wrap gap-x-1.5 font-heading font-bold leading-snug {appearance.lyricsAlign === 'center'
																? 'justify-center'
																: 'justify-start'} {appearance.lyricsFontSize === 'sm'
																? 'text-sm'
																: appearance.lyricsFontSize === 'lg'
																	? 'text-xl'
																	: 'text-base'}"
														>
															{#each DEMO_WORDS as word, wIdx (word + wIdx)}
																{@const isSung = wIdx <= demoWordIdx}
																{@const isCurrent = wIdx === demoWordIdx}
																<span
																	class="inline-block {isCurrent
																		? 'text-[#111114] dark:text-white'
																		: isSung
																			? 'text-[#111114] dark:text-white'
																			: 'text-[#111114]/38 dark:text-white/42'}"
																	style={stageWordStyle(isCurrent, isSung)}
																>
																	{word}
																</span>
															{/each}
														</div>
														{#if appearance.lyricsSubline}
															<div class="mt-0.5 text-[11.5px] italic text-neutral-600 dark:text-white/70">
																Amidst a thousand melodies echoing in the night
															</div>
														{/if}
													</div>

													<!-- Line 3 (Upcoming) -->
													<div
														class="transition-opacity duration-250 {appearance.lyricsDimInactive
															? appearance.lyricsEffect === 'soft-focus'
																? 'opacity-28'
																: 'opacity-45'
															: 'opacity-85'}"
													>
														<div
															class="font-heading font-semibold text-[#111114]/75 dark:text-white/80 {appearance.lyricsFontSize === 'sm'
																? 'text-xs'
																: appearance.lyricsFontSize === 'lg'
																	? 'text-[15px]'
																	: 'text-[13px]'}"
														>
															Gói trọn phút giây lắng đọng dịu dàng
														</div>
														{#if appearance.lyricsSubline}
															<div class="mt-0.5 text-[11px] italic text-neutral-500 dark:text-white/50">
																Holding close every quiet gentle moment
															</div>
														{/if}
													</div>
												</div>
											</div>

											<!-- Lyric Motion Mode Selector -->
											<div class="p-4">
												<div class="mb-2.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
													Hiệu ứng chuyển động lời
												</div>
												<div class="grid grid-cols-2 gap-2.5" role="group" aria-label="Hiệu ứng lời bài hát">
													{#each LYRICS_EFFECT_OPTIONS as opt (opt.id)}
														{@const active = appearance.lyricsEffect === opt.id}
														<button
															type="button"
															onclick={() => setAppearance({ lyricsEffect: opt.id })}
															aria-pressed={active}
															class="flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-[background-color,border-color] duration-200 {active
																? 'border-primary/60 bg-primary/10 ring-1 ring-primary/25'
																: 'border-black/[0.06] bg-white/45 hover:bg-white/75 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.08]'}"
														>
															<span class="font-heading text-xs font-bold text-[#111114] dark:text-white">
																{opt.name}
															</span>
															<p class="line-clamp-2 text-[10.5px] leading-snug text-neutral-500 dark:text-neutral-400">
																{opt.desc}
															</p>
														</button>
													{/each}
												</div>
											</div>

											<div class="grid grid-cols-1 divide-y divide-black/[0.05] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06]">
												{@render row({
													title: 'Cỡ chữ lời bài hát',
													control: lyricsSizePicker
												})}
												{@render row({
													title: 'Căn lề lời bài hát',
													control: lyricsAlignPicker
												})}
											</div>

											{@render row({
												title: 'Làm dịu các câu chưa hát',
												desc: 'Giữ tâm điểm trọn vẹn vào dòng ca từ đang ngân lên.',
												control: lyricsDimSwitch
											})}
											{@render row({
												title: 'Dòng phiên âm & dịch phụ',
												desc: 'Hiện phiên âm Latinh (Hàn / Nhật / Trung) hoặc bản dịch ngắn ngay bên dưới.',
												control: lyricsSublineSwitch
											})}

											<EnhancedLyricsSettings embedded />
										</div>
									</section>

									<section class="bento-reveal" style="--stagger: 2;">
										<h3 class={LABEL}>Nguồn lời bài hát</h3>
										<LyricsSourcesSettings {settings} />
									</section>
								</div>
							</div>
						{:else if tab === 'hotkeys'}
							<GlobalHotkeysSettings />
						{:else if tab === 'data'}
							<!-- Tab 5: Balanced 12-Column Storage Donut + Cache Limit + Local Folders + Backup + Proxy -->
							<div class="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
								<!-- Row 1 Left (7/12): Interactive Donut Chart + Cache Limit Sliding Pill -->
								<section class="bento-reveal flex flex-col lg:col-span-7" style="--stagger: 0;">
									<h3 class={LABEL}>Bộ nhớ đệm</h3>
									<div data-settings-card class="{CARD} relative flex flex-1 flex-col justify-between overflow-hidden p-4">
										{#if clearSweepKey > 0}
											{#key clearSweepKey}
												<span
													aria-hidden="true"
													class="cache-sweep-beam pointer-events-none absolute inset-0 z-10"
												></span>
											{/key}
										{/if}

										<div class="flex flex-wrap items-center justify-between gap-3">
											<div>
												<div class="text-sm font-semibold text-[#111114] dark:text-white">
													Bộ nhớ đệm hiện tại:
													<span class="text-primary tabular-nums">
														{storageStats ? `~${formatBytes(storageSegments.cacheTotal)}` : '...'}
													</span>
												</div>
												<p class="mt-0.5 text-xs text-muted-foreground">
													Tổng dung lượng sử dụng: {storageStats ? formatBytes(storageStats.totalBytes) : '...'}
												</p>
											</div>
											<div class="flex shrink-0 items-center gap-2.5">
												<SettingsIllustration kind="cache-storage" />
												<Button
													variant="outline"
													size="sm"
													onclick={doClearCaches}
													disabled={clearing || loadingStorage}
													class="shrink-0 gap-1.5 rounded-full border-white/75 bg-white/75 px-3.5 text-xs font-semibold transition-transform hover:bg-white active:scale-95 dark:border-white/15 dark:bg-white/[0.08] dark:hover:bg-white/[0.15]"
												>
													<HugeiconsIcon icon={Icons.refresh} strokeWidth={2.15} class="size-3.5 {clearing ? 'animate-spin' : ''}" />
													<span>{clearing ? t('common.loading') : 'Dọn sạch bộ nhớ đệm'}</span>
												</Button>
											</div>
										</div>

										<div class="mt-4 flex flex-col items-center gap-5 sm:flex-row">
											<!-- Self-Drawing Interactive SVG Donut Chart -->
											<div class="relative size-[132px] shrink-0">
												{#key donutAnimKey}
													<svg viewBox="0 0 120 120" class="donut-enter size-full -rotate-90" role="img" aria-label="Biểu đồ vòng phân bổ dung lượng">
														<circle
															cx="60"
															cy="60"
															r="56"
															fill="none"
															stroke="var(--primary)"
															stroke-opacity="0.16"
															stroke-width="1.4"
															class="si-anim si-breathe"
														/>
														<circle
															cx="60"
															cy="60"
															r={DONUT_R}
															fill="none"
															stroke="currentColor"
															stroke-opacity="0.08"
															stroke-width="13"
														/>
														{#each storageSegments.arcs as arc (arc.id)}
															{@const isDimmed = hoveredStorage !== null && hoveredStorage !== arc.id}
															{@const isHot = hoveredStorage === arc.id}
															<circle
																cx="60"
																cy="60"
																r={DONUT_R}
																fill="none"
																stroke={arc.color}
																stroke-width={isHot ? 15.5 : 13}
																stroke-dasharray="{arc.len} {DONUT_C}"
																stroke-dashoffset={arc.offset}
																stroke-linecap="butt"
																opacity={isDimmed ? 0.28 : 1}
																class="transition-[opacity,stroke-dashoffset] duration-300 ease-[var(--ease-liquid)]"
															/>
														{/each}
													</svg>
												{/key}
												<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
													{#if hoveredStorage}
														{@const seg = storageSegments.arcs.find((a) => a.id === hoveredStorage)}
														{#if seg}
															<span class="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
																{seg.label}
															</span>
															<span class="mt-0.5 font-heading text-sm font-bold text-[#111114] tabular-nums dark:text-white">
																{storageStats ? formatBytes(seg.bytes) : '—'}
															</span>
														{/if}
													{:else}
														<span class="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
															Tổng
														</span>
														<span class="mt-0.5 font-heading text-sm font-bold text-[#111114] tabular-nums dark:text-white">
															{storageStats ? formatBytes(storageStats.totalBytes) : '...'}
														</span>
													{/if}
												</div>
											</div>

											<!-- Interactive Legend Tiles -->
											<div class="grid w-full min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-2.5">
												{#each storageSegments.arcs as arc (arc.id)}
													<button
														type="button"
														onpointerenter={() => (hoveredStorage = arc.id)}
														onpointerleave={() => (hoveredStorage = null)}
														onfocus={() => (hoveredStorage = arc.id)}
														onblur={() => (hoveredStorage = null)}
														class="flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-[border-color,background-color,transform] duration-200 {hoveredStorage === arc.id
															? ' -translate-y-0.5 border-primary/45 bg-white/85 shadow-xs dark:bg-white/[0.09]'
															: 'border-black/[0.05] bg-white/55 hover:bg-white/75 dark:border-white/[0.07] dark:bg-white/[0.04]'}"
													>
														<div class="flex w-full items-center justify-between gap-1 text-[11px] font-medium text-muted-foreground">
															<span class="flex items-center gap-1.5 truncate">
																<span class="size-2 shrink-0 rounded-full {arc.dotClass}"></span>
																<span class="truncate">{arc.label}</span>
															</span>
															<span class="font-sans text-[10px] font-semibold tabular-nums">{arc.pct}%</span>
														</div>
														<div class="mt-1 font-heading text-xs font-bold text-[#111114] tabular-nums dark:text-white">
															{storageStats ? formatBytes(arc.bytes) : '—'}
														</div>
													</button>
												{/each}
											</div>
										</div>

										<!-- Cache Cap 4-Option Sliding Pill -->
										<div class="mt-4 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]">
											<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
												<span class="text-xs font-semibold text-[#111114] dark:text-white">
													Giới hạn trần bộ nhớ đệm
												</span>
												<span class="text-[11px] text-muted-foreground">
													Tự giữ dung lượng gọn gàng trên ổ cứng
												</span>
											</div>
											<div class="relative grid w-full grid-cols-4 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
												<span
													aria-hidden="true"
													class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/4)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-spring)] dark:bg-white/[0.16]"
													style="transform: translate3d(calc({activeCacheLimitIdx} * 100%), 0, 0);"
												></span>
												{#each CACHE_LIMIT_OPTIONS as opt (opt)}
													<button
														type="button"
														onclick={() => selectCacheLimit(opt)}
														aria-pressed={appearance.cacheLimitMb === opt}
														class="relative z-10 cursor-pointer whitespace-nowrap rounded-[10px] px-2 py-1.5 text-center text-[11px] font-medium transition-colors {appearance.cacheLimitMb === opt
															? 'font-semibold text-[#111114] dark:text-white'
															: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
													>
														{formatCacheLimitLabel(opt)}
													</button>
												{/each}
											</div>
										</div>
									</div>
								</section>

								<!-- Row 1 Right (5/12): Local Music Folders -->
								<section class="bento-reveal flex flex-col lg:col-span-5" style="--stagger: 1;">
									<h3 class={LABEL}>Nhạc trên máy</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between p-4">
										<div>
											<div class="flex items-start justify-between gap-3">
												<div class="flex min-w-0 flex-1 items-start gap-3">
													<div class="group/fld flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary transition-transform duration-200 hover:-translate-y-0.5">
														<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
															<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
															<circle cx="10.5" cy="14" r="1.5" fill="currentColor" stroke="none" />
															<path d="M12 14v-3.5l3-.8V13" />
														</svg>
													</div>
													<div class="min-w-0 flex-1">
														<div class="flex flex-wrap items-center gap-2">
															<span class="text-sm font-semibold text-[#111114] dark:text-white">
																Kho nhạc ngoại tuyến
															</span>
															<span class="rounded-full bg-primary/12 px-2 py-0.5 text-[10.5px] font-bold text-primary tabular-nums">
																{local.songs.length.toLocaleString()} bài
															</span>
														</div>
														<p class="mt-0.5 text-xs text-muted-foreground">
															Tự động nhận diện <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">.mp3</code>, <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">.flac</code>, <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">.wav</code>, <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">.m4a</code>.
														</p>
													</div>
												</div>
												<SettingsIllustration kind="local-folder" active={local.folders.length > 0 || local.loading} />
											</div>
											<div class="mt-3 flex flex-wrap items-center gap-1.5">
												<Button
													variant="outline"
													size="sm"
													disabled={local.loading}
													onclick={() => scanLocal()}
													class="h-8 gap-1.5 rounded-full px-3 text-xs"
												>
													<HugeiconsIcon icon={Icons.refresh} strokeWidth={2.15} class="size-3.5 {local.loading ? 'animate-spin' : ''}" />
													<span>Quét lại</span>
												</Button>
												<Button
													size="sm"
													disabled={local.loading}
													onclick={pickLocalMusicFolder}
													class="h-8 gap-1.5 rounded-full px-3 text-xs"
												>
													<HugeiconsIcon icon={Icons.plus} strokeWidth={2.15} class="size-3.5" />
													<span>Thêm thư mục</span>
												</Button>
											</div>
										</div>

										{#if local.folders.length}
											<div class="mt-3.5 flex max-h-[124px] flex-col gap-1.5 overflow-y-auto pr-0.5">
												{#each local.folders as folder (folder)}
													<div
														transition:slide={{ duration: 240, easing: cubicOut }}
														class="flex items-center justify-between gap-2 rounded-xl border border-black/[0.05] bg-white/55 py-1.5 pr-1.5 pl-3 dark:border-white/[0.07] dark:bg-white/[0.04]"
													>
														<span class="min-w-0 flex-1 truncate font-sans text-xs tabular-nums" title={folder}>
															{folder}
														</span>
														<Button
															variant="ghost"
															size="icon"
															class="size-7 shrink-0 rounded-full text-muted-foreground hover:text-destructive"
															aria-label="Gỡ thư mục {folder}"
															onclick={() => removeLocalFolder(folder)}
														>
															<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-3.5" />
														</Button>
													</div>
												{/each}
											</div>
										{:else}
											<div class="mt-3.5 rounded-xl border border-dashed border-black/[0.1] bg-black/[0.02] px-3.5 py-4 text-center text-xs text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.02]">
												Chưa có thư mục nào. Nhấn <strong>Thêm thư mục</strong> để đưa nhạc từ ổ cứng vào Reflux.
											</div>
										{/if}
									</div>
								</section>

								<!-- Row 2 Left (7/12): Backup & Restore Library with Custom Glass Directional Icons -->
								<section class="bento-reveal flex flex-col lg:col-span-7" style="--stagger: 2;">
									<h3 class={LABEL}>Sao lưu &amp; Phục hồi</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between p-4">
										<div class="flex items-start justify-between gap-3">
											<div class="min-w-0 flex-1">
												<div class="text-sm font-semibold text-[#111114] dark:text-white">
													Đóng gói gu nhạc &amp; cấu hình
												</div>
												<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
													Gói gọn toàn bộ sở thích, playlist cục bộ và thiết lập kính mờ vào một tệp <code class="rounded bg-black/[0.05] px-1 py-0.5 font-sans text-[11px] font-semibold dark:bg-white/[0.08]">.json</code> duy nhất để mang đi bất cứ đâu.
												</p>
											</div>
											<SettingsIllustration kind="backup-sync" active={!backupBusy} />
										</div>

										<div class="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
											<button
												type="button"
												disabled={backupBusy}
												onclick={handleExportBackup}
												class="flex cursor-pointer items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.08] p-3 text-left transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:bg-primary/[0.13] active:scale-[0.98] disabled:opacity-50"
											>
												<div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
													<svg viewBox="0 0 24 24" class="size-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
														<path d="M12 15V4m0 0l-4 4m4-4l4 4" />
														<path d="M4 15v2a3 3 0 003 3h10a3 3 0 003-3v-2" />
													</svg>
												</div>
												<div class="min-w-0">
													<div class="text-xs font-bold text-[#111114] dark:text-white">Xuất tệp sao lưu (.json)</div>
													<div class="text-[11px] text-muted-foreground">Đóng gói thư viện ra ổ cứng</div>
												</div>
											</button>

											<button
												type="button"
												disabled={backupBusy}
												onclick={handleImportBackup}
												class="flex cursor-pointer items-center gap-3 rounded-2xl border border-black/[0.08] bg-white/65 p-3 text-left transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:bg-white/90 active:scale-[0.98] disabled:opacity-50 dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.12]"
											>
												<div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.06] text-[#111114] dark:bg-white/[0.1] dark:text-white">
													<svg viewBox="0 0 24 24" class="size-4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
														<path d="M12 4v11m0 0l-4-4m4 4l4-4" />
														<path d="M4 15v2a3 3 0 003 3h10a3 3 0 003-3v-2" />
													</svg>
												</div>
												<div class="min-w-0">
													<div class="text-xs font-bold text-[#111114] dark:text-white">Khôi phục từ tệp (.json)</div>
													<div class="text-[11px] text-muted-foreground">Khớp lại cài đặt tức thì</div>
												</div>
											</button>
										</div>

										<div class="mt-3 flex flex-wrap items-center gap-1.5 text-[10.5px] font-medium text-neutral-600 dark:text-neutral-300">
											{#each ['Playlist cục bộ', 'Mục đã ghim', 'Bài yêu thích', 'Chủ đề & Kính mờ'] as item (item)}
												<span class="rounded-full border border-black/[0.06] bg-white/60 px-2.5 py-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
													{item}
												</span>
											{/each}
										</div>
									</div>
								</section>

								<!-- Row 2 Right (5/12): Network & Proxy Card with Live Status Dot -->
								<section class="bento-reveal flex flex-col lg:col-span-5" style="--stagger: 3;">
									<h3 class={LABEL}>{t('settings.sections.network')}</h3>
									<div data-settings-card class="{CARD} flex flex-1 flex-col justify-between p-4">
										<div>
											<div class="flex items-start justify-between gap-3">
												<div class="flex min-w-0 flex-1 items-start gap-3">
													<div
														class="flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors {proxyActive
															? 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400'
															: 'bg-primary/12 text-primary'}"
													>
														<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
															<circle cx="5" cy="12" r="2.2" class="si-anim si-breathe" />
															<circle cx="19" cy="12" r="2.2" class="si-anim si-breathe" />
															{#if proxyActive}
																<circle cx="12" cy="6" r="2" fill="currentColor" stroke="none" class="si-anim si-twinkle" />
																<path d="M7 10.8L10.3 7.5M13.7 7.5L17 10.8" stroke-dasharray="4 4" class="si-anim si-dash-flow-slow" />
															{:else}
																<path d="M7.5 12h9" stroke-dasharray="4 4" class="si-anim si-dash-flow-slow" />
															{/if}
														</svg>
													</div>
													<div class="min-w-0 flex-1">
														<div class="flex flex-wrap items-center justify-between gap-2">
															<span class="text-sm font-semibold text-[#111114] dark:text-white">
																{t('settings.general.proxy')}
															</span>
															<span
																class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold {proxyActive
																	? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
																	: 'bg-sky-500/12 text-sky-600 dark:text-sky-400'}"
															>
																<span class="relative flex size-2 items-center justify-center">
																	<span
																		class="si-anim si-tray-ring absolute inline-flex size-full rounded-full opacity-55 {proxyActive
																			? 'bg-emerald-500'
																			: 'bg-sky-500'}"
																	></span>
																	<span
																		class="relative inline-flex size-1.5 rounded-full {proxyActive
																			? 'bg-emerald-500'
																			: 'bg-sky-500'}"
																	></span>
																</span>
																{proxyActive ? 'Đang dùng Proxy' : 'Đang dùng trực tiếp'}
															</span>
														</div>
														<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
															{t('settings.general.proxy_hint')}
														</p>
													</div>
												</div>
											</div>
										</div>

										<div class="mt-4">
											{@render proxyForm()}
										</div>
									</div>
								</section>
							</div>
						{:else if tab === 'about'}
							<!-- Tab 6: Preserves 100% of Reflux About Hero Gradient, Identity & Content with Staggered Fade & Glass Sheen -->
							<div class="flex min-h-full flex-col justify-between gap-4">
								<div
									class="about-stagger flex flex-col rounded-3xl shadow-[0_14px_38px_-18px_rgba(17,17,20,0.18)] dark:shadow-[0_18px_42px_-20px_rgba(0,0,0,0.62)]"
									style="animation-delay: 0ms;"
								>
									<div
										class="about-hero-card relative isolate flex min-h-[200px] flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/80 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-7 dark:border-white/15 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
									>
										<div
											aria-hidden="true"
											class="about-hero-bg pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
										>
											<div class="about-hero-mesh absolute inset-0"></div>
											<div class="about-hero-orb about-hero-orb-1 absolute"></div>
											<div class="about-hero-orb about-hero-orb-2 absolute"></div>
											<div class="about-hero-orb about-hero-orb-3 absolute"></div>
											<div class="absolute inset-0 rounded-[inherit] bg-white/18 dark:bg-[#090a14]/24"></div>
										</div>

										<div class="relative z-10 flex flex-col items-center justify-center gap-6 text-center sm:flex-row sm:gap-8 sm:text-left">
											<div class="relative shrink-0">
												<img
													src={refluxIcon}
													alt="Reflux"
													class="size-[112px] object-contain drop-shadow-[0_18px_34px_rgba(17,17,20,0.36)]"
												/>
											</div>
											<div class="min-w-0">
												<div class="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
													<span class="font-heading text-[2.6rem] leading-[1.08] font-bold tracking-tight text-[#111114] dark:text-white">
														{APP_NAME}
													</span>
													<span
														class="prismatic-version-pill inline-flex items-center rounded-full px-3.5 py-1.5 text-[13px] font-bold tracking-wide tabular-nums"
													>
														v{APP_DISPLAY_VERSION}
													</span>
													<span
														class="stable-release-badge inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.09em]"
													>
														<span aria-hidden="true" class="relative flex size-2 items-center justify-center">
															<span class="stable-release-ping absolute inline-flex h-full w-full rounded-full"></span>
															<span class="stable-release-dot relative inline-flex size-2 rounded-full"></span>
														</span>
														{APP_CHANNEL}
													</span>
												</div>
												<p class="mt-2 text-[16px] font-medium text-neutral-700 dark:text-neutral-200">
													Personal Music Player
												</p>
												<div class="mt-3.5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
													<div
														class="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-white/82 px-4 py-1.5 text-xs font-semibold tracking-wide text-[#111114] shadow-sm dark:border-primary/30 dark:bg-white/[0.1] dark:text-white"
													>
														<HugeiconsIcon icon={Icons.sparkles} strokeWidth={2.15} class="size-4 text-primary" />
														<span>Redesigned &amp; Published by Zu</span>
													</div>
													{#if updateState.available}
														<button
															type="button"
															onclick={openUpdateModal}
															class="inline-flex cursor-pointer items-center gap-2 rounded-full border border-primary/35 bg-white/85 py-1 pl-1.5 pr-3.5 text-xs font-semibold text-[#111114] shadow-xs transition-[transform,background-color,border-color,box-shadow] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] hover:bg-white hover:shadow-sm active:scale-[0.97] dark:border-primary/40 dark:bg-white/[0.1] dark:text-white dark:hover:bg-white/[0.16]"
														>
															<UpdateBadge label="UPDATE" size="sm" />
															<span>Xem bản cập nhật mới (v{updateState.available.version})</span>
														</button>
													{:else}
														<button
															type="button"
															disabled={updateState.checking}
															onclick={handleManualUpdateCheck}
															class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/75 bg-white/75 px-3.5 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-white hover:text-[#111114] disabled:opacity-50 dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-200 dark:hover:bg-white/[0.16]"
														>
															<HugeiconsIcon
																icon={Icons.refresh}
																strokeWidth={2.15}
																class="size-3.5 {updateState.checking ? 'animate-spin' : ''}"
															/>
															<span>Kiểm tra cập nhật</span>
														</button>
													{/if}
												</div>
											</div>
										</div>
									</div>
								</div>

								<!-- Tier 2: Technology Stack -->
								<section class="about-stagger" style="animation-delay: 50ms;">
									<h3 class={LABEL}>Technology Stack</h3>
									<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
										{#each [
											{ name: 'Tauri v2', role: 'Native Desktop Runtime & Rust Core', icon: Icons.cpu },
											{ name: 'Svelte 5', role: 'Reactive UI & Tailwind CSS', icon: Icons.layers },
											{ name: 'libmpv', role: 'High-Fidelity Audio Playback Engine', icon: Icons.audioWave },
											{ name: 'YouTube Music', role: 'Innertube Content & Streaming API', icon: Icons.radio }
										] as tech (tech.name)}
											<div
												class="liquid-glass-surface group/tech relative flex flex-col items-start justify-start overflow-hidden rounded-2xl border border-white/65 bg-white/62 p-4 shadow-[0_8px_22px_-14px_rgba(17,17,20,0.14),inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-md transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-primary/35 dark:border-white/10 dark:bg-white/[0.05] dark:shadow-none dark:hover:border-primary/40"
											>
												<span
													aria-hidden="true"
													class="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 ease-out group-hover/tech:translate-x-full dark:via-white/10"
												></span>
												<div class="mb-4 flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
													<HugeiconsIcon icon={tech.icon} strokeWidth={2.15} class="size-[19px]" />
												</div>
												<div class="w-full">
													<div class="font-heading text-sm font-bold text-[#111114] dark:text-white">
														{tech.name}
													</div>
													<p class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
														{tech.role}
													</p>
												</div>
											</div>
										{/each}
									</div>
								</section>

								<!-- Tier 3: Design & Architecture -->
								<section class="about-stagger" style="animation-delay: 100ms;">
									<h3 class={LABEL}>Design &amp; Architecture</h3>
									<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
										{#each [
											{ label: 'Design System', value: 'Glassmorphism', icon: Icons.palette },
											{ label: 'Audio Engine', value: 'Lossless / libmpv', icon: Icons.headphones },
											{ label: 'Platform', value: 'Windows Native', icon: Icons.computer }
										] as item (item.label)}
											<div
												class="group/tech relative flex items-center gap-3 overflow-hidden rounded-2xl border border-white/60 bg-white/55 px-3.5 py-3 shadow-2xs backdrop-blur-md transition-[transform,border-color] duration-250 hover:-translate-y-0.5 hover:border-primary/30 dark:border-white/10 dark:bg-white/[0.045]"
											>
												<span
													aria-hidden="true"
													class="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 ease-out group-hover/tech:translate-x-full dark:via-white/10"
												></span>
												<div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
													<HugeiconsIcon icon={item.icon} strokeWidth={2.15} class="size-[17px]" />
												</div>
												<div class="min-w-0">
													<div class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
														{item.label}
													</div>
													<div class="truncate font-heading text-xs font-bold text-[#111114] dark:text-white">
														{item.value}
													</div>
												</div>
											</div>
										{/each}
									</div>
								</section>

								<!-- Tier 4: Current Version Release Highlights (Stable v1.1.1) -->
								<section class="about-stagger" style="animation-delay: 150ms;">
									<h3 class={LABEL}>CẢI TIẾN TRÊN PHIÊN BẢN HIỆN TẠI</h3>
									<div
										class="relative overflow-hidden rounded-2xl border border-white/65 bg-white/58 p-4 shadow-2xs backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.045]"
									>
										<div
											aria-hidden="true"
											class="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full opacity-40 dark:opacity-25"
											style="background: radial-gradient(circle, rgba(16, 185, 129, 0.24) 0%, rgba(56, 189, 248, 0.16) 45%, transparent 72%);"
										></div>
										<div class="relative z-10 flex items-start gap-3.5">
											<div
												class="prismatic-sparkle-tile mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl"
											>
												<HugeiconsIcon icon={Icons.sparkles} strokeWidth={2.15} class="size-[17px]" />
											</div>
											<p class="min-w-0 flex-1 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
												Reflux Stable v1.1.1 nâng cấp trực quan phần thống kê lịch sử nghe nhạc với biểu đồ tương tác mượt mà, đồng thời tối ưu hiệu năng toàn diện giúp ứng dụng khởi động nhanh, phản hồi tức thì và vận hành êm ái trên mọi cấu hình thiết bị.
											</p>
										</div>
									</div>
								</section>

								<p class="about-stagger pt-0.5 text-center text-xs opacity-60" style="animation-delay: 190ms;">
									Phát triển dựa trên mã nguồn mở
									<a
										href="https://github.com/SimoHypers/limusic"
										target="_blank"
										rel="noopener noreferrer"
										onclick={(e) => {
											e.preventDefault();
											api.openExternal('https://github.com/SimoHypers/limusic').catch(() => {});
										}}
										class="font-medium underline decoration-current/40 underline-offset-2 transition-opacity hover:opacity-100"
									>LiMusic</a>
									(GPL-3.0).
								</p>
							</div>
						{/if}
					</div>
				{/key}
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>

{#snippet titlebarWireframes()}
	<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
		<button
			type="button"
			onclick={() => setSystemTitlebar(false)}
			aria-pressed={!systemTitlebarOn}
			class="flex cursor-pointer flex-col gap-2.5 rounded-2xl border p-3 text-left transition-[border-color,background-color,transform] duration-200 active:scale-[0.985] {!systemTitlebarOn
				? 'border-primary/60 bg-primary/[0.08] ring-1 ring-primary/30'
				: 'border-black/[0.07] bg-white/50 hover:bg-white/80 dark:border-white/[0.1] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]'}"
		>
			<!-- Mini Wireframe: Unified Reflux Glass Header -->
			<div class="overflow-hidden rounded-xl border border-black/10 bg-white/85 shadow-2xs dark:border-white/15 dark:bg-[#161926]">
				<div class="flex items-center justify-between border-b border-black/[0.06] bg-primary/12 px-2.5 py-1.5 dark:border-white/[0.08]">
					<div class="flex items-center gap-1.5">
						<span class="size-2 rounded-full bg-primary"></span>
						<span class="h-1.5 w-8 rounded-full bg-current opacity-30"></span>
					</div>
					<div class="flex items-center gap-1 opacity-55">
						<span class="size-1.5 rounded-full bg-current"></span>
						<span class="size-1.5 rounded-full bg-current"></span>
						<span class="size-1.5 rounded-full bg-rose-400"></span>
					</div>
				</div>
				<div class="flex h-8 items-center gap-2 px-2.5">
					<span class="size-4 rounded-md bg-current opacity-12"></span>
					<span class="h-2 flex-1 rounded-full bg-current opacity-12"></span>
				</div>
			</div>
			<div>
				<div class="text-xs font-bold text-[#111114] dark:text-white">Kính tràn viền Reflux</div>
				<div class="text-[11px] text-muted-foreground">Liền mạch thanh điều hướng &amp; kính mờ đồng nhất</div>
			</div>
		</button>

		<button
			type="button"
			onclick={() => setSystemTitlebar(true)}
			aria-pressed={systemTitlebarOn}
			class="flex cursor-pointer flex-col gap-2.5 rounded-2xl border p-3 text-left transition-[border-color,background-color,transform] duration-200 active:scale-[0.985] {systemTitlebarOn
				? 'border-primary/60 bg-primary/[0.08] ring-1 ring-primary/30'
				: 'border-black/[0.07] bg-white/50 hover:bg-white/80 dark:border-white/[0.1] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]'}"
		>
			<!-- Mini Wireframe: Native OS Titlebar stacked above App Toolbar -->
			<div class="overflow-hidden rounded-xl border border-black/10 bg-white/85 shadow-2xs dark:border-white/15 dark:bg-[#161926]">
				<div class="flex items-center justify-between bg-neutral-300/80 px-2.5 py-1 dark:bg-neutral-700/80">
					<span class="h-1 w-6 rounded-full bg-current opacity-40"></span>
					<div class="flex items-center gap-1 opacity-60">
						<span class="size-1.5 bg-current"></span>
						<span class="size-1.5 bg-current"></span>
						<span class="size-1.5 bg-current"></span>
					</div>
				</div>
				<div class="flex items-center justify-between border-b border-black/[0.06] px-2.5 py-1 dark:border-white/[0.08]">
					<span class="h-1.5 w-7 rounded-full bg-primary/50"></span>
					<span class="size-1.5 rounded-full bg-current opacity-20"></span>
				</div>
				<div class="h-6"></div>
			</div>
			<div>
				<div class="text-xs font-bold text-[#111114] dark:text-white">Khung chuẩn Windows</div>
				<div class="text-[11px] text-muted-foreground">Thanh tiêu đề gốc của hệ điều hành ở trên cùng</div>
			</div>
		</button>
	</div>
{/snippet}

{#snippet showHomeGreetingSwitch()}
	<Switch
		checked={appearance.showHomeGreeting}
		onCheckedChange={(on) => setAppearance({ showHomeGreeting: on })}
	/>
{/snippet}

{#snippet safeStartupVolumeSwitch()}
	<Switch
		checked={appearance.safeStartupVolume}
		onCheckedChange={(on) => setAppearance({ safeStartupVolume: on })}
	/>
{/snippet}

{#snippet safeStartupVolumeSlider()}
	<div class="flex w-44 shrink-0 items-center gap-3">
		<Slider
			type="single"
			aria-label="Âm lượng mở đầu an toàn"
			min={15}
			max={95}
			step={5}
			value={appearance.safeStartupVolumeMax}
			onValueChange={(v) => setAppearance({ safeStartupVolumeMax: Math.min(95, Math.max(15, v)) })}
		/>
		<span class="w-10 shrink-0 text-right font-sans text-xs font-semibold text-primary tabular-nums">
			{appearance.safeStartupVolumeMax}%
		</span>
	</div>
{/snippet}

{#snippet audioDeviceSelect()}
	<div class="flex items-center gap-2">
		<Select.Root
			type="single"
			value={appearance.audioDevice}
			onValueChange={(val) => {
				if (val) setAppearance({ audioDevice: val });
			}}
		>
			<Select.Trigger class="h-9 min-w-0 flex-1 justify-between rounded-xl px-3 text-xs font-medium">
				<span class="truncate">{selectedAudioDeviceLabel}</span>
			</Select.Trigger>
			<Select.Content class="z-[65] max-w-[320px]">
				{#each audioDevices as dev (dev.id)}
					<Select.Item value={dev.id} label={dev.label}>
						{dev.label}
					</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
		<Button
			variant="outline"
			size="icon"
			onclick={() => refreshAudioDevices(true)}
			disabled={refreshingDevices}
			aria-label="Làm mới danh sách thiết bị phát"
			class="size-9 shrink-0 rounded-xl border-white/75 bg-white/65 dark:border-white/14 dark:bg-white/[0.06]"
		>
			<HugeiconsIcon
				icon={Icons.refresh}
				strokeWidth={2.15}
				class="size-4 {refreshingDevices ? 'animate-spin' : ''}"
			/>
		</Button>
	</div>
{/snippet}

{#snippet displayNameInput()}
	<div class="relative w-48 shrink-0">
		<Input
			value={appearance.displayName}
			oninput={(e) => setAppearance({ displayName: e.currentTarget.value })}
			maxlength={32}
			placeholder={currentLocale.id === 'vi' ? 'Nhập tên của bạn...' : 'Enter your name...'}
			aria-label={currentLocale.id === 'vi' ? 'Tên hiển thị' : 'Display Name'}
			class="h-9 rounded-xl border border-black/[0.08] bg-white/70 pl-3 pr-8 text-sm font-medium text-[#111114] placeholder:text-neutral-400 backdrop-blur-md focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20 dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-white dark:placeholder:text-neutral-500"
		/>
		{#if appearance.displayName}
			<button
				type="button"
				onclick={() => setAppearance({ displayName: '' })}
				aria-label={t('common.reset')}
				class="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.1]"
			>
				<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="size-3.5" />
			</button>
		{/if}
	</div>
{/snippet}

{#snippet languageIllust()}
	<SettingsIllustration kind="language" class="h-5 w-11" />
{/snippet}

{#snippet languageTrigger()}
	<Popover.Root bind:open={langOpen}>
		<Popover.Trigger
			aria-label="{t('settings.general.language')}: {currentLocaleLabel}"
			class="flex h-9 w-48 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-black/[0.08] bg-white/65 px-3 text-sm font-medium text-[#111114] shadow-xs backdrop-blur-md transition-colors hover:bg-white/90 dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-white dark:hover:bg-white/[0.13]"
		>
			<HugeiconsIcon icon={Icons.globe} strokeWidth={2.15} class="size-4 shrink-0 text-neutral-500 dark:text-neutral-400" />
			<span class="flex-1 truncate text-left">{currentLocaleLabel}</span>
			<HugeiconsIcon
				icon={Icons.chevronDown}
				strokeWidth={2.15}
				class="size-4 shrink-0 text-neutral-500 transition-transform dark:text-neutral-400 {langOpen ? 'rotate-180' : ''}"
			/>
		</Popover.Trigger>
		<Popover.Content side="bottom" align="end" sideOffset={6} class="w-80 p-2">
			<LanguagePicker
				onclose={() => (langOpen = false)}
				onpick={(id) => {
					langOpen = false;
					setLocale(id).then(refreshLanguage);
				}}
			/>
		</Popover.Content>
	</Popover.Root>
{/snippet}

{#snippet historySwitch()}<Switch checked={historyOn} onCheckedChange={setHistory} />{/snippet}
{#snippet traySwitch()}<Switch checked={trayOn} onCheckedChange={setTray} />{/snippet}
{#snippet trackNotificationsSwitch()}<Switch
		checked={trackNotificationsOn}
		onCheckedChange={setTrackNotifications}
	/>{/snippet}
{#snippet trackNotificationsFocusedSwitch()}<Switch
		checked={trackNotificationsFocusedOn}
		disabled={!trackNotificationsOn}
		onCheckedChange={setTrackNotificationsFocused}
	/>{/snippet}
{#snippet playOnStartSwitch()}<Switch checked={playOnStartOn} onCheckedChange={setPlayOnStart} />{/snippet}
{#snippet autostartSwitch()}<Switch checked={autostartOn} onCheckedChange={setAutostart} />{/snippet}
{#snippet startMinimizedSwitch()}<Switch checked={startMinimizedOn} onCheckedChange={setStartMinimized} />{/snippet}
{#snippet systemTitlebarSwitch()}<Switch
		checked={systemTitlebarOn}
		onCheckedChange={setSystemTitlebar}
	/>{/snippet}
{#snippet autoplaySwitch()}<Switch checked={prefs.autoplay} onCheckedChange={setAutoplay} />{/snippet}
{#snippet crossfadeSwitch()}<Switch checked={crossfadeOn} onCheckedChange={setCrossfade} />{/snippet}

{#snippet crossfadeSlider()}
	<div class="flex w-44 shrink-0 items-center gap-3">
		<Slider
			type="single"
			aria-label={t('settings.playback.crossfade_duration')}
			min={1}
			max={12}
			step={1}
			value={crossfadeSecs}
			onValueChange={setCrossfadeSecs}
		/>
		<span class="w-11 shrink-0 text-right font-sans text-xs font-semibold text-primary tabular-nums">
			{t('settings.playback.crossfade_seconds', { secs: crossfadeSecs })}
		</span>
	</div>
{/snippet}
{#snippet dupSwitch()}<Switch
		checked={preventDuplicatesOn}
		onCheckedChange={setPreventDuplicates}
	/>{/snippet}
{#snippet autoPauseSwitch()}<Switch
		checked={autoPauseOn}
		onCheckedChange={setAutoPause}
	/>{/snippet}
{#snippet stickyShuffleSwitch()}<Switch
		checked={stickyShuffleOn}
		onCheckedChange={setStickyShuffle}
	/>{/snippet}
{#snippet shuffleWholeSwitch()}<Switch
		checked={shuffleWholeOn}
		onCheckedChange={setShuffleWhole}
	/>{/snippet}
{#snippet normalizeSwitch()}<Switch checked={normalizeOn} onCheckedChange={setNormalize} />{/snippet}

{#snippet lyricsSizePicker()}
	<div class="relative inline-grid grid-cols-3 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
		<span
			aria-hidden="true"
			class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-liquid)] dark:bg-white/[0.16]"
			style="transform: translate3d(calc({activeLyricsSizeIdx} * 100%), 0, 0);"
		></span>
		{#each LYRICS_SIZES as item (item.id)}
			<button
				type="button"
				onclick={() => setAppearance({ lyricsFontSize: item.id })}
				aria-pressed={appearance.lyricsFontSize === item.id}
				class="relative z-10 cursor-pointer rounded-[10px] px-3 py-1 text-xs font-medium transition-colors {appearance.lyricsFontSize === item.id
					? 'font-semibold text-[#111114] dark:text-white'
					: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
			>
				{item.label}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet lyricsAlignPicker()}
	<div class="relative inline-grid grid-cols-2 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
		<span
			aria-hidden="true"
			class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/2)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-liquid)] dark:bg-white/[0.16]"
			style="transform: translate3d(calc({activeLyricsAlignIdx} * 100%), 0, 0);"
		></span>
		{#each LYRICS_ALIGNS as item (item.id)}
			<button
				type="button"
				onclick={() => setAppearance({ lyricsAlign: item.id })}
				aria-pressed={appearance.lyricsAlign === item.id}
				class="relative z-10 cursor-pointer rounded-[10px] px-3 py-1 text-xs font-medium transition-colors {appearance.lyricsAlign === item.id
					? 'font-semibold text-[#111114] dark:text-white'
					: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
			>
				{item.label}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet lyricsDimSwitch()}
	<Switch
		checked={appearance.lyricsDimInactive}
		onCheckedChange={(on) => setAppearance({ lyricsDimInactive: on })}
	/>
{/snippet}

{#snippet lyricsSublineSwitch()}
	<Switch
		checked={appearance.lyricsSubline}
		onCheckedChange={(on) => setAppearance({ lyricsSubline: on })}
	/>
{/snippet}

{#snippet qualityPicker()}
	<div class="relative grid w-full grid-cols-3 rounded-xl border border-black/[0.06] bg-black/[0.04] p-0.5 dark:border-white/[0.08] dark:bg-white/[0.05]">
		<span
			aria-hidden="true"
			class="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-[10px] bg-white shadow-xs transition-transform duration-250 ease-[var(--ease-liquid)] dark:bg-white/[0.16]"
			style="transform: translate3d(calc({activeQualityIdx} * 100%), 0, 0);"
		></span>
		{#each QUALITIES as q (q.id)}
			<button
				type="button"
				onclick={() => setQuality(q.id)}
				aria-pressed={quality === q.id}
				class="relative z-10 cursor-pointer whitespace-nowrap rounded-[10px] px-3 py-1.5 text-center text-xs font-medium transition-colors {quality ===
				q.id
					? 'font-semibold text-[#111114] dark:text-white'
					: 'text-neutral-600 hover:text-[#111114] dark:text-neutral-400 dark:hover:text-white'}"
			>
				{t(q.key)}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet blockedList()}
	{#if !blocked.artists.length}
		<p class="text-xs leading-relaxed text-muted-foreground">
			{t('settings.playback.blocked_artists_empty')}
		</p>
	{:else}
		<div class="flex flex-col gap-2">
			{#each showAllBlocked ? blocked.artists : blocked.artists.slice(0, BLOCKED_PREVIEW) as entry (entry.id ?? entry.name)}
				<div class="flex items-center justify-between gap-2 rounded-xl border border-black/[0.05] bg-white/50 py-1.5 pr-1.5 pl-3.5 dark:border-white/[0.07] dark:bg-white/[0.04]">
					<span class="truncate text-xs">{entry.name}</span>
					<Button
						variant="ghost"
						size="icon"
						class="h-7 w-7 shrink-0"
						aria-label={t('settings.playback.blocked_artists_remove', { name: entry.name })}
						onclick={() => unblockArtist(entry)}
					>
						<HugeiconsIcon icon={Icons.close} strokeWidth={2.15} class="h-3.5 w-3.5" />
					</Button>
				</div>
			{/each}
		</div>
		<div class="mt-2 flex items-center gap-1">
			{#if blocked.artists.length > BLOCKED_PREVIEW}
				<Button
					variant="ghost"
					size="sm"
					class="h-7 px-2 text-xs"
					onclick={() => (showAllBlocked = !showAllBlocked)}
				>
					{showAllBlocked
						? t('settings.playback.blocked_artists_show_less')
						: t('settings.playback.blocked_artists_show_all', { count: blocked.artists.length })}
				</Button>
			{/if}
			<Button variant="ghost" size="sm" class="ml-auto h-7 gap-1.5 px-2 text-xs" onclick={copyBlocked}>
				<HugeiconsIcon icon={Icons.copy} strokeWidth={2.15} class="h-3.5 w-3.5" />
				{t('settings.playback.blocked_artists_copy')}
			</Button>
		</div>
	{/if}
{/snippet}

{#snippet proxyForm()}
	<form
		class="flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			saveProxy();
		}}
	>
		<Input bind:value={proxyInput} placeholder={t('settings.general.proxy_placeholder')} />
		<Button type="submit" variant="outline">{t('common.save')}</Button>
	</form>
{/snippet}

<style>
	:global([data-settings-dialog] [data-slot='switch']) {
		box-sizing: border-box;
		height: 24px;
		width: 44px;
		padding: 2px;
		border: 1px solid rgba(17, 17, 20, 0.1);
		background: rgba(17, 17, 20, 0.12);
		box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.08);
		transition:
			background 320ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1)),
			border-color 320ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1)),
			box-shadow 320ms var(--ease-fluid, cubic-bezier(0.22, 1, 0.36, 1));
	}

	:global(.dark [data-settings-dialog] [data-slot='switch']) {
		border-color: rgba(255, 255, 255, 0.14);
		background: rgba(255, 255, 255, 0.12);
		box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.35);
	}

	:global([data-settings-dialog] [data-slot='switch'][data-state='checked']) {
		border-color: rgba(255, 255, 255, 0.28);
		background: linear-gradient(135deg, var(--primary) 0%, color-mix(in oklab, var(--primary) 78%, oklch(0.65 0.14 var(--art-h))) 100%);
		box-shadow:
			0 4px 14px color-mix(in oklab, var(--primary) 35%, transparent),
			inset 0 1px 0 rgba(255, 255, 255, 0.25);
	}

	:global(.dark [data-settings-dialog] [data-slot='switch'][data-state='checked']) {
		border-color: rgba(255, 255, 255, 0.35);
		background: linear-gradient(135deg, var(--primary) 0%, color-mix(in oklab, var(--primary) 75%, white) 100%);
		box-shadow:
			0 0 14px color-mix(in oklab, var(--primary) 45%, transparent),
			inset 0 1px 0 rgba(255, 255, 255, 0.5);
	}

	:global([data-settings-dialog] [data-slot='switch-thumb']) {
		width: 18px;
		height: 18px;
		translate: none !important;
		transform: translateX(0);
		background: #ffffff;
		box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
		transition: transform 340ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1));
	}

	:global([data-settings-dialog] [data-slot='switch'][data-state='checked'] [data-slot='switch-thumb']) {
		background: var(--primary-foreground);
		translate: none !important;
		transform: translateX(20px);
	}

	:global([data-settings-dialog] [data-slot='switch']:not([disabled]):active [data-slot='switch-thumb']) {
		transform: translateX(1px) scaleX(1.16) scaleY(0.92);
	}

	:global([data-settings-dialog] [data-slot='switch'][data-state='checked']:not([disabled]):active [data-slot='switch-thumb']) {
		transform: translateX(19px) scaleX(1.16) scaleY(0.92);
	}

	:global([data-settings-dialog] [data-slot='slider']) {
		min-height: 22px;
	}

	:global([data-settings-dialog] [data-slot='slider'] [data-slot='slider-track']) {
		height: 6px;
		border-radius: 9999px;
		box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.06);
	}

	:global([data-settings-dialog] [data-slot='slider']:not([style*='--tint-track']) [data-slot='slider-track']) {
		background: rgba(17, 17, 20, 0.16);
	}

	:global(.dark [data-settings-dialog] [data-slot='slider']:not([style*='--tint-track']) [data-slot='slider-track']) {
		background: rgba(255, 255, 255, 0.22);
	}

	:global([data-settings-dialog] [data-slot='slider']:not([style*='--tint-track']) [data-slot='slider-range']) {
		border-radius: 9999px;
		background: linear-gradient(90deg, color-mix(in oklab, var(--primary) 82%, transparent) 0%, var(--primary) 100%);
	}

	:global([data-settings-dialog] [data-slot='slider-thumb']) {
		width: 15px;
		height: 15px;
		border: 1.5px solid color-mix(in oklab, var(--primary) 38%, rgba(17, 17, 20, 0.22));
		background: #ffffff;
		box-shadow:
			0 0 10px oklch(0.72 0.16 var(--art-h) / 0.45),
			0 2px 6px rgba(0, 0, 0, 0.2);
		transition: transform 260ms var(--ease-spring, cubic-bezier(0.28, 1.28, 0.44, 1));
	}

	:global(.dark [data-settings-dialog] [data-slot='slider-thumb']) {
		border-color: rgba(255, 255, 255, 0.78);
		box-shadow:
			0 0 12px color-mix(in oklab, var(--primary) 58%, transparent),
			0 2px 6px rgba(0, 0, 0, 0.4);
	}

	:global([data-settings-dialog] [data-slot='slider-thumb']:hover) {
		transform: scale(1.18);
	}

	:global([data-settings-dialog] [data-slot='slider-thumb']:active) {
		transform: scale(1.26);
	}

	:global([data-settings-dialog] [data-slot='input']),
	:global([data-settings-dialog] [data-slot='select-trigger']) {
		border-radius: 0.75rem;
		border-color: rgba(17, 17, 20, 0.09);
		background: rgba(255, 255, 255, 0.65);
		backdrop-filter: blur(12px);
	}

	:global(.dark [data-settings-dialog] [data-slot='input']),
	:global(.dark [data-settings-dialog] [data-slot='select-trigger']) {
		border-color: rgba(255, 255, 255, 0.14);
		background: rgba(255, 255, 255, 0.06);
	}

	:global([data-settings-dialog] [data-slot='button']) {
		border-radius: 0.75rem;
	}

	@keyframes about-stagger-in {
		from {
			opacity: 0;
			transform: translate3d(0, 8px, 0);
		}
		to {
			opacity: 1;
			transform: translate3d(0, 0, 0);
		}
	}

	.about-stagger {
		animation: about-stagger-in calc(280ms * var(--motion-scale, 1))
			var(--ease-liquid, cubic-bezier(0.22, 1, 0.36, 1)) both;
	}

	.about-hero-card {
		border-radius: 1.5rem;
		overflow: hidden;
		isolation: isolate;
		transform: translateZ(0);
		-webkit-clip-path: inset(0 round 1.5rem);
		clip-path: inset(0 round 1.5rem);
		contain: paint;
	}

	.about-hero-bg {
		border-radius: 1.5rem;
		-webkit-clip-path: inset(0 round 1.5rem);
		clip-path: inset(0 round 1.5rem);
	}

	.about-hero-mesh {
		background-image: linear-gradient(
			125deg,
			#f9c8e6 0%,
			#d8c2ff 25%,
			#a8ebfa 50%,
			#fde9b2 75%,
			#f5c2e7 100%
		);
		background-size: 300% 300%;
		animation: about-mesh-drift 9s ease-in-out infinite alternate;
	}

	:global(.dark) .about-hero-mesh {
		background-image: linear-gradient(
			130deg,
			#16112b 0%,
			#3d1878 26%,
			#0f3b5c 52%,
			#54163b 78%,
			#181533 100%
		);
		background-size: 300% 300%;
	}

	.about-hero-orb {
		border-radius: 9999px;
		will-change: transform;
	}

	.about-hero-orb-1 {
		left: -10%;
		top: -32%;
		width: 24rem;
		height: 24rem;
		background: radial-gradient(circle, rgba(244, 114, 182, 0.42) 0%, transparent 68%);
		animation: about-orb-float-a 8.5s ease-in-out infinite alternate;
	}

	.about-hero-orb-2 {
		right: -10%;
		bottom: -36%;
		width: 26rem;
		height: 26rem;
		background: radial-gradient(circle, rgba(56, 189, 248, 0.4) 0%, transparent 68%);
		animation: about-orb-float-b 9.5s ease-in-out infinite alternate;
	}

	.about-hero-orb-3 {
		left: 26%;
		bottom: -44%;
		width: 22rem;
		height: 22rem;
		background: radial-gradient(
			circle,
			rgba(251, 191, 36, 0.3) 0%,
			rgba(167, 139, 250, 0.24) 44%,
			transparent 70%
		);
		animation: about-orb-float-c 10s ease-in-out infinite alternate;
	}

	:global(.dark) .about-hero-orb-1 {
		background: radial-gradient(circle, rgba(139, 92, 246, 0.5) 0%, transparent 68%);
	}

	:global(.dark) .about-hero-orb-2 {
		background: radial-gradient(circle, rgba(14, 165, 233, 0.4) 0%, transparent 68%);
	}

	:global(.dark) .about-hero-orb-3 {
		background: radial-gradient(
			circle,
			rgba(236, 72, 153, 0.38) 0%,
			rgba(99, 102, 241, 0.18) 46%,
			transparent 70%
		);
	}

	@keyframes about-mesh-drift {
		0% { background-position: 0% 25%; }
		100% { background-position: 100% 75%; }
	}

	@keyframes about-orb-float-a {
		0% { transform: translate3d(0, 0, 0) scale(1); }
		100% { transform: translate3d(6.5rem, 2.2rem, 0) scale(1.14); }
	}

	@keyframes about-orb-float-b {
		0% { transform: translate3d(0, 0, 0) scale(1); }
		100% { transform: translate3d(-7rem, -2.4rem, 0) scale(1.12); }
	}

	@keyframes about-orb-float-c {
		0% { transform: translate3d(0, 0, 0) scale(1); }
		100% { transform: translate3d(5.5rem, -2.8rem, 0) scale(1.1); }
	}

	.prismatic-version-pill {
		color: #ffffff;
		border: 1px solid transparent;
		background:
			linear-gradient(135deg, #161822 0%, #222536 100%) padding-box,
			linear-gradient(125deg, rgba(56, 189, 248, 0.85) 0%, rgba(168, 85, 247, 0.85) 52%, rgba(244, 114, 182, 0.85) 100%)
				border-box;
		box-shadow:
			0 6px 18px -6px rgba(17, 17, 24, 0.35),
			0 0 14px -4px rgba(168, 85, 247, 0.28),
			inset 0 1px 0 rgba(255, 255, 255, 0.22);
	}

	:global(.dark) .prismatic-version-pill {
		background:
			linear-gradient(135deg, rgba(22, 24, 38, 0.88) 0%, rgba(34, 38, 58, 0.88) 100%) padding-box,
			linear-gradient(125deg, rgba(56, 189, 248, 0.8) 0%, rgba(168, 85, 247, 0.85) 52%, rgba(244, 114, 182, 0.8) 100%)
				border-box;
		box-shadow:
			0 8px 20px -6px rgba(0, 0, 0, 0.55),
			0 0 18px -4px rgba(168, 85, 247, 0.36),
			inset 0 1px 0 rgba(255, 255, 255, 0.2);
	}

	.prismatic-sparkle-tile {
		color: #6d28d9;
		border: 1px solid transparent;
		background:
			linear-gradient(135deg, rgba(255, 255, 255, 0.85), rgba(245, 240, 255, 0.85)) padding-box,
			linear-gradient(135deg, rgba(56, 189, 248, 0.55), rgba(168, 85, 247, 0.55), rgba(244, 114, 182, 0.55))
				border-box;
		box-shadow: 0 4px 12px -4px rgba(168, 85, 247, 0.22);
	}

	:global(.dark) .prismatic-sparkle-tile {
		color: #e9d5ff;
		background:
			linear-gradient(135deg, rgba(30, 24, 52, 0.82), rgba(38, 26, 56, 0.82)) padding-box,
			linear-gradient(135deg, rgba(56, 189, 248, 0.55), rgba(192, 132, 252, 0.6), rgba(244, 114, 182, 0.55))
				border-box;
	}

	@keyframes crossfade-scan-pulse {
		0%, 100% {
			opacity: 0.4;
			transform: translateX(-7px);
		}
		50% {
			opacity: 0.92;
			transform: translateX(7px);
		}
	}

	.crossfade-scan {
		animation: crossfade-scan-pulse 2.4s ease-in-out infinite;
	}

	@keyframes activity-wave-drift {
		from {
			transform: translate3d(0, 0, 0);
		}
		to {
			transform: translate3d(-32px, 0, 0);
		}
	}

	.activity-wave-flow {
		animation: activity-wave-drift 2.4s linear infinite;
		will-change: transform;
	}

	@keyframes notif-dot-pulse {
		0%, 100% {
			opacity: 0.55;
			transform: scale(0.85);
		}
		50% {
			opacity: 1;
			transform: scale(1.15);
		}
	}

	.notif-live-dot {
		animation: notif-dot-pulse 2s ease-in-out infinite;
	}

	@keyframes audio-bar-idle {
		0%, 100% {
			transform: scaleY(0.58);
		}
		50% {
			transform: scaleY(1);
		}
	}

	.audio-eq-bar {
		transform-origin: bottom center;
		animation: audio-bar-idle 1.4s ease-in-out infinite;
	}
	.audio-eq-bar-2 { animation-delay: 0.18s; }
	.audio-eq-bar-3 { animation-delay: 0.36s; }
	.audio-eq-bar-4 { animation-delay: 0.54s; }
	.audio-eq-bar-5 { animation-delay: 0.72s; }

	@keyframes queue-dash-flow {
		from {
			stroke-dashoffset: 0;
		}
		to {
			stroke-dashoffset: -18;
		}
	}

	.queue-flow-path {
		animation: queue-dash-flow 1.8s linear infinite;
	}

	@keyframes duck-bar-eq {
		0%, 100% {
			transform: scaleY(0.55);
		}
		50% {
			transform: scaleY(1);
		}
	}

	.duck-bar-a,
	.duck-bar-b {
		transform-origin: bottom center;
		animation: duck-bar-eq 0.9s ease-in-out infinite;
	}

	.duck-bar-b {
		animation-delay: 0.25s;
	}

	@keyframes donut-arc-entrance {
		from {
			opacity: 0.2;
			transform: rotate(-110deg) scale(0.94);
		}
		to {
			opacity: 1;
			transform: rotate(-90deg) scale(1);
		}
	}

	.donut-enter {
		animation: donut-arc-entrance calc(320ms * var(--motion-scale, 1)) var(--ease-spring, cubic-bezier(0.22, 1, 0.36, 1)) both;
	}

	@keyframes cache-sweep-across {
		0% {
			transform: translateX(-100%);
			opacity: 0;
		}
		25% {
			opacity: 0.85;
		}
		100% {
			transform: translateX(100%);
			opacity: 0;
		}
	}

	.settings-tab-pill-active.is-animated {
		transition:
			transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
			width 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.settings-tab-pill-hover.is-animated {
		transition:
			transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
			width 220ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.cache-sweep-beam {
		background: linear-gradient(105deg, transparent 25%, rgba(255, 255, 255, 0.45) 50%, transparent 75%);
		animation: cache-sweep-across 520ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
	}

	:global(:root[data-perf='low']) .about-stagger,
	:global(:root[data-perf='low']) .about-hero-mesh,
	:global(:root[data-perf='low']) .about-hero-orb-1,
	:global(:root[data-perf='low']) .about-hero-orb-2,
	:global(:root[data-perf='low']) .about-hero-orb-3,
	:global(:root[data-perf='low']) .donut-enter,
	:global(:root[data-perf='low']) .crossfade-scan,
	:global(:root[data-perf='low']) .activity-wave-flow,
	:global(:root[data-perf='low']) .notif-live-dot,
	:global(:root[data-perf='low']) .audio-eq-bar,
	:global(:root[data-perf='low']) .queue-flow-path,
	:global(:root[data-perf='low']) .duck-bar-a,
	:global(:root[data-perf='low']) .duck-bar-b,
	:global(:root[data-motion-pace='minimal']) .about-stagger,
	:global(:root[data-motion-pace='minimal']) .donut-enter,
	:global(:root[data-motion-pace='minimal']) .crossfade-scan,
	:global(:root[data-motion-pace='minimal']) .activity-wave-flow,
	:global(:root[data-motion-pace='minimal']) .notif-live-dot,
	:global(:root[data-motion-pace='minimal']) .audio-eq-bar,
	:global(:root[data-motion-pace='minimal']) .queue-flow-path,
	:global(:root[data-motion-pace='minimal']) .duck-bar-a,
	:global(:root[data-motion-pace='minimal']) .duck-bar-b {
		animation: none;
	}

	:global(:root[data-hibernated='true']) .about-hero-mesh,
	:global(:root[data-hibernated='true']) .about-hero-orb-1,
	:global(:root[data-hibernated='true']) .about-hero-orb-2,
	:global(:root[data-hibernated='true']) .about-hero-orb-3,
	:global(:root[data-hibernated='true']) .crossfade-scan,
	:global(:root[data-hibernated='true']) .activity-wave-flow,
	:global(:root[data-hibernated='true']) .notif-live-dot,
	:global(:root[data-hibernated='true']) .audio-eq-bar,
	:global(:root[data-hibernated='true']) .queue-flow-path,
	:global(:root[data-hibernated='true']) .duck-bar-a,
	:global(:root[data-hibernated='true']) .duck-bar-b {
		animation-play-state: paused;
	}

	@media (prefers-reduced-motion: reduce) {
		:global(:root:not([data-perf='high'])) .about-stagger,
		:global(:root:not([data-perf='high'])) .about-hero-mesh,
		:global(:root:not([data-perf='high'])) .about-hero-orb-1,
		:global(:root:not([data-perf='high'])) .about-hero-orb-2,
		:global(:root:not([data-perf='high'])) .about-hero-orb-3,
		:global(:root:not([data-perf='high'])) .crossfade-scan,
		:global(:root:not([data-perf='high'])) .activity-wave-flow,
		:global(:root:not([data-perf='high'])) .notif-live-dot,
		:global(:root:not([data-perf='high'])) .audio-eq-bar,
		:global(:root:not([data-perf='high'])) .queue-flow-path,
		:global(:root:not([data-perf='high'])) .duck-bar-a,
		:global(:root:not([data-perf='high'])) .duck-bar-b,
		:global(:root:not([data-perf='high'])) .donut-enter,
		:global(:root:not([data-perf='high'])) .cache-sweep-beam {
			animation: none;
		}
	}
</style>
