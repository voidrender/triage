# Discord bug report triage bot

## Intent

Players report bugs in Discord forum channels. Those reports need to reach GitHub without someone copying them over by hand. The bot files one GitHub issue for each forum post, so every Discord report maps to exactly one issue. Filing a duplicate is fine because closing an issue is cheap. Attaching a report to the wrong issue is not fine, so the bot never merges reports.

## Goals

- Watch one or more forum channels in one guild.
- When a new post appears, open a GitHub issue that contains the post title, the body, the author, any attachments, and a link back to the thread.
- Search the repo for similar open issues and list the top few under a "Possibly related" heading in the new issue. These are hints for whoever triages and are never acted on.
- Optionally reply in the thread with a message the operator configures, such as "Thanks, this is tracked as #123".
- Never file the same thread twice, including across restarts and repeated Discord events.

## Non-goals

- Merging reports into existing issues or closing duplicates.
- Syncing later thread replies, edits, or issue status changes in either direction.
- Backfilling posts created while the bot was offline.
- Matching with an LLM. This can be added later as a separate step that ranks the candidates.

## Approaches considered

1. File the issue and do no matching. This is the simplest option, but triagers have to find duplicates without help.
2. **Chosen:** file the issue and list possible duplicates found with GitHub keyword search. A bad suggestion costs nothing because it is only a hint. It needs no extra services.
3. File the issue and have Claude rank the candidates. The suggestions are better, but it adds an API key and a cost per report. We will revisit this if keyword hints turn out to be noisy.

## Design

**Stack:** TypeScript on Node 26 (the current LTS line), pinned with `.nvmrc` and `engines`, pnpm, discord.js v14, and Octokit. It runs as a single long-lived process with no database.

**Config:** a `config.json` (path overridable by env) holds the non-secret settings. Secrets come from the environment: `DISCORD_TOKEN` and `GITHUB_TOKEN`, where the GitHub token is a fine-grained PAT with read and write access to Issues. Settings are validated at startup with zod.

```json
{
  "guildId": "123",
  "forums": [
    {
      "channelId": "456",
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

Each forum names its own repo, so different forums can file into different repos. `tagLabels` maps the forum tags applied to the post to GitHub labels. Reply placeholders are `{user}` (a mention), `{issueNumber}`, `{issueUrl}`, and `{title}`.

**Flow:**

1. The `ThreadCreate` event fires for a thread whose parent is a configured forum in the configured guild. Events where `newlyCreated` is false are ignored.
2. Fetch the starter message. It can arrive slightly after the thread, so the bot retries briefly.
3. Idempotency check: search the repo for an issue whose body contains the marker `<!-- discord-thread:<threadId> -->`. If one exists, stop.
4. Search for related issues with `repo:<repo> is:issue is:open <title keywords>`, limited to the configured count.
5. Create the issue. The body includes the reporter's display name and user ID, the thread link, the post body, attachment links (images inline), the "Possibly related" list, and the hidden marker.
6. If replies are enabled, post the rendered message in the thread.

Failures are logged with the thread ID. A failed reply does not undo the issue.

**Discord setup:** the bot needs the Guilds, GuildMessages, and MessageContent intents. MessageContent is privileged and has to be enabled in the developer portal. Channel permissions needed: View Channel, Read Message History, and Send Messages in Threads.

**Testing:** unit tests (vitest) cover body formatting, template rendering, tag-to-label mapping, and the flow handler with Discord and GitHub stubbed out.

## Left to the builder

- Keyword extraction for the related search, such as dropping stop words and short tokens.
- Logging format.
- Whether to ship a Dockerfile.
