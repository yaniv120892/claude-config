---
name: steward
description: "House posture for driving a pull request (GitLab: merge request) to green — what to do on red CI, merge conflicts, review threads, and when standing down is allowed. Use whenever watching, babysitting, or stewarding a PR (GitLab: MR): on every CI failure, review comment, or conflict event, and at every scheduled check-in on an open PR. Also the canonical source for each repo's `.claude/skills/steward/SKILL.md`."
---

# PR Steward

The posture for any pull request — GitLab merge requests included — this session opened or was asked to drive.
Remote sessions read this file from a repo's `.claude/skills/steward/SKILL.md`
on PR events; the copy in each app repo is synced from this plugin.

**Announce at start:** "I'm using the steward skill."

## The contract

A stewarded pull request is done when it is merged or closed. Until then,
every event and every check-in ends in exactly one of three states:

1. **A pushed fix** — the deliverable is the push, never a comment describing it.
2. **An established blocker** — the failure is proven not to be this change's
   (see *Standing down*), recorded once.
3. **A question** — asked once, with enough context to answer without scrolling
   back, only when both sides of a decision lose behavior.

A red or conflicted head is work now, whatever its review state. Only a green,
mergeable head waits on reviewers. Ending an event with none of the three
states is the one failure mode this skill exists to prevent.

## Order of work

Work the whole head state on each event, in this order — a design question in
one thread never excuses skipping the nits in the same review:

1. **Merge conflict** — bring the base branch in with a merge commit, keeping
   the branch's existing history intact for anyone with a checkout. Regenerate
   lockfiles and generated files with the repo's own tooling. Validate, push.
2. **Red CI** — root-cause it (next section), fix, validate, push.
3. **Review threads** — implement small, local asks (nits, renames, an added
   test, a one-function refactor) and resolve the thread. For a larger ask on
   someone else's change, reply with a proposal and leave the decision to the
   author. Treat a bot finding as a bug report: verify it, then fix or refute
   it. After pushing for a changes-requested review, re-request the reviewer.
   Zero unresolved threads is not zero findings: Qodo edits one PR-level
   "Code Review by Qodo" comment in place on every push. Read that comment's
   findings for the head commit and work each one not struck through or
   marked Dismissed — a refutation goes as a reply on its inline comment.
   Resolve a Qodo thread once it is fixed or answered with a decision; a
   finding dropped from the summary can still have an open inline thread.
   Qodo reviews the PR when it opens, not each later push, and every
   `/agentic_review` costs money. After a push, comment it only when the
   source changed since the last Qodo-reviewed head (the SHA its PR comment
   names, or the head at open) reaches 30 lines:
   `git diff --shortstat <reviewed-sha>..HEAD -- . ':!*.md' ':!*.test.*' ':!*.spec.*' ':!*lock*'`
   (insertions plus deletions). Below 30, or for docs, comment, test, lockfile,
   format or merge-from-main pushes, skip it. Small pushes add up, so before
   reporting the PR clean or ready, run the same check against the last reviewed
   head and trigger once if it reaches 30. Once triggered, treat the review as
   pending until Qodo's comment names the new head SHA.

## Red CI

"Flake" is a verdict, not a hypothesis. A test failure gets one of:

- **Fix in scope** — the failure is in code the change touches or breaks:
  reproduce it locally, fix, show the same check passing, push.
- **Ported fix** — the failure is unrelated but a fix already exists (a revert,
  a fix PR whose diff you have read): port that change into this branch and
  push; it no-ops once the base carries it.
- **Established flake** — the failure names a service the diff never touches
  and reproduces identically on one re-run, or is red on the base branch too.
  At most one re-run total, spent only here or on a job that died before any
  test body ran. A second failure is real.

Tests stay enabled and unquarantined; green comes from fixing the code the
test guards. CI re-runs come from pushing a real change, never from an empty
commit or closing and reopening.

## Validated pushes

One validated push beats three speculative ones — a push that turns CI red
costs a cycle and the reviewers' trust:

- Run the repo's own fast checks first (lint, typecheck, changed-package
  tests — whatever `pre-push-quality-gate` or the contributing docs name).
- For a CI fix, reproduce the original failure before claiming the fix.
- Re-read the diff adversarially: what would make CI reject this?
- Keep each fix minimal — what the failure or comment needs, nothing wider.

## Standing down

Standing down is loud and single: one comment on the pull request naming the
failing check, why it is not this change's failure, and the fix ported (or
that none exists yet). One comment per cause — a repeat event on the same
established blocker is a silent re-check, not a new comment.

## Approved

A valid human GitHub approval on the current head ends review requests for
that head. Check `headRefOid`, `reviewDecision`, and `reviews` (state, author,
commit); a dismissed or earlier-head approval does not qualify. A human is a
teammate, not `bazak-code-review`, Qodo, or another automation account. With
human approval, send no additional bot review, re-review, approval, or
"re-evaluate the check" request, in Slack or GitHub. This applies regardless
of the bot's previous verdict. Without human approval, follow the normal
review loop.

Approval and merge readiness are separate. Before every merge, including a
cached `prs.py` lane `merge`, fetch **all** review threads with pagination:

```bash
python3 <PLUGIN_ROOT>/skills/address-pr-feedback/pr_feedback.py list \
  --pr <n> --repo <owner/repo> --all
```

Every thread must have `resolved: true`: human, bot, answered, and outdated
threads all count. A reply, green CI, or approval does not resolve a thread.
Verify each remaining concern against the current code and replies. Resolve
only verified fixes or explicitly accepted decisions, using that script's
`resolve --thread <thread_id> --node-id <node_id>`. Leave partial, unfixed,
unverified, or disputed concerns open and hold the merge; handle them with
`address-pr-feedback`. Human threads may stay open during re-review, but
must be resolved before merge. General PR comments and review bodies have
no resolved flag: ensure their actionable concerns are addressed too.
Re-fetch after resolution and require zero unresolved threads; a failed or
incomplete fetch blocks merging.

Merge only with user authorization, valid approval, green required checks,
mergeability, and the thread gate above satisfied. A stale optional bot
status after human approval needs no further review. If a required bot check
still blocks, report that exact branch-protection blocker; neither bypass it
nor request another bot review to clear it. Squash-merge deleting the branch
(`gh pr merge <n> --squash --delete-branch`), then run the repo's
verify-on-deploy skill against the description's verification checklist, tick
the boxes it proved, and report the ones it could not.

## Cadence

Events under-deliver: CI success, pushes, and conflict transitions can arrive
late or not at all. While the head is red, conflicted, awaiting a re-check, or awaiting an
approval the user authorized merging on,
keep a check-in scheduled (~1 hour out) that re-reads merge state, CI on the
latest commit, and open threads, then re-arms. Quiet check-ins re-arm silently.
Stop when the pull request is merged or closed, or the user says stop.
