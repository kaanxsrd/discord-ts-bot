/** Turns the bot's messages, the example's code and the logs into HTML. */
import { readdirSync, readFileSync } from 'node:fs';
import type { Json } from './capture.ts';

const root = `${import.meta.dir}/../..`;
const base64 = (path: string) => readFileSync(path).toString('base64');
const font = (path: string) => `data:font/woff2;base64,${base64(`${import.meta.dir}/node_modules/@fontsource-variable/${path}`)}`;

const safe = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/* ---------------------------------------------------------------- Discord */

const EMOJIS = new Map(
	readdirSync(`${root}/assets/emojis`)
		.filter((file) => file.endsWith('.png'))
		.map((file) => [file.replace('.png', ''), `data:image/png;base64,${base64(`${root}/assets/emojis/${file}`)}`]),
);
/** The bot uploads `user_add.png` as `User_add`. */
const emoji = (name: string) => `<img class="emoji" src="${EMOJIS.get(name.charAt(0).toLowerCase() + name.slice(1)) ?? ''}">`;

const NAMES: Record<string, string> = {
	'100000000000000002': '# general',
	'100000000000000003': '# logs',
	'100000000000000011': '@ada',
	'100000000000000012': '@alice',
	'100000000000000013': '@bob',
};
const mention = (id: string) => `<span class="mention">${NAMES[id] ?? id}</span>`;

function timestamp(seconds: number, style: string) {
	const date = new Date(seconds * 1000);
	if (style !== 'R') return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' }).format(date);

	const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
	const relative = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });
	if (Math.abs(minutes) < 1) return 'a few seconds ago';
	if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
	if (Math.abs(minutes) < 60 * 24) return relative.format(Math.round(minutes / 60), 'hour');
	return relative.format(Math.round(minutes / 60 / 24), 'day');
}

