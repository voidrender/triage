import { describe, expect, it } from "vitest";
import { buildIssueBody, threadMarker } from "../src/issue-body.js";
import type { Report } from "../src/report.js";

const report: Report = {
  threadId: "111",
  threadUrl: "https://discord.com/channels/1/111",
  title: "Map editor crashes",
  body: "It crashes when I open the map editor.",
  authorId: "222",
  authorName: "Rin",
  tags: [],
  attachments: [],
};

describe("threadMarker", () => {
  it("formats the hidden marker", () => {
    expect(threadMarker("111")).toBe("<!-- discord-thread:111 -->");
  });
});

describe("buildIssueBody", () => {
  it("credits the reporter and links the thread", () => {
    const body = buildIssueBody(report, []);
    expect(body).toContain("Reported by **Rin** (Discord ID 222)");
    expect(body).toContain("[View thread](https://discord.com/channels/1/111)");
  });

  it("includes the report text under a heading", () => {
    expect(buildIssueBody(report, [])).toContain(
      "### Report\n\nIt crashes when I open the map editor.",
    );
  });

  it("renders image attachments inline and others as links", () => {
    const body = buildIssueBody(
      {
        ...report,
        attachments: [
          { name: "shot.png", url: "https://cdn/shot.png", contentType: "image/png" },
          { name: "log.txt", url: "https://cdn/log.txt", contentType: "text/plain" },
          { name: "dump", url: "https://cdn/dump", contentType: null },
        ],
      },
      [],
    );
    expect(body).toContain("### Attachments");
    expect(body).toContain("![shot.png](https://cdn/shot.png)");
    expect(body).toContain("- [log.txt](https://cdn/log.txt)");
    expect(body).toContain("- [dump](https://cdn/dump)");
  });

  it("keeps attachment links intact when names have brackets or parentheses", () => {
    const body = buildIssueBody(
      {
        ...report,
        attachments: [
          { name: "shot [1].png", url: "https://cdn/shot_(1).png", contentType: "image/png" },
          { name: "log).txt", url: "https://cdn/my log.txt", contentType: "text/plain" },
        ],
      },
      [],
    );
    expect(body).toContain("![shot \\[1\\].png](https://cdn/shot_%281%29.png)");
    expect(body).toContain("- [log).txt](https://cdn/my%20log.txt)");
  });

  it("omits the attachments section when there are none", () => {
    expect(buildIssueBody(report, [])).not.toContain("### Attachments");
  });

  it("lists related issues", () => {
    const body = buildIssueBody(report, [
      { number: 12, title: "Editor crash on load", url: "https://github.com/o/r/issues/12" },
      { number: 40, title: "Map freeze", url: "https://github.com/o/r/issues/40" },
    ]);
    expect(body).toContain("### Possibly related\n\n- #12 Editor crash on load\n- #40 Map freeze");
  });

  it("omits the related section when there are none", () => {
    expect(buildIssueBody(report, [])).not.toContain("### Possibly related");
  });

  it("ends with the thread marker", () => {
    expect(buildIssueBody(report, []).endsWith("<!-- discord-thread:111 -->")).toBe(true);
  });

  it("uses a placeholder for an empty body", () => {
    expect(buildIssueBody({ ...report, body: "  " }, [])).toContain("_No text provided._");
  });

  it("breaks @mentions so GitHub doesn't notify anyone", () => {
    const body = buildIssueBody({ ...report, body: "ping @alice and @bob-x, mail a@b.com" }, []);
    expect(body).toContain("ping @​alice and @​bob-x");
    expect(body).toContain("a@b.com");
    expect(body).not.toMatch(/(^|[^\w])@(?=[\w-])/);
  });

  it("breaks @mentions in the reporter name", () => {
    expect(buildIssueBody({ ...report, authorName: "@octocat" }, [])).toContain(
      "**@​octocat**",
    );
  });

  it("leaves @ signs inside code alone", () => {
    const body = buildIssueBody(
      { ...report, body: "Run `npm i @types/node`:\n```\n@decorator\n```\nthanks @bob" },
      [],
    );
    expect(body).toContain("`npm i @types/node`");
    expect(body).toContain("```\n@decorator\n```");
    expect(body).toContain("thanks @​bob");
  });

  it("treats an unclosed code fence as code to the end", () => {
    const body = buildIssueBody({ ...report, body: "@ann said\n```\n@decorator" }, []);
    expect(body).toContain("@​ann said");
    expect(body).toContain("```\n@decorator");
  });

  it("breaks #123 references so GitHub doesn't link other issues", () => {
    const body = buildIssueBody(
      { ...report, body: "Same as #12 (see #3). Color &#35; and `#7` stay." },
      [],
    );
    expect(body).toContain("Same as #​12 (see #​3)");
    expect(body).toContain("&#35;");
    expect(body).toContain("`#7`");
  });

  it("keeps the related issue links working", () => {
    const body = buildIssueBody(report, [{ number: 4, title: "Like #9", url: "u" }]);
    expect(body).toContain("- #4 Like #​9");
  });

  it("escapes HTML comment openers so later sections still render", () => {
    const body = buildIssueBody(
      { ...report, body: "before <!-- after, and `<!-- code`" },
      [{ number: 4, title: "a <!-- b", url: "u" }],
    );
    expect(body).toContain("before &lt;!-- after");
    expect(body).toContain("`<!-- code`");
    expect(body).toContain("- #4 a &lt;!-- b");
    expect(body.match(/<!--/g)).toHaveLength(2);
    expect(body.endsWith(threadMarker("111"))).toBe(true);
  });

  it("closes an unclosed code fence before the next section", () => {
    const body = buildIssueBody({ ...report, body: "see\n```\nstack trace" }, []);
    expect(body).toContain("```\nstack trace\n```\n\n<!-- discord-thread:111 -->");
  });

  it("closes the fence before the note when truncation cuts into code", () => {
    const body = buildIssueBody({ ...report, body: "```\n" + "x".repeat(70_000) }, []);
    expect(body.length).toBeLessThanOrEqual(65_536);
    expect(body).toContain("x\n```\n\n_Truncated.");
  });

  it("truncates oversized reports to fit GitHub's limit", () => {
    const body = buildIssueBody({ ...report, body: "x".repeat(70_000) }, []);
    expect(body.length).toBeLessThanOrEqual(65_536);
    expect(body).toContain("_Truncated. See the Discord thread for the full report._");
    expect(body.endsWith("<!-- discord-thread:111 -->")).toBe(true);
  });
});
