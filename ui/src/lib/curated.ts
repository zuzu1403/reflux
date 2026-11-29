import type { HomeChip, Mood, MoodSection } from './api';

export const VPOP_SYNTHETIC_PARAMS = '__reflux_vpop__';

/** Normalize text to ASCII lowercase with Vietnamese đ/Đ mapped to d. */
export function normalizeCategoryText(text: string): string {
	return text
		.replace(/[đĐ]/g, 'd')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

const BLOCKED_CATEGORY_PATTERNS: RegExp[] = [
	/\bhanukkah\b/,
	/\bbollywood\b/,
	/\ban do\b/,
	/\bindian\b/,
	/\bdesi\b/,
	/\ba rap\b/,
	/\barab\w*\b/,
	/\bchau phi\b/,
	/\bafrica\w*\b/,
	/\bafro\w*\b/,
	/\bindonesia\w*\b/,
	/\bthai lan\b/,
	/\bthai[\s-]*pop\b/,
	/\breggae\w*\b/,
	/\bcaribbean\b/,
	/\bcountry\b/,
	/\bamericana\b/,
	/\bgia dinh\b/,
	/\bfamily\b/,
	/\bkids?\b/,
	/\bnhac theo mua\b/,
	/\bseasonal\b/,
	/\bholidays?\b/,
	/\bchristmas\b/,
	/\bramadan\b/,
	/\bdiwali\b/,
	/\bkwanzaa\b/,
	/\blatinh?\b/,
	/\bmetal\b/,
	/\bblues\b/,
	/\bnhac cac thap nien\b/,
	/\bdecades?\b/,
	/\bchristian\b/,
	/\bgospel\b/,
	/\bturkish\b/,
	/\biraqi\b/,
	/\brussian\b/,
	/\bsertanejo\b/,
	/\bopm\b/,
	/\bregional mexican\b/,
	/\bgaming\b/
];

/** True when a mood, genre, chip, or shelf title is an off-taste regional/holiday category. */
export function isBlockedCategoryTitle(title: string): boolean {
	const norm = normalizeCategoryText(title);
	return BLOCKED_CATEGORY_PATTERNS.some((re) => re.test(norm));
}

// Specific pops (V-Pop, K-Pop, J-Pop, Mandopop/C-Pop) are tested before generic Pop so Asian/regional
// pop categories never misclassify as US-UK Pop, while display priority still places Pop #2.
const GENRE_RULES: { priority: number; re: RegExp }[] = [
	{ priority: 1, re: /\b(v-?\s*pop|nhac viet|vietnamese|viet pop|bolero)\b/ },
	{ priority: 3, re: /\b(k-?\s*pop|nhac han|korean pop)\b/ },
	{ priority: 9, re: /\b(j-?\s*pop|nhac nhat|japanese pop)\b/ },
	{ priority: 10, re: /\b(mandopop|cantopop|c-?\s*pop|nhac hoa)\b/ },
	{ priority: 4, re: /\b(dance|electronic|edm|house|techno)\b/ },
	{ priority: 5, re: /\b(hip-?\s*hop|rap)\b/ },
	{ priority: 6, re: /(r\s*&\s*b|\brnb\b|\bsoul\b)/ },
	{ priority: 7, re: /\b(indie|alternative)\b/ },
	{ priority: 8, re: /\b(acoustic|dan ca|folk|ballad|singer-?songwriter)\b/ },
	{ priority: 11, re: /\b(nhac phim|nhac kich|soundtrack|ost|musical|anime)\b/ },
	{ priority: 12, re: /\b(co dien|classical)\b/ },
	{ priority: 13, re: /\bjazz\b/ },
	{ priority: 14, re: /\brock\b/ },
	{ priority: 2, re: /\b(us-?\s*uk|pop hits?|pop)\b/ }
];

const DECADE_PATTERN = /\b(thap nien|19[5-9]0s?|20[0-2]0s?|[6-9]0s|'?\d0s)\b/;

export type MoodKey =
	| 'focus'
	| 'chill'
	| 'energy'
	| 'workout'
	| 'happy'
	| 'romance'
	| 'sad'
	| 'party'
	| 'other';

const MOOD_RULES: { key: MoodKey; priority: number; viTitle?: string; re: RegExp }[] = [
	{ key: 'focus', priority: 1, viTitle: 'Tập trung', re: /\b(tap trung|focus|study)\b/ },
	{ key: 'chill', priority: 2, viTitle: 'Thư giãn', re: /\b(thu gian|chill|relax)\b/ },
	{
		key: 'energy',
		priority: 3,
		viTitle: 'Năng lượng',
		re: /\b(nap nang luong|nhac nap nang luong|nang luong|energize|energy)\b/
	},
	{
		key: 'workout',
		priority: 4,
		viTitle: 'Tập luyện',
		re: /\b(tap luyen|tap the duc|workout|fitness|gym)\b/
	},
	{ key: 'happy', priority: 5, viTitle: 'Vui tươi', re: /\b(tuoi vui|vui tuoi|feel good|happy|upbeat)\b/ },
	{ key: 'romance', priority: 6, viTitle: 'Lãng mạn', re: /\b(lang man|romance|romantic)\b/ },
	{ key: 'sad', priority: 7, viTitle: 'Sâu lắng', re: /\b(buon|sau lang|sad|melancholy)\b/ },
	{ key: 'party', priority: 8, viTitle: 'Tiệc tùng', re: /\b(party|tiec tung)\b/ },
	{ key: 'other', priority: 9, re: /\b(tren duong di|commute|driving)\b/ },
	{ key: 'other', priority: 10, re: /\b(ru ngu|de ngu|sleep|bedtime)\b/ }
];

const CORE_MOOD_PRIORITY_MAX = 8;

export function classifyMoodKey(title: string): MoodKey {
	const norm = normalizeCategoryText(title);
	for (const rule of MOOD_RULES) {
		if (rule.re.test(norm)) return rule.key;
	}
	return 'other';
}

export function normalizeMoodDisplayTitle(title: string, locale = 'vi'): string {
	if (!locale.startsWith('vi')) return title;
	const norm = normalizeCategoryText(title);
	for (const rule of MOOD_RULES) {
		if (rule.viTitle && rule.re.test(norm)) return rule.viTitle;
	}
	return title;
}

function matchPriority(title: string, rules: { priority: number; re: RegExp }[]): number | null {
	if (isBlockedCategoryTitle(title)) return null;
	const norm = normalizeCategoryText(title);
	for (const rule of rules) {
		if (rule.re.test(norm)) return rule.priority;
	}
	return null;
}

function isGenreOrDecadeTitle(title: string): boolean {
	const norm = normalizeCategoryText(title);
	if (DECADE_PATTERN.test(norm)) return true;
	return GENRE_RULES.some((r) => r.re.test(norm));
}

function curateListByRules<T extends { title: string }>(
	items: T[],
	rules: { priority: number; re: RegExp }[]
): { matched: { item: T; priority: number }[]; unblocked: T[] } {
	const unblocked = items.filter((item) => !isBlockedCategoryTitle(item.title));
	const matched: { item: T; priority: number }[] = [];
	for (const item of unblocked) {
		const priority = matchPriority(item.title, rules);
		if (priority !== null) matched.push({ item, priority });
	}
	matched.sort((a, b) => a.priority - b.priority);
	return { matched, unblocked };
}

/** Curate Search browse sections ("For you", "Moods & moments", "Genres") with modern taste priority. */
export function curateMoodSections(sections: MoodSection[], locale: string): MoodSection[] {
	const n = sections.length;
	const isVi = locale.startsWith('vi');
	const movedToGenres: Mood[] = [];

	const rawMapped = sections.map((sec, i) => {
		const kind = i === n - 1 ? 'genres' : i === n - 2 ? 'moods' : 'for-you';
		if (kind === 'for-you') {
			const clean = sec.items.filter((m) => !isBlockedCategoryTitle(m.title));
			const moodOnly = clean.filter((m) => !isGenreOrDecadeTitle(m.title));
			const extractedGenres = clean.filter((m) => isGenreOrDecadeTitle(m.title));
			const kept =
				moodOnly.length >= 2
					? moodOnly
					: clean;
			if (moodOnly.length >= 2) {
				movedToGenres.push(...extractedGenres);
			}
			return {
				...sec,
				title: isVi ? 'Khám phá nhanh' : sec.title,
				items: kept.map((m) => ({
					...m,
					title: normalizeMoodDisplayTitle(m.title, locale)
				}))
			};
		}

		if (kind === 'moods') {
			const { matched, unblocked } = curateListByRules(sec.items, MOOD_RULES);
			const coreMatched = matched.filter((entry) => entry.priority <= CORE_MOOD_PRIORITY_MAX);
			const selected =
				coreMatched.length >= 3
					? coreMatched.map((entry) => entry.item)
					: matched.length >= 3
						? matched.map((entry) => entry.item).slice(0, 8)
						: unblocked.slice(0, 8);
			return {
				...sec,
				title: isVi ? 'Tâm trạng & Hoạt động' : sec.title,
				items: selected.map((m) => ({
					...m,
					title: normalizeMoodDisplayTitle(m.title, locale)
				}))
			};
		}

		return {
			...sec,
			title: isVi ? 'Thể loại & Thập niên' : sec.title
		};
	});

	return rawMapped.map((sec, i) => {
		const kind = i === n - 1 ? 'genres' : i === n - 2 ? 'moods' : 'for-you';
		if (kind !== 'genres') return sec;

		const seenParams = new Set<string>();
		const combined: Mood[] = [];
		for (const item of [...sec.items, ...movedToGenres]) {
			if (seenParams.has(item.params)) continue;
			seenParams.add(item.params);
			combined.push(item);
		}
		const { matched, unblocked } = curateListByRules(combined, GENRE_RULES);
		const extraDecades = combined.filter(
			(item) => DECADE_PATTERN.test(normalizeCategoryText(item.title)) && !matched.some((e) => e.item.params === item.params)
		);
		const hasVPop = matched.some((entry) => entry.priority === 1);
		const baseItems: Mood[] = [
			...(matched.length >= 3 ? matched.map((entry) => entry.item) : unblocked),
			...extraDecades
		];

		const items = hasVPop
			? baseItems
			: [
					{
						title: isVi ? 'Nhạc Việt / V-Pop' : 'V-Pop',
						params: VPOP_SYNTHETIC_PARAMS,
						color: '#f43f5e'
					},
					...baseItems
				];

		return { ...sec, items };
	});
}

/** Filter and sort Home mood pill tabs identically to Search Moods with modern concise titles. */
export function curateHomeChips(chips: HomeChip[], locale = 'vi'): HomeChip[] {
	const { matched, unblocked } = curateListByRules(chips, MOOD_RULES);
	const core = matched.filter((entry) => entry.priority <= CORE_MOOD_PRIORITY_MAX);
	const list =
		core.length >= 3
			? core.map((entry) => entry.item)
			: matched.length >= 3
				? matched.map((entry) => entry.item)
				: unblocked;
	return list.map((c) => ({
		...c,
		title: normalizeMoodDisplayTitle(c.title, locale)
	}));
}
