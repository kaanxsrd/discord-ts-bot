import { defineCommand } from '@vante/core';
import list from './list.ts';

/**
 * Next to `add.ts` and `list.ts`, this gives `/remind` its description. Discord
 * can't run a command that has subcommands, but `!remind` works.
 */
export default defineCommand({
	description: 'Reminders that reach you even if the bot restarts',
	execute: (ctx) => list.execute(ctx),
});
