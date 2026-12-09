---
name: pr-review
argument-hint: <PR numbers or URLs, or a Slack thread link> (one or more, required)
allowed-tools: Bash(gh:*), Bash(git:*), Bash(python3:*), Read, Grep, Glob, Agent, Skill, ToolSearch, mcp__notion__notion-search, mcp__notion__notion-fetch, mcp__claude_ai_Slack__slack_read_thread, mcp__claude_ai_Slack__slack_add_reaction, mcp__claude_ai_Slack__slack_send_message
description: Use when reviewing one or more pull requests named by number or URL — or by a Slack thread link that lists them — or when asked whether a PR is safe to merge. Requires explicit PR targets — it never reviews the current branch. For re-checking comments an author says they already fixed, use pr-second-review instead.
---

# Pull Request Review

Reviews a batch of pull requests. Four subagents per PR, all in parallel, and a
fifth when the PR touches agent-facing markdown, and one more when it touches
rendered UI. Every PR gets a code review, a
second pass from the harness's built-in review (`/code-review` on Claude Code,
`codex review` on Codex), a documentation-drift check,
an observability check, and a reuse-and-alignment check. Findings merge into one
report, you approve once, everything posts.

## Step 1 — Require explicit targets

A **target** is a PR number or URL. Collect every one from the request, accept
several, and resolve each to `owner/repo` + number before dispatching.

**A Slack link** (`https://<workspace>.slack.com/archives/<channel_id>/p<digits>`)
stands for the PRs in its thread. `channel_id` is the segment after `archives/`;
`ts` is the digits after `p` with a `.` inserted six from the end
(`p1793262604241709` → `1793262604.241709`). Read the thread with
`slack_read_thread` and take every PR URL in the parent message and replies as a
target, once each: the parent and a reply often name the same PR, so dedupe by
`owner/repo#n`. Keep `channel_id` and `ts` — Steps 5 and 6 report back to that
thread. A plain PR target touches no Slack.

A thread that already holds your `commented` (or `commented + approved`) reply with another reply after it
is a re-check, not a first review — check this before reacting. Invoke
`pr-second-review` with the Slack link instead, and stop here.

**Draft gate** — a draft PR is not ready for review. Once every target is
resolved, read `isDraft` for all of them in one pass (`gh pr view <n> --repo
<slug> --json isDraft`). If any is a draft, start nothing: no reaction, no
session rename, no browser tab, no agents. From a Slack target, reply in the
thread (`slack_send_message` with `channel_id` and `thread_ts` = `ts`) naming
the drafts, e.g. `still draft: <repo>#<n>, <repo>#<m> — tell me when ready`; from
a plain target, say so in one line. Then stop. When the author later answers
that the PRs are ready, the same Slack link is a first review again: that reply
is not your `commented`, so the re-check rule above does not apply. When no
target is a draft, load `slack_add_reaction` through `ToolSearch` and react
`eyes` on the parent message (Slack targets only), so the asker sees the review
has started.

A branch, the current checkout, or local changes are not targets, even when the
user names them outright ("review my current branch"). The current branch is
routinely a different ticket, stale, or stacked under the change actually being
reviewed. So with no target in the request, your whole reply is one question —
which PRs? — and you read no code until it is answered:

- Run `gh pr view --json number,url` once. If it finds an open PR for the
  current branch, name it in the question, so a one-word yes confirms it.
- When the ask was about local changes, add that `/code-review` (on Codex,
  `codex review --uncommitted`) reviews a diff without a PR.

**Name the session** once the targets are resolved, so the session list (often
read on a phone, where long names truncate) says whose review this is and what
it's about. One kebab-case token, no spaces, so it copies cleanly:
`<TICKET>-review-<author>-<PRs>-<2-3-words>`, e.g.
`RDBAZ-1526-review-dana-dal412-contact-images`. Ticket key from the title or
branch (none → drop it), author is the PR author's login, PRs are
`<short repo><n>` (more than two → `plus<N>`), the words say what the change is
about. Keep it under ~50 characters. Only inside cmux (`$CMUX_SURFACE_ID` set);
otherwise skip silently:

```bash
cmux send --surface "$CMUX_SURFACE_ID" "/rename <name>" && cmux send-key --surface "$CMUX_SURFACE_ID" Enter
```

