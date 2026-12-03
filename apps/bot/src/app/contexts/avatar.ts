import { Container, defineContext } from '@vante/core';

/** Right-click a user → Apps → Avatar. */
export default defineContext({
	type: 'user',
	ephemeral: true,
	async execute(ctx) {
		const { user, member } = ctx.target;
		const avatar = (member ?? user).displayAvatarURL({ size: 4096 });
		await ctx.respond.reply(new Container().addText(`### [${user.username}](${avatar})`).addMediaGallery(avatar));
	},
});
