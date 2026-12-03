/**
 * Gives the tests a database of their own on the server in `DATABASE_URL`, and
 * drops it afterwards. Your development data isn't touched.
 */
import { afterAll } from 'bun:test';
import { SQL } from 'bun';

const url = new URL(process.env.DATABASE_URL || 'postgres://bot:bot@localhost:5432/bot');
const name = `bot_test_${process.pid}`;
const admin = new SQL({ url: url.href, max: 1 });

await admin.unsafe(`create database ${name}`);
url.pathname = `/${name}`;
process.env.DATABASE_URL = url.href;
process.env.BOT_TOKEN = 'secret-bot-token';

const { db, sql } = await import('@repo/db');
const { migrateDatabase } = await import('@repo/db/migrate');
await migrateDatabase(db);

afterAll(async () => {
	await sql.close();
	await admin.unsafe(`drop database ${name} with (force)`);
	await admin.close();
});
