import { defineCron } from '@vante/core';

/** For work that can be skipped when the bot is offline. What can't be belongs in `gw.jobs.schedule`. */
export default defineCron({
	name: 'health',
	pattern: '*/30 * * * *',
	execute(bot) {
		const memory = Math.round(process.memoryUsage().rss / 1024 / 1024);
		bot.log.info(`${bot.guilds.cache.size} servers, ${memory} MB, ${Math.round(bot.ws.ping)}ms to the gateway`);
	},
});
