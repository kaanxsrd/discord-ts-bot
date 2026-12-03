import { confirmAction } from '@repo/utils';
import { BotErrorMessage, BotSuccessMessage, defineCommand } from '@vante/core';
import { PermissionFlagsBits } from 'discord.js';

/** Shows permissions, a confirmation, and an entry in the audit log. */
export default defineCommand({
	description: 'Deletes the latest messages in this channel',
	aliases: ['clear'],
	permissions: ['ManageMessages'],
	cooldown: 5,
	options: [
		{ name: 'amount', type: 'integer', description: 'How many messages', required: true, min: 1, max: 100 },
		{ name: 'user', type: 'user', description: 'Only messages from this user' },
	],
	async execute(ctx) {
		const { bot } = ctx;
		const amount = ctx.options.getInteger('amount', true);
		const user = ctx.options.getUser('user');

		const channel = ctx.member.guild.channels.cache.get(ctx.channelId);
		if (!channel?.isTextBased()) return;
		const needed = [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory];
		if (!channel.guild.members.me?.permissionsIn(channel.id).has(needed)) {
			return ctx.respond.reply(new BotErrorMessage(bot.appEmojis, 'I need the Manage Messages and Read Message History permissions here.'));
		}

		await confirmAction(ctx, {
			title: 'Delete messages?',
			text: user ? `Up to ${amount} messages from ${user}, among the last 100 in this channel.` : `The last ${amount} messages in this channel.`,
			confirm: 'Delete',
			onConfirm: async () => {
				// from before the command, so the command and this question stay out of it
				const recent = await channel.messages.fetch({ limit: 100, before: ctx.raw.id });
				const chosen = recent.filter((message) => !user || message.author.id === user.id).first(amount);
				// Discord refuses to delete messages older than two weeks in bulk; `true` skips them
				const deleted = await channel.bulkDelete(chosen, true);

				await bot.gw.audit.record({
					actor: { type: 'user', id: ctx.user.id, label: ctx.user.username },
					action: 'messages.purge',
					entity: { type: 'channel', id: channel.id },
					metadata: { guildId: ctx.guildId, deleted: deleted.size, from: user?.id ?? null },
				});
				return new BotSuccessMessage(bot.appEmojis, `Deleted ${deleted.size} messages.`);
			},
		});
	},
});
