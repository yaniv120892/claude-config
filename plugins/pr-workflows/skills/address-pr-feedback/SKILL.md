---
name: address-pr-feedback
description: Use when someone leaves review comments on a pull request you authored and you want them handled. Triggers on "I got comments on my PR", "address my PR feedback", "respond to the review on my PR", "someone reviewed my PR, handle it", "go through my PR comments", "fix the comments on PR <n>".
---

# Address Reviewer Feedback on My PR

A reviewer left comments on a pull request **you authored**. Work through each one, fix what is genuinely
right, push the fixes, and reply in every thread. This is the author-side counterpart to
`verify-resolve-pr-comments` (which is the reviewer re-checking their own comments).

**REQUIRED BACKGROUND:** Use `superpowers:receiving-code-review` for the judgment — external feedback
is a suggestion to _evaluate against this codebase_, not an order to implement. Verify before
implementing; push back with technical reasoning when the reviewer is wrong. **No performative
agreement, no "thanks."**

Repo-agnostic: pass `--repo <owner/repo>` to every command to target a repo other than the
current working directory. Plumbing lives in `pr_feedback.py` in this skill directory.

## Step 0 — Resolve a Slack link to a PR (if given one)

If the input is a Slack message/thread URL (`https://<workspace>.slack.com/archives/<channel_id>/p<digits>`)
instead of a PR number/URL, read the thread first: `channel_id` is the path segment after `archives/`;
`message_ts` is the digits after `p` with a decimal point inserted 6 digits from the end (`p1234567890123456`
→ `1234567890.123456`). Call `slack_read_thread` with those two values, then find the PR link in the
parent message or replies. Resolve the number from that link as in Step 1. Remember the request came
from Slack — Step 8 then acks in that thread.

## Step 1 — Get the PR number

Require a PR number or URL (`.../pull/504` → `504`). If none was given and Step 0 didn't
resolve one either, derive it from the current branch with `gh pr view --json number` and **state
which PR you resolved to** before continuing. Check the PR state — if it is already merged, say so
and confirm the user still wants replies/fixes before pushing anything.

## Step 1b — Sync with base

Run `git fetch origin <base>`. When the head is behind `origin/<base>`, merge `origin/<base>` into the
source branch before fixing anything, so every fix lands on the code that will merge — a merge commit, as
`steward` resolves conflicts, never a rebase and force-push. Resolve conflicts, regenerate lockfiles and
generated files with the repo's own tooling, run its build and tests, and push. Then grep the merged
tree for every secret name, env var, config key, URL and number the PR description names, since a
base-branch change can rename them, and fix the description before pushing.

## Step 2 — List the incoming comments

```bash
python3 pr_feedback.py list --pr <NUMBER> [--repo <slug>] [--all]
```

Returns `{"me": <login>, "threads": [...]}` — every **inline** thread still waiting on you,
resolved and unresolved. Each thread gives you exactly these fields:

`thread_id`, `node_id`, `author`, `body`, `file_path`, `line`, `resolved`, `resolved_by`,
`last_author`, `reply_count`, `yours`, `answered`.

A thread drops out only once it has a reply and that reply is yours. **`yours: true` threads are
in the list and are usually the important ones** — the PR author commenting on their own diff is
ordinary, and those comments outrank a bot's. Never skip one because you wrote it.

Replies post under the same account as your own comments, so a thread where you commented and then
replied to yourself reads as answered. `--all` lists everything, including answered threads — use it
when you want to re-check what you already said.

`thread_id` is what Step 6's `reply` and `resolve` take. Pass the thread's `node_id` to `resolve`
too — without it every call pages through all of the PR's threads again just to find that one. If
`threads` is empty, report that and stop.

**General PR comments are not in this list.** It is backed by GraphQL `reviewThreads`, which only
covers threads anchored to a line. Read general notes separately and ignore the non-actionable ones
(release-bot "included in version X" messages and the like):

```bash
gh pr view <NUMBER> --repo <slug> --json comments --jq '.comments[] | {author:.author.login, body}'
```

**Review bodies are in neither list.** A reviewer who submits "Request changes" or "Comment" with a
summary often puts questions there, and a re-review usually repeats any that went unanswered. Read
them too:

```bash
gh pr view <NUMBER> --repo <slug> --json reviews --jq '.reviews[] | select(.body != "") | {author:.author.login, state, submittedAt, body}'
```

A review body has no thread to reply in. Answer it with a PR comment that @-mentions the reviewer
and names the item it answers (`@<reviewer> G3: …`), or the reviewer will not see that it was answered.

## Step 3 — Triage each comment (the judgment)

