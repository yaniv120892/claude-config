---
name: pr-polish
description: Use to run the full review battery on a pull request you authored, fix everything it finds, then drive it to green CI and handle bot review comments. Triggers on "run the full battery on my PR", "simplify, code-review, pr-review, prune-comments and fix all issues", "polish PR <n>", "fix all issues then wait for CI and Qodo".
---

# Polish My PR

One pass over a PR you own: review and simplify it, fix every finding, audit the result against your rules, prune comments,
get a Codex review and fix what holds up, prove the change on a local stack, check it against the ticket, push, wait for
CI, answer the bots, then write the author self-check for the final head. It ends at a green PR with every
thread answered and a self-check that names its head SHA. Merging and pinging reviewers stay with the user.

**Announce at start:** "I'm using the pr-polish skill."

## Step 1 — Target

A PR number or URL. With none, run `gh pr view --json number,url,headRefName`, name the PR it finds,
and ask one question to confirm. Resolve `owner/repo`, the worktree path, and the head SHA.

A change that spans several repos has one PR per repo: run every step per PR, each from its own
worktree, and give one report.

**Unattended runs:** as a subagent or scheduled run, there is no user to ask. Take the recommended
answer wherever a step says to ask, and list each such decision under "Open questions" in the report.
Run every review agent in the foreground, or block on each one's result, and hand back only after
all of them have reported: a result that arrives after the hand-back is lost.

**Branch held by another worktree:** work in the worktree that has the branch checked out. When that
worktree belongs to a live session, stop and report it.

## Step 1a — Preflight

Before any review agent starts, check what would stall the run later and report each result in one line:

- **Draft:** a draft gets no review. Say so and offer `gh pr ready <n>`.
- **Unpublished internal packages:** for each `@bazak/*` version the PR's `package.json` changes,
  `pnpm view <name>@<version> version` must print it. When one is missing, the pre-push build fails:
  name the release that unblocks it and hold the push until it lands, instead of retrying.
- **Git-tag dependencies:** for each dependency the PR pins as `github:<owner>/<repo>#<tag>`, the tag
  must exist (`git ls-remote --tags`) and the lockfile's `resolved` commit must be the tag's commit.
- **Workflow scope:** when the diff touches `.github/workflows/`, `gh auth status` must list the
  `workflow` scope; otherwise hand the user `gh auth refresh -s workflow`.
- **Gate:** run the repo's quality gate exactly as its CI workflow does, flags included (a shared gate
  may lint with `--max-warnings 0` where the local script does not). Fix a red gate before Step 2: a
  review of code that fails its own gate misses the real failure. A test that fails here and passes
  alone on rerun is a flake: report it by name and continue.
- **Diff size:** classify the diff, since Step 2 scales to it.
  - *Dependency-only:* manifests and lockfiles, plus call sites a bump forced.
  - *Small:* under about 50 changed lines outside generated files.
  - *Full:* everything else.
  - *Delta:* the PR's Proof of Work names a SHA (Step 3g writes it) that
    `git merge-base --is-ancestor <sha> HEAD` confirms, and HEAD has commits since. That SHA is
    `<from>`: classify `<from>..HEAD` alone, and review that range in Step 2. With no such SHA, or
    one a rebase orphaned, the PR is not Delta.
- **Lockfile churn:** a lockfile diff with no manifest change behind it is regenerated noise or a
  silent upgrade. Restore it from the base, or name the manifest line that explains it.

A blocker here gates the push, not the review: continue to Step 1b.

## Steps 1b–3c — Review and fix

Read `${CLAUDE_PLUGIN_ROOT}/references/review-and-fix.md` and run it in **full** mode, at the Step 1a
diff size (a *Delta* PR runs it in delta mode on the new commits), with the Step 1a gate result. It
syncs with base, reviews, fixes, audits the rules, prunes comments and reviews your own fixes; its step
numbers are the ones this skill refers to below.

## Step 3d — Codex review

Every review so far ran on Claude, often the model that wrote the code, so it shares the writer's
blind spots. Skip this step for a *Dependency-only* diff, or when `codex login status` says Codex is
not signed in, and say which in the report.

Commit the fixes first: Codex reviews committed history. Then run the command in
`/pr-workflows:codex-pr-review` Step 2 from the PR's worktree, with its pinned model and the PR's own
base as `--base`. A *Delta* PR reviews each new commit with `--commit <sha>` instead (`--base` takes
a branch, not a SHA). Keep to that skill's data boundary:
the first run in an org that has not sent code to Codex waits for the user's yes; an unattended run
skips it and lists it under "Open questions".

Do not invoke that skill: it pushes, and this one pushes in Step 4. Give each finding one of its Step 3
verdicts (fix, push back, duplicate) under the review-and-fix Step 3 rules. Fixes go in as commits,
and Step 3c's `/code-review` pass runs over them.

## Step 3e — Prove it on a local stack

A green gate proves the specs pass, not that the feature works, and `bazak:verify-changes` only checks
dev and prod after the merge. This step proves the change before the push, on services you run.

Skip it when the diff changes no runtime behaviour (dependency-only, docs, comments, tests alone).
Otherwise:

