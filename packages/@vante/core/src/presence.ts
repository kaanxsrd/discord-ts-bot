import { parseEnv, z } from '@repo/env';
import { type ActivitiesOptions, ActivityType, type Client, type PresenceData, type PresenceStatusData } from 'discord.js';

const ACTIVITY_TYPES = {
	playing: ActivityType.Playing,
	streaming: ActivityType.Streaming,
	listening: ActivityType.Listening,
	watching: ActivityType.Watching,
	competing: ActivityType.Competing,
	custom: ActivityType.Custom,
} as const;

type ActivityName = keyof typeof ACTIVITY_TYPES;
const TYPE_NAMES = Object.keys(ACTIVITY_TYPES) as [ActivityName, ...ActivityName[]];

export interface RotatingPresence {
	status: PresenceStatusData;
	entries: { type: ActivityName; text: string }[];
	intervalMs: number;
	/** Discord only shows `streaming` with a Twitch or YouTube URL. */
	streamUrl?: string;
}

/**
 * The `PRESENCE_*` variables, described in `.env.example`. A bad value stops the
 * start with a message rather than showing something else.
 */
export function presenceFromEnv(): RotatingPresence {
	const env = parseEnv({
		PRESENCE_STATUS: z.enum(['online', 'idle', 'dnd', 'invisible']).default('online'),
		PRESENCE_TYPE: z.enum(TYPE_NAMES).default('custom'),
		PRESENCE_MESSAGES: z.string().default(''),
		// Discord allows 120 gateway messages a minute, and this is far from urgent
		PRESENCE_INTERVAL_SECONDS: z.coerce.number().int().min(15).default(30),
		PRESENCE_STREAM_URL: z.url().optional(),
	});

	const entries = env.PRESENCE_MESSAGES.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const [, typed, rest] = /^\[(\w+)\]\s*(.+)$/.exec(line) ?? [];
			const type = (typed?.toLowerCase() ?? env.PRESENCE_TYPE) as ActivityName;
			const text = rest ?? line;
			if (!(type in ACTIVITY_TYPES)) throw new Error(`PRESENCE_MESSAGES: unknown type "[${typed}]". Use one of ${TYPE_NAMES.join(', ')}.`);
			if (text.length > 128) throw new Error(`PRESENCE_MESSAGES: "${text}" is ${text.length} characters, and Discord allows 128.`);
			return { type, text };
		});

	if (entries.some((entry) => entry.type === 'streaming') && !env.PRESENCE_STREAM_URL) {
		throw new Error('PRESENCE_STREAM_URL is needed for a [streaming] entry in PRESENCE_MESSAGES.');
	}

	return { status: env.PRESENCE_STATUS, entries, intervalMs: env.PRESENCE_INTERVAL_SECONDS * 1000, streamUrl: env.PRESENCE_STREAM_URL };
}

/**
 * What to show at `now`. It depends only on the clock, so several bots with the
 * same settings show the same entry at the same moment.
 */
export function presenceAt({ status, entries, intervalMs, streamUrl }: RotatingPresence, now = Date.now()): PresenceData {
	const entry = entries[Math.floor(now / intervalMs) % entries.length];
	if (!entry) return { status, activities: [] };

	const activity: ActivitiesOptions =
		entry.type === 'custom'
			? { name: 'Custom Status', type: ActivityType.Custom, state: entry.text }
			: { name: entry.text, type: ACTIVITY_TYPES[entry.type], ...(entry.type === 'streaming' && { url: streamUrl }) };
	return { status, activities: [activity] };
}

/** Shows the current entry and switches when the next one is due. Returns a function that stops it. */
export function startPresence(client: Client<true>, presence: RotatingPresence): () => void {
	let timer: Timer | undefined;
	const tick = () => {
		client.user.setPresence(presenceAt(presence));
		timer = setTimeout(tick, presence.intervalMs - (Date.now() % presence.intervalMs));
	};
	tick();
	return () => clearTimeout(timer);
}
