export type GitHubCredentials =
  | { kind: "token"; token: string }
  | { kind: "app"; appId: string; privateKey: string };

export type Credentials = {
  discordToken: string;
  github: GitHubCredentials;
};

/**
 * Reads the bot's secrets from the environment. Throws an error that
 * names the missing variable.
 *
 * GitHub access comes from a GitHub App when `GITHUB_APP_ID` or
 * `GITHUB_APP_PRIVATE_KEY` is set, and from `GITHUB_TOKEN` otherwise.
 */
export function readCredentials(env: NodeJS.ProcessEnv): Credentials {
  const discordToken = env.DISCORD_TOKEN;
  if (!discordToken) throw new Error("Set DISCORD_TOKEN to the Discord bot token.");
  return { discordToken, github: readGitHubCredentials(env) };
}

function readGitHubCredentials(env: NodeJS.ProcessEnv): GitHubCredentials {
  const appId = env.GITHUB_APP_ID;
  const rawKey = env.GITHUB_APP_PRIVATE_KEY;

  if (appId || rawKey) {
    if (!appId || !rawKey) {
      throw new Error("Set both GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY to use a GitHub App.");
    }
    // Some hosts can only store one-line values, so accept \n escapes.
    const privateKey = rawKey.replaceAll("\\n", "\n");
    if (!privateKey.includes("-----BEGIN")) {
      throw new Error("GITHUB_APP_PRIVATE_KEY must hold the contents of the app's .pem file.");
    }
    return { kind: "app", appId, privateKey };
  }

  const token = env.GITHUB_TOKEN;
  if (!token) {
    throw new Error("Set GITHUB_TOKEN, or GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY.");
  }
  return { kind: "token", token };
}
