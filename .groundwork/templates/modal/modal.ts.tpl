import { Container, defineModal } from '@vante/core';

/**
 * `import {{camel}} from '…/modals/{{path}}.ts'`, then `ctx.respond.showModal({{camel}}{{#if params}}, { {{#each params}}{{this}}{{#unless @last}}, {{/unless}}{{/each}} }{{/if}})`.
 * `ctx.fields` and `ctx.params` are typed from what's declared here.
 */
const {{camel}} = defineModal({
	title: {{heading | json}},
{{#if params}}
	params: [{{#each params}}'{{this}}'{{#unless @last}}, {{/unless}}{{/each}}],
{{/if}}
	fields: [
{{#each fields}}
		{ id: '{{this | camel}}', label: {{this | title | json}}, style: 'paragraph', required: true, maxLength: 1000 },
{{/each}}
	],
	async execute(ctx) {
		await ctx.raw.reply(
			new Container()
				.addHeading({{heading | json}})
				.addFields(
{{#each fields}}
					{ name: {{this | title | json}}, value: ctx.fields.{{this | camel}} },
{{/each}}
{{#each params}}
					{ name: {{this | title | json}}, value: ctx.params.{{this}} },
{{/each}}
				)
				.toEphemeral(),
		);
	},
});

export default {{camel}};
