import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills" / "pr-review"))

from ask_review import ASK_SCRIPT, ask_review

desk = [sys.executable, str(ASK_SCRIPT)]
surface = "surface:12"
args = ["--ticket", "review", "--option", "Approve", "--option", "Comment"]

with (
    patch("ask_review.subprocess.check_output", side_effect=["abc123\n", '{"choice": 1}']),
    patch("ask_review.subprocess.run") as run,
):
    ask_review(surface, args)
    run.assert_called_once_with(
        [
            "cmux", "paste", "--surface", surface, "--submit", "--",
            "A Slack review decision is available in Desk request abc123. "
            "Read the recorded decision and continue the existing PR review.",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
    )

with (
    patch("ask_review.subprocess.check_output", side_effect=["abc123\n", '{"choice": null}']) as output,
    patch("ask_review.subprocess.run") as run,
):
    ask_review(surface, args)
    assert [call.args[0] for call in output.call_args_list] == [
        [*desk, *args, "--no-wait"],
        [*desk, "wait", "abc123"],
    ]
    run.assert_not_called()
