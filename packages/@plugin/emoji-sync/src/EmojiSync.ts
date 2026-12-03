import { join } from 'node:path';
import type { APIMessageComponentEmoji, ApplicationEmoji, Client } from 'discord.js';
import { type EmojiName, emojis as manifest } from './emojis.ts';
import { type PlaceholderName, placeholders } from './placeholders.ts';

const EMOJI_DIR = join(import.meta.dir, '../../../../assets/emojis');

/** An image in `assets/emojis/`, an entry in `placeholders.ts`, or both. */
export type AppEmojiName = EmojiName | PlaceholderName;
export type EmojiRecord = Record<AppEmojiName, string>;

/** The Unicode stand-in for a name, or `''`. */
export function placeholderFor(name: string): string {
	return (placeholders as Record<string, string>)[name] ?? '';
}

/**
 * This process's emojis, for message text: `appEmojis.approve`. The same object
 * as `bot.appEmojis`, filled in when the bot has synced them. Read it while
 * building a message, not when a file loads, or you keep the stand-ins.
 */
export const appEmojis = Object.fromEntries(
	[...Object.keys(manifest), ...Object.keys(placeholders)].map((name) => [name, placeholderFor(name)]),
) as EmojiRecord;

/** The same emoji in the form a button or a select option takes. */
export function componentEmoji(name: AppEmojiName): APIMessageComponentEmoji {
	const [, animated, emojiName, id] = /^<(a)?:(\w+):(\d+)>$/.exec(appEmojis[name]) ?? [];
	// Discord refuses the whole message for an empty emoji
	if (!id) return { name: placeholderFor(name) || '▫️' };
	return { id, name: emojiName, animated: animated === 'a' };
}

/** Where the hash of each uploaded file is kept between runs. */
export interface HashStore {
	get(key: string): Promise<string | null>;
	set(key: string, value: string): Promise<void>;
	delete(key: string): Promise<void>;
}

/** `approve` is uploaded as `Approve`, the name Discord shows. */
const discordName = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
const format = (emoji: ApplicationEmoji) => `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;

/**
 * Makes the application's emojis match `assets/emojis/`: uploads new files,
 * replaces changed ones, and deletes those whose file is gone. An emoji this
 * never uploaded, such as one added in the Developer Portal, is left alone.
 *
 * A file counts as changed when its hash differs from the one stored at its last
 * upload. Comparing with Discord's copy doesn't work, since Discord re-encodes
 * images. Every bot has its own emojis, so each uploads its own copies.
 */
export async function syncEmojis(client: Client<true>, options: { store: HashStore; entries?: Record<string, string>; dir?: string }) {
	const { store, entries = manifest, dir = EMOJI_DIR } = options;
	const keyFor = (uploaded: string) => `emoji:${client.application.id}:${uploaded}`;

	const local = await Promise.all(
		Object.entries(entries).map(async ([name, file]) => {
			const path = join(dir, file);
			if (!(await Bun.file(path).exists())) throw new Error(`assets/emojis/${file} is missing. Run \`bun scripts/manifest.ts\`.`);
			return { name, uploaded: discordName(name), path, hash: Bun.hash(await Bun.file(path).arrayBuffer()).toString(36) };
		}),
	);
	const remote = new Map([...(await client.application.emojis.fetch()).values()].map((emoji) => [emoji.name ?? '', emoji]));

	const counts = { created: 0, updated: 0, deleted: 0 };
	const failed: string[] = [];
	/** One refused image shouldn't cost the bot all the others. */
	const attempt = async (kind: keyof typeof counts, name: string, run: () => Promise<unknown>) => {
		try {
			await run();
			counts[kind]++;
		} catch (error) {
			failed.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
		}
	};

	const upload = async (entry: (typeof local)[number]) => {
		remote.set(entry.uploaded, await client.application.emojis.create({ name: entry.uploaded, attachment: entry.path }));
		await store.set(keyFor(entry.uploaded), entry.hash);
	};

	await Promise.all([
		...local.map(async (entry) => {
			const existing = remote.get(entry.uploaded);
			if (!existing) return attempt('created', entry.name, () => upload(entry));

			const hash = await store.get(keyFor(entry.uploaded));
			// uploaded by an earlier setup with another database: take it as it is
			if (hash === null) return store.set(keyFor(entry.uploaded), entry.hash);
			if (hash === entry.hash) return;
			return attempt('updated', entry.name, async () => {
				await client.application.emojis.delete(existing.id);
				remote.delete(entry.uploaded);
				await upload(entry);
			});
		}),
		...[...remote.values()].map(async (emoji) => {
			const name = emoji.name ?? '';
			if (local.some((entry) => entry.uploaded === name) || (await store.get(keyFor(name))) === null) return;
			return attempt('deleted', name, async () => {
				await client.application.emojis.delete(emoji.id);
				await store.delete(keyFor(name));
			});
		}),
	]);

	const emojis = Object.fromEntries(
		local.map(({ name, uploaded }) => {
			const emoji = remote.get(uploaded);
			return [name, emoji ? format(emoji) : ''];
		}),
	);
	return { emojis, ...counts, failed };
}
