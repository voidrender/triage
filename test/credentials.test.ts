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

  it("reads GitHub App credentials", () => {
    const key = "-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----\n";
    expect(
      readCredentials({ DISCORD_TOKEN: "d", GITHUB_APP_ID: "123", GITHUB_APP_PRIVATE_KEY: key }),
    ).toEqual({ discordToken: "d", github: { kind: "app", appId: "123", privateKey: key } });
  });

  it("prefers the GitHub App when GITHUB_TOKEN is also set", () => {
    const creds = readCredentials({
      DISCORD_TOKEN: "d",
      GITHUB_TOKEN: "g",
      GITHUB_APP_ID: "123",
      GITHUB_APP_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    });
    expect(creds.github.kind).toBe("app");
  });

  it("turns escaped newlines in the private key into real ones", () => {
    const creds = readCredentials({
      DISCORD_TOKEN: "d",
      GITHUB_APP_ID: "123",
      GITHUB_APP_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----",
    });
    expect(creds.github).toMatchObject({
      privateKey: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----",
    });
  });

  it("requires both app variables", () => {
    expect(() => readCredentials({ DISCORD_TOKEN: "d", GITHUB_APP_ID: "123" })).toThrow(
      /GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY/,
    );
  });

  it("rejects a private key that isn't PEM", () => {
    expect(() =>
      readCredentials({ DISCORD_TOKEN: "d", GITHUB_APP_ID: "123", GITHUB_APP_PRIVATE_KEY: "nope" }),
    ).toThrow(/\.pem/);
  });
});
