import { defineCron } from '@vante/core';

/**
 * Skipped while the bot is down, and run by every process that has it. For
 * work that can't be, use `gw.jobs.schedule` in a plugin.
 */
export default defineCron({
	name: '{{kebab}}',
	pattern: '{{pattern}}',
{{#if timezone}}
	timezone: '{{timezone}}',
{{/if}}
	execute(bot) {
		bot.log.info(`{{kebab}}: ${bot.guilds.cache.size} servers`);
	},
});
