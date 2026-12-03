import { type InteractionReplyOptions, type Message, type MessageComponentInteraction, MessageFlags, type ModalSubmitInteraction } from 'discord.js';
import type { Container } from '../ui/Container.ts';

type Acknowledgeable = MessageComponentInteraction | ModalSubmitInteraction;

/** Discord waits 3 seconds. This leaves time for the request itself. */
const ACK_DEADLINE_MS = 2_200;

export interface AckGuard {
	/** Call when the handler is done. If it never answered, this does, silently. */
	settle(): Promise<void>;
	/** Shows `notice` to the user, whatever was or wasn't answered before. */
	fail(notice: Container): Promise<void>;
}

/** Whether the answer changes an existing message, rather than sending a new one. */
function onMessage(interaction: Acknowledgeable): boolean {
	return interaction.isMessageComponent() || interaction.isFromMessage();
}

/**
 * Keeps Discord from showing "didn't respond in time" for a click or a submitted
 * modal. If nothing has answered by the deadline, this acknowledges it, and
 * points the interaction's methods at what still works after that, so the
 * handler's own `reply`, `update` or `deferReply` further down still arrives.
 * Only `showModal` can't be saved: do it first.
 */
export function guardAck(interaction: Acknowledgeable): AckGuard {
	let pending: Promise<unknown> | undefined;

	const acknowledge = () => {
		if (interaction.deferred || interaction.replied) return Promise.resolve();
		pending ??= (
			onMessage(interaction) ? (interaction as MessageComponentInteraction).deferUpdate() : interaction.deferReply({ flags: MessageFlags.Ephemeral })
		).catch(() => null);
		return pending;
	};

	const timer = setTimeout(() => {
		if (interaction.deferred || interaction.replied) return;
		redirect(interaction, acknowledge());
	}, ACK_DEADLINE_MS);

	return {
		async settle() {
			clearTimeout(timer);
			// with no message to update, this would leave an empty "thinking…" behind
			if (onMessage(interaction)) await acknowledge();
		},

		async fail(notice) {
			clearTimeout(timer);
			await pending;
			// after `deferReply`, `ephemeral` is a boolean; after `deferUpdate` it's null
			const thinking = interaction.deferred && !interaction.replied && interaction.ephemeral !== null;
			const send = thinking
				? interaction.editReply(notice.toMessage())
				: interaction.deferred || interaction.replied
					? interaction.followUp(notice.toEphemeral())
					: interaction.reply(notice.toEphemeral());
			await send.catch(() => null);
		},
	};
}

/** See `guardAck`. */
function redirect(interaction: Acknowledgeable, acknowledged: Promise<unknown>): void {
	const asUpdate = onMessage(interaction);
	const target = interaction as unknown as Record<string, unknown>;
	const followUp = interaction.followUp.bind(interaction);
	const editReply = interaction.editReply.bind(interaction);
	let followUpMessage: Message | undefined;
	let wantsReply = false;

	target.deferUpdate = async () => {
		await acknowledged;
	};
	target.deferReply = async () => {
		await acknowledged;
		wantsReply = asUpdate;
	};
	target.reply = async (options: InteractionReplyOptions) => {
		await acknowledged;
		return asUpdate ? followUp(options) : editReply(options as never);
	};
	target.update = async (options: unknown) => {
		await acknowledged;
		return editReply(options as never);
	};
	// after `deferReply`, the handler means its own reply, not the panel
	target.editReply = async (options: unknown) => {
		await acknowledged;
		if (!wantsReply) return editReply(options as never);
		if (followUpMessage) return interaction.webhook.editMessage(followUpMessage, options as never);
		const payload = options as InteractionReplyOptions;
		followUpMessage = await followUp({ ...payload, flags: Number(payload.flags ?? 0) | MessageFlags.Ephemeral } as InteractionReplyOptions);
		return followUpMessage;
	};
}
