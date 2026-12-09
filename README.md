# triage

A Discord bot that turns forum posts into GitHub issues. Each new post in a watched forum or media channel becomes one issue. The issue holds the post's title, text, author, attachments, and a link back to the thread.

The bot never merges reports. Before filing, it searches the repo for open issues with similar titles and lists the close matches under "Possibly related" so whoever triages can close duplicates. When nothing is close enough, the section is left out. It can also reply in the thread to tell the reporter where their report went.

## Requirements

- Node 26 or later
- pnpm
- A Discord application with a bot user
- A GitHub App installed on each target repo, or a GitHub token that can create issues there

## Discord setup

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications) and add a bot. Copy its token.
2. On the **Bot** page, turn on **Message Content Intent**. Without it the bot can read thread titles but not post text.
3. Invite the bot to your server by opening this URL with your application ID (on the **General Information** page) filled in:
   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_APPLICATION_ID&scope=bot&permissions=274877973504
   ```
   The permissions are **View Channel**, **Read Message History**, and **Send Messages in Threads**. The bot only needs the last one if replies are on. The invite also gives the bot a role named after it, which you can add to private channels.
4. Turn on Developer Mode in Discord (User Settings, Advanced) so you can right-click the server and each watched channel and copy their IDs.

If the bot shows up under Server Settings > Integrations but not under Members, it was added without the `bot` scope. That can happen with the default install link on the developer portal's **Installation** page. Invite it again with the URL above. If the invite fails, turn off **Requires OAuth2 Code Grant** on the **Bot** page.

## GitHub setup

The bot can sign in to GitHub as a GitHub App or with a personal access token. With an app, issues are filed by the app's bot user, such as `triage[bot]`. With a token, they're filed by the token's owner.

**GitHub App**

1. Create an app under your account or organization (Settings > Developer settings > GitHub Apps). It needs **Issues: Read and write** under repository permissions. Turn off **Webhook**, because the bot doesn't use it. To file into an organization's repos from an app on your personal account, set **Where can this GitHub App be installed?** to **Any account**.
2. Note the **App ID** on the app's page, then generate a private key. GitHub downloads it as a `.pem` file.
3. Install the app on each repo the bot files to.
4. Set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY`.

At startup the bot checks that GitHub accepts the app's credentials and that the app is installed on every configured repo. It exits with an error if either check fails.

**Personal access token**

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with access to each target repo and the **Issues: Read and write** permission, and set `GITHUB_TOKEN`.

Either way, create the labels you configure in the repo first. GitHub creates a missing label when the caller can push to the repo and leaves it off otherwise, so the bot warns at startup about any configured label the repo doesn't have. If GitHub rejects an issue because of its labels, the bot files it without them.

## Configuration

Secrets come from environment variables:

