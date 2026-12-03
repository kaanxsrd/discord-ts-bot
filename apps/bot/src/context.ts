import type { GuildSettings } from '@repo/db';
import type { BaseCommandContext, CommandContext, CommandDefinition, ContextCreators } from '@vante/core';

/** What this app adds to `ctx`. Whatever is declared here must be built below. */
declare module '@vante/core' {
	interface CommandContext {
		/** This server's settings. */
		settings: GuildSettings;
	}
}

export default {
	async commands({ command: _command, ...ctx }: BaseCommandContext & { command: CommandDefinition }): Promise<CommandContext> {
		return { ...ctx, settings: await ctx.bot.settings.get(ctx.guildId) };
	},
} satisfies Partial<ContextCreators>;
