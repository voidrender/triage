export type Attachment = {
  name: string;
  url: string;
  contentType: string | null;
};

/**
 * A bug report taken from the starter message of a Discord forum post.
 */
export type Report = {
  threadId: string;
  threadUrl: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  tags: string[];
  attachments: Attachment[];
};

export type RelatedIssue = {
  number: number;
  title: string;
  url: string;
};
