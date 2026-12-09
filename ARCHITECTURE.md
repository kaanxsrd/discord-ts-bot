# Architecture

How the template works, and which piece to use when. To get it running, see the [README](README.md).

## Packages

| Package | What's in it | May use |
| --- | --- | --- |
| `@vante/core` | `Bot`, the routers, replies, everything `app/` imports | the rest of `@vante`, `@repo/db`, `@plugin/emoji-sync` |
| `@vante/builders` | `defineCommand` and friends, options → slash command | types from core |
| `@vante/loaders` | Reads `app/` into definitions | types from core |
| `@vante/logs` | The logger | nothing |
| `@repo/db` | Tables, migrations, server settings, `gw` | `@repo/env`, `@vante/logs` |
| `@repo/env` | `parseEnv` | nothing |
| `@repo/utils` | `panel()`, `confirmAction()`, `pageButtons()`, durations | `@vante/core` |
| `@plugin/*` | Features that an app installs | anything above |

Nothing is built: Bun runs the TypeScript. `linker = "isolated"` in `bunfig.toml` means a package can only import what its own `package.json` lists.

## From a file to a command

The loader (`@vante/loaders`) imports every file in `app/`, and the path gives the name:

| Path in `app/` | Becomes |
| --- | --- |
| `commands/(general)/ping.ts` | command `ping`, category `general` |
| `commands/(utility)/remind/add.ts` | command `remind add`, so `/remind add` |
| `commands/(utility)/remind/index.ts` | command `remind`: gives `/remind` its description, runs as `!remind` |
| `components/reminder/cancel.ts` | component `reminder:cancel` |
| `contexts/report-message.ts` | context menu "Report Message" |
| `modals/report.ts` | modal `report` |

A folder in parentheses groups files and is never part of a name. Files and folders starting with `_` are skipped. Each file has one default export, made with its `define…` function. Two definitions with the same name, a taken alias, or a description that Discord wouldn't accept stop the start with a message.

Code that several files share goes in `app/utils/`, which the loader doesn't read. `#utils` always means this app's own.

## What happens when someone runs a command

1. **A router** resolves it. `CommandRouter` takes prefix messages, `InteractionRouter` takes slash commands, context menus and autocomplete. Both read the same definition.
2. **Options** are read into `ctx.options`. By prefix, they're taken in the order they're declared. The last text option takes the rest of the message, a reply to someone counts as naming them, and `min`, `max` and `choices` are checked as Discord does.
3. **The cooldown** is checked, per user and command, in memory.
4. **The context** is built: the base, and what the app's `context.ts` adds.
5. **Middleware** (`middleware.ts`) gets the context and the command's `execute`, and decides whether to call it. Permissions and `rootOnly` are checked here, once, for every command.
6. **`execute`** answers through `ctx.respond`, which works the same for a message and an interaction.

An error anywhere is logged, and the user gets a short notice. To send errors to a tracker, add a sink: see `Logger.addSink`.

## Buttons and menus: three ways

| | Use it for | Needs | Survives a restart |
| --- | --- | --- | --- |
| `replay()` | Running a command again with other options: pages, "again", pick another member | nothing | yes |
| A file in `app/components/` | Doing one thing: cancel this, approve that | the id in the customId, state in the database | yes |
| `panel()` from `@repo/utils` | Screens that share variables, such as a settings panel | handlers next to the command | no, it expires |

Start with `replay()`, and go down the table when it isn't enough.

- **Who may click.** `replay()` and `panel()` only listen to whoever ran the command. A component in `app/components/` listens to everyone who sees the message, and middleware doesn't run for it, so check `ctx.user` there when it matters. `reminder/cancel.ts` does.
- **Ids.** The longest match wins: `shop:buy:42` goes to `shop:buy` with `params: ['42']` before it goes to `shop`. Keep the ids of panels and components different, or both handle the same click.
- **Three seconds.** Discord gives up on a click after that. If your handler hasn't answered in time, the framework acknowledges it and your later `reply` or `update` still arrives. `showModal` can't be late, so do it first.
- **A click that nobody handles**, such as one on an expired panel, gets an answer saying so.

## Modals

A modal's form and its handler are one definition, so `ctx.fields.reason` is typed from the field called `reason`. Values in `params` travel in the customId: an open modal survives a restart, but they can't contain `:`, and everything together has to fit in 100 characters.

Open one with `ctx.respond.showModal(modal, params)`, or `interaction.showModal(toModalBuilder(modal, params, prefill))` from a panel. A prefix command can't open a modal; mark the command `slashOnly`.

## Replies

