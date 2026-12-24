---
name: ticket-workspace
description: Use when given a Linear ticket (key or URL) and asked to open a workspace for it — "create a workspace for ABC-560", "open a cmux workspace for this ticket", "new workspace for <linear url>", or /ticket-workspace. Creates a cmux workspace named after the ticket, starts a Claude session in it renamed to match, and opens the ticket in a browser tab beside it.
model: sonnet
---

# Ticket Workspace

One Linear ticket → one cmux workspace with a Claude session named after it. Requires cmux.

## Steps

1. **Fetch the title.** Extract the key (`ABC-560`) from the argument or URL and call the
   Linear `get_issue` tool with `fields: ["title", "url", "project"]`.
2. **Name it** `<KEY> - <2-3 words>`, e.g. `ABC-560 - trip PDF export`. Pick the words that
   tell this ticket apart from its siblings, not a truncated title. Check `cmux list-workspaces`
   first; if a workspace already starts with the key, report it and stop.
3. **Create the workspace** in the background, inside the sidebar group named `Tickets`. `DIR` is
   the directory the user names, else the repos directory `~/.claude/work-context.local.md` names,
   else `$HOME`. `CMD` is the session command that file names for this ticket (it may name one per
   Linear project), else `claude`. Group refs change between sessions, so look the group up by name;
   no such group → create the workspace ungrouped and say so in the report:
   ```bash
   G=$(cmux workspace-group list | grep -E '^workspace_group:[0-9]+ +Tickets +\(' | grep -oE '^workspace_group:[0-9]+')
   cmux new-workspace --name "$NAME" --description "$URL" --cwd "$DIR" --command "$CMD" --focus false ${G:+--group "$G"}
   WS=<workspace ref from the output>
   cmux list-pane-surfaces --workspace $WS
   ```
4. **Rename the session** once Claude's prompt is up. Text sent before then is lost to the boot:
   ```bash
   S=<surface ref>
   for i in $(seq 1 30); do cmux read-screen --surface $S --lines 40 | grep -qE '^\s*❯' && break; sleep 1; done
   cmux send --surface $S "/rename $NAME" && cmux send-key --surface $S Enter
   ```
5. **Open the ticket** as a browser tab in the same pane, leaving the Claude tab selected:
   ```bash
   P=$(cmux list-panes --workspace $WS | grep -oE 'pane:[0-9]+' | head -1)
   cmux new-surface --type browser --pane $P --workspace $WS --url "$URL" --focus false
   ```
6. **Color it by Linear project**, so sibling tickets look alike. No project → leave it uncolored.
   ```bash
   cmux workspace-action --action set-color --workspace $WS --color <color>
   ```
   | Project | Color |
   |---|---|
   | PostHog EU Migration | Orange |
   | Ongoing Infra Improvements | Blue |

   A project missing from the table: pick a named color no row uses and that is clearly distinct in hue from every row (not a dark neighbor) (`cmux workspace-action --help`
   lists them), apply it, and say so in the report so a row can be added.
7. **Confirm** with `cmux read-screen --surface $S --lines 15` — the name shows in the prompt
   border. Report the workspace ref and name. Don't focus it unless asked.
