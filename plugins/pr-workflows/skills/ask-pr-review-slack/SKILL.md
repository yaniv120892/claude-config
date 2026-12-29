---
name: ask-pr-review-slack
description: Use when asking a teammate to review a pull request over Slack DM — "ask Dana to review this PR", "send these PRs to Alex for review", "ping Sam about my MR", "nudge Dana", "tell Alex I replied", "ping him again for re-review", a PR URL paired with a person's name, or "auto-review" to hand PRs to the review bot's channel. Sends only the PRs that are review-ready and reports the rest. Not for posting to a channel — that is post-mr-to-slack.
model: haiku
context: fork
background: false
---

# Ask for a PR Review on Slack

DM a teammate a short, uniform review request for one PR, a stack, or several independent
PRs in a single message, after verifying the PRs are actually ready to be looked at.

Channel posting is a different job — use `pr-workflows:post-mr-to-slack` for that. This
skill sends direct messages, which never tag the recipient: a DM already reaches them. Two
exceptions post to the review bot's channel: `auto-review` mode (§7), and a person asked about a
PR that already has a bot thread there (§2), who is tagged in that thread.

## Inputs

Take `<owner>` and `<repo>` from each PR URL, and normalize it to
`https://github.com/<owner>/<repo>/pull/<n>` — drop any `/changes`, `/files` or `#…` tail —
before matching, searching or sending it.

- **One or more PR URLs** (or `#475`-style numbers plus a repo).
- **One person** — the reviewer, or the word `auto-review` (§7) instead of a person. With no
  reviewer named, use `auto-review`: the review bot is the default reviewer, so never ask who reviews.

Multiple PRs are a **stack** when they actually chain: each PR's base branch is the
previous PR's head branch. Otherwise they are independent PRs, and go to the same reviewer
in one message too (see *Message format*).

## 1. Fetch and gate

For each PR, one call gets everything the gate and the message need:

```bash
gh pr view <number> --repo <owner>/<repo> \
  --json number,title,body,url,headRefName,headRefOid,baseRefName,reviewDecision,reviews,mergeable,mergeStateStatus,statusCheckRollup
```

Unanswered review threads need GraphQL — `gh pr view` cannot report them. A thread is
unanswered when it is unresolved and its last comment is not by the PR author:

```bash
gh api graphql -f query='
query($owner:String!,$repo:String!,$n:Int!){
  repository(owner:$owner,name:$repo){
    pullRequest(number:$n){
      author { login }
      reviewThreads(first:100){ nodes { isResolved path line comments(last:1){ nodes { author { login } } } } }
    }
  }
}' -F owner=<owner> -F repo=<repo> -F n=<number> \
  --jq '.data.repository.pullRequest as $pr | [$pr.reviewThreads.nodes[]|select(.isResolved==false and .comments.nodes[0].author.login != $pr.author.login)]|length'
```

**The gate.** A PR is review-ready when every one of these holds:

- every `statusCheckRollup` entry is `SUCCESS` or `SKIPPED` — no `FAILURE`, and no `PENDING` once
  the wait below is over. The
  `bazak-code-review` context is exempt: it stays `PENDING` on every new head until the bot is
  asked to review, which is what this request does, and reports `ERROR` when the review quota is
  spent, which says nothing about the PR and does not clear until the quota resets.
- `mergeable` is `MERGEABLE` (`CONFLICTING` means it needs a rebase first)
- zero unanswered review threads — every thread has a reply from the PR author; it does not
  have to be resolved, the reviewer resolves their own threads when they re-review
