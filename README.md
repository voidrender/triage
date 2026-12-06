# triage

A Discord bot that turns forum posts into GitHub issues. Each new post in a watched forum channel becomes one issue. The issue holds the post's title, text, author, attachments, and a link back to the thread.

The bot never merges reports. Before filing, it searches the repo for open issues with similar titles and lists them under "Possibly related" so whoever triages can close duplicates. It can also reply in the thread to tell the reporter where their report went.

## Requirements

- Node 26 or later
- pnpm
- A Discord application with a bot user
- A GitHub token that can create issues in each target repo

## Discord setup

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications) and add a bot. Copy its token.
2. On the **Bot** page, turn on **Message Content Intent**. Without it the bot can read thread titles but not post text.
3. Invite the bot to your server with the `bot` scope. In each watched forum it needs **View Channel**, **Read Message History**, and **Send Messages in Threads**. It only needs the last one if replies are on.
4. Turn on Developer Mode in Discord (User Settings, Advanced) so you can right-click the server and each forum channel and copy their IDs.

## GitHub setup

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with access to each target repo and the **Issues: Read and write** permission. Any labels you configure have to exist in the repo already.

## Configuration

Secrets come from environment variables:

| Variable | Purpose |
|---|---|
| `DISCORD_TOKEN` | Bot token |
| `GITHUB_TOKEN` | GitHub token |
| `TRIAGE_CONFIG` | Path to the config file. Defaults to `./config.json` |
| `TRIAGE_CONFIG_JSON` | The config JSON itself. When set, the bot uses it and ignores `TRIAGE_CONFIG` |

Everything else lives in the config. Locally, copy `config.example.json` to `config.json` and fill it in. On a host that injects settings as environment variables, put the same JSON in `TRIAGE_CONFIG_JSON` instead:

```json
{
  "guildId": "123456789012345678",
  "forums": [
    {
      "channelId": "123456789012345678",
      "repo": "owner/name",
      "labels": ["bug", "from-discord"],
      "tagLabels": { "Desktop": "platform:desktop" },
      "reply": {
        "enabled": true,
        "message": "Thanks {user}! This is tracked as {issueUrl}."
      }
    }
  ],
  "relatedIssues": { "limit": 5 }
}
```

| Field | Default | Meaning |
|---|---|---|
| `guildId` | | The server to watch |
| `forums[].channelId` | | A forum channel to watch |
| `forums[].repo` | | Where its issues go, as `owner/name` |
| `forums[].labels` | `[]` | Labels added to every issue from this forum |
| `forums[].tagLabels` | `{}` | Maps forum tag names to GitHub labels |
| `forums[].reply.enabled` | `false` | Whether to reply in the thread |
| `forums[].reply.message` | | The reply text. Required when replies are on |
| `relatedIssues.limit` | `5` | How many related issues to list. `0` turns the search off |

The reply message can use these placeholders:

| Placeholder | Becomes |
|---|---|
| `{user}` | A mention of the reporter |
| `{issueNumber}` | The issue number |
| `{issueUrl}` | A link to the issue |
| `{title}` | The post title |

## Running

```sh
pnpm install
pnpm build
DISCORD_TOKEN=... GITHUB_TOKEN=... pnpm start
```

For development, `pnpm dev` runs the bot from source and restarts it when files change. `pnpm test`, `pnpm typecheck`, and `pnpm lint` run the checks.

## How duplicates are avoided

Each issue body ends with a hidden `<!-- discord-thread:<id> -->` comment. Before filing, the bot searches the repo for that comment and skips the post if it finds one. GitHub search can take a minute to index a new issue, so the bot also remembers every thread it has handled since it started.

## Limits

- Posts made while the bot is offline are not filed when it comes back.
- Later replies and edits in the thread are not copied to the issue, and closing the issue doesn't change anything in Discord.
- Posts by bots are ignored.
