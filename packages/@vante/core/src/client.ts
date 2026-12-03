import { watch } from 'node:fs';
import { type AppEmojiName, placeholderFor, appEmojis as processEmojis, syncEmojis } from '@plugin/emoji-sync';
import { db, guildSettings, gw, kv, schema } from '@repo/db';
import { CONFIG_EXIT_CODE } from '@repo/env';
import { contextKey } from '@vante/builders';
import { forgetModules, loadApp } from '@vante/loaders';
import { Logger } from '@vante/logs';
import { Client, type ClientOptions, Collection, Events, GatewayIntentBits, Partials } from 'discord.js';
import { presenceAt, type RotatingPresence, startPresence } from './presence.ts';
import { CommandRouter } from './structures/CommandRouter.ts';
import { ComponentRouter } from './structures/ComponentRouter.ts';
import { CronScheduler } from './structures/CronScheduler.ts';
import { EventBinder } from './structures/EventBinder.ts';
import { InteractionRouter } from './structures/InteractionRouter.ts';
import { ModalRouter } from './structures/ModalRouter.ts';
import { ReplayRouter } from './structures/ReplayRouter.ts';
import { commandBodies, syncSlashCommands } from './structures/SlashSync.ts';
import type {
	App,
	BaseCommandContext,
	CommandContext,
	CommandDefinition,
	CommandExecute,
	ComponentDefinition,
	ContextCreators,
	ContextMenuDefinition,
	ModalDefinition,
} from './types.ts';

export interface BotOptions {
	/** Lowercase letters, digits and `-`. It's in the logs, and in the types of this bot's jobs, so jobs already waiting don't survive a rename. */
	name: string;
	token: string;
	/** The folder with `main.ts` and `app/`: pass `import.meta.dir`. */
	root: string;
	/** What Discord sends this bot. Ask for no more than it uses. */
	intents?: GatewayIntentBits[];
	/** Structures discord.js may hand over incomplete. Members by default: without it, nobody who joined before the bot started is seen leaving. */
	partials?: Partials[];
	presence?: RotatingPresence;
	/** Who may run `rootOnly` commands. Never taken from a server's roles or settings. */
	rootUserIds?: string[];
	/** `false` for a bot that only has prefix commands. */
	slashCommands?: boolean;
	/**
	 * Features from `packages/@plugin/`. Each attaches something to the bot, such
	 * as `bot.reminders`, and adds its type with `declare module`. That type is
	 * visible to every app, so an app that uses `bot.reminders` without listing
	 * the plugin here compiles and then finds `undefined`.
	 */
	plugins?: ((bot: Bot) => void)[];
	/** discord.js options for its REST client. The tests point it at a fake Discord. */
	rest?: ClientOptions['rest'];
}

/** Login errors that only a person can fix. */
const LOGIN_HINTS = [
	['invalid token', 'Discord refused the token. Reset it in the Developer Portal (Bot → Reset Token) and put the new one in .env.'],
	['disallowed intents', 'Turn on the intents this bot uses in the Developer Portal: Bot → Privileged Gateway Intents.'],
] as const;

const defaultCreators = {
	commands: ({ command: _command, ...ctx }: BaseCommandContext & { command: CommandDefinition }) => ctx,
	crons: (ctx) => ctx,
	events: (ctx) => ctx,
	// an app that adds fields to `CommandContext` also has a `context.ts` that builds them
} as ContextCreators;

/** Puts definitions in a collection by key, and refuses two with the same one. */
function index<T>(kind: string, items: readonly T[], keyOf: (item: T) => string) {
	const out = new Collection<string, T>();
	for (const item of items) {
		const key = keyOf(item);
		if (out.has(key)) throw new Error(`Two ${kind}s are called '${key}'`);
		out.set(key, item);
	}
	return out;
}

function checkCommands(commands: Collection<string, CommandDefinition>) {
	const taken = new Map([...commands.keys()].map((name) => [name, name]));
	for (const { name, aliases = [] } of commands.values()) {
		if (name.split(' ').length > 3) throw new Error(`Command '${name}' is nested too deep: Discord allows three words`);
		if (commands.has(name.split(' ').slice(0, 2).join(' ')) && name.split(' ').length === 3) {
			throw new Error(`Command '${name}' can't be under a command that runs by itself: Discord allows no subcommand with subcommands`);
		}
		for (const alias of aliases) {
			const owner = taken.get(alias);
			if (owner) throw new Error(`Alias '${alias}' of '${name}' is already used by '${owner}'`);
			taken.set(alias, name);
		}
	}
}