- **Boot what the change runs in**, from the PR's worktree. The repo's own run skill wins: in a Bazak
  repo, `bazak:bazak-workspace` boots gateway, mastra and assistant together, loading each repo's
  branch when the ticket has a PR per repo. Elsewhere, `/run`.
- **Exercise the changed behaviour where its user meets it**, by the surface table in
  `bazak:verify-changes` §2: `curl` an endpoint, drive the UI in a browser, run the job once, send a
  chat turn for an agent change. Include the negative case the change targets (flag off, empty data,
  bad input), not only the happy path.
- **Capture the evidence** (responses, log lines, a screenshot or short GIF per changed UI state) for
  the Proof of Work, with the SHA it ran on.
- **A run that shows the change wrong** is a finding: fix it, commit, rerun.
- **Blocked** (a missing secret, an external service with no local stand-in): say what blocked it, run
  what does run, and name the ticket-env check that would cover the rest. Never report it as passed.
- **Stop every service you started**; leave databases and containers as you found them.

A *Delta* PR reruns the proof only when the new commits touch what it shows.

## Step 3f — Spec check against the ticket

The reviews so far ask whether the code is right, not whether it is what the ticket asked for. Skip
this step when the PR names no ticket, or for a *Dependency-only* diff.

Dispatch the `bazak:spec-review` agent on the committed head. Brief it with the inputs its definition
lists: the ticket key, the heads with each clone path, the PR number, the decisions the user made in
this session, and your self-check, one line per ticket requirement saying where the diff meets it. Leave
out your reasoning about the change. Without the bazak plugin, a fresh `general-purpose` agent does its
checks 1, 2, 8 and 9 (ticket, stakeholder's words, bloat, unneeded changes) from the ticket and the diff.

- **FAIL:** fix each failure, commit, and rerun the agent until it reports PASS or QUESTIONS.
- **QUESTIONS:** ask them all in one `AskUserQuestion` batch, recommendation first, and apply the
  answers. Unattended, keep the code as it is and list each question under "Open questions".
- **Ticket text stale** (the diff follows a later decision the ticket lacks): put the proposed ticket
  update in the report. Do not edit the ticket.

A *Delta* PR reruns the check only when the new commits change behaviour, not when they only answer
review threads.

## Step 3g — Pre-push sweeps

Reviewers keep flagging these four even where a written rule already covers them, so check them
mechanically on the diff before pushing. Fix each hit; a hit you keep gets one line in the report.

- **Stale references.** For every identifier, value, flag, env var or ticket key the diff removes or
  renames (`git diff origin/<base>...HEAD | grep '^-'`), `rg` the old string across the repo —
  `docs/`, `*.md`, docblocks, TODOs, skill files, env tables. Fix every hit the change made false.
  A TODO must not point at a ticket this PR closes.
- **Guards that don't bite.** For each new branch, filter, assertion or guard, delete or invert it
  locally, run the specs, and confirm a named one fails; restore. Add the missing spec, negative
  and empty-state cases included, when none fails.
- **Anonymous callbacks.** In the added lines, find inline callbacks with a block body that holds a
  branch or more than one statement (`=> {` passed as an argument or JSX prop). Where the repo's
  rules or the global `typescript.md` prefer named functions, extract them. When the repo's
  `AGENTS.md` or `CLAUDE.md`, rules or lint config require named callbacks, also extract `map`/`flatMap`/`filter`
  callbacks that hold more than one expression: the global `map`/`filter` exemption yields to the
  repo's stricter rule. Also check added
  functions for missing explicit return types where the repo's rules require them.
- **Final-head proof.** Run the "before ready" steps in the repo's `AGENTS.md` or `CLAUDE.md` (evals, smoke runs) on
  `git rev-parse HEAD`, after the last fix, and name that SHA in the Proof of Work. A prompt,
  skill-description or tool-description change gets a before/after model run on the host-visible
  text, not only a fixture.

## Step 4 — Commit and push

- PR with several commits that are reviewed one by one: `git commit --fixup=<owning commit>`, then
  `GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash origin/<base>`, then `git push --force-with-lease`.
- Otherwise: a new commit.

Before every push, `git fetch origin <base>`; when the base moved, return to Step 1b. Then run the
full gate again and push only on green, as one `&&` chain: a fix made for one finding breaks a spec
elsewhere.

Commit messages are Conventional Commits and follow the repo's attribution rules. The PR title follows the title format in `creating-prs`.

After the last push, run `/pr-workflows:writing-pr-description` on the PR at the pushed head, and pass
it the Step 3e evidence with the SHA it ran on. It rewrites the body against the full diff and posts the
Proof of Work comment. With no fix commit and a Proof of Work that names HEAD, skip it.

## Step 5 — CI

Run `gh pr checks <n> --watch --interval 30` in the background, for at most twice the repo's usual CI time (a shell
loop with a deadline; macOS has no `timeout`). Past that, report the check that is still running.
On red, follow the `steward` skill: root-cause, fix, push, watch again. Green counts only on the pushed head: compare `gh pr view <n> --json headRefOid`
with the local `HEAD` before reporting it.

