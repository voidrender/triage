const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "when", "with", "is", "it", "to", "of", "in", "on",
  "for", "not", "this", "that", "my", "i", "after", "from", "be", "are", "was", "can",
  "cant", "does", "doesnt", "dont", "bug", "issue",
]);

/**
 * Turns a post title into search keywords for finding related issues.
 * Only letters and digits survive, so GitHub search operators such as
 * `is:closed` can't change the query.
 */
export function extractKeywords(title: string, max = 6): string[] {
  const keywords: string[] = [];
  for (const token of title.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (token.length === 0 || STOP_WORDS.has(token)) continue;
    if (token.length < 3 && !/^\p{N}+$/u.test(token)) continue;
    if (keywords.includes(token)) continue;
    keywords.push(token);
    if (keywords.length === max) break;
  }
  return keywords;
}
