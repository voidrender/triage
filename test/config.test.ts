import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/config.js";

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
  relatedIssues: { limit: 3 },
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
    expect(config.relatedIssues).toEqual({ limit: 5 });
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
