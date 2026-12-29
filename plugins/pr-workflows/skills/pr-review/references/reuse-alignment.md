# Reuse & Alignment Check

Does the diff build something the codebase already has, or solve a problem a
different way than the flows next to it already solve it? Read-only.

Read the target repo's AGENTS.md (or CLAUDE.md) first; the layers, helpers and patterns it
names are the baseline every new flow is measured against.

## Searching the head, not the checkout

Use the PR head already pinned by the caller. If the commit is missing in the
local clone, fetch the PR ref once. Search the pinned commit:

```bash
git -C <clone> grep -n -E '<pattern>' <head-sha> -- '<pathspec>'
```

No local clone → `gh search code '<pattern>' --repo <slug>` covers the default
branch only; say so in the closing line.

## Review questions

### 1. Reuse — does this already exist?

For each new function, class, hook, component, type, constant, query, schema or
script in the diff, search for an existing one that does the same job. Search by
what it does, not only by its name: the verbs, the external call it wraps, the
table or endpoint it touches, a distinctive literal.

A finding needs the existing thing's `path:line` and evidence it fits the new
call site as-is or with a small change. Look in:

- the same repo, outside the changed files;
- shared packages it already depends on (`@<org>/*` in `package.json`,
  internal libs) — a helper published there beats a local copy;
- sibling repos under the repos directory `~/.claude/work-context.local.md`
  names, only when the diff copies code that visibly came from one.

### 2. Generalize — is the diff the second copy?

Flag when the diff duplicates logic that differs from an existing block only by
a value, a type, or one branch — including duplication *within* the diff. The
fix is to extend the existing one (a parameter, a generic, a strategy entry,
a config row), not a new abstraction layer. A shell or YAML block that repeats an earlier block of the
same file counts as a copy too — a workflow step re-reading the same files with the same filter as a
step above it — and the fix is one shell function or step both read from. Ask for this only at the second
real copy; one use is not a pattern, and a speculative base class is its own
finding.

**Values that must match** count from the second copy: a constant, key-name builder, format or
derivation written in two files or languages (`overlapSeconds` in a `.hog` and
`PREVIOUS_KEY_OVERLAP_MS` in a `.ts`). Ask for one to be generated from the other, or, when the
languages make that impossible, a test asserting they are equal. A "must match" comment is not a
fix.

### 3. Align — does it follow the sibling flows?

Find the two or three closest existing flows — another domain, tenant, endpoint,
tool, job or page doing the same kind of thing — and compare how they handle:

- layering and file placement (where the logic, the I/O and the wiring live);
- error handling, retries, timeouts and validation at the boundary;
- config and secrets (env, tenant config, feature flags);
- data access (the repo's DAL/repository/client, not ad-hoc queries);
- naming, registration and wiring (how the flow gets discovered and mounted);
- test shape (fixtures, contract tests, where the specs live).

A divergence is a finding only when the sibling's way is the established one
(two or more flows do it) and the diff gives no reason for differing. Name the
sibling flow so the author can copy it.

### 4. Can the owner change or undo this without a release?

For a decision in code or deployment config, trace the next change. Who needs
to make it, how often, and how quickly might they need to undo it? Look for
evidence of routine changes or urgent reversals that would each need a PR,
review, CI and deployment. One more entry in a list that grows with every
customer, tenant or partner is such evidence: the next one needs the same PR.

When that cost matters, suggest the simplest safe control the owner can use
directly. Check the consuming service for an existing setting, editor or
feature flag, even on an infra-only PR; `Data stores` in
`~/.claude/work-context.local.md`, when present, lists where such values live.
An existing control that makes this PR unnecessary comes first, then a value
moved to a store the service already reads (database, cache, bucket), then a
list generated from one that already exists. Name what reads the value today: a
value only the deploy tooling reads cannot move to a database without a new
reader, so say what that would take. Cite the control and the release it
saves. Keep permissions, validation and safe defaults intact. Check that
changes take effect in time and say what happens to work already in progress.

Report this trade-off as a single advisory `LOW` / `Reuse` finding. Skip stable
contracts, changes that need a coordinated release, and speculative flexibility.

### 5. Is there dead code next to the change?

Read the changed files whole, not only the hunks, at the pinned head. Look for
entries, branches and files that serve a customer, tenant, flag or feature no
longer in use. Judge use by evidence, never by the name: the `Live tenants`
source in `~/.claude/work-context.local.md` when present, recent traffic, a flag
fully rolled out, no remaining caller. Missing from a list is a lead, not proof.

Before calling a candidate dead, check for an open ticket or a recent use that
needs it. When traffic or ownership is unknown, report it as a question. For
each candidate give the evidence and where else it lives (other repos), since
removing one line of several leaves the rest behind.

Report all of it as a single advisory `LOW` / `Reuse` row, worded as a separate
cleanup. It never blocks the PR or asks its author to grow the diff, unless this
PR is what made the code dead.

## What does not count

- Two snippets that look alike but would change for different reasons.
- Code the PR's own description says it deliberately forks, with a reason.
- Trivial one-liners where a shared helper would cost more than it saves.
- Style already covered by lint or the rubric's rule section.

## Output

Return this section, nothing else:

````markdown
### H. Reuse & alignment — <owner/repo>#<n>
| tag | Level | Type | Found by | File : line | Issue | Solution |
| H1 | MED | Reuse | Reuse & alignment | src/domains/zap/zap.client.ts:30 | Re-implements `withRetry` from `src/common/http/retry.ts:12`, so zap drifts from the other domains' backoff and logging. | Call `withRetry`. |
````

Level (`MED`/`LOW`/`NIT`), Type `Reuse`, Found by `Reuse & alignment`: MED when the copy will drift into a real bug (a fix applied in one
place, not the other) or the divergence breaks a shared contract; LOW otherwise.
Never HIGH — if the duplication already is a bug, it is a correctness finding
and belongs to the rubric. Same comment form as `rubric.md`'s comment contract;
a code fix goes in a `suggestion` block below the table, tagged `H1`, `H2`….

Close with one line naming the sibling flows compared and where you searched
(head SHA, shared packages, sibling repos), or `None` when nothing in the diff
has an existing counterpart.
