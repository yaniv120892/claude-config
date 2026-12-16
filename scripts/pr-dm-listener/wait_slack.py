#!/usr/bin/env python3
"""Block until someone else replies in a Slack thread after <after_ts>, react :claude-eyes: to each reply, then print
REPLY + one JSON line per reply (`reacted: false` when the token could not react),
NOSCOPE (the token cannot read this conversation), or TIMEOUT.

While the pr-dm-listener is connected, Slack pushes the reply to it and it appends the reply to a file this
script registered; otherwise it polls conversations.replies.

usage: wait_slack.py <channel_id> <thread_ts> <after_ts> [--any-hour] [--cmux-send]

--cmux-send also types the reply into this session's cmux surface: Codex is not woken when a background
process exits, so without it the reply sits unseen until someone types in the pane.
"""
import json
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from slack_thread import SlackError, react, slack, token as user_token

# The pr-dm-listener app's user token: a bot cannot read DMs between people. The token reads channel threads too,
# but the listener's event subscription is message.im only, so those are polled; NOSCOPE means the token lacks a scope.
NO_ACCESS = {"missing_scope", "channel_not_found", "not_in_channel"}
POLL = 120
MAX_SECONDS = 16 * 3600
DAY_HOURS = range(7, 24)
WAITS = Path.home() / ".claude" / "slack-waits"
TICK = 2

Message = dict[str, Any]


def new_replies(messages: list[Message], after_ts: str, me: str) -> list[Message]:
    """Pick the replies that answer us.

    Args:
        messages: a conversations.replies page; Slack always puts the parent first, whatever `oldest` says.
        after_ts: the ts of our own message; only later replies count.
        me: the token owner's user id, whose own messages never count.

    Returns:
        The other people's replies after `after_ts`, oldest first.
    """
    return [m for m in messages if float(m["ts"]) > float(after_ts) and m.get("user") != me]


def connection(marker: Path) -> int | None:
    """Identify the listener's live Socket Mode connection.

    Args:
        marker: the file the listener rewrites with its pid on every `hello` and removes on close.

    Returns:
        The marker's mtime, which changes on each reconnect, or None when no live listener is connected.
    """
    try:
        os.kill(int(marker.read_text()), 0)
        return marker.stat().st_mtime_ns
    except (OSError, ValueError):
        return None  # no marker, or a listener that died without removing it


def pushed_replies(reply_file: Path) -> list[Message]:
    try:
        return [json.loads(line) for line in reply_file.read_text().splitlines() if line]
    except FileNotFoundError:
        return []


def listener_pushes(channel: str) -> bool:
    """The listener forwards only DM events (message.im), so a channel or group thread has to be polled."""
    return channel.startswith("D")


def send_to_surface(channel: str, thread_ts: str, replies: list[Message]) -> None:
    """Submit the replies to the cmux surface this waiter was started from."""
    body = " | ".join(" ".join(reply.get("text", "").split()) for reply in replies)
    prompt = f"Slack thread reply ({channel} {thread_ts}): {body}"
    surface = os.environ.get("CMUX_SURFACE_ID")
    if not surface:
        sys.exit("wait_slack.py: set CMUX_SURFACE_ID to the owning Codex surface")
    subprocess.run(
        ["cmux", "paste", "--surface", surface, "--submit", "--", prompt],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def report(token: str, channel: str, replies: list[Message]) -> None:
    print("REPLY")
    for reply in replies:
        try:
            react(token, channel, reply["ts"])
            reacted = True
        except (SlackError, OSError):
            reacted = False  # the caller reacts with the Slack MCP tool instead
        print(json.dumps({"ts": reply["ts"], "user": reply.get("user"), "text": reply.get("text", ""), "reacted": reacted}))


def main(channel: str, thread_ts: str, after_ts: str, any_hour: bool, cmux_send: bool) -> None:
    token = user_token()
    me = slack("auth.test", token)["user_id"]
    WAITS.mkdir(parents=True, exist_ok=True)
    registration = WAITS / f"{channel}-{thread_ts}.json"
    reply_file = registration.with_suffix(".reply")
    reply_file.unlink(missing_ok=True)
    registration.write_text(json.dumps({"after_ts": after_ts, "pid": os.getpid()}))
    try:
        deadline = time.time() + MAX_SECONDS
        next_poll = 0.0
        polled_on: int | None = -1
        while time.time() < deadline:
            replies = new_replies(pushed_replies(reply_file), after_ts, me)
            if replies:
                report(token, channel, replies)
                if cmux_send:
                    send_to_surface(channel, thread_ts, replies)
                return
            live = connection(WAITS / ".connected")
            # A reply sent before registering, or while the listener was reconnecting, was never pushed:
            # poll once on every connection change, after the new connection is up.
            if live != polled_on:
                next_poll = 0.0
            if time.time() >= next_poll and (any_hour or datetime.now().hour in DAY_HOURS):
                try:
                    page = slack("conversations.replies", token, channel=channel, ts=thread_ts, oldest=after_ts, limit="200")
                except OSError:
                    page = {}  # network blip or 429; the next poll retries
                if page.get("error") in NO_ACCESS:
                    print("NOSCOPE")
                    print(page["error"])
                    return
                replies = new_replies(page.get("messages", []), after_ts, me)
                if replies:
                    report(token, channel, replies)
                    if cmux_send:
                        send_to_surface(channel, thread_ts, replies)
                    return
                polled_on = live
                next_poll = float("inf") if live and listener_pushes(channel) else time.time() + POLL
            time.sleep(TICK)
        print("TIMEOUT")
    finally:
        registration.unlink(missing_ok=True)
        reply_file.unlink(missing_ok=True)


if __name__ == "__main__":
    args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    if len(args) != 3:
        sys.exit(__doc__)
    main(*args, any_hour="--any-hour" in sys.argv, cmux_send="--cmux-send" in sys.argv)