export class Bot extends Client {
	readonly name: string;
	readonly log: Logger;

	readonly db = db;
	readonly schema = schema;
	/** groundwork: durable jobs, the audit log, rate limits and more. */
	readonly gw = gw;
	/** `bot.settings.get(guildId)`. What a server can set is in `@repo/db`'s `settings.ts`. */
	readonly settings = guildSettings;

	/**
	 * `bot.appEmojis.approve` is `<:Approve:123>`, for message text. Before the
	 * first sync, or for an emoji without an image, it's the Unicode stand-in from
	 * `placeholders.ts`. For a button, use `componentEmoji('approve')`.
	 */
	readonly appEmojis = processEmojis;

	contexts = new Collection<string, ContextMenuDefinition>();
	modals = new Collection<string, ModalDefinition>();
	components = new Collection<string, ComponentDefinition>();

	readonly router = new CommandRouter(this);
	private readonly interactions = new InteractionRouter(this);
	private readonly modalRouter = new ModalRouter(this);
	private readonly componentRouter = new ComponentRouter(this);
	private readonly replayRouter = new ReplayRouter(this);
	private readonly binder = new EventBinder(this);
	private readonly crons = new CronScheduler(this);

	/** Builds what handlers receive. An app's `context.ts` replaces parts of it. */
	createContext = defaultCreators;

	private app!: App;
	private readonly botOptions: BotOptions;
	private readonly rootUserIds: ReadonlySet<string>;

	/** Aborted by `stop()`, which lets running jobs finish. */
	private readonly stopping = new AbortController();
	private worker?: Promise<unknown>;
	private stopPresence?: () => void;

	constructor(options: BotOptions) {
		super({
			intents: options.intents ?? [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
			partials: options.partials ?? [Partials.GuildMember],
			presence: options.presence && presenceAt(options.presence),
			rest: options.rest,
		});

		if (!/^[a-z0-9-]+$/.test(options.name)) throw new Error(`Bot name '${options.name}': use lowercase letters, digits and -`);
		this.botOptions = options;
		this.name = options.name;
		this.log = new Logger(options.name);
		this.rootUserIds = new Set(options.rootUserIds ?? []);

		for (const install of options.plugins ?? []) install(this);
	}

	get commands() {
		return this.router.commands;
	}

	isRoot(userId: string): boolean {
		return this.rootUserIds.has(userId);
	}

	/** Runs a command through the app's middleware, whichever way it was invoked. */
	async run(ctx: CommandContext, execute: CommandExecute, command: CommandDefinition | ContextMenuDefinition) {
		const { middleware } = this.app;
		await (middleware ? middleware(ctx, execute, command) : execute(ctx));
	}

	async start() {
		this.apply(await loadApp(this.botOptions.root));

		this.router.attach();
		this.interactions.attach();
		this.modalRouter.attach();
		this.componentRouter.attach();
		this.replayRouter.attach();

		// without a listener, an `error` event would end the process
		this.on(Events.Error, (error) => this.log.error('client error', error));
		this.on(Events.ShardDisconnect, (event) => this.log.warn(`disconnected (${event.code})`));
		this.on(Events.ShardReconnecting, () => {
			if (!this.stopping.signal.aborted) this.log.warn('reconnecting');
		});
		this.on(Events.ShardResume, () => this.log.info('reconnected'));

		await this.app.prestart?.(this);

		this.once(Events.ClientReady, (client) => {
			this.ready(client).catch((error) => this.log.error('not everything started', error));
		});

		if (process.env.NODE_ENV === 'development') this.watch();

		for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void this.stop().finally(() => process.exit(0)));

		await this.login(this.botOptions.token).catch((error: Error) => {
			const hint = LOGIN_HINTS.find(([message]) => error.message.toLowerCase().includes(message))?.[1];
			if (!hint) throw error;
			this.log.error(hint);
			process.exit(CONFIG_EXIT_CODE);
		});
		return this;
	}

