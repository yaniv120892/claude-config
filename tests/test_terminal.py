"""Exercise the optional terminal installer without touching the real home directory."""

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class TerminalSetup(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(prefix="terminal home ")
        self.addCleanup(directory.cleanup)
        self.home = Path(directory.name)
        self.zshrc = self.home / ".zshrc"
        self.ghostty = self.home / ".config/ghostty/config"
        self.cmux = self.home / ".config/cmux/cmux.json"
        brew = self.home / "brew"
        brew.write_text('#!/bin/sh\ncat > "$HOME/Brewfile"\n')
        brew.chmod(0o755)

    def install(self) -> None:
        subprocess.run(
            ["bash", str(ROOT / "setup-terminal.sh")],
            env={"HOME": str(self.home), "PATH": f"{self.home}:{os.environ['PATH']}"},
            check=True,
        )

    def test_fresh_install(self) -> None:
        self.install()
        self.assertIn("terminal/interactive.zsh", self.zshrc.read_text())
        self.assertTrue(json.loads(self.cmux.read_text())["terminal"]["copyOnSelect"])
        self.assertIn("copy-on-select = clipboard", self.ghostty.read_text())
        for formula in ("fzf", "zsh-autosuggestions", "zsh-syntax-highlighting"):
            self.assertIn(f'brew "{formula}"', (self.home / "Brewfile").read_text())

    def test_preserves_local_settings_and_repeats_cleanly(self) -> None:
        self.zshrc.write_text("export LOCAL_ONLY=1")
        self.ghostty.parent.mkdir(parents=True)
        self.ghostty.write_text("  font-size=17\n# background-opacity = 1")
        self.cmux.parent.mkdir()
        original = '{\n  // local\n  "sidebar": {}\n}'
        self.cmux.write_text(original)
        self.install()
        first = self.zshrc.read_text(), self.ghostty.read_text()
        self.install()
        self.assertEqual(first, (self.zshrc.read_text(), self.ghostty.read_text()))
        self.assertTrue(first[0].startswith("export LOCAL_ONLY=1\nsource "))
        self.assertEqual(first[1].count("font-size"), 1)
        self.assertIn("font-size=17", first[1])
        self.assertIn("background-opacity = 0.97", first[1])
        self.assertEqual(original, self.cmux.read_text())
        backup, = (self.home / ".claude-config-backups").iterdir()
        self.assertEqual((backup / ".zshrc").read_text(), "export LOCAL_ONLY=1")

    @unittest.skipUnless(shutil.which("zsh"), "requires zsh")
    def test_keyboard_shortcuts(self) -> None:
        self.install()
        script = r"""
        source "$HOME/.zshrc" || exit 1
        [[ $(bindkey '^I') == *' accept-suggestion-or-complete' ]] || exit 2
        [[ $(bindkey '^[') == *' kill-buffer' ]] || exit 3
        [[ $(bindkey '^[[A') == *' up-line-or-beginning-search' ]] || exit 4
        [[ $(bindkey '^[[B') == *' down-line-or-beginning-search' ]] || exit 5
        (( ${ZSH_AUTOSUGGEST_IGNORE_WIDGETS[(I)accept-suggestion-or-complete]} )) || exit 6
        zle() { print -r -- "$1" }
        POSTDISPLAY=tail
        [[ $(accept-suggestion-or-complete) == autosuggest-accept ]] || exit 7
        RBUFFER=midline
        [[ $(accept-suggestion-or-complete) == fzf-completion ]] || exit 8
        RBUFFER=''
        POSTDISPLAY=''
        [[ $(accept-suggestion-or-complete) == fzf-completion ]] || exit 9
        """
        master, slave = os.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, slave)
        subprocess.run(
            ["zsh", "-fic", script],
            env={**os.environ, "HOME": str(self.home)},
            stdin=slave,
            stdout=slave,
            check=True,
        )


if __name__ == "__main__":
    unittest.main()
