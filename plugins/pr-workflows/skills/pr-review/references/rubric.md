# Review Rubric

Read by the per-PR review subagent. Follow it in order.

Be rigorous and skeptical. Verify with evidence — never assert something passes
without inspecting it. If you cannot verify something, say so and say why.

**Verification depth scales with what you are about to assert, not with a call
budget.** Claiming a HIGH earns whatever reading it takes to be sure — including
a dependency's own source in `node_modules` when the behaviour in question is
the library's. Confirming something routine earns the cheapest check that
settles it, and then you stop. Apply this wherever the rubric asks you to
verify; it is the rule, and it holds throughout.

## 1. Review the actual head, not the local branch

```bash
gh pr view <n> --repo <slug> --json title,author,state,headRefName,baseRefName,headRefOid
gh pr diff <n> --repo <slug>
```

`headRefOid` is the HEAD SHA. You do not need a base SHA to review — only the
posting step does, and it reads that itself.

Skip the `gh pr view` call if the caller already handed you the head SHA.

For exact line numbers — needed for inline comments — read files **at HEAD**,
not from your working tree, which is usually a different commit.

With a local clone of the repo (faster, and the default when one exists):

```bash
git fetch origin pull/<n>/head && git show 'FETCH_HEAD:<PATH>' | cat -n
```

**Single-quote the whole `FETCH_HEAD:<PATH>` argument.** Next.js and Hono route
folders like `src/api/[tenant]/mcp/route.ts` are a shell glob — unquoted, zsh
expands it to nothing and the command silently no-ops instead of erroring.

Without one:

```bash
gh api "repos/<slug>/contents/<PATH>?ref=<HEAD_SHA>" --jq '.content' | base64 -d | cat -n
```

## 2. Read real context, not just hunks

For every changed file, open the surrounding module, its callers, and any
co-located tests. A hunk in isolation hides the contract, lifecycle, and
concurrency problems that matter most.

## 3. Rules (highest priority, reported separately)

Read every `AGENTS.md` and `CLAUDE.md` on the path from the repo root down to
each changed file's directory, the repo's `.claude/rules/*`, and the global
`~/.claude/CLAUDE.md` with every file it imports (`@path` lines, followed
recursively — `shared-rules.md`, `work-context.local.md`, …) and
`~/.claude/rules/*`. Apply them all. Cite `file:line`.

A monorepo keeps its per-app rules in `apps/<app>/AGENTS.md` (or `CLAUDE.md`); reading only the
root file misses exactly the rules for the code under review.
Keep these in a section **separate** from correctness findings.

Read those files rather than working from memory of them — a list cached here
goes stale the week a rule is added, and under-reports exactly the newest rules.
Cite each finding by the rule's bold name plus `file:line`.

Where `AGENTS.md`, rules and skill files themselves belong, and whether they
load, is a separate agent's job (`instruction-files.md`). Do not check it here.

The names that recur most, as a recall prompt only: Avoid TypeScript `as` Casts,
Explicit Class Access Modifiers, No Abbreviated Identifiers, Self-Documenting
Code Over Comments, Fix ESLint Issues Instead of Suppressing, Conventional Commits.

Do not report these three; the reviewer judged them too small to post: **Always
Use Braces**, **Public-First Method Ordering**, and the casing of the repo short
name in the PR title (`DAL` vs `dal`).

## 4. Correctness — ranked HIGH / MEDIUM / LOW

Be adversarial: hunt for the case that breaks. Apply the sections matching the
stack you actually found; skip the rest rather than padding the report.

### Always

- **Fail fast, don't propagate.** Invalid or unexpected state is guarded at the boundary and thrown immediately — not passed downstream to fail somewhere confusing, nor silently swallowed. Flag catch-and-continue, sentinel/`null` returns that defer a failure, and `?? <fallback>` masking a state that should throw.
- **Assertion helpers over inline throw-guards.** `assertExists(x)` over a raw `if (!x) { throw }` — it encapsulates the check and narrows the type.
- **Error handling**: user-facing errors surfaced with actionable messages, not swallowed.
- **Security**: no secrets in code or client bundles, input validated at the boundary, no injection via string-built queries or commands.
- **Sibling branches fail alike.** When one failure mode out of several is handled differently, ask why. A new path that stands in for an existing equivalent keeps that path's side effects — an accepted edit keeps the history a plain update writes.
- **Resolved threads count.** Read resolved review threads too; if the diff now does what the author argued against there and no commit message says why, ask.

### Stack specifics

The per-stack checklists live in the reference files the dispatch prompt named —
`reviewing-pr-code/references/nextjs-frontend-review.md` and
`express-backend-review.md`. Apply the one matching the diff; this rubric does
not restate them.

Three that those files do not carry, and that this review owns:

