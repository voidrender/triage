import { Octokit } from "@octokit/rest";
import type { RelatedIssue } from "./report.js";

export interface IssueTracker {
  findByMarker(repo: string, threadId: string): Promise<RelatedIssue | null>;
  searchRelated(repo: string, keywords: string[], limit: number): Promise<RelatedIssue[]>;
  create(
    repo: string,
    input: { title: string; body: string; labels: string[] },
  ): Promise<RelatedIssue>;
  listLabels(repo: string): Promise<string[]>;
}

type IssueData = { number: number; title: string; html_url: string };

/**
 * The slice of Octokit this module calls. Tests supply a fake.
 */
export type GitHubApi = {
  rest: {
    search: {
      issuesAndPullRequests(params: {
        q: string;
        per_page?: number;
        advanced_search?: string;
      }): Promise<{ data: { items: IssueData[] } }>;
    };
    issues: {
      create(params: {
        owner: string;
        repo: string;
        title: string;
        body: string;
        labels: string[];
      }): Promise<{ data: IssueData }>;
      listLabelsForRepo(params: {
        owner: string;
        repo: string;
        per_page: number;
        page: number;
      }): Promise<{ data: Array<{ name: string }> }>;
    };
  };
};

function toRelated(issue: IssueData): RelatedIssue {
  return { number: issue.number, title: issue.title, url: issue.html_url };
}

export function createGitHubTracker(api: GitHubApi): IssueTracker {
  const search = (q: string, perPage: number) =>
    api.rest.search.issuesAndPullRequests({ q, per_page: perPage, advanced_search: "true" });

  return {
    async findByMarker(repo, threadId) {
      const { data } = await search(`repo:${repo} is:issue in:body "discord-thread:${threadId}"`, 1);
      const first = data.items[0];
      return first ? toRelated(first) : null;
    },

    async searchRelated(repo, keywords, limit) {
      if (keywords.length === 0 || limit === 0) return [];
      const { data } = await search(
        `repo:${repo} is:issue is:open (${keywords.join(" OR ")})`,
        limit,
      );
      return data.items.map(toRelated);
    },

    async create(repo, input) {
      const [owner = "", name = ""] = repo.split("/");
      const { data } = await api.rest.issues.create({ owner, repo: name, ...input });
      return toRelated(data);
    },

    async listLabels(repo) {
      const [owner = "", name = ""] = repo.split("/");
      const perPage = 100;
      const names: string[] = [];
      for (let page = 1; ; page++) {
        const { data } = await api.rest.issues.listLabelsForRepo({
          owner,
          repo: name,
          per_page: perPage,
          page,
        });
        names.push(...data.map((label) => label.name));
        if (data.length < perPage) return names;
      }
    },
  };
}

/**
 * Builds a tracker backed by the GitHub REST API.
 */
export function createOctokitTracker(token: string): IssueTracker {
  return createGitHubTracker(new Octokit({ auth: token }));
}
