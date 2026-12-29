---
name: approval-check
argument-hint: <Slack thread link or PR URL>
allowed-tools: Bash(gh:*), Bash(git:*), Bash(python3:*), Read, Grep, Skill, AskUserQuestion, ToolSearch, mcp__claude_ai_Slack__slack_read_thread, mcp__claude_ai_Slack__slack_add_reaction, mcp__claude_ai_Slack__slack_send_message
description: Use when someone asks for your approval on a PR that a review bot already cleared and that only waits for a human approval — "needs your GitHub approval", "reviewer change", "is it okay to approve?", "give me the high level", or /approval-check with a Slack thread or PR link. A high-level verdict, then approve on the user's word. Not a full review; for that use pr-review.
---

# Approval Check

The bot already reviewed the code. The user wants to understand what the PR is
about and whether anything stops an approval, in a minute, not a review. They
have not seen the ticket or the code.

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

Read the linked ticket too (the PR's `linear` comment carries its text): it holds
the reason the PR body often leaves out.

A merged, closed or draft PR gets no approval: say so and stop.

Then answer two questions the bot does not ask, following sections 4 and 5 of
[reuse-alignment](../pr-review/references/reuse-alignment.md):

- **Did this need a PR?** Could the value be data, so the next change like it
  needs no PR, deploy or revert?
- **What can go?** Is something in the files it touches no longer used?

Search the tracker once for each: the no-PR route or the cleanup may already
exist, be planned, or have been tried and dropped. Read why before suggesting it
again.

## Step 2 — Verdict

Reply in chat, short:

- **Verdict** first: OK to approve, what stops it, or `OK, but not needed` when a
  route that works today replaces this PR. A route someone still has to build
  never changes the verdict.
- **Background**: two to four plain sentences for someone new to it. What the
  product area is and who uses it, how it works today, why someone wants it
  changed, and where this PR sits among its sibling PRs. Explain every feature,
  table or flag name the first time it appears.
- **What changes**: before → after as a user or operator sees it, then two to
  four bullets naming the files that matter.
- **What you are approving**: why the bot wants a human (its gate labels, in
  plain words), who is affected if it is wrong, and how it is undone.
- **Without a PR**: the data route, what it takes to get there, and whether it
  replaces this PR or only the next one. Otherwise `No`, with the reason.
- **Cleanup nearby**: what looks unused, the evidence, and where else it lives.
  Otherwise `None`, with what you checked. Offer it as a separate ticket.
- **Suggestions**: at most three more, none blocking unless said. Prefer the ones a
  diff-only bot misses: a test built on a made-up input instead of a recorded
  real one, production evidence the ticket needs before Done, a follow-up left
  open by an earlier PR in the same thread.
- What you did not check, in one line.

Then ask once: **Approve**, **Approve + suggestion** (name which), **Comment
only** (the suggestion or a question, no approval), **Hold**.

- User at the terminal: `AskUserQuestion`.
- Unattended (the `pr-dm-listener` started the session, or the prompt says the
  user is away): the `ask-yaniv` skill with `--channel C0CLK8TE9BK`
  (`agent-pr-reviews`, where `pr-review` asks too) and `--stage request-review`,
  the same four options, the PR and Slack thread as `--link`. The user reads
  it on a phone, so the whole message is about five short lines:
  - `--ticket` is `<repo>#<n>`, not the session name.
  - `--question`: at most three short sentences. What the PR changes, before →
    after, in words that need no ticket or code, and why someone wants it.
  - `--why`: at most two short sentences. The verdict with the one risk that
    matters, then the suggestion in a few words, if there is one. A data route
    or cleanup you found is that suggestion, ahead of the others.

  Leave out the rest of Step 2. The user can reply in the question's thread,
  before or after answering, and that reply reaches this session: answer it
  there with `ask.py reply <id> "<two or three short lines>"`. A question back
  is not a decision: answer it, then ask again.

## Step 3 — Approve on the user's word

Follow [pr-review Step 6](../pr-review/SKILL.md#step-6--approve-only-when-told):
re-check the head SHA has not moved since Step 1 (a new head needs Step 1 again),
`gh pr review <n> --repo <slug> --approve` with the chosen suggestion as `--body`
if any, and confirm `APPROVED` before touching Slack. Then, for a Slack target,
react `white_check_mark` on the parent and reply in the thread:
`Approved` alone, or `Approved with a small suggestion` when a body was posted.

On **Comment only**, post the text with `gh pr comment` and reply `commented:`
with the PR link in the thread, with no reaction. On **Hold**, post nothing.
