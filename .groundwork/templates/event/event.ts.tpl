import { defineEvent } from '@vante/core';
import { Events } from 'discord.js';

/** `args` are the event's own, typed from its name, then the context. */
export default defineEvent({
	name: Events.{{pascal}},
{{#if once}}
	once: true,
{{/if}}
	execute(bot, ...args) {
		bot.log.debug('{{kebab}}', args.length);
	},
});
