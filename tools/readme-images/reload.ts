/** Started by `capture.ts`: the bot in development, while someone edits its files. Its log is the picture. */
import { reminders } from '@plugin/reminders';
import { Bot } from '@vante/core';
import { GatewayIntentBits } from 'discord.js';
import { FakeDiscord } from '../../tests/support/discord.ts';

const [root = '', file = '', code = ''] = process.argv.slice(2);
const step = async (what: string, source: string) => {
	console.log(`\n\x1b[90m# ${what}\x1b[0m`);
	await Bun.write(`${root}/app/${file}`, source);
	await Bun.sleep(900);
};

const discord = new FakeDiscord();
const { Guilds, GuildMembers, GuildMessages, MessageContent } = GatewayIntentBits;
const intents = [Guilds, GuildMembers, GuildMessages, MessageContent];
await new Bot({ name: 'bot', token: 'x', root, plugins: [reminders()], rest: discord.options, intents }).start();
await Bun.sleep(1500);

const name = file.split('/').pop();
await step(`you save a new file, ${name}`, code);
await step('you save it again, with a typo', code.replace("getInteger('sides')", "getInteger('sides)"));
await step('you fix it', code);
process.exit(0);
