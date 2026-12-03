import type { OptionDef } from '@vante/builders';
import type {
	Awaitable,
	ButtonInteraction,
	ChannelSelectMenuInteraction,
	ChatInputCommandInteraction,
	ClientEvents,
	GuildMember,
	MentionableSelectMenuInteraction,
	Message,
	ModalSubmitInteraction,
	PermissionResolvable,
	RoleSelectMenuInteraction,
	StringSelectMenuInteraction,
	User,
	UserSelectMenuInteraction,
} from 'discord.js';
import type { Bot } from './client.ts';
import type { OptionBag } from './structures/OptionBag.ts';
import type { Responder } from './structures/Responder.ts';
import type { FieldValues, ModalField, ParamValues } from './ui/Modal.ts';

/** How the command was invoked. Commands rarely need this. */
export type CommandSource = 'prefix' | 'slash';

/**
 * What the routers assemble. It's the same for prefix and slash, which is what
 * lets one `execute` serve both.
 */
export interface BaseCommandContext {
	bot: Bot;
	source: CommandSource;
	guildId: string;
	channelId: string;
	user: User;
	/** Resolved and null-checked before dispatch. */
	member: GuildMember;
	options: OptionBag;
	respond: Responder;
	/** The real discord.js object, for the rare command that needs it. */
	raw: Message<true> | ChatInputCommandInteraction;
}

/**
 * What commands receive. An app adds its own fields with `declare module` in
 * its `context.ts`, and must build them in that file's default export.
 */
export interface CommandContext extends BaseCommandContext {}

/** What a context menu was opened on. */
export type ContextTarget = { kind: 'user'; user: User; member: GuildMember | null } | { kind: 'message'; message: Message<true> };
export type ContextMenuType = ContextTarget['kind'];

/** `ctx.target` follows the menu's `type`: a `user` menu has `target.user`, never `target.message`. */
export interface ContextMenuContext<T extends ContextMenuType = ContextMenuType> extends CommandContext {
	target: Extract<ContextTarget, { kind: T }>;
}

export interface ContextMenuDefinition<T extends ContextMenuType = ContextMenuType> {
	/** Shown as is in the right-click menu. Defaults to the filename in Title Case: `report-message.ts` is "Report Message". */
	name: string;
	type: T;
	/** Seconds between uses, per user. */
	cooldown?: number;
	permissions?: PermissionResolvable[];
	/** See `CommandDefinition.rootOnly`. */
	rootOnly?: boolean;
	/** Reply only to the person who opened it. */
	ephemeral?: boolean;
	execute(ctx: ContextMenuContext<T>): unknown;
}

/**
 * What a modal handler receives. `fields` and `params` are typed from the
 * modal's own definition, so the form and the code reading it can't drift.
 */
export interface ModalContext<F extends readonly ModalField[] = readonly ModalField[], P extends readonly string[] = readonly string[]>
	extends Omit<CommandContext, 'options' | 'raw'> {
	fields: FieldValues<F>;
	params: ParamValues<P>;
	raw: ModalSubmitInteraction<'cached'>;
}

export interface ModalDefinition<F extends readonly ModalField[] = readonly ModalField[], P extends readonly string[] = readonly string[]> {
	/** From the filename. Cannot contain `:`. */
	id: string;
	/** At most 45 characters. */
	title: string;
	/** Values put into the customId when the modal is shown. */
	params?: P;
	fields: F;
	execute(ctx: ModalContext<F, P>): unknown;
}

/** The router checks a click against the declared kind first, so `ctx.raw` needs no cast. */
export interface ComponentInteractionMap {
	button: ButtonInteraction<'cached'>;
	'string-select': StringSelectMenuInteraction<'cached'>;
	'role-select': RoleSelectMenuInteraction<'cached'>;
	'channel-select': ChannelSelectMenuInteraction<'cached'>;
	'user-select': UserSelectMenuInteraction<'cached'>;
	'mentionable-select': MentionableSelectMenuInteraction<'cached'>;
}

