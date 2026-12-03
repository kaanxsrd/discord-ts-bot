const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const UNITS: Record<string, number> = { s: SECOND, sec: SECOND, m: MINUTE, min: MINUTE, h: HOUR, hour: HOUR, d: DAY, day: DAY, w: WEEK, week: WEEK };

/** `90s`, `10 min`, `1h30m`, `2 days` as milliseconds, or `null` when it's none of those. */
export function parseDuration(input: string): number | null {
	const text = input.trim().toLowerCase();
	if (!/^(\d+\s*[a-z]+\s*)+$/.test(text)) return null;

	let total = 0;
	for (const [, amount, unit = ''] of text.matchAll(/(\d+)\s*([a-z]+)/g)) {
		const size = UNITS[unit] ?? UNITS[unit.replace(/s$/, '')];
		if (!size) return null;
		total += Number(amount) * size;
	}
	return Number.isSafeInteger(total) ? total : null;
}
