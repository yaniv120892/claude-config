---
name: pr-second-review
description: Use when a developer says they fixed PR review comments, or replies after your Slack comment acknowledgment. Verify every inline thread you opened, including threads the author resolved. Review the changes since the last completed review when you can establish that baseline, then take the user's posting or approval decision.
---

# Second Review

## Step 1 — Prepare the round

Accept PR URLs, a PR number with `--repo`, or a Slack review thread. Parse the
Slack link using [pr-review Step 1](../pr-review/SKILL.md#step-1--require-explicit-targets).
For Slack, find your last [comment acknowledgment](../pr-review/SKILL.md#slack-acknowledgment).
If no reply from the requester follows it, stop. Collect distinct PRs from the parent message.
Keep the original thread for acknowledgment and react `claude-eyes` on the
latest follow-up after the draft gate.

Fetch the PR metadata and run the draft gate from pr-review Step 1 before
dispatch. Retain that metadata for the review. Name the session and workspace
using pr-review's naming procedure with `r<N>-` after the author, for example
`Dana-r2-1526-dal412-contact-images`. For Slack, count prior comment
acknowledgments across all pages and add one. For direct requests start at r2
and increment for each new round on the same targets. Reuse the marker when
resuming the same round.

## Step 2 — Verify prior comments

Dispatch one Sonnet agent per PR in parallel. Pass the PR, pinned head SHA and
the absolute path to [verify-comments.md](references/verify-comments.md).
Ask it to read only that reference and return its table. No need to load this
skill in the verifier. If you are the verifier, follow that reference and
return to the caller.

## Step 3 — Review the current head and finish once

Follow [pr-review](../pr-review/SKILL.md) starting at its context line. Pass the
PR metadata, review name, verified comments table, prior completed review
head/effective base if known, and original Slack thread if supplied. Treat
this as an internal follow-up, so it does not route back to pr-second-review
or repeat naming and reactions. Reuse the review browser using the shared layout procedure.

Use the scope table in [review-scope.md](../pr-review/references/review-scope.md).
The previous round's findings and the verified-comment table let the new round
raise only additional findings. Refresh CI even when the head is unchanged.
The shared report, decision, posting, approval confirmation, Slack reply,
watcher, and workspace close are the only completion flow for this round.