- `reviewDecision` is not `APPROVED` (for a human request, confirm they still want it sent; auto-review follows §7’s human-approval stop)
- a self-check names the current head, either as a PR comment (`Self-check for
  `<sha>``) or as a `## Self-check — `<sha>`` section in the body, which older pr-polish runs
  wrote. This exits 0 when it does:

  ```bash
  gh pr view <number> --repo <owner>/<repo> --json comments,body,headRefOid \
    | jq -e '.headRefOid[0:7] as $sha | any((.comments[].body), .body;
        test("(^|\\n)[#*_ ]*Self-check (for|—) `?" + $sha))'
  ```

- in addition, `pr-polish` ran on the current head: the comment naming it carries the
  `<!-- pr-polish:self-check -->` marker. Other review flows, such as `bazak:review`, write a
  self-check without it, which does not count here. This exits 0 when the marker is there:

  ```bash
  gh pr view <number> --repo <owner>/<repo> --json comments,headRefOid \
    | jq -e '.headRefOid[0:7] as $sha | any(.comments[].body;
        test("(^|\\n)[#*_ ]*Self-check for `?" + $sha) and contains("<!-- pr-polish:self-check -->"))'
  ```

- on a first review request, the PR carries a QA mark: a comment opening `QA for `<sha>`` with the
  pass, fail and blocked counts, or `QA not needed: <reason>` for a change with no behaviour to test
  (docs, config, a version bump, a pure refactor). The SHA may be older than the head: later commits
  do not void it. Follow-ups (§4) and re-reviews skip this check. This exits 0 when the mark is there:

  ```bash
  gh pr view <number> --repo <owner>/<repo> --json comments \
    | jq -e 'any(.comments[].body; test("(^|\\n)[#*_ ]*QA (for `?[0-9a-f]{7}|not needed: *[^ <\\n])"))'
  ```

For a missing QA mark, report `no QA mark` and tell the user to run QA on the feature. Never write
the mark here to get past the gate.

For a missing or stale self-check, or one without the marker, report `no pr-polish self-check for
head <sha>` and tell the user to run `/pr-workflows:pr-polish` on the PR, not its Step 7 alone: that
step writes the comment without running the reviews. Never add the marker by hand. It holds back
follow-ups (§4) too.

`mergeStateStatus: BLOCKED` is **not** a failure here. In this org it usually means
"awaiting approval", which is exactly why the message is being sent.

**Checks still running are waited for, not failed.** When a PR's only gate failure is one or more
`PENDING` checks (`bazak-code-review` aside), wait for them and run the gate again:

```bash
gh pr checks <number> --repo <owner>/<repo> --watch --interval 30
```

Give it at most 30 minutes (a shell loop with a deadline; macOS has no `timeout`). If the head moves
while waiting, start the gate over on the new head. A check that ends red, or one still running at the
deadline, holds the PR as any other gate failure does. PRs that were ready from the start wait with
it, so one message still covers the batch.

**Only ready PRs are sent.** A PR that fails the gate is left out of the message, with no
override and no "send anyway?" question; the PRs that pass still go out together. Report each
held PR with the check it failed. When none pass, send nothing. Never ping a reviewer at a PR
that will waste their time.
Qodo findings are covered by the unanswered-threads check; Qodo's own summary comment
posts its counters as PR-level comments, so read them only if the user asks why a PR
looks unready.

## 2. Resolve the reviewer and the emoji

Who a name means, and each repo's emoji, live in `~/.claude/ask-pr-review-slack.local.md` —
machine-local, never committed, so teammates' GitHub logins and Slack IDs stay off the
config repo. Read it at the start of every run; if it's missing, create it with two empty
tables:

```
## People
| Called | GitHub | Slack ID |
|---|---|---|

## Repo emoji
| Repo | Emoji |
|---|---|
```

Match the name the user gives against **Called** (first name, nickname or full name, any
case) and DM them: `slack_send_message` with `channel_id` set to their Slack user ID.
Look the repo up in **Repo emoji**.

On a miss for either, resolve it (`slack_search_users` for a person, ask the user for an
emoji), send the message, then **append the new row to the local file** so the next run
needs no questions.

**A PR the review bot already has a thread for goes to that thread, not a DM.** Before routing,
search the auto-review channel for the PR (§7, "Check for an existing request first"). On a hit,
reply in that thread tagging the person (`<@{slack-id}>`), one line: what they are asked to do
(approve, review) with the PR URL, the bot's reason, and a link to the bot's GitHub comment. Then
return the listener: `review_wait.py --channel <channel> --thread <bot thread ts> --since <posted
ts> --bot {slack-id} --any --pr <owner>/<repo>#<n>`. Yaniv wants one public thread per PR, not a
side DM (2026-12-17). Only a PR with no bot thread is DMed.

