import { parseEnv, z } from '@repo/env';
import { SQL } from 'bun';
import { drizzle } from 'drizzle-orm/bun-sql';
import * as schema from './schema/index.ts';

const env = parseEnv({
	DATABASE_URL: z.string().min(1),
	DATABASE_POOL_SIZE: z.coerce.number().int().positive().default(10),
});

export const sql = new SQL({
	url: env.DATABASE_URL,
	max: env.DATABASE_POOL_SIZE,
	// hosted Postgres and PgBouncer drop idle sockets; recycle them first
	idleTimeout: 30,
});

/**
 * Give every timestamp column `withTimezone: true`. Bun's driver returns a
 * `Date`, and drizzle misreads that for a plain `timestamp` on any machine
 * that isn't in UTC.
 */
export const db = drizzle({ client: sql, schema });

export type Db = typeof db;
export { schema };
