import json
import re
import subprocess
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[1] / "skills"
SKILL = SKILLS / "ask-pr-review-slack" / "SKILL.md"
POLISH = (SKILLS / "pr-polish" / "SKILL.md").read_text()
MARKER = "<!-- pr-polish:self-check -->"
HEAD = "abc1234" + "0" * 33

[polish_filter] = [f for f in re.findall(r"jq -e '([^']+)'", SKILL.read_text()) if MARKER in f]


def passes(*bodies: str) -> bool:
    pr = {"headRefOid": HEAD, "comments": [{"body": body} for body in bodies]}
    return subprocess.run(["jq", "-e", polish_filter], input=json.dumps(pr), text=True, capture_output=True).returncode == 0


assert passes(f"## Self-check for `abc1234`\n- ok\n\n{MARKER}")
assert not passes("Self-check for abc1234\n\n1. Consistency: ok"), "a self-check from another flow"
assert not passes(f"## Self-check for `def5678`\n\n{MARKER}"), "polish ran on an older head"
assert not passes("Self-check for abc1234", f"## Self-check for `def5678`\n\n{MARKER}"), "marker and head in different comments"
assert not passes()

[own_check] = [f for f in re.findall(r"jq -e '([^']+)'", POLISH) if MARKER in f]
assert own_check.split() == polish_filter.split(), "pr-polish checks itself by another rule than the gate"
[template] = re.findall(r"```markdown\n(## Self-check for .*?)```", POLISH, re.S)
assert passes(template.replace("<short head SHA>", HEAD[:7])), "the self-check pr-polish posts does not pass the gate"
