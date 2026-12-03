/** Loaded before the tests, see `bunfig.toml`. */
import { afterAll } from 'bun:test';
import { createTempDatabase } from './temp-database.ts';

process.env.BOT_TOKEN = 'secret-bot-token';
afterAll(await createTempDatabase());
