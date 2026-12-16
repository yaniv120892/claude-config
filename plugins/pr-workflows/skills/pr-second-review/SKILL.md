---
name: pr-second-review
description: Use when a developer says they fixed review comments and wants a second-pass check — "check if fixed", "they fixed it", "second review", a follow-up after review comments were posted, or a Slack review thread where the author replied after your `commented`. Shows ALL comments I posted (including already-resolved ones — developers sometimes self-resolve without fixing), verifies each against the latest diff, resolves confirmed fixes, runs a fresh pr-review round for anything new, then approves.
---

# Second Review — verify fixes, review again, approve

## Step 0 — Parse the target

A **PR target** is a full PR URL, or a bare number plus `--repo`. From
`https://github.com/owner/repo/pull/437`: repo = `owner/repo`, number = `437`.

**A Slack thread link** (`https://<workspace>.slack.com/archives/<channel_id>/p<digits>`)
stands for the PRs in its parent message. `ts` is the digits after `p` with a `.`
inserted six from the end (`p1793262604241709` → `1793262604.241709`). Read the
thread with `slack_read_thread`, then:

1. Find your last review ack — a reply that is exactly `commented` or
   `commented + approved`. The replies after it are the author's answer.
2. No reply after it → the author has not asked for a re-check. Say so and stop.
3. Load `slack_add_reaction` through `ToolSearch` and react `claude-eyes` on the
   latest reply after `commented`, so the author sees the re-check has started.
4. Take every PR URL in the parent message as a target. Keep `channel_id` and
   `ts` — Steps 6 and 7 report back to that thread.

## Delegate the verification to a Sonnet subagent

**Do not run Steps 1–5 inline.** Checking each comment against explicit fixed/not-fixed criteria is a well-specified task that doesn't need this session's model tier or its accumulated context.

**Anti-recursion guard:** if your own task prompt already identifies you as the dispatched pr-second-review subagent, skip this section and Step 0, run Steps 1–5, and return.

