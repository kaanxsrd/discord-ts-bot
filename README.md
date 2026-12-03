# discord-ts-bot

A template for Discord bots on [Bun](https://bun.sh), in TypeScript. Clone it, put in a token, and write commands.

- **A file is a command.** `app/commands/(general)/ping.ts` is `/ping`, and the same goes for buttons, modals, context menus, events and crons.
- **One command, both ways.** Declare the options once: it works as `/purge 20` and as `!purge 20`, with the same code.
- **Components V2 replies** with a small builder, and panels that survive restarts without any handler code.
- **Postgres is the only service.** [Drizzle](https://orm.drizzle.team) for your tables, and [groundwork](https://github.com/kaanxsrd/groundwork) for server settings, durable jobs and the audit log. No Redis.
- **Hot reload** that swaps commands without reconnecting, and keeps the old version when you save a typo.
- **Testable without a token.** `bun test` runs the whole bot against a fake Discord and a real database.

## Start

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

## What's in it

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
```

Each example shows one thing:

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

How the pieces work, and when to use which, is in [ARCHITECTURE.md](ARCHITECTURE.md).

## A command

```ts
// apps/bot/src/app/commands/(fun)/dice.ts
import { Container, defineCommand, replay } from '@vante/core';

export default defineCommand({
	description: 'Rolls a die',
	options: [{ name: 'sides', type: 'integer', description: 'How many sides', min: 2, max: 1000 }],
	async execute(ctx) {
		const sides = ctx.options.getInteger('sides') ?? 6;
		const roll = 1 + Math.floor(Math.random() * sides);

		const again = replay('dice', ctx.user.id).button({ label: 'Roll again' }, { sides });
		await ctx.respond.reply(new Container().addHeading(`You rolled ${roll}`).addButtons(again));
	},
});
```

Save it. `bun dev` registers `/dice`, `!dice 20` works too, and the button needs nothing more.

## Commands

| | |
| --- | --- |
| `bun dev` | Runs the bot, and reloads `app/` when you save |
| `bun check` | Formats, lints and type-checks |
| `bun test` | Runs the tests in a temporary database on your Postgres |
| `bun db:generate` | Writes a migration after you change a table |
| `bun db:migrate` | Applies migrations |
| `bun db:studio` | Opens the database in a browser |
| `bun emojis` | Draws the icons listed in `scripts/emojis.ts` |
| `bun start` | Production: applies migrations, then runs every bot and restarts one that crashes |

## Another bot in the same repo

Copy `apps/bot` to `apps/music`, and change the `name` in its `package.json` and `main.ts`. Give it a token of its own, such as `MUSIC_TOKEN`, in `main.ts` and `.env`. Then run `bun install`.

`bun dev` and `bun start` run both, each in its own process. They share the packages, the database and the server settings, including the prefix, so keep each command in only one of them: both would answer `!ping`.

## Deploy

On any machine with Docker, with `.env` filled in:

```sh
docker compose up -d --build
```

That runs Postgres and the bot, applies migrations on each start, and restarts both after a reboot. Set `POSTGRES_PASSWORD` in `.env` before the first start, with letters and digits only, since it becomes part of a URL. Postgres is only reachable from the machine itself.

Without Docker, `bun install --production && bun start` with a `DATABASE_URL` does the same. Run it under systemd or whatever keeps your processes alive.

## License

[GPL-3.0](LICENSE). The icons are [Phosphor](https://phosphoricons.com), under [MIT](assets/emojis/README.md).
