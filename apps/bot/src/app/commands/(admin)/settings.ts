import { button, channelSelect, confirmAction, panel } from '@repo/utils';
import { BotErrorMessage, BotSuccessMessage, defineCommand, toModalBuilder } from '@vante/core';
import { PermissionFlagsBits } from 'discord.js';
import { settingsPanel } from '#utils';
import prefixModal from '../../modals/prefix.ts';

/** A panel: its handlers are right here, and it works until it expires. */
export default defineCommand({
	description: 'Changes how the bot works in this server',
	permissions: ['ManageGuild'],
	options: [{ name: 'reset', type: 'boolean', description: 'Go back to the default settings' }],
	async execute(ctx) {
		const { bot, guildId } = ctx;
		const actor = { type: 'user', id: ctx.user.id };

		if (ctx.options.getBoolean('reset')) {
			return confirmAction(ctx, {
				title: 'Reset the settings?',
				text: 'The prefix and the log channel go back to their defaults.',
				confirm: 'Reset',
				onConfirm: async () => {
					await bot.settings.reset(guildId, { actor });
					return new BotSuccessMessage(bot.appEmojis, 'The settings are back to their defaults.');
				},
			});
		}

		await panel(ctx, settingsPanel(ctx.settings), {
			'settings:log-channel': channelSelect(async (i) => {
				const channel = i.channels.first();
				const permissions = channel && i.guild.members.me?.permissionsIn(channel.id);
				if (permissions && !permissions.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
					return i.reply(new BotErrorMessage(bot.appEmojis, `I can’t send messages in <#${channel.id}>.`).toEphemeral());
				}
				const settings = await bot.settings.patch(guildId, { logChannelId: channel?.id ?? null }, { actor });
				await i.update(settingsPanel(settings).toMessage());
			}),
			// `app/modals/prefix.ts` saves it and draws the panel again
			'settings:prefix': button(async (i) => {
				const { prefix } = await bot.settings.get(guildId);
				await i.showModal(toModalBuilder(prefixModal, {}, { prefix }));
			}),
		});
	},
});
