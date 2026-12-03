import { componentEmoji } from '@vante/core';
import { ButtonBuilder, ButtonStyle } from 'discord.js';

/**
 * First, previous, `2 / 5`, next, last. `idFor(page)` is the customId that opens
 * a page: a component's, or `replay(…).runId({ page })`.
 *
 * A button that leads nowhere is disabled, with an id of its own: Discord refuses
 * a message where two buttons share one.
 */
export function pageButtons(page: number, totalPages: number, idFor: (page: number) => string) {
	const nav = (emoji: 'first' | 'previous' | 'next' | 'last', target: number, enabled: boolean) =>
		new ButtonBuilder()
			.setCustomId(enabled ? idFor(target) : `page:${emoji}`)
			.setEmoji(componentEmoji(emoji))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(!enabled);

	return [
		nav('first', 1, page > 2),
		nav('previous', page - 1, page > 1),
		new ButtonBuilder().setCustomId('page:current').setLabel(`${page} / ${totalPages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
		nav('next', page + 1, page < totalPages),
		nav('last', totalPages, page < totalPages - 1),
	];
}
