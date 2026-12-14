import slack_thread
from slack_thread import SlackError, react, replied_text

URL, URL2 = "https://github.com/bazakai/dal/pull/1", "https://github.com/bazakai/dal/pull/2"
assert replied_text([URL], None) == f"replied {URL}", "a human reviewer is not tagged"
assert replied_text([URL], "U0BOT") == f"<@U0BOT> replied {URL}", "the review bot wakes only when tagged"
assert replied_text([URL, URL2], "U0BOT") == f"<@U0BOT> replied {URL}\nreplied {URL2}"

for error, raises in ((None, False), ("already_reacted", False), ("missing_scope", True)):
    slack_thread.slack = lambda *a, **k: {"ok": error is None, **({"error": error} if error else {})}
    try:
        react("T", "D1", "1.0")
        assert not raises, error
    except SlackError:
        assert raises, error
print("ok")
