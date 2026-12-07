import { describe, expect, it } from "vitest";
import { readCredentials } from "../src/credentials.js";

describe("readCredentials", () => {
  it("reads the Discord and GitHub tokens", () => {
    expect(readCredentials({ DISCORD_TOKEN: "d", GITHUB_TOKEN: "g" })).toEqual({
      discordToken: "d",
      github: { kind: "token", token: "g" },
    });
  });

  it("requires DISCORD_TOKEN", () => {
    expect(() => readCredentials({ GITHUB_TOKEN: "g" })).toThrow(/DISCORD_TOKEN/);
  });

  it("requires GitHub credentials", () => {
    expect(() => readCredentials({ DISCORD_TOKEN: "d" })).toThrow(/GITHUB_TOKEN/);
  });
});
