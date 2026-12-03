/**
 * Draws the bot's icons from Phosphor (phosphoricons.com, MIT) into
 * `assets/emojis/`. To add one, add a line to `ICONS` with a name of yours and
 * the icon's name on that site, then run `bun emojis`. Images you made yourself
 * go straight into `assets/emojis/`; this only writes the names listed here.
 */
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const root = join(import.meta.dir, '..');

/** Made for Discord's dark theme. */
const COLOR = '#ffffff';

const ICONS = {
	approve: 'check-circle',
	deny: 'x-circle',
	warning: 'warning',
	information: 'info',
	loading: 'hourglass-medium',

	first: 'caret-double-left',
	previous: 'caret-left',
	next: 'caret-right',
	last: 'caret-double-right',

	close: 'x',
	delete: 'trash',
	edit: 'pencil-simple',
	refresh: 'arrows-clockwise',
	settings: 'gear-six',

	user: 'user',
	user_add: 'user-plus',
	user_remove: 'user-minus',
	role: 'tag-simple',
	channel: 'hash',
	message: 'chat-circle-dots',
	image: 'image',
	calendar: 'calendar-dots',
	clock: 'clock',
	report: 'flag',
};

for (const [name, icon] of Object.entries(ICONS)) {
	const file = Bun.file(join(root, `node_modules/@phosphor-icons/core/assets/regular/${icon}.svg`));
	if (!(await file.exists())) throw new Error(`Phosphor has no icon '${icon}'. Check the name on phosphoricons.com.`);

	const svg = (await file.text()).replace('<svg ', `<svg color="${COLOR}" `);
	await Bun.write(join(root, `assets/emojis/${name}.png`), new Resvg(svg, { fitTo: { mode: 'width', value: 128 } }).render().asPng());
}
console.log(`Drew ${Object.keys(ICONS).length} icons into assets/emojis/`);
