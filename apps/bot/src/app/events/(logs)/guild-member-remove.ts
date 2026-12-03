import { defineEvent, log, relativeTimestamp, sendLog } from '@vante/core';
import { Events } from 'discord.js';

export default defineEvent({
	name: Events.GuildMemberRemove,
	async execute(bot, member) {
		const { logChannelId } = await bot.settings.get(member.guild.id);
		await sendLog(member.guild, logChannelId, {
			title: 'Member left',
			icon: 'user_remove',
			rows: [
				log.user('User', member),
				member.joinedAt && log.field('Joined', relativeTimestamp(member.joinedAt), 'calendar'),
				log.text('Members', member.guild.memberCount),
			],
		});
	},
});
