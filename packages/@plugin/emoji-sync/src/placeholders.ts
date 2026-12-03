/**
 * Unicode stand-ins, by emoji name. Each is shown until the image with the same
 * name in `assets/emojis/` has been uploaded, or always if there is none.
 *
 * For a new emoji, add a line here and use `appEmojis.<name>` right away. Add
 * `assets/emojis/<name>.png` whenever you have the art.
 */
export const placeholders = {
	approve: '✅',
	deny: '❌',
	warning: '⚠️',
	information: 'ℹ️',
	loading: '⏳',

	first: '⏮️',
	previous: '◀️',
	next: '▶️',
	last: '⏭️',

	close: '✖️',
	delete: '🗑️',
	edit: '✏️',
	refresh: '🔄',
	settings: '⚙️',

	user: '👤',
	user_add: '📥',
	user_remove: '📤',
	role: '🏷️',
	channel: '#️⃣',
	message: '💬',
	image: '🖼️',
	calendar: '📅',
	clock: '⏰',
	report: '🚩',
} satisfies Record<string, string>;

export type PlaceholderName = keyof typeof placeholders;
