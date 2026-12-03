import type {
	ChatInputCommandInteraction,
	ContextMenuCommandInteraction,
	InteractionEditReplyOptions,
	InteractionReplyOptions,
	InteractionUpdateOptions,
	Message,
	MessageComponentInteraction,
	MessageEditOptions,
	MessageReplyOptions,
	ModalSubmitInteraction,
} from 'discord.js';
import { MessageFlags } from 'discord.js';
import { assertWithinLimits, Container } from '../ui/Container.ts';
import type { ModalShape } from '../ui/Modal.ts';
import { toModalBuilder } from '../ui/Modal.ts';

export type ReplyOptions = string | Container | Container[] | (InteractionReplyOptions & { ephemeral?: boolean });

type RepliableInteraction = ChatInputCommandInteraction | ContextMenuCommandInteraction;

/** How a command answers. Slash, prefix and replay each have their own, so a command never checks how it was run. */
export interface Responder {
	readonly deferred: boolean;
	readonly replied: boolean;
	deferReply(options?: { ephemeral?: boolean }): Promise<void>;
	reply(options: ReplyOptions): Promise<void>;
	editReply(options: ReplyOptions): Promise<void>;
	/** Must be the first answer. A prefix command can't do it: mark the command `slashOnly`. */
	showModal(modal: ModalShape, params?: Record<string, string>): Promise<void>;
}

/** Turns a string, containers or plain options into message options. */
function normalise(options: ReplyOptions): InteractionReplyOptions & {
	ephemeral?: boolean;
} {
	if (typeof options === 'string') return { content: options };

	const containers = Array.isArray(options) ? options : options instanceof Container ? [options] : null;

	if (containers === null) {
		return {
			...(options as InteractionReplyOptions & { ephemeral?: boolean }),
		};
	}

	const components = containers.map((container) => container.build());
	assertWithinLimits(components);

	const files = containers.flatMap((container) => [...container.attachments]);

	// several containers have no single owner for this, so the responder's default applies
	const ephemeral = containers.length === 1 ? containers[0]?.ephemeral : undefined;

	return {
		components,
		flags: MessageFlags.IsComponentsV2,
		// mentions in a container show a name; they don't ping
		allowedMentions: { parse: [] },
		...(files.length ? { files } : {}),
		...(ephemeral !== undefined ? { ephemeral } : {}),
	} as InteractionReplyOptions & { ephemeral?: boolean };
}

export class SlashResponder implements Responder {
	constructor(
		private readonly interaction: RepliableInteraction,
		private readonly defaultEphemeral = false,
	) {}

	get deferred() {
		return this.interaction.deferred;
	}

	get replied() {
		return this.interaction.replied;
	}

	async deferReply(options?: { ephemeral?: boolean }) {
		await this.interaction.deferReply(this.ephemeral(options?.ephemeral) ? { flags: MessageFlags.Ephemeral } : {});
	}

	async reply(options: ReplyOptions) {
		// a deferred interaction can only be edited, and who sees it was fixed when it was deferred
		if (this.deferred || this.replied) {
			await this.interaction.editReply(this.editPayload(options));
			return;
		}

		await this.interaction.reply(this.payload(options));
	}

	async editReply(options: ReplyOptions) {
		await this.interaction.editReply(this.editPayload(options));
	}

	async showModal(modal: ModalShape, params: Record<string, string> = {}) {
		if (this.deferred || this.replied) {
			throw new Error(`Cannot show modal '${modal.id}': the interaction was already answered. Showing a modal must be the first response.`);
		}

		await this.interaction.showModal(toModalBuilder(modal, params));
	}

	private ephemeral(override?: boolean) {
		return override ?? this.defaultEphemeral;
	}

	private payload(options: ReplyOptions): InteractionReplyOptions {
		const { ephemeral, ...rest } = normalise(options);

		if (!this.ephemeral(ephemeral)) return rest;

		// both bits: Components V2 and ephemeral
		return {
			...rest,
			flags: (Number(rest.flags ?? 0) | MessageFlags.Ephemeral) as InteractionReplyOptions['flags'],
		};
	}

