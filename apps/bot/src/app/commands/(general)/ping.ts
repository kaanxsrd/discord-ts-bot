import { Container, componentEmoji, defineCommand, replay } from '@vante/core';

/** The smallest command, with a `replay()` button: it runs the command again, and needs no handler. */
export default defineCommand({
	description: 'Shows how fast the bot answers',
	cooldown: 3,
	async execute(ctx) {
		const started = performance.now();
		await ctx.respond.deferReply();
		const roundTrip = performance.now() - started;

		await ctx.respond.editReply(
			new Container()
				.addHeading('Pong!')
				.addFields(
					{ name: 'Gateway', value: `${Math.max(0, Math.round(ctx.bot.ws.ping))}ms` },
					{ name: 'Round trip', value: `${Math.round(roundTrip)}ms` },
				)
				.addButtons(replay('ping', ctx.user.id).button({ label: 'Again', emoji: componentEmoji('refresh') })),
		);
	},
});