**Then route: new request or follow-up.** Before composing anything, run §4 a and b for
this reviewer and PR. It is a follow-up when either holds:

- they have a `CHANGES_REQUESTED` or `COMMENTED` review on the PR, or
- a request thread for this PR already exists in your DM with them.

A follow-up goes through §4 and replies in that thread, without asking the user. §3's fresh
top-level request goes out only when neither holds. Naming the reviewer in the invocation
does not skip this check.

## 3. Message format

`slack_send_message` parses **standard markdown**, not Slack mrkdwn — bold is
`**double asterisk**` (a single `*…*` renders as italic).

Send each link as the **title followed by the bare URL in parentheses**: `{title} ({url})`. Never use
masked links (`<url|title>` or `[title](url)`): Slack flags a masked URL and makes the
recipient confirm it before opening.

Use PR titles **verbatim** from the forge. Do not rewrite, shorten, or strip ticket
prefixes. Never include CI status, Qodo results, review counts, or a summary of the
changes — the gate already checked readiness, and the reviewer reads the PR, not the DM.

The first line is always the PR title and link, so the message stays one glance long.

**A single PR:**

```
{emoji} {title} ({url})
Hi, please review the PR — {quip}
```

`{quip}` is a short, playful line riffing on what the PR does, drawn from its title and
`body`. Keep it under ~12 words, aimed at the code or the change, never at the reviewer
or a teammate, and skip it if nothing light fits (e.g. an incident fix). Use future
tense — the PR isn't merged yet. Example: for "add baggage tool to israir agent" → "the
agent will finally learn to carry its own bags 🧳".

**A stack:**

```
{emoji} {title} ({url})
{emoji} {title} ({url})
Hi, please review the PRs — it's a stack, merge in this order. {quip}
```

List a stack bottom-up: the PR whose base is `main` is first, then the PR based on its
head branch, and so on.

**Independent PRs** (same reviewer, no chain) share one message, one title-and-link line per
PR in the order given, and no merge-order line:

```
{emoji} {title} ({url})
{emoji} {title} ({url})
Hi, please review the PRs — {quip}
```

Each line takes its own repo's emoji. One quip covers the batch, or none. A PR that already
has a request thread with this reviewer (§2 routing) is a follow-up and leaves the batch; the
rest still go out together.

**Thread notes.** When the user asks for a note in a message's thread (a follow-up step, a
known red check), send it as a reply with `thread_ts`, one or two lines: what happens and
who does it. No explanation of why — the PR body carries that. Example: "After merge:
restrict `dev`/`production` to `main`, then apply `me-west1-shared`. Both need your access."

**Merge order between independent PRs never goes on Slack** — not in the message, not as
a thread note, even when the user's request mentions it. Whoever merges reads the PR, so the
order belongs in each description (`**Merge first:**` / `**Merge after** <repo>#<n>`). Check
the descriptions carry it; when one is missing, report it to the user instead of sending it
as a note. A real stack keeps its one "merge in this order" line, since the order is the
stack itself.

## 4. Follow-up on an earlier request

Before composing a new message, check whether this reviewer was already asked about the
PR. Every follow-up ("tell Dana I replied", "ping him again", an ack from
`address-pr-feedback`) goes through these steps.

**a. Find the request thread.** Search the DM for the PR URL first:
`slack_search_public_and_private` with query `<normalized url> in:<@{slack-id}>`. A hit on
the request message gives its ts; a hit inside a thread gives the thread's parent ts. When
search finds nothing, read the DM with `slack_read_channel` (`channel_id` = the
reviewer's Slack user ID, `response_format: detailed` so each message shows its
`Message TS`). The **request message** is the top-level message from the user
whose first line holds the PR URL and whose text contains `please review the PR`. The
newest such message is the thread; its `Message TS` is the `thread_ts`. A top-level
`replied - {url}` or `please approve again - {url}` is an earlier ack, never the thread.
Page back with `cursor` until you find it or reach messages older than the PR's
`createdAt`. Search can miss or return the wrong hit, so check a search hit against this
definition before using it.

