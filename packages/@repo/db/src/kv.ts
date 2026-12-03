import { eq } from 'drizzle-orm';
import { db, schema } from './client.ts';

export const kv = {
	async get(key: string): Promise<string | null> {
		const [row] = await db.select({ value: schema.kv.value }).from(schema.kv).where(eq(schema.kv.key, key));
		return row?.value ?? null;
	},
	async set(key: string, value: string): Promise<void> {
		await db.insert(schema.kv).values({ key, value }).onConflictDoUpdate({ target: schema.kv.key, set: { value } });
	},
	async delete(key: string): Promise<void> {
		await db.delete(schema.kv).where(eq(schema.kv.key, key));
	},
};
