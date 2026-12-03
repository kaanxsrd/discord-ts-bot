const LEVELS = {
	debug: '\x1b[90m',
	info: '\x1b[36m',
	warn: '\x1b[33m',
	error: '\x1b[31m',
	success: '\x1b[32m',
} as const;

const RESET = '\x1b[0m';

export type LogLevel = keyof typeof LEVELS;
/** Receives every line, without colours. `extra` is the second argument, usually the error. */
export type LogSink = (entry: { scope: string; level: LogLevel; message: string; extra?: unknown }) => void;

const sinks = new Set<LogSink>();

export class Logger {
	constructor(private readonly scope: string) {}

	/**
	 * Sends every log line somewhere else too. The framework logs each error it
	 * catches, so this is where an error tracker goes:
	 *
	 * ```ts
	 * Logger.addSink(({ level, message, extra }) => {
	 *   if (level === 'error') Sentry.captureException(extra ?? new Error(message));
	 * });
	 * ```
	 */
	static addSink(sink: LogSink) {
		sinks.add(sink);
		return () => void sinks.delete(sink);
	}

	private write(level: LogLevel, message: string, extra?: unknown) {
		if (level === 'debug' && process.env.NODE_ENV === 'production') return;

		const head = `${LEVELS[level]}${level.toUpperCase().padEnd(7)}${RESET} ${this.scope} `;
		const body = Bun.wrapAnsi(message, (process.stdout.columns || 120) - Bun.stringWidth(head));
		process[level === 'error' || level === 'warn' ? 'stderr' : 'stdout'].write(`${head}${body}\n`);
		if (extra !== undefined) console.error(extra);

		for (const sink of sinks) {
			try {
				sink({ scope: this.scope, level, message: Bun.stripANSI(message), extra });
			} catch {
				// a broken sink must not break logging
			}
		}
	}

	debug = (message: string, extra?: unknown) => this.write('debug', message, extra);
	info = (message: string, extra?: unknown) => this.write('info', message, extra);
	warn = (message: string, extra?: unknown) => this.write('warn', message, extra);
	error = (message: string, extra?: unknown) => this.write('error', message, extra);
	success = (message: string, extra?: unknown) => this.write('success', message, extra);
}
