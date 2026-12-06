import { readFile } from "node:fs/promises";
import { z } from "zod";

const replySchema = z
  .object({
    enabled: z.boolean().default(false),
    message: z.string().default(""),
  })
  .refine((reply) => !reply.enabled || reply.message.trim().length > 0, {
    message: "reply.message is required when reply.enabled is true",
    path: ["message"],
  });

const forumSchema = z.object({
  channelId: z.string().min(1),
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "repo must look like owner/name"),
  labels: z.array(z.string().min(1)).default([]),
  tagLabels: z.record(z.string(), z.string().min(1)).default({}),
  reply: replySchema.default({ enabled: false, message: "" }),
});

const configSchema = z.object({
  guildId: z.string().min(1),
  forums: z.array(forumSchema).min(1, "forums must list at least one forum channel"),
  relatedIssues: z
    .object({ limit: z.number().int().min(0).max(20).default(5) })
    .default({ limit: 5 }),
});

export type Config = z.infer<typeof configSchema>;
export type ForumConfig = z.infer<typeof forumSchema>;

/**
 * Validates raw config data and fills in defaults.
 * Throws an error that lists every problem with its path.
 */
export function parseConfig(raw: unknown): Config {
  const result = configSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid config:\n${problems}`);
  }
  return result.data;
}

/**
 * Reads and validates the JSON config file at the given path.
 */
export async function loadConfig(path: string): Promise<Config> {
  const text = await readFile(path, "utf8");
  return parseConfig(JSON.parse(text));
}
