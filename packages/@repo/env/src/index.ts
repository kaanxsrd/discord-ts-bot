import { z } from 'zod';

export { z };

/** The exit code for a setup problem. The supervisor doesn't restart a bot that ends with it. */
export const CONFIG_EXIT_CODE = 78;

/**
 * Checks the environment variables one caller needs. If any are wrong, it lists
 * them all and ends the process: nothing can run without them. Each caller passes only its own shape, so `db:generate` needs a
 * `DATABASE_URL` but no bot token.
 *
 * Bun loads `.env` by itself. This reads `process.env` rather than `Bun.env`
 * because drizzle-kit evaluates its config under Node.
 */
export function parseEnv<Shape extends z.ZodRawShape>(shape: Shape): z.infer<z.ZodObject<Shape>> {
	// `.env.example` ships optional variables as `KEY=`, which arrives as ''
	const present = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
	const result = z.object(shape).safeParse(present);

	if (!result.success) {
		console.error(`Environment variables are missing or wrong:\n${z.prettifyError(result.error)}\nSee .env.example, and put them in .env.`);
		process.exit(CONFIG_EXIT_CODE);
	}

	return result.data;
}
