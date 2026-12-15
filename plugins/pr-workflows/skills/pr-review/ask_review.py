#!/usr/bin/env python3
"""Run a Desk review prompt and submit its button decision to the owning Codex surface."""

import json
import subprocess
import sys
from pathlib import Path

ASK_SCRIPT = Path.home() / ".claude" / "skills" / "desk" / "scripts" / "ask.py"


def ask_review(surface: str, args: list[str]) -> None:
    desk = [sys.executable, str(ASK_SCRIPT)]
    ask_id = subprocess.check_output([*desk, *args, "--no-wait"], text=True).strip()
    print(ask_id, flush=True)
    answer = subprocess.check_output([*desk, "wait", ask_id], text=True).strip()
    print(answer, flush=True)
    if json.loads(answer)["choice"] is not None:
        prompt = (
            f"A Slack review decision is available in Desk request {ask_id}. "
            "Read the recorded decision and continue the existing PR review."
        )
        subprocess.run(
            ["cmux", "paste", "--surface", surface, "--submit", "--", prompt],
            check=True,
            stdout=subprocess.DEVNULL,
        )


if __name__ == "__main__":
    ask_review(sys.argv[1], sys.argv[2:])
