import type { CommandDefinition } from '@vante/core';
import {
	ApplicationIntegrationType,
	InteractionContextType,
	PermissionsBitField,
	SlashCommandBuilder,
	type SlashCommandSubcommandBuilder,
} from 'discord.js';

interface Base {
	name: string;
	description: string;
	required?: boolean;
	/** Only a panel can set it (`replay()`): it's left out of the slash command, the prefix parser and the usage hint. */
	hidden?: boolean;
}

/** A plain string is its own label; `{ name, value }` shows one thing and stores another. */
export type ChoiceDef = string | { name: string; value: string };

export function normaliseChoice(choice: ChoiceDef): { name: string; value: string } {
	return typeof choice === 'string' ? { name: choice, value: choice } : choice;
}

export type OptionDef =
	| (Base & {
			type: 'string';
			choices?: ChoiceDef[];
			/** Take the rest of the message in a prefix command. True for the last string option unless you say `false`, so `!ban @user being rude` needs no quotes. */
			rest?: boolean;
			autocomplete?: boolean;
			minLength?: number;
			maxLength?: number;
	  })
	| (Base & { type: 'integer' | 'number'; min?: number; max?: number; autocomplete?: boolean })
	| (Base & { type: 'boolean' | 'user' | 'channel' | 'role' | 'mentionable' | 'attachment' });

/** A top-level command and a subcommand take the same options. */
type OptionHost = SlashCommandBuilder | SlashCommandSubcommandBuilder;

function addOption(host: OptionHost, option: OptionDef) {
	const base = <T extends { setName(v: string): T; setDescription(v: string): T; setRequired(v: boolean): T }>(o: T) =>
		o
			.setName(option.name)
			.setDescription(option.description)
			.setRequired(option.required ?? false);

	switch (option.type) {
		case 'string':
			return host.addStringOption((o) => {
				base(o);
				// Discord refuses an option with both
				if (option.choices?.length) o.setChoices(option.choices.map(normaliseChoice));
				else if (option.autocomplete) o.setAutocomplete(true);
				if (option.minLength !== undefined) o.setMinLength(option.minLength);
				if (option.maxLength !== undefined) o.setMaxLength(option.maxLength);
				return o;
			});
		case 'integer':
		case 'number': {
			const numeric = <
				T extends Parameters<typeof base>[0] & {
					setMinValue(v: number): unknown;
					setMaxValue(v: number): unknown;
					setAutocomplete(v: boolean): unknown;
				},
			>(
				o: T,
			) => {
				base(o);
				if (option.min !== undefined) o.setMinValue(option.min);
				if (option.max !== undefined) o.setMaxValue(option.max);
				if (option.autocomplete) o.setAutocomplete(true);
				return o;
			};
			return option.type === 'integer' ? host.addIntegerOption(numeric as never) : host.addNumberOption(numeric as never);
		}
		case 'boolean':
			return host.addBooleanOption(base);
		case 'user':
			return host.addUserOption(base);
		case 'channel':
			return host.addChannelOption(base);
		case 'role':
			return host.addRoleOption(base);
		case 'mentionable':
			return host.addMentionableOption(base);
		case 'attachment':
			return host.addAttachmentOption(base);
	}
}

const visible = (command: CommandDefinition) => (command.options ?? []).filter((option) => !option.hidden);

/**
 * The slash commands for a set of definitions, built from the same `options`
 * the prefix parser reads.
 *
 * `remind/add.ts` and `remind/list.ts` become `/remind add` and `/remind list`.
 * Discord can't run a command that has subcommands, so a `remind/index.ts` next
 * to them only gives `/remind` its description, and stays usable by prefix.
 */
export function toSlashCommands(commands: readonly CommandDefinition[]): SlashCommandBuilder[] {
	const groups = Map.groupBy(
		commands.filter((command) => !command.prefixOnly),
		(command) => command.name.split(' ')[0] ?? command.name,
	);

	return [...groups].map(([name, members]) => {
		const parent = members.find((command) => command.name === name);
		const children = members.filter((command) => command !== parent);

		const builder = new SlashCommandBuilder()
			.setName(name)
			.setDescription(parent?.description ?? `${name} commands`)
			// the routers only handle servers, so don't offer the command in DMs
			.setContexts(InteractionContextType.Guild)
			.setIntegrationTypes(ApplicationIntegrationType.GuildInstall);

		if (parent && !children.length) {
			// hides the command from members who couldn't run it; middleware still checks
			if (parent.permissions?.length) builder.setDefaultMemberPermissions(new PermissionsBitField(parent.permissions).bitfield);
			for (const option of visible(parent)) addOption(builder, option);
			return builder;
		}

		const subcommand = (command: CommandDefinition, word: string) => (sub: SlashCommandSubcommandBuilder) => {
			sub.setName(word).setDescription(command.description);
			for (const option of visible(command)) addOption(sub, option);
			return sub;
		};

		for (const command of children) {
			const [, first = '', second] = command.name.split(' ');
			if (!second) builder.addSubcommand(subcommand(command, first));
		}

		const nested = Map.groupBy(
			children.filter((command) => command.name.split(' ').length === 3),
			(command) => command.name.split(' ')[1] ?? '',
		);
		for (const [group, grouped] of nested) {
			builder.addSubcommandGroup((g) => {
				g.setName(group).setDescription(`${group} commands`);
				for (const command of grouped) g.addSubcommand(subcommand(command, command.name.split(' ')[2] ?? ''));
				return g;
			});
		}

		return builder;
	});
}

export interface Token {
	value: string;
	/** Where it starts in the text. */
	start: number;
}

/** Splits a message into words, keeping `"quoted text"` together. */
export function tokenize(content: string): Token[] {
	return [...content.matchAll(/"([^"]*)"|(\S+)/g)].map((match) => ({ value: match[1] ?? match[2] ?? '', start: match.index }));
}

const MENTION_OR_ID = /^(?:<(?:@!?|@&|#)(\d{17,20})>|(\d{17,20}))$/;

/** The id in a mention, or a bare id. */
export function extractId(token: string): string | null {
	const match = MENTION_OR_ID.exec(token);
	return match?.[1] ?? match?.[2] ?? null;
}

/** `!ban <user> [reason]` */
export function usageHint(prefix: string, command: CommandDefinition) {
	return [`${prefix}${command.name}`, ...visible(command).map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`))].join(' ');
}
