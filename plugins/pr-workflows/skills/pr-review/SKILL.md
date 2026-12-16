---
name: pr-review
argument-hint: <PR numbers or URLs, or a Slack thread link> (one or more, required)
allowed-tools: Bash(gh:*), Bash(git:*), Bash(cmux:*), Bash(python3:*), Bash(printf:*), Bash(pgrep:*), Bash(~/.claude/bin/slack-post.sh:*), Read, Grep, Glob, Agent, Skill, ToolSearch, mcp__notion__notion-search, mcp__notion__notion-fetch, mcp__claude_ai_Slack__slack_read_thread, mcp__claude_ai_Slack__slack_add_reaction, mcp__claude_ai_Slack__slack_send_message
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
`claude-eyes` on the parent message (Slack targets only), so the asker sees the
review has started. Use Claude custom emoji for automated reactions and reserve
standard emoji for the user's own reactions.

A branch, the current checkout, or local changes are not targets, even when the
user names them outright ("review my current branch"). The current branch is
routinely a different ticket, stale, or stacked under the change actually being
reviewed. So with no target in the request, your whole reply is one question —
which PRs? — and you read no code until it is answered:

- Run `gh pr view --json number,url` once. If it finds an open PR for the
  current branch, name it in the question, so a one-word yes confirms it.
- When the ask was about local changes, add that `/code-review` (on Codex,
  `codex review --uncommitted`) reviews a diff without a PR.

### Name the review session and workspace

After the draft gate, use the same name for the current session and its cmux
workspace. If `pr-second-review` supplied a name for this round, reuse it as-is.
Otherwise use `<Author>-<ticket number>-<PRs>-<2-3-words>`, for example
`Dana-1526-dal412-contact-images`. Take the ticket number (`RDBAZ-1526` → `1526`,
no project prefix) from the first PR's title or branch (omit it if absent). The
author is a first name, capitalised, taken from that PR's login without its
digits (`shlomo666` → `Shlomo`, `dima375` → `Dima`). Use `<short repo><n>` in target order, with `plus<N>` for the targets
beyond the first two. Keep the name near 50 characters by shortening the topic.

- **Codex session:** call `mcp__codex_tui__set_thread_title` with `title` set to
  the review name and omit `threadId` to target the calling session. This works
  without cmux.
- **Claude Code session:** on the confirmed session surface, use
  `cmux send --surface "$CMUX_SURFACE_ID" "/rename $review_name"` followed by
  `cmux send-key --surface "$CMUX_SURFACE_ID" Enter`.
- **cmux workspace:** use `$CMUX_WORKSPACE_ID` or the caller from
  `cmux identify --json`. When Codex has neither, inspect `cmux workspace list
  --json` and use the workspace ref only if its latest submitted message
  uniquely matches this invocation. The focused workspace can belong to a
  different session. With a confirmed workspace, run
  `cmux workspace rename "$review_workspace" --title "$review_name"`.

Use the host's return value or read back both titles to confirm the rename.
Honor any explicit request to keep an existing title. Skip a cmux rename when
the workspace cannot be identified. Carry the review name into the Step 4 ping.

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

The report has one fixed skeleton. Every review, every PR, every round fills the
same fields in the same order, so the reader learns where to look once. Say
nothing to the user while agents run — no per-agent recap, no partial findings;
the merged report is the first thing after the Step 1 context line.

Each agent already returns rows in the table's columns (see `rubric.md`'s
output contract), so copy them: add the `#`, sort, and merge duplicates.

````markdown
**<repo>#<n>** — <PR title>

| | |
|---|---|
| **What it does** | <two or three sentences from the PR body and file list: the change, why, any follow-up it unblocks> |
| **Added** | <new code, files, copy, tests> |
| **Removed** | <deleted code, files, behaviour> |
| **Infra changes** | <...> |
| **DB changes** | <...> |
| **Redis changes** | <...> |
| **Agent changes** | <...> |

| # | Level | Type | Found by | File : line | Issue | Solution |
|---|---|---|---|---|---|---|
| 1 | MED | Unverified UI | UI render | src/x.tsx:89 | <what fails, consequence first> | <the fix> |

