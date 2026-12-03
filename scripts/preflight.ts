/**
 * Runs before `dev` and `start`. Bun connects to Postgres on the first query,
 * so without this a database that isn't running shows up later, as a stack
 * trace from whichever command asked first.
 */
import { parseEnv, z } from '@repo/env';
import { Logger } from '@vante/logs';
import { SQL } from 'bun';

const log = new Logger('preflight');
const env = parseEnv({ DATABASE_URL: z.string().min(1) });

const HINTS: Record<string, string> = {
	ERR_POSTGRES_CONNECTION_REFUSED: 'connection refused. Is it running? `docker compose up -d postgres` starts the local one',
	ERR_POSTGRES_CONNECTION_TIMEOUT: 'timed out. The host is unreachable or a firewall blocks it',
	ERR_POSTGRES_AUTHENTICATION_FAILED: 'wrong user or password in DATABASE_URL',
	ERR_POSTGRES_AUTHENTICATION_FAILED_PBKDF2: 'wrong user or password in DATABASE_URL',
};

/** Host and database only: the URL holds the password. */
function target() {
	const url = URL.parse(env.DATABASE_URL);
	return url ? `${url.host}${url.pathname}` : 'DATABASE_URL, which is not a valid URL';
}

const sql = new SQL({ url: env.DATABASE_URL, max: 1, connectionTimeout: 5 });
try {
	await sql`select 1`;
	log.success(`Postgres is reachable (${target()})`);
} catch (error) {
	const { code = '', message } = error as Error & { code?: string };
	log.error(`Postgres at ${target()}: ${HINTS[code] ?? message}`);
	process.exitCode = 1;
} finally {
	await sql.close({ timeout: 0 }).catch(() => {});
}
