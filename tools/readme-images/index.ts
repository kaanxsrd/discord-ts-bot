/**
 * Draws the pictures in `docs/assets/`. The messages in them are what the bot
 * really answers: it runs on the tests' fake Discord, and its JSON is drawn here.
 *
 *   docker compose up -d postgres
 *   cd tools/readme-images && bun install && cd ../..
 *   bun tools/readme-images/index.ts
 *
 * Needs Edge on Windows, or Chrome elsewhere.
 */
import { chromium } from 'playwright-core';
import { createTempDatabase } from '../../tests/support/temp-database.ts';
import { capture, captureReload, exampleCommand } from './capture.ts';
import { banner, botMessage, channel, editor, scene, terminal, userMessage } from './draw.ts';

const out = `${import.meta.dir}/../../docs/assets`;
const example = await exampleCommand();
const drop = await createTempDatabase();
const reload = await captureReload();
const shots = await capture();
await drop();

const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chrome' });

async function draw(name: string, width: number, height: number, html: string) {
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
	await page.setContent(html);
	await page.evaluate(() => document.fonts.ready);
	// a picture that cuts something off should fail, not be published
	const cut = await page.evaluate(() =>
		[...document.querySelectorAll('.window, .card, .done, h1, h2')].some((element) => {
			const box = element.getBoundingClientRect();
			return box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth;
		}),
	);
	if (cut) throw new Error(`${name}: something doesn't fit in ${width}x${height}`);
	const png = await page.screenshot();
	await Bun.write(`${out}/${name}.webp`, await new Bun.Image(png).webp({ quality: 88 }).toBuffer());
	await page.close();
	console.log(`docs/assets/${name}.webp`);
}

await draw('banner-dark', 1280, 400, banner('dark'));
await draw('banner-light', 1280, 400, banner('light'));

const used = (command: string, who = 'ada') => ({ who, command });
await draw(
	'example',
	1280,
	590,
	scene(
		1280,
		590,
		editor(`app/${example.path}`, example.code).replace('class="window"', 'class="window" style="flex:1.6"'),
		channel('general', botMessage(shots.diceSlash, used('/dice', 'bob')), userMessage('alice', '!dice 20'), botMessage(shots.dice, null)),
	),
);
await draw(
	'settings',
	800,
	640,
	scene(800, 640, channel('general', botMessage(shots.settings, used('/settings')), botMessage(shots.purge, used('/purge')))),
);
await draw('help', 800, 640, scene(800, 640, channel('general', botMessage(shots.help, used('/help')))));
await draw('reminders', 800, 640, scene(800, 640, channel('general', botMessage(shots.reminders, used('/remind list', 'alice')))));
await draw('report', 800, 640, scene(800, 640, channel('logs', botMessage(shots.report, null))));
await draw('reload', 1280, 550, scene(1280, 550, terminal('bun dev', reload)));

await browser.close();
process.exit(0);