For each comment, open the file at its anchor and decide against the SPECIFIC concern raised:

- **valid → fix** — the concern is correct for this codebase. Plan the change.
- **push back** — technically wrong for this stack, breaks something, violates YAGNI, or the
  reviewer lacks context. Verify with the code/SDK/lockfile, then reply with the reasoning. Do NOT
  change code to appease a wrong comment.
- **needs investigation** — can't judge from the diff alone (dependency conflicts, runtime behavior).
  Actually run the check (`npm ls`, read the SDK types, grep usage) and let the evidence decide.

Verify claims against reality — read the SDK/type definitions, run `npm ls <pkg>`, grep for callers —
rather than taking either the reviewer's premise or your own first instinct at face value.

## Step 4 — Implement the valid fixes

Record the head SHA first: it is `<from>` for Step 4b. One change at a time. Add or update a test that
covers each fix (these are usually edge cases the reviewer found — a test documents the fix and
prevents regression). Then run the repo's OWN quality gate — **REQUIRED:** `pre-push-quality-gate` —
every step it lists, from this repo's `package.json`; never another repo's. Confirm only your changed
files are clean — pre-existing lint warnings in untouched files are not yours to fix here. Commit the
fixes locally (message format in Step 5); do not push yet.

## Step 4a — Flag generic fixes for rule codification