**Name this round before dispatch.** Use [Name the review session and workspace](../pr-review/SKILL.md#name-the-review-session-and-workspace)
with the resolved PR targets and add `r<N>-` after the author (the author stays the prefix). For example,
`Dana-r2-1526-dal412-contact-images` is the first re-check. Apply
the new round marker to both titles and replace any prior one.

- **Slack thread:** count your exact `commented` and `commented + approved`
  replies across all pages through the last review ack, then add one. Two acks
  mean `r3-`.
- **Direct PR targets:** use `r2-` for the first re-check. For another re-check
  of the same targets in this session, increment the previous round. Reuse the
  current round when resuming it after an interruption.

Keep the full name for Step 6 and the review-ready ping. Then spawn one
subagent per PR, all in a single message:

```
Agent({
  description: "Second-pass review PR <n>",
  model: "sonnet",
  prompt: "You are the pr-second-review subagent. Invoke the pr-second-review skill
    yourself and run Steps 1–5 only — you are the dispatched subagent, so do not
    delegate further. Pull request: <number/URL>. Repo: <slug>. Return the head
    SHA, the Step 4 status table, and which threads you resolved."
})
```

Hold each status table for the report and continue with Step 6 yourself; show the user nothing until the merged report.

## Step 1 — Fetch metadata and all review threads in parallel

```bash
# metadata
../creating-prs/pr-meta.sh <NUMBER> --repo <slug>

# my own inline threads, with the authenticated user resolved for me
python3 ../verify-resolve-pr-comments/pr_review_comments.py list --pr <NUMBER> --repo <slug>

# Latest diff
gh pr diff <NUMBER> --repo <slug>
```

## Step 2 — Extract ALL comments I posted

The `list` command above already returns exactly this: every inline thread whose
first note is yours, resolved or not, with the authenticated user resolved for
you. Do not re-parse the raw comment JSON — the script has already normalised
it.

Each thread carries `thread_id`, `body`, `file_path`, `line`, `resolved`, and
`resolved_by`. Triage on the last two:

| `resolved` | `resolved_by` | Read it as                                                                                                            |
| ---------- | ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `false`    | `null`        | 🔴 open — verify against the diff                                                                                     |
| `true`     | you           | ✅ you already closed it                                                                                              |
| `true`     | someone else  | ⚠️ **suspicious** — the author may have self-closed it without fixing the code. Always verify these against the diff. |

Both flags are real, but they are still claims about the code, not evidence
about it — verify a `true` against the diff rather than trusting it.

## Step 3 — Verify each comment against the latest diff

For every comment I posted (resolved or not), read the relevant section of the new diff or the updated file at HEAD and decide:

- **Fixed** — the concern is gone in the new code (name changed, test added, type corrected, duplication removed, etc.)
- **Not fixed** — the code still has the problem I flagged.
- **Follow-up / N/A** — the comment was explicitly a suggestion for a future change; treat as fixed.

To read a file at HEAD:

```bash
gh api "repos/<slug>/contents/<PATH>?ref=<HEAD_SHA>" --jq '.content' | base64 -d | cat -n
```

## Step 4 — Build the Round 1 comments table

The subagent returns this table; it goes into the final report (Step 6), not to
the user on its own. One row per comment you posted, with the Level and Type
from the comment's own table:

| #   | Level | Type     | File : line | Comment (truncated)  | Resolved?       | Actually fixed? |
| --- | ----- | -------- | ----------- | -------------------- | --------------- | --------------- |
| 1   | LOW   | Bug      | src/x.ts:12 | Missing `public` on… | ✅ by me        | ✅ Yes          |
| 2   | MED   | Test gap | src/y.ts:40 | Test missing assert… | ⚠️ by developer | ❌ No           |

If any comment is **not actually fixed** — regardless of who resolved it — say so clearly; the PR is not approvable this round.

## Step 5 — Resolve all unresolved-by-me discussions that are confirmed fixed

For each of my threads that is not already resolved by me and whose concern is confirmed fixed:

```bash
python3 ../verify-resolve-pr-comments/pr_review_comments.py resolve --pr <NUMBER> --thread <ID> --node-id <NODE_ID> --repo <slug>
```

Run in parallel. Skip threads already resolved by me.

## Step 6 — Run a fresh pr-review round

The fixes are new code, and the first round can have missed things. Invoke the
`pr-review` skill through the `Skill` tool with the **PR URLs** as args to
avoid routing back here. Pass the full review name from this round and each
PR's Step 4 table. Tell `pr-review` to preserve the name and raise only new
findings because the comments in the tables are already verified.

The report uses `pr-review` Step 3's skeleton unchanged: the header with its
seven fixed facts, the table of new comments to post (`None` when there are
none), then the verdict. A second round adds one block between the header and
that table: the **Round 1 comments** table from Step 4, so the reader sees
what was fixed before what is new.

`pr-review` merges its report and posts GitHub comments on yes. Hand the
approval decision and any Slack acknowledgment back to Step 7.

## Step 7 — Approve

If the user explicitly approves, approve the PRs they selected:

```bash
gh pr review <NUMBER> --approve --repo <slug>
```

When the user approves, run the approval even if findings remain or CI is red
or pending. Report those conditions with the result.

**Mark approval only after it is confirmed.** The approve can be denied or fail
(a permission classifier, a 403), and a reaction or `approved` reply sent
alongside it tells the author something false. Run the approve on its own, then confirm
the review state shows your `APPROVED`:

```bash
gh pr view <NUMBER> --repo <slug> --json reviews \
  --jq '[.reviews[] | select(.author.login == "<me>") | .state] | last'
```

When every PR in the batch has a confirmed approval, react `claude-dancing`
on the Slack parent, if supplied. Report any failed or unconfirmed approval.

When a PR waits, send the review-ready ping before ending the turn, once, exactly as `pr-review` Step 4 (**Review-ready ping**) does, with this stage and counts:

```bash
python3 ~/.claude/skills/desk/scripts/ask.py --channel C0CLK8TE9BK \
  --ticket "<session name>" --stage "second review waiting" \
  --question "<PR-url|dal#405> · <PR-url|mastra#123> — <k> unfixed, <m> new" \
  --option "Approve" --option "Comment" --option "Approve + comment"
```

On Codex in cmux, use the same `ask_review.py` handoff as [pr-review Step 4](../pr-review/SKILL.md#step-4--one-approval-for-the-batch).
Pass the confirmed surface, then the arguments above.

From a Slack target, send at most one reply in the original thread
(`slack_send_message` with `channel_id` and `thread_ts` = `ts`). Use the exact
body from the table. Keep findings and requests for changes in the GitHub
review.

| Comments posted this round | All approvals confirmed | Reply                  |
| -------------------------- | ----------------------- | ---------------------- |
| yes                        | yes                     | `commented + approved` |
| yes                        | no                      | `commented`            |
| no                         | yes                     | `approved`             |
| no                         | no                      | Skip the reply         |

After a `commented` reply, watch the thread again exactly as `pr-review` Step 5
(**Watch the thread**) says, so the requester's next answer starts another round.

**Close the review workspace** after GitHub confirms your approval on every
PR in the batch and the Slack acknowledgment succeeds when applicable. Report
the outcome before closing. Use the cmux workspace confirmed during naming
and run `cmux workspace close "$review_workspace"` as the final action. Leave
it open when any approval or required acknowledgment is pending or failed, or
when you cannot verify the workspace belongs to this review.