**Open every target in the cmux browser** so the reader can follow along. Inside
cmux only, open exactly one tab per distinct PR (dedupe by `owner/repo#n`, so a
link repeated in the Slack message or its thread opens once), in the current
workspace, and skip silently outside cmux. This is the only place the review
opens tabs, so do not open them anywhere else. `new-surface` has no position
flag and appends at the far end, so move each tab next to this session's
terminal with `reorder-surface`; open the targets one after another, last
first, so they end up in the message's order:

```bash
pane=$(cmux --json list-panes | jq -r --arg s "$CMUX_SURFACE_ID" '.panes[] | select(.surface_ids | index($s)) | .ref' | head -1)
tab=$(cmux new-surface --type browser --url <PR url> --pane "$pane" --json | jq -r .surface_ref)
cmux reorder-surface --surface "$tab" --after "$CMUX_SURFACE_ID"
```

**Give the reader the context first** — before any agent is dispatched, as your
first output of the review. One line per PR, from `gh pr view <n> --repo <slug>
--json title,body,author,headRefName` (and the ticket title when the branch or
title carries a key): `**<repo>#<n>** (<author>) — <what changes and why, in one
sentence>`. Short and plain; no findings, no verdicts, no tables. The reader
starts thinking about the PRs from this, while the agents run.

## Step 2 — Dispatch one subagent per PR, in parallel

Send all `Agent` calls in a **single message** so they run concurrently.

Substitute real absolute paths into the prompt — a subagent cannot expand
`${CLAUDE_PLUGIN_ROOT}`, and the reference files spell commands with
`<PLUGIN_ROOT>` inline.

```
Agent({
  description: "Review PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Review pull request <owner/repo>#<n>.

    Head SHA: <sha>  — already resolved, do not re-fetch it.
    Changed files: <paths>

    Read these first, in order:
      <PLUGIN_ROOT>/skills/pr-review/references/rubric.md
      <PLUGIN_ROOT>/skills/pr-review/references/docs-alignment.md
    Then read whichever of these match the stack in the diff, and skip the rest:
      <PLUGIN_ROOT>/skills/reviewing-pr-code/references/express-backend-review.md
      <PLUGIN_ROOT>/skills/reviewing-pr-code/references/nextjs-frontend-review.md
      <PLUGIN_ROOT>/skills/reviewing-pr-code/references/code-smells.md

    Wherever those files write <PLUGIN_ROOT>, it means <the real absolute path>.

    Follow rubric.md exactly. Do not delegate further. Do not post anything —
    the caller posts after the user approves.

    Fetch the diff ONCE and work from it. rubric.md governs how deep to read —
    a HIGH earns whatever reading makes it certain, a routine check earns the
    cheapest look that settles it. If you are running long, return what you have
    rather than continuing.

    Return the sections rubric.md's output contract specifies and nothing else."
})
```

In the same message, dispatch a second agent per PR for observability, so it
reads the diff with fresh eyes instead of as the tail of a long code review:

```
Agent({
  description: "Observability PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Check observability for pull request <owner/repo>#<n>.

    Head SHA: <sha>  — already resolved, do not re-fetch it.
    Changed files: <paths>
    Local clone: <absolute path of the repo's local clone, if present>

    Read <PLUGIN_ROOT>/skills/pr-review/references/observability.md and follow
    it exactly. Fetch the diff ONCE. Do not delegate further. Do not post
    anything. Return only the section its Output specifies."
})
```

And a reuse-and-alignment agent per PR. It searches the rest of the codebase
for what the diff duplicates and for the sibling flows it should match — work
the rubric agent, reading the diff outward, does not do:

```
Agent({
  description: "Reuse & alignment PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Check reuse and alignment for pull request <owner/repo>#<n>.

    Head SHA: <sha>  — already resolved, do not re-fetch it.
    Changed files: <paths>
    Local clone: <absolute path of the repo's local clone, if present>

    Read <PLUGIN_ROOT>/skills/pr-review/references/reuse-alignment.md and
    follow it exactly. Fetch the diff ONCE. Do not delegate further. Do not
    post anything. Return only the section its Output specifies."
})
```

Also in the same message, dispatch the harness's built-in review per PR. It is a
second, independent correctness pass with its own recipe, so it catches what the
rubric's checklist steers away from. Pick by the harness you are running in:

**On Claude Code**, the built-in `/code-review` skill:

