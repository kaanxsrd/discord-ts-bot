import type { Bot } from '@vante/core';
import { {{pascal}}Manager } from './{{kebab}}.ts';

/** Gives every file that has a `Bot` a typed `bot.{{camel}}`. */
declare module '@vante/core' {
	interface Bot {
		readonly {{camel}}: {{pascal}}Manager;
	}
}

/** List it under `plugins` in an app's `main.ts`. */
export function {{camel}}() {
	return (bot: Bot) => void Object.assign(bot, { {{camel}}: new {{pascal}}Manager(bot) });
}

export { {{pascal}}Manager } from './{{kebab}}.ts';
