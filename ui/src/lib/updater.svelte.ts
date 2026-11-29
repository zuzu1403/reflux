import { APP_BUILD, APP_DISPLAY_VERSION, APP_NAME } from './appversion';
import * as api from './api';
import type { UnlistenFn } from '@tauri-apps/api/event';

export const CURRENT_VERSION = APP_DISPLAY_VERSION;
export const CURRENT_BUILD = APP_BUILD;

/** Fixed GitHub Releases manifest URL for Reflux in-app auto-updater. */
export const UPDATE_MANIFEST_URL =
	'https://github.com/zuzu1403/reflux-releases/releases/latest/download/version.json';
export const RELEASES_FALLBACK_URL = 'https://github.com/zuzu1403/reflux-releases/releases/latest';

export const QUIET_INTERVAL_MS = 12 * 60 * 60 * 1000;

export interface AvailableUpdate {
	version: string;
	build?: number;
	releaseName: string;
	rollback: boolean;
	channel: string;
	releaseDate?: string;
	downloadUrl: string;
	features: string[];
	whatsNew: string[];
	fixes: string[];
}

export type UpdatePhase = 'idle' | 'downloading' | 'launching' | 'error';

export const updateState = $state({
	available: null as AvailableUpdate | null,
	dismissed: false,
	modalOpen: false,
	canInstall: true,
	checking: false,
	installing: false,
	phase: 'idle' as UpdatePhase,
	downloaded: 0,
	total: 0,
	percent: 0,
	speedBps: 0,
	errorMessage: ''
});

function parseBuildNumber(raw: unknown): number | null {
	if (typeof raw === 'number' && Number.isFinite(raw) && Number.isInteger(raw)) {
		return raw;
	}
	if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
		return Number.parseInt(raw.trim(), 10);
	}
	return null;
}

