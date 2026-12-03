/**
 * A small Discord on localhost: a gateway the bot connects to, and the REST
 * routes it calls. Tests send it events and look at what the bot asked for, so
 * the whole bot runs without a token.
 */
import { PermissionFlagsBits } from 'discord.js';

// biome-ignore lint/suspicious/noExplicitAny: Discord's payloads, only read by tests
export type Json = any;

export interface Call {
	method: string;
	path: string;
	body: Json;
}

let counter = 0n;
/** A new id from now, as Discord makes them. */
export const snowflake = () => String(((BigInt(Date.now()) - 1420070400000n) << 22n) + counter++);

export const GUILD = '100000000000000001';
export const CHANNEL = '100000000000000002';
export const LOG_CHANNEL = '100000000000000003';
const MEMBER_ROLE = GUILD; // @everyone has the server's id
const ADMIN_ROLE = '100000000000000004';
const APP = '100000000000000005';

const user = (id: string, username: string, bot = false) => ({ id, username, discriminator: '0', global_name: null, avatar: null, bot });
export const bot = user(APP, 'testbot', true);
export const admin = user('100000000000000011', 'ada');
export const alice = user('100000000000000012', 'alice');
export const bob = user('100000000000000013', 'bob');

const member = (who: typeof bot, roles: string[] = []) => ({
	user: who,
	roles,
	nick: null,
	avatar: null,
	joined_at: '2026-01-01T00:00:00.000Z',
	deaf: false,
	mute: false,
	flags: 0,
});
const MEMBERS = [member(bot, [ADMIN_ROLE]), member(admin, [ADMIN_ROLE]), member(alice), member(bob)];
const memberOf = (id: string) => MEMBERS.find((m) => m.user.id === id);

const role = (id: string, name: string, permissions: bigint) => ({
	id,
	name,
	color: 0,
	colors: { primary_color: 0, secondary_color: null, tertiary_color: null },
	hoist: false,
	position: id === GUILD ? 0 : 1,
	permissions: String(permissions),
	managed: false,
	mentionable: false,
	flags: 0,
});
const MEMBER_PERMISSIONS = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.ReadMessageHistory;

const channel = (id: string, name: string) => ({ id, name, type: 0, guild_id: GUILD, position: 0, permission_overwrites: [], parent_id: null });
const GUILD_DATA = {
	id: GUILD,
	name: 'Test server',
	owner_id: snowflake(),
	roles: [role(MEMBER_ROLE, '@everyone', MEMBER_PERMISSIONS), role(ADMIN_ROLE, 'admin', PermissionFlagsBits.Administrator)],
	channels: [channel(CHANNEL, 'general'), channel(LOG_CHANNEL, 'logs')],
	members: MEMBERS,
	member_count: MEMBERS.length,
	emojis: [],
	stickers: [],
	threads: [],
	voice_states: [],
	presences: [],
	stage_instances: [],
	guild_scheduled_events: [],
	features: [],
	joined_at: '2026-01-01T00:00:00.000Z',
	large: false,
	unavailable: false,
};

export class FakeDiscord {
	/** Everything the bot asked of REST, in order. */
	readonly calls: Call[] = [];
	/** What's registered, so a second start finds what the first one made. */
	readonly commands = new Map<string, Json>();
	readonly emojis = new Map<string, Json>();
	readonly messages = new Map<string, Json>();
	/** Make the next matching request fail: `fail.set('POST /channels', 50001)`. */
	readonly fail = new Map<string, number>();

