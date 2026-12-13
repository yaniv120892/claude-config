#!/usr/bin/env python3
"""Block until someone else replies in a Slack thread after <after_ts>, then print REPLY + one JSON line per reply,
NOSCOPE (the token cannot read this conversation), or TIMEOUT.

While the pr-dm-listener is connected, Slack pushes the reply to it and it appends the reply to a file this
script registered; otherwise it polls conversations.replies.

usage: wait_slack.py <channel_id> <thread_ts> <after_ts> [--any-hour]
"""
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any

# The pr-dm-listener app's user token: a bot cannot read DMs between people. Its scopes are im:history only,
# so channel and group-DM threads come back NOSCOPE until the app gains channels/groups/mpim:history.
KEYCHAIN_SERVICE = "pr-dm-listener-user"
NO_ACCESS = {"missing_scope", "channel_not_found", "not_in_channel"}
POLL = 120
MAX_SECONDS = 16 * 3600
DAY_HOURS = range(7, 24)
WAITS = Path.home() / ".claude" / "slack-waits"
TICK = 2

Message = dict[str, Any]


def slack(method: str, token: str, **params: str) -> dict[str, Any]:
    request = urllib.request.Request(f"https://slack.com/api/{method}?{urllib.parse.urlencode(params)}",
                                     headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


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


def report(replies: list[Message]) -> None:
    print("REPLY")
    for reply in replies:
        print(json.dumps({"ts": reply["ts"], "user": reply.get("user"), "text": reply.get("text", "")}))


def main(channel: str, thread_ts: str, after_ts: str, any_hour: bool) -> None:
    token = subprocess.run(["security", "find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"],
                           capture_output=True, text=True, check=True).stdout.strip()
    me = slack("auth.test", token)["user_id"]
    WAITS.mkdir(parents=True, exist_ok=True)
    registration = WAITS / f"{channel}-{thread_ts}.json"
    reply_file = registration.with_suffix(".reply")
    reply_file.unlink(missing_ok=True)
    registration.write_text(json.dumps({"after_ts": after_ts}))
    try:
        deadline = time.time() + MAX_SECONDS
        next_poll = 0.0
        polled_on: int | None = -1
        while time.time() < deadline:
            replies = new_replies(pushed_replies(reply_file), after_ts, me)
            if replies:
                report(replies)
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
                    report(replies)
                    return
                polled_on = live
                next_poll = float("inf") if live else time.time() + POLL
            time.sleep(TICK)
        print("TIMEOUT")
    finally:
        registration.unlink(missing_ok=True)
        reply_file.unlink(missing_ok=True)


if __name__ == "__main__":
    args = [arg for arg in sys.argv[1:] if arg != "--any-hour"]
    if len(args) != 3:
        sys.exit(__doc__)
    main(*args, any_hour="--any-hour" in sys.argv)
