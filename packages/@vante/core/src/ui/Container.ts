import { type AppEmojiName, appEmojis } from '@plugin/emoji-sync';
import type {
	AttachmentBuilder,
	ButtonBuilder,
	ChannelSelectMenuBuilder,
	JSONEncodable,
	MentionableSelectMenuBuilder,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	UserSelectMenuBuilder,
} from 'discord.js';

export type AnySelectMenuBuilder =
	| StringSelectMenuBuilder
	| UserSelectMenuBuilder
	| RoleSelectMenuBuilder
	| ChannelSelectMenuBuilder
	| MentionableSelectMenuBuilder;

import {
	ActionRowBuilder,
	ContainerBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	TextDisplayBuilder,
	ThumbnailBuilder,
	TimestampStyles,
	time,
} from 'discord.js';
import { type ColourResolvable, resolveColour } from './colours.ts';

export interface Field {
	name: string;
	value: string;
	/** An emoji before the name. */
	icon?: AppEmojiName;
}

function fieldLabel(field: Field): string {
	return field.icon ? `${appEmojis[field.icon]} **${field.name}**`.trimStart() : `**${field.name}**`;
}

export interface MediaItem {
	url: string;
	description?: string;
	spoiler?: boolean;
}

export interface SeparatorOptions {
	spacing?: 'Small' | 'Large';
	divider?: boolean;
}

/** Discord's limits per message. Going over either gives a 400 that doesn't say why. */
const MAX_COMPONENTS = 40;
const MAX_TEXT_LENGTH = 4000;

/** A value longer than this goes on its own line in `addFields`. */
const INLINE_FIELD_MAX_LENGTH = 40;

/** `<t:…:R>`: "5 minutes ago", in the reader's own language. */
export function relativeTimestamp(date: Date | number = Date.now()) {
	const ms = date instanceof Date ? date.getTime() : date;
	return time(Math.floor(ms / 1000), TimestampStyles.RelativeTime);
}

/** `<t:…:f>`: the full date and time, in the reader's own language and zone. */
export function fullTimestamp(date: Date | number = Date.now()) {
	const ms = date instanceof Date ? date.getTime() : date;
	return time(Math.floor(ms / 1000), TimestampStyles.ShortDateTime);
}

type Part =
	| { kind: 'text'; content: string }
	| { kind: 'section'; content: string; accessory: string | ButtonBuilder }
	| { kind: 'separator'; spacing: SeparatorSpacingSize; divider: boolean }
	| { kind: 'gallery'; items: MediaItem[] }
	| { kind: 'row'; row: ActionRowBuilder<ButtonBuilder> }
	| { kind: 'select'; menu: AnySelectMenuBuilder };

/**
 * Builds a Components V2 container. There's no fixed title, description or
 * footer: each `add…` call appends one component, and they're shown in that
 * order. Pass it to `ctx.respond.reply()`, or send `container.toMessage()`.
 */
export class Container {
	private accent?: number;
	private spoiler = false;
	private ephemeralHint?: boolean;
	private readonly parts: Part[] = [];
	private readonly files: AttachmentBuilder[] = [];

	setColor(colour: ColourResolvable | null) {
		this.accent = colour === null ? undefined : resolveColour(colour);
		return this;
	}

	/** Blurs the whole container until clicked. */
	setSpoiler(spoiler = true) {
		this.spoiler = spoiler;
		return this;
	}

	/** Whether `ctx.respond.reply()` shows it only to the user. Discord fixes this with the first reply, so edits ignore it. */
	setEphemeral(ephemeral: boolean) {
		this.ephemeralHint = ephemeral;
		return this;
	}

	/** @internal read by `Responder`. */
	get ephemeral(): boolean | undefined {
		return this.ephemeralHint;
	}

	/** Raw markdown text display. */
	addText(content: string) {
		this.parts.push({ kind: 'text', content });
		return this;
	}

	/** Sugar for a `##` heading, rendered as a link when a URL is given. */
	addHeading(text: string, url?: string) {
		return this.addText(`## ${url ? `[${text}](${url})` : text}`);
	}

	/** Sugar for a small `-#` subtext line — footers, timestamps, hints. */
	addSubtext(text: string) {
		return this.addText(`-# ${text}`);
	}

	/** Name and value pairs: short values stay on the name's line, longer ones go under it. */
	addFields(...fields: Field[]) {
		if (!fields.length) return this;
		return this.addText(
			fields
				.map((field) =>
					field.value.length <= INLINE_FIELD_MAX_LENGTH && !field.value.includes('\n')
						? `${fieldLabel(field).replace(/\*\*$/, ':**')} ${field.value}`
						: `${fieldLabel(field)}\n${field.value}`,
				)
				.join('\n\n'),
		);
	}

	/** Text with a thumbnail (a URL) or a button beside it. */
	addSection(content: string, accessory: string | ButtonBuilder) {
		this.parts.push({ kind: 'section', content, accessory });
		return this;
	}

