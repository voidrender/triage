# Discord Bug Triage Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Discord bot that files one GitHub issue for each new post in configured forum channels, lists possibly related issues, and optionally replies in the thread.

**Architecture:** Pure modules (config, keywords, issue body, template, handler) hold the logic and are unit tested. Two thin adapters sit at the edges: `github.ts` wraps Octokit behind an `IssueTracker` interface, and `discord.ts` turns a `ThreadCreate` event into a `Report` and posts the reply. The handler depends only on interfaces, so tests stub both sides.

**Tech Stack:** TypeScript (ESM, strict), Node 26 LTS, pnpm, discord.js v14, @octokit/rest, zod, vitest, eslint with typescript-eslint, tsx for dev.

**Spec:** `docs/superpowers/specs/2026-12-05-discord-bug-triage-design.md`

## Global Constraints

- Node 26 LTS: `.nvmrc` contains `26`, `package.json` has `"engines": { "node": ">=26" }`.
- Secrets only from env: `DISCORD_TOKEN`, `GITHUB_TOKEN`. Config path from `TRIAGE_CONFIG`, default `./config.json`.
- Idempotency marker, exact form: `<!-- discord-thread:<threadId> -->`.
- Reply placeholders, exact names: `{user}`, `{issueNumber}`, `{issueUrl}`, `{title}`.
- Related search query shape: `repo:<owner/name> is:issue is:open <keywords>`. Default limit 5.
- Intents: Guilds, GuildMessages, MessageContent.
- Never merge reports. Every handled thread creates at most one issue.
- Each commit passes `pnpm typecheck`, `pnpm lint`, `pnpm test`. Commit subjects start with a gitmoji and stay under 50 characters.

## Review Focus

1. **GitHub search lag.** Search can take up to a minute to index a new issue, so a duplicate `ThreadCreate` that arrives seconds later won't find the marker. Expected: still one issue. Covered by an in-memory set of handled thread IDs in Task 5.
2. **@mentions in report text.** `@someone` in a Discord post would notify a GitHub user. Expected: no GitHub notifications. Covered by escaping in Task 3.
3. **Empty or image-only posts.** Expected: the issue is still filed with a placeholder body and the attachments. Covered in Task 3.
4. **Oversized posts.** GitHub rejects issue bodies over 65,536 characters. Expected: the report text is truncated with a note and the issue is filed. Covered in Task 3.
5. **Titles that yield no usable keywords** (only stop words or punctuation, or GitHub search operators like `is:closed`). Expected: skip the related search instead of erroring or running an unscoped query. Covered in Tasks 2 and 5.

---

### Task 1: Project scaffold and config loading

**Files:**
- Create: `package.json`, `tsconfig.json`, `.nvmrc`, `.gitignore`, `eslint.config.js`, `vitest.config.ts`, `config.example.json`
- Create: `src/config.ts`
- Test: `test/config.test.ts`

**Interfaces:**
- Produces:
  - `type ForumConfig = { channelId: string; repo: string; labels: string[]; tagLabels: Record<string, string>; reply: { enabled: boolean; message: string } }`
  - `type Config = { guildId: string; forums: ForumConfig[]; relatedIssues: { limit: number } }`
  - `parseConfig(raw: unknown): Config` (throws a readable error listing zod issues)
  - `loadConfig(path: string): Promise<Config>`

- [ ] **Step 1: Scaffold.** `git init`, `pnpm init`, set `"type": "module"`, engines, and scripts `build` (tsc), `start` (`node dist/index.js`), `dev` (`tsx watch src/index.ts`), `typecheck` (`tsc --noEmit`), `lint` (`eslint .`), `test` (`vitest run`). Install deps: `discord.js @octokit/rest zod`; dev deps: `typescript @types/node tsx vitest eslint typescript-eslint @eslint/js`. tsconfig: `strict`, `module`/`moduleResolution` `NodeNext`, `target` `ES2024`, `outDir` `dist`, `rootDir` `.` limited via `include: ["src", "test"]` (build uses a `tsconfig.build.json` with `rootDir: src`). `.gitignore`: `node_modules`, `dist`, `config.json`, `.env`.
- [ ] **Step 2: Write failing tests in `test/config.test.ts`:**
  - `parses a full config` returns the object unchanged.
  - `applies defaults`: a forum with only `channelId` and `repo` gets `labels: []`, `tagLabels: {}`, `reply: { enabled: false, message: "" }`; missing `relatedIssues` gives `{ limit: 5 }`.
  - `rejects repo without owner/name` (`"repo": "justname"` throws, message contains `repo`).
  - `rejects empty forums array`.
  - `rejects reply.enabled true with empty message`.
