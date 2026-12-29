@~/.claude/shared-rules.md
@~/.claude/work-context.local.md

# Work Context

Employer-specific values — the real email, the real issue-key prefix, the actual
repo names — go in `~/.claude/work-context.local.md`, which this file imports and
this repo never tracks. That keeps confidential details off GitHub while letting
`install.sh` symlink this file like every other profile. The import is harmless
when the local file is absent, so a fresh machine still installs cleanly; create
it from the placeholders below.

- Work email: <you@company.com>
- Repos directory: `<~/work>` — where work repos are cloned; `ticket-workspace` opens
  new sessions there.
- Ticket session command: `<claude --agent name>` — optional; what `ticket-workspace` starts in
  a new workspace in place of plain `claude`. May name a different command per Linear project.
- Alert policies: `<infra repo path and the files holding log-based alert filters>` —
  `pr-review`'s observability check greps them for changed log text.
- Docs root: `<Notion page title (page id)>` — `pr-review`'s docs-alignment check
  searches under it.
- Live tenants: `<file or query that says which customers are live, and how to check recent traffic>` —
  `approval-check` and `pr-review` use it to spot code for customers no longer in use.
- Data stores: `<settings table, cache, bucket, label or flag that holds values changed without a release>` —
  the same checks suggest these in place of a PR.
- Commit scopes follow the issue-tracker key format (e.g. `ABC-123`). Check which
  commit types trigger your release pipeline — where `feat`/`fix` deploy and
  `chore`/`refactor`/`docs` do not, use `fix` for a shippable change that reads
  like `chore`.
- Subagent prompts reference sibling repos under `~/Develop/` — always anchor a
  subagent to the target repo path and have it read that repo's CLAUDE.md first.
- The CLI here is `gh`; see the `pr-workflows` plugin.