**b. Pick the reply** from the reviewer's activity on the PR:

```bash
gh pr view <number> --repo <owner>/<repo> --json reviews,comments,commits \
  | jq --arg l <github-login> '{
      reviews: [.reviews[]|select(.author.login==$l)|{state,submittedAt}],
      lastRound: ([(.reviews[]|select(.author.login==$l and .state!="APPROVED")|.submittedAt),
                   (.comments[]|select(.author.login==$l)|.createdAt)]|max),
      lastCommit: .commits[-1].committedDate}'
```

| Reviewer's state | Reply in the thread |
|---|---|
| Left comments / requested changes, and every one of their threads is fixed and replied to | `replied` |
| Approved, and commits landed after the approval (a main merge or fixes unrelated to their comments) | `please approve again` |

**c. Duplicate check, per review round.** Read the thread (`slack_read_thread`) and look for
an earlier `replied` for this PR, in the thread or as a top-level `replied - {url}`. It
covers this round only when its time is **after `lastRound`** (Slack's `Message TS` is
epoch seconds; compare against `lastRound` converted the same way). An older `replied`
answered an earlier round: send a new one. Apply the same test to `please approve again`
against the latest `APPROVED` review.

**d. Send** with the script, which posts as you and prints the posted ts:

```bash
python3 ~/Develop/claude-config/scripts/pr-dm-listener/slack_thread.py replied <reviewer's Slack ID> <request ts> <PR url> [<PR url> ...]
```

That posts `replied <url>`, one line per PR for a stack or multi-PR request. For the re-approve row,
send `please approve again - {url}` with `slack_send_message` instead. Exit 3 means the token lacks
`chat:write`: send the text it printed with `slack_send_message`, same channel and `thread_ts`.
Then the caller watches the thread, not GitHub (return the command, do not start it): `~/Develop/claude-config/scripts/pr-dm-listener/wait_slack.py <reviewer's Slack ID> <request ts> <posted ts>` in the
background (land step 3); the reviewer's answer arrives there, already reacted `:claude-eyes:`.

Only when step a finds no request message for the PR, send a new top-level message
`replied - {url}` (or `please approve again - {url}`) and tell the user no review-request
thread was found.

The gate in §1 still applies, with two exceptions: an `APPROVED` decision is expected on the
re-approve row, and `PENDING` checks (CI or Qodo still running on the fix push) do not hold a
follow-up back, so the reviewer can start reading the replies. Nor does a `FAILURE` the fix
push did not cause: the same job fails on the base branch or on the commit before the fixes, or
it fails in code the fixes did not touch (a flaky test). A failure the fixes caused still stops it.
If neither row fits (e.g. their comments are not all replied to yet, or the approval is
still current) or step c finds a current ack, stop and tell the user instead
of sending.

## 5. Sending and reporting

First request the reviewer on GitHub for every PR, so the review shows up in their queue
and the PR's reviewer list:

```bash
gh pr edit <number> --repo <owner>/<repo> --add-reviewer <github-login>
```

Take the login from the **GitHub** column of the local file's **People** table and use it without asking the user
to confirm it. On a `—`, ask the user for the login, then fill it into the local file. If the request fails (e.g. they lack repo access), say
so and still send the DM.

Then send with `slack_send_message`. One message per stack, and one message for all the
independent PRs together. Asking for this skill is the approval to send: once the gate passes,
send without showing a draft or waiting for a yes, even where a general Slack rule says to
draft first. Report the returned `message_link` back to the user — if a send fails or returns
no link, say so plainly rather than implying it went through.

## 6. Hand off to land

A first review request (§3, not a §4 follow-up) is followed by landing the PRs, so the user
never has to start it. End the report with this line, which the caller runs at once without
asking:

```
Next: /trigger-land <every PR URL sent, space-separated> reviewer=<the reviewer, or auto-review>
```

With `reviewer=`, the land session runs the review loop: it listens to this thread, answers each round
with `address-pr-feedback`, and merges once every PR is approved. This skill's own send stands, so its
first `ask-pr-review-slack` call finds the request already sent and only starts listening.

