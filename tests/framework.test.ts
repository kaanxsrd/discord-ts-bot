import { afterAll, describe, expect, test } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { matchRoute, parseDuration } from '@repo/utils';
import { extractId, tokenize, toSlashCommands } from '@vante/builders';
import { Bot, type CommandDefinition, Container, decodeCustomId, decodeReplay, encodeReplay, presenceAt, replay, toModalBuilder } from '@vante/core';
import { route } from '@vante/loaders';
import { normaliseNumber } from '../packages/@vante/core/src/structures/ReplayRouter.ts';

const command = (name: string, extra: Partial<CommandDefinition> = {}): CommandDefinition => ({
	name,
	description: name,
	execute: () => {},
	...extra,
});

describe('paths', () => {
	test('become names, without the group', () => {
		expect(route('(moderation)/mute/add.ts')).toEqual({ category: 'moderation', words: ['mute', 'add'] });
		expect(route('shop\\(admin)\\index.ts')).toEqual({ category: 'admin', words: ['shop'] });
		expect(route('ping.ts')).toEqual({ category: undefined, words: ['ping'] });
	});
});

describe('slash commands', () => {
	test('two and three words become subcommands and groups', () => {
		const [role] = toSlashCommands([
			command('role', { description: 'Roles' }),
			command('role list'),
			command('role color set', { options: [{ name: 'value', type: 'integer', description: 'v', min: 1, max: 9, required: true }] }),
			command('role color clear'),
			command('hidden', { prefixOnly: true }),
		]).map((c) => c.toJSON());
		expect(role).toMatchObject({
			name: 'role',
			description: 'Roles',
			options: [
				{ type: 1, name: 'list' },
				{
					type: 2,
					name: 'color',
					options: [{ name: 'set', options: [{ type: 4, name: 'value', min_value: 1, max_value: 9, required: true }] }, { name: 'clear' }],
				},
			],
		});
	});
});

describe('prefix commands', () => {
	test('quotes keep words together', () => {
		expect(tokenize('a "b c" d').map((t) => t.value)).toEqual(['a', 'b c', 'd']);
	});

	test('ids come from mentions or alone', () => {
		const id = '123456789012345678';
		for (const text of [id, `<@${id}>`, `<@!${id}>`, `<@&${id}>`, `<#${id}>`]) expect(extractId(text)).toBe(id);
		for (const text of ['12', `<${id}>`, `${id}x`]) expect(extractId(text)).toBeNull();
	});
});

describe('custom ids', () => {
	test('a replay keeps its values, and packs Discord ids', () => {
		const target = {
			kind: 'run' as const,
			ownerId: '123456789012345678',
			command: 'remind list',
			fixed: { page: '2', user: '987654321098765432' },
			fill: ['x'],
		};
		const id = encodeReplay(target);
		expect(id.length).toBeLessThan(70);
		expect(decodeReplay(id)).toEqual(target);
		expect(decodeReplay('settings:prefix')).toBeNull();
		expect(() => replay('x', '1').runId({ text: 'a:b' })).toThrow("cannot contain ':'");
	});

	test('a modal’s params are in its customId', () => {
		const modal = { id: 'report', title: 'Report', params: ['a', 'b'], fields: [{ id: 'reason', label: 'Reason' }] } as const;
		expect(decodeCustomId(toModalBuilder(modal, { a: '1', b: '2' }).toJSON().custom_id)).toEqual({ id: 'report', params: ['1', '2'] });
	});

	test('a panel’s longest route wins', () => {
		const any = { matches: () => true, run: () => {} };
		const routes = { shop: { ...any, params: ['what'] }, 'shop:buy': { ...any, params: ['item'] } };
		expect(matchRoute(routes, 'shop:buy:42')?.params).toEqual({ item: '42' });
		expect(matchRoute(routes, 'shop:sell')?.params).toEqual({ what: 'sell' });
		expect(matchRoute(routes, 'other')).toBeNull();
	});
});