	private async ready(client: Client<true>) {
		if (this.botOptions.presence?.entries.length) this.stopPresence = startPresence(client, this.botOptions.presence);
		this.crons.start(this.app.crons);

		// jobs and schedules; handlers are defined by plugins, which can use the client by now
		this.worker = this.gw.jobs.work({ concurrency: 4, signal: this.stopping.signal });
		this.worker.catch((error) => this.log.error('job worker stopped', error));

		// first, so the messages sent from here on have their emojis
		await this.syncEmojis(client);
		await this.syncCommands(client);

		const servers = client.guilds.cache.size;
		this.log.success(`ready as ${client.user.tag}: ${this.commands.size} commands, ${servers} ${servers === 1 ? 'server' : 'servers'}`);
	}

	private async syncEmojis(client: Client<true>) {
		try {
			const { emojis, created, updated, deleted, failed } = await syncEmojis(client, { store: kv });
			for (const [name, value] of Object.entries(emojis)) this.appEmojis[name as AppEmojiName] = value || placeholderFor(name);

			if (created || updated || deleted) this.log.info(`emojis: ${created} created, ${updated} updated, ${deleted} deleted`);
			if (failed.length) this.log.error(`emojis: ${failed.length} failed`, failed.join('\n'));
		} catch (error) {
			this.log.error('emojis not synced', error);
		}
	}

	private async syncCommands(client: Client<true>) {
		if (this.botOptions.slashCommands === false) return;
		try {
			const { created, edited, deleted } = await syncSlashCommands(client, this.app.commands, this.app.contexts);
			if (created || edited || deleted) this.log.info(`slash commands: ${created} created, ${edited} edited, ${deleted} deleted`);
		} catch (error) {
			this.log.error('slash commands not synced', error);
		}
	}

	/** Installs what an app defines. Everything is checked before anything is replaced. */
	private apply(app: App) {
		const commands = index('command', app.commands, (command) => command.name);
		checkCommands(commands);
		const contexts = index('context menu', app.contexts, (context) => contextKey(context.type, context.name));
		const modals = index('modal', app.modals, (modal) => modal.id);
		const components = index('component', app.components, (component) => component.id);
		// a name or description Discord wouldn't take fails here, not when it's registered
		if (this.botOptions.slashCommands !== false) commandBodies(app.commands, app.contexts);

		this.binder.destroy();
		this.crons.stop();

		this.app = app;
		this.createContext = { ...defaultCreators, ...app.contextCreators };
		this.contexts = contexts;
		this.modals = modals;
		this.components = components;
		this.router.commands.clear();
		for (const [name, command] of commands) this.router.commands.set(name, command);
		for (const event of app.events) this.binder.bind(event);
	}

	/**
	 * Reads the app again and swaps it in, without reconnecting. If a file can't be
	 * read, or two commands clash, the running version stays as it was.
	 */
	async reload() {
		const started = performance.now();

		forgetModules(this.botOptions.root);
		this.apply(await loadApp(this.botOptions.root));

		if (this.isReady()) {
			this.crons.start(this.app.crons);
			await this.syncCommands(this);
		}
		this.log.success(`reloaded ${this.commands.size} commands in ${(performance.now() - started).toFixed(0)}ms`);
	}

	/** Development only: reloads when a file in `app/` changes. A change in `packages/` or `main.ts` needs a restart. */
	private watch() {
		let pending: Timer | undefined;
		const watcher = watch(`${this.botOptions.root}/app`, { recursive: true }, () => {
			// editors write a file more than once per save
			clearTimeout(pending);
			pending = setTimeout(() => {
				this.reload().catch((error) => this.log.error('not reloaded, still running the previous version', error));
			}, 150);
		});
		this.stopping.signal.addEventListener('abort', () => watcher.close());
		this.log.info('watching app/ for changes');
	}

	/** Disconnects, and waits for the jobs that are running. */
	async stop() {
		this.stopping.abort();
		this.stopPresence?.();
		this.crons.stop();
		this.binder.destroy();
		await this.worker?.catch(() => null);
		await this.destroy();
	}
}
