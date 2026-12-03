import type { ContextMenuDefinition, ContextMenuType } from '@vante/core';
import { ApplicationCommandType, ApplicationIntegrationType, ContextMenuCommandBuilder, InteractionContextType } from 'discord.js';

export const CONTEXT_TYPE = {
	user: ApplicationCommandType.User,
	message: ApplicationCommandType.Message,
} as const satisfies Record<ContextMenuType, ApplicationCommandType>;

/** Discord takes no description and no options for these: the name, at most 32 characters, is all a user sees. */
export function toContextMenuCommand(context: ContextMenuDefinition) {
	return new ContextMenuCommandBuilder()
		.setName(context.name)
		.setType(CONTEXT_TYPE[context.type])
		.setContexts(InteractionContextType.Guild)
		.setIntegrationTypes(ApplicationIntegrationType.GuildInstall);
}

/** `report-message` is "Report Message". */
export function titleCase(slug: string) {
	return slug
		.split(/[-_\s]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

/** Names are unique per type: a user menu and a message menu may both be called "Report". */
export function contextKey(type: ContextMenuType, name: string) {
	return `${type}:${name}`;
}