/** The part of Discord's Markdown the bot uses. */
function inline(text: string) {
	return safe(text)
		.replace(/`([^`]+)`/g, '<code>$1</code>')
		.replace(/&lt;a?:(\w+):\d+&gt;/g, (_, name) => emoji(name))
		.replace(/&lt;(?:@!?|#)(\d+)&gt;/g, (_, id) => mention(id))
		.replace(/&lt;t:(\d+):(\w)&gt;/g, (_, seconds, style) => `<span class="time">${timestamp(Number(seconds), style)}</span>`)
		.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<span class="link">$1</span>')
		.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

const ANSI: Record<string, string> = {
	30: '#6d7587',
	31: '#e5534b',
	32: '#3dd68c',
	33: '#d7b65c',
	34: '#57a5ff',
	35: '#d16db5',
	36: '#4cc3d9',
	37: '#e7e9ee',
	90: '#6d7587',
};
/** Text with the colour codes a terminal, or a Discord `ansi` block, understands. */
export function ansi(text: string) {
	let open = false;
	// biome-ignore lint/suspicious/noControlCharactersInRegex: that's how a colour code starts
	const html = safe(text).replace(/\x1b\[([\d;]*)m/g, (_, codes: string) => {
		const close = open ? '</span>' : '';
		const parts = codes.split(';').filter((code) => code && code !== '0');
		open = parts.length > 0;
		const colour = parts.map((code) => ANSI[code]).find(Boolean) ?? 'inherit';
		return open ? `${close}<span style="color:${colour};${parts.includes('1') ? 'font-weight:700' : ''}">` : close;
	});
	return html + (open ? '</span>' : '');
}

function markdown(text: string) {
	return text
		.split(/(```[\s\S]*?```)/)
		.map((part) => {
			const block = /^```(\w*)\n([\s\S]*?)\n?```$/.exec(part);
			if (block) return `<pre>${block[1] === 'ansi' ? ansi(block[2] ?? '') : safe(block[2] ?? '')}</pre>`;
			return part
				.split('\n')
				.filter((line, index, lines) => line || (index > 0 && index < lines.length - 1))
				.map((line) => {
					const [, mark, rest = line] = /^(##|-#) (.*)$/.exec(line) ?? [];
					return `<div class="${mark === '##' ? 'h2' : mark === '-#' ? 'small' : 'line'}">${inline(rest) || '&nbsp;'}</div>`;
				})
				.join('');
		})
		.join('');
}

const BUTTONS = ['', 'primary', 'secondary', 'success', 'danger', 'secondary'];

function component(json: Json): string {
	const children = () => (json.components ?? []).map(component).join('');
	switch (json.type) {
		case 1:
			return `<div class="row">${children()}</div>`;
		case 2:
			return `<span class="button ${BUTTONS[json.style]} ${json.disabled ? 'disabled' : ''}">${json.emoji ? emoji(json.emoji.name) : ''}${json.label ? `<span>${safe(json.label)}</span>` : ''}</span>`;
		case 9:
			return `<div class="section"><div>${children()}</div>${component(json.accessory)}</div>`;
		case 10:
			return `<div class="text">${markdown(json.content)}</div>`;
		case 14:
			return '<div class="divider"></div>';
		case 17:
			return `<div class="container" style="${json.accent_color === undefined ? '' : `border-left:4px solid #${json.accent_color.toString(16).padStart(6, '0')}`}">${children()}</div>`;
		default: {
			// the select menus
			const chosen = (json.default_values ?? []).map((value: Json) => mention(value.id)).join(' ');
			return `<div class="select"><span>${chosen || safe(json.placeholder ?? '')}</span><i></i></div>`;
		}
	}
}

const LOGO = `<svg viewBox="0 0 84 84"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#57b0ff"/><stop offset="1" stop-color="#8b7cf6"/></linearGradient></defs>
<rect width="84" height="84" rx="21" fill="url(#g)"/>
<path d="M47 20 33 64" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="M57 34.5 65 42l-8 7.5M27 34.5 19 42l8 7.5" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity=".75"/></svg>`;

const when = `<span class="when">Today at ${new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(new Date())}</span>`;

const avatar = (name: string) => {
	const colours: Record<string, string> = { alice: '#e0795b', bob: '#3f9c7b', ada: '#b4619c' };
	return `<div class="avatar" style="background:${colours[name]}">${name.charAt(0).toUpperCase()}</div>`;
};

/** A message from the bot, with what it answers above it. */
export function botMessage(message: Json, usedBy: { who: string; command: string } | null) {
	const used = usedBy
		? `<div class="used">${avatar(usedBy.who)}<b>${usedBy.who}</b> used <span class="mention">${safe(usedBy.command)}</span></div>`
		: '';
	return `<div class="message">${used}<div class="body"><div class="avatar">${LOGO}</div><div class="content"><div class="author"><b>my-bot</b><span class="app">APP</span>${when}</div>${message.components.map(component).join('')}${message.flags & 64 ? '<div class="private">Only you can see this</div>' : ''}</div></div></div>`;
}

export function userMessage(who: string, text: string) {
	return `<div class="message"><div class="body">${avatar(who)}<div class="content"><div class="author"><b>${who}</b>${when}</div><div class="text">${inline(text)}</div></div></div></div>`;
}

export const channel = (name: string, ...messages: string[]) =>
	`<div class="window discord"><div class="bar"><i>#</i>${name}</div><div class="messages">${messages.join('')}</div></div>`;

/* ------------------------------------------------------- code and terminal */

const KEYWORDS = /^(?:import|from|export|default|async|await|const|return|new)$/;
function highlight(code: string) {
	return code.replace(/(\/\/.*)|('[^'\n]*'|`[^`]*`)|\b(\d+)\b|([A-Za-z_]\w*)|[<>&]/g, (match, comment, string, number, word, at: number) => {
		const next = code[at + match.length];
		const wrap = (kind: string) => `<span class="${kind}">${safe(match)}</span>`;
		if (comment) return wrap('c');
		if (string) return wrap('s');
		if (number) return wrap('n');
		if (word && KEYWORDS.test(word)) return wrap('k');
		if (word && next === '(') return wrap('f');
		if (word && next === ':') return wrap('p');
		return safe(match);
	});
}

export const editor = (path: string, code: string) =>
	`<div class="window"><div class="bar tab">${safe(path)}</div><pre class="code">${highlight(code.replaceAll('\t', '  '))}</pre></div>`;

export const terminal = (title: string, text: string) =>
	`<div class="window"><div class="bar dots"><u></u><u></u><u></u><span>${safe(title)}</span></div><pre class="code term">${ansi(text)}</pre></div>`;

/* -------------------------------------------------------------------- page */

