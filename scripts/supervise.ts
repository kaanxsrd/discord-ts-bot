/**
 * Runs every bot in `apps/`, one process each. One that crashes is started again,
 * after a wait that grows while it keeps crashing; one that exits normally is
 * not. Ctrl-C or SIGTERM stops them all and waits for them to finish.
 *
 *   bun scripts/supervise.ts            every bot
 *   bun scripts/supervise.ts bot music  only these
 */
import { CONFIG_EXIT_CODE } from '@repo/env';
import { Logger } from '@vante/logs';

const log = new Logger('supervisor');
const root = `${import.meta.dir}/..`;

const all = (await Array.fromAsync(new Bun.Glob('*/src/main.ts').scan({ cwd: `${root}/apps` }))).map((path) => path.split(/[\\/]/)[0] ?? '').sort();
const wanted = process.argv.slice(2);
const unknown = wanted.filter((app) => !all.includes(app));
if (unknown.length) {
	log.error(`no such app: ${unknown.join(', ')}. There is ${all.join(', ')}.`);
	process.exit(1);
}

const MAX_WAIT_MS = 60_000;
const children = new Set<Bun.Subprocess>();
const stop = new AbortController();

async function keepRunning(app: string) {
	let wait = 1000;
	while (!stop.signal.aborted) {
		const started = Date.now();
		// --no-orphans: the bots don't outlive this process, even if it's killed
		const child = Bun.spawn(['bun', '--no-orphans', `apps/${app}/src/main.ts`], { cwd: root, stdout: 'inherit', stderr: 'inherit' });
		children.add(child);
		const code = await child.exited;
		children.delete(child);

		if (stop.signal.aborted) return;
		if (code === 0) return log.info(`${app} exited`);
		// starting it again would only fail the same way
		if (code === CONFIG_EXIT_CODE) {
			process.exitCode = code;
			return log.error(`${app} can't start until the problem above is fixed`);
		}

		// it ran fine for a while, so this is a new problem
		if (Date.now() - started > MAX_WAIT_MS) wait = 1000;
		log.error(`${app} crashed (${child.signalCode ?? code}), starting it again in ${wait / 1000}s`);
		await Bun.sleep(wait);
		wait = Math.min(wait * 2, MAX_WAIT_MS);
	}
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.on(signal, async () => {
		if (stop.signal.aborted) return;
		stop.abort();
		for (const child of children) child.kill('SIGTERM');
		await Promise.all([...children].map((child) => child.exited));
		process.exit(0);
	});
}

await Promise.all((wanted.length ? wanted : all).map(keepRunning));