```
Agent({
  description: "Built-in code review PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Run Claude Code's built-in code-review skill on pull request
    <PR URL>: call the Skill tool with skill \"code-review\" and args
    \"medium <PR URL>\". Local clone: <absolute path, if present> — run from it.

    Never pass --comment or --fix: the caller posts after the user approves.
    If the skill tells you to report through the ReportFindings tool, do that,
    and also return the same findings as text.

    Return one row per finding — severity, file:line at head <sha>, the defect
    in one sentence, the concrete failure scenario — and nothing else."
})
```

The level is spelled out because the skill otherwise reuses whatever level was
typed last.

**On Codex**, where `/code-review` does not exist, Codex's own `codex review`
fills the same slot. It reviews a local checkout, so give it a detached worktree
at the PR head and leave the user's clone as it was:

```bash
cd <local clone> && git fetch origin <baseRefName> "pull/<n>/head"
wt=$(mktemp -d)/pr-<n> && git worktree add --detach "$wt" <sha>
(cd "$wt" && codex review --base origin/<baseRefName>) > "$wt.review.md" 2>&1
git worktree remove --force "$wt"
```

`--base` is the PR's own `baseRefName`: a stacked PR reviewed against `main`
re-reviews the PR below it. Turn each finding in the output into the same row
the Claude Code pass returns — severity, file:line at head <sha>, the defect, the
failure scenario. With no local clone, clone the repo into a temp directory first.

When a changed path is a `CLAUDE.md` or `AGENTS.md` at any depth, or sits under
`.claude/rules/`, `.claude/agents/`, `.claude/commands/`, or a `skills/<name>/`
directory, dispatch an instruction-file agent for that PR in the same message.
Skip it for any other PR.

```
Agent({
  description: "Instruction files PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Check the instruction files in pull request <owner/repo>#<n>.

    Head SHA: <sha>  — already resolved, do not re-fetch it.
    Changed files: <paths>
    Local clone: <absolute path of the repo's local clone, if present>

    Read <PLUGIN_ROOT>/skills/pr-review/references/instruction-files.md and
    follow it exactly. Fetch the diff ONCE. Do not delegate further. Do not post
    anything. Return only the section its Output specifies."
})
```

When a changed path ends in `.tsx`, `.jsx`, `.vue`, `.svelte`, `.css`, or
`.scss`, dispatch a UI-render agent for that PR in the same message. jsdom tests
have no layout engine, so a clipped or overflowing screen passes every test and
review that only reads the diff.

```
Agent({
  description: "UI render PR <n>",
  model: "sonnet",
  subagent_type: "general-purpose",
  prompt: "Check the rendered UI of pull request <owner/repo>#<n>.

    Head SHA: <sha>  — already resolved, do not re-fetch it.
    Changed files: <paths>
    Local clone: <absolute path of the repo's local clone, if present>

    Read <PLUGIN_ROOT>/skills/pr-review/references/ui-render.md and follow it
    exactly. Fetch the diff ONCE. Do not delegate further. Do not post
    anything. Return only the section its Output specifies."
})
```

Resolve the head SHA and changed-file list yourself before dispatching and fill
them into the prompt's two slots — it saves each agent a call and makes a stall
easier to retry:

```bash
gh pr view <n> --repo <slug> --json headRefOid,files \
  --jq '.headRefOid, (.files[].path)'
```

Do not review inline yourself. The orchestrator never loads the rubric; that is
the point of keeping it in `references/`.

**If an agent stalls or fails**, re-dispatch only that agent with the same prompt.
The others' results still stand — never re-run the whole batch.

## Step 3 — Merge into one report

Open with an **About** section per PR — the one-line context from Step 1
grown to what the report needs, so the reader knows what the change is for
before weighing any finding against it:

- **What it does** — two or three sentences from the PR body and file list:
  the change, why it exists, and any follow-up PR it says it unblocks.
- **Ticket** — the issue key in the title or branch, read from the tracker:
  its title and goal, its status and assignee, and where this PR sits among the
  other PRs attached to it. Say so when the PR implements only a slice of the
  ticket, or something adjacent to its headline. No key → say there is none.

```bash
gh pr view <n> --repo <slug> --json title,body,author,headRefName
```

```markdown
## Review — <N> pull requests

### About
**<owner/repo>#<n>** — <what it does>. Ticket <KEY> "<title>": <how this PR serves it>.

| PR  | Severity | file:line | Issue | Fix |
| --- | -------- | --------- | ----- | --- |
```

