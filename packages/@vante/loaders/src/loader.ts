import { stat } from 'node:fs/promises';
import { sep } from 'node:path';
import { titleCase } from '@vante/builders';
import type {
	App,
	CommandDefinition,
	ComponentDefinition,
	ContextMenuDefinition,
	CronDefinition,
	EventDefinition,
	ModalDefinition,
} from '@vante/core';

/**
 * File-based routing: a file's path decides what it's called.
 *
 *   app/commands/(general)/ping.ts         command "ping", category "general"
 *   app/commands/(utility)/remind/add.ts   command "remind add"
 *   app/components/reminder/cancel.ts      component "reminder:cancel"
 *   app/contexts/report-message.ts         context menu "Report Message"
 *   app/modals/report.ts                   modal "report"
 *
 * A `(group)` folder is never part of the name, an `index.ts` takes its
 * folder's name, and anything starting with `_` is skipped.
 */
const glob = new Bun.Glob('**/*.ts');

/** By URL: Bun remembers which files a folder had, and wouldn't find a new one by its path. */
const importFile = async <T>(path: string) => ((await import(Bun.pathToFileURL(path).href)) as { default?: T }).default;

const isDirectory = (path: string) =>
	stat(path).then(
		(s) => s.isDirectory(),
		() => false,
	);

async function load<T>(dir: string): Promise<{ path: string; mod: T }[]> {
	// an app has only the folders it needs, and the glob throws on a missing one
	if (!(await isDirectory(dir))) return [];

	const out: { path: string; mod: T }[] = [];
	for (const path of (await Array.fromAsync(glob.scan({ cwd: dir }))).sort()) {
		if (path.split(sep).some((part) => part.startsWith('_'))) continue;

		const mod = await importFile<T>(`${dir}/${path}`);
		if (!mod) throw new Error(`${dir}/${path} has no default export`);
		out.push({ path, mod });
	}
	return out;
}

export function route(path: string) {
	const parts = path.replace(/\.ts$/, '').split(/[\\/]/);
	const group = parts.find((part) => /^\(.+\)$/.test(part));
	const words = parts.filter((part) => !/^\(.+\)$/.test(part) && part !== 'index');
	return { category: group?.slice(1, -1), words };
}

/** Reads everything an app defines. `root` is the folder with `main.ts`. */
export async function loadApp(root: string): Promise<App> {
	const optional = async <T>(name: string) => {
		const path = `${root}/${name}.ts`;
		return (await Bun.file(path).exists()) ? importFile<T>(path) : undefined;
	};

	const [commands, contexts, modals, components, events, crons, middleware, prestart, contextCreators] = await Promise.all([
		load<CommandDefinition>(`${root}/app/commands`),
		load<ContextMenuDefinition>(`${root}/app/contexts`),
		load<ModalDefinition>(`${root}/app/modals`),
		load<ComponentDefinition>(`${root}/app/components`),
		load<EventDefinition>(`${root}/app/events`),
		load<CronDefinition>(`${root}/app/crons`),
		optional<App['middleware']>('middleware'),
		optional<App['prestart']>('prestart'),
		optional<App['contextCreators']>('context'),
	]);

	// written onto the definitions themselves, so `import report from '../modals/report.ts'` has its id too
	return {
		commands: commands.map(({ path, mod }) => {
			const { category, words } = route(path);
			return Object.assign(mod, { name: mod.name ?? words.join(' '), category: mod.category ?? category });
		}),
		contexts: contexts.map(({ path, mod }) => Object.assign(mod, { name: mod.name ?? titleCase(route(path).words.join(' ')) })),
		modals: modals.map(({ path, mod }) => Object.assign(mod, { id: mod.id ?? route(path).words.join('-') })),
		components: components.map(({ path, mod }) => Object.assign(mod, { id: mod.id ?? route(path).words.join(':') })),
		events: events.map(({ mod }) => mod),
		crons: crons.map(({ mod }) => mod),
		middleware,
		prestart,
		contextCreators,
	};
}

/**
 * Makes the next `loadApp(root)` read the files again. Without it an edited
 * file, or a helper that a route imports, would come back from the module cache.
 */
export function forgetModules(root: string) {
	const prefix = root.replaceAll('/', sep) + sep;
	for (const path of Object.keys(require.cache)) {
		if (path.replaceAll('/', sep).startsWith(prefix)) delete require.cache[path];
	}
}
