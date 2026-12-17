---
name: pr-review
argument-hint: <PR numbers or URLs, or a Slack thread link> [--deep]
allowed-tools: Bash(gh:*), Bash(git:*), Bash(cmux:*), Bash(python3:*), Bash(printf:*), Bash(pgrep:*), Bash(~/.claude/bin/slack-post.sh:*), Read, Grep, Glob, Agent, Skill, ToolSearch, mcp__notion__notion-search, mcp__notion__notion-fetch, mcp__claude_ai_Slack__slack_read_thread, mcp__claude_ai_Slack__slack_add_reaction, mcp__claude_ai_Slack__slack_send_message
description: Use when reviewing one or more pull requests named by number or URL — or by a Slack thread link that lists them — or when asked whether a PR is safe to merge. Requires explicit PR targets — it never reviews the current branch. For re-checking comments an author says they already fixed, use pr-second-review instead.
---

# Pull Request Review

Reviews one or more explicit PRs. Every PR gets a code review, including
documentation drift. Dispatch other checks by scope and risk. Merge findings
into one report and ask once before posting or approving.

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

When the requester replies after your [comment acknowledgment](#slack-acknowledgment),
invoke `pr-second-review` with the Slack link before reacting.

**Draft gate** — a draft PR is not ready for review. Once every target is
resolved, collect the metadata once per PR for the draft gate, naming, summary
and review. Reuse values passed by `pr-second-review`.

```bash
gh pr view <n> --repo <slug> \
  --json number,url,isDraft,title,body,author,headRefName,headRefOid,baseRefName,baseRefOid,files
```

If any is a draft, start nothing: no reaction, no
session rename, no browser tab, no agents. From a Slack target, reply in the
thread (`slack_send_message` with `channel_id` and `thread_ts` = `ts`) naming
the drafts, e.g. `still draft: <repo>#<n>, <repo>#<m> — tell me when ready`; from
a plain target, say so in one line. Then stop. When the author later answers
that the PRs are ready, the same Slack link starts a first review. When no
target is a draft, load `slack_add_reaction` through `ToolSearch` and react
`claude-eyes` on the parent message (Slack targets only), so the asker sees the
review has started. Approval uses the green check mark specified in Step 6.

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

**Review browser layout** — in the confirmed cmux workspace, keep the review
terminal alone in the left pane and exactly one browser surface in the right
pane. Reuse an existing browser; move it with `cmux split-off --surface <ref>
right --workspace <workspace> --focus false` when it shares the terminal's pane.
If there is no browser, create one right split with `cmux browser open` targeted
to the confirmed workspace and terminal. Close only extra browser surfaces opened
for this review, after checking the workspace's pane and surface inventory.
Preserve unrelated surfaces and the workspace name when the user asks.

Resolve the first PR's linked Linear ticket and navigate that browser to the
canonical ticket URL. If there is no linked ticket, show the first PR instead.
Keep every PR link in the report; multiple targets share this one browser.
Reuse the same surface in later review rounds. Verify the final pane inventory
and browser URL before dispatch. Skip browser layout outside cmux.

**Give the reader the context first.** Before dispatch, use the saved metadata
and the linked ticket title if there is one. One line per PR:
`**<repo>#<n>** (<author>) — <what changes and why>`.

## Step 2 — Select the scope and dispatch

Read [review scope](references/review-scope.md) for how to pin Git inputs,
reuse an earlier review, scope a follow-up to the new changes, and refresh
CI. Retain the completed report, head, and effective base per PR in the
session for its next round.

Send applicable agents for all PRs in one parallel batch. Pass the PR,
pinned review scope and head, scoped paths and patch access, and the repo
clone when available. Use Sonnet on Claude Code. Pass absolute reference
paths and the real plugin root. Agents return finding rows and any blocked
checks. The caller posts after approval. Agents do not delegate, except the
built-in review harness may manage its own work.

| Check | When | Instructions and input |
|---|---|---|
| Code review | Every full or delta review | Read `references/rubric.md`, `references/docs-alignment.md` and the matching backend/front-end checklists plus `code-smells.md` under `skills/reviewing-pr-code/references/`. Read the scoped patch and relevant callers/tests. |
| Reuse & alignment | New or changed production code, configuration, or a shared pattern | Follow `references/reuse-alignment.md` on the relevant production paths. Search sibling flows at the reviewed head. |
| Observability | Runtime behavior, failure handling, telemetry, or alerting changes | Include `references/observability.md` in the reuse agent's assignment. If only observability applies, dispatch that check alone. Inspect relevant hunks and surrounding flow. |
| Instruction files | Changed `AGENTS.md`, `CLAUDE.md`, `.claude/{rules,agents,commands}/` or `skills/<name>/` files | Follow `references/instruction-files.md` on those paths. |
| UI render | Changed `.tsx`, `.jsx`, `.vue`, `.svelte`, `.css` or `.scss` | Follow `references/ui-render.md` on the UI paths and render the affected screen where possible. |
| Built-in review | Every full review. On a delta, only for high-risk changes or an explicit request (`--deep` or equivalent) | Use the harness command below. |

**High risk** includes security or authorization, money, migrations or
data-loss risk, concurrency, breaking contracts, and broad shared runtime or
rollout changes. Apply the delta gate even if the author calls the change a
fix. Preserve separate provenance for observability and
reuse findings even when one agent runs both.

**Built-in on Claude Code:** run `code-review` with `medium <PR URL>` via
`Skill`, from the local clone when available. Give a fresh Sonnet agent this
assignment. Use neither `--comment` nor `--fix`. If instructed to use
`ReportFindings`, also return those findings as text.

**Built-in on Codex:** first follow [Codex launch](../../references/codex-launch.md)
for sandboxed macOS hosts. Run `codex --sandbox workspace-write review --base <scope-start-sha>` in a
detached temporary worktree at the pinned head, then remove the worktree.
For a full review, use the effective base of this PR so stacked PRs stay
separate. Use a temporary clone if needed. Return severity, head file:line,
defect, and failure scenario. Claude's URL-based pass covers the full PR.
If it finds an actionable issue outside a delta, include it and state that
the independent pass covered the full PR.

The parent merges results and checks CI. If an agent stalls or fails, retry
only that agent.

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

For a second round, insert the prior-comment table before the findings.
State the scope (reused, delta, or full) in the verdict. A prior comment that remains unfixed or unverified makes the verdict `NOT YET`.

The table lists the new comments Step 5 will post, one row each:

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

Use stage `review ready` for a first review. For a second review use stage `second review waiting` and counts
`<k> unfixed, <m> new`. Send one ping and use the original Slack thread if
provided.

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
  --ticket "<session name>" --stage "<stage for this round>" \
  --question "<PR title> (<PR URL>) — <counts for this round>
<What changes, in one sentence.> <Why it matters, in one sentence.>" \
  --option "Approve" --option "Comment" --option "Approve + comment"
```

- `--ticket` is the review name confirmed in Step 1. If the user kept an existing title, use that title.
- `--question` has one block per PR: its verbatim title, bare URL in parentheses, and counts for this round, then two short sentences explaining what changes and why it matters. Reuse Step 3’s **What it does**, grounded in the saved PR body and reviewed diff. Include this context in first and second reviews, even with zero findings. When change context is unavailable, say so. Separate PR blocks with a blank line and keep the detailed findings in the terminal.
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
Use the same route for a verified finding with no valid inline anchor in
GitHub's PR diff, such as a regression from reverting a prior change to the
base version. Keep related general findings in a single note.

Pass each PR's pinned head SHA as `--head-sha`. A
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

For a Slack target, record which PRs received comments. If the decision also
includes approval, wait for Step 6 before sending the acknowledgment.

### Slack acknowledgment

Send one reply in the original Slack thread with `slack_send_message` and the
original `channel_id` and `thread_ts`. Group PRs by actions completed on GitHub.
Use one line per outcome, in this order, and keep target order within each line.
Use comma-separated Slack links labeled `repo#number` and omit empty lines:

```text
commented + approved: <https://github.com/acme/widgets/pull/12|widgets#12>
commented: <https://github.com/acme/api/pull/34|api#34>
approved: <https://github.com/acme/cli/pull/56|cli#56>
```

Use only confirmed approvals and PRs where comments were posted. A failed
approval leaves that PR on the `commented` line if it received comments.
GitHub holds the findings and requests for changes.

When reading the thread, a comment acknowledgment is a reply from your Slack
identity with a `commented:` or `commented + approved:` line followed by
GitHub PR links. Also recognize the legacy whole-message bodies `commented`
and `commented + approved`. Count a reply once even when it has both lines.

**Watch the thread** after a draft reply or an acknowledgment with a
`commented:` line. Start the watcher at the timestamp of the single reply:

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
review state shows your `APPROVED` for the current `headRefOid` (`gh pr view
<n> --repo <slug> --json headRefOid,reviews`) before any Slack mark: the approve can be denied or fail, and a
reaction or `approved` reply sent in the same batch would tell the author something false.
Report failed approvals. For a Slack target, react `white_check_mark` (✅) on the
parent after all requested approvals are confirmed, then send the
[acknowledgment](#slack-acknowledgment) with each PR's confirmed outcome. If
only some approvals succeed, still include those PRs in the acknowledgment.

**Close the review workspace in any round** after every approval is confirmed and the
Slack acknowledgment succeeds when required. Report the outcome first. Run `cmux workspace close "$review_workspace"` as the last action, using the
workspace confirmed during naming. Close only a workspace dedicated to this review.
Keep it open while an approval or acknowledgment is pending or failed.
