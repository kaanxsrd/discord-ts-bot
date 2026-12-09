{{#if job}}
import { gw } from '@repo/db';
{{else}}
{{#if schedule}}
import { gw } from '@repo/db';
{{/if}}
{{/if}}
import type { Bot } from '@vante/core';
{{#if job}}

export interface {{pascal}}Payload {
	guildId: string;
}
{{/if}}

/**
 * `bot.{{camel}}`, the same for every command, event and cron. It's made before
 * login: define jobs and schedules here, and don't touch Discord until they run.
 */
export class {{pascal}}Manager {
{{#if job}}
	private readonly job;

{{/if}}
	constructor(private readonly bot: Bot) {
{{#if job}}
		// with the bot's name: bots share the job table, and one shouldn't run another's jobs
		this.job = gw.jobs.define(`${bot.name}.{{kebab}}`, { run: (payload: {{pascal}}Payload) => this.run(payload) });
{{/if}}
{{#if schedule}}
		// stored in Postgres: one process runs each tick, and a tick missed while the bot was down runs when it's back
		gw.jobs.schedule(`${bot.name}.{{kebab}}.tick`, { every: '{{every}}' }, () => this.tick());
{{/if}}
	}
{{#if job}}

	/** Runs `run` in `delay` ms, or now, even if the bot restarts in between. A failed run is tried again. */
	later(payload: {{pascal}}Payload, delay = 0) {
		return this.job.enqueue(payload, { runAt: new Date(Date.now() + delay) });
	}

	private async run({ guildId }: {{pascal}}Payload) {
		const guild = await this.bot.guilds.fetch(guildId);
		this.bot.log.info(`{{kebab}} ran for ${guild.name}`);
	}
{{/if}}
{{#if schedule}}

	private tick() {
		this.bot.log.info(`{{kebab}}: ${this.bot.guilds.cache.size} servers`);
	}
{{/if}}
{{#unless job}}
{{#unless schedule}}

	/** The bot is there in every method. */
	get servers() {
		return this.bot.guilds.cache.size;
	}
{{/unless}}
{{/unless}}
}
