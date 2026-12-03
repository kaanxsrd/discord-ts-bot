import { guildSchema } from '@repo/db';
import { BotErrorMessage, defineModal } from '@vante/core';
import { settingsPanel } from '#utils';

export default defineModal({
	title: 'Change the prefix',
	fields: [{ id: 'prefix', label: 'Prefix', description: 'Such as ! or ?. 1 to 5 characters, no spaces.', required: true, maxLength: 5 }],
	async execute(ctx) {
		const prefix = guildSchema.shape.prefix.safeParse(ctx.fields.prefix.trim());
		if (!prefix.success) {
			return ctx.raw.reply(new BotErrorMessage(ctx.bot.appEmojis, prefix.error.issues[0]?.message).toEphemeral());
		}

		const settings = await ctx.bot.settings.patch(ctx.guildId, { prefix: prefix.data }, { actor: { type: 'user', id: ctx.user.id } });
		// opened from the panel, so this changes the panel
		if (ctx.raw.isFromMessage()) await ctx.raw.update(settingsPanel(settings).toMessage());
	},
});
