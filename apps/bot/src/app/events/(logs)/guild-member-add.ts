import { defineEvent, log, relativeTimestamp, sendLog } from '@vante/core';
import { Events } from 'discord.js';

/** Needs the GuildMembers intent. */
export default defineEvent({
	name: Events.GuildMemberAdd,
	async execute(bot, member) {
		const { logChannelId } = await bot.settings.get(member.guild.id);
		await sendLog(member.guild, logChannelId, {
			title: 'Member joined',
			icon: 'user_add',
			rows: [
				log.user('User', member),
				log.field('Account created', relativeTimestamp(member.user.createdAt), 'calendar'),
				log.text('Members', member.guild.memberCount),
			],
		});
	},
});
