import { BotErrorMessage, BotSuccessMessage, defineComponent } from '@vante/core';

/**
 * Every button whose customId is `reminder:cancel:<id>`. Nothing is kept in
 * memory, so a button from before a restart still works.
 */
export default defineComponent({
	type: 'button',
	params: ['id'],
	async execute(ctx) {
		// anyone who sees the message can click, and `cancel` checks whose reminder it is
		const cancelled = await ctx.bot.reminders.cancel(ctx.params.id, ctx.user.id);
		const notice = cancelled
			? new BotSuccessMessage(ctx.bot.appEmojis, 'Reminder cancelled.')
			: new BotErrorMessage(ctx.bot.appEmojis, 'That reminder is gone, or it isn’t yours.');
		await ctx.raw.reply(notice.toEphemeral());
	},
});
