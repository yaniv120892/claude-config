from wait_slack import new_replies

PARENT = {"ts": "100.000001", "user": "ME"}
MINE = {"ts": "200.000001", "user": "ME"}
THEIRS_OLD = {"ts": "150.000001", "user": "THEM"}
THEIRS_NEW = {"ts": "200.000002", "user": "THEM"}

assert new_replies([PARENT, THEIRS_OLD, MINE, THEIRS_NEW], "200.000001", "ME") == [THEIRS_NEW]
assert new_replies([PARENT, THEIRS_OLD, MINE], "200.000001", "ME") == [], "the parent, our own message and older replies never count"
assert new_replies([PARENT, MINE], "150.000000", "ME") == [], "our own reply after after_ts is not an answer"
assert new_replies([THEIRS_OLD, THEIRS_NEW], "150.000000", "ME") == [THEIRS_OLD, THEIRS_NEW]

import os
import tempfile
from pathlib import Path

from unittest import mock

import wait_slack
from wait_slack import connection, listener_pushes, pushed_replies

with tempfile.TemporaryDirectory() as tmp:
    marker, replies = Path(tmp) / ".connected", Path(tmp) / "D1-1.reply"
    assert connection(marker) is None, "no marker: the listener is down"
    marker.write_text(str(os.getpid()))
    first = connection(marker)
    assert first is not None
    os.utime(marker, ns=(first + 1_000_000, first + 1_000_000))
    assert connection(marker) != first, "a reconnect rewrites the marker, so the waiter polls again"
    marker.write_text("999999")
    assert connection(marker) is None, "a marker left by a dead listener is not trusted"
    assert pushed_replies(replies) == []
    replies.write_text('{"ts": "2.0", "user": "THEM", "text": "a"}\n{"ts": "3.0", "user": "ME", "text": "b"}\n')
    assert new_replies(pushed_replies(replies), "1.0", "ME") == [{"ts": "2.0", "user": "THEM", "text": "a"}]
assert listener_pushes("D0BV8JDJWPQ")
assert not listener_pushes("C0CDUKPBGLS"), "channel threads are never pushed, so they must keep polling"
assert not listener_pushes("G123"), "group threads are never pushed either"
with (
    mock.patch.dict(os.environ, {"CMUX_SURFACE_ID": "surface:12"}),
    mock.patch.object(wait_slack.subprocess, "run") as run,
):
    wait_slack.send_to_surface("C1", "1.0", [{"text": "use A\nplease"}])
run.assert_called_once_with(
    ["cmux", "paste", "--surface", "surface:12", "--submit", "--", "Slack thread reply (C1 1.0): use A please"],
    check=True,
    stdout=wait_slack.subprocess.DEVNULL,
)
print("ok")
