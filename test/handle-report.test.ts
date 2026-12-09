import { describe, expect, it, vi } from "vitest";
import type { ForumConfig } from "../src/config.js";
import type { IssueTracker } from "../src/github.js";
import { createReportHandler } from "../src/handle-report.js";
import { buildIssueBody } from "../src/issue-body.js";
import type { RelatedIssue, Report } from "../src/report.js";

const report: Report = {
  threadId: "111",
  threadUrl: "https://discord.com/channels/1/111",
  title: "Map editor crashes",
  body: "It crashes.",
  authorId: "222",
  authorName: "Rin",
  tags: ["Desktop", "Unmapped"],
  attachments: [],
};

const forum: ForumConfig = {
  channelId: "9",
  repo: "o/r",
  labels: ["bug", "platform:desktop"],
  tagLabels: { Desktop: "platform:desktop" },
  reply: { enabled: true, message: "Thanks {user}! Tracked as #{issueNumber}: {issueUrl}" },
};

const created: RelatedIssue = {
  number: 9,
  title: "Map editor crashes",
  url: "https://github.com/o/r/issues/9",
};
const related: RelatedIssue[] = [{ number: 3, title: "Editor crash", url: "u3" }];
const unrelated: RelatedIssue = { number: 8, title: "Crash opening a character sheet", url: "u8" };

function fakeTracker(overrides: Partial<IssueTracker> = {}) {
  const tracker = {
    findByMarker: vi.fn<IssueTracker["findByMarker"]>(async () => null),
    searchRelated: vi.fn<IssueTracker["searchRelated"]>(async () => [unrelated, ...related]),
    create: vi.fn<IssueTracker["create"]>(async () => created),
    listLabels: vi.fn<IssueTracker["listLabels"]>(async () => []),
    ...overrides,
  };
  return tracker;
}

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

function handlerWith(tracker: IssueTracker, relatedIssues = { limit: 5, minSimilarity: 0.4 }) {
  return createReportHandler({ tracker, relatedIssues, log });
}

describe("createReportHandler", () => {
  it("creates an issue with the report body and merged labels", async () => {
    const tracker = fakeTracker();
    const result = await handlerWith(tracker)(report, forum);
    expect(tracker.create).toHaveBeenCalledWith("o/r", {
      title: "Map editor crashes",
      body: buildIssueBody(report, related),
      labels: ["bug", "platform:desktop"],
    });
    expect(result).toMatchObject({ status: "created", issue: created });
  });

  it("searches a wider pool of candidates with the title keywords", async () => {
    const tracker = fakeTracker();
    await handlerWith(tracker)(report, forum);
    expect(tracker.searchRelated).toHaveBeenCalledWith("o/r", ["map", "editor", "crashes"], 30);
  });

  it("lists only candidates that meet the similarity threshold", async () => {
    const tracker = fakeTracker();
    await handlerWith(tracker)(report, forum);
    const body = vi.mocked(tracker.create).mock.calls[0]?.[1].body ?? "";
    expect(body).toContain("#3 Editor crash");
    expect(body).not.toContain("#8");
  });

  it("omits the related section when no candidate is close enough", async () => {
    const tracker = fakeTracker({ searchRelated: vi.fn(async () => [unrelated]) });
    await handlerWith(tracker)(report, forum);
    expect(vi.mocked(tracker.create).mock.calls[0]?.[1].body).not.toContain("### Possibly related");
  });

  it("skips the related search when the limit is zero", async () => {
    const tracker = fakeTracker();
    await handlerWith(tracker, { limit: 0, minSimilarity: 0.4 })(report, forum);
    expect(tracker.searchRelated).not.toHaveBeenCalled();
  });

  it("skips filing when the marker already exists", async () => {
    const existing = { number: 4, title: "old", url: "u4" };
    const tracker = fakeTracker({ findByMarker: vi.fn(async () => existing) });
    const result = await handlerWith(tracker)(report, forum);
    expect(result).toEqual({ status: "duplicate", issue: existing });
    expect(tracker.create).not.toHaveBeenCalled();
  });

  it("files once when the same thread arrives twice at the same time", async () => {
    const tracker = fakeTracker();
    const handle = handlerWith(tracker);
    const [first, second] = await Promise.all([handle(report, forum), handle(report, forum)]);
    expect(tracker.create).toHaveBeenCalledTimes(1);
    expect(first.status).toBe("created");
    expect(second).toEqual({ status: "duplicate", issue: created });
  });

  it("files once when the same thread arrives again later", async () => {
    const tracker = fakeTracker();
    const handle = handlerWith(tracker);
    await handle(report, forum);
    expect(await handle(report, forum)).toEqual({ status: "duplicate", issue: created });
    expect(tracker.create).toHaveBeenCalledTimes(1);
  });

  it("allows a retry after creating the issue fails", async () => {
    const create = vi
      .fn<IssueTracker["create"]>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(created);
    const handle = handlerWith(fakeTracker({ create }));
    await expect(handle(report, forum)).rejects.toThrow("boom");
    expect((await handle(report, forum)).status).toBe("created");
  });

  it("renders the reply when replies are enabled", async () => {
    const result = await handlerWith(fakeTracker())(report, forum);
    expect(result).toMatchObject({
      reply: "Thanks <@222>! Tracked as #9: https://github.com/o/r/issues/9",
    });
  });

  it("returns no reply when replies are disabled", async () => {
    const quiet = { ...forum, reply: { enabled: false, message: "x" } };
    const result = await handlerWith(fakeTracker())(report, quiet);
    expect(result).toMatchObject({ status: "created", reply: null });
  });

  it("skips the related search when the title has no keywords", async () => {
    const tracker = fakeTracker();
    await handlerWith(tracker)({ ...report, title: "It is a bug" }, forum);
    expect(tracker.searchRelated).not.toHaveBeenCalled();
    expect(tracker.create).toHaveBeenCalledOnce();
  });

  it("still files the issue when the related search fails", async () => {
    const tracker = fakeTracker({ searchRelated: vi.fn(async () => Promise.reject(new Error("rate limited"))) });
    const result = await handlerWith(tracker)(report, forum);
    expect(result.status).toBe("created");
    expect(vi.mocked(tracker.create).mock.calls[0]?.[1].body).not.toContain("### Possibly related");
    expect(log.warn).toHaveBeenCalled();
  });
});

describe("createReportHandler when GitHub rejects the issue", () => {
  it("files it again without labels after a validation error", async () => {
    const rejected = Object.assign(new Error("Validation Failed"), { status: 422 });
    const create = vi
      .fn<IssueTracker["create"]>()
      .mockRejectedValueOnce(rejected)
      .mockResolvedValueOnce(created);
    const result = await handlerWith(fakeTracker({ create }))(report, forum);
    expect(result.status).toBe("created");
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[1].labels).toEqual([]);
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("without labels"), rejected);
  });

  it("doesn't retry other failures", async () => {
    const create = vi.fn<IssueTracker["create"]>(async () =>
      Promise.reject(Object.assign(new Error("Server Error"), { status: 500 })),
    );
    await expect(handlerWith(fakeTracker({ create }))(report, forum)).rejects.toThrow("Server Error");
    expect(create).toHaveBeenCalledOnce();
  });
});

describe("createReportHandler when the duplicate check fails", () => {
  it("files the issue anyway and warns", async () => {
    const tracker = fakeTracker({ findByMarker: vi.fn(async () => Promise.reject(new Error("503"))) });
    const result = await handlerWith(tracker)(report, forum);
    expect(result.status).toBe("created");
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("111"), expect.any(Error));
  });
});
