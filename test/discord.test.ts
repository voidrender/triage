import { describe, expect, it } from "vitest";
import {
  fetchStarterMessage,
  tagNamesFor,
  toReport,
  type StarterMessage,
} from "../src/discord.js";

const message: StarterMessage = {
  cleanContent: "It crashes @Rin",
  author: { id: "222", bot: false, displayName: "rin_global" },
  member: { displayName: "Rin" },
  attachments: new Map([
    ["a", { name: "shot.png", url: "https://cdn/shot.png", contentType: "image/png" }],
  ]),
};

describe("fetchStarterMessage", () => {
  it("retries until the starter message is available", async () => {
    let calls = 0;
    const thread = {
      fetchStarterMessage: async () => {
        calls++;
        if (calls < 3) throw new Error("Unknown Message");
        return message;
      },
    };
    expect(await fetchStarterMessage(thread, { delayMs: 0 })).toBe(message);
    expect(calls).toBe(3);
  });

  it("gives up after the configured attempts", async () => {
    let calls = 0;
    const thread = {
      fetchStarterMessage: async (): Promise<StarterMessage | null> => {
        calls++;
        throw new Error("Unknown Message");
      },
    };
    expect(await fetchStarterMessage(thread, { attempts: 4, delayMs: 0 })).toBeNull();
    expect(calls).toBe(4);
  });
});

describe("toReport", () => {
  it("maps the thread and starter message to a report", () => {
    const thread = { id: "111", name: "Map editor crashes", url: "https://discord.com/channels/1/111" };
    expect(toReport(thread, message, ["Desktop"])).toEqual({
      threadId: "111",
      threadUrl: "https://discord.com/channels/1/111",
      title: "Map editor crashes",
      body: "It crashes @Rin",
      authorId: "222",
      authorName: "Rin",
      tags: ["Desktop"],
      attachments: [{ name: "shot.png", url: "https://cdn/shot.png", contentType: "image/png" }],
    });
  });

  it("falls back to the user's display name without a member", () => {
    const thread = { id: "1", name: "t", url: "u" };
    expect(toReport(thread, { ...message, member: null }, []).authorName).toBe("rin_global");
  });
});

describe("tagNamesFor", () => {
  const availableTags = [
    { id: "1", name: "Desktop" },
    { id: "2", name: "Mobile" },
  ];

  it("names the tags applied to a thread", () => {
    expect(tagNamesFor({ appliedTags: ["2"], parent: { availableTags } })).toEqual(["Mobile"]);
  });

  it("skips tags the parent no longer has", () => {
    expect(tagNamesFor({ appliedTags: ["9", "1"], parent: { availableTags } })).toEqual([
      "Desktop",
    ]);
  });

  it("returns nothing for a parent without tags", () => {
    expect(tagNamesFor({ appliedTags: [], parent: {} })).toEqual([]);
    expect(tagNamesFor({ appliedTags: ["1"], parent: null })).toEqual([]);
  });
});
