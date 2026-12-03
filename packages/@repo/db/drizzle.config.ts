import { parseEnv, z } from '@repo/env';
import { defineConfig } from 'drizzle-kit';

/** Run through the root `db:*` scripts, so paths are relative to the repo root. */
const env = parseEnv({ DATABASE_URL: z.string().min(1) });

export default defineConfig({
	dialect: 'postgresql',
	schema: './packages/@repo/db/src/schema/index.ts',
	out: './packages/@repo/db/migrations',
	dbCredentials: { url: env.DATABASE_URL },
});
