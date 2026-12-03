import { pageButtons, truncate } from '@repo/utils';
import { BotInfoMessage, Container, defineCommand, relativeTimestamp, replay } from '@vante/core';

const PER_PAGE = 5;

/** Pages without a handler: each button runs the command again with another `page`, which can't be typed. */
export default defineCommand({
	description: 'Shows your reminders',
	options: [{ name: 'page', type: 'integer', description: 'Page', min: 1, hidden: true }],
	async execute(ctx) {
		const { bot } = ctx;
		const reminders = await bot.reminders.list(ctx.guildId, ctx.user.id);
		if (!reminders.length) return ctx.respond.reply(new BotInfoMessage(bot.appEmojis, 'You have no reminders here.', false));

		const pages = Math.ceil(reminders.length / PER_PAGE);
		const page = Math.min(ctx.options.getInteger('page') ?? 1, pages);

		const container = new Container().addHeading('Your reminders');
		for (const reminder of reminders.slice((page - 1) * PER_PAGE, page * PER_PAGE)) {
			container.addSection(`${relativeTimestamp(reminder.remindAt)}\n${truncate(reminder.text, 200)}`, bot.reminders.cancelButton(reminder.id));
		}
		const panel = replay('remind list', ctx.user.id);
		if (pages > 1) container.addButtons(...pageButtons(page, pages, (target) => panel.runId({ page: target })));
		await ctx.respond.reply(container);
	},
});
