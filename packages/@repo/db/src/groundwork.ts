import { Logger } from '@vante/logs';
import { createGroundwork } from '@vantedev/groundwork';
import { db, schema } from './client.ts';
import { type GuildSettings, guildDefaults, guildSchema } from './settings.ts';

/**
 * Settings, durable jobs, schedules and the audit log, all in your Postgres.
 * Guide for bots: https://github.com/kaanxsrd/groundwork/blob/main/docs/backend.md
 */
export const gw = createGroundwork({
	db,
	tables: schema,
	logger: new Logger('groundwork'),
	// a function, so it's only needed once something is hashed (rate limits, API keys, idempotency)
	secret: () => process.env.GROUNDWORK_SECRET ?? '',
	jobs: {
		// a new job wakes the worker at once (Postgres LISTEN/NOTIFY) instead of waiting for its poll.
		// LISTEN needs a direct connection: behind a transaction pooler (PgBouncer, Neon's -pooler
		// URLs) it falls back on a 30-second poll, so turn this off there
		notify: true,
	},
	audit: {
		// every audited action, typed: `gw.audit.record({ action })` refuses others
		actions: ['settings.update', 'settings.reset', 'messages.purge'],
		entityTypes: ['settings', 'channel'],
	},
});

/**
 * One server's settings: `guildSettings.get(guildId)`. Reads are cached, so
 * asking on every message is fine, and only what a server changed is stored.
 */
export const guildSettings = gw.settings.define('guild', { schema: guildSchema, defaults: guildDefaults, cache: '30s' });

export type { GuildSettings };
