#!/usr/bin/env python3
"""Act in a Slack thread as you, with the pr-dm-listener user token.

usage:
  slack_thread.py react <channel> <ts> [<ts> ...]
      add :claude-eyes: to each message, so its sender sees it was picked up
  slack_thread.py replied <channel> <thread_ts> <pr_url> [<pr_url> ...] [--bot <user id>]
      post "replied <url>" in the thread, one line per PR, tagging the review bot when --bot is given;
      prints the posted message's ts, the <after_ts> for wait_slack.py / review_wait.py

Exits 3 when the token lacks the scope (reactions:write, chat:write; see README) and prints the text to send,
so the caller can send it with the Slack MCP tool instead.
"""
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from typing import Any

KEYCHAIN_SERVICE = "pr-dm-listener-user"
REACTION = "claude-eyes"
NO_SCOPE = 3


class SlackError(Exception):
    pass


def token() -> str:
    return subprocess.run(["security", "find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"],
                          capture_output=True, text=True, check=True).stdout.strip()


def slack(method: str, token: str, **params: str) -> dict[str, Any]:
    request = urllib.request.Request(f"https://slack.com/api/{method}", data=urllib.parse.urlencode(params).encode(),
                                     headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def react(token: str, channel: str, ts: str) -> None:
    error = slack("reactions.add", token, channel=channel, timestamp=ts, name=REACTION).get("error")
    if error and error != "already_reacted":
        raise SlackError(error)


def replied_text(pr_urls: list[str], bot: str | None) -> str:
    lines = [f"replied {url}" for url in pr_urls]
    if bot:
        lines[0] = f"<@{bot}> {lines[0]}"  # the bot wakes only on a mention
    return "\n".join(lines)


def main(argv: list[str]) -> None:
    bot = None
    if "--bot" in argv:
        i = argv.index("--bot")
        bot, argv = argv[i + 1], argv[:i] + argv[i + 2:]
    command, args = (argv[0], argv[1:]) if argv else ("", [])
    if command == "react" and len(args) >= 2:
        channel, *timestamps = args
        for ts in timestamps:
            react(token(), channel, ts)
    elif command == "replied" and len(args) >= 3:
        channel, thread_ts, *urls = args
        text = replied_text(urls, bot)
        sent = slack("chat.postMessage", token(), channel=channel, thread_ts=thread_ts, text=text, unfurl_links="false")
        if not sent.get("ok"):
            print(text)
            raise SlackError(sent.get("error"))
        print(sent["ts"])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except SlackError as error:
        print(f"slack_thread.py: {error}", file=sys.stderr)
        sys.exit(NO_SCOPE if str(error) == "missing_scope" else 1)
