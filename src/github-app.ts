import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import type { GitHubCredentials } from "./credentials.js";
import { createGitHubTracker, createOctokitTracker, type IssueTracker } from "./github.js";

/**
 * The slice of Octokit that installation lookup calls. Tests supply a fake.
 */
export type AppApi = {
  rest: {
    apps: {
      getAuthenticated(): Promise<{ data: { slug?: string } | null }>;
      getRepoInstallation(params: { owner: string; repo: string }): Promise<{
        data: { id: number };
      }>;
    };
  };
};

type InstallationDeps = {
  findInstallation(repo: string): Promise<number>;
  trackerForInstallation(installationId: number): IssueTracker;
};

/**
 * Confirms that GitHub accepts the app ID and private key, and returns
 * the app's slug. GitHub answers bad app credentials with a 404, which
 * would otherwise look like the app missing from every repo.
 */
export async function checkAppCredentials(api: AppApi): Promise<string> {
  try {
    const { data } = await api.rest.apps.getAuthenticated();
    return data?.slug ?? "unknown";
  } catch (error) {
    if ((error as { status?: unknown }).status === 404) {
      throw new Error(
        "GitHub rejected GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY. Check that both belong to the same app.",
        { cause: error },
      );
    }
    throw error;
  }
}

/**
 * Returns the ID of the GitHub App installation that covers a repo.
 */
export async function findInstallation(api: AppApi, repo: string): Promise<number> {
  const [owner = "", name = ""] = repo.split("/");
  try {
    const { data } = await api.rest.apps.getRepoInstallation({ owner, repo: name });
    return data.id;
  } catch (error) {
    if ((error as { status?: unknown }).status === 404) {
      throw new Error(`The GitHub App is not installed on ${repo}. Install it there and restart.`, {
        cause: error,
      });
    }
    throw error;
  }
}

/**
 * Looks up the installation for every repo up front, so a repo the app
 * can't reach stops the bot at startup instead of failing on the first
 * report. Calls then go through the tracker for that repo's installation.
 */
export async function createInstallationTracker(
  repos: string[],
  deps: InstallationDeps,
): Promise<IssueTracker> {
  const byInstallation = new Map<number, IssueTracker>();
  const byRepo = new Map<string, IssueTracker>();

  for (const repo of new Set(repos)) {
    const id = await deps.findInstallation(repo);
    let tracker = byInstallation.get(id);
    if (!tracker) {
      tracker = deps.trackerForInstallation(id);
      byInstallation.set(id, tracker);
    }
    byRepo.set(repo, tracker);
  }

  const trackerFor = (repo: string): IssueTracker => {
    const tracker = byRepo.get(repo);
    if (!tracker) throw new Error(`No GitHub App installation was looked up for ${repo}`);
    return tracker;
  };

  return {
    findByMarker: async (repo, threadId) => trackerFor(repo).findByMarker(repo, threadId),
    searchRelated: async (repo, keywords, limit) =>
      trackerFor(repo).searchRelated(repo, keywords, limit),
    create: async (repo, input) => trackerFor(repo).create(repo, input),
    listLabels: async (repo) => trackerFor(repo).listLabels(repo),
  };
}

/**
 * Builds the issue tracker for the configured credentials. With a GitHub
 * App, issues are filed as the app's bot user, using installation tokens
 * that Octokit refreshes as they expire.
 */
export async function createTracker(
  credentials: GitHubCredentials,
  repos: string[],
): Promise<IssueTracker> {
  if (credentials.kind === "token") return createOctokitTracker(credentials.token);

  const { appId, privateKey } = credentials;
  const appApi = new Octokit({ authStrategy: createAppAuth, auth: { appId, privateKey } });
  const slug = await checkAppCredentials(appApi);
  console.info(`Filing issues as ${slug}[bot]`);
  return createInstallationTracker(repos, {
    findInstallation: (repo) => findInstallation(appApi, repo),
    trackerForInstallation: (installationId) =>
      createGitHubTracker(
        new Octokit({ authStrategy: createAppAuth, auth: { appId, privateKey, installationId } }),
      ),
  });
}
