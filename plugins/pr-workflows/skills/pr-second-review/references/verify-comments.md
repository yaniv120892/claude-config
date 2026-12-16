# Verify the prior comments

The caller supplies the PR, repo, and head SHA. List your inline threads,
including ones already resolved, with:

```bash
python3 <PLUGIN_ROOT>/skills/verify-resolve-pr-comments/pr_review_comments.py \
  list --pr <n> --repo <slug>
```

For each thread, check the smallest relevant section of the file or tests at
the supplied head. Start from the comment's path and line, accounting for
renames or moved code. Use `git show "<HEAD_SHA>:<PATH>"` in a clone with the
object, or the GitHub Contents API with `ref=<HEAD_SHA>`. Expand to callers
or relevant patch hunks when needed. A resolution by anyone is workflow state,
so verify even threads you resolved yourself. With no threads, return an
empty table without reading code.

Mark **fixed** when the concern is gone, **still open** when it persists,
**follow-up / N/A** for an explicitly deferred suggestion, or **unverified**
if the evidence is unavailable. Only fixed and N/A count as complete.
Resolve confirmed fixes still open at GitHub using:

```bash
python3 <PLUGIN_ROOT>/skills/verify-resolve-pr-comments/pr_review_comments.py \
  resolve --pr <n> --repo <slug> --thread <thread_id> --node-id <node_id>
```

Confirm the PR is still at the supplied head before resolving. If it moved,
return the stale result to the caller to verify again. Report any resolution
failure. Leave already resolved threads alone, including those the author
closed and you verified as unfixed.

Return the head SHA, which threads you resolved, and one row per prior thread:

| # | Level | Type | File : line | Comment (short) | Resolved? | Actually fixed? |
|---|---|---|---|---|---|---|