| Variable | Purpose |
|---|---|
| `DISCORD_TOKEN` | Bot token |
| `GITHUB_APP_ID` | The GitHub App's ID |
| `GITHUB_APP_PRIVATE_KEY` | The contents of the app's `.pem` file. Newlines can be written as `\n` |
| `GITHUB_TOKEN` | A GitHub token. Ignored when the app variables are set |
| `TRIAGE_CONFIG` | Path to the config file. Defaults to `./config.json` |
| `TRIAGE_CONFIG_JSON` | The config JSON itself. When set, the bot uses it and ignores `TRIAGE_CONFIG` |
| `DEBUG` | When set, startup errors print with their full stack and cause instead of one line |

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
  "relatedIssues": { "limit": 5, "minSimilarity": 0.4 }
}
```

| Field | Default | Meaning |
|---|---|---|
| `guildId` | | The server to watch |
| `forums[].channelId` | | A forum or media channel to watch |
| `forums[].repo` | | Where its issues go, as `owner/name` |
| `forums[].labels` | `[]` | Labels added to every issue from this forum |
| `forums[].tagLabels` | `{}` | Maps the channel's tag names to GitHub labels |
| `forums[].reply.enabled` | `false` | Whether to reply in the thread |
| `forums[].reply.message` | | The reply text. Required when replies are on |
| `relatedIssues.limit` | `5` | The most related issues to list. `0` turns the search off |
| `relatedIssues.minSimilarity` | `0.4` | How alike two titles must be, from `0` to `1`, before an issue is listed. The score is the share of keywords the titles have in common, counting word forms like "crash" and "crashes" as one. Raise it if unrelated issues show up; lower it if real duplicates are missed |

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

With a GitHub App, pass the key file's contents:

```sh
DISCORD_TOKEN=... GITHUB_APP_ID=... GITHUB_APP_PRIVATE_KEY="$(cat app.pem)" pnpm start
```

To keep the secrets in a git-ignored `.env` file instead, run `node --env-file=.env dist/index.js`. Variables already set in your shell take precedence over the file.

For development, `pnpm dev` runs the bot from source and restarts it when files change. It doesn't read `.env`. `pnpm test`, `pnpm typecheck`, and `pnpm lint` run the checks.

Don't run a local copy with the same Discord token as a deployed one. Both would file every post.

## Docker

CI publishes an image for `linux/amd64` and `linux/arm64` to `ghcr.io/voidrender/triage` after the checks pass. It gets these tags:

| Tag | Published for |
|---|---|
| `main` | The latest commit on `main` |
| `sha-<commit>` | Every commit on `main` and every release tag |
| `1.2.3`, `1.2`, `latest` | A release tag such as `v1.2.3` |

Deploy a `sha-` or version tag so you know exactly what is running. To build the image yourself:

```sh
docker build -t triage .
docker run -e DISCORD_TOKEN=... -e GITHUB_TOKEN=... -e TRIAGE_CONFIG_JSON="$(cat config.json)" triage
```

The image doesn't include `config.json`, so the same image works in every environment. To use a file instead of the variable, mount it and point `TRIAGE_CONFIG` at it:

```sh
docker run -v "$PWD/config.json:/config.json:ro" -e TRIAGE_CONFIG=/config.json -e DISCORD_TOKEN=... -e GITHUB_TOKEN=... triage
```

## Deploying to AWS ECS

The bot holds an open connection to Discord and accepts no incoming traffic, so it runs as an ECS service on Fargate with no load balancer and no open ports.

1. Use the published image, or push your own build to ECR. If the GHCR package is private, ECS needs a GitHub token with the `read:packages` scope, stored in Secrets Manager and set as the container's repository credentials.
2. Store `DISCORD_TOKEN` and the GitHub credentials (`GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY`, or `GITHUB_TOKEN`) in Secrets Manager, and the config JSON in an SSM Parameter Store parameter.
3. In the task definition, list each of them under the container's `secrets`, with `TRIAGE_CONFIG_JSON` as the name for the parameter. The task execution role needs permission to read them.
4. Create the service with `desiredCount: 1`, `minimumHealthyPercent: 0`, and `maximumPercent: 100`.

Run exactly one task. Every running copy receives every new post, and the copies don't share their record of handled threads, so two tasks can file the same post twice. The deployment settings above stop the old task before starting the new one. A post made during those few seconds isn't filed.

To change the config, edit the SSM parameter and force a new deployment of the service. The bot reads its config only at startup.

## How report text is handled

Report text goes into the issue as Markdown, with a few changes so it can't cause side effects on GitHub:

- `@name` gets a zero-width space after the `@`, so nobody on GitHub is notified.
- `#123` gets the same treatment, so the report doesn't cross-reference whatever issue has that number.
- `<!--` is escaped, and an unclosed code fence is closed at the end of the report, so the text can't hide the sections after it.
- Code spans and fenced blocks are left as written.
- Reports too long for GitHub's 65,536 character limit are cut short with a note pointing to the thread.

## How duplicates are avoided

Each issue body ends with a hidden `<!-- discord-thread:<id> -->` comment. Before filing, the bot searches the repo for that comment and skips the post if it finds one. GitHub search can take a minute to index a new issue, so the bot also remembers every thread it has handled since it started.

## Limits

- Posts made while the bot is offline are not filed when it comes back.
- Later replies and edits in the thread are not copied to the issue, and closing the issue doesn't change anything in Discord.
- Posts by bots are ignored.

## License

[MIT](LICENSE)
