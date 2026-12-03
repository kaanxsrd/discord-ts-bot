/** Every text the framework itself shows to users. Translate the bot's built-in replies here. */
export const strings = {
	titles: { success: 'Done', warning: 'Careful', error: 'Error', loading: 'Loading', info: 'Info' },

	failed: 'Something went wrong.',
	rootOnly: 'Only the bot’s developers can use this.',
	missingPermissions: (names: string[]) => `You need these permissions: ${names.join(', ')}`,
	cooldown: (seconds: number) => `Slow down. Try again in ${seconds}s.`,

	slashOnly: (name: string) => `Use \`/${name}\` for this one.`,
	wrongUsage: 'Wrong usage',
	missingOption: (name: string, usage: string) => `\`${name}\` is missing.\nUsage: \`${usage}\``,
	invalidOption: (name: string, usage: string) => `\`${name}\` isn’t valid.\nUsage: \`${usage}\``,
	subcommands: (usages: string[]) => usages.map((usage) => `\`${usage}\``).join('\n'),

	notYourPanel: 'Only the person who ran the command can use this.',
	panelOutdated: 'This panel no longer works. Run the command again.',
	panelExpired: 'This panel expired, or it isn’t yours. Run the command again.',
	fieldRequired: (label: string) => `**${label}** is required.`,
	fieldInvalid: (label: string, input: string, range: string) => `**${label}** isn’t valid: \`${input}\`${range}`,
	numberPlaceholder: 'e.g. 10,000 or 10k',
	userPlaceholder: 'User id',

	/** What a prefix command accepts for a yes/no option. */
	yes: ['true', 'yes', 'y', 'on', '1'],
	no: ['false', 'no', 'n', 'off', '0'],
	/** Number and date formats in panels and log cards. */
	locale: 'en-US',

	log: { date: 'Date', status: 'Status', unknown: 'Unknown' },
};