`Container` builds a Components V2 message: each `add…` call adds one part, in order. Pass it to `ctx.respond.reply()`, or spread `container.toMessage()` into `channel.send()`. It refuses a message over Discord's limits (40 components, 4,000 characters in total) where you build it. Mentions in it don't ping unless you set `allowedMentions`.

`BotSuccessMessage`, `BotErrorMessage` and the others are one-line answers with an emoji and a colour. `logCard` and `sendLog` are for log channels.

The framework's own texts are in `packages/@vante/core/src/strings.ts`. Translate them there.

## Settings, jobs and the audit log

These are [groundwork](https://github.com/kaanxsrd/groundwork), set up in `packages/@repo/db/src/groundwork.ts`. Its [guide for bots](https://github.com/kaanxsrd/groundwork/blob/main/docs/backend.md) has recipes for cooldowns, temporary bans, raids, leaderboards and more.

- **A server setting** is a line in `packages/@repo/db/src/settings.ts`, with its default. Only what a server changed is stored, so there's nothing to migrate. Read it with `ctx.settings`, or `bot.settings.get(guildId)` in an event, and change it with `bot.settings.patch(guildId, …, { actor })`. Each change is in the audit log. Another process sees a change within 30 seconds.
- **Something that must happen later** is a job. `setTimeout` is lost on a restart. `@plugin/reminders` shows how: the row and the job are written in one transaction, and the job is tried again if it fails.
- **Something that happens regularly** is either a cron or a schedule:

  | | `app/crons/` | `gw.jobs.schedule()` |
  | --- | --- | --- |
  | Missed while the bot was down | skipped | runs when it's back |
  | Fails | logged | tried again |
  | Two processes define it | both run it | one runs it |
  | Time zone | the machine's, or `timezone` | UTC, or `timezone` |

- **Another groundwork module** needs its table: add its name in `packages/@repo/db/src/schema/groundwork.ts`, then run `bun db:generate` and `bun db:migrate`. Rate limits, API keys and idempotency also need `GROUNDWORK_SECRET`.

## Plugins

A feature that several commands use, or several bots, is a package in `packages/@plugin/`. It exports a function for `plugins` in `main.ts`, which attaches something to the bot:

```ts
declare module '@vante/core' {
	interface Bot {
		readonly reminders: ReminderManager;
	}
}

export function reminders() {
	return (bot: Bot) => void Object.assign(bot, { reminders: new ReminderManager(bot) });
}
```

After that, `bot.reminders` is there in every command, event and cron. `bun gw make plugin <name>` writes a new one, with a job or a schedule if you like, and lists it in the app's `package.json` and `main.ts`. The type is visible to every app in the repo, but the value only exists in the ones that list the plugin.

Plugins are installed before login. Define jobs then, and don't touch Discord until they run.

## Tables

Add a table in `packages/@repo/db/src/schema/`, export it from `index.ts`, and run `bun db:generate`. Read the migration it writes, then run `bun db:migrate`.

Use `timestamp('…', { withTimezone: true })`. Without the time zone, drizzle misreads what Bun's driver returns on any machine that isn't in UTC.

## Emojis

An image in `assets/emojis/` becomes an application emoji. `bun dev` and `bun check` write its name into a typed list, and the bot uploads new and changed files when it starts. Use `appEmojis.<name>` in text and `componentEmoji('<name>')` on a button. Read them while building a message: before the first sync they're Unicode stand-ins from `placeholders.ts`.

The bot only deletes emojis it uploaded itself. One you added in the Developer Portal stays.

## Slash commands

When it starts, the bot compares its commands with Discord's and sends only the differences. An app that defines no commands at all doesn't delete the registered ones, since that's usually a wrong token. Set `SYNC_ALLOW_WIPE=1` if you mean it.

Commands are registered for servers, not DMs, because the routers only handle servers. `permissions` also hides a command from members who couldn't use it. A server's admins can change that under Integrations, so middleware checks again.

## Running

`scripts/supervise.ts` starts each app in its own process. It restarts one that crashes, with a growing wait, but not one that ended because of its configuration: a missing variable, a refused token, or an intent that isn't turned on. On Ctrl-C or SIGTERM, each bot stops taking jobs, finishes the ones it's running, and disconnects.

In development, `Bot.reload()` runs when a file in `app/` changes. It reads everything again, including helpers, checks it, and swaps it in. If that fails, the running version stays. A change in `packages/` or `main.ts` needs a restart.

## Tests

`tests/support/discord.ts` is a small Discord on localhost: a gateway and the REST routes the bot uses. A test sends it a message, a slash command or a click, and looks at what the bot answered:

```ts
const answer = await discord.slash(alice, 'ping').edit();
expect(textOf(answer)).toContain('Pong!');
```

The database is a new one on the server in `DATABASE_URL`, dropped afterwards, so your development data is safe.
