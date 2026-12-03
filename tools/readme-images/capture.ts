/**
 * Runs the bot on the tests' fake Discord, uses it, and returns the messages it
 * really sent. Needs a database (`createTempDatabase`) before either is called.
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

// biome-ignore lint/suspicious/noExplicitAny: Discord's message JSON
export type Json = any;

const root = resolve(import.meta.dir, '../..');

/** The example from the README, so the picture can't show something else. */
export async function exampleCommand() {
	const readme = await Bun.file(`${root}/README.md`).text();
	const code = /```ts\n\/\/ (apps\/bot\/src\/app\/(commands\/\S+))\n([\s\S]*?)```/.exec(readme);
	if (!code?.[2] || !code[3]) throw new Error('The README has no example command');
	return { path: code[2], code: code[3].trim() };
}

export async function capture() {
	const { Bot } = await import('@vante/core');
	const { reminders } = await import('@plugin/reminders');
	const { startBot, messageFrom, skipCooldowns } = await import('../../tests/support/bot.ts');
	const fake = await import('../../tests/support/discord.ts');
	const { admin, alice, bob, CHANNEL, FakeDiscord, GUILD, LOG_CHANNEL, controlsOf, snowflake, textOf } = fake;

	const discord = new FakeDiscord();
	const bot = await startBot(discord, { name: 'readme', plugins: [reminders()] });
	const shots: Record<string, Json> = {};

	shots.help = (await discord.slash(admin, 'help').first()).data;

	await bot.settings.patch(GUILD, { logChannelId: LOG_CHANNEL });
	shots.settings = (await discord.slash(admin, 'settings').first()).data;

	shots.purge = (await discord.slash(admin, 'purge', [{ name: 'amount', type: 4, value: 20 }]).first()).data;

	skipCooldowns(bot);
	await discord.reply(discord.say(alice, '!remind add 1h30m Take the pizza out of the oven'));
	const later: [string, number][] = [
		['Send Bob the photos from Saturday', 26],
		['Renew the domain', 24 * 3 + 1],
		['Movie night: vote for a film', 24 * 5 + 2],
		['Water the plants', 24 * 6],
		['Book the train', 24 * 9],
	];
	for (const [text, hours] of later) {
		const remindAt = new Date(Date.now() + hours * 3_600_000 + 60_000);
		await bot.reminders.create({ guildId: GUILD, channelId: CHANNEL, userId: alice.id, text, remindAt });
	}
	shots.reminders = (await discord.slash(alice, 'remind list').first()).data;

	const rude = discord.say(bob, 'Free games!! Click my link before midnight: games.example');
	const target = {
		id: snowflake(),
		name: 'Report Message',
		type: 3,
		target_id: rude,
		resolved: { messages: { [rude]: discord.messages.get(rude) } },
	};
	const modal = await discord.interact(alice, 2, target).first();
	discord.submit(alice, modal.data.custom_id, { reason: 'Spam, it’s in every channel' });
	shots.report = (await discord.call((c) => c.path === `/channels/${LOG_CHANNEL}/messages`)).body;
	await bot.stop();

	// the README's example, in an app of its own
	const example = await exampleCommand();
	const app = `${import.meta.dir}/.example`;
	await mkdir(`${app}/app/${example.path}/..`, { recursive: true });
	await Bun.write(`${app}/app/${example.path}`, example.code);
	const dice = new Bot({ name: 'example', token: 'x', root: app, rest: discord.options });
	await dice.start();
	await Bun.sleep(500);
	const rolled = await discord.reply(discord.say(alice, '!dice 20'));
	const [again] = controlsOf(rolled);
	const second = await discord.click(alice, again.custom_id, messageFrom(discord, rolled)).first();
	if (!textOf(second.data).includes('You rolled')) throw new Error('The example button did not work');
	shots.dice = rolled;
	shots.diceSlash = (await discord.slash(bob, 'dice').first()).data;
	await dice.stop();
	await rm(app, { recursive: true });

	await discord.stop();
	return shots;
}

/** The log of `bun dev` while a file is saved, broken and fixed, from a copy of the app. */
export async function captureReload() {
	const example = await exampleCommand();
	const app = `${import.meta.dir}/.example`;
	await rm(app, { recursive: true, force: true });
	await cp(`${root}/apps/bot`, app, { recursive: true, filter: (path) => !path.includes('node_modules') });

	const child = Bun.spawn(['bun', `${import.meta.dir}/reload.ts`, `${app}/src`, example.path, example.code], {
		cwd: root,
		env: { ...process.env, NODE_ENV: 'development' },
		stdout: 'pipe',
		stderr: 'pipe',
	});
	// both streams in one, in the order they were written
	let log = '';
	const read = async (stream: ReadableStream<Uint8Array>) => {
		const decoder = new TextDecoder();
		for await (const chunk of stream) log += decoder.decode(chunk, { stream: true });
	};
	await Promise.all([read(child.stdout), read(child.stderr)]);
	if ((await child.exited) !== 0)
		throw new Error(`reload.ts failed:
${log}`);
	await rm(app, { recursive: true });

	// where this repo is on your disk is nobody's business
	const slashes = (path: string) => path.split(sep).join('/');
	return slashes(log).replaceAll(slashes(app), 'apps/bot').trim();
}
