import type { GuildSettings } from '@repo/db';
import { Container, componentEmoji } from '@vante/core';
import { ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType } from 'discord.js';

export function settingsPanel(settings: GuildSettings) {
	const logChannel = new ChannelSelectMenuBuilder()
		.setCustomId('settings:log-channel')
		.setPlaceholder('Choose a log channel')
		.setChannelTypes(ChannelType.GuildText)
		// none chosen turns the log off
		.setMinValues(0);
	if (settings.logChannelId) logChannel.setDefaultChannels(settings.logChannelId);

	return new Container()
		.addHeading('Settings')
		.addSection(
			`**Prefix:** \`${settings.prefix}\``,
			new ButtonBuilder().setCustomId('settings:prefix').setLabel('Change').setEmoji(componentEmoji('edit')).setStyle(ButtonStyle.Secondary),
		)
		.addText('**Log channel:** joins, leaves and reported messages')
		.addSelectMenu(logChannel);
}
