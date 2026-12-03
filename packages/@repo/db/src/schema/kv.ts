import { pgTable, text } from 'drizzle-orm/pg-core';

/** Small facts the framework remembers between restarts, such as the hash of each uploaded emoji. */
export const kv = pgTable('kv', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
});
