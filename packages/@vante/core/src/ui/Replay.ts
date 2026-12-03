import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	type ChannelType,
	type ComponentEmojiResolvable,
	MentionableSelectMenuBuilder,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	UserSelectMenuBuilder,
} from 'discord.js';

/**
 * Buttons and menus that run a command again with other options:
 *
 * ```ts
 * const r = replay('dice', ctx.user.id);
 * container.addButtons(
 *   r.button({ label: 'Roll again' }, { sides: 6 }),
 *   r.ask({ label: 'Other dice…' }, ['sides']), // opens a modal for `sides`
 * );
 * ```
 *
 * The customId holds the command, its options and its owner, so there's no
 * handler to write, and the buttons still work after a restart. Only the owner
 * can use them. Renaming a command breaks the panels already sent with its old
 * name: they then say to run it again.
 */

export type ReplayKind = 'run' | 'ask';

export interface ReplayTarget {
	kind: ReplayKind;
	ownerId: string;
	command: string;
	/** Option values baked into the component. */
	fixed: Record<string, string>;
	/** Options the interaction itself supplies — a select's pick, or a modal's inputs. */
	fill: string[];
}

export type ReplayValues = Record<string, string | number | boolean | null | undefined>;

const MAX_CUSTOM_ID = 100;

/** A customId holds 100 characters and Discord ids take 19 each, so they're packed as `~` and base 36, which takes 13. */
const SNOWFLAKE = /^\d{17,20}$/;
const pack = (value: string) => (SNOWFLAKE.test(value) ? `~${BigInt(value).toString(36)}` : value);
const unpack = (value: string) => {
	if (!/^~[0-9a-z]+$/.test(value)) return value;
	let n = 0n;
	for (const digit of value.slice(1)) n = n * 36n + BigInt(Number.parseInt(digit, 36));
	return n.toString();
};

export function encodeReplay(target: ReplayTarget): string {
	const fixed = Object.entries(target.fixed)
		.map(([key, value]) => {
			if (/[:&=]/.test(key) || /[:&=]/.test(value)) throw new Error(`replay value '${key}=${value}' cannot contain ':', '&' or '='`);
			return `${key}=${pack(value)}`;
		})
		.join('&');

	for (const part of [target.ownerId, target.command, ...target.fill]) {
		if (/[:,]/.test(part)) throw new Error(`replay segment '${part}' cannot contain ':' or ','`);
	}

	const customId = [target.kind, pack(target.ownerId), target.command, fixed, target.fill.join(',')].join(':');
	if (customId.length > MAX_CUSTOM_ID) throw new Error(`replay customId '${customId}' is ${customId.length} chars, max is ${MAX_CUSTOM_ID}`);
	return customId;
}

export function decodeReplay(customId: string): ReplayTarget | null {
	const parts = customId.split(':');
	const [kind, ownerId, command, fixed, fill] = parts;
	if ((kind !== 'run' && kind !== 'ask') || parts.length !== 5 || !ownerId || !command) return null;

	return {
		kind,
		ownerId: unpack(ownerId),
		command,
		fixed: Object.fromEntries(
			(fixed ?? '')
				.split('&')
				.filter(Boolean)
				.map((pair) => {
					const at = pair.indexOf('=');
					return [pair.slice(0, at), unpack(pair.slice(at + 1))];
				}),
		),
		fill: (fill ?? '').split(',').filter(Boolean),
	};
}

const stringify = (values: ReplayValues = {}) =>
	Object.fromEntries(Object.entries(values).flatMap(([key, value]) => (value === null || value === undefined ? [] : [[key, String(value)]])));

export interface ReplayButtonOptions {
	label: string;
	style?: ButtonStyle;
	emoji?: ComponentEmojiResolvable;
	disabled?: boolean;
}

export interface ReplayChoice {
	label: string;
	value: string;
	description?: string;
	emoji?: ComponentEmojiResolvable;
	default?: boolean;
}

/** The builders for one command's panel, owned by one member. */
export function replay(command: string, ownerId: string) {
	const id = (kind: ReplayKind, values: ReplayValues | undefined, fill: string[]) =>
		encodeReplay({ kind, ownerId, command, fixed: stringify(values), fill });

	const button = (customId: string, options: ReplayButtonOptions) => {
		const built = new ButtonBuilder()
			.setCustomId(customId)
			.setLabel(options.label)
			.setStyle(options.style ?? ButtonStyle.Secondary)
			.setDisabled(options.disabled ?? false);
		return options.emoji ? built.setEmoji(options.emoji) : built;
	};

	return {
		/** The customId `button` would use, for buttons you build yourself (`pageButtons`). */
		runId: (values?: ReplayValues) => id('run', values, []),

		/** Runs the command with exactly these values. */
		button: (options: ReplayButtonOptions, values?: ReplayValues) => button(id('run', values, []), options),

		/** Asks for the options in `ask` with a modal, then runs with `values` and the answers. */
		ask: (options: ReplayButtonOptions, ask: string[], values?: ReplayValues) => button(id('ask', values, ask), options),

		/** A dropdown whose pick becomes option `option`. */
		select: (option: string, choices: ReplayChoice[], placeholder: string, values?: ReplayValues) =>
			new StringSelectMenuBuilder()
				.setCustomId(id('run', values, [option]))
				.setPlaceholder(placeholder)
				.setOptions(choices.slice(0, 25).map((c) => ({ ...c, label: c.label.slice(0, 100), description: c.description?.slice(0, 100) }))),

		/** A member picker whose pick becomes user option `option`. */
		userSelect: (option: string, placeholder: string, values?: ReplayValues) =>
			new UserSelectMenuBuilder().setCustomId(id('run', values, [option])).setPlaceholder(placeholder),

		/** A role picker whose pick becomes role option `option`. */
		roleSelect: (option: string, placeholder: string, values?: ReplayValues) =>
			new RoleSelectMenuBuilder().setCustomId(id('run', values, [option])).setPlaceholder(placeholder),

		/** A user-or-role picker whose pick becomes mentionable option `option`. */
		mentionableSelect: (option: string, placeholder: string, values?: ReplayValues) =>
			new MentionableSelectMenuBuilder().setCustomId(id('run', values, [option])).setPlaceholder(placeholder),

		/** A channel picker whose pick becomes channel option `option`. */
		channelSelect: (option: string, placeholder: string, types: ChannelType[] = [], values?: ReplayValues) => {
			const menu = new ChannelSelectMenuBuilder().setCustomId(id('run', values, [option])).setPlaceholder(placeholder);
			return types.length ? menu.setChannelTypes(...types) : menu;
		},
	};
}
