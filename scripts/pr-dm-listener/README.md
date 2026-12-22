# pr-dm-listener

A Slack DM containing a GitHub PR link opens a **Review / Dismiss** dialog. In channels listed in
`~/.claude/slack-waits/auto-review-channels` (one Slack channel ID per line), every message that tags you in
a PR thread someone else started, people and bots alike, goes to a decision model (`ask-kind.mjs`, through the
bazak plugin's `decide` skill), which reads the thread up to that message and picks one:

- **approve**: opens a session in cmux under `pr-reviews` running `/pr-workflows:approval-check`, which explains
  the PR and asks for your decision in Slack through `ask-yaniv`. A closed review workspace is recreated for a new ask.
- **review**: opens one running `/pr-workflows:pr-review`. After your comment acknowledgment, it sends
  `pr-second-review` to the existing session instead; a live thread watcher owns its follow-ups, so the listener
  leaves those to the watcher.
- **nothing**: ignored (thanks, news, questions, someone else being asked).

When the model cannot be reached the request opens as an approval, and the log says so. Channel tags outside
these channels keep the **Review / Dismiss** dialog.
Restart the listener after changing the channel list.

Slack pushes new requests over Socket Mode. On wake, reconnect, and every 15 minutes, the listener
checks Slack DM history for missed top-level requests. It keeps pending requests on disk until you
choose **Review** or **Dismiss**. The first run starts from the time the updated listener starts.

DM catch-up needs the Slack app's **user** `im:read` scope. Channel mentions are live and need
the `message.channels` and `message.groups` user events. If you add user scopes to an existing
install, reinstall the app and replace its user token in Keychain.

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
