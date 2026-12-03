// Written by `bun scripts/manifest.ts` from `assets/emojis/`. Don't edit it: add or remove an image instead.

export const emojis = {
	approve: 'approve.png',
	calendar: 'calendar.png',
	channel: 'channel.png',
	clock: 'clock.png',
	close: 'close.png',
	delete: 'delete.png',
	deny: 'deny.png',
	edit: 'edit.png',
	first: 'first.png',
	image: 'image.png',
	information: 'information.png',
	last: 'last.png',
	loading: 'loading.png',
	message: 'message.png',
	next: 'next.png',
	previous: 'previous.png',
	refresh: 'refresh.png',
	report: 'report.png',
	role: 'role.png',
	settings: 'settings.png',
	user: 'user.png',
	user_add: 'user_add.png',
	user_remove: 'user_remove.png',
	warning: 'warning.png',
} satisfies Record<string, string>;

export type EmojiName = keyof typeof emojis;
