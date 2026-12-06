import { describe, expect, it } from "vitest";
import { createGitHubTracker, type GitHubApi } from "../src/github.js";

type Call = { method: string; params: Record<string, unknown> };

function fakeApi(searchItems: Array<{ number: number; title: string; html_url: string }> = []) {
  const calls: Call[] = [];
  const api: GitHubApi = {
    rest: {
      search: {
        issuesAndPullRequests: async (params) => {
          calls.push({ method: "search", params });
          return { data: { items: searchItems } };
        },
      },
      issues: {
        create: async (params) => {
          calls.push({ method: "create", params });
          return {
            data: { number: 9, title: params.title, html_url: "https://github.com/o/r/issues/9" },
          };
        },
      },
    },
  };
  return { api, calls };
}

const hit = { number: 3, title: "Crash", html_url: "https://github.com/o/r/issues/3" };

describe("findByMarker", () => {
  it("searches issue bodies for the thread marker", async () => {
    const { api, calls } = fakeApi([hit]);
    const found = await createGitHubTracker(api).findByMarker("o/r", "123");
    expect(calls[0]?.params.q).toBe('repo:o/r is:issue in:body "discord-thread:123"');
    expect(found).toEqual({ number: 3, title: "Crash", url: "https://github.com/o/r/issues/3" });
  });

  it("returns null when nothing matches", async () => {
    const { api } = fakeApi([]);
    expect(await createGitHubTracker(api).findByMarker("o/r", "123")).toBeNull();
  });
});

describe("searchRelated", () => {
  it("searches open issues matching any keyword", async () => {
    const { api, calls } = fakeApi([hit]);
    const related = await createGitHubTracker(api).searchRelated("o/r", ["crash", "map"], 5);
    expect(calls[0]?.params).toMatchObject({
      q: "repo:o/r is:issue is:open (crash OR map)",
      per_page: 5,
    });
    expect(related).toEqual([{ number: 3, title: "Crash", url: "https://github.com/o/r/issues/3" }]);
  });

  it("skips the API when there are no keywords", async () => {
    const { api, calls } = fakeApi([hit]);
    expect(await createGitHubTracker(api).searchRelated("o/r", [], 5)).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("skips the API when the limit is zero", async () => {
    const { api, calls } = fakeApi([hit]);
    expect(await createGitHubTracker(api).searchRelated("o/r", ["crash"], 0)).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe("create", () => {
  it("creates the issue in the given repo with labels", async () => {
    const { api, calls } = fakeApi();
    const issue = await createGitHubTracker(api).create("o/r", {
      title: "Crash",
      body: "body",
      labels: ["bug"],
    });
    expect(calls[0]?.params).toEqual({
      owner: "o",
      repo: "r",
      title: "Crash",
      body: "body",
      labels: ["bug"],
    });
    expect(issue).toEqual({ number: 9, title: "Crash", url: "https://github.com/o/r/issues/9" });
  });
});