function normalizeVersionTuple(raw: string): [number, number, number] {
	const cleaned = raw.trim().replace(/^v/i, '').split(/[-+]/)[0] ?? '';
	const parts = cleaned.split('.').map((part) => {
		const n = Number.parseInt(part, 10);
		return Number.isFinite(n) && n >= 0 ? n : 0;
	});
	return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Strict version comparison (zero false positives on same version/build):
 * 1. If `remoteBuild` is a valid integer, ONLY `remoteBuild > currentBuild` counts as an update
 *    (if `remoteBuild <= currentBuild`, immediately return `false`).
 * 2. Only when `remoteBuild` is absent, fall back to normalized 3-part `[major, minor, patch]`
 *    numeric comparison (`>` strictly; equal `[1,0,8] === [1,0,8]` returns `false`).
 */
export function hasUpdate(
	remoteVersion: string,
	remoteBuild?: unknown,
	currentVersion = CURRENT_VERSION,
	currentBuild = CURRENT_BUILD
): boolean {
	const parsedBuild = parseBuildNumber(remoteBuild);
	if (parsedBuild !== null) {
		return parsedBuild > currentBuild;
	}
	const [rMaj, rMin, rPat] = normalizeVersionTuple(remoteVersion);
	const [cMaj, cMin, cPat] = normalizeVersionTuple(currentVersion);
	if (rMaj !== cMaj) return rMaj > cMaj;
	if (rMin !== cMin) return rMin > cMin;
	if (rPat !== cPat) return rPat > cPat;
	return false;
}

export const isNewerVersion = hasUpdate;

export function availableMessage(a: { version: string; releaseName?: string; rollback?: boolean }): string {
	return a.releaseName?.trim() || `${APP_NAME} v${a.version}`;
}

function stringArray(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	return raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
}

async function fetchManifestText(): Promise<string> {
	try {
		return await api.fetchUpdateManifest(UPDATE_MANIFEST_URL);
	} catch {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), 7000);
		try {
			const res = await fetch(UPDATE_MANIFEST_URL, {
				method: 'GET',
				cache: 'no-store',
				signal: ctrl.signal
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return await res.text();
		} finally {
			clearTimeout(timer);
		}
	}
}

async function fetchManifest(): Promise<AvailableUpdate | null> {
	if (!UPDATE_MANIFEST_URL.trim()) return null;
	const text = await fetchManifestText();
	const json = JSON.parse(text) as Record<string, unknown>;

	const rawVersion =
		typeof json.latestVersion === 'string'
			? json.latestVersion
			: typeof json.version === 'string'
				? json.version
				: '';
	const version = rawVersion.trim().replace(/^v/i, '');
	const parsedBuild = parseBuildNumber(json.build);
	const build = parsedBuild !== null ? parsedBuild : undefined;
	const downloadUrl = typeof json.downloadUrl === 'string' ? json.downloadUrl.trim() : '';

	if (!version || !downloadUrl) return null;

	if (!hasUpdate(version, parsedBuild, CURRENT_VERSION, CURRENT_BUILD)) return null;

	const channel =
		typeof json.channel === 'string' && json.channel.trim() ? json.channel.trim() : 'OFFICIAL';

	const releaseName =
		typeof json.releaseName === 'string' && json.releaseName.trim()
			? json.releaseName.trim()
			: `${APP_NAME} v${version}`;
	const features = stringArray(json.features ?? json.whatsNew);
	const fixes = stringArray(json.fixes);
	const releaseDate = typeof json.releaseDate === 'string' ? json.releaseDate : undefined;

	return {
		version,
		build,
		releaseName,
		rollback: false,
		channel,
		releaseDate,
		downloadUrl,
		features,
		whatsNew: features,
		fixes
	};
}

function syncAvailableUpdate(found: AvailableUpdate | null): void {
	const prev = updateState.available;
	if (found && (!prev || prev.version !== found.version || prev.build !== found.build)) {
		updateState.dismissed = false;
	}
	updateState.available = found;
}

export function dismissHomeUpdateBanner(): void {
	updateState.dismissed = true;
}

export async function checkForUpdatesQuiet(): Promise<void> {
	if (updateState.checking) return;
	updateState.checking = true;
	try {
		const found = await fetchManifest();
		syncAvailableUpdate(found);
		if (!found && !updateState.installing) {
			updateState.modalOpen = false;
		}
	} catch {
		// Silent on background check
	} finally {
		updateState.checking = false;
	}
}

export async function recheckForUpdates(): Promise<void> {
	await checkForUpdatesQuiet();
}

export async function checkForUpdatesInteractive(): Promise<{ message: string; error: boolean }> {
	updateState.checking = true;
	try {
		const found = await fetchManifest();
		syncAvailableUpdate(found);
		if (found) {
			if (!updateState.installing) {
				updateState.phase = 'idle';
				updateState.errorMessage = '';
			}
			updateState.modalOpen = true;
			return { message: `Đã có bản cập nhật mới: ${found.releaseName} (v${found.version})`, error: false };
		}
		if (!updateState.installing) {
			updateState.modalOpen = false;
		}
		return {
			message: `Bạn đang dùng phiên bản mới nhất (v${APP_DISPLAY_VERSION})`,
			error: false
		};
	} catch {
		return { message: 'Không thể kết nối tới máy chủ cập nhật lúc này.', error: true };
	} finally {
		updateState.checking = false;
	}
}

export function openUpdateModal(): void {
	if (updateState.available) {
		if (!updateState.installing && updateState.phase === 'error') {
			updateState.phase = 'idle';
			updateState.errorMessage = '';
		}
		updateState.modalOpen = true;
	}
}

export function openReleasesFallback(): void {
	const target = RELEASES_FALLBACK_URL || updateState.available?.downloadUrl;
	if (target) {
		api.openExternal(target).catch(() => {});
	}
}

export function openDownloadPage(): void {
	const url = updateState.available?.downloadUrl || RELEASES_FALLBACK_URL;
	if (url) {
		api.openExternal(url).catch(() => {});
	}
}

export function closeUpdateModal(): void {
	if (updateState.installing) return;
	updateState.modalOpen = false;
	if (updateState.phase === 'error') {
		updateState.phase = 'idle';
		updateState.errorMessage = '';
	}
}

export async function installUpdate(): Promise<void> {
	const info = updateState.available;
	if (!info?.downloadUrl || updateState.installing) return;

	updateState.installing = true;
	updateState.phase = 'downloading';
	updateState.downloaded = 0;
	updateState.total = 0;
	updateState.percent = 0;
	updateState.speedBps = 0;
	updateState.errorMessage = '';

	let unlisten: UnlistenFn | null = null;
	try {
		unlisten = await api.onUpdateDownloadProgress((p) => {
			updateState.downloaded = p.downloaded;
			updateState.total = p.total;
			updateState.percent = Math.min(100, Math.max(0, p.percent));
			updateState.speedBps = p.speedBps;
			if (p.percent >= 100) {
				updateState.phase = 'launching';
			}
		});
		await api.downloadAndInstallUpdate(info.downloadUrl);
		updateState.percent = 100;
		updateState.phase = 'launching';
	} catch (err) {
		const raw = typeof err === 'string' ? err : err instanceof Error ? err.message : String(err);
		updateState.phase = 'error';
		updateState.installing = false;
		updateState.errorMessage =
			raw && raw.trim()
				? raw.trim()
				: 'Không thể tải hoặc khởi chạy bộ cài đặt. Vui lòng thử lại hoặc tải trực tiếp từ GitHub Releases.';
	} finally {
		if (unlisten) unlisten();
	}
}