- **Shared resolver / mapper / formatter edits.** A PR scoped to one provider can silently re-map every other caller through a function they share. Establish the full caller set before accepting the change, and name that set in the finding.
- **Renamed identifiers crossing a process boundary** — event names and enum strings, alongside the metric-label case the backend file covers. Nothing fails to compile; the downstream consumer just stops matching after deploy.
- **Code ported from another module or repo.** Diff its constants, timeouts and parsing against the original and flag drift (10s vs 30s, numbers vs digit strings); ask whether the copy should be one shared helper.

### New request or endpoint (do this explicitly)

For every request the diff adds — a fetch, a proxy route, a public endpoint —
answer both before reviewing how it is built:

- **Does it need to exist?** Does the server already derive this from data it already receives? Read the downstream handler's fallback for the field the call fills in. Name the decision the response changes and every caller of the new endpoint. If the server would reach the same answer without it, the fix is deleting the call, endpoint and proxy — **HIGH**.
- **What does it add to a hot path?** If the request is awaited on page load, first message, checkout or any step a user waits on: state the worst case (timeout × retries), who pays it (every tenant, or only those the answer matters for), and what the user sees when it fails. An unconditional await, a multi-second timeout, or an upstream outage that surfaces as a user-facing error is **HIGH** unless the diff makes it cheap — cached, parallel, skipped when irrelevant, or degrading silently.

A feature split across client, proxy and server PRs hides both: read the other
sides of the call, not just this PR's.

### Description claims and deploy preconditions

- **"No behaviour change"** holds only if a test feeds an input the moved config actually decides; a refactor proven on inputs where old and new agree proves nothing.
- **Code that starts reading data not yet saved** — config moved from code into a DB or store — needs the deploy order (write the data, then ship the reader) stated in the description. Missing, it is **HIGH**.

### Rollout and blast radius (do this explicitly)

For every change that runs outside the PR's own service — a migration, a cross-repo contract, an
infra or schedule change, a key or cookie rotation, a change to data production already holds —
check the description answers all three. Each missing answer is **MEDIUM**, **HIGH** when prod data
or a live user session is at stake:

- **Order:** which other service, env or PR must deploy first, checked against what is deployed
  now, not against `main`.
- **Existing data:** what the change does to rows, keys, metrics or numbers already in production
  (US and EU prod alike), with a before/after count where one query gets it.
- **Cutover:** how secrets, keys, cookies or sessions carry over at the switch, and what a user
  mid-session sees. A rotation or schedule change needs its schedule walked through, not asserted.

### Test gap (do this explicitly)

Does a test exercise the behaviour this diff *changes*, or only assert what was
already true? A change that could be reverted with every test still green is a
**HIGH** finding.

When the PR adds another instance of an existing pattern — a settings section,
a route — diff its tests against the sibling's and flag each case the
new one lacks, read-side and access cases first. A new tenant needs its own case
only where its config takes a code path no existing test covers.

Don't ask for tests on CSS/Tailwind classes, layout or copy text; at most ask for
a screenshot in the Proof of Work.

### Stored data that never expires (do this explicitly)

