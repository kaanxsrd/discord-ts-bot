import { db, gw, schema } from '@repo/db';
import { type Bot, Container, componentEmoji, relativeTimestamp } from '@vante/core';
import { ButtonBuilder, ButtonStyle, DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { and, asc, count, eq } from 'drizzle-orm';

const { reminders } = schema;

const MAX_PER_USER = 25;
export class TooManyReminders extends Error {
	constructor(readonly max = MAX_PER_USER) {
		super(`A member can have ${max} reminders in a server`);
	}
}

/** Discord's answers that trying again won't change: the channel is gone, or the bot can't write in it. */
const PERMANENT: unknown[] = [RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions];

const keyOf = (id: string) => `reminder:${id}`;

export interface NewReminder {
	guildId: string;
	channelId: string;
	userId: string;
	text: string;
	remindAt: Date;
}

/**
 * The example of a plugin: a manager that uses the database, a job and the
 * client, and is the same for every command that needs it.
 *
 * Each reminder is a row and a job, stored together. The job waits in Postgres,
 * so a reminder due while the bot was down is sent when it's back, and a failed
 * one is tried again.
 */
export class ReminderManager {
	private readonly deliver;

	constructor(private readonly bot: Bot) {
		// with the bot's name: bots share the job table, and one shouldn't deliver another's reminders
		this.deliver = gw.jobs.define(`${bot.name}.reminder.deliver`, { run: ({ id }: { id: string }) => this.send(id) });
	}

	/** Throws `TooManyReminders` when the member has too many. */
	async create(input: NewReminder) {
		return db.transaction(async (tx) => {
			const [existing] = await tx
				.select({ total: count() })
				.from(reminders)
				.where(and(eq(reminders.guildId, input.guildId), eq(reminders.userId, input.userId)));
			if ((existing?.total ?? 0) >= MAX_PER_USER) throw new TooManyReminders();

			const [reminder] = await tx.insert(reminders).values(input).returning();
			if (!reminder) throw new Error('Reminder not stored');
			await this.deliver.enqueue({ id: reminder.id }, { runAt: reminder.remindAt, dedupeKey: keyOf(reminder.id), tx });
			return reminder;
		});
	}

	list(guildId: string, userId: string) {
		return db
			.select()
			.from(reminders)
			.where(and(eq(reminders.guildId, guildId), eq(reminders.userId, userId)))
			.orderBy(asc(reminders.remindAt));
	}

	/** Only the member who set it can cancel it. Returns whether there was one. */
	async cancel(id: string, userId: string): Promise<boolean> {
		return db.transaction(async (tx) => {
			const deleted = await tx
				.delete(reminders)
				.where(and(eq(reminders.id, id), eq(reminders.userId, userId)))
				.returning({ id: reminders.id });
			if (!deleted.length) return false;
			await this.deliver.cancel({ dedupeKey: keyOf(id), tx });
			return true;
		});
	}

	private async send(id: string) {
		const [reminder] = await db.select().from(reminders).where(eq(reminders.id, id));
		if (!reminder) return;

		try {
			const channel = await this.bot.channels.fetch(reminder.channelId);
			if (channel?.isSendable()) {
				const container = new Container()
					.addText(`${this.bot.appEmojis.clock} <@${reminder.userId}>, you asked me to remind you:\n>>> ${reminder.text}`)
					.addSubtext(`Set ${relativeTimestamp(reminder.createdAt)}`);
				// containers don't ping by default; this one is for its owner
				await channel.send({ ...container.toMessage(), allowedMentions: { users: [reminder.userId] } });
			}
		} catch (error) {
			if (!(error instanceof DiscordAPIError) || !PERMANENT.includes(error.code)) throw error;
			this.bot.log.warn(`reminder ${id} dropped: ${error.message}`);
		}

		await db.delete(reminders).where(eq(reminders.id, id));
	}

	/** Handled by `app/components/reminder/cancel.ts`. */
	cancelButton(id: string) {
		return new ButtonBuilder()
			.setCustomId(`reminder:cancel:${id}`)
			.setLabel('Cancel')
			.setEmoji(componentEmoji('close'))
			.setStyle(ButtonStyle.Secondary);
	}
}
