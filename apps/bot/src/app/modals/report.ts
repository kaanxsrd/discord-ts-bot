import { BotErrorMessage, BotSuccessMessage, defineModal, log, sendLog } from '@vante/core';

/** `ctx.fields` and `ctx.params` are typed from what's declared here. */
export default defineModal({
	title: 'Report a message',
	params: ['channelId', 'messageId'],
	fields: [{ id: 'reason', label: 'What’s wrong with it?', style: 'paragraph', required: true, maxLength: 500 }],
	async execute(ctx) {
		const { guild } = ctx.member;
		const channel = guild.channels.cache.get(ctx.params.channelId);
		const message = channel?.isTextBased() ? await channel.messages.fetch(ctx.params.messageId).catch(() => null) : null;
		if (!message) return ctx.raw.reply(new BotErrorMessage(ctx.bot.appEmojis, 'That message was deleted in the meantime.').toEphemeral());

		const sent = await sendLog(guild, ctx.settings.logChannelId, {
			title: 'Message reported',
			icon: 'report',
			url: message.url,
			rows: [log.user('Author', message.author), log.user('Reported by', ctx.user), log.channel('Channel', channel)],
			blocks: [
				{ label: 'Reason', text: ctx.fields.reason },
				{ label: 'Message', text: message.content },
			],
		});
		const notice = sent
			? new BotSuccessMessage(ctx.bot.appEmojis, 'Thanks, the moderators will see it.')
			: new BotErrorMessage(ctx.bot.appEmojis, 'I can’t write in the log channel. Please tell a moderator.');
		await ctx.raw.reply(notice.toEphemeral());
	},
});
