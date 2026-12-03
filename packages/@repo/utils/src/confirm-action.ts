import { type CommandContext, Container, componentEmoji } from '@vante/core';
import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { button, panel } from './panel.ts';

interface ConfirmOptions {
	title: string;
	text: string;
	/** On the red button. */
	confirm: string;
	/** Runs after a click on it. What it returns replaces the question. */
	onConfirm: () => Promise<Container>;
}

/** Asks before doing something that can't be undone. */
export async function confirmAction(ctx: CommandContext, options: ConfirmOptions): Promise<void> {
	const question = new Container()
		.setColor('Warning')
		.setEphemeral(true)
		.addHeading(options.title)
		.addText(options.text)
		.addButtons(
			new ButtonBuilder().setCustomId('confirm:yes').setLabel(options.confirm).setStyle(ButtonStyle.Danger),
			new ButtonBuilder().setCustomId('confirm:no').setLabel('Cancel').setEmoji(componentEmoji('close')).setStyle(ButtonStyle.Secondary),
		);

	await panel(
		ctx,
		question,
		{
			'confirm:yes': button(async (i, _, self) => {
				self.stop();
				await i.deferUpdate();
				const result = await options.onConfirm();
				await i.editReply(result.toMessage());
			}),
			'confirm:no': button(async (i, _, self) => {
				self.stop();
				await i.update(new Container().addText('Cancelled.').toMessage());
			}),
		},
		{ time: 60_000 },
	);
}
