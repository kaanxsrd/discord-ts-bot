import type { Bot } from '../client.ts';
import type { CronDefinition } from '../types.ts';

/**
 * Runs `app/crons/` with `Bun.cron`, inside the bot's process. Runs of one cron
 * never overlap: the next is planned when the last has finished.
 *
 * A run is skipped while the bot is offline or reconnecting. For something that
 * must not be missed, or that only one of several bots should do, use
 * `gw.jobs.schedule` instead: it's stored in Postgres and caught up later.
 */
export class CronScheduler {
	private readonly jobs: Bun.CronJob[] = [];

	constructor(private readonly bot: Bot) {}

	start(crons: readonly CronDefinition[]) {
		const { bot } = this;

		for (const cron of crons) {
			this.jobs.push(
				Bun.cron(
					cron.pattern,
					async () => {
						if (!bot.isReady()) return bot.log.debug(`cron '${cron.name}' skipped: not connected`);
						try {
							await cron.execute(bot, await bot.createContext.crons({ bot, cron }));
						} catch (error) {
							bot.log.error(`cron '${cron.name}' failed`, error);
						}
					},
					{ tz: cron.timezone },
				),
			);
		}
	}

	stop() {
		for (const job of this.jobs) job.stop();
		this.jobs.length = 0;
	}
}
