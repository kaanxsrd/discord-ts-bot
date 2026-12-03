import { TooManyReminders } from '@plugin/reminders';
import { parseDuration } from '@repo/utils';
import { BotErrorMessage, BotSuccessMessage, defineCommand, fullTimestamp, relativeTimestamp } from '@vante/core';

const MIN_MS = 10_000;
const MAX_MS = 365 * 24 * 60 * 60_000;

/** `/remind add`, and `!remind add 1h30m take the pizza out`. */
export default defineCommand({
	description: 'Reminds you of something later',
	cooldown: 3,
	options: [
		{ name: 'in', type: 'string', description: 'How long from now: 10m, 1h30m, 2d', required: true, rest: false },
		{ name: 'text', type: 'string', description: 'What to remind you of', required: true, maxLength: 1000 },
	],
	async execute(ctx) {
		const { bot } = ctx;
		const delay = parseDuration(ctx.options.getString('in', true));
		if (delay === null || delay < MIN_MS || delay > MAX_MS) {
			return ctx.respond.reply(new BotErrorMessage(bot.appEmojis, 'Give a time from 10 seconds to a year, such as `10m`, `1h30m` or `2d`.'));
		}

		try {
			const reminder = await bot.reminders.create({
				guildId: ctx.guildId,
				channelId: ctx.channelId,
				userId: ctx.user.id,
				text: ctx.options.getString('text', true),
				remindAt: new Date(Date.now() + delay),
			});
			const when = `${fullTimestamp(reminder.remindAt)} (${relativeTimestamp(reminder.remindAt)})`;
			await ctx.respond.reply(
				new BotSuccessMessage(bot.appEmojis, `I’ll remind you here on ${when}.`).addButtons(bot.reminders.cancelButton(reminder.id)),
			);
		} catch (error) {
			if (!(error instanceof TooManyReminders)) throw error;
			await ctx.respond.reply(
				new BotErrorMessage(bot.appEmojis, `You can have ${error.max} reminders at a time. Cancel one with \`remind list\` first.`),
			);
		}
	},
});
