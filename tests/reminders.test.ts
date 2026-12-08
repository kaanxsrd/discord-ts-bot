/** `@plugin/reminders`, its commands and its button. Delete this with them. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { reminders } from '@plugin/reminders';
import { db, schema } from '@repo/db';
import type { Bot } from '@vante/core';
import { eq, sql } from 'drizzle-orm';
import { messageFrom, skipCooldowns, startBot } from './support/bot.ts';
import { alice, bob, CHANNEL, controlsOf, FakeDiscord, GUILD, type Json, textOf } from './support/discord.ts';

const discord = new FakeDiscord();
let bot: Bot;
beforeAll(async () => {
	bot = await startBot(discord, { name: 'reminders', plugins: [reminders()] });
});
afterAll(async () => {
	await bot.stop();
	await discord.stop();
});
beforeEach(() => skipCooldowns(bot));

test('the files in remind/ are subcommands', () => {
	const remind = [...discord.commands.values()].find((c) => c.name === 'remind');
	expect(remind).toMatchObject({
		description: 'Reminders that reach you even if the bot restarts',
		contexts: [0],
		options: [
			{
				name: 'add',
				type: 1,
				options: [
					{ name: 'in', required: true },
					{ name: 'text', max_length: 1000 },
				],
			},
			{ name: 'list', type: 1 },
		],
	});
	// its `page` is only for its own buttons
	expect(remind.options[1].options).toBeUndefined();
});

test('the group alone, by prefix, lists', async () => {
	expect(textOf(await discord.reply(discord.say(alice, '!remind')))).toContain('You have no reminders here');
});

test('a reminder is stored with its job, survives, and reaches its owner once', async () => {
	const said = discord.say(alice, '!remind add 2h take the "good" pizza\nout of the oven');
	const confirmation = await discord.reply(said);
	expect(textOf(confirmation)).toContain('I’ll remind you here');
	const [reminder] = await bot.reminders.list(GUILD, alice.id);
	expect(reminder?.text).toBe('take the "good" pizza\nout of the oven');
	expect(Math.round(((reminder?.remindAt.getTime() ?? 0) - Date.now()) / 60_000)).toBe(120);

	// two hours later; the first attempt fails, and is tried again. The worker sleeps until a job is
	// due or it's notified, so this notifies it, as enqueueing does
	const due = () =>
		db.execute(sql`
			with due as (
				update gw_jobs set run_at = now() - interval '1 second'
				where type = 'reminders.reminder.deliver' and status = 'pending' returning type
			)
			select pg_notify('gw_jobs', type) from due`);
	discord.fail.set(`POST /channels/${CHANNEL}/messages`, 40062);
	await due();
	while (discord.fail.size) await Bun.sleep(10);
	await Bun.sleep(100);
	await due();

	const { body } = await discord.call((c) => c.path === `/channels/${CHANNEL}/messages` && textOf(c.body).includes('you asked me to remind you'));
	expect(textOf(body)).toContain('take the "good" pizza\nout of the oven');
	expect(body.allowed_mentions).toEqual({ users: [alice.id] });
	for (let i = 0; i < 100 && (await bot.reminders.list(GUILD, alice.id)).length; i++) await Bun.sleep(10);
	expect(await bot.reminders.list(GUILD, alice.id)).toEqual([]);
});

test('a reminder for a channel that’s gone is dropped, not retried', async () => {
	const reminder = await bot.reminders.create({ guildId: GUILD, channelId: CHANNEL, userId: bob.id, text: 'x', remindAt: new Date() });
	discord.fail.set(`POST /channels/${CHANNEL}/messages`, 50001);
	const job = async () => (await bot.gw.jobs.list({ type: 'reminders.reminder.deliver' })).find((j) => (j.payload as Json).id === reminder.id);
	for (let i = 0; i < 400 && (await job())?.status !== 'completed'; i++) await Bun.sleep(10);
	expect(await job()).toMatchObject({ status: 'completed', attempts: 1 });
	expect(await bot.reminders.list(GUILD, bob.id)).toEqual([]);
});

test('reminders: pages, and only the owner can cancel', async () => {
	for (let n = 1; n <= 7; n++) {
		await bot.reminders.create({
			guildId: GUILD,
			channelId: CHANNEL,
			userId: bob.id,
			text: `number ${n}`,
			remindAt: new Date(Date.now() + n * 3_600_000),
		});
	}
	const { data } = await discord.slash(bob, 'remind list').first();
	expect(textOf(data)).toContain('number 5');
	expect(textOf(data)).not.toContain('number 6');

	const message = messageFrom(discord, { data });
	const next = controlsOf(data).find((c) => c.custom_id.endsWith('remind list:page=2:') && c.emoji?.name === 'Next');
	const second = await discord.click(bob, next.custom_id, message).first();
	expect(second.type).toBe(7);
	expect(textOf(second.data)).toContain('number 7');

	const cancel = controlsOf(data).find((c) => c.custom_id.startsWith('reminder:cancel:')).custom_id;
	expect(textOf((await discord.click(alice, cancel, message).first()).data)).toContain('isn’t yours');
	expect(textOf((await discord.click(bob, cancel, message).first()).data)).toContain('Reminder cancelled');
	const id = cancel.split(':')[2];
	expect((await bot.reminders.list(GUILD, bob.id)).map((r) => r.text)).not.toContain('number 1');
	expect((await bot.gw.jobs.list({ type: 'reminders.reminder.deliver' })).find((j) => (j.payload as Json).id === id)?.status).toBe('cancelled');
	await db.delete(schema.reminders).where(eq(schema.reminders.userId, bob.id));
});