- [ ] **Step 3: Run** `pnpm test test/config.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `src/config.ts`** with a zod schema. `repo` regex `^[\w.-]+\/[\w.-]+$`; `relatedIssues.limit` int 0 to 20 (0 disables the search). `config.example.json` matches the spec's example.
- [ ] **Step 5: Run** `pnpm test && pnpm typecheck && pnpm lint`. Expected: all pass.
- [ ] **Step 6: Commit** the spec and plan first as `📝 Add design spec and plan`, then the scaffold as `🎉 Scaffold bot and config loading`

### Task 2: Keyword extraction

**Files:**
- Create: `src/keywords.ts`
- Test: `test/keywords.test.ts`

**Interfaces:**
- Produces: `extractKeywords(title: string, max?: number): string[]` (default `max` 6)

- [ ] **Step 1: Write failing tests:**
  - `extractKeywords("Crash when opening the map editor")` → `["crash", "opening", "map", "editor"]`.
  - Strips punctuation and quotes: `'"Login" fails: error 500!'` → `["login", "fails", "error", "500"]`.
  - Neutralizes search operators: `"is:closed repo:other/x broken"` → `["closed", "repo", "other", "broken"]` (no colons or slashes survive).
  - Deduplicates and drops tokens shorter than 3 characters except digits.
  - Only stop words → `[]`.
  - Caps at `max`.
- [ ] **Step 2: Run** `pnpm test test/keywords.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Lowercase, split on anything outside `[\p{L}\p{N}]`, drop a small inline English stop-word set (the, a, an, and, or, when, with, is, it, to, of, in, on, for, not, this, that, my, i, after, from, be, are, was, can, cant, does, doesnt, dont, bug, issue).
- [ ] **Step 4: Run** tests, typecheck, lint. Expected: pass.
- [ ] **Step 5: Commit** `✨ Extract search keywords from titles`

### Task 3: Issue body and reply template

**Files:**
- Create: `src/report.ts` (types only), `src/issue-body.ts`, `src/template.ts`
- Test: `test/issue-body.test.ts`, `test/template.test.ts`

**Interfaces:**
- Produces:
  - `type Attachment = { name: string; url: string; contentType: string | null }`
  - `type Report = { threadId: string; threadUrl: string; title: string; body: string; authorId: string; authorName: string; tags: string[]; attachments: Attachment[] }`
  - `type RelatedIssue = { number: number; title: string; url: string }`
  - `threadMarker(threadId: string): string` → `<!-- discord-thread:${threadId} -->`
  - `buildIssueBody(report: Report, related: RelatedIssue[]): string`
  - `renderTemplate(template: string, vars: Record<string, string>): string`

- [ ] **Step 1: Write failing tests for `buildIssueBody`:**
  - Contains `Reported by **<authorName>** (Discord ID <authorId>)` and a `[View thread](<threadUrl>)` link.
  - Contains the report body under a `### Report` heading.
  - Image attachment (`contentType` starts with `image/`) renders as `![name](url)`; others as `- [name](url)`, under `### Attachments`. No section when there are none.
  - Related issues render as `- #<number> <title>` under `### Possibly related`. No section when empty.
  - Ends with `threadMarker(threadId)`.
  - Empty body renders `_No text provided._`.
  - `"ping @alice and @bob-x"` renders `@` followed by U+200B before each name; email-like `a@b.com` is untouched.
  - A 70,000-character body produces a total length ≤ 65,536, contains `_Truncated. See the Discord thread for the full report._`, and still ends with the marker.
- [ ] **Step 2: Write failing tests for `renderTemplate`:**
  - Replaces all four placeholders, including repeats.
  - Leaves unknown placeholders such as `{foo}` as is.
- [ ] **Step 3: Run** both test files. Expected: FAIL.
- [ ] **Step 4: Implement.** Mention escape regex: `(^|[^\w])@(?=[\w-])` → `$1@​`. Truncate the report text (not the whole body) to fit 65,536 with the other sections.
- [ ] **Step 5: Run** tests, typecheck, lint. Expected: pass.
- [ ] **Step 6: Commit** `✨ Build issue bodies and reply messages`

### Task 4: GitHub adapter

**Files:**
- Create: `src/github.ts`
- Test: `test/github.test.ts`

**Interfaces:**
- Consumes: `RelatedIssue` from Task 3.
- Produces:
  - `interface IssueTracker { findByMarker(repo: string, marker: string): Promise<RelatedIssue | null>; searchRelated(repo: string, keywords: string[], limit: number): Promise<RelatedIssue[]>; create(repo: string, input: { title: string; body: string; labels: string[] }): Promise<RelatedIssue> }`
  - `createGitHubTracker(octokit: Pick<Octokit, "rest">): IssueTracker`

- [ ] **Step 1: Write failing tests** with a hand-rolled fake `octokit.rest.search.issuesAndPullRequests` and `octokit.rest.issues.create` that record their arguments:
  - `findByMarker` queries `repo:o/r is:issue in:body "discord-thread:123"` and maps the first hit, or returns `null`.
  - `searchRelated` queries `repo:o/r is:issue is:open crash map` with `per_page: limit`, maps `number`, `title`, `html_url`.
  - `searchRelated` with `[]` keywords or `limit` 0 returns `[]` without calling the API.
  - `create` splits `"o/r"` into owner and repo, passes labels, maps the result.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** in `src/github.ts`.