**Verdict:** <NOT YET | SAFE TO MERGE> — <one line: what must happen first>
Not posting: <one line: what was dropped and why, or "nothing">
````

The header carries these seven fields and nothing else: no author, ticket, head
SHA, CI line or agent count. Fill Infra, DB, Redis and Agent from the PR's file
list and diff (Terraform/Helm/Docker/CI config; migrations and schema; Redis
reads and writes; Mastra and tenant agent code, prompts, tools). A PR that
touches none writes `None` plus the basis (`None. Platform UI files only.`,
`None. No migration files.`); a field is never left out.

The table lists exactly the comments Step 5 will post, one row each:

- **Level** — `HIGH`, `MED`, `LOW`, `NIT`, sorted in that order.
- **Type** — one of `Bug`, `Test gap` (any comment asking for a committed spec),
  `Unverified UI`, `Reuse`, `Copy`, `Style`, `Question`.
- **Found by** — the agent: `Code review`, `Built-in review`, `Reuse & alignment`,
  `UI render`, `Observability`, `Instruction files`. Two agents on the same
  file:line is one row, `A + B`, with the rubric agent's text.
- **Issue** and **Solution** — the comment's failure sentence(s) and its fix. A
  finding with no concrete fix has Type `Question` and the question as Issue.

A batch of PRs opens with an overview table, then one block above per PR:

```markdown
| PR | About | Comments | Verdict |
|---|---|---|---|
| <repo>#<n> | <one line> | <count by level> | NOT YET |
```

A PR with nothing to post gets the header, an empty table row `None`, and its verdict.

Docs-alignment findings (a general note, not a line comment) and rule violations
the rubric filed under B are rows too, Type `Style`, File `PR` when no line fits.
CI state and a stalled or unverifiable check go in the verdict line: say plainly
when you could not verify, rather than smoothing it over.

## Step 4 — One approval for the batch

Before asking, send the review-ready popup and ping (below), then end with:
`Post <N> comments across <M> PRs? (y/n)`

**Review-ready popup** — inside cmux only (`$CMUX_SURFACE_ID` set; otherwise skip silently), so the user sees it without watching the terminal:

```bash
cmux notify --title "Review ready: <repo>#<n>" --body "<N> findings, waiting for your decision: comment / approve / drop"
```

For several PRs, name the first and count the rest in the title (`<repo>#<n> +<M-1> more`) and give the total in the body. With nothing to decide (no findings), send the same popup titled `Review done: <repo>#<n>` with body `no findings, nothing to post`.

**Review-ready ping** — the user often starts a review and comes back hours later, so tell them it is waiting. Post it once to channel `C0CLK8TE9BK` as the Yaniv Agent bot, with `ask.py` (run with `run_in_background: true`; it blocks until a button is pressed):

```bash
python3 ~/.claude/skills/desk/scripts/ask.py --channel C0CLK8TE9BK \
  --ticket "<session name>" --stage "review ready" \
  --question "<PR-url|dal#405> · <PR-url|mastra#123> — <N> findings" \
  --option "Approve" --option "Comment" --option "Approve + comment"
```

- `--ticket` is the review name confirmed in Step 1. If the user kept an existing title, use that title.
- `--question` is one line: each PR as a `<url|repo#n>` link, short repo name (`dal`, `mastra`, `infra`, `gw-api`, `frontend`), then the counts. Nothing else; the findings stay in the terminal.
- The script adds **Open in browser** (claude.ai session) and **Open in cmux** (the listener focuses this workspace) buttons, and an **Other…** button for free text such as "drop".
- A non-zero exit carries Slack's error; report it. Never `slack_send_message` or `slack-post.sh` for this ping: the first posts as the user and notifies no one, the second has no buttons.

On Codex in cmux, run the bundled `ask_review.py` in the background. Pass the confirmed cmux surface as its first argument, then pass the same
`ask.py` arguments shown above. The script submits the saved button decision to that Codex
session with one `cmux paste --submit` call. Read the recorded decision by its Desk request ID
before acting. The background output also carries free-text answers.

