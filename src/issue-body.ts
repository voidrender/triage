import type { RelatedIssue, Report } from "./report.js";

const MAX_BODY_LENGTH = 65_536;
const TRUNCATION_NOTE = "\n\n_Truncated. See the Discord thread for the full report._";
const CLOSING_FENCE = "\n```";

/**
 * The hidden comment that ties an issue to its Discord thread.
 */
export function threadMarker(threadId: string): string {
  return `<!-- discord-thread:${threadId} -->`;
}

const ZERO_WIDTH_SPACE = "​";

/**
 * Matches inline code spans and fenced code blocks. A fence with no
 * closing line runs to the end of the text, as it does on GitHub.
 */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g;

/**
 * Applies `escape` to the parts of the text outside code. GitHub renders
 * code literally, so text inside it needs no escaping.
 */
function outsideCode(text: string, escape: (prose: string) => string): string {
  return text
    .split(CODE)
    .map((part, index) => (index % 2 === 1 ? part : escape(part)))
    .join("");
}

/**
 * Makes Discord text safe to drop into an issue body. A zero-width space
 * after `@` keeps GitHub from treating it as a mention, and one after `#`
 * keeps `#123` from linking an unrelated issue. Email addresses and HTML
 * entities like `&#35;` are left alone. `<!--` becomes `&lt;!--` so it
 * can't open a comment that hides the rest of the issue.
 */
function escapeText(text: string): string {
  return outsideCode(text, (prose) =>
    prose
      .replace(/(^|[^\w])@(?=[\w-])/g, `$1@${ZERO_WIDTH_SPACE}`)
      .replace(/(^|[^\w&])#(?=\d)/g, `$1#${ZERO_WIDTH_SPACE}`)
      .replaceAll("<!--", "&lt;!--"),
  );
}

/**
 * Escapes a file name for use as link text, where a bare `[` or `]`
 * would end the text early.
 */
function linkText(name: string): string {
  return escapeText(name).replace(/[\\[\]]/g, "\\$&");
}

/**
 * Percent-encodes the characters that would end a Markdown link's URL
 * early. Servers read the encoded form the same way.
 */
function linkUrl(url: string): string {
  return url.replace(/[ ()<>]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Adds a closing fence when the text opens a code block it never closes,
 * so the sections after the report don't render as code.
 */
function closeOpenFence(text: string): string {
  const fences = text.match(/```/g)?.length ?? 0;
  return fences % 2 === 1 ? text + CLOSING_FENCE : text;
}

/**
 * Builds the GitHub issue body for a report. The report text is cut short
 * when needed so the whole body fits GitHub's length limit.
 */
export function buildIssueBody(report: Report, related: RelatedIssue[]): string {
  const header = `Reported by **${escapeText(report.authorName)}** (Discord ID ${report.authorId}) · [View thread](${report.threadUrl})`;

  const sections: string[] = [];
  if (report.attachments.length > 0) {
    const lines = report.attachments.map((file) => {
      const link = `[${linkText(file.name)}](${linkUrl(file.url)})`;
      return file.contentType?.startsWith("image/") ? `!${link}` : `- ${link}`;
    });
    sections.push(`### Attachments\n\n${lines.join("\n")}`);
  }
  if (related.length > 0) {
    const lines = related.map((issue) => `- #${issue.number} ${escapeText(issue.title)}`);
    sections.push(`### Possibly related\n\n${lines.join("\n")}`);
  }

  const marker = threadMarker(report.threadId);
  const assemble = (text: string) =>
    [header, `### Report\n\n${text}`, ...sections, marker].join("\n\n");

  const text = report.body.trim() === "" ? "_No text provided._" : escapeText(report.body);
  const full = assemble(closeOpenFence(text));
  if (full.length <= MAX_BODY_LENGTH) return full;

  // Leave room for the note and for a closing fence the cut may need.
  const overhead = full.length - closeOpenFence(text).length;
  const room = MAX_BODY_LENGTH - overhead - TRUNCATION_NOTE.length - CLOSING_FENCE.length;
  return assemble(closeOpenFence(text.slice(0, Math.max(0, room))) + TRUNCATION_NOTE);
}