	private readonly sockets: Bun.ServerWebSocket<undefined>[] = [];
	private sequence = 0;
	private readonly server = Bun.serve({
		port: 0,
		hostname: '127.0.0.1',
		fetch: (request, server) => {
			if (server.upgrade(request)) return;
			return this.rest(request);
		},
		websocket: {
			open: (socket) => {
				socket.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 41_250 } }));
			},
			message: (socket, data) => {
				const { op } = JSON.parse(String(data));
				if (op === 1) socket.send(JSON.stringify({ op: 11 }));
				if (op !== 2) return;
				this.sockets.push(socket);
				this.emit(
					'READY',
					{
						v: 10,
						user: bot,
						guilds: [{ id: GUILD, unavailable: true }],
						session_id: 'session',
						resume_gateway_url: `ws://127.0.0.1:${this.server.port}`,
						application: { id: APP, flags: 0 },
					},
					socket,
				);
				this.emit('GUILD_CREATE', GUILD_DATA, socket);
			},
			close: (socket) => {
				const index = this.sockets.indexOf(socket);
				if (index >= 0) this.sockets.splice(index, 1);
			},
		},
	});

	/** For `new Bot({ rest })`. */
	readonly options = { api: `http://127.0.0.1:${this.server.port}/api`, offset: 0 };

	/** Sends an event to the bot that connected first. */
	emit(t: string, d: Json, socket = this.sockets[0]) {
		socket?.send(JSON.stringify({ op: 0, t, d, s: ++this.sequence }));
	}

	stop() {
		return this.server.stop(true);
	}

	/** Waits for a request, at most 4 seconds, and takes it off the list. */
	async call(match: (call: Call) => unknown, what = String(match)): Promise<Call> {
		for (let waited = 0; waited < 4000; waited += 10) {
			const index = this.calls.findIndex(match);
			if (index >= 0) return this.calls.splice(index, 1)[0] as Call;
			await Bun.sleep(10);
		}
		throw new Error(`No request matched ${what}. There were: ${this.calls.map((c) => `${c.method} ${c.path}`).join(', ') || 'none'}`);
	}

	/** A member writes a message. Returns its id. */
	say(author: typeof bot, content: string, extra: Json = {}) {
		const { user: _, ...rest } = memberOf(author.id) ?? member(author);
		const message = this.message(CHANNEL, author, { content, ...extra });
		this.emit('MESSAGE_CREATE', { ...message, guild_id: GUILD, member: rest });
		return message.id as string;
	}

	/** What the bot sent in answer to a message, as text. */
	async reply(to: string) {
		const { body } = await this.call(
			(c) => c.method === 'POST' && c.path === `/channels/${CHANNEL}/messages` && c.body.message_reference?.message_id === to,
			`a reply to ${to}`,
		);
		return body;
	}

	/** Uses a slash command, a context menu, a button, a menu or a modal. Returns how to see the answers. */
	interact(who: typeof bot, type: number, data: Json, message?: Json) {
		const id = snowflake();
		const token = `token-${id}`;
		this.emit('INTERACTION_CREATE', {
			id,
			token,
			type,
			data,
			message,
			application_id: APP,
			guild_id: GUILD,
			guild: { id: GUILD, locale: 'en-US', features: [] },
			channel_id: CHANNEL,
			channel: channel(CHANNEL, 'general'),
			member: { ...memberOf(who.id), permissions: String(memberOf(who.id)?.roles.length ? PermissionFlagsBits.Administrator : MEMBER_PERMISSIONS) },
			version: 1,
			locale: 'en-US',
			guild_locale: 'en-US',
			app_permissions: String(PermissionFlagsBits.Administrator),
			entitlements: [],
			authorizing_integration_owners: { 0: GUILD },
			context: 0,
			attachment_size_limit: 10_000_000,
		});
		return {
			/** The first answer: `{ type, data }`. */
			first: async () => (await this.call((c) => c.path === `/interactions/${id}/${token}/callback`, 'the first answer')).body,
			/** A later edit of it. */
			edit: async () => (await this.call((c) => c.method === 'PATCH' && c.path === `/webhooks/${APP}/${token}/messages/@original`, 'an edit')).body,
		};
	}

	slash(who: typeof bot, name: string, options: Json[] = [], resolved: Json = {}) {
		const [command = '', ...sub] = name.split(' ');
		const nested = sub.reduceRight((inner, word, index) => [{ name: word, type: index === sub.length - 1 ? 1 : 2, options: inner }], options);
		return this.interact(who, 2, { id: snowflake(), name: command, type: 1, options: nested, resolved });
	}

	click(who: typeof bot, customId: string, message: Json, values?: string[], resolved?: Json, componentType = values ? 3 : 2) {
		return this.interact(who, 3, { custom_id: customId, component_type: componentType, id: 1, values, resolved }, message);
	}

	submit(who: typeof bot, customId: string, fields: Record<string, string>, message?: Json) {
		const components = Object.entries(fields).map(([id, value], index) => ({
			type: 18,
			id: index * 2 + 1,
			component: { type: 4, id: index * 2 + 2, custom_id: id, value },
		}));
		return this.interact(who, 5, { custom_id: customId, components }, message);
	}

	/** Stores a message as Discord would, with ids on its components. */
	message(channelId: string, author: typeof bot, body: Json): Json {
		let next = 1;
		const numbered = (component: Json): Json => ({
			id: next++,
			...component,
			...(component.components && { components: component.components.map(numbered) }),
			...(component.accessory && { accessory: numbered(component.accessory) }),
		});
		const message = {
			id: snowflake(),
			channel_id: channelId,
			author,
			content: body.content ?? '',
			timestamp: new Date().toISOString(),
			edited_timestamp: null,
			tts: false,
			mention_everyone: false,
			mentions: [],
			mention_roles: [],
			attachments: body.attachments ?? [],
			embeds: [],
			pinned: false,
			type: 0,
			flags: Number(body.flags ?? 0),
			components: (body.components ?? []).map(numbered),
			message_reference: body.message_reference,
		};
		this.messages.set(message.id, message);
		return message;
	}

	private async rest(request: Request): Promise<Response> {
		const path = decodeURIComponent(new URL(request.url).pathname.replace('/api/v10', ''));
		const { method } = request;
		const body = request.headers.get('content-type')?.startsWith('multipart')
			? JSON.parse(String((await request.formData()).get('payload_json') ?? '{}'))
			: method === 'GET'
				? null
				: await request.json().catch(() => null);
		const call = { method, path, body };
		const json = (value: Json, status = 200) => Response.json(value, { status });
		const none = () => new Response(null, { status: 204 });

		for (const [start, code] of this.fail) {
			if (!`${method} ${path}`.startsWith(start)) continue;
			this.fail.delete(start);
			return json({ code, message: 'Refused by the test' }, 403);
		}
		if (path === '/gateway/bot') {
			const limits = { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 };
			return json({ url: `ws://127.0.0.1:${this.server.port}`, shards: 1, session_start_limit: limits });
		}

		const [, root, id = '', kind, key = ''] = path.split('/');

		if (root === 'applications' && (kind === 'commands' || kind === 'emojis')) {
			const store = kind === 'commands' ? this.commands : this.emojis;
			this.calls.push(call);
			if (method === 'DELETE') return store.delete(key) ? none() : json({ code: 10000, message: 'Unknown' }, 404);
			if (method === 'GET') return json(kind === 'emojis' ? { items: [...store.values()] } : [...store.values()]);
			const { image: _, ...rest } = body;
			// what Discord fills in by itself
			const defaults =
				kind === 'commands'
					? { type: 1, default_member_permissions: null, nsfw: false, description: '', version: '1' }
					: { animated: false, available: true };
			const stored = trimmed({ ...defaults, ...store.get(key), ...rest, id: key || snowflake(), application_id: id });
			store.set(stored.id, stored);
			return json(stored, method === 'POST' ? 201 : 200);
		}

		if (root === 'users') {
			const found = MEMBERS.find((m) => m.user.id === id);
			return found ? json(found.user) : json({ code: 10013, message: 'Unknown User' }, 404);
		}
		if (root === 'guilds' && kind === 'members') {
			const found = memberOf(key);
			return found ? json(found) : json({ code: 10007, message: 'Unknown Member' }, 404);
		}

		if (root === 'channels' && kind === 'messages' && method === 'GET') {
			if (key) return this.messages.has(key) ? json(this.messages.get(key)) : json({ code: 10008, message: 'Unknown Message' }, 404);
			const before = new URL(request.url).searchParams.get('before');
			const all = [...this.messages.values()].filter((m) => m.channel_id === id && (!before || BigInt(m.id) < BigInt(before)));
			return json(all.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1)).slice(0, 100));
		}

		this.calls.push(call);

		if (root === 'channels' && kind === 'messages') {
			if (method === 'POST' && !key) return json(this.message(id, bot, body));
			if (method === 'PATCH') return json({ ...this.messages.get(key), ...body });
			return none();
		}
		if (root === 'interactions') {
			const shown = [4, 7].includes(body.type) ? this.message(CHANNEL, bot, body.data) : undefined;
			this.originals.set(kind ?? '', shown);
			return path.endsWith('callback') && new URL(request.url).searchParams.get('with_response') === 'true'
				? json({ interaction: { id, type: 2 }, resource: { type: body.type, message: shown } })
				: none();
		}
		if (root === 'webhooks') {
			if (method === 'GET') return json(this.originals.get(kind ?? ''));
			return json(this.message(CHANNEL, bot, body));
		}
		return json({ code: 0, message: `The fake has no ${method} ${path}` }, 404);
	}

	/** The message behind each interaction's `@original`. */
	private readonly originals = new Map<string, Json>();
}

/** Discord's answers leave out empty options and `required: false`. */
function trimmed(command: Json): Json {
	const { options, required, ...rest } = command;
	return { ...rest, ...(options?.length && { options: options.map(trimmed) }), ...(required && { required }) };
}

/** Every text in a message or a component, joined: easy to look for something in. */
export function textOf(value: Json): string {
	if (!value || typeof value !== 'object') return '';
	if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('\n');
	const own = typeof value.content === 'string' ? value.content : '';
	return [own, textOf(value.components), textOf(value.accessory)].filter(Boolean).join('\n');
}

/** Every button and menu in a message. */
export function controlsOf(value: Json): Json[] {
	if (!value || typeof value !== 'object') return [];
	if (Array.isArray(value)) return value.flatMap(controlsOf);
	return [...(value.custom_id || value.url ? [value] : []), ...controlsOf(value.components), ...controlsOf(value.accessory)];
}
