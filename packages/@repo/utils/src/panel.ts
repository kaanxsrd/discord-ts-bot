import { BotErrorMessage, type CommandContext, type Container, guardAck, strings } from '@vante/core';
import {
	type ButtonInteraction,
	ButtonStyle,
	type ChannelSelectMenuInteraction,
	type ChatInputCommandInteraction,
	ComponentType,
	type InteractionEditReplyOptions,
	type InteractionReplyOptions,
	type InteractionUpdateOptions,
	type MentionableSelectMenuInteraction,
	type Message,
	type MessageComponentInteraction,
	type ModalSubmitInteraction,
	type RoleSelectMenuInteraction,
	type StringSelectMenuInteraction,
	type UserSelectMenuInteraction,
} from 'discord.js';

/**
 * Sends a container and returns the message, which `ctx.respond` doesn't. When
 * the command was run from a `replay()` button, its panel is replaced instead.
 */
export async function sendPanel(ctx: CommandContext, container: Container): Promise<Message> {
	if (ctx.source === 'prefix') return (ctx.raw as Message<true>).reply(container.toMessage());

	const interaction = ctx.raw as unknown as ChatInputCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;
	// `attachments: []` drops the images of the panel that's replaced
	const replacement = { ...container.toMessage(), attachments: [] };

	if (interaction.deferred || interaction.replied) return interaction.editReply(replacement as InteractionEditReplyOptions);

	if (interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())) {
		await (interaction as MessageComponentInteraction).update(replacement as InteractionUpdateOptions);
		return (interaction as MessageComponentInteraction).message;
	}

	// with the message in the same answer, so its buttons work at once
	const options = { ...(container.ephemeral ? container.toEphemeral() : container.toMessage()), withResponse: true } as const;
	const { resource } = await interaction.reply(options as InteractionReplyOptions & { withResponse: true });
	return resource?.message ?? interaction.fetchReply();
}

const SELECTS: ComponentType[] = [
	ComponentType.StringSelect,
	ComponentType.UserSelect,
	ComponentType.RoleSelect,
	ComponentType.MentionableSelect,
	ComponentType.ChannelSelect,
];

type Json = { type?: ComponentType; style?: ButtonStyle; components?: Json[]; accessory?: Json; disabled?: boolean };

/** Link buttons keep working: they need nobody to answer. */
function disabled(component: Json): Json {
	const isControl =
		component.type === ComponentType.Button ? component.style !== ButtonStyle.Link : component.type && SELECTS.includes(component.type);
	return {
		...component,
		...(isControl && { disabled: true }),
		...(component.components && { components: component.components.map(disabled) }),
		...(component.accessory && { accessory: disabled(component.accessory) }),
	};
}

/** Greys out a message's buttons and menus, and keeps its text. */
export async function disableControls(message: Message): Promise<void> {
	// the latest version: the panel was probably edited since it was sent
	const current = message.channel.messages.cache.get(message.id) ?? message;
	const components = current.components.map((component) => disabled(component.toJSON() as Json));
	await message.edit({ components: components as never }).catch(() => null);
}

export interface PanelControl {
	message: Message;
	/** Ends the panel and leaves the message as it is. */
	stop(): void;
}

type Handler<I, P> = (interaction: I, params: P, panel: PanelControl) => unknown;

interface PanelRoute {
	matches(interaction: MessageComponentInteraction): boolean;
	params: readonly string[];
	run: Handler<never, Record<string, string>>;
}

/** `button(run)`, or `button(['page'], run)` to name the customId segments after the route's id. */
interface RouteFor<I> {
	(run: Handler<I, Record<never, string>>): PanelRoute;
	<const P extends readonly string[]>(params: P, run: Handler<I, Record<P[number], string>>): PanelRoute;
}

function routeFor<I>(matches: PanelRoute['matches']) {
	return ((first: unknown, second?: unknown): PanelRoute =>
		typeof first === 'function'
			? { matches, params: [], run: first as PanelRoute['run'] }
			: { matches, params: first as string[], run: second as PanelRoute['run'] }) as RouteFor<I>;
}

export const button = routeFor<ButtonInteraction<'cached'>>((i) => i.isButton());
export const stringSelect = routeFor<StringSelectMenuInteraction<'cached'>>((i) => i.isStringSelectMenu());
export const roleSelect = routeFor<RoleSelectMenuInteraction<'cached'>>((i) => i.isRoleSelectMenu());
export const channelSelect = routeFor<ChannelSelectMenuInteraction<'cached'>>((i) => i.isChannelSelectMenu());
export const userSelect = routeFor<UserSelectMenuInteraction<'cached'>>((i) => i.isUserSelectMenu());
export const mentionableSelect = routeFor<MentionableSelectMenuInteraction<'cached'>>((i) => i.isMentionableSelectMenu());

/** The longest id wins, as for `app/components/`. */
export function matchRoute(routes: Record<string, PanelRoute>, customId: string) {
	const parts = customId.split(':');
	for (let take = parts.length; take > 0; take--) {
		const route = routes[parts.slice(0, take).join(':')];
		if (route) return { route, params: Object.fromEntries(route.params.map((name, index) => [name, parts[take + index] ?? ''])) };
	}
	return null;
}

export interface PanelOptions {
	/** How long it works. 5 minutes by default. */
	time?: number;
	/** When that time is up. Greys out the controls by default. */
	onExpire?: (message: Message) => unknown;
}

/** A panel drawn over another one on the same message replaces it. */
const live = new Map<string, { stop(reason: string): void }>();

/**
 * Sends a container and handles clicks on it, from whoever ran the command:
 *
 * ```ts
 * let page = 1;
 * await panel(ctx, draw(page), {
 *   next: button(async (i) => void (await i.update(draw(++page).toMessage()))),
 * });
 * ```
 *
 * The handlers can use the command's own variables, which a file in
 * `app/components/` can't. In return the panel only works until it expires or
 * the bot restarts. Keep its ids different from your components' ids: both
 * would handle the same click.
 */
export async function panel(
	ctx: CommandContext,
	container: Container,
	routes: Record<string, PanelRoute>,
	options: PanelOptions = {},
): Promise<Message> {
	const message = await sendPanel(ctx, container);
	live.get(message.id)?.stop('replaced');

	const collector = message.createMessageComponentCollector({ time: options.time ?? 5 * 60_000 });
	live.set(message.id, collector);
	const control: PanelControl = { message, stop: () => collector.stop('done') };

	collector.on('collect', async (interaction) => {
		const hit = matchRoute(routes, interaction.customId);
		if (!hit?.route.matches(interaction)) return;

		if (interaction.user.id !== ctx.user.id) {
			const notice = new BotErrorMessage(ctx.bot.appEmojis, strings.notYourPanel);
			return void (await interaction.reply(notice.toEphemeral()).catch(() => null));
		}

		const ack = guardAck(interaction);
		try {
			await hit.route.run(interaction as never, hit.params, control);
			await ack.settle();
		} catch (error) {
			ctx.bot.log.error(`panel '${interaction.customId}' failed`, error);
			await ack.fail(new BotErrorMessage(ctx.bot.appEmojis, strings.failed));
		}
	});

	collector.on('end', (_, reason) => {
		if (live.get(message.id) === collector) live.delete(message.id);
		if (reason === 'time') void (options.onExpire ?? disableControls)(message);
	});

	return message;
}