const FONTS = `
@font-face{font-family:G;src:url(${font('geist/files/geist-latin-wght-normal.woff2')});font-weight:100 900}
@font-face{font-family:M;src:url(${font('geist-mono/files/geist-mono-latin-wght-normal.woff2')});font-weight:100 900}`;

const PALETTES = {
	dark: {
		bg: '#05070c',
		glow: '#0f2a55',
		dots: 'rgba(255,255,255,.05)',
		ink: '#f4f6fb',
		soft: '#7c8598',
		panel: 'rgba(255,255,255,.035)',
		line: 'rgba(255,255,255,.1)',
		blue: '#57b0ff',
		good: '#3dd68c',
	},
	light: {
		bg: '#f7f8fc',
		glow: '#d8e8ff',
		dots: 'rgba(18,21,29,.07)',
		ink: '#12151d',
		soft: '#5a6376',
		panel: 'rgba(255,255,255,.85)',
		line: 'rgba(18,21,29,.12)',
		blue: '#2479e0',
		good: '#0f8354',
	},
};
export type Theme = keyof typeof PALETTES;

const backdrop = (p: (typeof PALETTES)[Theme]) =>
	`background:radial-gradient(760px 420px at 0% 0%,${p.glow},transparent 70%),radial-gradient(circle,${p.dots} 1px,transparent 1.2px) 0 0/22px 22px,${p.bg}`;

/** A picture of windows on the same backdrop as the banner. */
export function scene(width: number, height: number, ...windows: string[]) {
	const p = PALETTES.dark;
	return `<!doctype html><meta charset="utf-8"><style>${FONTS}
*{box-sizing:border-box}
body{margin:0;width:${width}px;height:${height}px;overflow:hidden;${backdrop(p)};font:400 15px/1.4 G;color:#dfe1e6;display:flex;align-items:center;justify-content:center;gap:28px;padding:0 36px}
.window{border:1px solid rgba(255,255,255,.1);border-radius:14px;background:#0e1017;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.45);flex:1;min-width:0}
.bar{height:42px;display:flex;align-items:center;gap:8px;padding:0 18px;border-bottom:1px solid rgba(255,255,255,.07);font:500 14px G;color:#e7e9ee}
.bar i{font-style:normal;color:#80848e;font-size:20px}
.bar.tab{font:400 13px M;color:#a8b0c0}
.bar.dots u{width:11px;height:11px;border-radius:50%;background:rgba(255,255,255,.14)}
.bar.dots span{margin-left:8px;font:400 13px M;color:#7c8598}
.code{margin:0;padding:20px 22px;font:400 13px/1.65 M;color:#dfe3ec;white-space:pre-wrap;word-break:break-word}
.term{font-size:13.4px;line-height:1.75}
.c{color:#68718a}.s{color:#8fd6a5}.n{color:#f0b178}.k{color:#b49bff}.f{color:#6fb8ff}.p{color:#9fc7ea}
.discord{background:#1a1b21}
.messages{padding:18px 18px 20px;display:flex;flex-direction:column;gap:18px}
.body{display:flex;gap:14px}
.content{flex:1;min-width:0}
.avatar{width:40px;height:40px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:600;color:#fff;overflow:hidden}
.avatar svg{width:40px;height:40px}
.author{display:flex;align-items:center;gap:7px;margin-bottom:5px;color:#f2f3f5}
.author b{font-weight:550}
.app{font:600 10px G;background:#5b66e8;color:#fff;border-radius:4px;padding:2px 5px}
.when{font-size:12px;color:#80848e}
.used{display:flex;align-items:center;gap:6px;font-size:13px;color:#9aa0ab;margin:0 0 6px 20px}
.used .avatar{width:18px;height:18px;font-size:10px}
.used b{font-weight:500;color:#d5d8de}
.mention{background:rgba(91,102,232,.27);color:#c3c9ff;border-radius:4px;padding:0 4px}
.container{background:#24262d;border:1px solid rgba(255,255,255,.07);border-radius:9px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.text .h2{font-size:19px;font-weight:650;color:#f5f6f8;line-height:1.35}
.text .small{font-size:12.5px;color:#969ba6}
.text b{font-weight:600;color:#f2f3f5}
.text code{font:400 13px M;background:#17181d;border-radius:4px;padding:1px 5px}
.text pre{margin:5px 0 0;font:400 12.5px/1.55 M;background:#17181d;border:1px solid rgba(255,255,255,.06);border-radius:7px;padding:9px 11px;white-space:pre-wrap}
.time{background:rgba(255,255,255,.07);border-radius:4px;padding:0 4px}
.link{color:#5fb1ff}
.private{margin-top:6px;font-size:12px;color:#80848e}
.emoji{width:1.25em;height:1.25em;vertical-align:-.28em}
.divider{height:1px;background:rgba(255,255,255,.1)}
.row{display:flex;flex-wrap:wrap;gap:8px}
.button{display:inline-flex;align-items:center;gap:7px;border-radius:8px;padding:7px 14px;font-size:14px;font-weight:500;background:#393c45;color:#f2f3f5;white-space:nowrap}
.button.primary{background:#5b66e8}.button.danger{background:#d1414a}.button.success{background:#2f8a53}.button.disabled{opacity:.45}
.section{display:flex;align-items:center;justify-content:space-between;gap:14px}
.select{flex:1;display:flex;align-items:center;justify-content:space-between;background:#17181d;border:1px solid rgba(255,255,255,.09);border-radius:8px;padding:9px 13px;font-size:14px;color:#969ba6}
.select i{width:8px;height:8px;border:solid #969ba6;border-width:0 1.6px 1.6px 0;transform:rotate(45deg) translate(-2px,-2px)}
</style>${windows.join('')}`;
}