The press is the batch approval: **Approve** approves with no comments, **Comment** posts the findings (Step 5), **Approve + comment** does both, Other is the user's own instruction. If the user answers in the terminal first, run `ask.py close <id> "<what they chose>"` before acting.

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

Every comment has the same shape: a small table, then the failure sentence(s)
and any suggestion block. Build it from the report row — Level spelled out
(`HIGH`, `MEDIUM`, `LOW`, `NIT`), Type, Found by, and the Solution as the Fix:

```markdown
| | |
|---|---|
| **Level** | MEDIUM |
| **Type** | Bug |
| **Found by** | Code review |
| **Fix** | <one line> |

<failure sentence(s), consequence first>

<optional question, or a suggestion block>
```

Use the agent's comment text for the sentences as-is; rewording loses the
file:line anchoring the comment contract in `references/rubric.md` exists to
produce.

From a Slack target, once everything has posted, first send the **summary
reply** in the thread (`slack_send_message` with `channel_id` and `thread_ts` =
`ts`), so the asker sees what the PRs are and what the review found without
opening GitHub. Per PR, in target order: a line `<repo>#<n> — <few words: what
the ticket/PR is for>`, the counts `HIGH 1 · MED 2 · LOW 0 · NIT 3`, then one
line per finding, most severe first: `HIGH src/x.ts:42 — <issue in a few
words>`. Count and list every posted comment, nits included, from the Step 4
table's Level column. Then, as a second message, reply in the same thread
with exactly `commented` — or, when the same answer also approves (Step 6), exactly
`commented + approved` as the single ack. The summary goes first and the ack
stays bare: `pr-second-review` finds the ack by exact match, and the watcher
starts from the ack's `ts`. `replied` is the author's ack in
`address-pr-feedback`; a reviewer posting it reads as the author answering.

**Watch the thread** — from a Slack target, after every thread reply you send
except one that ends in `approved` (the `commented` above, the draft-gate reply
in Step 1), watch it so the requester's answer starts the next round without
the user relaying it:

```bash
python3 ~/Develop/claude-config/scripts/pr-dm-listener/wait_slack.py <channel_id> <ts> <your reply's ts>
```

Run it with `run_in_background` (never `nohup … &`: nothing would wake the
session), one per thread (`pgrep -fl wait_slack.py` first). `<your reply's ts>`
is the `ts` the send returned, not the parent's, or every handled reply wakes it
again. A DM reply is pushed to the `pr-dm-listener` and the watcher wakes
within seconds; a channel or group thread (the listener only gets DM events) and
any thread while the listener is down are polled every 2 minutes, idle
00:00–07:00. **On Codex add `--cmux-send`**: a Codex session is not woken when a
background process exits. Set `CMUX_SURFACE_ID` to the confirmed surface so the watcher can submit the reply there. It gives up after 16 hours and dies with the
session; say so. On exit, its first line is:

- `REPLY`, then one JSON line per reply, already reacted `:claude-eyes:` (a line with
  `reacted: false`: add it with `slack_add_reaction`, `emoji: claude-eyes`). When one is from the requester (the
  parent message's `user`), invoke `pr-second-review` with the Slack link, or
  `pr-review` again after a draft-gate reply; it ends with the review-ready
  ping. Replies from anyone else: restart the watcher after the latest one.
- `NOSCOPE`: its token cannot read this conversation. Tell the user in one line.
- `TIMEOUT`: tell the user the requester never answered.

## Step 6 — Approve, only when told

Never approve on your own. If the user then tells you to approve a PR, run
`gh pr review <n> --repo <slug> --approve` at once: the user's word is the
decision, so pending or red CI, declined comments and unverified UI do not hold
it back. Name any of them in one line afterwards so the user knows what
the approval went out with. Run it on its own and confirm the
review state shows your `APPROVED` (`gh pr view <n> --repo <slug> --json
reviews`) before any Slack mark: the approve can be denied or fail, and a
reaction or `approved` reply sent in the same batch would tell the author something false.
If it did not land, send no mark and tell the user. From a Slack target, once
it is confirmed, react
`claude-dancing` on the parent message and reply in the thread with exactly
`approved` — unless this round also posted comments, in which case the one
reply is `commented + approved` (Step 5).
