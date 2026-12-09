import { Container, defineCommand } from '@vante/core';

/** `ctx.respond` answers a slash command and a prefix message the same way. */
export default defineCommand({
	description: {{description | json}},
{{#if aliases}}
	aliases: [{{#each aliases}}'{{this}}'{{#unless @last}}, {{/unless}}{{/each}}],
{{/if}}
{{#if permission != "none"}}
	permissions: ['{{permission}}'],
{{/if}}
{{#if cooldown != "0"}}
	cooldown: {{cooldown}},
{{/if}}
{{#if options}}
	options: [
{{#each options}}
{{#if this == "integer"}}
		{ name: 'count', type: 'integer', description: 'How many', required: true, min: 1, max: 100 },
{{/if}}
{{#if this == "number"}}
		{ name: 'amount', type: 'number', description: 'How much', required: true, min: 0 },
{{/if}}
{{#if this == "boolean"}}
		{ name: 'enabled', type: 'boolean', description: 'On or off', required: true },
{{/if}}
{{#if this == "user"}}
		{ name: 'user', type: 'user', description: 'A member', required: true },
{{/if}}
{{#if this == "channel"}}
		{ name: 'channel', type: 'channel', description: 'A channel', required: true },
{{/if}}
{{#if this == "role"}}
		{ name: 'role', type: 'role', description: 'A role', required: true },
{{/if}}
{{#if this == "mentionable"}}
		{ name: 'target', type: 'mentionable', description: 'A member or a role', required: true },
{{/if}}
{{#if this == "attachment"}}
		{ name: 'file', type: 'attachment', description: 'A file', required: true },
{{/if}}
{{#if this == "string"}}
		{ name: 'text', type: 'string', description: 'Some text', required: true, maxLength: 1000{{#unless @last}}, rest: false{{/unless}} },
{{/if}}
{{/each}}
	],
{{/if}}
	async execute(ctx) {
{{#each options}}
{{#if this == "integer"}}
		const count = ctx.options.getInteger('count', true);
{{/if}}
{{#if this == "number"}}
		const amount = ctx.options.getNumber('amount', true);
{{/if}}
{{#if this == "boolean"}}
		const enabled = ctx.options.getBoolean('enabled', true);
{{/if}}
{{#if this == "user"}}
		const user = ctx.options.getUser('user', true);
{{/if}}
{{#if this == "channel"}}
		const channel = ctx.options.getChannel('channel', true);
{{/if}}
{{#if this == "role"}}
		const role = ctx.options.getRole('role', true);
{{/if}}
{{#if this == "mentionable"}}
		const target = ctx.options.getMentionable('target', true);
{{/if}}
{{#if this == "attachment"}}
		const file = ctx.options.getAttachment('file', true);
{{/if}}
{{#if this == "string"}}
		const text = ctx.options.getString('text', true);
{{/if}}
{{/each}}
		await ctx.respond.reply(
			new Container().addHeading({{title | json}}){{#if options}}.addFields(
{{#each options}}
{{#if this == "integer"}}
				{ name: 'Count', value: String(count) },
{{/if}}
{{#if this == "number"}}
				{ name: 'Amount', value: String(amount) },
{{/if}}
{{#if this == "boolean"}}
				{ name: 'Enabled', value: enabled ? 'Yes' : 'No' },
{{/if}}
{{#if this == "user"}}
				{ name: 'User', value: user.toString() },
{{/if}}
{{#if this == "channel"}}
				{ name: 'Channel', value: channel.toString() },
{{/if}}
{{#if this == "role"}}
				{ name: 'Role', value: role.toString() },
{{/if}}
{{#if this == "mentionable"}}
				{ name: 'Target', value: target.toString() },
{{/if}}
{{#if this == "attachment"}}
				{ name: 'File', value: `[${file.name}](${file.url})` },
{{/if}}
{{#if this == "string"}}
				{ name: 'Text', value: text },
{{/if}}
{{/each}}
			){{/if}},
		);
	},
});
