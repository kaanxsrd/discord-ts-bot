import { type AppEmojiName, appEmojis } from '@plugin/emoji-sync';
import type { Guild } from 'discord.js';
import { strings } from '../strings.ts';
import { Container, fullTimestamp, relativeTimestamp } from './Container.ts';

/**
 * One layout for every entry in a log channel:
 *
 *   ## <icon> Title
 *   <icon> **User:** @mention `name`     live: open the profile, copy the id
 *   <icon> **Date:** <t:f> · <t:R>
 *   ───
 *   ```ansi                               plain: still readable once the
 *   User : name (id)                      member has left or the role is gone
 *   ```
 *   ```free text```                       a deleted message, a report
 *   ```diff                               what changed
 *   - Name: old
 *   + Name: new
 *   ```
 *
 * The `log.*` helpers fill both the live and the plain form of a row.
 */

const ESC = '\u001b';
const ANSI = { gray: 30, red: 31, green: 32, yellow: 33, blue: 34, pink: 35, cyan: 36, white: 37 } as const;
export type AnsiColor = keyof typeof ANSI;
const paint = (text: string, color: AnsiColor, bold = false) => `${ESC}[${bold ? '1;' : ''}${ANSI[color]}m${text}${ESC}[0m`;

const MAX_PLAIN_LENGTH = 90;
const MAX_BLOCK_LENGTH = 1000;

/** Keeps a user's text from closing the code block early, or colouring it. */
const fenceSafe = (text: string) => text.replaceAll('```', '`​`​`').replaceAll(ESC, '');
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const oneLine = (text: string) => clip(fenceSafe(text).replace(/\s*\n\s*/g, ' ⏎ '), MAX_PLAIN_LENGTH);
const fence = (language: string, text: string) => `\`\`\`${language}\n${text}\n\`\`\``;

export interface LogRow {
	label: string;
	/** Markdown for the top, where mentions work. Leave it out to keep the row off the top. */
	shown?: string;
	/** Text for the plain block. Leave it out to keep the row out of it. */
	plain?: string;
	/** In the plain block. */
	color?: AnsiColor;
	icon?: AppEmojiName;
}

export interface LogCardOptions {
	title: string;
	icon?: AppEmojiName;
	/** Makes the title a link, for example to the message. */
	url?: string;
	/** Falsy rows are skipped, so `reason && log.text('Reason', reason)` works. */
	rows: (LogRow | false | null | undefined | '')[];
	/** The outcome, last in the plain block. */
	status?: { text: string; color: AnsiColor };
	/** Defaults to now. */
	date?: Date;
	blocks?: { label: string; text: string }[];
	/** Leave out `from` for something new, `to` for something removed. */
	changes?: { label: string; from?: string; to?: string }[];
}

type Subject = { id: string; username?: string; user?: { username: string }; name?: string };
const nameOf = (subject: Subject) => subject.user?.username ?? subject.username ?? subject.name;

/** A row about something with an id: a mention on top, `name (id)` below. */
const subjectRow = (icon: AppEmojiName, mention: (id: string) => string) => (label: string, subject: Subject | null | undefined) => {
	if (!subject) return { label, shown: strings.log.unknown, plain: strings.log.unknown, color: 'gray', icon } satisfies LogRow;
	const name = nameOf(subject);
	return {
		label,
		shown: name ? `${mention(subject.id)} \`${name}\`` : mention(subject.id),
		plain: name ? `${name} (${subject.id})` : subject.id,
		icon,
	} satisfies LogRow;
};

export const log = {
	user: subjectRow('user', (id) => `<@${id}>`),
	role: subjectRow('role', (id) => `<@&${id}>`),
	channel: subjectRow('channel', (id) => `<#${id}>`),
	/** Plain text, in the plain block only. */
	text: (label: string, value: string | number, color?: AnsiColor): LogRow => ({ label, plain: String(value), color }),
	/** Markdown, on top only: a link, a timestamp. */
	field: (label: string, value: string, icon?: AppEmojiName): LogRow => ({ label, shown: value, icon }),
};

const withIcon = (icon: AppEmojiName | undefined, text: string) => (icon ? `${appEmojis[icon]} ${text}`.trimStart() : text);

export function logCard(options: LogCardOptions): Container {
	const date = options.date ?? new Date();
	const rows: LogRow[] = [
		...options.rows.filter((row) => !!row),
		{
			label: strings.log.date,
			shown: `${fullTimestamp(date)} · ${relativeTimestamp(date)}`,
			// a code block doesn't render `<t:…>`
			plain: `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`,
			color: 'yellow',
			icon: 'calendar',
		},
		...(options.status ? [{ label: strings.log.status, plain: options.status.text, color: options.status.color }] : []),
	];

	const container = new Container().addHeading(withIcon(options.icon, options.title), options.url);
	container.addText(rows.flatMap((row) => (row.shown ? withIcon(row.icon, `**${row.label}:** ${row.shown}`) : [])).join('\n'));

	const plain = rows.filter((row): row is LogRow & { plain: string } => row.plain !== undefined);
	const width = Math.max(...plain.map((row) => row.label.length));
	container
		.addSeparator()
		.addText(
			fence(
				'ansi',
				plain.map((row) => `${paint(row.label.padEnd(width), 'cyan', true)}: ${paint(oneLine(row.plain), row.color ?? 'white')}`).join('\n'),
			),
		);

	for (const block of options.blocks ?? []) {
		container.addText(`**${block.label}**\n${fence('', clip(fenceSafe(block.text.trim() || '—'), MAX_BLOCK_LENGTH))}`);
	}

	if (options.changes?.length) {
		const lines = options.changes.flatMap(({ label, from, to }) => [
			...(from === undefined ? [] : [`- ${label}: ${oneLine(from)}`]),
			...(to === undefined ? [] : [`+ ${label}: ${oneLine(to)}`]),
		]);
		container.addText(fence('diff', lines.join('\n')));
	}

	return container;
}

/** Sends a card to the server's log channel (`logChannelId`), if it set one. Returns whether it was sent. */
export async function sendLog(guild: Guild, channelId: string | null, card: Container | LogCardOptions): Promise<boolean> {
	const channel = channelId ? guild.channels.cache.get(channelId) : null;
	if (!channel?.isSendable()) return false;
	const container = card instanceof Container ? card : logCard(card);
	return channel.send(container.toMessage()).then(
		() => true,
		() => false,
	);
}