- [ ] **Step 4: Run** tests, typecheck, lint. Expected: pass.
- [ ] **Step 5: Commit** `✨ Add GitHub issue tracker adapter`

### Task 5: Report handler

**Files:**
- Create: `src/handle-report.ts`
- Test: `test/handle-report.test.ts`

**Interfaces:**
- Consumes: `IssueTracker` (Task 4), `ForumConfig` (Task 1), `Report`, `buildIssueBody`, `threadMarker`, `renderTemplate` (Task 3), `extractKeywords` (Task 2).
- Produces:
  - `type HandleResult = { status: "created"; issue: RelatedIssue; reply: string | null } | { status: "duplicate"; issue: RelatedIssue | null }`
  - `createReportHandler(deps: { tracker: IssueTracker; relatedLimit: number; log: Pick<Console, "info" | "warn" | "error"> }): (report: Report, forum: ForumConfig) => Promise<HandleResult>`

- [ ] **Step 1: Write failing tests** with a fake tracker:
  - Creates an issue titled with `report.title`, body from `buildIssueBody`, labels = `forum.labels` plus `forum.tagLabels[tag]` for each tag, deduplicated, unmapped tags ignored.
  - Passes related results into the body and excludes nothing else.
  - Existing marker hit returns `{ status: "duplicate", issue }` and does not call `create`.
  - Two concurrent calls for the same `threadId` create exactly one issue (second returns `duplicate`, `issue: null` or the first's issue).
  - A thread ID whose `create` threw can be retried (it is removed from the in-flight set).
  - `reply` is the rendered `forum.reply.message` with `{user}` = `<@authorId>` when enabled, `null` when disabled.
  - Title with no keywords does not call `searchRelated`.
  - `searchRelated` rejecting is logged with `warn` and the issue is still created with no related section.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Keep a `Map<string, Promise<HandleResult>>` of in-flight and completed thread IDs for the process lifetime; delete the entry on rejection.
- [ ] **Step 4: Run** tests, typecheck, lint. Expected: pass.
- [ ] **Step 5: Commit** `✨ File one issue per forum report`

### Task 6: Discord wiring, entry point, and README

**Files:**
- Create: `src/discord.ts`, `src/index.ts`, `README.md`
- Test: `test/discord.test.ts`

**Interfaces:**
- Consumes: `Config`, `loadConfig` (Task 1), `createGitHubTracker` (Task 4), `createReportHandler`, `HandleResult` (Task 5), `Report` (Task 3).
- Produces:
  - `fetchStarterMessage(thread: { fetchStarterMessage(): Promise<Message | null> }, opts?: { attempts?: number; delayMs?: number }): Promise<Message | null>` (defaults 5 attempts, 1000 ms)
  - `toReport(thread: ThreadChannel, message: Message, tagNames: string[]): Report` using `message.cleanContent` for the body
  - `startBot(config: Config, env: { discordToken: string; githubToken: string }): Promise<Client>`

- [ ] **Step 1: Write failing tests:**
  - `fetchStarterMessage` returns the message after two rejections, and returns `null` after `attempts` failures (use `delayMs: 0`).
  - `toReport` maps thread name to title, `thread.url` to `threadUrl`, author ID and display name, attachments with content type, and the given tag names.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `src/discord.ts`.** In `startBot`, build a `Map` of `channelId` to `ForumConfig`. On `Events.ThreadCreate (thread, newlyCreated)`: ignore unless `newlyCreated`, `thread.guildId === config.guildId`, and `thread.parentId` is configured. Resolve `thread.appliedTags` to names through the parent `ForumChannel.availableTags`. Fetch the starter message, skip with a warn if `null` or the author is a bot. Call the handler; on `created` with a reply, `thread.send({ content: reply, allowedMentions: { users: [authorId] } })`. Wrap everything in try/catch and log with the thread ID; a failed reply is logged and never retried.
- [ ] **Step 4: Implement `src/index.ts`.** Read env, exit 1 with a clear message if a token is missing, `loadConfig(process.env.TRIAGE_CONFIG ?? "./config.json")`, `startBot`. Handle `SIGINT`/`SIGTERM` with `client.destroy()`.
- [ ] **Step 5: Write `README.md`:** Discord app setup (bot token, Message Content intent, invite with View Channel, Read Message History, Send Messages in Threads), fine-grained GitHub token with Issues read/write on each repo, config reference with placeholders, run commands. Run it through the avoid-ai-writing skill before committing.
- [ ] **Step 6: Run** `pnpm test && pnpm typecheck && pnpm lint && pnpm build`. Expected: all pass.
- [ ] **Step 7: Commit** `✨ Wire up Discord events and entry point`, then the README separately as `📝 Add setup guide`.
