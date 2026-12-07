import type { ForumConfig } from "./config.js";
import type { IssueTracker } from "./github.js";

/**
 * Warns about configured labels that don't exist in their repo. GitHub
 * creates a missing label when the caller has push access and leaves it
 * off otherwise, so a typo in the config fails quietly. This check makes
 * it show up in the startup log instead.
 */
export async function warnAboutMissingLabels(
  tracker: IssueTracker,
  forums: ForumConfig[],
  log: Pick<Console, "warn">,
): Promise<void> {
  const wanted = new Map<string, Set<string>>();
  for (const forum of forums) {
    const labels = wanted.get(forum.repo) ?? new Set<string>();
    for (const label of [...forum.labels, ...Object.values(forum.tagLabels)]) labels.add(label);
    wanted.set(forum.repo, labels);
  }

  for (const [repo, labels] of wanted) {
    if (labels.size === 0) continue;
    try {
      const existing = new Set((await tracker.listLabels(repo)).map((name) => name.toLowerCase()));
      const missing = [...labels].filter((label) => !existing.has(label.toLowerCase()));
      if (missing.length > 0) {
        log.warn(
          `${repo} has no labels named ${missing.join(", ")}. GitHub may create them or leave them off new issues.`,
        );
      }
    } catch (error) {
      log.warn(`Could not check the labels in ${repo}`, error);
    }
  }
}
