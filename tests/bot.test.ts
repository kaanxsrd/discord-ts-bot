/** The whole bot in `apps/bot`, connected to a fake Discord and a real database. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import type { Bot } from '@vante/core';
import { Logger } from '@vante/logs';
import { messageFrom, openPanel, skipCooldowns, startBot } from './support/bot.ts';
import { admin, alice, bob, CHANNEL, controlsOf, FakeDiscord, GUILD, LOG_CHANNEL, snowflake, textOf } from './support/discord.ts';

const discord = new FakeDiscord();
const errors: string[] = [];
Logger.addSink(({ level, message, extra }) => void (level === 'error' && errors.push(`${message} ${extra ?? ''}`)));

let bot: Bot;
beforeAll(async () => {
	bot = await startBot(discord, { name: 'test' });
});
afterAll(async () => {
	await bot.stop();
	await discord.stop();
});
beforeEach(async () => {
	discord.calls.length = 0;
	errors.length = 0;
	skipCooldowns(bot);
	await bot.settings.reset(GUILD);
});

test('registers its commands and emojis, and a second start changes nothing', async () => {
	const byName = new Map([...discord.commands.values()].map((c) => [c.name, c]));
	expect([...byName.keys()].sort()).toEqual(expect.arrayContaining(['Avatar', 'Report Message', 'help', 'ping', 'purge', 'settings']));
	expect(byName.get('purge')?.default_member_permissions).toBe('8192');
	expect(bot.appEmojis.approve).toMatch(/^<:Approve:\d+>$/);
	expect(discord.emojis.size).toBe(24);

	// one added by hand in the Developer Portal stays
	discord.emojis.set('1', { id: '1', name: 'Handmade', animated: false });
	discord.calls.length = 0;
	const again = await startBot(discord, { name: 'again' });
	await again.stop();
	expect(discord.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	expect(discord.emojis.has('1')).toBe(true);

	// something else changed a command, and a third start puts it back
	const ping = byName.get('ping');
	discord.commands.set(ping.id, { ...ping, description: 'Old text' });
	discord.calls.length = 0;
	const third = await startBot(discord, { name: 'third' });
	await third.stop();
	expect(discord.calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.body.name}`)).toEqual(['PATCH ping']);
	expect(errors).toEqual([]);
});

test('a command answers the same way as slash and by prefix, and by mention', async () => {
	const slash = discord.slash(alice, 'ping');
	expect(await slash.first()).toMatchObject({ type: 5 });
	expect(textOf(await slash.edit())).toContain('Pong!');

	for (const message of ['!ping', '<@100000000000000005> ping']) {
		skipCooldowns(bot);
		expect(textOf(await discord.reply(discord.say(alice, message)))).toContain('Pong!');
	}
});

test('a replay button runs the command again, for its owner only', async () => {
	const slash = discord.slash(alice, 'ping');
	const answer = await slash.edit();
	const [again] = controlsOf(answer);
	const message = messageFrom(discord, answer);

	const other = await discord.click(bob, again.custom_id, message).first();
	expect(other.data.flags & 64).toBe(64);
	expect(textOf(other.data)).toContain('Only the person who ran the command');

	// its cooldown holds for the button too
	expect(textOf((await discord.click(alice, again.custom_id, message).first()).data)).toContain('Slow down');
	skipCooldowns(bot);
	const replayed = discord.click(alice, again.custom_id, message);
	expect(await replayed.first()).toMatchObject({ type: 6 }); // updates the panel it's on
	expect(textOf(await replayed.edit())).toContain('Pong!');
});

test('wrong usage says what’s wrong', async () => {
	expect(textOf(await discord.reply(discord.say(admin, '!purge')))).toContain('`amount` is missing.\nUsage: `!purge <amount> [user]`');
	expect(textOf(await discord.reply(discord.say(admin, '!purge lots')))).toContain('`amount` isn’t valid');
	expect(textOf(await discord.reply(discord.say(admin, '!purge 1000')))).toContain('`amount` isn’t valid');
	// a typo doesn't start the cooldown
	expect(textOf(await discord.reply(discord.say(admin, '!purge 1')))).toContain('Delete messages?');
});

test('permissions and rootOnly are checked in middleware', async () => {
	const purge = discord.slash(alice, 'purge', [{ name: 'amount', type: 4, value: 5 }]);
	const { data } = await purge.first();
	expect([textOf(data), data.flags & 64]).toEqual([expect.stringContaining('You need these permissions: ManageMessages'), 64]);

	expect(textOf(await discord.reply(discord.say(alice, '!eval 1 + 1')))).toContain('Only the bot’s developers');
	expect((await discord.reply(discord.say(admin, '!eval "a" + `b`'))).content).toBe('```js\nab\n```');
	expect((await discord.reply(discord.say(admin, '!eval bot.token'))).content).toBe('```js\n[redacted]\n```');
	expect((await discord.reply(discord.say(admin, '!eval const n = await Promise.resolve(2);\nreturn n * 2'))).content).toBe('```js\n4\n```');
});

test('settings: the panel saves the log channel and the prefix, and the audit log has both', async () => {
	const { data, message: panel } = await openPanel(bot, discord, () => discord.slash(admin, 'settings'));
	expect(textOf(data)).toContain('**Prefix:** `!`');

	const other = discord.click(alice, 'settings:prefix', panel);
	expect(textOf((await other.first()).data)).toContain('Only the person who ran the command');

	const channels = { channels: { [LOG_CHANNEL]: { id: LOG_CHANNEL, type: 0, name: 'logs', permissions: '0' } } };
	const chosen = await discord.click(admin, 'settings:log-channel', panel, [LOG_CHANNEL], channels, 8).first();
	expect(chosen.type).toBe(7);
	expect((await bot.settings.get(GUILD)).logChannelId).toBe(LOG_CHANNEL);

	const modal = await discord.click(admin, 'settings:prefix', panel).first();
	expect(modal).toMatchObject({ type: 9, data: { custom_id: 'prefix', components: [{ component: { custom_id: 'prefix', value: '!' } }] } });
	expect(textOf((await discord.submit(admin, 'prefix', { prefix: 'a b' }, panel).first()).data)).toContain('without spaces');
	expect(textOf((await discord.submit(admin, 'prefix', { prefix: '?' }, panel).first()).data)).toContain('**Prefix:** `?`');

	expect(textOf(await discord.reply(discord.say(alice, '?ping')))).toContain('Pong!');
	const page = await bot.gw.audit.query({ entity: { type: 'settings', id: `guild:${GUILD}` }, limit: 2 });
	expect(page.entries.map((entry) => [entry.actor.id, Object.keys(entry.changes ?? {})])).toEqual([
		[admin.id, ['prefix']],
		[admin.id, ['logChannelId']],
	]);
});

test('settings: a reset asks first', async () => {
	await bot.settings.patch(GUILD, { prefix: '?' });
	const { message: question } = await openPanel(bot, discord, () => discord.slash(admin, 'settings', [{ name: 'reset', type: 5, value: true }]));
	const yes = discord.click(admin, 'confirm:yes', question);
	expect(await yes.first()).toMatchObject({ type: 6 });
	expect(textOf(await yes.edit())).toContain('back to their defaults');
	expect((await bot.settings.get(GUILD)).prefix).toBe('!');
});

test('purge deletes what was there before the command, and is audited', async () => {
	discord.messages.clear();
	const old = [discord.say(alice, 'one'), discord.say(bob, 'two'), discord.say(alice, 'three')];
	const options = [
		{ name: 'amount', type: 4, value: 2 },
		{ name: 'user', type: 6, value: alice.id },
	];
	const { message: question } = await openPanel(bot, discord, () => discord.slash(admin, 'purge', options, { users: { [alice.id]: alice } }));
	const yes = discord.click(admin, 'confirm:yes', question);
	const { body } = await discord.call((c) => c.path.endsWith('bulk-delete'));
	expect(body.messages.sort()).toEqual([old[0], old[2]].sort());
	expect(textOf(await yes.edit())).toContain('Deleted 2 messages');
	const [entry] = (await bot.gw.audit.query({ action: 'messages.purge', limit: 1 })).entries;
	expect(entry).toMatchObject({ actor: { id: admin.id }, entity: { id: CHANNEL }, metadata: { deleted: 2, from: alice.id } });
});

test('a reported message reaches the log channel', async () => {
	const id = discord.say(bob, 'something ```rude```');
	const data = { id: snowflake(), name: 'Report Message', type: 3, target_id: id, resolved: { messages: { [id]: discord.messages.get(id) } } };
	expect(textOf((await discord.interact(alice, 2, data).first()).data)).toContain('hasn’t chosen a log channel');

	// a context menu has a cooldown like any command
	await bot.settings.patch(GUILD, { logChannelId: LOG_CHANNEL });
	expect(textOf((await discord.interact(alice, 2, data).first()).data)).toContain('Slow down');
	skipCooldowns(bot);

	const modal = await discord.interact(alice, 2, data).first();
	expect(modal).toMatchObject({ type: 9, data: { custom_id: `report:${CHANNEL}:${id}`, title: 'Report a message' } });
	const submitted = discord.submit(alice, modal.data.custom_id, { reason: 'It’s rude' });
	const { body } = await discord.call((c) => c.path === `/channels/${LOG_CHANNEL}/messages`);
	expect(textOf(body)).toContain('It’s rude');
	expect(textOf(body)).toContain(`bob (${bob.id})`);
	expect(textOf(body)).not.toContain('```rude```');
	expect(textOf((await submitted.first()).data)).toContain('the moderators will see it');
});

test('joins and leaves are logged', async () => {
	await bot.settings.patch(GUILD, { logChannelId: LOG_CHANNEL });
	const carol = { id: snowflake(), username: 'carol', discriminator: '0', avatar: null, global_name: null };
	discord.emit('GUILD_MEMBER_ADD', {
		guild_id: GUILD,
		user: carol,
		roles: [],
		joined_at: new Date().toISOString(),
		deaf: false,
		mute: false,
		flags: 0,
	});
	const { body } = await discord.call((c) => c.path === `/channels/${LOG_CHANNEL}/messages`);
	expect(textOf(body)).toContain('Member joined');
	expect(textOf(body)).toContain(`carol (${carol.id})`);

	// someone who joined before the bot started, so it never saw them
	const dave = { ...carol, id: snowflake(), username: 'dave' };
	discord.emit('GUILD_MEMBER_REMOVE', { guild_id: GUILD, user: dave });
	const left = await discord.call((c) => c.path === `/channels/${LOG_CHANNEL}/messages`);
	expect(textOf(left.body)).toContain('Member left');
	expect(textOf(left.body)).toContain(`dave (${dave.id})`);
});

test('help explains a command, and completes its name', async () => {
	const { data } = await discord.slash(alice, 'help').first();
	expect(textOf(data)).toContain('`ping`');
	expect(textOf(data)).not.toContain('`purge`'); // alice can't use it
	expect(textOf(data)).not.toContain('`eval`');
	const [menu] = controlsOf(data);
	const explained = await discord.click(alice, menu.custom_id, messageFrom(discord, { data }), ['ping']).first();
	expect(textOf(explained.data)).toContain('`!ping`');

	const typing = discord.interact(alice, 4, {
		id: snowflake(),
		name: 'help',
		type: 1,
		options: [{ name: 'command', type: 3, value: 'PI', focused: true }],
	});
	expect((await typing.first()).data.choices).toEqual([{ name: 'ping', value: 'ping' }]);
});

test('a click nobody handles gets an answer before Discord gives up', async () => {
	const answer = await discord.click(alice, 'left:over', messageFrom(discord, { components: [] })).first();
	expect(textOf(answer.data)).toContain('This panel expired');
});

test('a database that’s down costs a message, not the process', async () => {
	const { get } = bot.settings;
	Object.assign(bot.settings, { get: () => Promise.reject(new Error('connection lost')) });
	discord.say(alice, '!ping');
	for (let i = 0; i < 100 && !errors.length; i++) await Bun.sleep(10);
	Object.assign(bot.settings, { get });
	expect(errors).toEqual([expect.stringContaining('connection lost')]);
	expect(textOf(await discord.reply(discord.say(alice, '!ping')))).toContain('Pong!');
});
