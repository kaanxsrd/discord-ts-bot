import { extractId, normaliseChoice, type OptionDef, type Token } from '@vante/builders';
import { type Guild, type GuildMember, type Message, Role, type User } from 'discord.js';
import { strings } from '../strings.ts';
import type { CommandDefinition } from '../types.ts';
import { OptionBag, type OptionValue } from './OptionBag.ts';

export type ParseResult = { ok: true; options: OptionBag } | { ok: false; reason: 'missing' | 'invalid'; option: string };

const isTarget = (def: OptionDef) => def.type === 'user' || def.type === 'mentionable';

/** Reads a prefix command's words into its options, in the order they're declared. `text` is what the words were split from. */
export async function parsePrefix(message: Message<true>, command: CommandDefinition, args: readonly Token[], text: string): Promise<ParseResult> {
	const defs = (command.options ?? []).filter((def) => !def.hidden);
	const values = new Map<string, OptionValue>();
	const members = new Map<string, GuildMember | null>();

	const tokens = [...args];
	const attachments = [...message.attachments.values()];

	// the last string takes the rest of the message, so a reason needs no quotes
	const lastString = defs.findLastIndex((def) => def.type === 'string');

	const fail = (reason: 'missing' | 'invalid', option: string): ParseResult => ({ ok: false, reason, option });

	// replying to someone's message is a third way to name them, after a mention and an id
	let repliedTo: Promise<User | null> | undefined;
	const getRepliedTo = () => {
		repliedTo ??= message.reference
			? message.fetchReference().then(
					(reference) => reference.author,
					() => null,
				)
			: Promise.resolve(null);
		return repliedTo;
	};

	for (const [index, def] of defs.entries()) {
		if (def.type === 'attachment') {
			const attachment = attachments.shift();
			if (attachment) values.set(def.name, attachment);
			else if (def.required) return fail('missing', def.name);
			continue;
		}

		const next = tokens[0]?.value;
		const nextIsId = next !== undefined && extractId(next) !== null;

		if (isTarget(def) && !nextIsId) {
			const user = await getRepliedTo();
			if (user) {
				values.set(def.name, user);
				members.set(def.name, await message.guild.members.fetch(user.id).catch(() => null));
				continue;
			}
		}

		if (next === undefined) {
			if (def.required) return fail('missing', def.name);
			continue;
		}

		// the next word is no mention or id, so it belongs to a later option: `!purge 20` has no user
		if ((isTarget(def) || def.type === 'channel' || def.type === 'role') && !def.required && !nextIsId) continue;

		const takesRest = def.type === 'string' && index === lastString && def.rest !== false;
		// the text itself rather than the words, so quotes and line breaks in it stay
		const raw = takesRest && tokens.length > 1 ? text.slice(tokens[0]?.start).trimEnd() : next;
		if (takesRest) tokens.length = 0;
		else tokens.shift();

		const resolved = await resolveOption(def, raw, message.guild);
		if (resolved === undefined) return fail('invalid', def.name);
		values.set(def.name, resolved);

		if (isTarget(def) && !(resolved instanceof Role)) {
			const id = extractId(raw);
			members.set(def.name, id ? await message.guild.members.fetch(id).catch(() => null) : null);
		}
	}

	return { ok: true, options: new OptionBag(values, members) };
}

/** One typed value as the option's type, or `undefined` when it isn't one. */
export async function resolveOption(def: OptionDef, raw: string, guild: Guild): Promise<OptionValue | undefined> {
	const id = extractId(raw);

	switch (def.type) {
		case 'string': {
			if (def.choices?.length) {
				// either the label or the value may be typed
				const typed = raw.toLowerCase();
				return def.choices.map(normaliseChoice).find((c) => c.name.toLowerCase() === typed || c.value.toLowerCase() === typed)?.value;
			}
			if (def.minLength !== undefined && raw.length < def.minLength) return undefined;
			if (def.maxLength !== undefined && raw.length > def.maxLength) return undefined;
			return raw;
		}

		case 'integer':
		case 'number': {
			const value = raw.trim() === '' ? Number.NaN : Number(raw);
			if (!Number.isFinite(value) || (def.type === 'integer' && !Number.isSafeInteger(value))) return undefined;
			if (def.min !== undefined && value < def.min) return undefined;
			if (def.max !== undefined && value > def.max) return undefined;
			return value;
		}

		case 'boolean': {
			const typed = raw.toLowerCase();
			return strings.yes.includes(typed) ? true : strings.no.includes(typed) ? false : undefined;
		}

		case 'user':
			return id ? await guild.client.users.fetch(id).catch(() => undefined) : undefined;

		case 'channel':
			return id ? guild.channels.cache.get(id) : undefined;

		case 'role':
			return id ? guild.roles.cache.get(id) : undefined;

		case 'mentionable':
			return id ? (guild.roles.cache.get(id) ?? (await guild.client.users.fetch(id).catch(() => undefined))) : undefined;

		default:
			return undefined;
	}
}
