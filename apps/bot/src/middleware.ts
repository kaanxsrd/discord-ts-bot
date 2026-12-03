import { BotErrorMessage, type Middleware, strings } from '@vante/core';
import { PermissionsBitField } from 'discord.js';

/** Runs around every command and context menu. Not calling `execute` refuses it. */
const middleware: Middleware = async (ctx, execute, command) => {
	const { bot, member } = ctx;

	if (command.rootOnly && !bot.isRoot(ctx.user.id)) {
		return ctx.respond.reply(new BotErrorMessage(bot.appEmojis, strings.rootOnly));
	}

	// in this channel, where they can differ from the server's
	const missing = member.permissionsIn(ctx.channelId).missing(new PermissionsBitField(command.permissions ?? []));
	if (missing.length) return ctx.respond.reply(BotErrorMessage.missingPermissions(bot.appEmojis, missing));

	const started = performance.now();
	await execute(ctx);
	bot.log.debug(`${command.name} (${ctx.source}) took ${(performance.now() - started).toFixed(0)}ms`);
};

export default middleware;
