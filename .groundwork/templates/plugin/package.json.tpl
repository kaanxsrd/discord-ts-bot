{
	"name": "@plugin/{{kebab}}",
	"private": true,
	"type": "module",
	"exports": {
		".": "./src/index.ts"
	},
	"dependencies": {
{{#if job}}
		"@repo/db": "workspace:*",
{{else}}
{{#if schedule}}
		"@repo/db": "workspace:*",
{{/if}}
{{/if}}
		"@vante/core": "workspace:*"
	}
}
