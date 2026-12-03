import { z } from '@repo/env';

/**
 * What a server can configure. To add a setting, add it here with its default
 * and it applies to every server: nothing to migrate.
 */
export const guildSchema = z.object({
	/** For prefix commands; mentioning the bot always works too. */
	prefix: z.string().regex(/^\S{1,5}$/, 'Use 1 to 5 characters without spaces.'),
	/** Where joins, leaves and reports are posted. */
	logChannelId: z.string().nullable(),
});

export type GuildSettings = z.infer<typeof guildSchema>;

export const guildDefaults: GuildSettings = {
	prefix: '!',
	logChannelId: null,
};