	/** A visual divider between the surrounding blocks. */
	addSeparator(options?: SeparatorOptions) {
		this.parts.push({
			kind: 'separator',
			spacing: options?.spacing === 'Large' ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small,
			divider: options?.divider ?? true,
		});
		return this;
	}

	/** One or more images/videos as a media gallery. */
	addMediaGallery(...items: (string | MediaItem)[]) {
		if (!items.length) return this;
		this.parts.push({ kind: 'gallery', items: items.map((item) => (typeof item === 'string' ? { url: item } : item)) });
		return this;
	}

	/** Rows of five, Discord's limit. */
	addButtons(...buttons: ButtonBuilder[]) {
		for (let i = 0; i < buttons.length; i += 5) {
			this.parts.push({ kind: 'row', row: new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + 5)) });
		}
		return this;
	}

	/** A select menu of any kind. Discord allows one per row. */
	addSelectMenu(menu: AnySelectMenuBuilder) {
		this.parts.push({ kind: 'select', menu });
		return this;
	}

	/**
	 * Adds a file and returns the URL to show it with. Discord refuses a file that
	 * no component refers to:
	 *
	 * ```ts
	 * container.addMediaGallery(container.attach(new AttachmentBuilder(png, { name: 'chart.png' })));
	 * ```
	 */
	attach(file: AttachmentBuilder) {
		if (!file.name) {
			throw new Error('Attachment needs a name to be referenced by a component.');
		}

		this.files.push(file);
		return `attachment://${file.name}`;
	}

	/** @internal read by `Responder`. */
	get attachments(): readonly AttachmentBuilder[] {
		return this.files;
	}

	build(): ContainerBuilder {
		const container = new ContainerBuilder().setSpoiler(this.spoiler);
		if (this.accent !== undefined) container.setAccentColor(this.accent);

		for (const part of this.parts) {
			switch (part.kind) {
				case 'text':
					container.addTextDisplayComponents(new TextDisplayBuilder().setContent(part.content));
					break;
				case 'section': {
					const section = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(part.content));
					if (typeof part.accessory === 'string') section.setThumbnailAccessory(new ThumbnailBuilder().setURL(part.accessory));
					else section.setButtonAccessory(part.accessory);
					container.addSectionComponents(section);
					break;
				}
				case 'separator':
					container.addSeparatorComponents(new SeparatorBuilder().setSpacing(part.spacing).setDivider(part.divider));
					break;
				case 'gallery':
					container.addMediaGalleryComponents(
						new MediaGalleryBuilder().addItems(
							part.items.map((item) => {
								const media = new MediaGalleryItemBuilder().setURL(item.url).setSpoiler(item.spoiler ?? false);
								return item.description ? media.setDescription(item.description) : media;
							}),
						),
					);
					break;
				case 'row':
					container.addActionRowComponents(part.row);
					break;
				case 'select':
					container.addActionRowComponents(new ActionRowBuilder<AnySelectMenuBuilder>().addComponents(part.menu));
					break;
			}
		}

		return container;
	}

	toJSON() {
		const json = this.build().toJSON();
		assertWithinLimits([json]);
		return json;
	}

	/**
	 * Options for `channel.send` and `message.edit`. Mentions don't ping unless you
	 * ask: `{ ...container.toMessage(), allowedMentions: { users: [id] } }`.
	 */
	toMessage() {
		const components = [this.build()];
		assertWithinLimits(components);

		// a Components V2 message can't have content, embeds, polls or stickers
		return {
			components,
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
			...(this.files.length ? { files: [...this.files] } : {}),
		} as const;
	}

	/** `toMessage()` for an `interaction.reply` or `followUp` that only the user sees. */
	toEphemeral() {
		return { ...this.toMessage(), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
	}
}

type TopLevel = ReturnType<ContainerBuilder['toJSON']>;

/** Discord counts nested components too. */
function countComponents(node: unknown): number {
	if (!node || typeof node !== 'object') return 0;

	const children = (node as { components?: unknown[] }).components ?? [];
	return 1 + children.reduce<number>((sum, c) => sum + countComponents(c), 0);
}

function countText(node: unknown): number {
	if (!node || typeof node !== 'object') return 0;

	const self = 'content' in node && typeof node.content === 'string' ? node.content.length : 0;

	const children = (node as { components?: unknown[] }).components ?? [];
	return children.reduce<number>((sum, c) => sum + countText(c), self);
}

/** Fails where the message is built, with the number, instead of later with Discord's bare 400. */
export function assertWithinLimits(components: (TopLevel | JSONEncodable<TopLevel>)[]) {
	const json = components.map((c) => ('toJSON' in c ? c.toJSON() : c));

	const total = json.reduce<number>((sum, c) => sum + countComponents(c), 0);
	if (total > MAX_COMPONENTS) {
		throw new Error(`Components V2 message has ${total} components, max is ${MAX_COMPONENTS}`);
	}

	const text = json.reduce<number>((sum, c) => sum + countText(c), 0);
	if (text > MAX_TEXT_LENGTH) {
		throw new Error(`Components V2 message has ${text} characters of text, max is ${MAX_TEXT_LENGTH}`);
	}
}
