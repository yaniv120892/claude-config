# pr-dm-listener

Turns "please look at this PR" messages into questions in Slack `agent-pr-reviews`. **No session starts before you
press a button**, and nothing opens a dialog on the Mac.

1. A DM with a GitHub PR link, or a tag in a PR thread, goes to a decision model (`ask-kind.mjs`, through the bazak
   plugin's `decide` skill), which reads the thread up to that message: **approve**, **review** or **nothing**
   (thanks, news, someone else being asked). When the model cannot be reached, or is less
   than 80% sure of **nothing**, the question is posted anyway. Each dropped message is logged.
2. An **approve** request for a PR you approved before a push dismissed it is judged first (`reapprove.mjs`), with no
   question when nothing important changed: see [Approving again](#approving-again).
3. For the rest, `ask.py` (the `desk` skill) posts who asks, the PR and **Approval check / Full review / Skip**.
4. The press opens a session in cmux under `pr-reviews` running `/pr-workflows:approval-check` or
   `/pr-workflows:pr-review`, which asks for its own decision in the same channel. Typing in the thread instead
   starts the suggested check with your words as an instruction.
   With `PR_REVIEW_AGENT` set in the launchd job's environment, the session runs as that agent definition
   (`claude --agent <name>`) and keeps its instructions and memory; unset, it is a plain session.

## Approving again

A push dismisses your approval even when it only fixes a typo. The listener replays any merge of the base branch onto
the last commit you approved yourself, and gives the decision model only what the author changed on top. Under 20%
"must look again", it approves the new head as you, with a review body that says so, reacts and replies `Approved` in
the thread, and posts a line with the new commits in `yaniv-agent-fyi`.

It asks you as before, and says why, when the model is less sure or fails, the review bot has not cleared the new head
(its status must say only a person is missing), a merge conflict was solved by hand, a binary file changed, or the diff
is over 60,000 characters. A PR you commented on since, or whose approval a person dismissed, is a normal question. With
several PRs in one request, one that needs you holds them all.

## Rules that keep it quiet

- One open question per PR. A second request for it only moves the check to the newest thread.
- A question closes itself once its PR is merged, closed, a draft or, for an approval, already approved.
- A PR whose review session is still open is handed to that session, with no question. A live thread watcher
  (`wait_slack.py`) keeps its own follow-ups.
- In channels listed in `~/.claude/slack-waits/auto-review-channels` (one channel ID per line) every tag counts,
  bots included, except in threads you started. In other channels only people's tags in a thread count.
  Restart the listener after changing the list.

Slack pushes messages over Socket Mode. On wake, reconnect, and every 15 minutes, the listener also reads what it
missed since the last scan: DMs, and tags in the listed channels, in threads up to 14 days old. A tag in any other
channel is live only. Open requests and questions are kept on disk across restarts; a request that fails is tried
again every 5 minutes.

What you write under a question *after* answering it is delivered by the desk listener, not this one.

The user token needs `im:read` and the `message.channels` / `message.groups` user events. If you add user scopes to
an existing install, reinstall the app and replace its user token in Keychain.

The same connection serves `wait_slack.py` (DM threads only: channel and group threads are polled every 2 minutes, and `--cmux-send` types a reply into the owning cmux pane for Codex, which a background exit does not wake),
which `pr-review` runs to watch a review thread: it registers `<channel>-<thread_ts>.json` in
`~/.claude/slack-waits/`, the listener appends each later thread reply to the matching `.reply`
file, and the waiter exits on the first one not from you. While the listener is down (no live pid
in `~/.claude/slack-waits/.connected`) the waiter polls `conversations.replies` every 2 minutes.
When it exits on a reply it reacts `:claude-eyes:` to it, and `slack_thread.py replied` posts the
`replied <PR url>` ack, both as you; without `reactions:write`/`chat:write` they report it and the
agent falls back to the Slack MCP tools. Keep this to one process: Slack splits events across Socket Mode connections, it does not copy
them. A bot token cannot see your DMs, so the app
uses a **user** token.

## Setup

1. https://api.slack.com/apps → Create New App → From manifest, paste:

   ```yaml
   display_information: { name: PR DM Listener }
   oauth_config:
     scopes:
       user: [im:read, im:history, channels:history, groups:history, users:read, reactions:write, chat:write]
   settings:
     event_subscriptions:
       user_events: [message.im, message.channels, message.groups]
     socket_mode_enabled: true
   ```

2. Install to the workspace; copy the **User OAuth Token** (`xoxp-…`).
3. Basic Information → App-Level Tokens → generate one with `connections:write` (`xapp-…`).
4. Store both:

   ```bash
   security add-generic-password -U -s pr-dm-listener-user -a "$USER" -w 'xoxp-…'
   security add-generic-password -U -s pr-dm-listener-app  -a "$USER" -w 'xapp-…'
   ```

5. Start it:

   ```bash
   sed "s|__HOME__|$HOME|g" com.bazak.pr-dm-listener.plist > ~/Library/LaunchAgents/com.bazak.pr-dm-listener.plist
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.bazak.pr-dm-listener.plist
   ```

6. Optional: a menu bar chat-bubbles icon, plain while the Slack connection is up, red with an `!` when it is not. Its
   menu shows how many threads are watched, restarts the listener and opens the log. It starts at
   login; Quit keeps it closed until the next one.

   ```bash
   swiftc -O SlackStatus.swift -o ~/.local/bin/slack-status
   sed "s|__HOME__|$HOME|g" com.bazak.slack-status.plist > ~/Library/LaunchAgents/com.bazak.slack-status.plist
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.bazak.slack-status.plist
   ```

Logs: `~/Library/Logs/pr-dm-listener.log`. Test: `node --test scripts/pr-dm-listener/` and `python3 scripts/pr-dm-listener/test_wait_slack.py && python3 scripts/pr-dm-listener/test_slack_thread.py`.
