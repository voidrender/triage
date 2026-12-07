import { resolveConfig } from "./config.js";
import { readCredentials, type Credentials } from "./credentials.js";
import { startBot } from "./discord.js";
import { createOctokitTracker } from "./github.js";

let credentials: Credentials;
try {
  credentials = readCredentials(process.env);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const config = await resolveConfig(process.env);
const tracker = createOctokitTracker(credentials.github.token);
const client = await startBot(config, { discordToken: credentials.discordToken, tracker });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void client.destroy().then(() => process.exit(0));
  });
}
