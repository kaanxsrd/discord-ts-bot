import { Events, type ModalSubmitInteraction } from 'discord.js';
import type { Bot } from '../client.ts';
import { strings } from '../strings.ts';
import { decodeCustomId, readFields } from '../ui/Modal.ts';
import { BotErrorMessage } from '../ui/StatusMessage.ts';
import { guardAck } from './AckGuard.ts';
import { OptionBag } from './OptionBag.ts';
import { SlashResponder } from './Responder.ts';

/**
 * Submitted modals in `app/modals/`. Middleware doesn't run: whoever submits one
 * was shown it by a command that already checked them.
 */
export class ModalRouter {
	constructor(private readonly bot: Bot) {}

	attach() {
		this.bot.on(Events.InteractionCreate, (interaction) => {
			if (!interaction.isModalSubmit()) return;
			this.handle(interaction).catch((error) => this.bot.log.error('modal not handled', error));
		});
	}

	private async handle(interaction: ModalSubmitInteraction) {
		if (!interaction.inCachedGuild() || !interaction.channelId) return;

		const { id, params } = decodeCustomId(interaction.customId);
		const modal = this.bot.modals.get(id);
		if (!modal) return;

		const ack = guardAck(interaction);

		try {
			const base = await this.bot.createContext.commands({
				bot: this.bot,
				command: modal as never,
				member: interaction.member,
				source: 'slash',
				guildId: interaction.guildId,
				channelId: interaction.channelId,
				user: interaction.user,
				options: new OptionBag(new Map()),
				respond: new SlashResponder(interaction as never),
				raw: interaction as never,
			});
			const named = Object.fromEntries((modal.params ?? []).map((name, index) => [name, params[index] ?? '']));

			await modal.execute(Object.assign(base, { fields: readFields(modal.fields, interaction.fields), params: named }) as never);
			await ack.settle();
		} catch (error) {
			this.bot.log.error(`modal '${modal.id}' failed`, error);
			await ack.fail(new BotErrorMessage(this.bot.appEmojis, strings.failed));
		}
	}
}
