import { describe, expect, it, vi } from "vitest";
import { warnAboutMissingLabels } from "../src/check-labels.js";
import type { ForumConfig } from "../src/config.js";
import type { IssueTracker } from "../src/github.js";

function forum(overrides: Partial<ForumConfig>): ForumConfig {
  return {
    channelId: "1",
    repo: "o/r",
    labels: [],
    tagLabels: {},
    reply: { enabled: false, message: "" },
    ...overrides,
  };
}

function trackerWithLabels(labels: Record<string, string[]>) {
  const listLabels = vi.fn(async (repo: string) => labels[repo] ?? []);
  return { tracker: { listLabels } as unknown as IssueTracker, listLabels };
}

describe("warnAboutMissingLabels", () => {
  it("names configured labels the repo doesn't have", async () => {
    const { tracker } = trackerWithLabels({ "o/r": ["bug"] });
    const log = { warn: vi.fn() };
    await warnAboutMissingLabels(
      tracker,
      [forum({ labels: ["bug", "from-discord"], tagLabels: { Desktop: "platform:desktop" } })],
      log,
    );
    expect(log.warn).toHaveBeenCalledOnce();
    expect(log.warn.mock.calls[0]?.[0]).toContain("o/r");
    expect(log.warn.mock.calls[0]?.[0]).toContain("from-discord, platform:desktop");
  });

  it("matches label names without regard to case", async () => {
    const { tracker } = trackerWithLabels({ "o/r": ["Bug"] });
    const log = { warn: vi.fn() };
    await warnAboutMissingLabels(tracker, [forum({ labels: ["bug"] })], log);
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("checks each repo once", async () => {
    const { tracker, listLabels } = trackerWithLabels({ "o/r": ["bug"], "o/s": ["bug"] });
    await warnAboutMissingLabels(
      tracker,
      [
        forum({ labels: ["bug"] }),
        forum({ channelId: "2", labels: ["bug"] }),
        forum({ channelId: "3", repo: "o/s", labels: ["bug"] }),
      ],
      { warn: vi.fn() },
    );
    expect(listLabels.mock.calls.map(([repo]) => repo)).toEqual(["o/r", "o/s"]);
  });

  it("skips repos with no labels configured", async () => {
    const { tracker, listLabels } = trackerWithLabels({});
    await warnAboutMissingLabels(tracker, [forum({})], { warn: vi.fn() });
    expect(listLabels).not.toHaveBeenCalled();
  });

  it("warns and carries on when the labels can't be listed", async () => {
    const tracker = {
      listLabels: vi.fn(async () => Promise.reject(new Error("403"))),
    } as unknown as IssueTracker;
    const log = { warn: vi.fn() };
    await warnAboutMissingLabels(tracker, [forum({ labels: ["bug"] })], log);
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("o/r"), expect.any(Error));
  });
});
