/**
 * Writes `packages/@plugin/emoji-sync/src/emojis.ts` from the files in
 * `assets/emojis/`, so `appEmojis.<name>` is typed. `dev` and `check` run it:
 * drop in an image and use it.
 */
import { basename, extname, join } from 'node:path';

const root = join(import.meta.dir, '..');
const files = (await Array.fromAsync(new Bun.Glob('*.{png,jpg,jpeg,gif,webp}').scan({ cwd: join(root, 'assets/emojis') }))).sort();
const nameOf = (file: string) => basename(file, extname(file));

const bad = files.filter((file) => !/^[a-z]\w{1,31}$/.test(nameOf(file)));
if (bad.length) throw new Error(`Rename ${bad.join(', ')}: a lowercase letter first, then letters, digits and _, 2 to 32 characters in all.`);

const names = files.map(nameOf);
const twice = names.filter((name, index) => names.indexOf(name) !== index);
if (twice.length) throw new Error(`Two images are called ${twice.join(', ')}.`);

const target = join(root, 'packages/@plugin/emoji-sync/src/emojis.ts');
const source = `// Written by \`bun scripts/manifest.ts\` from \`assets/emojis/\`. Don't edit it: add or remove an image instead.

export const emojis = {
${files.map((file) => `\t${nameOf(file)}: '${file}',`).join('\n')}
} satisfies Record<string, string>;

export type EmojiName = keyof typeof emojis;
`;
// only when it changed, so editors and watchers don't react to every start
if (
	(await Bun.file(target)
		.text()
		.catch(() => '')) !== source
)
	await Bun.write(target, source);