	/** An edit keeps the Components V2 flag and can't have the ephemeral one. */
	private editPayload(options: ReplyOptions): InteractionEditReplyOptions {
		const { ephemeral: _ephemeral, flags, ...rest } = normalise(options);

		const kept = Number(flags ?? 0) & MessageFlags.IsComponentsV2;

		return {
			...rest,
			...(kept ? { flags: kept } : {}),
		} as InteractionEditReplyOptions;
	}
}

export class PrefixResponder implements Responder {
	deferred = false;
	replied = false;

	private sent?: Message;

	constructor(private readonly message: Message<true>) {}

	/** A message can't be deferred; "is typing" is the closest thing. */
	async deferReply() {
		this.deferred = true;

		if ('sendTyping' in this.message.channel) {
			await this.message.channel.sendTyping().catch(() => null);
		}
	}

	async reply(options: ReplyOptions) {
		// the command may have deleted the message it answers, so don't insist on it
		this.sent = await this.message.reply({ ...this.payload(options), failIfNotExists: false });
		this.replied = true;
	}

	async editReply(options: ReplyOptions) {
		if (this.sent) {
			const edited = await this.sent.edit(this.payload(options) as MessageEditOptions).catch(() => null);
			if (edited) return;
			// someone deleted our reply: send a new one
			this.sent = undefined;
		}
		await this.reply(options);
	}

	/** Fails with the fix, instead of doing nothing. */
	async showModal(modal: ModalShape): Promise<void> {
		throw new Error(`Cannot show modal '${modal.id}' from a prefix command — modals require an interaction. Mark the command \`slashOnly: true\`.`);
	}

	private payload(options: ReplyOptions) {
		const { ephemeral: _ephemeral, ...rest } = normalise(options);
		return rest as MessageReplyOptions;
	}
}

/**
 * For a command run again from its own panel (`ReplayRouter`). The answer
 * replaces the panel instead of adding a message per click, except an ephemeral
 * one, such as an error, which goes out on its own and leaves the panel alone.
 */
export class ReplayResponder implements Responder {
	constructor(private readonly interaction: MessageComponentInteraction<'cached'> | ModalSubmitInteraction<'cached'>) {}

	get deferred() {
		return this.interaction.deferred;
	}

	get replied() {
		return this.interaction.replied;
	}

	/** A modal opened from a button still belongs to that button's message. */
	private get onPanel() {
		return this.interaction.isMessageComponent() || this.interaction.isFromMessage();
	}

	async deferReply(options?: { ephemeral?: boolean }) {
		if (options?.ephemeral) {
			await this.interaction.deferReply({ flags: MessageFlags.Ephemeral });
		} else if (this.onPanel) {
			await (this.interaction as MessageComponentInteraction).deferUpdate();
		} else {
			await this.interaction.deferReply();
		}
	}

	async reply(options: ReplyOptions) {
		const { ephemeral, ...rest } = normalise(options);

		if (ephemeral) {
			const payload = { ...rest, flags: (Number(rest.flags ?? 0) | MessageFlags.Ephemeral) as InteractionReplyOptions['flags'] };
			await (this.deferred || this.replied ? this.interaction.followUp(payload) : this.interaction.reply(payload));
			return;
		}

		if (this.deferred || this.replied) return this.editReply(options);

		if (this.onPanel) {
			// drops the previous image: Discord refuses a file no component refers to
			await (this.interaction as MessageComponentInteraction).update({ ...rest, attachments: [] } as InteractionUpdateOptions);
			return;
		}

		await this.interaction.reply(rest);
	}

	async editReply(options: ReplyOptions) {
		const { ephemeral: _ephemeral, flags, ...rest } = normalise(options);
		const kept = Number(flags ?? 0) & MessageFlags.IsComponentsV2;
		await this.interaction.editReply({ ...rest, attachments: [], ...(kept ? { flags: kept } : {}) } as InteractionEditReplyOptions);
	}

	async showModal(modal: ModalShape, params: Record<string, string> = {}) {
		if (!this.interaction.isMessageComponent()) throw new Error(`Cannot show modal '${modal.id}' in answer to a modal submit.`);
		await this.interaction.showModal(toModalBuilder(modal, params));
	}
}
