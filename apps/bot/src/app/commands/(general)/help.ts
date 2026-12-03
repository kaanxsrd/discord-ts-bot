import { type Bot, BotErrorMessage, type CommandDefinition, Container, defineCommand, replay, titleCase, usageHint } from '@vante/core';
import type { GuildMember } from 'discord.js';

/** Shows autocomplete, and a menu whose choice fills in the command's own option. */
export default defineCommand({
	description: 'Lists the commands, or explains one',
	options: [{ name: 'command', type: 'string', description: 'The command to explain', autocomplete: true }],
	autocomplete({ value }, bot) {
		const typed = value.toLowerCase();
		return bot.commands.filter((c) => !c.rootOnly && c.name.includes(typed)).map(({ name }) => ({ name, value: name }));
	},
	async execute(ctx) {
		const { prefix } = ctx.settings;
		const usable = usableBy(ctx.bot, ctx.member);
		const asked = ctx.options.getString('command')?.toLowerCase();

		if (asked) {
			const command = usable.find((c) => c.name === asked || c.aliases?.includes(asked));
			if (!command) return ctx.respond.reply(new BotErrorMessage(ctx.bot.appEmojis, 'There’s no such command, or you can’t use it.'));
			return ctx.respond.reply(explain(command, prefix));
		}

		// `remind` is only the group of `remind add` and `remind list`
		const listed = usable.filter((c) => !usable.some((other) => other.name.startsWith(`${c.name} `)));
		const container = new Container().addHeading('Commands');
		for (const [category, commands] of Map.groupBy(listed, (c) => c.category ?? 'other')) {
			container.addText(`**${titleCase(category)}**\n${commands.map((c) => `\`${c.name}\` ${c.description}`).join('\n')}`);
		}
		container.addSubtext(`Use them as \`/name\` or \`${prefix}name\``).addSelectMenu(
			replay('help', ctx.user.id).select(
				'command',
				listed.map((c) => ({ label: c.name, value: c.name, description: c.description })),
				'Explain a command',
			),
		);
		await ctx.respond.reply(container);
	},
});

function usableBy(bot: Bot, member: GuildMember) {
	return [...bot.commands.values()]
		.filter((c) => !c.rootOnly && member.permissions.has(c.permissions ?? []))
		.sort((a, b) => a.name.localeCompare(b.name));
}

function explain(command: CommandDefinition, prefix: string) {
	const container = new Container().addHeading(command.name).addText(command.description);
	const options = command.options?.filter((option) => !option.hidden) ?? [];
	if (options.length) container.addText(options.map((o) => `\`${o.name}\`${o.required ? '' : ' (optional)'}: ${o.description}`).join('\n'));
	if (!command.slashOnly) container.addFields({ name: 'By prefix', value: `\`${usageHint(prefix, command)}\`` });
	if (command.aliases?.length) container.addFields({ name: 'Also', value: command.aliases.map((alias) => `\`${alias}\``).join(', ') });
	return container;
}
