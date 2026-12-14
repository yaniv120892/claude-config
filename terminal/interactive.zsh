autoload -Uz compinit && compinit
zstyle ':completion:*' menu select
zstyle ':completion:*' matcher-list 'm:{a-zA-Z}={A-Za-z}'   # case-insensitive

export CLICOLOR=1
export LS_COLORS='di=1;34:ln=1;36:so=35:pi=33:ex=1;32:bd=34;46:cd=34;43:su=30;41:sg=30;46:tw=30;42:ow=34;42'
zstyle ':completion:*' list-colors "${(s.:.)LS_COLORS}"
export LESS='-R'
export MANPAGER='less -R --use-color -Dd+r -Du+b'
alias grep='grep --color=auto'
alias ls='ls -G'

autoload -Uz vcs_info
precmd_functions+=(vcs_info)
setopt prompt_subst
zstyle ':vcs_info:git:*' formats ' %F{yellow}%b%f'
PROMPT='%F{cyan}%1~%f${vcs_info_msg_0_} %(?.%F{green}.%F{red})❯%f '

HISTSIZE=50000 SAVEHIST=50000 HISTFILE=~/.zsh_history
setopt hist_ignore_all_dups hist_reduce_blanks share_history

if [[ -t 0 && -t 1 ]]; then
  typeset terminal_brew_prefix=${HOMEBREW_PREFIX:-${commands[brew]:h:h}}
  ZSH_AUTOSUGGEST_STRATEGY=(history completion)
  source "$terminal_brew_prefix/share/zsh-autosuggestions/zsh-autosuggestions.zsh"
  source <(fzf --zsh)   # Ctrl-R fuzzy history, Ctrl-T files, Alt-C cd

  accept-suggestion-or-complete() {
    if [[ -n $POSTDISPLAY && -z $RBUFFER ]]; then
      zle autosuggest-accept
    else
      zle fzf-completion
    fi
  }
  # The plugin clears POSTDISPLAY before calling widgets it wraps.
  ZSH_AUTOSUGGEST_IGNORE_WIDGETS+=(accept-suggestion-or-complete)
  zle -N accept-suggestion-or-complete
  bindkey '^I' accept-suggestion-or-complete

  KEYTIMEOUT=10  # Wait 100 ms to distinguish Esc from arrow keys.
  bindkey '^[' kill-buffer

  autoload -Uz up-line-or-beginning-search down-line-or-beginning-search
  zle -N up-line-or-beginning-search
  zle -N down-line-or-beginning-search
  bindkey '^[[A' up-line-or-beginning-search
  bindkey '^[[B' down-line-or-beginning-search
  bindkey '^[OA' up-line-or-beginning-search
  bindkey '^[OB' down-line-or-beginning-search

  source "$terminal_brew_prefix/share/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh"
  unset terminal_brew_prefix
fi