export type ComponentKind = keyof ComponentInteractionMap;

/** What a button or select handler receives. Middleware doesn't run for it: check who clicked when it matters. */
export interface ComponentContext<K extends ComponentKind = ComponentKind, P extends readonly string[] = readonly string[]>
	extends Omit<CommandContext, 'options' | 'raw'> {
	/** The customId segments after the id, named in order by the definition's `params`. */
	params: ParamValues<P>;
	raw: ComponentInteractionMap[K];
}

export interface ComponentDefinition<K extends ComponentKind = ComponentKind, P extends readonly string[] = readonly string[]> {
	/** From the file path: `components/reminder/cancel.ts` is `reminder:cancel`. Segments after it become `params`. */
	id: string;
	type: K;
	params?: P;
	execute(ctx: ComponentContext<K, P>): unknown;
}

export interface CronContext {
	bot: Bot;
	cron: CronDefinition;
}

export interface EventContext {
	bot: Bot;
}

export type ContextCreators = {
	/** Receives the base context; return it with your app's fields added. */
	commands(params: BaseCommandContext & { command: CommandDefinition }): Awaitable<CommandContext>;
	crons(params: { bot: Bot; cron: CronDefinition }): Awaitable<CronContext>;
	events(params: { bot: Bot }): Awaitable<EventContext>;
};

export type CommandExecute = (ctx: CommandContext) => unknown;

export interface AutocompleteChoice {
	name: string;
	value: string | number;
}

export interface CommandDefinition {
	/** From the path: `remind/add.ts` is `remind add`, at most three words, as Discord allows. */
	name: string;
	description: string;
	aliases?: string[];
	/** From the `(group)` folder when omitted. */
	category?: string;
	/** Seconds between uses, per user. */
	cooldown?: number;
	/** `false` lets `replay()` buttons skip the cooldown, for commands whose whole point is clicking again. */
	buttonCooldown?: boolean;
	/** Declared once: the slash command is built from it, and the prefix parser reads it. */
	options?: OptionDef[];
	permissions?: PermissionResolvable[];
	/** Only for `ROOT_USER_IDS`. No role or permission in a server can stand in for it. */
	rootOnly?: boolean;
	/** Don't register it as a slash command. */
	prefixOnly?: boolean;
	/** Refuse it as a prefix command, for example because it opens a modal. */
	slashOnly?: boolean;
	execute: CommandExecute;
	/** Choices while the user types, for options with `autocomplete: true`. At most 25 are shown. */
	autocomplete?(focused: { name: string; value: string }, bot: Bot): Awaitable<AutocompleteChoice[]>;
}

export interface EventDefinition<K extends keyof ClientEvents = keyof ClientEvents> {
	name: K;
	once?: boolean;
	execute(bot: Bot, ...args: [...ClientEvents[K], EventContext]): unknown;
}

export interface CronDefinition {
	name: string;
	/** A 5-field crontab expression, or a nickname such as `@daily`. */
	pattern: string;
	/** Such as `Europe/Istanbul`. The machine's own zone by default, which in Docker is usually UTC. */
	timezone?: string;
	execute(bot: Bot, ctx: CronContext): unknown;
}

/**
 * Wraps every command. It calls `execute` itself, so it can also time a command
 * or do something after it. Returning without calling it refuses the command.
 */
export type Middleware = (ctx: CommandContext, execute: CommandExecute, command: CommandDefinition | ContextMenuDefinition) => unknown;

export interface App {
	commands: CommandDefinition[];
	contexts: ContextMenuDefinition[];
	modals: ModalDefinition[];
	components: ComponentDefinition[];
	events: EventDefinition[];
	crons: CronDefinition[];
	middleware?: Middleware;
	prestart?: (bot: Bot) => unknown;
	contextCreators?: Partial<ContextCreators>;
}

export type { OptionDef };