export function banner(theme: Theme) {
	const p = PALETTES[theme];
	const route = (file: string, becomes: string) => `<div class="route"><span>${file}</span><b>${becomes}</b></div>`;
	return `<!doctype html><meta charset="utf-8"><style>${FONTS}
*{box-sizing:border-box}
body{margin:0;width:1280px;height:400px;overflow:hidden;${backdrop(p)};color:${p.ink};font-family:G;display:flex;align-items:center;justify-content:space-between;padding:0 72px 0 88px}
.brand{display:flex;align-items:center;gap:20px}
.brand svg{width:76px;height:76px}
h1{margin:0;font-size:68px;font-weight:700;letter-spacing:-.045em;line-height:1.1;white-space:nowrap}
.grad{background:linear-gradient(100deg,#57b0ff,#8b7cf6);-webkit-background-clip:text;color:transparent;padding-right:.05em}
h2{margin:26px 0 0;font-size:33px;font-weight:650;letter-spacing:-.02em}
h2 span{color:${p.soft}}
.chips{display:flex;gap:10px;margin-top:28px}
.chip{font:400 16px M;padding:9px 15px;border:1px solid ${p.line};border-radius:999px;background:${p.panel};white-space:nowrap}
.chip em{font-style:normal;color:${p.blue}}
.right{width:436px}
.card{border:1px solid ${p.line};border-radius:20px;background:${p.panel};padding:20px 22px 22px}
.eyebrow{font:400 14px M;letter-spacing:.14em;color:${p.soft};margin-bottom:4px}
.route{display:flex;justify-content:space-between;align-items:center;font:400 15px M;border:1px solid ${p.line};border-radius:12px;padding:10px 14px;margin-top:10px}
.route b{font-weight:500;color:${p.blue}}
.done{margin-top:14px;display:flex;justify-content:space-between;align-items:center;border:1px solid ${p.line};border-radius:20px;background:${p.panel};padding:13px 20px;font:400 15px M;color:${p.soft}}
.done b{font-weight:500;color:${p.good}}
</style>
<div><div class="brand">${LOGO}<h1>discord<span class="grad">-ts-bot</span></h1></div>
<h2>Write a file. <span>Get a command.</span></h2>
<div class="chips"><div class="chip"><em>/slash</em> and !prefix</div><div class="chip">Bun</div><div class="chip">Postgres, no Redis</div></div></div>
<div class="right"><div class="card"><div class="eyebrow">APP/</div>
${route('commands/ping.ts', '/ping')}${route('commands/remind/add.ts', '/remind add')}${route('components/reminder/cancel.ts', 'a button')}${route('modals/report.ts', 'a form')}</div>
<div class="done"><span>saved, no reconnect</span><b>reloaded in 8ms</b></div></div>`;
}
