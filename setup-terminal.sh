#!/usr/bin/env bash
# Run from a permanent checkout. New shells source the tracked Zsh file directly.
set -euo pipefail

terminal="$(cd "$(dirname "${BASH_SOURCE[0]}")/terminal" && pwd)"
config="${XDG_CONFIG_HOME:-$HOME/.config}"
zshrc="${ZDOTDIR:-$HOME}/.zshrc"
ghostty="$config/ghostty/config"
cmux="$config/cmux/cmux.json"
backup=""

append_settings() {
  local file="$1" settings="$2"
  if [[ -L "$file" ]]; then
    echo "Refusing to append to symlink $file. Add the following to its source:" >&2
    printf '%s\n' "$settings" >&2
    exit 1
  fi
  mkdir -p "$(dirname "$file")"
  if [[ -f "$file" ]]; then
    if [[ -z "$backup" ]]; then
      mkdir -p "$HOME/.claude-config-backups"
      backup=$(mktemp -d "$HOME/.claude-config-backups/terminal.XXXXXXXX")
      echo "Backup: $backup"
    fi
    cp -p "$file" "$backup/"
    printf '\n' >> "$file"
  fi
  printf '%s\n' "$settings" >> "$file"
}

brew bundle install --no-upgrade --file=- <<'BREW'
brew "fzf"
brew "zsh-autosuggestions"
brew "zsh-syntax-highlighting"
BREW

printf -v loader 'source %q' "$terminal/interactive.zsh"
if [[ ! -f "$zshrc" ]] || ! grep -Fxq "$loader" "$zshrc"; then
  append_settings "$zshrc" "$loader"
fi

# Ghostty reads config.ghostty in preference to the older config path.
if [[ -f "$ghostty.ghostty" ]]; then
  ghostty="$ghostty.ghostty"
fi
if [[ -s "$ghostty" ]]; then
  missing=$(awk -F '[[:space:]]*=' 'FILENAME == ARGV[1] { sub(/^[[:space:]]+/, "", $1); seen[$1]=1; next }
    !($1 in seen)' "$ghostty" "$terminal/ghostty")
else
  missing=$(cat "$terminal/ghostty")
fi
if [[ -n "$missing" ]]; then
  append_settings "$ghostty" "$missing"
fi

# Existing cmux JSONC may contain local permissions and comments.
if [[ ! -e "$cmux" && ! -L "$cmux" ]]; then
  mkdir -p "$(dirname "$cmux")"
  cp "$terminal/cmux.json" "$cmux"
fi
echo "Open a new shell and run cmux reload-config if cmux is running."
