import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Pending reminders (`@plugin/reminders`). A delivered or cancelled one is deleted. */
export const reminders = pgTable(
	'reminders',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		userId: text('user_id').notNull(),
		text: text('text').notNull(),
		remindAt: timestamp('remind_at', { withTimezone: true }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [index('reminders_guild_user_idx').on(t.guildId, t.userId, t.remindAt)],
);

export type Reminder = typeof reminders.$inferSelect;
