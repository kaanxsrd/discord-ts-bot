import { Events, type MessageComponentInteraction } from 'discord.js';
import type { Bot } from '../client.ts';
import { strings } from '../strings.ts';
import type { ComponentKind } from '../types.ts';
import { BotErrorMessage, BotWarningMessage } from '../ui/StatusMessage.ts';
import { guardAck } from './AckGuard.ts';
import { OptionBag } from './OptionBag.ts';
import { SlashResponder } from './Responder.ts';

/** After `guardAck`'s deadline, but inside Discord's 3 seconds. See `claimOrphan`. */
const ORPHAN_DEADLINE_MS = 2_700;

const MATCHES: Record<ComponentKind, (i: MessageComponentInteraction) => boolean> = {
	button: (i) => i.isButton(),
	'string-select': (i) => i.isStringSelectMenu(),
	'role-select': (i) => i.isRoleSelectMenu(),
	'channel-select': (i) => i.isChannelSelectMenu(),
	'user-select': (i) => i.isUserSelectMenu(),
	'mentionable-select': (i) => i.isMentionableSelectMenu(),
};

/**
 * Buttons and select menus in `app/components/`. Everything a handler needs is
 * in the customId and the database, so they keep working after a restart.
 *
 * Middleware doesn't run: a click continues something that was already allowed.
 * Anyone who sees the message can click it, though, so a handler checks who did
 * when that matters. Panels that keep state in memory use `panel()` from
 * `@repo/utils` instead.
 */
export class ComponentRouter {
	constructor(private readonly bot: Bot) {}

	attach() {
		this.bot.on(Events.InteractionCreate, (interaction) => {
			if (!interaction.isMessageComponent()) return;
			this.handle(interaction).catch((error) => this.bot.log.error('component not handled', error));
		});
	}

	/**
	 * The longest id wins: `shop:buy:42` goes to a component named `shop:buy`
	 * with params `["42"]` before one named `shop`, which would get `["buy", "42"]`.
	 */
	resolve(customId: string) {
		const parts = customId.split(':');
		for (let take = parts.length; take > 0; take--) {
			const definition = this.bot.components.get(parts.slice(0, take).join(':'));
			if (definition) return { definition, params: parts.slice(take) };
		}
		return null;
	}

	private async handle(interaction: MessageComponentInteraction) {
		if (!interaction.inCachedGuild()) return;

		const match = this.resolve(interaction.customId);
		if (!match) return this.claimOrphan(interaction);

		const { definition, params } = match;
		const ack = guardAck(interaction);

		try {
			if (!MATCHES[definition.type](interaction)) {
				throw new Error(`it declares type '${definition.type}', but a component of type ${interaction.componentType} has its customId`);
			}

			const base = await this.bot.createContext.commands({
				bot: this.bot,
				command: definition as never,
				member: interaction.member,
				source: 'slash',
				guildId: interaction.guildId,
				channelId: interaction.channelId,
				user: interaction.user,
				options: new OptionBag(new Map()),
				respond: new SlashResponder(interaction as never),
				raw: interaction as never,
			});
			const named = Object.fromEntries((definition.params ?? []).map((name, index) => [name, params[index] ?? '']));

			await definition.execute(Object.assign(base, { params: named }) as never);
			await ack.settle();
		} catch (error) {
			this.bot.log.error(`component '${definition.id}' failed`, error);
			await ack.fail(new BotErrorMessage(this.bot.appEmojis, strings.failed));
		}
	}

	/**
	 * A click no file handles belongs to a `panel()`, a `replay()` button, or to
	 * nobody: a panel that expired, or one from before a restart. The first two
	 * answer in time. If nobody has by now, say so rather than let Discord show
	 * "didn't respond in time".
	 */
	private claimOrphan(interaction: MessageComponentInteraction) {
		setTimeout(() => {
			if (interaction.deferred || interaction.replied) return;
			void interaction.reply(new BotWarningMessage(this.bot.appEmojis, strings.panelExpired).toEphemeral()).catch(() => null);
		}, ORPHAN_DEADLINE_MS);
	}
}
