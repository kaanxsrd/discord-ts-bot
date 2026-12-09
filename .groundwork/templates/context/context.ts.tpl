import { Container, defineContext } from '@vante/core';

/** Right-click a {{type}}, then Apps. Its name in the menu comes from this file's. */
export default defineContext({
	type: '{{type}}',
{{#if ephemeral}}
	ephemeral: true,
{{/if}}
	async execute(ctx) {
{{#if type == "user"}}
		const { user, member } = ctx.target;
		await ctx.respond.reply(new Container().addHeading(member?.displayName ?? user.username).addText(user.toString()));
{{else}}
		const { message } = ctx.target;
		await ctx.respond.reply(new Container().addHeading({{title | json}}).addText(`${message.author} in ${message.url}`));
{{/if}}
	},
});
