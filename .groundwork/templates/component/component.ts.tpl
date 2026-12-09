import { BotSuccessMessage, defineComponent } from '@vante/core';
{{#if type == "button"}}
import { ButtonBuilder, ButtonStyle } from 'discord.js';
{{/if}}

/**
 * Handles every {{type}} whose customId is this file's path in `app/components/`,
 * with `:` between the parts{{#if params}}, then{{#each params}} `:<{{this}}>`{{/each}}{{/if}}.
 * Nothing is kept in memory, so a message from before a restart still works.
 *
 * Anyone who sees the message can use it, and middleware doesn't run here:
 * check `ctx.user` when that matters.
 */
const {{camel}} = defineComponent({
	type: '{{type}}',
{{#if params}}
	params: [{{#each params}}'{{this}}'{{#unless @last}}, {{/unless}}{{/each}}],
{{/if}}
	async execute(ctx) {
{{#if type == "button"}}
		const done = {{#if params}}`{{title}}:{{#each params}} ${ctx.params.{{this}}}{{/each}}`{{else}}{{title | json}}{{/if}};
{{else}}
		const done = `{{title}}:{{#each params}} ${ctx.params.{{this}}}{{/each}} ${ctx.raw.values.join(', ')}`;
{{/if}}
		await ctx.raw.reply(new BotSuccessMessage(ctx.bot.appEmojis, done).toEphemeral());
	},
});

export default {{camel}};
{{#if type == "button"}}

/** A button that this file handles. */
export function {{camel}}Button({{#each params}}{{this}}: string{{#unless @last}}, {{/unless}}{{/each}}) {
	// the loader sets `id` from the file's path when the bot starts
	return new ButtonBuilder()
		.setCustomId([{{camel}}.id{{#each params}}, {{this}}{{/each}}].join(':'))
		.setLabel({{title | json}})
		.setStyle(ButtonStyle.Secondary);
}
{{/if}}
