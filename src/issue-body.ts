import type { RelatedIssue, Report } from "./report.js";

const MAX_BODY_LENGTH = 65_536;
const TRUNCATION_NOTE = "\n\n_Truncated. See the Discord thread for the full report._";

/**
 * The hidden comment that ties an issue to its Discord thread.
 */
export function threadMarker(threadId: string): string {
  return `<!-- discord-thread:${threadId} -->`;
}

/**
 * Inserts a zero-width space after `@` so GitHub doesn't treat
 * Discord text as a mention. Email addresses are left alone.
 */
function escapeMentions(text: string): string {
  return text.replace(/(^|[^\w])@(?=[\w-])/g, "$1@​");
}

/**
 * Builds the GitHub issue body for a report. The report text is cut short
 * when needed so the whole body fits GitHub's length limit.
 */
export function buildIssueBody(report: Report, related: RelatedIssue[]): string {
  const header = `Reported by **${escapeMentions(report.authorName)}** (Discord ID ${report.authorId}) · [View thread](${report.threadUrl})`;

  const sections: string[] = [];
  if (report.attachments.length > 0) {
    const lines = report.attachments.map((file) =>
      file.contentType?.startsWith("image/")
        ? `![${file.name}](${file.url})`
        : `- [${file.name}](${file.url})`,
    );
    sections.push(`### Attachments\n\n${lines.join("\n")}`);
  }
  if (related.length > 0) {
    const lines = related.map((issue) => `- #${issue.number} ${escapeMentions(issue.title)}`);
    sections.push(`### Possibly related\n\n${lines.join("\n")}`);
  }

  const marker = threadMarker(report.threadId);
  const assemble = (text: string) =>
    [header, `### Report\n\n${text}`, ...sections, marker].join("\n\n");

  const text = report.body.trim() === "" ? "_No text provided._" : escapeMentions(report.body);
  const full = assemble(text);
  if (full.length <= MAX_BODY_LENGTH) return full;

  const room = MAX_BODY_LENGTH - (full.length - text.length) - TRUNCATION_NOTE.length;
  return assemble(text.slice(0, Math.max(0, room)) + TRUNCATION_NOTE);
}
