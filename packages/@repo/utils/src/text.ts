/** Cuts `text` to at most `max` characters, ending in `…` when it had to. */
export function truncate(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
