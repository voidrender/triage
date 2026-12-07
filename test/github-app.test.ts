import { describe, expect, it, vi } from "vitest";
import {
  checkAppCredentials,
  createInstallationTracker,
  findInstallation,
  type AppApi,
} from "../src/github-app.js";
import type { IssueTracker } from "../src/github.js";

const notFound = () => Object.assign(new Error("Not Found"), { status: 404 });

function appApi(apps: Partial<AppApi["rest"]["apps"]>): AppApi {
  return {
    rest: {
      apps: {
        getAuthenticated: async () => ({ data: { slug: "triage" } }),
        getRepoInstallation: async () => ({ data: { id: 1 } }),
        ...apps,
      },
    },
  };
}

function fakeTracker(name: string): IssueTracker {
  return {
    findByMarker: vi.fn(async () => null),
    searchRelated: vi.fn(async () => []),
    create: vi.fn(async () => ({ number: 1, title: name, url: `https://example.com/${name}` })),
    listLabels: vi.fn(async () => [name]),
  };
}

describe("createInstallationTracker", () => {
  it("sends each call through the installation for its repo", async () => {
    const installs: Record<string, number> = { "a/one": 1, "b/two": 2 };
    const trackers = new Map([
      [1, fakeTracker("first")],
      [2, fakeTracker("second")],
    ]);
    const tracker = await createInstallationTracker(["a/one", "b/two"], {
      findInstallation: async (repo) => installs[repo] ?? 0,
      trackerForInstallation: (id) => trackers.get(id)!,
    });

    const input = { title: "t", body: "b", labels: [] };
    expect((await tracker.create("b/two", input)).title).toBe("second");
    await tracker.findByMarker("a/one", "9");
    expect(trackers.get(1)!.findByMarker).toHaveBeenCalledWith("a/one", "9");
    await tracker.searchRelated("b/two", ["x"], 3);
    expect(trackers.get(2)!.searchRelated).toHaveBeenCalledWith("b/two", ["x"], 3);
    expect(await tracker.listLabels("a/one")).toEqual(["first"]);
  });

  it("reuses one tracker for repos that share an installation", async () => {
    const trackerForInstallation = vi.fn(() => fakeTracker("shared"));
    await createInstallationTracker(["a/one", "a/two", "a/one"], {
      findInstallation: async () => 7,
      trackerForInstallation,
    });
    expect(trackerForInstallation).toHaveBeenCalledTimes(1);
  });

  it("fails at startup when a repo has no installation", async () => {
    await expect(
      createInstallationTracker(["a/one"], {
        findInstallation: async () => {
          throw new Error("not installed on a/one");
        },
        trackerForInstallation: () => fakeTracker("x"),
      }),
    ).rejects.toThrow("not installed on a/one");
  });

  it("rejects calls for a repo it wasn't set up with", async () => {
    const tracker = await createInstallationTracker([], {
      findInstallation: async () => 1,
      trackerForInstallation: () => fakeTracker("x"),
    });
    await expect(tracker.findByMarker("z/z", "1")).rejects.toThrow(/z\/z/);
  });
});

describe("findInstallation", () => {
  it("returns the installation ID for the repo", async () => {
    const getRepoInstallation = vi.fn(async () => ({ data: { id: 42 } }));
    const api = appApi({ getRepoInstallation });
    expect(await findInstallation(api, "o/r")).toBe(42);
    expect(getRepoInstallation).toHaveBeenCalledWith({ owner: "o", repo: "r" });
  });

  it("explains a 404 as the app not being installed", async () => {
    const api = appApi({ getRepoInstallation: async () => Promise.reject(notFound()) });
    await expect(findInstallation(api, "o/r")).rejects.toThrow(/not installed on o\/r/);
  });
});

describe("checkAppCredentials", () => {
  it("returns the app's slug", async () => {
    expect(await checkAppCredentials(appApi({}))).toBe("triage");
  });

  it("blames the app ID and key when GitHub rejects them", async () => {
    const api = appApi({ getAuthenticated: async () => Promise.reject(notFound()) });
    await expect(checkAppCredentials(api)).rejects.toThrow(/GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY/);
  });
});
