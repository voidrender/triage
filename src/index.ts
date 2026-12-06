import { loadConfig } from "./config.js";
import { startBot } from "./discord.js";

const discordToken = process.env.DISCORD_TOKEN;
const githubToken = process.env.GITHUB_TOKEN;
if (!discordToken || !githubToken) {
  console.error("Set DISCORD_TOKEN and GITHUB_TOKEN before starting the bot.");
  process.exit(1);
}

const config = await loadConfig(process.env.TRIAGE_CONFIG ?? "./config.json");
const client = await startBot(config, { discordToken, githubToken });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void client.destroy().then(() => process.exit(0));
  });
}
