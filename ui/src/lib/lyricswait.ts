import type * as api from '$lib/api';

const INSTRUMENTAL_GAP_MS = 5000;

function isBlankLine(text: string): boolean {
	const cleaned = text.trim();
	return !cleaned || /^[♪♫🎵🎶•·.\-—–\s]+$/.test(cleaned);
}

function estimateLineEndMs(line: api.LyricLine, nextStartMs: number | undefined): number {
	const start = line.time_ms ?? 0;
	if (line.end_time_ms !== undefined && line.end_time_ms > start) {
		return line.end_time_ms;
	}
	if (line.words && line.words.length > 0) {
		const lastEnd = line.words[line.words.length - 1].end_ms;
		if (lastEnd > start) return lastEnd;
	}
	const wordCount = Math.max(1, line.text.trim().split(/\s+/).filter(Boolean).length);
	const estimatedVocal = Math.min(4800, Math.max(1800, wordCount * 420));
	if (nextStartMs !== undefined && nextStartMs > start) {
		return Math.min(start + estimatedVocal, nextStartMs);
	}
	return start + estimatedVocal;
}

export interface LyricsWaitState {
	/** True while in intro (before first sung line) or a >5s mid-song instrumental gap */
	waiting: boolean;
	/** 'intro' | 'break' | 'instrumental' | null */
	kind: 'intro' | 'break' | 'instrumental' | null;
	/** Index after which the mid-song wait dots should appear (-1 for intro) */
	afterIndex: number;
}

/**
 * Determines whether synced lyrics are currently in an intro or a >5s instrumental break.
 * Pure function — safe inside `$derived.by`.
 */
export function getLyricsWaitState(
	lyrics: api.Lyrics | null,
	currentMs: number,
	activeIndex: number
): LyricsWaitState {
	if (!lyrics) return { waiting: false, kind: null, afterIndex: -1 };
	if (lyrics.instrumental) return { waiting: true, kind: 'instrumental', afterIndex: -1 };
	if (!lyrics.synced || !lyrics.lines.length) {
		return { waiting: false, kind: null, afterIndex: -1 };
	}

	const lines = lyrics.lines;

	// 1. Intro: before the first timed sung line begins
	let firstIdx = -1;
	for (let i = 0; i < lines.length; i++) {
		if (lines[i].time_ms !== undefined && !isBlankLine(lines[i].text)) {
			firstIdx = i;
			break;
		}
	}
	if (firstIdx >= 0) {
		const firstMs = lines[firstIdx].time_ms!;
		if (activeIndex < firstIdx && currentMs < firstMs - 180) {
			return { waiting: true, kind: 'intro', afterIndex: -1 };
		}
	}

	if (activeIndex < 0 || activeIndex >= lines.length) {
		return { waiting: false, kind: null, afterIndex: -1 };
	}

	const curr = lines[activeIndex];

	// 2. Explicit empty / instrumental marker line (e.g., "" or "♪")
	if (isBlankLine(curr.text)) {
		return { waiting: true, kind: 'break', afterIndex: activeIndex };
	}

	// 3. Long mid-song instrumental gap (> 5s between end of active line and start of next sung line)
	let nextStartMs: number | undefined;
	for (let j = activeIndex + 1; j < lines.length; j++) {
		if (lines[j].time_ms !== undefined && !isBlankLine(lines[j].text)) {
			nextStartMs = lines[j].time_ms;
			break;
		}
	}

	if (nextStartMs !== undefined) {
		const currEndMs = estimateLineEndMs(curr, nextStartMs);
		const gapMs = nextStartMs - currEndMs;
		if (gapMs > INSTRUMENTAL_GAP_MS && currentMs > currEndMs + 350 && currentMs < nextStartMs - 220) {
			return { waiting: true, kind: 'break', afterIndex: activeIndex };
		}
	}

	return { waiting: false, kind: null, afterIndex: -1 };
}
