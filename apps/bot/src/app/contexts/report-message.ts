import { BotErrorMessage, defineContext } from '@vante/core';
import reportModal from '../modals/report.ts';

/** Right-click a message → Apps → Report Message. */
export default defineContext({
	type: 'message',
	ephemeral: true,
	cooldown: 30,
	async execute(ctx) {
		if (!ctx.settings.logChannelId) {
			return ctx.respond.reply(new BotErrorMessage(ctx.bot.appEmojis, 'This server hasn’t chosen a log channel, so nobody would see the report.'));
		}
		await ctx.respond.showModal(reportModal, { channelId: ctx.target.message.channelId, messageId: ctx.target.message.id });
	},
});
