import { describe, expect, it } from "vitest";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig, resolveConfig } from "../src/config.js";

const full = {
  guildId: "1",
  forums: [
    {
      channelId: "2",
      repo: "owner/name",
      labels: ["bug"],
      tagLabels: { Desktop: "platform:desktop" },
      reply: { enabled: true, message: "Filed as {issueUrl}" },
    },
  ],
  relatedIssues: { limit: 3, minSimilarity: 0.5 },
};

describe("parseConfig", () => {
  it("parses a full config", () => {
    expect(parseConfig(full)).toEqual(full);
  });

  it("applies defaults", () => {
    const config = parseConfig({
      guildId: "1",
      forums: [{ channelId: "2", repo: "owner/name" }],
    });
    expect(config.forums[0]).toEqual({
      channelId: "2",
      repo: "owner/name",
      labels: [],
      tagLabels: {},
      reply: { enabled: false, message: "" },
    });
    expect(config.relatedIssues).toEqual({ limit: 5, minSimilarity: 0.4 });
  });

  it("fills in the similarity threshold when only the limit is set", () => {
    const config = parseConfig({
      guildId: "1",
      forums: [{ channelId: "2", repo: "owner/name" }],
      relatedIssues: { limit: 3 },
    });
    expect(config.relatedIssues).toEqual({ limit: 3, minSimilarity: 0.4 });
  });

  it("rejects a similarity threshold outside 0 to 1", () => {
    expect(() =>
      parseConfig({
        guildId: "1",
        forums: [{ channelId: "2", repo: "owner/name" }],
        relatedIssues: { minSimilarity: 1.5 },
      }),
    ).toThrow(/minSimilarity/);
  });

  it("rejects repo without owner/name", () => {
    expect(() =>
      parseConfig({ guildId: "1", forums: [{ channelId: "2", repo: "justname" }] }),
    ).toThrow(/repo/);
  });

  it("rejects empty forums array", () => {
    expect(() => parseConfig({ guildId: "1", forums: [] })).toThrow(/forums/);
  });

  it("rejects reply.enabled true with empty message", () => {
    expect(() =>
      parseConfig({
        guildId: "1",
        forums: [{ channelId: "2", repo: "o/r", reply: { enabled: true, message: "" } }],
      }),
    ).toThrow(/message/);
  });
});

describe("resolveConfig", () => {
  const json = JSON.stringify({ guildId: "1", forums: [{ channelId: "2", repo: "o/r" }] });

  it("reads TRIAGE_CONFIG_JSON when it is set", async () => {
    const config = await resolveConfig({ TRIAGE_CONFIG_JSON: json, TRIAGE_CONFIG: "/missing.json" });
    expect(config.forums[0]?.repo).toBe("o/r");
  });

  it("reads the file at TRIAGE_CONFIG otherwise", async () => {
    const dir = await mkdtemp(join(tmpdir(), "triage-"));
    const path = join(dir, "config.json");
    await writeFile(path, json);
    expect((await resolveConfig({ TRIAGE_CONFIG: path })).guildId).toBe("1");
  });

  it("names the variable when its JSON is malformed", async () => {
    await expect(resolveConfig({ TRIAGE_CONFIG_JSON: "{nope" })).rejects.toThrow(
      /TRIAGE_CONFIG_JSON/,
    );
  });
});