When the repo has a size or performance budget check, report the measured value and the headroom.
Local and CI builds can measure differently; use the gap the repo documents, if any. When the headroom is
under that gap, flag it and say the CI build may measure more — never report "under the limit" from a
local build alone.

## Step 6 — Bot comments

After the last push, read the review threads and any bot review already on the PR. Do not start a bot
review or wait for one: the auto reviewer starts Qodo when it is asked for a review (`steward`). Then:

- Unanswered threads: run `/pr-workflows:address-pr-feedback`, which fixes, runs the shared review and
  fix pass (comment pruning included) on its fix commits, pushes, replies in each thread, and resolves
  each Qodo thread it fixed or answered. Return to Step 5 after the last push.
- None: say so.

## Step 7 — Author self-check

Reviewers send a PR back unread without one, and only for its final head. Run this step last, on
`git rev-parse HEAD` after the last push, once CI on that SHA has finished. Every later push makes it
stale, including one from `address-pr-feedback`, so rerun it then. `ask-pr-review-slack` refuses to send
while the comment names another SHA. A draft PR gets `gh pr ready` only after this step.

Post the self-check as one PR comment opening ``## Self-check for `<short head SHA>` ``, the line review
bots and the bazak `ship` stop check look for, and ending with the `<!-- pr-polish:self-check -->`
marker, which tells the review gate that this battery ran. The PR keeps one self-check comment, edited
in place on every rerun. A comment rather than the body keeps the description within
`writing-pr-description`'s budget and leaves the self-check out of a squash commit's message.

Write `self-check.md` from the template below, not from a self-check another flow left: those lack the
marker. Where the bazak plugin is installed, its guard denies a plain `gh pr comment` here, so post with
its script:

```bash
post=$(ls -d ~/.claude/plugins/cache/bazak/bazak/*/skills/review/scripts/self-check.mjs 2>/dev/null | sort -V | tail -1)
if [ -n "$post" ]; then node "$post" post {owner}/{repo} <n> self-check.md
else
  id=$(gh api "repos/{owner}/{repo}/issues/<n>/comments" --paginate \
    --jq '.[] | select(.body | test("\\A[#*_ ]*Self-check for `?[0-9a-f]{7}")) | .id' | tail -1)
  if [ -n "$id" ]; then gh api -X PATCH "repos/{owner}/{repo}/issues/comments/$id" -F body=@self-check.md
  else gh pr comment <n> --repo {owner}/{repo} --body-file self-check.md; fi
fi
```

Then run the gate's own check. The polish is finished only when it prints `true`:

```bash
gh pr view <n> --repo {owner}/{repo} --json comments,headRefOid \
  | jq -e '.headRefOid[0:7] as $sha | any(.comments[].body;
      test("(^|\\n)[#*_ ]*Self-check for `?" + $sha) and contains("<!-- pr-polish:self-check -->"))'
```

Remove any `## Self-check` section an older run left in the PR body. Write only evidence, at most one
line per row: a fact and its source. Leave out narrative and anything that restates the diff.

```markdown
## Self-check for `<short head SHA>`
- **Patterns:** mirrors `<existing file>`; deviations: none | <each, with its reason>
- **Ticket scope:** <KEY> <met>/<total> requirements, spec-review <verdict>; outside the ticket: none | <item>
- **Decisions:** <decision> → `<file:line>`, one per decision the ticket records
- **Checks on this SHA:** <check> ✓ (<run link>); local: <command> ✓
- **Numbers:** <claim> ← `<source file or command>`, one per number in the body
- **Workflows, callers, consumers:** <name> — <how verified on this SHA> | **after apply:** <check, owner>

<!-- pr-polish:self-check -->
```

- **Patterns:** the existing file or module the change follows, and the Step 2 rules audit result.
- **Ticket scope** comes from Step 3f. Drop the Decisions row when the ticket records no decisions. With
  no ticket, write `no ticket`.
- **Checks:** only checks that ran on this SHA. Read them from `gh pr checks <n> --json name,state,link`
  after confirming `headRefOid` equals the SHA. Name a local run only if it ran on this SHA (Step 3g).
- **Numbers:** trace every figure in the body (plan counts, sizes, durations, counts) to the file or
  command output it came from. Source a figure that has no source, or delete it.
- **Workflows, callers, consumers:** list every changed workflow under `.github/workflows/`, every caller
  of a changed shared workflow, action, module or function (`rg` the `uses:`, `source =` or import), and
  every consumer in another repo (`gh search code`). Verify each one before ready: a run on this SHA
  (`workflow_dispatch` or the PR run), `actionlint`, or a plan per calling root. Something that can only
  be verified after merge or apply goes in an explicit **after apply** entry with the check and its
  owner. When the diff touches none of these, write `none`.

## Report

Per tool, the rules audit, the Codex review and the fix review included, what was fixed and what was
skipped and why; the local proof: what ran, what it showed, what was blocked; the spec verdict with any proposed ticket update; the CI result on the
head SHA; the state of
each bot thread; the self-check SHA and any **after apply** entries; open questions from an unattended run.
