import type { ForumConfig } from "./config.js";
import type { IssueTracker } from "./github.js";
import { buildIssueBody } from "./issue-body.js";
import { extractKeywords } from "./keywords.js";
import type { RelatedIssue, Report } from "./report.js";
import { rankRelated } from "./similarity.js";
import { renderTemplate } from "./template.js";

export type HandleResult =
  | { status: "created"; issue: RelatedIssue; reply: string | null }
  | { status: "duplicate"; issue: RelatedIssue | null };

/**
 * How many open issues to fetch from GitHub search before scoring them.
 * Search matches any keyword, so most of these get dropped.
 */
const CANDIDATE_POOL = 30;

type Deps = {
  tracker: IssueTracker;
  relatedIssues: { limit: number; minSimilarity: number };
  log: Pick<Console, "info" | "warn" | "error">;
};

/**
 * Returns a function that files one GitHub issue per Discord thread.
 *
 * GitHub search can lag behind new issues by up to a minute, so the
 * marker check alone can miss an issue filed seconds earlier. The handler
 * also remembers every thread it has seen for the life of the process.
 */
export function createReportHandler(deps: Deps) {
  const { tracker, relatedIssues, log } = deps;
  const seen = new Map<string, Promise<RelatedIssue | null>>();

  async function findExisting(report: Report, forum: ForumConfig) {
    try {
      return await tracker.findByMarker(forum.repo, report.threadId);
    } catch (error) {
      log.warn(`Duplicate check failed for thread ${report.threadId}; filing anyway`, error);
      return null;
    }
  }

  async function findRelated(report: Report, forum: ForumConfig) {
    const keywords = extractKeywords(report.title);
    if (keywords.length === 0 || relatedIssues.limit === 0) return [];
    try {
      const candidates = await tracker.searchRelated(forum.repo, keywords, CANDIDATE_POOL);
      return rankRelated(report.title, candidates, relatedIssues);
    } catch (error) {
      log.warn(`Related issue search failed for thread ${report.threadId}`, error);
      return [];
    }
  }

  function labelsFor(report: Report, forum: ForumConfig): string[] {
    const mapped = report.tags.flatMap((tag) => forum.tagLabels[tag] ?? []);
    return [...new Set([...forum.labels, ...mapped])];
  }

  /**
   * Creates the issue. GitHub answers a label it won't apply with a
   * validation error, so on one of those the issue is filed again without
   * labels. A report filed without labels beats a report not filed.
   */
  async function createIssue(repo: string, input: Parameters<IssueTracker["create"]>[1]) {
    try {
      return await tracker.create(repo, input);
    } catch (error) {
      if ((error as { status?: unknown }).status !== 422 || input.labels.length === 0) throw error;
      log.warn(`GitHub rejected the issue for ${repo}; filing it without labels`, error);
      return tracker.create(repo, { ...input, labels: [] });
    }
  }

  async function file(report: Report, forum: ForumConfig): Promise<HandleResult> {
    const existing = await findExisting(report, forum);
    if (existing) return { status: "duplicate", issue: existing };

    const related = await findRelated(report, forum);
    const issue = await createIssue(forum.repo, {
      title: report.title,
      body: buildIssueBody(report, related),
      labels: labelsFor(report, forum),
    });
    log.info(`Filed ${forum.repo}#${issue.number} for thread ${report.threadId}`);

    const reply = forum.reply.enabled
      ? renderTemplate(forum.reply.message, {
          user: `<@${report.authorId}>`,
          issueNumber: String(issue.number),
          issueUrl: issue.url,
          title: report.title,
        })
      : null;
    return { status: "created", issue, reply };
  }

  return async function handleReport(report: Report, forum: ForumConfig): Promise<HandleResult> {
    const earlier = seen.get(report.threadId);
    if (earlier) {
      return { status: "duplicate", issue: await earlier };
    }

    const work = file(report, forum);
    seen.set(
      report.threadId,
      work.then(
        (result) => result.issue,
        () => null,
      ),
    );
    try {
      return await work;
    } catch (error) {
      seen.delete(report.threadId);
      throw error;
    }
  };
}
