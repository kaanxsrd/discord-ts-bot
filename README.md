<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.webp">
  <img alt="discord-ts-bot: Write a file. Get a command." src="docs/assets/banner-light.webp" width="100%">
</picture>

<br>

**A template for Discord bots in TypeScript: file-based routing, one command for slash and prefix, replies with buttons and menus, and reminders that survive a restart. Postgres is the only service you run.**

<br>

[![CI](https://img.shields.io/github/actions/workflow/status/kaanxsrd/discord-ts-bot/ci.yml?branch=main&style=flat-square&label=CI&logo=githubactions&logoColor=white)](https://github.com/kaanxsrd/discord-ts-bot/actions/workflows/ci.yml)
[![Bun 1.4](https://img.shields.io/badge/runtime-Bun_1.4-f9f1e1?style=flat-square&logo=bun&logoColor=black)](https://bun.sh)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![discord.js 14](https://img.shields.io/badge/discord.js-14-5865f2?style=flat-square&logo=discord&logoColor=white)](https://discord.js.org)
<br>
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169e1?style=flat-square&logo=postgresql&logoColor=white)](https://orm.drizzle.team)
[![groundwork](https://img.shields.io/badge/jobs_%26_settings-groundwork-6366f1?style=flat-square)](https://github.com/kaanxsrd/groundwork)
[![Biome](https://img.shields.io/badge/lint-Biome-60a5fa?style=flat-square&logo=biome&logoColor=white)](https://biomejs.dev)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-8b7cf6?style=flat-square)](LICENSE)

**[Quick start](#quick-start)** ·
**[Your first command](#your-first-command)** ·
**[What's in it](#whats-in-it)** ·
**[Deploy](#deploy)** ·
**[Architecture](ARCHITECTURE.md)**

</div>

<br>

<img alt="The file dice.ts in an editor, next to a Discord channel where /dice and !dice 20 both answer with a roll and a Roll again button" src="docs/assets/example.webp" width="100%">

<table>
  <tr>
    <td width="50%"><img alt="The /help command: every command by category, and a menu to explain one" src="docs/assets/help.webp"></td>
    <td width="50%"><img alt="The /settings panel with the prefix and the log channel, and the question /purge asks before it deletes messages" src="docs/assets/settings.webp"></td>
  </tr>
  <tr>
    <td align="center"><sub>Every command, from the files themselves.</sub></td>
    <td align="center"><sub>Settings per server, and a question before anything is deleted.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img alt="The /remind list command: five reminders, each with a Cancel button, and page buttons below" src="docs/assets/reminders.webp"></td>
    <td width="50%"><img alt="A reported message in the log channel: who wrote it, who reported it, the reason and the text" src="docs/assets/report.webp"></td>
  </tr>
  <tr>
    <td align="center"><sub>Reminders are stored, so a restart loses none.</sub></td>
    <td align="center"><sub>Log entries you can still read when the member has left.</sub></td>
  </tr>
</table>

## Features

<table>
  <tr>
    <td width="50%" valign="top">

**A file is a command**<br>
`commands/(general)/ping.ts` is `/ping`, and `remind/add.ts` is `/remind add`. Buttons, modals, context menus, events and crons work the same way.

</td>
    <td width="50%" valign="top">

**Slash and prefix, once**<br>
Declare the options once. `/purge 20` and `!purge 20` run the same code, with the same limits, permissions and cooldown.

</td>
  </tr>
  <tr>
    <td valign="top">

**Buttons without handlers**<br>
A button can run its command again with other options: the next page, another roll. Everything it needs is in the button, so it still works after a restart.

</td>
    <td valign="top">

**Hot reload you can trust**<br>
Saving swaps your files in without reconnecting. Save a typo, and the bot keeps running the version that worked.

</td>
  </tr>
  <tr>
    <td valign="top">

**Only Postgres**<br>
[Drizzle](https://orm.drizzle.team) for your tables, and [groundwork](https://github.com/kaanxsrd/groundwork) for server settings, jobs that survive a restart and an audit log. No Redis.

</td>
    <td valign="top">

**Tests without a token**<br>
`bun test` runs the whole bot against a fake Discord and a real database. Send it a message or a click, and check what it answers.

</td>
  </tr>
  <tr>
    <td valign="top">

**Clear when it can't start**<br>
A missing variable, a refused token or an intent that isn't turned on gives a short message that says what to fix, not a stack trace.

</td>
    <td valign="top">

**One bot or several**<br>
Each folder in `apps/` is a bot with its own process. They share the packages and the database, and one that crashes is started again.

</td>
  </tr>
</table>

## Quick start

You need [Bun](https://bun.sh) 1.4.2 or newer, and Docker or a Postgres of your own.

```sh
bun create kaanxsrd/discord-ts-bot my-bot
cd my-bot
cp .env.example .env
```

1. In the [Developer Portal](https://discord.com/developers/applications), create an application. Under **Bot**, reset the token and put it in `.env` as `BOT_TOKEN`. On the same page, turn on **Server Members Intent** and **Message Content Intent**.
2. Under **OAuth2 → URL Generator**, choose `bot` and `applications.commands`, and give it the permissions View Channels, Send Messages, Manage Messages and Read Message History. Open the link to add the bot to a server.
3. Put your own Discord id in `.env` as `ROOT_USER_IDS`, if you want to use `!eval`.
4. Start Postgres, create the tables, and run the bot:

```sh
docker compose up -d postgres
bun db:migrate
bun dev
```

Try `/ping`, `/help`, `/settings` and `/remind add`.

## Your first command

```ts
// apps/bot/src/app/commands/(fun)/dice.ts
import { Container, defineCommand, replay } from '@vante/core';

export default defineCommand({
	description: 'Rolls a die',
	options: [
		{ name: 'sides', type: 'integer', description: 'Sides', min: 2, max: 1000 },
	],
	async execute(ctx) {
		const sides = ctx.options.getInteger('sides') ?? 6;
		const roll = 1 + Math.floor(Math.random() * sides);

		const panel = replay('dice', ctx.user.id);
		await ctx.respond.reply(
			new Container()
				.addHeading(`You rolled ${roll}`)
				.addButtons(panel.button({ label: 'Roll again' }, { sides })),
		);
	},
});
```

Save it. `bun dev` registers `/dice`, `!dice 20` works too, and the button needs nothing more. That's the picture at the top.

Or have the file written: `bun gw make command dice` asks for its category, options, aliases, permission and cooldown. `bun gw make` also writes components, modals, context menus, events, crons, tables, and plugins with a job or a schedule, already added to `main.ts`. The templates are in `.groundwork/templates`, to change or to add your own.

<img alt="The log of bun dev: a new file is loaded in milliseconds, a typo is reported while the previous version keeps running, and the fixed file is loaded again" src="docs/assets/reload.webp" width="100%">

## What's in it

| File | Shows |
| --- | --- |
| `commands/(general)/ping.ts` | The smallest command, and a button that runs it again |
| `commands/(general)/help.ts` | Autocomplete, and a menu that fills in an option |
| `commands/(admin)/settings.ts` | Server settings, and a panel with its handlers in the command |
| `commands/(moderation)/purge.ts` | Permissions, a confirmation, the audit log |
| `commands/(utility)/remind/` | Subcommands, pages, a plugin, a durable job |
| `commands/(root)/eval.ts` | A command only you can run |
| `contexts/report-message.ts`, `modals/report.ts` | A context menu that opens a modal, and log cards |
| `components/reminder/cancel.ts` | A button that still works after a restart |

Delete what you don't need. For reminders that's `commands/(utility)/remind/`, `components/reminder/`, `packages/@plugin/reminders/`, `tests/reminders.test.ts`, the table in `packages/@repo/db/src/schema/`, and the lines that name them in `main.ts`, `schema/index.ts` and the two `package.json` files. Then run `bun install` and `bun db:generate`.

<details>
<summary><b>Project layout</b></summary>

<br>

```
apps/bot/src/
├── main.ts            the bot: its token, intents and plugins
├── middleware.ts      runs around every command: permissions, rootOnly
├── context.ts         what this app adds to ctx
└── app/
    ├── commands/      (general)/ping.ts → /ping, remind/add.ts → /remind add
    ├── components/    reminder/cancel.ts → every button with the id reminder:cancel:…
    ├── contexts/      report-message.ts → right-click a message → Report Message
    ├── modals/        the form and the code that reads it, in one file
    ├── events/        one file per listener
    ├── crons/         one file per schedule
    └── utils/         shared by the files above: import … from '#utils'

packages/
├── @vante/            the framework: core, builders, loaders, logs
├── @plugin/           features an app can install: emoji-sync, reminders
└── @repo/             db (tables, settings, groundwork), env, utils (panels, pages)

assets/emojis/         an image here is an emoji in code: appEmojis.approve
scripts/               supervisor, migrations, icons
tests/                 the bot against a fake Discord
tools/readme-images/   draws the pictures above
```

</details>

## Commands

| | |
| --- | --- |
| `bun dev` | Runs the bot, and reloads `app/` when you save |
| `bun gw make` | Writes a command, component, modal, context menu, event, cron, plugin or table |
| `bun gw ui` | Jobs, schedules and the audit log, live in the terminal |
| `bun gw doctor` | Checks the database, groundwork's tables, and that jobs and schedules run |
| `bun check` | Formats, lints and type-checks |
| `bun test` | Runs the tests in a temporary database on your Postgres |
| `bun db:generate` | Writes a migration after you change a table |
| `bun db:migrate` | Applies migrations |
| `bun db:studio` | Opens the database in a browser |
| `bun emojis` | Draws the icons listed in `scripts/emojis.ts` |
| `bun start` | Production: applies migrations, then runs every bot and restarts one that crashes |

## Another bot in the same repo

Copy `apps/bot` to `apps/music`, and change the `name` in its `package.json` and `main.ts`. Give it a token of its own, such as `MUSIC_TOKEN`, in `main.ts` and `.env`. Then run `bun install`.

`bun gw make` writes into `apps/bot`: change `paths.bot` in `groundwork.config.json` to write into the other one. `bun dev` and `bun start` run both, each in its own process. They share the packages, the database and the server settings, including the prefix, so keep each command in only one of them: both would answer `!ping`.

## Deploy

On any machine with Docker, with `.env` filled in:

```sh
docker compose up -d --build
```

That runs Postgres and the bot, applies migrations on each start, and restarts both after a reboot. Set `POSTGRES_PASSWORD` in `.env` before the first start, with letters and digits only, since it becomes part of a URL. Postgres is only reachable from the machine itself.

Without Docker, `bun install --production && bun start` with a `DATABASE_URL` does the same. Run it under systemd or whatever keeps your processes alive.

## Make it yours

This README and its pictures come along when you create a bot. Replace the README, and delete `docs/` and `tools/`. Then change the name and the author in `package.json`, and the framework's texts in `packages/@vante/core/src/strings.ts` if your bot isn't in English.

## Documentation

| Guide | What's inside |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | How a file becomes a command, which kind of button to use when, settings, jobs, plugins and tests |
| [groundwork for bots](https://github.com/kaanxsrd/groundwork/blob/main/docs/backend.md) | Recipes for cooldowns, temporary bans, raids, leaderboards and webhooks |
| [Pictures](tools/readme-images/index.ts) | How the images on this page are drawn from what the bot really answers |

## License

[GNU General Public License v3.0](LICENSE) © Vante. The icons are [Phosphor](https://phosphoricons.com), under the [MIT License](assets/emojis/README.md).

<div align="center">
<br>
<sub>Built for everyone who has ever copied their last bot to start the next one.</sub>
</div>