Leave it out when a land session already owns the PRs: the request came from `/land` (its
session name contains `-land-`), or `ListAgents` shows a `-land-` session whose name includes
each PR's `<short repo><n>`. `/land` itself calls this skill, and a second land session would
merge the same PR twice.

## 7. Auto-review mode

`/pr-workflows:ask-pr-review-slack auto-review <PR URLs>` hands the PRs to the review bot instead of
a person. Run §1's gate exactly as for a person; skip §2, §4, §5's `--add-reviewer` and §6, since a
bot has no DM thread, GitHub login or approval to land on.

**Human approval stops bot requests.** Before the gate, duplicate search, or
follow-up, apply [steward's approval policy](../steward/SKILL.md#approved).
A valid current-head human approval means skip this PR: no bot request,
re-review, check refresh, confirmation question, or bot listener. Report it
as human-approved; process other PRs normally. Resolve outstanding review
concerns through the thread gate before merging, not another bot round.

The channel ID and the bot's Slack user ID live in the local file's `## Auto-review` section:

```
## Auto-review
| Channel | Bot |
|---|---|
| C0CDUKPBGLS | U0CEP6YJBUG |
```

If the section is missing, ask the user for both and add it.

**Check for an existing request first, per PR.** Other sessions (a Codex session, a land session, the
user's own run) post to the same channel as the user, so a second request for one PR is easy to make
and the bot answers it "already started". For each PR run `slack_search_public_and_private` on its
normalized URL in the auto-review channel and take the bot-mention message whose first line holds it.
A hit means the PR already has a thread: send nothing for it, report the thread's link, and end the
result with the `review_wait.py` command for that thread (its `--since` is the thread's latest message
ts). When the PR has a new head since the bot's last verdict there, ask for a re-review in the thread
with `slack_thread.py replied` (below) instead of a new message. Only PRs with no hit go in the
new message; when none are left, send nothing.

Send one top-level message to that
channel: the bot mention, then one line per PR with its normalized URL and its PR title (the title
carries the ticket key, `RDBAZ-1526 - dal - ...`; when a title lacks one, put the ticket key before
it). No emoji, quip or merge order:

```
<@{bot-id}> {url} {PR title}
{url} {PR title}
```

When the bot's review leaves threads that the author then answers, ask it to re-review in that
message's thread with `slack_thread.py replied {channel} {request ts} <PR url> [...] --bot {bot-id}`
(§4 d), which posts `<@{bot-id}> replied <url>`; without the mention it does not wake.

**This skill runs forked, so it never starts a listener** — a background process started here is
killed when the fork returns, and the caller then waits on a dead watcher. After sending, end the
result with the exact `review_wait.py` (or `wait_slack.py`) command below, channel and request ts
filled in, and the line "start this in the background"; the calling session runs it with
`run_in_background` and confirms it with `pgrep -fl`.

**Listen to the thread, not GitHub.** The bot posts one verdict per PR in that message's thread
(`<repo>#<n>: approved on GitHub` or `rejected: <finding> …`), so that thread is where the round
ends. The Desk's Slack socket listener records them, so nothing polls Slack. After the first send
and after every `replied`, the caller runs in the background:

```bash
python3 ~/.claude/skills/desk/scripts/review_wait.py --channel {channel} --thread {request ts} \
  --since {ts of the message just sent} --bot {bot-id} --pr <owner>/<repo>#<n> [--pr ...]
```

It exits, waking the session, once every PR has a verdict, printing one `{"pr", "verdict"}` line per
PR, after reacting `:claude-eyes:` to each verdict (`reacted: false`: add it with
`slack_add_reaction`). Then act on each: a rejection goes to `/pr-workflows:address-pr-feedback`, which ends in the
next `replied`; tell the user which PRs were approved. A GitHub PR watcher that only waits for the
bot's review is redundant here; CI watches still run. Without the Desk skill on this machine, read
the thread with `slack_read_thread` when the user asks instead.

Asking for this mode is the approval to send, as in §5. Report the returned `message_link`.

