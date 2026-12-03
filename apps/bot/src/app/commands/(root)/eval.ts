import { inspect } from 'node:util';
import { defineCommand } from '@vante/core';
import { AttachmentBuilder } from 'discord.js';

const AsyncFunction = (async () => {}).constructor as new (...args: string[]) => (...values: unknown[]) => Promise<unknown>;

/** Runs code inside the bot, for `ROOT_USER_IDS` only. `ctx` and `bot` are there, and `await` works. */
export default defineCommand({
	description: 'Runs JavaScript in the bot',
	rootOnly: true,
	prefixOnly: true,
	options: [{ name: 'code', type: 'string', description: 'The code', required: true }],
	async execute(ctx) {
		const code = ctx.options.getString('code', true).replace(/^```(?:js|ts)?\n?|```$/g, '');

		let output: string;
		try {
			const result = await compile(code)(ctx, ctx.bot);
			output = typeof result === 'string' ? result : inspect(result, { depth: 2 });
		} catch (error) {
			output = inspect(error);
		}

		output = redact(output);
		if (output.length > 1900) return ctx.respond.reply({ files: [new AttachmentBuilder(Buffer.from(output), { name: 'output.js' })] });
		await ctx.respond.reply({ content: `\`\`\`js\n${output.replaceAll('```', '`​``')}\n\`\`\``, allowedMentions: { parse: [] } });
	},
});

/** An expression gives its value; anything longer uses `return`. */
function compile(code: string) {
	try {
		return new AsyncFunction('ctx', 'bot', `return (${code}\n)`);
	} catch {
		return new AsyncFunction('ctx', 'bot', code);
	}
}

/** Printing `bot` or `process.env` shouldn't post a password. */
function redact(text: string) {
	const secrets = Object.entries(process.env).flatMap(([name, value]) => (value && /TOKEN|SECRET|PASS|KEY|DATABASE_URL/i.test(name) ? value : []));
	return secrets.reduce((out, secret) => out.replaceAll(secret, '[redacted]'), text);
}