For every Redis write the diff adds or changes (`set`, `hset`, `sadd`, `zadd`, `lpush`/`rpush`, `xadd`, `incr`, or the repo's wrapper around them), answer both:

- **Does the key expire?** Look for `EX`/`PX`/`EXAT`, `setex`, or an `expire`/`pexpire` on the same key in the same code path. A write with neither is **MEDIUM**; **HIGH** when the key is per user, per conversation, per request or per run, because it grows with traffic and nobody cleans it up.
- **If it is a set, sorted set, list or stream, is it bounded?** Expiry covers only the whole key. A collection that gains a member on every call needs a trim (`LTRIM`, `ZREMRANGEBYRANK`, `ZREMRANGEBYSCORE`, `XTRIM`) or a cap, or it grows for as long as it is written to.

Three ways a TTL is lost, each a finding on its own:

- A plain `SET` on an existing key clears its TTL unless it passes `KEEPTTL` or a new `EX`.
- `HSET`, `ZADD` and `SADD` on a key that already exists, written before the TTL logic shipped, never get one. Say so when the diff only sets the TTL on creation, and ask how the old keys get cleaned up.
- `INCR` followed by a separate `EXPIRE` leaves a key without a TTL when the process dies between the two.

Static config the product edits by hand (per-tenant settings) is not a finding. A key meant to live forever, such as an idempotency or claim record, is acceptable only when the diff comments why it must not expire and the PR description names how it is cleaned up. Without both, ask for them. When the diff changes the key's name or prefix, the old keys keep living: ask whether they are deleted.

### CI & container hygiene

Review the pipeline config and `Dockerfile`, not just app code — a green
pipeline hides most of these:

- **Wait/readiness loops must fail fast** — a loop that `break`s on success but falls through on timeout runs the job against a dead dependency. Require an explicit non-zero `exit` when it exhausts.
- **Health gates must assert ready, not merely reachable** — a 200 from `/health` can precede the service actually serving.
- **`.dockerignore` vs `COPY . .`** — verify `.git`, `.env*`, `coverage`, test assets, and build caches are excluded. A newly added `.env*` silently ships into the image; flag it on the file that introduces it, since the diff won't touch `.dockerignore`.
- **One owner per config key** — when the diff adds or changes an env var in an app `.env.<env>` or in deploy config (Helm values, Terraform), grep the other side for the same key. A key in both is a finding: the deploy value wins silently, so the app repo shows a value production does not run. Rollout flags, stop switches and other services' URLs belong in deploy config; secret names and third-party hosts in the app's `.env.<env>`. See "Each Config Key Has One Owner" in `~/.claude/rules/config.md`.
- **No copy-pasted CI setup** — duplicated `before_script` blocks drift; prefer anchors or a shared job.

## 5. Simplification

The catalogue is `reviewing-pr-code/references/code-smells.md`, which applies to
every diff. This rubric owns only where its findings land.

These have **no section of their own** — file them into section A at LOW unless
the dead code hides a real bug, which makes it a correctness finding at its
real severity.

## 6. Documentation drift

Run the check in `docs-alignment.md` and carry its output into section C below.

Also sweep the repo itself: `rg` each identifier, value, flag or ticket key the diff removes or
renames across `docs/`, `*.md`, docblocks, TODOs and skill files. Every hit the change made false
is a finding in section A at LOW, pinned to the stale line. So is a TODO pointing at a ticket this
PR closes.

## 7. CI is the authority

```bash
python3 <PLUGIN_ROOT>/skills/verify-resolve-pr-comments/pr_review_comments.py ci --pr <n> --repo <slug>
```

Branch on the state word exactly as `verify-pr-state` Step 2 does — including
its **`unknown` → stop, do not treat as green**, which matters most here because
this skill's output is a merge verdict. Do not restate its rationale.

Confirm the lint/test/build jobs are green **and** that they ran on the head
commit. A local build usually needs scaffolding a reviewer doesn't have, so CI
decides. If CI is red or stale, say so; never vouch for what CI has not run.

The check reports whatever is currently head. If commits landed after the
`headRefOid` you reviewed, the verdict describes code you did not read — say so
rather than carrying it into the report.

## Comment contract

Every finding is written as the comment that will be posted. Reviewers skim.

- **Two sentences, maximum.** Problem, then fix.
- **Lead with the consequence**, not a restatement of the diff.
- **Where the fix is code, emit a GitHub suggestion block** so the author commits it in one click. Anchor the comment to the exact line the block replaces.
- **No preamble, no praise, no hedging.** Not "Consider possibly…", not "Great work, but…".

````
Unbounded — `findMany` with no `take` scans the whole table as tenants grow.

```suggestion
    const bookings = await this.dal.booking.findMany({ where, take: 100 });
```
````

A suggestion block that deletes a line is an **empty** ` ```suggestion ` block —
that is correct GitHub syntax, not a mistake.

If you cannot state a concrete fix, the finding is a question, not a comment —
make it Type `Question` instead.

## Output contract

Return exactly the sections below, nothing else. No summary of the PR's
purpose, no restatement of what the diff does. Rows come back already in the
report's columns so the orchestrator copies them without reformatting.

- **Type** is one of `Bug`, `Test gap` (any comment asking for a committed
  spec), `Unverified UI`, `Reuse`, `Copy`, `Style`, `Question`.
- **Found by** is `Code review` for every row you return.
- **Level** is `HIGH`, `MED`, `LOW` or `NIT`. A finding with no concrete fix is
  Type `Question`, and the question is the Issue.

A fenced block cannot live inside a table cell — it renders as literal `\n` and
`<br>`. So the table carries the prose sentence only, and any finding with a
code fix gets an `A1`, `A2`… tag whose suggestion block follows **below** the
table. Tag only the findings that have one.

````markdown
### A. Correctness — <owner/repo>#<n>
| tag | Level | Type | Found by | File : line | Issue | Solution |
| A1 | HIGH | Bug | Code review | src/x.ts:42 | Unbounded — `findMany` with no `take` scans the whole table as tenants grow. | Add `take: 100`. |

**A1** — src/x.ts:42
```suggestion
    const bookings = await this.dal.booking.findMany({ where, take: 100 });
```

### B. Rule violations — <owner/repo>#<n>
| rule | Level | Type | Found by | File : line | Issue | Solution |

### C. Docs alignment — <owner/repo>#<n>
| Notion page + URL | what the diff contradicts | what to update |

### D. CI — <owner/repo>#<n>
<job names, head SHA, pass/fail — or why you could not verify>

### E. Verdict
<one line>
````

Empty section → write `None`. Never pad a section to look thorough.
