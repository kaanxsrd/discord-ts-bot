import { CONTEXT_TYPE, toContextMenuCommand, toSlashCommands } from '@vante/builders';
import { type APIApplicationCommand, ApplicationCommandType, type Client, Routes } from 'discord.js';
import type { CommandDefinition, ContextMenuDefinition } from '../types.ts';

type CommandBody = ReturnType<ReturnType<typeof toSlashCommands>[number]['toJSON']> | ReturnType<ReturnType<typeof toContextMenuCommand>['toJSON']>;

/** Every command as Discord's JSON, keyed by type and name, since a user menu and a message menu may share a name. */
export function commandBodies(commands: readonly CommandDefinition[], contexts: readonly ContextMenuDefinition[]) {
	const bodies = new Map<string, CommandBody>();
	for (const command of toSlashCommands(commands)) bodies.set(`${ApplicationCommandType.ChatInput}:${command.name}`, command.toJSON());
	for (const context of contexts) bodies.set(`${CONTEXT_TYPE[context.type]}:${context.name}`, toContextMenuCommand(context).toJSON());
	return bodies;
}

/** Without what Discord leaves out or fills in: `false`, `null`, and empty texts and lists. */
function withoutDefaults(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutDefaults);
	if (!value || typeof value !== 'object') return value;
	return Object.fromEntries(
		Object.entries(value)
			.map(([key, inner]) => [key, withoutDefaults(inner)] as const)
			.filter(([, inner]) => inner === 0 || (inner && (typeof inner !== 'object' || Object.keys(inner).length > 0))),
	);
}

/**
 * Whether Discord already has this command. discord.js's `command.equals()` says
 * no for every slash command, since the builder's `nsfw` is undefined where
 * Discord's is `false`.
 */
function isSame(body: CommandBody, remote: APIApplicationCommand) {
	const { name, type, description, options, contexts, integration_types, default_member_permissions, nsfw } = remote;
	return Bun.deepEquals(
		withoutDefaults(body),
		withoutDefaults({ name, type, description, options, contexts, integration_types, default_member_permissions, nsfw }),
	);
}

/**
 * Compares the commands defined here with what Discord has, and sends only the
 * differences. Overwriting all of them on every start would also work, but
 * registers everything again each time and uses up Discord's daily limit.
 */
export async function syncSlashCommands(client: Client<true>, commands: readonly CommandDefinition[], contexts: readonly ContextMenuDefinition[]) {
	const local = commandBodies(commands, contexts);
	const registered = (await client.rest.get(Routes.applicationCommands(client.application.id))) as APIApplicationCommand[];
	const remote = new Map(registered.map((command) => [`${command.type}:${command.name}`, command]));

	const toCreate = [...local].filter(([key]) => !remote.has(key)).map(([, body]) => body);
	const toDelete = [...remote].filter(([key]) => !local.has(key)).map(([, command]) => command.id);
	const toEdit = [...local].flatMap(([key, body]) => {
		const existing = remote.get(key);
		return existing && !isSame(body, existing) ? [{ id: existing.id, body }] : [];
	});

	// a bot with no commands at all is usually the wrong token or folder, not a wish to delete them
	if (!local.size && toDelete.length && process.env.SYNC_ALLOW_WIPE !== '1') {
		throw new Error(`Not deleting ${toDelete.length} registered command(s): this app defines none. Set SYNC_ALLOW_WIPE=1 if you mean it.`);
	}

	const manager = client.application.commands;
	await Promise.all([
		...toCreate.map((body) => manager.create(body)),
		...toDelete.map((id) => manager.delete(id)),
		...toEdit.map(({ id, body }) => manager.edit(id, body)),
	]);

	return { created: toCreate.length, edited: toEdit.length, deleted: toDelete.length };
}
