import { SQL } from 'bun';

/**
 * Makes a migrated database of its own on the server in `DATABASE_URL`, and
 * points this process at it. Your development data isn't touched. Call it before
 * anything imports `@repo/db`. Returns what drops it again.
 */
export async function createTempDatabase() {
	const url = new URL(process.env.DATABASE_URL || 'postgres://bot:bot@localhost:5432/bot');
	const name = `bot_test_${process.pid}`;
	const admin = new SQL({ url: url.href, max: 1 });

	await admin.unsafe(`create database ${name}`);
	url.pathname = `/${name}`;
	process.env.DATABASE_URL = url.href;

	const { db, sql } = await import('@repo/db');
	const { migrateDatabase } = await import('@repo/db/migrate');
	await migrateDatabase(db);

	return async () => {
		await sql.close();
		await admin.unsafe(`drop database ${name} with (force)`);
		await admin.close();
	};
}