For each fix just implemented, check: is this specific to this file, or a recurring
architectural/stylistic preference (same pattern fixed elsewhere before, or a general design
decision independent of this specific diff — e.g. "use the established lodash helper instead of a
hand-rolled loop", "extract inline JSX handlers into named functions")? Grep `~/.claude/shared-rules.md`
and this repo's `.claude/rules/` first — skip anything an existing rule already covers.

If a fix is generic and not yet covered, follow the **Memory Management Protocol** in the global
CLAUDE.md: ask "Should I codify this into a new or existing rule?" once per fix, before Step 5's
push — not batched into the Step 7 report, where it's easy to skip past.

## Step 4b — Review and audit the fix commits

Read `${CLAUDE_PLUGIN_ROOT}/references/review-and-fix.md` and run it in **delta** mode on
`<from>..HEAD`, with the Step 4 gate result. Reviewer-driven fixes skip no check a first pass gets:
the rules audit (its Step 3a) catches the house-rule violations a fix adds. Commit what it fixes, and
rerun the quality gate when it changed code.

## Step 5 — Commit and push to the PR's source branch

Conventional commit with the PR's ticket scope (`fix(AIP-XXXX): …`); `fix`/`feat` ship, `chore` does
not — see global commit rules. Push to the **source branch** (never force-push, never a new branch).
Capture the pushed SHA — you reference it in the fix replies. Then apply `steward`'s Qodo gate: comment
`/agentic_review` only when the source changed since Qodo's last reviewed head reaches its threshold, and check
Qodo's findings on the head before reporting the PR clean.

## Step 5a — Align the PR description with the fixes

Fixes change what the PR does, and the description goes stale with them: a scope line that no longer
covers a newly touched config, a "falls back to X" that a fix changed, proof that covers only the
original change, a spec count that moved. Reviewers read the description as part of the review, and
on squash-merge it becomes the commit body.

Re-read the description against the full diff at the pushed head (`gh pr diff <NUMBER>`), not just
against your fixes. Change every line the fixes made wrong, and add any proof a reviewer asked for,
such as a live check, to the Proof of Work. Edit it with
`gh pr edit <NUMBER> --body-file <file>`, following the `writing-pr-description` skill's
conventions. Do this before Step 6, so a reply can point to the description. The push made the
self-check comment stale: rerun `pr-polish` Step 7 on the pushed head.

## Step 6 — Ask the one gate question, then reply

**Ask the user how to post replies: via API into each thread, or draft-only for them to paste.**
Defaults (no need to ask): replies are **attributed to Claude**; a human reviewer's thread is
**left unresolved** for them to close, and a Qodo thread is **resolved by you** once it is fixed or
answered with a decision. Only deviate if the user says otherwise.

Reply per thread with `pr_feedback.py`:

```bash
printf '%s' "<reply markdown>" > /tmp/reply.md
python3 pr_feedback.py reply --pr <NUMBER> --thread <THREAD_ID> --body-file /tmp/reply.md [--repo ...]
```

- **Fixed:** state the fix and the SHA — `Fixed in <sha> — <what changed>.` No gratitude, no "great catch."
- **Pushed back:** give the technical reason and the evidence you checked. `<concern> doesn't hold here:
<evidence>. No change.`
- **Deferred:** a reply that defers work ("in a follow-up", "after this merges") links the follow-up
  ticket in the same reply. When none exists, ask the user whether to open one before replying.
- **Kept on purpose:** state it as a decision with the reason — `Keeping <x>: <reason>.` — so it is on
  record. Reviewers ask for this explicitly.
- Write the body to a file and use `--body-file` — multi-line markdown and backticks break shell `-f`/`--field` escaping.

**Qodo threads: resolve them yourself.** Reviewers expect a Qodo thread closed, not just answered.
After the fix is pushed or the decision (push-back, kept on purpose) is in your reply, resolve it:

```bash
python3 pr_feedback.py resolve --pr <NUMBER> --thread <THREAD_ID> --node-id <NODE_ID> [--repo ...]
```

Only resolve a Qodo thread you genuinely fixed or answered with a decision, never one you have not
addressed. Qodo's summary comment may show a finding as "Resolved" or "Dismissed", and that thread
may already be resolved on GitHub; a finding Qodo dropped from its summary can still have an open
inline thread. Trust `list --all`, not the summary.

### Keep each reply short — 2–4 sentences

**Hard cap: ~60 words per thread.** A reply is an answer in a narrow comment column, not a
write-up. The reviewer asked one question; give the conclusion, the one piece of evidence that
settles it, and the SHA. They can read the diff and the PR description for everything else.

| Include                                         | Leave out                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| The verdict, first                              | The investigation narrative — what you checked, in what order, what you ruled out |
| The single fact that settles it                 | Every supporting measurement; per-iteration transcripts                           |
| The SHA                                         | Restating the reviewer's comment back to them                                     |
| One line per item if the comment listed several | Root-cause essays, methodology notes, tables of rates                             |

Detail that matters to the whole change belongs in the **PR description**, where it is read once —
not duplicated into every thread. When a thread really needs a table or a long diagnosis, put it in
the description and reply with one line pointing there.

If a reply runs long because the finding is interesting, that is the tell: the interesting part is
description material. Cut the reply to its verdict.

**Good:** `0/5 was structural, not behavioral: RVN left the flight tools' enum, so the model
couldn't emit the expected arg. Main's 18a0277 already swapped it to ATH; merged in 08dddb7.`

**Bad:** the same point across four paragraphs, with the enum dump, the prod-vs-local comparison,
and a note on what it implies for other cases.

## Step 7 — Report

| Comment (gist)                   | file:line              | Verdict   | Action                                            |
| -------------------------------- | ---------------------- | --------- | ------------------------------------------------- |
| empty list → trailing colon      | `formatting.ts:22`     | valid     | guard + spec, fixed in `b822af3`                  |
| `inputSchema: {}` underspecified | `referenceTools.ts:22` | push back | it's a Zod raw shape, not JSON Schema — no change |

## Step 8 — Tell the reviewer it is handled

Once the round is done, tell the reviewer on Slack without asking the user first. "Done" means all
of these hold on a fresh fetch of the PR:

- each item a reply calls fixed is in a pushed commit (the PR head contains its SHA)
- every inline thread, every review body, and every general reviewer comment has a reply of yours
  posted after it, on GitHub, where the reviewer looks for it
- the PR description still matches the change, since a reviewer reads it as part of the review
- no Qodo thread is left open: `pr_feedback.py list --pr <NUMBER> --all` shows `resolved: true` on
  every Qodo thread (human reviewers' threads stay open for them)

Before sending to the review bot, apply [steward's human-approval stop](../steward/SKILL.md#approved):
a valid current-head human approval suppresses any additional bot review request or listener.
Before merging, use the same policy's fresh all-thread gate: every human and bot thread must be
resolved after verification. Leaving human threads open here is only for the re-review phase.

Send it right after the push and the replies. Don't wait for CI or Qodo: the reviewer can read the
replies while they run, and a fast back-and-forth is the point. Keep watching both afterwards
(`steward`). If either finds something, fix it and push. A red CI that the fixes did not cause (it
also fails on the base branch or the previous head, or it fails in code the fixes did not touch)
does not hold `replied` back either. A red CI the fixes caused does: fix it first. If that push dismisses an approval,
`ask-pr-review-slack` §4 sends `please approve again`.

The message is a thread reply `replied <PR url>`, sent by script. `replied` tells the reviewer every
item is answered, so it is false if one is not: when a check fails, fix that first, then send. Send
one per review round: an earlier `replied` older than the reviewer's latest review or comment
answered an earlier round, so this round still gets its own.

Find the thread, then post with the script (it prints the posted ts):

| Who reviewed | Thread | Command |
|---|---|---|
| The review bot (`bazak-code-review`; the PR was sent with `ask-pr-review-slack auto-review`) | the auto-review message in its channel (`ask-pr-review-slack` §7; `slack_search_public_and_private` on the PR URL) | `slack_thread.py replied <channel> <thread_ts> <PR url> --bot <bot id>` |
| A person | the request came from a Slack thread (Step 0): that thread; otherwise their review-request DM thread (`ask-pr-review-slack` §4 a–c, which also runs the per-round duplicate check) | `slack_thread.py replied <channel> <thread_ts> <PR url>` |

`slack_thread.py` is `~/Develop/claude-config/scripts/pr-dm-listener/slack_thread.py`. Exit 3 means the token lacks
`chat:write`: send the text it printed with `slack_send_message` (same channel and `thread_ts`)
instead. For a person, also re-request their review on GitHub (`ask-pr-review-slack` §4).
No thread found: say in the report that the reviewer was not notified.

**Then listen to that thread, not GitHub,** in the background, with the ts just posted as the start:
the bot's thread with `review_wait.py` (`ask-pr-review-slack` §7), a person's with
`~/Develop/claude-config/scripts/pr-dm-listener/wait_slack.py <channel> <thread_ts> <posted ts>` (on Codex add `--cmux-send`, which types the reply into the pane). Each reacts `:claude-eyes:` to what it picked up;
an output line with `reacted: false` gets the reaction by `slack_add_reaction` (`emoji: claude-eyes`).

## Gate outward-facing actions

- **Resolving a human reviewer's thread is their call — leave it open** unless the user asks you to
  resolve fixed ones. **Resolve Qodo threads yourself** once fixed or answered with a decision
  (Step 6). Never resolve a thread you have not addressed.
- **Confirm the target branch is the PR's source branch before pushing**; never force-push.
- Posting replies publishes to the reviewer — honor the Step 6 method choice; don't post when the
  user asked for draft-only.
- The Step 8 Slack ack is pre-approved, but only once every Step 8 check holds on a fresh fetch.

## Common Mistakes

| Mistake                                                                     | Fix                                                                                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Implementing a wrong comment to be agreeable                                | Verify against the code/SDK; push back with reasoning (Step 3)                          |
| "You're absolutely right!" / "Thanks!" in a reply                           | State the fix or the reasoning. No performative agreement.                              |
| A multi-paragraph reply narrating the whole investigation                   | ~60 words, verdict first. The detail belongs in the PR description (Step 6)             |
| The same root-cause write-up pasted into several threads                    | Put it once in the description; each reply points there in one line                     |
| Posting multi-line replies with an inline `--body`                          | Backticks/newlines break shell escaping — write to a file, use `--body-file`            |
| Resolving a human reviewer's thread to "tidy up"                             | Resolving is the reviewer's signal — leave human threads open by default                |
| Replying to a Qodo thread but leaving it open                               | Resolve it after the fix or decision; check `list --all` for `resolved: false` (Step 8) |
| Running another repo's build/lint in a worktree                             | Run THIS repo's `package.json` scripts (pre-push-quality-gate)                          |
| Treating a release-bot note as feedback                                     | Ignore non-actionable general notes; act on reviewer comments                           |
| Pushing fix commits that only passed the quality gate                       | Run the shared review and fix pass on them first (Step 4b) — it holds the rules audit   |
| Silently fixing a generic/recurring pattern with no follow-up               | Ask the codify-rule question (Step 4a) before push — don't bury it in the Step 7 report |
| Asking to codify something already in `AGENTS.md`/`CLAUDE.md`/`.claude/rules/` | Grep first (Step 4a) — only ask about genuinely new preferences                         |
| Asking the user whether to tell the reviewer                                | Step 8 is pre-approved: send once its checks hold                                       |
| A bare `replied`, or tagging a human reviewer with the bot's mention        | `slack_thread.py replied` with the PR URL; `--bot` only for the review bot (Step 8)      |
| Watching GitHub for the reviewer's answer after `replied`                   | Watch the Slack thread (`wait_slack.py` / `review_wait.py`, Step 8)                     |
| Missing a question asked in a review body                                   | Read `reviews` as well as threads and comments (Step 2); answer with an @-mention       |
| Sending `replied` on Slack before every item is answered on GitHub          | Re-fetch the PR and run the Step 8 checks first                                         |
| Holding `replied` until CI is green or Qodo has finished                    | Send once the fixes are pushed and replied to; CI and Qodo run behind it                |
| Leaving the PR description describing the pre-fix change                    | Re-read it against the pushed diff and update it before replying (Step 5a)              |
| Fixing comments on a branch that is behind its base                         | Merge `origin/<base>` in first and push (Step 1b) — never rebase and force-push         |