test('durations', () => {
	const cases: [string, number | null][] = [
		['90s', 90_000],
		['1h30m', 5_400_000],
		['2 days', 172_800_000],
		['1w', 604_800_000],
		['10', null],
		['5 parsecs', null],
		['', null],
	];
	for (const [text, ms] of cases) expect(parseDuration(text)).toBe(ms);
});

test('amounts as people type them', () => {
	const cases = { '10,000': '10000', '10k': '10000', '1.5m': '1500000', '-3': '-3', '2.5': '2.5', '1,2': '1,2', lots: 'lots' };
	for (const [typed, value] of Object.entries(cases)) expect(normaliseNumber(typed)).toBe(value);
});

test('a message over Discord’s limits fails where it’s built', () => {
	expect(() => new Container().addText('a'.repeat(3000)).addText('b'.repeat(1001)).toMessage()).toThrow('4001 characters');
});

test('the status rotates with the clock', () => {
	const presence = {
		status: 'online' as const,
		intervalMs: 1000,
		entries: [
			{ type: 'custom' as const, text: 'a' },
			{ type: 'playing' as const, text: 'b' },
		],
	};
	expect([0, 999, 1000, 2000].map((now) => presenceAt(presence, now).activities?.[0]).map((a) => a?.state ?? a?.name)).toEqual(['a', 'a', 'b', 'a']);
	expect(presenceAt({ ...presence, entries: [] })).toEqual({ status: 'online', activities: [] });
});

describe('reload', () => {
	const root = `${import.meta.dir}/tmp-${process.pid}`;
	const write = async (path: string, source: string) => {
		await mkdir(`${root}/${path}`.replace(/\/[^/]+$/, ''), { recursive: true });
		await Bun.write(`${root}/${path}`, source);
	};
	afterAll(() => rm(root, { recursive: true, force: true }));

	test('picks up edits, also in helpers, and keeps the running version when a file is broken', async () => {
		await write('app/utils/text.ts', "export const text = 'one';");
		await write('app/commands/hello.ts', "import { text } from '../utils/text.ts';\nexport default { description: text, execute() {} };");
		await write('app/events/join.ts', "export default { name: 'guildMemberAdd', execute() {} };");
		const bot = new Bot({ name: 'reload', token: 'x', root });
		await bot.reload();
		expect(bot.commands.get('hello')?.description).toBe('one');

		await write('app/utils/text.ts', "export const text = 'two';");
		await bot.reload();
		expect(bot.commands.get('hello')?.description).toBe('two');
		expect(bot.listenerCount('guildMemberAdd')).toBe(1);

		await write('app/commands/broken.ts', 'export default {');
		expect(await bot.reload().catch(() => 'refused')).toBe('refused');
		expect([...bot.commands.keys()]).toEqual(['hello']);
		expect(bot.listenerCount('guildMemberAdd')).toBe(1);

		// fixed, and using a helper that didn't exist before
		await write('app/utils/more.ts', "export const more = 'new';");
		await write('app/commands/broken.ts', "import { more } from '../utils/more.ts'; export default { description: more, execute() {} };");
		await bot.reload();
		expect(bot.commands.get('broken')?.description).toBe('new');
		await rm(`${root}/app/commands/broken.ts`);
		await bot.reload();

		await write('app/commands/clash.ts', "export default { name: 'hello', description: 'a clash', execute() {} };");
		expect(await bot.reload().catch((error) => error.message)).toBe("Two commands are called 'hello'");
		expect([...bot.commands.keys()]).toEqual(['hello']);
		expect(bot.listenerCount('guildMemberAdd')).toBe(1);

		await rm(`${root}/app/commands/clash.ts`);
		await write('app/commands/hello.ts', "export default { description: 'three', aliases: ['hi'], execute() {} };");
		await write('app/commands/hi.ts', "export default { description: 'x', execute() {} };");
		expect(await bot.reload().catch((error) => error.message)).toBe("Alias 'hi' of 'hello' is already used by 'hi'");
	});
});
