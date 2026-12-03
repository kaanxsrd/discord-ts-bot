/** The accent colours for system states. */
export const COLOURS = {
	Success: 0x57f287,
	Warning: 0xfee75c,
	Danger: 0xed4245,
} as const;

export type ColourResolvable = keyof typeof COLOURS | number | `#${string}`;

export function resolveColour(colour: ColourResolvable): number {
	if (typeof colour === 'number') return colour;

	const named = COLOURS[colour as keyof typeof COLOURS];
	if (named !== undefined) return named;

	const parsed = Number.parseInt(colour.replace(/^#/, ''), 16);
	if (Number.isNaN(parsed)) throw new Error(`Invalid colour: '${colour}'`);

	return parsed;
}
