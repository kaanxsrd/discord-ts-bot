import { contextKey } from '@vante/builders';
import {
	type AutocompleteInteraction,
	type ChatInputCommandInteraction,
	type ContextMenuCommandInteraction,
	Events,
	GuildMember,
	type Interaction,
} from 'discord.js';
import type { Bot } from '../client.ts';
import { strings } from '../strings.ts';
import type { ContextTarget } from '../types.ts';
import { BotErrorMessage } from '../ui/StatusMessage.ts';
import { cooldownNotice } from './CommandRouter.ts';
import { OptionBag, type OptionValue } from './OptionBag.ts';
import { SlashResponder } from './Responder.ts';

type CommandInteraction = ChatInputCommandInteraction<'cached'> | ContextMenuCommandInteraction<'cached'>;

/** Slash commands, context menus and autocomplete. Same commands, context and middleware as prefix messages. */
export class InteractionRouter {
	constructor(private readonly bot: Bot) {}

	attach() {
		this.bot.on(Events.InteractionCreate, (interaction) => {
			this.dispatch(interaction).catch((error) => this.bot.log.error('interaction not handled', error));
		});
	}

	private async dispatch(interaction: Interaction) {
		if (!interaction.inCachedGuild()) return;
		if (interaction.isChatInputCommand()) return this.handleCommand(interaction);
		if (interaction.isContextMenuCommand()) return this.handleContextMenu(interaction);
		if (interaction.isAutocomplete()) return this.handleAutocomplete(interaction);
	}

	/** `/remind add` arrives in parts; our name for it is `remind add`. */
	private find(interaction: ChatInputCommandInteraction | AutocompleteInteraction) {
		const { options } = interaction;
		return this.bot.commands.get(
			[interaction.commandName, options.getSubcommandGroup(false), options.getSubcommand(false)].filter(Boolean).join(' '),
		);
	}

	private base(interaction: CommandInteraction) {
		return {
			bot: this.bot,
			member: interaction.member,
			source: 'slash' as const,
			guildId: interaction.guildId,
			channelId: interaction.channelId,
			user: interaction.user,
		};
	}

	private notice(interaction: CommandInteraction, text: string) {
		const notice = new BotErrorMessage(this.bot.appEmojis, text);
		return (interaction.deferred || interaction.replied ? interaction.editReply(notice.toMessage()) : interaction.reply(notice.toEphemeral())).catch(
			() => null,
		);
	}

	private async handleCommand(interaction: ChatInputCommandInteraction<'cached'>) {
		const command = this.find(interaction);
		if (!command) return;

		const wait = this.bot.router.onCooldown(command, interaction.user.id);
		if (wait) return void (await this.notice(interaction, cooldownNotice(wait)));

		const values = new Map<string, OptionValue>();
		const members = new Map<string, GuildMember | null>();

		for (const { name, type } of command.options ?? []) {
			const option = interaction.options.get(name);
			if (!option) continue;

			if (type === 'user' || type === 'mentionable') {
				const value = option.user ?? option.role;
				if (value) values.set(name, value as OptionValue);
				if (option.user) members.set(name, option.member instanceof GuildMember ? option.member : null);
				continue;
			}

			const value = option.channel ?? option.role ?? option.attachment ?? option.value;
			if (value !== undefined && value !== null) values.set(name, value as OptionValue);
		}

		try {
			const ctx = await this.bot.createContext.commands({
				...this.base(interaction),
				command,
				options: new OptionBag(values, members),
				respond: new SlashResponder(interaction),
				raw: interaction,
			});
			await this.bot.run(ctx, command.execute, command);
		} catch (error) {
			this.bot.log.error(`command '${command.name}' failed`, error);
			await this.notice(interaction, strings.failed);
		}
	}

	/** A context menu has no options: what it was opened on is the input. */
	private async handleContextMenu(interaction: ContextMenuCommandInteraction<'cached'>) {
		const target: ContextTarget | null = interaction.isUserContextMenuCommand()
			? { kind: 'user', user: interaction.targetUser, member: interaction.targetMember }
			: interaction.isMessageContextMenuCommand()
				? { kind: 'message', message: interaction.targetMessage }
				: null;
		const context = target && this.bot.contexts.get(contextKey(target.kind, interaction.commandName));
		if (!context) return;

		const wait = this.bot.router.onCooldown(context, interaction.user.id);
		if (wait) return void (await this.notice(interaction, cooldownNotice(wait)));

		try {
			const ctx = await this.bot.createContext.commands({
				...this.base(interaction),
				command: context as never,
				options: new OptionBag(new Map()),
				respond: new SlashResponder(interaction, context.ephemeral),
				raw: interaction as never,
			});
			const withTarget = Object.assign(ctx, { target });
			await this.bot.run(withTarget, () => context.execute(withTarget), context);
		} catch (error) {
			this.bot.log.error(`context menu '${context.name}' failed`, error);
			await this.notice(interaction, strings.failed);
		}
	}

	private async handleAutocomplete(interaction: AutocompleteInteraction<'cached'>) {
		const command = this.find(interaction);
		if (!command?.autocomplete) return;

		try {
			const { name, value } = interaction.options.getFocused(true);
			const choices = await command.autocomplete({ name, value }, this.bot);
			// Discord refuses the whole answer when it has more than 25
			await interaction.respond(choices.slice(0, 25));
		} catch (error) {
			this.bot.log.error(`autocomplete for '${command.name}' failed`, error);
		}
	}
}
