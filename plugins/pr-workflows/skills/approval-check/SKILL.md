---
name: approval-check
argument-hint: <Slack thread link or PR URL>
allowed-tools: Bash(gh:*), Read, AskUserQuestion, ToolSearch, mcp__claude_ai_Slack__slack_read_thread, mcp__claude_ai_Slack__slack_add_reaction, mcp__claude_ai_Slack__slack_send_message
description: Use when someone asks for your approval on a PR that a review bot already cleared and that only waits for a human approval — "needs your GitHub approval", "reviewer change", "is it okay to approve?", "give me the high level", or /approval-check with a Slack thread or PR link. A high-level verdict, then approve on the user's word. Not a full review; for that use pr-review.
---

# Approval Check

The bot already reviewed the code. The user wants to know what the PR does and
whether anything stops an approval, in a minute, not a review.

## Step 1 — Read

Resolve targets from a Slack link as in
[pr-review Step 1](../pr-review/SKILL.md#step-1--require-explicit-targets) and
keep its `channel_id` and parent `ts`. Note what the bot said in the thread
(clean, findings, why it waits for a human).

For each PR:

```bash
gh pr view <n> --repo <slug> --json title,state,isDraft,headRefOid,additions,deletions,reviewDecision,body,files
gh pr diff <n> --repo <slug>
```

A merged, closed or draft PR gets no approval: say so and stop.

## Step 2 — Verdict

Reply in chat, short:

- **Verdict** first: OK to approve, or what stops it.
- **What it does**: the problem in one line, the change in two to four bullets
  naming the files that matter.
- **Suggestions**: at most three, none blocking unless said. Prefer the ones a
  diff-only bot misses: a test built on a made-up input instead of a recorded
  real one, production evidence the ticket needs before Done, a follow-up left
  open by an earlier PR in the same thread.
- What you did not check, in one line.

Then ask once with `AskUserQuestion`: **Approve**, **Approve + suggestion**
(name which), **Hold**.

## Step 3 — Approve on the user's word

Follow [pr-review Step 6](../pr-review/SKILL.md#step-6--approve-only-when-told):
re-check the head SHA has not moved since Step 1 (a new head needs Step 1 again),
`gh pr review <n> --repo <slug> --approve` with the chosen suggestion as `--body`
if any, and confirm `APPROVED` before touching Slack. Then, for a Slack target,
react `white_check_mark` on the parent and reply in the thread:
`Approved` alone, or `Approved with a small suggestion` when a body was posted.
