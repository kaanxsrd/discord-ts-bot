import { extractId, normaliseChoice, type OptionDef } from '@vante/builders';
import { Events, type GuildMember, type MessageComponentInteraction, type ModalSubmitInteraction } from 'discord.js';
import type { Bot } from '../client.ts';
import { strings } from '../strings.ts';
import type { CommandDefinition } from '../types.ts';
import { type ModalField, readFields, toModalBuilder } from '../ui/Modal.ts';
import { decodeReplay, encodeReplay, type ReplayTarget } from '../ui/Replay.ts';
import { BotErrorMessage } from '../ui/StatusMessage.ts';
import { guardAck } from './AckGuard.ts';
import { cooldownNotice } from './CommandRouter.ts';
import { OptionBag, type OptionValue } from './OptionBag.ts';
import { resolveOption } from './parsePrefix.ts';
import { ReplayResponder } from './Responder.ts';

type ReplayInteraction = MessageComponentInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/** Amounts arrive the way people type them: `10,000`, `10k`, `1.5m`. Anything else is left for `resolveOption` to refuse. */
export function normaliseNumber(raw: string): string {
	const match = /^(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)([kmb])?$/i.exec(raw.trim());
	if (!match?.[1]) return raw.trim();
	const value = Number(match[1].replaceAll(',', ''));
	return String(match[2] ? Math.round(value * (SUFFIX[match[2].toLowerCase()] ?? 1)) : value);
}

/**
 * Handles the buttons and menus `replay()` builds (see `ui/Replay.ts`). Unlike a
 * click on a component file, this is the command running again with new values,
 * so middleware and cooldown apply.
 */
export class ReplayRouter {
	constructor(private readonly bot: Bot) {}

	attach() {
		this.bot.on(Events.InteractionCreate, (interaction) => {
			if (!(interaction.isMessageComponent() || interaction.isModalSubmit()) || !/^(run|ask):/.test(interaction.customId)) return;
			this.handle(interaction).catch((error) => this.bot.log.error('panel not handled', error));
		});
	}

	private async handle(interaction: MessageComponentInteraction | ModalSubmitInteraction) {
		if (!interaction.inCachedGuild() || !interaction.channelId) return;

		const target = decodeReplay(interaction.customId);
		if (!target) return;

		const refuse = (text: string) => void interaction.reply(new BotErrorMessage(this.bot.appEmojis, text).toEphemeral()).catch(() => null);

		const command = this.bot.commands.get(target.command);
		if (!command) return refuse(strings.panelOutdated);
		if (interaction.user.id !== target.ownerId) return refuse(strings.notYourPanel);

		if (target.kind === 'ask') {
			if (interaction.isMessageComponent()) await interaction.showModal(askModal(command, target));
			return;
		}

		// not before the modal above: opening one must be the first answer
		const ack = guardAck(interaction);

		try {
			const raw: Record<string, string> = { ...target.fixed };
			const answers = interaction.isModalSubmit() ? readFields(askFields(command, target.fill), interaction.fields) : {};
			for (const [index, name] of target.fill.entries()) {
				const value = interaction.isModalSubmit() ? answers[name] : interaction.isAnySelectMenu() ? interaction.values[index] : undefined;
				if (typeof value === 'string' && value) raw[name] = value.trim();
			}

			const parsed = await parseValues(command, raw, interaction);
			if (!parsed.ok) return await ack.fail(new BotErrorMessage(this.bot.appEmojis, parsed.error));

			const wait = command.buttonCooldown === false ? 0 : this.bot.router.onCooldown(command, interaction.user.id);
			if (wait) return await ack.fail(new BotErrorMessage(this.bot.appEmojis, cooldownNotice(wait)));

			const ctx = await this.bot.createContext.commands({
				bot: this.bot,
				command,
				member: interaction.member,
				source: 'slash',
				guildId: interaction.guildId,
				channelId: interaction.channelId,
				user: interaction.user,
				options: parsed.options,
				respond: new ReplayResponder(interaction),
				raw: interaction as never,
			});
			await this.bot.run(ctx, command.execute, command);
			await ack.settle();
		} catch (error) {
			this.bot.log.error(`'${command.name}' failed from its panel`, error);
			await ack.fail(new BotErrorMessage(this.bot.appEmojis, strings.failed));
		}
	}
}

const labelOf = (def: OptionDef) => (def.description || def.name).slice(0, 45);

const rangeOf = (def: OptionDef) =>
	'min' in def && def.min !== undefined && def.max !== undefined
		? `${def.min.toLocaleString(strings.locale)} – ${def.max.toLocaleString(strings.locale)}`
		: '';

/**
 * One modal field per asked option, built from the option itself: choices become
 * a dropdown, a number shows its range. Built the same way when the modal is
 * shown and when it's submitted.
 */
function askFields(command: CommandDefinition, fill: string[]): ModalField[] {
	const defs = fill.flatMap((name) => (command.options ?? []).find((def) => def.name === name) ?? []);

	return defs.map((def): ModalField => {
		const base = { id: def.name, label: labelOf(def), required: def.required ?? false };

		if (def.type === 'string' && def.choices?.length) {
			return { ...base, type: 'select', options: def.choices.map(normaliseChoice).map((choice) => ({ label: choice.name, value: choice.value })) };
		}
		if (def.type === 'integer' || def.type === 'number') {
			return { ...base, placeholder: rangeOf(def) || strings.numberPlaceholder, maxLength: 32 };
		}
		if (def.type === 'string') {
			return { ...base, style: def.rest === false ? 'short' : 'paragraph', minLength: def.minLength, maxLength: def.maxLength ?? 1000 };
		}
		return { ...base, placeholder: def.type === 'user' ? strings.userPlaceholder : undefined, maxLength: 32 };
	});
}

/** What an `ask` button opens. Submitting it arrives as a `run` with the answers filled in. */
function askModal(command: CommandDefinition, target: ReplayTarget) {
	return toModalBuilder({ id: 'replay', title: command.description, fields: askFields(command, target.fill) }).setCustomId(
		encodeReplay({ ...target, kind: 'run' }),
	);
}

type Parsed = { ok: true; options: OptionBag } | { ok: false; error: string };

/** What the prefix parser does, by option name instead of position. */
async function parseValues(command: CommandDefinition, raw: Record<string, string>, interaction: ReplayInteraction): Promise<Parsed> {
	const values = new Map<string, OptionValue>();
	const members = new Map<string, GuildMember | null>();

	for (const def of command.options ?? []) {
		const input = raw[def.name];
		if (!input) {
			if (def.required) return { ok: false, error: strings.fieldRequired(labelOf(def)) };
			continue;
		}

		const text = def.type === 'integer' || def.type === 'number' ? normaliseNumber(input) : input;
		const resolved = await resolveOption(def, text, interaction.guild);
		if (resolved === undefined) {
			const range = rangeOf(def);
			return { ok: false, error: strings.fieldInvalid(labelOf(def), input, range && ` (${range})`) };
		}

		values.set(def.name, resolved);
		if (def.type === 'user' || def.type === 'mentionable') {
			const id = extractId(text);
			members.set(def.name, id ? await interaction.guild.members.fetch(id).catch(() => null) : null);
		}
	}

	return { ok: true, options: new OptionBag(values, members) };
}
