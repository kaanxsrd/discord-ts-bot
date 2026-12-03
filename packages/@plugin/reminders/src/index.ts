import type { Bot } from '@vante/core';
import { ReminderManager } from './reminders.ts';

/** Gives every file that has a `Bot` a typed `bot.reminders`. */
declare module '@vante/core' {
	interface Bot {
		readonly reminders: ReminderManager;
	}
}

/** Reminders that survive restarts. List it under `plugins` in an app's `main.ts`. */
export function reminders() {
	return (bot: Bot) => void Object.assign(bot, { reminders: new ReminderManager(bot) });
}

export { ReminderManager, TooManyReminders } from './reminders.ts';
