import { setTimeout as sleep } from "node:timers/promises";
import { Client, Events, GatewayIntentBits } from "discord.js";
import type { Config, ForumConfig } from "./config.js";
import type { IssueTracker } from "./github.js";
import { createReportHandler } from "./handle-report.js";
import type { Report } from "./report.js";

/**
 * The parts of a discord.js Message that a report needs.
 */
export type StarterMessage = {
  cleanContent: string;
  author: { id: string; bot: boolean; displayName: string };
  member: { displayName: string } | null;
  attachments: { values(): Iterable<{ name: string; url: string; contentType: string | null }> };
};

/**
 * Fetches a thread's starter message, retrying because Discord can emit
 * the thread before the message exists. Returns null if it never shows up.
 */
export async function fetchStarterMessage<M extends StarterMessage>(
  thread: { fetchStarterMessage(): Promise<M | null> },
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<M | null> {
  const { attempts = 5, delayMs = 1000 } = opts;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const message = await thread.fetchStarterMessage();
      if (message) return message;
    } catch {
      // Not available yet. Try again after the delay.
    }
    if (attempt < attempts) await sleep(delayMs);
  }
  return null;
}

export function toReport(
  thread: { id: string; name: string; url: string },
  message: StarterMessage,
  tagNames: string[],
): Report {
  return {
    threadId: thread.id,
    threadUrl: thread.url,
    title: thread.name,
    body: message.cleanContent,
    authorId: message.author.id,
    authorName: message.member?.displayName ?? message.author.displayName,
    tags: tagNames,
    attachments: [...message.attachments.values()].map(({ name, url, contentType }) => ({
      name,
      url,
      contentType,
    })),
  };
}

/**
 * Names the tags applied to a thread. Forum and media channels both have
 * tags. Other parents have none, so their threads get an empty list.
 */
export function tagNamesFor(thread: {
  appliedTags: readonly string[];
  parent: object | null;
}): string[] {
  const parent = thread.parent;
  const available =
    parent && "availableTags" in parent
      ? (parent.availableTags as readonly { id: string; name: string }[])
      : [];
  return thread.appliedTags.flatMap((id) => available.find((tag) => tag.id === id)?.name ?? []);
}

/**
 * Logs in and starts filing reports from the configured forums.
 */
export async function startBot(
  config: Config,
  deps: { discordToken: string; tracker: IssueTracker },
): Promise<Client> {
  const forums = new Map<string, ForumConfig>(
    config.forums.map((forum) => [forum.channelId, forum]),
  );
  const handleReport = createReportHandler({
    tracker: deps.tracker,
    relatedLimit: config.relatedIssues.limit,
    log: console,
  });

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  client.on(Events.ThreadCreate, async (thread, newlyCreated) => {
    if (!newlyCreated || thread.guildId !== config.guildId) return;
    const forum = thread.parentId ? forums.get(thread.parentId) : undefined;
    if (!forum) return;

    try {
      const message = await fetchStarterMessage(thread);
      if (!message) {
        console.warn(`No starter message for thread ${thread.id}; skipping`);
        return;
      }
      if (message.author.bot) return;

      const result = await handleReport(toReport(thread, message, tagNamesFor(thread)), forum);
      if (result.status !== "created" || !result.reply) return;

      try {
        await thread.send({
          content: result.reply,
          allowedMentions: { users: [message.author.id] },
        });
      } catch (error) {
        console.error(`Filed the issue but could not reply in thread ${thread.id}`, error);
      }
    } catch (error) {
      console.error(`Failed to handle thread ${thread.id}`, error);
    }
  });

  // An "error" event with no listener crashes the process. discord.js
  // reconnects on its own, so logging is enough.
  client.on(Events.Error, (error) => {
    console.error("Discord client error", error);
  });

  client.once(Events.ClientReady, (ready) => {
    console.info(`Logged in as ${ready.user.tag}; watching ${forums.size} forum(s)`);
  });

  await client.login(deps.discordToken);
  return client;
}
