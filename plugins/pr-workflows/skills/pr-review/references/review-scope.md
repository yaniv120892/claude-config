# Review scope

Use the PR's head and base OIDs from the caller. In the correct clone, fetch
the PR head and base branch when those objects are missing. Compute the
effective base with `git merge-base <base-oid> <head>`. Inspect pinned objects
without checking out someone else's branch.

For a first review, start at the effective base. For a follow-up, use the head
and effective base recorded by a completed review of this same PR as the
baseline. A comment's commit ID, a Slack acknowledgment, or a partial report
alone cannot establish what was reviewed.

| Evidence | Scope |
|---|---|
| Completed baseline, same head and effective base, same PR scope | Reuse the previous review findings after checking the old comments. Skip code agents. |
| Completed baseline, same effective base, prior head is an ancestor, and the changes stay within the reviewed scope | Review the delta from the prior head to the current head. |
| Prior head/base unknown, changed effective base, rewritten history, incomplete coverage, materially wider scope, or user explicitly asks for a full review | Review the full PR from its current effective base. |

Check ancestry with `git merge-base --is-ancestor <reviewed-head> <head>`. A
wider scope includes a newly affected subsystem or a new rollout or migration
risk. Read changed paths before deciding. If the user explicitly requests the
built-in pass, run it even if a report could be reused. On an unchanged head
use the full PR for that pass.

Make the scoped patch available in a temporary file. Use
`git diff --find-renames <start> <head>` redirected to the file. Derive old and
new paths from the same range with `git diff --name-status --find-renames` so a
delete, rename or revert still triggers applicable checks. Provide specialists
only their paths, using `git diff <start> <head> -- <paths>` or slices of the
supplied patch. The parent reads path and summary data. Each reviewer opens
only the patch or slices it needs. Keep the full PR patch available on demand
for inline anchor checks. If Git objects cannot be obtained, use one
`gh pr diff` saved to a file for a full review. Compare the live head and base
to the pinned metadata before and after fetching it. If incomplete, report the
check as unverified. A full review with unknown effective base cannot be used
as a delta baseline later. If the delta has no file changes, skip code
agents and still finish comment verification and CI.

Keep earlier actionable findings that are still open and relevant. The old
comments table already covers posted findings, so do not propose posting
them again. For a delta, review the changes in context at the current head,
including affected callers and tests. A revert to the PR's base version can
still introduce a regression relative to the reviewed version.

For every scope, refresh CI with
`skills/verify-resolve-pr-comments/pr_review_comments.py ci` and check the
current head and base against the pins before reporting. Follow
`verify-pr-state` Step 2 for CI, including treating unknown as unverified.
If the head or base moved, do not present the prior review as current.