One table, sorted HIGH → MEDIUM → LOW across every PR, so the worst thing in
the batch is the first row regardless of which PR it came from. It holds both
the rubric agent's correctness findings and the built-in review's
findings (`/code-review` or `codex review`): where both flag the same file:line, keep one row with the rubric
agent's comment text. Then:

- **Rule violations** — a separate table. A style violation is not a bug, and
  mixing them buries the bugs.
- **Instruction files** — a separate table, only for PRs that got the
  instruction-file agent: placement, globs that match nothing, dangling pointers, skill
  descriptions.
- **Docs alignment** — per PR: Notion page, what the diff contradicts, one line
  on what to update.
- **Reuse & alignment** — a separate table: what the diff duplicates (with
  the existing `path:line` to use instead), logic to generalize, and where it
  diverges from its sibling flows. Then each PR's line naming the flows compared.
- **UI render** — a separate table, only for PRs that got the UI-render
  agent: clipped or overflowing elements with their measured sizes, then each
  PR's line naming the widths and locales rendered — or what blocked rendering.
- **Observability** — a separate table: missing logs, events to add, and
  existing events or log lines whose consumers (alerts, insights) the diff
  breaks. Then each PR's line naming which consumers were checked.
- **CI** — per PR: which jobs, which commit, green or not. Say plainly when you
  could not verify.
- **Verdict** — one line per PR.

Report faithfully. If a subagent could not verify something, carry that through
to the report rather than smoothing it over.

## Step 4 — One approval for the batch

Before asking, send the review-ready popup and ping (below), then end with:
`Post <N> comments across <M> PRs? (y/n)`

**Review-ready popup** — inside cmux only (`$CMUX_SURFACE_ID` set; otherwise skip silently), so the user sees it without watching the terminal:

```bash
cmux notify --title "Review ready: <repo>#<n>" --body "<N> findings, waiting for your decision: comment / approve / drop"
```

For several PRs, name the first and count the rest in the title (`<repo>#<n> +<M-1> more`) and give the total in the body. With nothing to decide (no findings), send the same popup titled `Review done: <repo>#<n>` with body `no findings, nothing to post`.

**Review-ready ping** — the user often starts a review and comes back hours later, so tell them it is waiting. Post once with `slack_send_message` to channel `C0CLK8TE9BK`, three lines, ask first:

```
Review ready, decide: comment / approve / drop
<PR url(s)> — <N> findings
<one line: the finding that matters most>
```

Skip the Slack ping only when there is nothing to decide (no findings and the user already said to approve). The popup is sent either way.

Wait. Nothing posts before an explicit yes.

## Step 5 — Post

On yes, post every finding pinned to its file and line — observability, reuse,
UI-render and instruction-file findings included — by calling the script directly. The `post-pr-inline-comments` skill
is `disable-model-invocation`, so the `Skill` tool refuses it.

```bash
python3 <PLUGIN_ROOT>/skills/post-pr-inline-comments/post_inline_comment.py \
  --pr <n> --repo <slug> --head-sha <sha> --file <path> --new-line <N> --body "..."
```

Docs-alignment findings post as a general note on the PR (`gh pr comment`).

Pass each PR's head SHA — the one you resolved in step 2 — as `--head-sha`. A
batch posts many comments per PR, and without it every single one pays for its
own `gh pr view`.

Post each subagent's comment text as-is — it already follows the comment
contract in `references/rubric.md`, and rewording it here loses the file:line
anchoring that contract exists to produce.

From a Slack target, once everything has posted, reply in the thread
(`slack_send_message` with `channel_id` and `thread_ts` = `ts`) with exactly
`commented` — or, when the same answer also approves (Step 6), exactly
`commented + approved` as the single reply. `replied` is the author's ack in
`address-pr-feedback`; a reviewer posting it reads as the author answering.

## Step 6 — Approve, only when told

Never approve on your own. If the user then tells you to approve a PR, run
`gh pr review <n> --repo <slug> --approve`. Run it on its own and confirm the
review state shows your `APPROVED` (`gh pr view <n> --repo <slug> --json
reviews`) before any Slack mark: the approve can be denied or fail, and a ✅ or
`approved` reply sent in the same batch would tell the author something false.
If it did not land, send no mark and tell the user. From a Slack target, once
it is confirmed, react
`white_check_mark` on the parent message and reply in the thread with exactly
`approved` — unless this round also posted comments, in which case the one
reply is `commented + approved` (Step 5).
