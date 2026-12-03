import { tokenize, usageHint } from '@vante/builders';
import { Collection, Events, type Message } from 'discord.js';
import type { Bot } from '../client.ts';
import { strings } from '../strings.ts';
import type { CommandDefinition, ContextMenuDefinition } from '../types.ts';
import { BotErrorMessage } from '../ui/StatusMessage.ts';
import { parsePrefix } from './parsePrefix.ts';
import { PrefixResponder } from './Responder.ts';

/** What a member hears when they run a command again too soon. */
export const cooldownNotice = (waitMs: number) => strings.cooldown(Math.ceil(waitMs / 1000));

/** Holds the commands, dispatches prefix messages, and keeps the cooldowns every router asks about. */
export class CommandRouter {
	readonly commands = new Collection<string, CommandDefinition>();

	/** `command:userId` to when it may be used again. */
	private readonly cooldowns = new Map<string, number>();
	private nextSweep = 0;

	constructor(private readonly bot: Bot) {}

	/**
	 * The command a message asks for, and how many words its name took. The longest
	 * name wins, so `remind add` is found before `remind`.
	 */
	resolve(words: readonly string[]) {
		for (const take of [3, 2, 1]) {
			if (words.length < take) continue;

			const name = words.slice(0, take).join(' ').toLowerCase();
			const command = this.commands.get(name) ?? this.commands.find((c) => c.aliases?.includes(name));
			if (command) return { command, take };
		}
		return null;
	}

	attach() {
		this.bot.on(Events.MessageCreate, (message) => {
			if (!message.inGuild() || message.author.bot || !message.content) return;
			// a database that's down must not take the process with it
			this.handle(message).catch((error) => this.bot.log.error('message not handled', error));
		});
	}

	private async handle(message: Message<true>) {
		const settings = await this.bot.settings.get(message.guildId);
		// a mention always works, so nobody is stuck after forgetting the prefix
		const me = this.bot.user?.id;
		const prefix = [`<@${me}>`, `<@!${me}>`, settings.prefix].find((p) => message.content.startsWith(p));
		if (!prefix) return;

		const text = message.content.slice(prefix.length);
		const tokens = tokenize(text);
		const [first] = tokens;
		if (!first) return;

		const error = (...args: ConstructorParameters<typeof BotErrorMessage> extends [unknown, ...infer Rest] ? Rest : never) =>
			message.reply({ ...new BotErrorMessage(this.bot.appEmojis, ...args).toMessage(), failIfNotExists: false });

		const resolved = this.resolve(tokens.map((token) => token.value));
		if (!resolved) {
			// `!remind` alone, when there is only `remind add` and `remind list`
			const under = this.commands.filter((c) => c.name.startsWith(`${first.value.toLowerCase()} `) && !c.slashOnly && !c.rootOnly);
			if (under.size) {
				await error({ title: strings.wrongUsage, description: strings.subcommands(under.map((c) => usageHint(settings.prefix, c))) });
			}
			return;
		}

		const { command, take } = resolved;
		if (command.slashOnly) return void (await error(strings.slashOnly(command.name)));

		const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
		if (!member) return;

		const parsed = await parsePrefix(message, command, tokens.slice(take), text);
		if (!parsed.ok) {
			const usage = usageHint(settings.prefix, command);
			const description = parsed.reason === 'missing' ? strings.missingOption(parsed.option, usage) : strings.invalidOption(parsed.option, usage);
			return void (await error({ title: strings.wrongUsage, description }));
		}

		// a reaction, not a reply: someone repeating a command shouldn't fill the channel
		if (this.onCooldown(command, message.author.id)) return void (await message.react('⏳').catch(() => null));

		try {
			const ctx = await this.bot.createContext.commands({
				bot: this.bot,
				command,
				member,
				source: 'prefix',
				guildId: message.guildId,
				channelId: message.channelId,
				user: message.author,
				options: parsed.options,
				respond: new PrefixResponder(message),
				raw: message,
			});
			await this.bot.run(ctx, command.execute, command);
		} catch (cause) {
			this.bot.log.error(`command '${command.name}' failed`, cause);
			await error(strings.failed).catch(() => null);
		}
	}

	/**
	 * How long `userId` still has to wait, in ms. 0 means they may run it now,
	 * and starts the next wait. Slash commands, context menus and replay buttons
	 * all ask here, so none of them gets around it.
	 */
	onCooldown(command: CommandDefinition | ContextMenuDefinition, userId: string): number {
		if (!command.cooldown) return 0;

		const now = Date.now();
		if (now > this.nextSweep) {
			for (const [key, until] of this.cooldowns) if (until <= now) this.cooldowns.delete(key);
			this.nextSweep = now + 60_000;
		}

		const key = `${'type' in command ? `${command.type}-menu:` : ''}${command.name}:${userId}`;
		const until = this.cooldowns.get(key) ?? 0;
		if (until > now) return until - now;

		this.cooldowns.set(key, now + command.cooldown * 1000);
		return 0;
	}
}
