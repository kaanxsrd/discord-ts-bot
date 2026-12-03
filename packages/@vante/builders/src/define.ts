import type {
	CommandDefinition,
	ComponentDefinition,
	ComponentKind,
	ContextMenuDefinition,
	ContextMenuType,
	CronDefinition,
	EventDefinition,
	ModalDefinition,
	ModalField,
} from '@vante/core';
import type { ClientEvents } from 'discord.js';

/*
 * These return what they're given. They exist so each file in `app/` gets its
 * handler's parameters typed. Names and ids come from the file path, so they're
 * optional here; pass one only to override the path.
 *
 * The casts are sound: the registries hold the general type, and a router only
 * runs a definition with the kind of interaction that definition declares.
 */

type Named<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

export const defineCommand = (command: Named<CommandDefinition, 'name'>) => command as CommandDefinition;

export const defineContext = <T extends ContextMenuType>(context: Named<ContextMenuDefinition<T>, 'name'>) =>
	context as unknown as ContextMenuDefinition;

export const defineEvent = <K extends keyof ClientEvents>(event: EventDefinition<K>) => event as unknown as EventDefinition;

export const defineCron = (cron: CronDefinition) => cron;

export const defineModal = <const F extends readonly ModalField[], const P extends readonly string[] = []>(
	modal: Named<ModalDefinition<F, P>, 'id'>,
) => modal as ModalDefinition<F, P>;

export const defineComponent = <const K extends ComponentKind, const P extends readonly string[] = []>(
	component: Named<ComponentDefinition<K, P>, 'id'>,
) => component as ComponentDefinition<K, P>;
