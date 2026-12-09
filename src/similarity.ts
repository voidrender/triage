import { extractKeywords } from "./keywords.js";
import type { RelatedIssue } from "./report.js";

/**
 * Reduces a keyword to a rough stem so that "crash", "crashes", "crashed"
 * and "crashing" compare equal. This is a few suffix rules, not a full
 * stemmer, and stems are only ever compared with each other.
 */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  let result = word;
  if (result.length > 3 && result.endsWith("s") && !result.endsWith("ss")) {
    result = result.slice(0, -1);
  }
  for (const suffix of ["ing", "ed"]) {
    if (result.length - suffix.length >= 3 && result.endsWith(suffix)) {
      result = result.slice(0, -suffix.length);
      break;
    }
  }
  if (result.length > 3 && result.endsWith("e")) result = result.slice(0, -1);
  return result;
}

function stems(title: string): Set<string> {
  return new Set(extractKeywords(title, Infinity).map(stem));
}

/**
 * Scores how alike two titles are, from 0 to 1. The score is the number of
 * keyword stems the titles share divided by the number of distinct stems in
 * both (Jaccard similarity). One shared word between two long titles scores
 * low, so a common word like "crash" can't make a match on its own.
 */
export function titleSimilarity(a: string, b: string): number {
  const left = stems(a);
  const right = stems(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}

/**
 * Keeps the candidates whose titles score at least `minSimilarity` against
 * the report title, best first, and returns at most `limit` of them.
 * Candidates with equal scores keep their original order.
 */
export function rankRelated(
  title: string,
  candidates: RelatedIssue[],
  options: { limit: number; minSimilarity: number },
): RelatedIssue[] {
  return candidates
    .map((issue) => ({ issue, score: titleSimilarity(title, issue.title) }))
    .filter(({ score }) => score >= options.minSimilarity)
    .sort((x, y) => y.score - x.score)
    .slice(0, options.limit)
    .map(({ issue }) => issue);
}
