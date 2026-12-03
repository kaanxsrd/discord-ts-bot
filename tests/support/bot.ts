import { Bot, type BotOptions } from '@vante/core';
import { Logger } from '@vante/logs';
import { Events, GatewayIntentBits } from 'discord.js';
import { admin, CHANNEL, type FakeDiscord, type Json } from './discord.ts';

/** Starts the app in `apps/bot` on a fake Discord, and waits until it has registered everything. */
export async function startBot(discord: FakeDiscord, options: Pick<BotOptions, 'name' | 'plugins'>) {
	const bot = new Bot({
		token: 'secret-bot-token',
		root: `${import.meta.dir}/../../apps/bot/src`,
		rootUserIds: [admin.id],
		rest: discord.options,
		intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
		...options,
	});
	const ready = new Promise<void>((resolve) => {
		const stop = Logger.addSink(({ scope, level, message }) => {
			if (scope !== options.name || level !== 'success' || !message.startsWith('ready as')) return;
			stop();
			resolve();
		});
	});
	await bot.start();
	await ready;
	return bot;
}

/** Tests run commands faster than a person would. */
export function skipCooldowns(bot: Bot) {
	// @ts-expect-error: private
	bot.router.cooldowns.clear();
}

/** Runs a command that opens a `panel()`, and waits until the panel listens for clicks. */
export async function openPanel(bot: Bot, discord: FakeDiscord, run: () => { first(): Promise<Json> }) {
	const before = bot.listenerCount(Events.InteractionCreate);
	const answer = await run().first();
	while (bot.listenerCount(Events.InteractionCreate) === before) await Bun.sleep(1);
	return { ...answer, message: [...discord.messages.values()].at(-1) };
}

/** The message an answer made, to click on. */
export const messageFrom = (discord: FakeDiscord, answer: Json) => discord.message(CHANNEL, { ...admin, bot: true }, answer.data ?? answer);
