import type { Bot } from '../client.ts';
import type { EventDefinition } from '../types.ts';

/**
 * Registers `app/events/`. The listener is a wrapper that builds the context and
 * catches errors, and it's kept here because removing a listener needs that same
 * function again.
 */
export class EventBinder {
	private readonly bound: { name: string; listener: (...args: never[]) => void }[] = [];

	constructor(private readonly bot: Bot) {}

	bind(event: EventDefinition) {
		const listener = async (...args: never[]) => {
			try {
				const ctx = await this.bot.createContext.events({ bot: this.bot });
				await event.execute(this.bot, ...(args as never), ctx as never);
			} catch (error) {
				this.bot.log.error(`event '${event.name}' failed`, error);
			}
		};

		this.bound.push({ name: event.name, listener });
		this.bot[event.once ? 'once' : 'on'](event.name, listener as never);
	}

	destroy() {
		for (const { name, listener } of this.bound) this.bot.removeListener(name as never, listener as never);
		this.bound.length = 0;
	}
}
