import { reminders } from '@plugin/reminders';
import { parseEnv, z } from '@repo/env';
import { Bot, presenceFromEnv } from '@vante/core';
import { GatewayIntentBits } from 'discord.js';

const env = parseEnv({
	BOT_TOKEN: z.string(),
	ROOT_USER_IDS: z.string().default(''),
});

await new Bot({
	name: 'bot',
	token: env.BOT_TOKEN,
	root: import.meta.dir,
	plugins: [
		reminders(),
		// `bunx groundwork make plugin <name>` adds new ones here
	],
	presence: presenceFromEnv(),
	rootUserIds: env.ROOT_USER_IDS.split(',').map((id) => id.trim()),
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		// these two also have to be turned on in the Developer Portal
		GatewayIntentBits.GuildMembers, // the join and leave log
		GatewayIntentBits.MessageContent, // prefix commands
	],
}).start();
