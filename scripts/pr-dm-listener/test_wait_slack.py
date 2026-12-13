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

from wait_slack import listener_connected, pushed_replies

with tempfile.TemporaryDirectory() as tmp:
    marker, replies = Path(tmp) / ".connected", Path(tmp) / "D1-1.reply"
    assert not listener_connected(marker), "no marker: the listener is down"
    marker.write_text(str(os.getpid()))
    assert listener_connected(marker)
    marker.write_text("999999")
    assert not listener_connected(marker), "a marker left by a dead listener is not trusted"
    assert pushed_replies(replies) == []
    replies.write_text('{"ts": "2.0", "user": "THEM", "text": "a"}\n{"ts": "3.0", "user": "ME", "text": "b"}\n')
    assert new_replies(pushed_replies(replies), "1.0", "ME") == [{"ts": "2.0", "user": "THEM", "text": "a"}]
print("ok")
