export type GitHubCredentials = { kind: "token"; token: string };

export type Credentials = {
  discordToken: string;
  github: GitHubCredentials;
};

/**
 * Reads the bot's secrets from the environment. Throws an error that
 * names the missing variable.
 */
export function readCredentials(env: NodeJS.ProcessEnv): Credentials {
  const discordToken = env.DISCORD_TOKEN;
  if (!discordToken) throw new Error("Set DISCORD_TOKEN to the Discord bot token.");

  const token = env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GITHUB_TOKEN to a GitHub token that can create issues.");

  return { discordToken, github: { kind: "token", token } };
}
