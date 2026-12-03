/** `bun start` runs this first. In development, run `bun db:migrate` yourself after `bun db:generate`. */
import { db, sql } from '@repo/db';
import { migrateDatabase } from '@repo/db/migrate';
import { Logger } from '@vante/logs';

await migrateDatabase(db);
await sql.close();
new Logger('migrate').success('the database is up to date');
