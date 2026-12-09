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
    .object({
      limit: z.number().int().min(0).max(20).default(5),
      minSimilarity: z.number().min(0).max(1).default(0.4),
    })
    .default({ limit: 5, minSimilarity: 0.4 }),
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

/**
 * Loads config from the environment. `TRIAGE_CONFIG_JSON` holds the JSON
 * itself and wins when set, which suits hosts that inject config as an
 * environment variable. Otherwise the file at `TRIAGE_CONFIG` is read,
 * defaulting to `./config.json`.
 */
export async function resolveConfig(env: NodeJS.ProcessEnv): Promise<Config> {
  const inline = env.TRIAGE_CONFIG_JSON;
  if (inline) {
    let raw: unknown;
    try {
      raw = JSON.parse(inline);
    } catch (error) {
      throw new Error("TRIAGE_CONFIG_JSON is not valid JSON", { cause: error });
    }
    return parseConfig(raw);
  }
  return loadConfig(env.TRIAGE_CONFIG ?? "./config.json");
}
