import { migrate } from 'drizzle-orm/bun-sql/migrator';
import type { Db } from './client.ts';

/** Applies the new files in `migrations/`. */
export async function migrateDatabase(db: Db) {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../migrations` });
}
