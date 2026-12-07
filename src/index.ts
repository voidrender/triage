import { warnAboutMissingLabels } from "./check-labels.js";
import { resolveConfig } from "./config.js";
import { readCredentials } from "./credentials.js";
import { startBot } from "./discord.js";
import { createTracker } from "./github-app.js";

async function main() {
  const credentials = readCredentials(process.env);
  const config = await resolveConfig(process.env);
  const tracker = await createTracker(
    credentials.github,
    config.forums.map((forum) => forum.repo),
  );
  await warnAboutMissingLabels(tracker, config.forums, console);
  return startBot(config, { discordToken: credentials.discordToken, tracker });
}

let client: Awaited<ReturnType<typeof main>>;
try {
  client = await main();
} catch (error) {
  // Startup problems are configuration problems, so print the message
  // alone. DEBUG=1 prints the full error with its cause.
  console.error(process.env.DEBUG ? error : (error as Error).message);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void client.destroy().then(() => process.exit(0));
  });
}
