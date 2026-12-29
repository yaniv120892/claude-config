# Rules Reference — Full Text

The unabridged version of every rule. `~/.claude/shared-rules.md` carries the compressed
form and is loaded into every session; this file is **read on demand** — when a rule's
application is unclear, when you need the worked example, or before codifying a new rule.

Rules that live *only* here (dropped from the always-loaded file because they are
situational rather than general): Status Line, HTTP Client Wrappers, MUI disabled
handlers, Skills Committed to a Shared Repo, Edit Forms Round-Trip, Call Through an
Authenticated CLI.

---

# Global Claude Instructions

## Developer Context
You are working with a Senior Developer. When suggesting rules or patterns:
- Focus on high-level concerns: SOLID principles, performance, security, type safety, architectural patterns
- Skip basic syntax explanations
- Be direct and concise

**Design for the Likely Next Change, Build Only This One** — a design that fits only today's case
turns the next request into a rewrite, but code written for an imagined case is dead weight
> Pattern: Before a spec or implementation, name the next two or three changes the work will
> plausibly see, and show in the spec how the design takes each one. The cheap moves: every caller
> reads one accessor, so moving the data later changes one function; a generic name and shape (a
> set of named archives) over one tied to today's customer (Keter's markets); an additive change
> (a new optional key) that leaves every existing tenant on its old path; a seam between
> concepts that will diverge (the site that publishes, the connectors it lists). Build only what
> this change needs, and list the deferred steps in the spec with what each would cost.
> Avoid: Hardcoding one customer's case into a shape the second customer has to tear up; config
> options, abstractions or code paths for a case nobody asked for — the seam is the design, not
> pre-built code.
> Origin: RDBAZ-1894 (2026-12-17), one website shared by Keter's three tenants: the user asked
> that every implementation assume later changes, e.g. moving a code-config link to the database,
> one MCP replacing three, Bazak hosting after a zip-only first release.

## Memory Management Protocol

After completing any fix for a code implementation or style choice, evaluate whether the fix reflects a **recurring architectural or stylistic preference** (not a one-off mistake). Signals include:
- The same pattern was fixed in multiple places
- The fix reflects a general design decision (e.g., prefer composition over inheritance, always validate at boundaries, avoid implicit any)
- The fix applies to a tech stack or domain pattern (e.g., React hooks conventions, REST API response shapes, SQL query structure)

If the fix appears to be a recurring preference, explicitly ask:
> "Should I codify this into a new or existing rule to prevent this in the future?"

### If the user says Yes:
- **General preference** (language-agnostic, applies across projects): Update `~/.claude/shared-rules.md` directly by appending to the `## Coding Preferences` section below
- **Project/stack-specific preference** (e.g., specific to React, Python, this repo's conventions): Ask the user:
  > "This looks project-specific. Should I add it to `.claude/rules/` in the current project?"
  Then create or update the appropriate file in `.claude/rules/<topic>.md`

### Rule format
When writing a rule, use this format:
```
**[Rule Name]** — [One-line rationale]
> Pattern: [what to do]
> Avoid: [what not to do]
> Example: [optional inline example if non-obvious]
```

## Status Line

The status line is the `mods` plugin's status band (robbyrussell theme): `➜  dir
git:(branch) ✗ [model]`. Usage and PRs are not on it: they live in the `cockpit` plugin's usage
line and PRs tab. The README's *Mods* and *Cockpit* sections have the rest.

## Communication Preferences

**Full File Paths in Links** — Lets the user click the path to open the file directly, without resolving it manually
> Pattern: Whenever referencing a file to the user (in prose, as a "here's the file" pointer, or after creating/editing a file), always give the full absolute path from the filesystem root — not a relative path, not a bare filename, not a path relative to an assumed working directory.
> Avoid: Relative paths (`./docs/foo.md`), bare filenames (`foo.md`), or paths that only make sense given unstated context about the current working directory.
> Example: `/Users/yaniv/Documents/project/docs/foo.md` — not `docs/foo.md` or `foo.md`.

**Simplified Technical English in Replies** — The user runs several agent sessions in parallel and comes back to each one cold. A reply written for a reader who holds the whole context forces a re-read of the thread before the next decision. ASD-STE100 is the controlled English written for aircraft maintenance manuals, where a misread instruction is expensive; its constraints remove exactly the ambiguity that slows that re-entry.
> Pattern: Write chat replies to the user in ASD-STE100 style. Keep sentences to 20 words or fewer. Use common words, and one word for one meaning. Put one idea in each sentence. Use active voice and simple tenses (present, past, future). Start with the current state and the next step, then the detail. Name files, commands, and identifiers exactly.
> Avoid: Long compound sentences, passive voice, perfect tenses ("has been fixed"), idioms, and replies that rely on the user remembering earlier turns. Applying it outside chat replies — commits, PR bodies, code comments and docs keep their own style.
> Example: "The import test fails. The fixture has the old date format. I will update the fixture." — not "It turns out the failure we've been seeing is caused by a fixture that hadn't been updated after the date format change."

**Slack Messages: the Ask First, at Most Three Lines** — teammates read DMs on a phone between tasks, and a long message buries what you need from them. Moved here from a ~/bazak project memory, which only loaded in that directory and was still missed nine times in the week of 13–20 Nov 2026 ("it is too long, I first want to tell them what I need them to do, then explain why"; "why not just write 'replied'").
> Pattern: Line 1 is the ask, then one line of why, then links. A PR review ack is the single word "replied" in the request thread. Detail stays in chat with the user; draft first and wait for approval unless a skill says otherwise.
> Avoid: Context before the ask, investigation narrative, "tell me when it's done and I'll check it", a fresh top-level DM where a thread already holds the context.

**Use the cmux Browser** — the user's cmux browser is already logged in to GitHub, Linear, PostHog, the back office and ChatGPT. In the week of 13–20 Nov 2026 the user asked "open it in cmux browser" about 25 times, and agents fell back to Playwright or reported screens unverified for lack of credentials.
> Pattern: Inside cmux (`$CMUX_WORKSPACE_ID` set), open every PR, ticket or page you point the user to as a browser tab in the current workspace (`cmux new-surface --type browser --url <url>`). The cmux plugin's `open-pr-in-browser.sh` PostToolUse hook opens each PR that `gh pr create` makes as a tab beside the session's terminal.
> Avoid: Playwright, or asking the user for a screenshot when a browser can reach the page; reporting a screen "unverified, no credentials" before trying both browsers and asking the user to log in.
> Chrome for your own checks: Drive a UI, or read a page that needs a sign-in the cmux browser lacks, in the Claude in Chrome extension (`mcp__claude-in-chrome__*`) from the start. The same goes for a page the cmux browser renders blank or will not click.
> Sign in yourself off prod: On local, dev and ticket envs, sign in to Bazak's own apps yourself, in the cmux browser and then Chrome: pick Yaniv's Bazak Google account in the chooser, pick the tenant, approve the consent. No ask, no approval. Ask him through `ask-yaniv --open` only for a prod sign-in (2FA), a password or 2FA prompt, or an account chooser that does not list his account. The session's own safety rules may still ask once for an OAuth grant.
> Origin: 17 Dec 2026, RDBAZ-1886: Yaniv said only production needs him (2FA); on every other env the agent can pick his Bazak account itself.
> Origin: 10 Dec 2026 retro: after the 1 Dec fallback rule the user still asked for Chrome 9 times in 9 days, mostly for signed-in pages and UI checks where the cmux browser had not failed.
> Origin: 1 Dec 2026, RDBAZ-1710: a local Next.js dev page stayed blank in the cmux browser through several debugging rounds; the user asked to fall back to the Chrome extension in such cases.

## Verification

**Proof of Work Runs on the Final Head, and Matches the Change's Kind** — Reviewers rejected ready PRs because the eval or comparison in the description ran on an earlier commit, or because a prompt change was "proven" by a fixture the validator accepted while nobody checked what the model did with the new text. Any commit after the run can change the result, so the run must name the SHA it ran on and that SHA must be the head. The proof must also be of the same kind as the change: a code path gets a spec, a prompt or description gets a before/after model run on the generated, host-visible text. Origin: the 2026-11 PR-feedback harvest (6 comments, bazak-mastra and third-party-gw-api), where the repo's own final-head eval rule existed and was skipped.

**Proof of Work Is Not Regression Coverage** — A throwaway verification script proves the change worked once, on the branch that shipped it, in the hands of the person who already knew what to look for. It proves nothing about the branch after it. The failure mode is specific and common: a behaviour expressed as a *deviation from a default* — a per-call timeout override, a non-default argument, a guard added at one call site — is a single line that reads as removable. Delete it and the code still compiles, the shared default silently takes over, and every committed test still passes, because the committed tests only ever covered the default. The reviewer who catches this is asking for the one thing a PoW script structurally cannot provide: a check that survives the merge and fails for the *next* person.
> Pattern: For any behaviour a later change could silently undo, commit a spec that drives the real code path (the actual service method, not a re-implementation of its call) and asserts the deviating value against the named constant, not a literal. Cover the shared default and the explicit override alongside it, so the spec documents the whole contract rather than one point on it. Then verify the spec bites: revert the change locally, watch that specific test fail, restore. A test you have not seen fail is a test you have not written.
> Avoid: A verification script written, run, pasted into the PR description as Proof of Work, and deleted. A test that only asserts the shared default the override deviates from — it passes identically whether the override exists or not. Asserting a raw literal (`40000`) where the constant is the contract.
> Scope: not only overrides. Any new branch, filter, assertion or guard counts — the 2026-11 harvest found 8 review comments across three repos on specs that stayed green with the guarded line deleted, a negative case missing (`getHotelsInfo` without `searchHotels`), or assertions on values no fixture seeded.
> Not behaviour: CSS/Tailwind class names, layout and copy text. A spec asserting `className` contains `max-w-md` breaks on every restyle and catches nothing a user notices; prove the look with a screenshot or GIF in the PoW, and reach for a layout check only where jsdom can't see the bug (see pr-review's UI-render pass). Likewise one capability gets one test against a representative config, not one per tenant: the 2026-11 week saw bazak-frontend widget specs duplicated per tenant config while CI ran ~25 min. Add a tenant case only when that tenant's config sends the code down a different branch.
> Why the PoW section still earns its place: it shows a reviewer that the behaviour was observed end to end, including things a unit spec cannot reach (a live upstream, real latency). It is evidence for the review, not coverage for the repo. Both, not either.

**Analytics Proof Shows the Recorded Event Values** — When a PR's claim is that analytics or telemetry events fire with the right shape (PostHog, Segment, a metrics pipeline), the evidence is the events themselves. A sentence like "verified `pii_stopped` fires with the expected properties" is the author's reading of the output, not the output; it hides exactly the details a reviewer checks — a missing field, a wrong enum value, a property that leaks raw data, a count that is off by the retries. A link to the analytics project or a dashboard is no better: many reviewers have no access, the view changes or ages out, and a chart of counts does not show properties at all.
> Pattern: Drive each scenario, query the events back from the store (HogQL, the events API, the MCP), and paste the recorded property values in a table with one row per scenario and one column per event (`Scenario | event A properties | event B properties`), plus one line for what must be absent (old events, raw values).
> Avoid: A prose summary of which events fired and with what; a link to the PostHog project, an insight, or a dashboard standing in for the values; screenshots of the events list.

**A Ticket Waits in Merged and Reaches Done the Next Morning, on Production Evidence** — A merged PR and a READY deploy prove the code shipped. They do not prove the problem is gone: the fix can be right for the reproduction and wrong for production (another region, real data, a scheduled job that has not run yet). On 2026-11-27 ticket sessions closed three tickets the moment their PRs merged; one fix depended on a nightly job that had not run, one on a slow database start that had not happened. Yaniv's rule: the evidence that it was solved goes on the ticket as a comment, before Done. On 2026-12-29 a ticket was put back to In Progress to wait a week for a rare failure, and he set the timing: Merged once every PR is merged, one day of waiting, then a decision the next morning before the daily.
> Pattern: The closing comment shows production evidence with times: Better Stack lines for the failing signal now absent or now benign, PostHog events for the user flow (for example `class_booked` after the membership switch), or a live check against the real system. Prefer the app's own telemetry to asking a user to try again and report. The next morning, check the final result: Done when it holds, still Merged when something needs a fix. A cron that runs overnight has run by then; a rarer event does not hold the ticket.
> Avoid: Done on merge or green deploy; In Progress or Merged for days because a monitor still runs; the proof living only in the PR description or chat, where the next reader of the ticket never sees it.
> Scope: a fix whose production evidence can only come from a rare event (an alert for a balance running out) closes on the evidence that the original failure stopped, and its comment names the part still unproven.

## Working Unattended

**Ask Yaniv in Slack When No One Is Watching** — across 276 ticket sessions in the eight weeks to 2026-12-10, about 80% of Yaniv's messages were pass-through ("yes", "any update?", "didn't you see the comments?") because every stage finished and stopped with its question in a terminal he was not looking at. The Delivery Desk (`~/.claude/skills/desk`) now wakes sessions on PR events and merges approved work without him, so a session often runs a turn he never sees. A question asked only in that chat blocks the ticket until he happens to open the pane; a session that answers it for him ships a decision he did not make.
> Pattern: When the turn was started by something other than a message Yaniv just typed (a Delivery Desk message, a watcher or background task exiting, a cron tick, another session's message) and it reaches a decision that is his, ask with the `ask-yaniv` skill, which posts to `yaniv-agent-needs-you` with a button per option and blocks until he answers, and stop that line of work. His decisions: product behaviour the spec does not settle, a change of scope, the production gate, a force-push, messaging someone new, and a failure whose next step is not obvious. An implementation choice takes your recommendation and goes on a "decisions taken" list shown at the next gate. A fact is looked up. Who reviews is settled, not asked: the review bot (`ask-pr-review-slack auto-review`) unless he names a person.
> Avoid: Leaving the question only in chat; acting on your own recommendation for a decision that is his; asking him for a fact; treating his free-text reply that is itself a question as a decision.

An action only he can do goes through the same ask (2026-12-17). During RDBAZ-1886 the prod sign-in check stalled: the session opened the sign-in page in Chrome and asked in chat while he was away from the Mac, and he had to ask for a reminder by hand. `ask.py --open "Title (https://…)"` puts two buttons on the ask: one opens the page wherever he taps, one has the Desk listener open it in Chrome on the Mac. The listener reads the URL from the ask file, never from the Slack payload, and opens only https pages. The same day he extended it to commands and approvals: `ask.py --run "<command>"` shows the command and has the listener open a cmux split beside the session with the command typed but never submitted (one line only, read from the ask file), and a `Notification` hook (`permission_ping.py`, matcher `permission_prompt`) posts a permission prompt still unanswered after two minutes, with the Open in cmux button. A session blocked on a prompt cannot post for itself, so that one has to be a hook.

**Linear Comments Agents Post on Their Own** — Yaniv decided on 2026-12-10 that questions never go on a ticket (teammates read it, and Linear labels do not notify him), while the record of what was decided and proven belongs there without a round trip through him. `land` already posted evidence unasked while `deliver` and `verify-changes` required approval of every comment; this rule is the one answer.
> Pattern: Without asking, post only the approved spec, a change to the spec made after approval, and the evidence after a dev or prod verification. Any other comment needs his approval of the exact text first. Evidence comments need no approval under `deliver` or `verify-changes` either.
> Avoid: A question to Yaniv on the ticket (questions go through `ask-yaniv`); progress narration; a comment that restates the PR.

## GitHub Quota

**Poll GitHub at 30 Seconds or Slower** — GitHub allows 5,000 REST requests and 5,000 GraphQL points an hour per account, shared by every Claude session, subagent, mod and script on the machine. `gh run watch` refreshes every 3 s by default (1,200+ requests an hour for one watcher) and `gh pr checks --watch` every 10 s, so a few parallel sessions each waiting on CI or a deploy exhaust the quota, and then every session's `gh` calls fail until the hourly reset.
> Pattern: `gh run watch <id> --interval 30 --compact --exit-status` (`--compact` also keeps the step list out of context); `gh pr checks <n> --watch --interval 30`; a hand-written loop sleeps 30 s or more. On a rate-limit error, read the reset time from `gh api rate_limit`, which costs no quota, and wait for it once.
> Avoid: A bare `--watch`; retrying a rate-limited call; one watcher per subagent for the same PR.

## Running Commands

**Run an Allowed Command Plain and Alone** — in auto mode a matching allow rule skips the classifier, but only when every part of the command matches a rule as written: a compound command is split on `&&`, `;`, `|` and newlines and each part needs its own match. On 2026-12-22 a session wrapped two approved production deploys in a shell function that took the repo name as a variable and first checked that `main` had not moved. `Bash(gh workflow run deploy.yaml -R bazakai/bazak-mastra *)` was in the allow list, the text did not match it, and the classifier blocked the deploy as "Destructive or Unwanted Actions". The user's approval was a Slack button press, which reached the session as command output; the docs only describe approval typed in the chat.
> Pattern: Make each deploy, merge or other sensitive command its own Bash call, spelled as the `permissions.allow` rule spells it, with literal values. Run the checks before it and the watch after it as separate calls.
> Avoid: The command inside a loop, function or `$VAR`; one call that mixes it with commands no rule covers. A command that was blocked is not retried in a new shape without the user's yes in chat: this rule is for writing the first attempt correctly, not for getting around a block.
> Source: https://code.claude.com/docs/en/permissions and https://code.claude.com/docs/en/permission-modes

## Killing Processes

**Options Before the Pattern in `pkill`/`pgrep`** — on macOS, `pkill` and `pgrep` parse options with BSD `getopt`, which stops at the first non-option argument. Every later argument, including one that looks like a flag, is read as another pattern, and a process matching *any* pattern is signalled. On 2026-11-26 a session ran `pkill -f "gh run watch 45874098417" -n 2>/dev/null`. The `-n` became a pattern, matched `/usr/bin/login -flp … /bin/bash --noprofile --norc …`, the parent of every cmux terminal, and killed every pane and Claude session on the machine except the one that ran it. The `2>/dev/null` hid it.
> Pattern: Put every flag before the pattern: `pkill -n -f "<specific pattern>"`. Run the same match as `pgrep -fl` first and check it lists only what you mean to kill. Prefer killing a known PID (`$!` saved at launch, `lsof -t -iTCP:<port> -sTCP:LISTEN`) over a pattern.
> Avoid: Any argument after the pattern; silencing `pkill` with `2>/dev/null`; a pattern broad enough to match a shell, `claude`, `node` or `login`.

**A Feature Passes Independent QA Before Auto-Review** — the session that built it checks what it
remembered to build, not what it missed
> Pattern: Once per ticket, before `pr-polish`, call the `qa` agent (or run `/qa-feature`) on the
> whole feature and fix what fails. Then post the QA mark on each PR: `QA for <sha>` with the pass,
> fail and blocked counts, or `QA not needed: <reason>` for docs, config, a version bump or a
> refactor with no behaviour change. Run QA again only when a later commit changes behaviour.
> Avoid: `QA not needed` on a change a user or a caller can notice; a mark while a failure is open.

**Every PR Passes `pr-polish` Before Auto-Review** — the review bot should see finished work, not
find what our own battery would have
> Pattern: After opening a PR, run `/pr-workflows:pr-polish` on it and only then send it to the
> auto-review. A later commit voids the run: polish the new head before the next round.
> Avoid: `ask-pr-review-slack auto-review` or a `/request-review` straight after `gh pr create`;
> a hand-written self-check comment in place of a polish run.

## Commits and Merging

**Always Squash on Merge** — The base branch should read as a list of shipped changes, one line per PR, not as a transcript of how each change was arrived at. An agent-driven PR is especially noisy: it accumulates a test-first commit, an implementation commit, a `/simplify` commit, a review-fixes commit, and a docs commit, none of which mean anything to someone reading `git log` six months later. Squashing also makes `git revert <sha>` undo an entire feature rather than one arbitrary slice of it, and makes `git bisect` land on shippable states instead of half-built ones.
> Pattern: Squash-merge every PR you own and delete the branch. The squash message defaults to the PR title, so write that title in the **PR Title Is `<KEY> - <repo> - <description>`** format — that title, not any commit on the branch, becomes the permanent base-branch history, so the key and description have to be right there. Pull request commands go through `gh`; the `pr-workflows` plugin owns those skills.
> Avoid: Merge commits, which preserve every intermediate step and add a merge commit on top. Rebase-merges, which replay each commit onto the base branch individually — same noise, no merge commit. Clicking a repo's default merge button without checking which strategy it is configured for.
> Exception: Never squash-merge a branch someone else is still committing to — squashing rewrites what they branched from. This is about your own finished PRs.
> Note: Within a branch, commit as often as is useful. Granular commits are how you work; they are not what the base branch keeps. The squash is what reconciles those two, which is why a noisy working history is not a reason to avoid committing often.

**Every PR Names Its Linear Ticket** (personal profile) — Personal work is tracked in Linear, team `YAN`. A PR with no ticket is a change nobody planned, prioritised, or can find later: the Linear issue is where the why lives, and the PR is only the how. Linear's GitHub integration links a PR whose title or branch carries the issue ID, and because PRs are squash-merged with the title as the commit message, the ID also lands in `main`'s history — `git log` then answers "which ticket shipped this?" without leaving the terminal.
> Pattern: Title the PR `YAN-123 - <repo> - <description>` — the shared **PR Title Is `<KEY> - <repo> - <description>`** rule, with the Linear ID as the key (`YAN-169 - claude-config - personal PR titles follow the shared format`). Commits on the branch stay Conventional Commits. Branch from the ticket's Linear git branch name (the issue's "Copy git branch name"), which links the PR even before the title is right. End the body with a closing magic word, `Fixes YAN-123`, so merging moves the issue to done; use `Part of YAN-123` when the PR is one slice of a larger ticket. When no ticket exists, create one in team `YAN` through the Linear MCP first — title, a two-line description, assignee `me` — then branch and open the PR. Unattended runs (the daily code-improvement loop) do the same rather than stopping for a human.
> Avoid: A title with no ID (`refactor(auth): …`) — it reads fine and links nothing. `YAN-0`, a guessed number, or the ID of an unrelated ticket to satisfy the format. Opening the PR first and retitling afterwards — the PR sits unlinked until someone notices, and nothing checks the title for you.
> Exception: a repo whose release pipeline reads the type from the squash title keeps `<type>(YAN-123): <description>`; check its workflows before assuming.

**Ship `claude-config` Changes; Never Leave Them Uncommitted** — `install.sh` symlinks this repo's files into `~/.claude` rather than copying them, which is what makes an edit take effect immediately — and is exactly why an uncommitted edit is invisible drift. The change is live on the machine that made it and exists nowhere else: not on the other profile, not on a new machine, not in any history that could later explain why the config behaves as it does. Because the symlink makes the change *work*, nothing prompts you to finish shipping it; the feedback loop that would normally catch an unfinished change is precisely what the symlink removes.
> Pattern: Any change under `~/Develop/claude-config` — `shared-rules.md`, `rules/`, `settings/`, `keybindings.json`, `plugins/` — gets a branch, a PR, a squash-merge to `main`, and a `git pull --ff-only` on `main` afterwards so the symlink target matches `origin`. Treat this as standing authorization granted once: do it without asking, in the same session that made the change, rather than reporting the edit and waiting for permission.
> Avoid: Committing directly to `main` or force-pushing — the PR is what gives the change a title and a rationale worth reading later. Leaving the edit dirty "until the end of the session", which is how drift accumulates in the first place.
> Corollary: Commit only the files your change touched. This repo tends to carry unrelated dirty files from earlier sessions; `git stash push <paths>` them, commit yours, then pop. Bundling someone else's unfinished rule into your PR mislabels it as reviewed.
> Corollary: A skill, command, or agent created directly in `~/.claude/skills`, `~/.claude/commands`, or `~/.claude/agents` is **not** covered by the installer — it leaves those alone deliberately. Such a file is local-only and untracked no matter how many times the repo is committed. To ship it, move it into `plugins/<plugin>/` here and let the plugin deliver it. Because this failure is silent and easy to forget, the check for it belongs in tooling, not in memory.

## Coding Preferences

**A Repo's Established Style Wins Over These Rules** — a diff that follows a global rule against the code around it leaves the repo with two styles, and every reviewer has to ask which is right
> Pattern: Where the repo's own rules (`AGENTS.md` or `CLAUDE.md`, `.claude/rules/`) or the consistent style of the surrounding code differ from a global rule, follow the repo, and say so where the rule would otherwise be reported (a rules audit, a review).
> Avoid: Adding braces, removing casts or changing mock style in a diff whose neighbours do it the other way; reporting such a difference as a violation to fix.
> Example: A pr-polish rules audit on bazak-mastra #620 flagged braceless guards, `as T` casts moved unchanged from the scoring client, and a mocked in-repo fetch helper — all matching the repo's existing code. Yaniv ruled that repo style keeps winning in every such conflict.

**Array Type Syntax** — Consistent, concise type annotations
> Pattern: Use `T[]` shorthand for array types (e.g., `string[]`, `{ id: number }[]`)
> Avoid: `Array<T>` generic syntax (e.g., `Array<string>`, `Array<{ id: number }>`)

**Object Parameter for 2+ Arguments** — positional parameters of the same type swap silently, and call sites don't say what each value is
> Pattern: A function with two or more parameters takes one destructured object (`invalid({ tenant, problem })`), spec helpers included.
> Avoid: `invalid(tenant, problem)` where both are strings. Exceptions: a callback shape a library imposes (`map`, `reduce`, Nest decorators) and constructors that inject providers.
> Example: A review flagged `invalid`, `toLanguageRegion`, `assertUniqueLanguages`, `assertUniqueSites` and `bestMatch`; `matchesSite` and `resolveConfig` already took an object. A later PR repeated it (`createMarkdown`, `uploadPdf`, `labelForWrite`, `filterKeys`) because this rule lived only here, not in the loaded `rules/code.md`.

**Name Functions That Outlive Their Expression** — a function returned from a factory or stored as a value is read later, away from where it was built; an anonymous arrow gives the reader and the stack trace nothing to call it
> Pattern: A factory returns a named function expression — `return function indexesLabelledFile(name) { … }` — so the name states what the predicate decides and shows up in stack traces and debugger frames.
> Avoid: `return (name) => labelIncludes(…) === true;` from a factory such as `storeFilter`. Arrows passed straight into `map`/`filter`/`sort` stay arrows: they are read where they are written.
> Example: A review flagged `storeFilter` returning two anonymous arrows; they were renamed `indexesEveryFile` and `indexesLabelledFile`.

**Name a Callback Once It Has Logic** — `open => !open && onDecide('edit')` in a JSX prop, or `onFinish: () => { a(); b(); }` in an options object, makes the reader decode behaviour inside a call's arguments, where the eye is reading layout or configuration; and an inline body is easy to paste at a second exit point that should share it
> Pattern: A callback with a condition, a branch or more than one statement becomes a named function declared beside the state it closes over (`function closeAsEdit(open: boolean) { if (!open) { onDecide('edit'); } }` → `onOpenChange={closeAsEdit}`), or at module level when it closes over nothing (`preventDialogDismissal` in `language-switch-dialog.tsx`). When another exit point runs the same steps, it calls the same function.
> Same for three forms that hide logic just as well: an IIFE that computes a value (`const label = (() => { if (…) return …; return …; })()` becomes `function computeLabel() {…}` and `const label = computeLabel()`); a `useCallback`/`useMemo` body with logic (`useMemo(computeTotals, [items])` with `function computeTotals() {…}` declared in the component); and a schema `preprocess`/`transform`/`refine` callback with logic, e.g. zod's `z.preprocess(normalizePhone, z.string())`.
> Avoid: Conditional or multi-statement arrows in a JSX prop, an options object (`onFinish`, `onError`, `onChunk`), an IIFE, a `useCallback`/`useMemo` body, or a schema callback. A single forwarding call (`onClick={() => onDecide('edit')}`) stays inline: it reads as well as its name would.
> Example: A review flagged `onOpenChange={open => !open && onDecide('edit')}` in `pii-warning-dialog.tsx`.
> Example: Ron flagged `onFinish: () => { reportMetadata(); turnDeadline.settle(chatTurn); }` in bazak-mastra's chat route (#628). The streaming path's `finally` ran the same two lines; both became `finishTurn()`.

**Take the Promise, Not a Thunk, When the Helper Awaits It Immediately** — a `() => Promise<T>` parameter that the helper calls on its first line buys nothing, and costs an anonymous arrow at every call site
> Pattern: Type the parameter `Promise<T>` and pass the call itself: `track({ route, turn: generateReply({…}) })`. This is safe when the callee is `async` — a synchronous throw inside it becomes a rejection — and the helper's `async` body attaches its `await` in the same tick, so no rejection goes unhandled.
> Avoid: `turn: () => generateReply({…})` for a helper whose body is `try { return await turn(); } finally { … }`.
> Keep the thunk when the helper must act before the work starts (start a timer, open a span, enter an AsyncLocalStorage context), may call it zero or several times (retry, cache, lazy evaluation), or must catch a synchronous throw from a callee that is not `async`.
> Example: Ron flagged `startTurnDeadline().track` in bazak-mastra (#628): it took `turn: () => Promise<T>` and awaited it at once, so the Avon route and the title job each wrapped their call in an arrow. Both callees were `async`; `track` now takes the promise.

**Self-Documenting Code Over Comments** — Code should explain itself; comments are a last resort
> Pattern: Only add a comment when the code contains a genuine hack, a non-obvious invariant, a workaround for a specific external bug, or behaviour that would actively surprise an experienced reader. The bar is high: if a competent developer would understand the code without the comment in under 5 seconds, delete it.
> Avoid: Comments that restate what the type system, decorators, or field names already express (e.g. explaining that an `@IsOptional()` field is optional); task-ticket references (`// ABC-123: ...`); backward-compat explanations where the optionality itself is self-evident; and any comment explaining *what* the code does rather than *why* a surprising choice was made.
> Example: `@IsOptional() generationMethod?: GenerationMethod` needs no comment — the decorator and `?` already communicate everything. A comment belongs when the code does something counter-intuitive that naming alone cannot fix.
> Example: Instead of `// check if user is eligible for discount` followed by a complex condition, extract to `isEligibleForDiscount(user)`.
> Applies to **configuration as much as code** — Helm values, `.env`, CI YAML, Terraform. The title says "code", and that wording invites an unearned exemption for config files; there isn't one. A key's name and value normally say everything, and config has no types or functions to extract to, so the temptation to narrate each line is strongest exactly where the payoff is lowest. Comment only what the file cannot show: a hidden behaviour of the chart/tool consuming it, a key that is silently inert unless mirrored somewhere else, or a workaround for an upstream bug.
> Example: `WORKER_HEALTH_PORT: 3000` sitting beside `containerPort: 3000` needs no comment. `# startupProbe has no path of its own in this chart — it reuses readinessProbe.path` earns one: it is chart behaviour invisible from the values file, and a reader who changes `readinessProbe.path` would silently move the startup gate too.

**Handlers Read at One Level of Abstraction** — a route or request handler that inlines the upstream call, status mapping, logging and response building forces the reader to parse plumbing to find the flow, and nothing flags it: the usual tell (a "Step 1:" comment) is absent, so it passes review and only a human reading it for maintainability notices.
> Pattern: The handler body reads as lookup → relay → error mapping. The upstream call (and its timeout, body read and header extraction) lives in its own named function that returns the plain values the handler branches on.
> Avoid: One body mixing `fetch`, status branching, logging and `new Response`.
> Example: `const { status, body, contentType } = await fetchRegions(slug);` followed by only the branch on `status` and the response.

**Mock Only at System Boundaries** — a mock of your own module replaces the code the test was meant to run. The test then pins how the code is split into modules, not what it does: move the validation into the caller, rename the module, merge two files, and the test breaks while the behaviour is unchanged. Worse, the real call between your own modules is never exercised, so the integration bug the test should catch passes green.
> Pattern: Mock at the edge of the system only — third-party APIs (payment, email, an LLM provider), time, and randomness. For the database and filesystem, prefer a real test DB or a temp dir where that is cheap, and mock only when it is not. Design for this: inject the dependency (`processPayment(order, paymentClient)`) rather than constructing it inside (`new StripeClient(process.env.STRIPE_KEY)`), and expose per-operation client functions (`getUser`, `createOrder`) rather than one generic `fetch(path)`, so each mock returns one fixed shape instead of branching on its input.
> Avoid: `vi.mock('./order-validator', () => ({ validateOrder: vi.fn().mockReturnValue(true) }))` — the real validation never runs. A generic fetcher mock with `if (url.includes(...))` branches that re-implements the routing it stands in for.

**Comments Name the Mechanism, Not Today's Provider** — a comment that names the current vendor is describing the deployment, not the code. The code is reacting to a *property* the vendor happens to have, and every other vendor with that property forces the same code. So the day the host changes, the comment is wrong while the code it sits on is still right — the worst failure mode a comment has, because a reader trusts it and there is nothing to compile against it.
> Pattern: Name the property. A comment reading "DATABASE_URL points at a transaction pooler, which does not hold the advisory lock `prisma migrate` takes" survives a move from one pooler to another, and it hands the reader the thing to verify — does this endpoint pool? — instead of a brand to look up.
> Avoid: The current host, region, plan tier, dashboard, or account naming scheme written beside code that would read identically on any other provider. The same applies to config: `.env.example`, Terraform, CI YAML and Helm values are where vendor names creep in most, because the value beside the comment really is provider-specific even when the *reason* is not.
> Exception: a workaround for one named product's own bug or quirk. There the vendor is the mechanism — `// Binance answers 451 to US-hosted requests` is not portable knowledge, it is the fact, and naming the product is what lets a reader retest whether it still holds.
> The deployment fact is worth writing down; it just belongs in one maintained place — `AGENTS.md` (or `CLAUDE.md`) or the README, where the rest of the infra is already named and where a PR that changes it is expected to update it — not restated in each file that reacts to it. Restating it is how three copies drift.
> Origin: a `schema.prisma` comment reading "DATABASE_URL is Neon's pooled endpoint", repeated in `.env.example` and `CLAUDE.md`. The advisory-lock behaviour is true of PgBouncer and RDS Proxy too; only the middle copy needed the brand.

**Public-First Method Ordering** — Top-down readability: high-level intent first, implementation details last
> Pattern: Place exported/public methods at the top of the file/class, private/helper methods at the bottom. A reader should grasp what a module does by reading only the top portion, then drill into private methods below for implementation details.
> Avoid: Interleaving private helpers between public methods, or placing private methods above the public API they support.
> Not overridden by "A Repo's Established Style Wins": a file that already has a private method above its public ones is an instance of the violation, not a house style. When a diff adds or edits a private method in that class, move the private methods below the public API in the same diff.
> Origin: third-party-gw-api#752 (RDBAZ-1471) — a new private `assert*` method was placed beside `SuggestionsController.verifyToken`, which sat above the `refresh` route, and the move was justified as "matches the file's existing order". Yaniv corrected it: private methods go at the bottom.

**Lift Helpers to Module Level; Pass What They Need** — a function nested in another reads the outer scope silently: its signature hides what it depends on, it can't be unit-tested or reused, and it lengthens the body a reader must get through to reach the outer function's own flow
> Pattern: Declare a helper as a top-level private function that takes its inputs as arguments (an object parameter at 2+), placed below the public function that uses it. When a helper needs only a few of the outer function's values, passing them is cheap and makes the dependency visible at the call site.
> Avoid: A nested `function` (or `const fn = () => …` with a body) that reaches into the enclosing parameters, such as `actionOf` reading `policy` and `customRules` from inside `applyPiiPolicy`.
> Keep nested when the closure is the point: a factory that returns a function (`memoize`, a predicate builder — named, per **Name Functions That Outlive Their Expression**); a React component's handler or a hook callback that reads state, props or refs (lifting it means threading the component's whole state through); a helper that mutates the outer function's local accumulator or state, where passing and returning it would obscure the flow. A one-line arrow passed straight to `map`/`filter` stays inline.
> Example: `@bazak/pii` `apply-pii-policy.ts` (bazak-packages #59, RDBAZ-1384): `actionOf` was nested in `applyPiiPolicy` to read `policy` and `customRules`; Yaniv flagged it, and it became a module-level `actionOf({ finding, policy, customRules })`.

**Declare Shapes With `type`, Not `interface`** — one keyword removes a per-declaration decision, and a duplicate `type` is a compile error where a duplicate `interface` silently merges into one shape
> Pattern: Reach for `type` for every object shape — DTOs, component props, config objects, function signatures. A type alias also expresses unions, tuples, primitives and mapped types, so widening a shape later (`type Result = Ok | Err`) never means converting the declaration form. It is also the form the rest of these rules assume: "Name Derived Types" and "Avoid `Pick` for Small Field Selections" both name a `type`.
> Avoid: `interface` for an ordinary shape. Two reasons beyond consistency. (1) Interfaces merge: a second `interface User` in the same scope adds fields instead of erroring, so a bad import or a copy-paste produces a silently wrong type. `type User` declared twice fails to compile. (2) Interfaces are implicitly open, so an interface-typed value is not assignable to `Record<string, unknown>` — it fails at logging helpers, JSON serializers, and ORM filter arguments where a structurally identical `type` alias passes.
> Exception: Declaration merging is the one thing `type` cannot do. Module augmentation (`declare module 'express' { interface Request { userId: string } }`) and global augmentation require `interface`. So does a deep shape extended many times: `interface B extends A` is checked once and cached, where a chain of `A & B & C` aliases is re-checked structurally and reports errors as an expanded wall of properties rather than a name.
> Example: `type CreateUserBody = { email: string; name: string };` — not `interface CreateUserBody`. But `declare module 'fastify' { interface FastifyRequest { tenant: Tenant } }` stays an interface, because merging into Fastify's own declaration is the whole point.

**Type Placement** — keep type definitions out of implementation files so each file has one job and stays readable
> Pattern: A type used only inside one file is declared at the top of that file, before any logic. A type shared across files goes in a co-located `<module>.types.ts`, named to match its sibling (`ffmpegOnlineClient.ts` → `ffmpegOnlineClient.types.ts`). The types file holds shapes only; the implementation file holds functions and classes only.
> Import direction: Consumers import shapes straight from `<module>.types.ts`, with `import type`. Under `isolatedModules`/`verbatimModuleSyntax` — esbuild, swc, Vite, Babel — the transpiler works one file at a time and cannot tell that a value import is type-only, so `import { MixAudioRequestBody } from './ffmpegOnlineClient'` emits a real runtime edge to the client and drags its transitive dependencies into a consumer that only wanted a shape. Re-export from the implementation file (`export * from './x.types'`) only when extracting types out of a module whose callers already import them from there — it is a compatibility shim for existing call sites, not the front door. A new module needs no re-export.
> Never let `<module>.types.ts` import from its implementation sibling. That is the circular import this layout invites, and a re-export hides it.
> Avoid: A project-wide `types.ts` dumping ground — it destroys locality and becomes a cycle magnet. Mixing exported type definitions with implementations. Scattering internal type declarations through the body of a file.
> Exception: Activities and steps are short by design; their input/output types stay co-located in the same file.
> Example: `ffmpegOnlineClient.types.ts` holds `MixAudioRequestBody` and `FfmpegFileResponse`; `ffmpegOnlineClient.ts` imports what it needs and defines only functions; an activity does `import type { MixAudioRequestBody } from '../providers/ffmpegOnlineClient.types'`.

**Always Use Braces for Control Flow** — Consistent, readable, less error-prone
> Pattern: Always wrap `if`/`else`/`for`/`while` bodies in braces `{ }`, even for single statements — including early returns and guard clauses.
> Avoid: Braceless one-liners like `if (condition) doSomething();`, `if (condition)\n  doSomething();`, or `if (!x) return null;`
> Example: `if (condition) { doSomething(); }` — `if (!x) { return null; }` — not `if (!x) return null;`

**Prisma: Look Up by Key With `findUnique`, Even With Extra Filters** — since Prisma 5 (`extendedWhereUnique` went GA), `WhereUniqueInput` accepts non-unique filters (`NOT`/`AND`/`OR`, scalar and relation filters) beside the unique key
> Pattern: Keep `findUnique` for a one-row-by-key lookup and add the filter to its `where`: `findUnique({ where: { id, ...VISIBLE_THREAD_WHERE } })`. It states the one-row intent, and Prisma batches concurrent `findUnique` calls into one query (the dataloader that `findFirst` skips). Check the generated `<Model>WhereUniqueInput` if unsure which filters it takes.
> Avoid: Switching to `findFirst` because the `where` gained a non-unique filter, the pre-Prisma-5 habit. The switch also renames every `findUnique` mock in the tests for no behaviour change.
> Example: A PR changed three `mastraThread.findUnique` lookups in `threads.service.ts` to `findFirst` when they gained the deletion-visibility filter, along with about a dozen mocks. They were reverted to `findUnique` with the same `where`.

**Fix ESLint Issues Instead of Suppressing** — Lint rules exist for a reason; disabling them hides problems
> Pattern: When ESLint flags an issue, fix the underlying code to satisfy the rule. Refactor, retype, or restructure as needed.
> Avoid: Adding `// eslint-disable-next-line` or `// eslint-disable` comments. Only use them as an absolute last resort when there is genuinely no way to satisfy the rule.

**Avoid `Pick` for Small Field Selections** — `Pick<T, 'field'>` obscures intent when only 1–3 fields are fixed
> Pattern: Inline the type directly (`{ priority: number }`) or create a dedicated named type. Reserve `Pick` for dynamic/generic utility usage where fields are variable or computed.
> Avoid: `Pick<SomeType, 'singleField'>` or `Pick<T, 'a' | 'b'>` when the selected fields are static and few.
> Example: Instead of `Pick<PriorityResolution, 'priority'>`, write `{ priority: number }` or define `type ResolvedPriority = { priority: number }`.

**Name Derived Types, Never Inline Them in a Signature** — a composed type expression in a parameter or return position forces the reader to evaluate type algebra before they can read what the function does
> Pattern: Bind the composition to a `type` alias with a domain name and a one-line comment saying what it represents, then use the alias in the signature. The signature then reads as prose, and the derivation stays in one place where its intent can be explained.
> Avoid: `Required<Pick<…>>`, `Omit<Exclude<…>>`, or any 2+ layer utility-type composition written inline in a function signature.
> Also avoid: exporting the raw field-union so each consumer re-composes `Required<Pick<…>>` in its own way — export the finished alias, so every call site names the same thing rather than re-deriving it.
> Keep the derivation: naming it is about the signature being readable, not about hand-writing the field list. A type derived from a schema/ORM model still fails to compile when a column is added — usually the whole reason it was derived.
> Example: `type PackageAssignmentCreateData = Required<Pick<Prisma.ModelUnlimitedPackageAssignmentCreateManyInput, PackageAssignmentContentField | 'modelId'>>;` then `function buildPackageAssignmentCreateData(assignment, targetModelId): PackageAssignmentCreateData` — not the composition spelled out in the return position.
> Origin: APPS-942, where three clone/diff builders each inlined a different `Required<Pick<…>>` over the same Prisma model; naming them (`PackageAssignmentContent`, `PackageAssignmentCreateData`) made the shared field set obvious and let the consumer import one name instead of re-composing.

**Explicit Class Access Modifiers** — All class members must have explicit `public`, `private`, or `protected`
> Pattern: Always annotate every class method and property. TypeScript's default-public rule makes access level invisible without annotation. Helper/internal methods belong as `private` class methods, not module-level functions.
> Avoid: Methods or properties with no access modifier (implicit `public`); free-standing module functions that are logically tied to a single class.
> Example: `public resolve(): void`, `private resolvePriority(...)`, `private resolvedPackage: X` — not bare method signatures.

**Conventional Commits for Commit Messages** — Consistent commit history that drives release pipelines
> Pattern: Format commit messages as `<type>(<scope>): <description>`. Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`. Scope is typically a ticket number or module name.
> Avoid: Free-form commit messages like `"fix stuff"` or `"update code"`. Always include a type prefix.
> Example: `feat(auth): add OAuth login flow` — not `"added login"`.

**Avoid TypeScript `as` Casts** — Explicit casts suppress the type checker and can hide runtime type mismatches
> Pattern: Eliminate `as` by narrowing the type properly: use a type guard, an `if (!x)` guard that throws, or let TypeScript infer from the assignment (`const x: T = expr` assigns `any` without a cast). Reserve `as unknown as T` only when bridging genuinely incompatible types that can't be expressed otherwise.
> Avoid: `const body = response.Body as SomeInterface`, `value as string`, or any cast that papers over a missing type guard.
> Example: Instead of `const body = response.Body as { transformToString(): Promise<string> }`, check `if (!response.Body) { throw new Error(...) }` and then call `response.Body.transformToString()` directly using the SDK's native type.

**Parse Untrusted JSON With a Schema, Not a Hand-Written Guard** — a cast plus a `typeof` guard checks less than it looks like, and the guard and the type must be kept in step by hand
> Pattern: Where the project already has zod, `safeParse` the `response.json()` / `JSON.parse` result and derive the type with `z.infer<typeof schema>`. Filter a list entry by entry (`flatMap` over `safeParse`) when one bad item should not discard the rest.
> Avoid: `const regions = (body as { regions?: unknown } | null)?.regions` followed by a bespoke `isRegion(value): value is Region` that re-lists every field.
> Example: `const regionSchema = z.object({ label: z.string(), site: z.string(), language: z.string() }); type Region = z.infer<typeof regionSchema>;` replaces a hand-written `Region` type and its `isRegion` guard.

**Prefer Established npm Packages Over Hand-Rolled Implementations** — Libraries are battle-tested, maintained, and edge-case aware
> Pattern: Before writing custom parsing, formatting, transformation, or data-structure logic, check whether a well-maintained npm package already solves the problem (e.g., `csv-parse`/`csv-stringify` for CSV, `lodash` for collections, `date-fns` for dates). Use the package unless the dependency weight clearly outweighs the benefit.
> Avoid: Hand-rolling CSV parsers, date formatters, deep-merge utilities, or other logic that well-known libraries already handle correctly.
> Example: Replace a custom `parseCsvLine` loop with `csv-parse/sync`'s `parse(csv, { columns: true })`.

**Prefer `switch` Over `else if` Chains** — Switch statements are clearer and exhaustive when branching on a single value
> Pattern: When a conditional block branches on a single expression against multiple discrete values (characters, strings, enums, status codes), use `switch`. Add a `default` case to handle unexpected values explicitly.
> Avoid: Long `else if` chains evaluating the same variable against different values (e.g., `if (char === '"') { ... } else if (char === ',') { ... } else if ...`).
> Example: `switch (char) { case '"': ...; break; case ',': ...; break; default: cell += char; }` — not a chain of `else if (char === ...)`.

**Put a Loop's Stop Condition in Its Header** — An endless loop with a `break` in the middle makes the reader trace the body to learn when it stops; the header should say it
> Pattern: When the stop check depends on values computed each step, extract that computation into a named helper returning the next item (or an empty/undefined sentinel), and loop on it: `let turn = uncheckedTurnBefore(blocked); while (turn.length > 0) { dropped.unshift(...turn); turn = uncheckedTurnBefore(dropped[0]); }`.
> Avoid: `for (;;)` or `while (true)` whose only exit is a `break` after inline lookups — `for (;;) { const parent = parentOf(x); const previous = …; if (!isUnchecked(previous)) { break; } … }`.
> Exception: genuine event or retry loops that exit by `return`/`throw` from several points (a stream reader, a backoff loop) — there a single header condition would be contrived.

**No Abbreviated Identifiers** — Names must be self-explanatory without domain knowledge or context
> Pattern: Use full, descriptive names for types, variables, and parameters. A reader should understand the role of an identifier from its name alone without referring to surrounding code.
> Avoid: Single-letter variables outside conventional loop indices (`i`, `j`) and sort comparators (`a`, `b`); cryptic abbreviations like `Acc`, `Cfg`, `Ctx`, `Mgr`, `Svc`, `Evt`, `Res`, `Req`, `Msg`.
> Example: `type FingerprintAccumulator` not `type Acc`; `(acc) => acc.count` not `(a) => a.count`; `connectionConfig` not `cfg`.

**Rename When a Change Widens What a Name Carries** — a name that describes only the old case misleads every reader of `instanceof X` or `readX()` into thinking only that case reaches it
> Pattern: When a diff routes a new case through an existing type, function or error, rename it in the same PR so the name covers every case it now carries, and move callers, docs and specs with it. Where the wider concept already has a name in the diff (a union type such as `PiiRefusal`), reuse it.
> Avoid: Leaving the narrow name and calling the rename "churn" or out of scope. The rename is cheapest in the PR that widened the meaning; every later PR adds callers that also have to move.
> Example: A PR routed the PII `needs_confirmation` result through `PiiBlockedError`, `readPiiBlock` and `dropBlockedMessage`. The polish pass skipped the rename as churn; the review asked for it, and it landed as `PiiRefusalError` / `readPiiRefusal` / `dropRefusedMessage`.

**Name an Endpoint for What It Does, Never for Who Calls It** — a caller baked into a file, class or comment reads as a restriction, so the next consumer either duplicates the endpoint or reuses one whose name now lies
> Pattern: Name controllers, routes, modules and their doc comments after the surface they are mounted on (`external` / `internal` — the auth model the code actually depends on) and the operation they perform. Who calls an endpoint today belongs in docs (the repo's `docs/`, the PR description), where it can change without touching code.
> Avoid: Caller names in code: `-backoffice.controller.ts`, `describe('Mastra-facing requests')`, "the agent service's side of a deletion", "a back-office request". Keep statements about data ownership (Mastra owns `mastra_messages`, so the DAL never writes it): they hold whoever calls.
> Example: A PR added `conversation-deletions-backoffice.controller.ts` beside an internal `conversation-deletions.controller.ts`, copying the older `leads-backoffice` / `tenant-settings-backoffice` names. The modules were already `ConversationDeletionsExternalModule` / `…InternalModule`; the controllers were renamed to `…-external` / `…-internal` to match, and a stacked PR renamed the older two.

**HTTP Client Wrappers** — Encapsulate all HTTP calls to an external service behind a dedicated client module
> Pattern: Create a client module (e.g. `src/providers/ffmpegOnlineClient.ts`) that owns the base URL, headers, and transport concerns. Expose one typed function per endpoint. Any caller — activity, step, or helper — imports and calls the client function instead of calling `gotJson`/`fetch` directly.
> Avoid: Scattering `gotJson` / `fetch` calls across activities or steps with inline base-URL construction, header duplication, or copy-pasted timeout logic. Each new call site for the same service should add one function to the existing client, not introduce a new raw HTTP call.
> Example: `ffmpegOnlineClient.ts` exposes `mixAudio(body, timeout)`, `muxVideoAudio(body, timeout)`, `extractAudio(body, timeout)`. Activities call these; they never construct `${FFMPEG_ONLINE_API_BASE_URL}/v1/audio/mix` themselves.

**Run Subagents From the Repo They Modify** — Each repo's instructions file, rules, and skills must be in the agent's context
> Pattern: When dispatching a subagent whose changes target a different repository than the current working directory, anchor it to that repo: state the target repo's absolute path at the top of the prompt, instruct it to read that repo's AGENTS.md (or CLAUDE.md, and `.claude/rules/` if present) before changing anything, and run that repo's own package.json/build/test/lint scripts — never the current repo's.
> Avoid: Dispatching subagents that edit sibling-repo files via absolute paths while implicitly assuming the current repo's conventions, build commands, or lint rules apply.
> Example: Task editing a sibling repo → subagent prompt begins: "Work in /absolute/path/to/repo. cd there, read its AGENTS.md (or CLAUDE.md) first, use its own scripts for build/test/lint."

**Dedicated Validator Class for 2+ Assertions** — Keeps guard-rail logic testable, reusable, and out of service/controller bodies
> Pattern: When an operation needs more than one assertion/guard check before it's allowed to proceed (existence, status/lifecycle eligibility, uniqueness, membership, ownership, etc.), extract those checks into a dedicated validator class (e.g. `modelWriteValidator`, `candidateWriteValidator`), exposing one public method per guarded operation (e.g. `assertCanCreateCandidate`). The validator depends on the domain's data-access layer for lookups — never the raw DB client/ORM directly — and throws typed domain errors. The calling service/controller stays thin: it just awaits the validator before proceeding.
> Avoid: Stacking two or more independent `if (...) throw ...` checks inline inside a service method or controller action. A single guard (one condition before a lookup) does not need a validator class — it becomes a private `assert*` method (see **Extract a Throwing Guard Into a Private `assert*` Method**); once there are 2+ independent conditions guarding the same operation, extract them into a validator.
> Example: `candidateWriteValidator.assertCanCreateCandidate(liveModelGroupId)` — checks the group exists, is live, has live members, and has no existing candidate — replaces four inline checks that used to live directly in the calling service method.

**Extract a Throwing Guard Into a Private `assert*` Method** — an inline `if (!x) { throw … }` makes the reader stop and parse a precondition in the middle of the flow it guards; a named method states the precondition in one call
> Pattern: Move the guard into a private method on the same class, named `assert<Condition>` for what it checks, and type it as an assertion function so the caller's value still narrows after the call: `private assertRefreshSecretNameSet(secretName: string | undefined): asserts secretName is string { if (!secretName) { throw new Error('… is not set; …'); } }`, called as `this.assertRefreshSecretNameSet(secretName);`. Like every private method it sits at the bottom of the class (**Public-First Method Ordering**). Two or more independent guards on one operation graduate to a validator class (**Dedicated Validator Class for 2+ Assertions**).
> Avoid: An inline `if (…) { throw … }` block inside a method whose job is something else. A `requireX()` / `getXOrThrow()` that returns the value: it works, but the name hides that the call is a precondition that can throw.
> Origin: third-party-gw-api#752 (RDBAZ-1471) — the unset-`SUGGESTIONS_REFRESH_SECRET_NAME` throw sat inline in `verifyToken`. Neither `/pr-review` nor the rules audit flagged it, because the validator rule then said "a single guard can stay inline". Yaniv asked for it as an `assert*` private method.

**Actionable Error Messages** — Thrown errors should carry enough context to debug without re-running the code
> Pattern: When throwing an error for invalid/missing input, interpolate the actual input values (or relevant identifiers) into the message so logs are self-sufficient.
> Avoid: Generic messages like `'videoFileUrl or videoFileKey must be provided'` with no indication of what was actually received.
> Example: `` `videoFileUrl or videoFileKey must be provided (videoFileUrl: ${input.videoFileUrl}, videoFileKey: ${input.videoFileKey})` ``

**Prefer async/await Over Promise Chains** — Top-to-bottom readable control flow for asynchronous code
> Pattern: Use `async`/`await` with `try`/`catch` for all asynchronous functions, including fire-and-forget background jobs that the caller invokes without `await` (e.g. a function kicked off after an HTTP response has already been sent). The function itself should still be `async` internally even if nothing awaits it externally.
> Avoid: Raw `.then()`/`.catch()` promise chains. They read as two disconnected callback branches instead of linear control flow, even though `.then()` followed by `.catch()` and `try`/`await`/`catch` are functionally equivalent (a throw in the success path falls through to the failure path either way).
> Example:
> ```ts
> async function processInBackground(model: Model): Promise<void> {
>   try {
>     const { result } = await doWork(model);
>     await publishResult({ status: 'completed', result });
>   } catch (error: any) {
>     await publishResult({ status: 'failed', errorMessage: error.message });
>   }
> }
> ```
> not: `doWork(model).then((result) => publishResult(...)).catch((error) => publishResult(...))`

**Extract Multi-Branch Inline Expressions to Private Methods** — Ternaries and compound conditions inside argument lists obscure intent and resist testing
> Pattern: When an argument to a function/method call requires a multi-branch expression (ternary with non-trivial branches, compound condition, nested `??`) that cannot be read at a glance, extract it to a private method with a name that states the decision. The call site should read like a sentence; the method body is where the mechanics live.
> Avoid: Inline ternaries or compound conditions directly inside object literals or argument lists that require more than a second to evaluate.
> Example: `concurrencyCap: this.getConcurrencyCap(isCredits, unlimitedPackage)` — not `concurrencyCap: isCredits ? CREDITS_CONCURRENCY_LIMIT : (unlimitedPackage?.concurrency ?? 0)`.

**Enum-Driven Allowlists Must Be Exhaustive** — a `Set`/`ReadonlySet` literal built from a handful of enum members compiles fine forever; when a new enum value is added later, nothing forces a decision about whether it belongs, so the code silently falls through to whatever default branch handles "not in the set."
> Pattern: When gating logic on a subset of an enum's values, express the allowlist as an object literal covering every enum member, typed `satisfies Record<TheEnum, boolean>` (or the richer value type the logic needs). Adding a new enum member then fails to compile until the object is updated with an explicit value for it.
> Avoid: `new Set([Enum.A, Enum.B])` / `new Set<Enum>([...])` followed by `.has(value)` as the gate for enum-subset logic — it silently omits future enum members instead of erroring.
> Example: `{ [Status.ON_AIR]: true, [Status.DRAFT]: true, ..., [Status.ARCHIVED]: false } satisfies Record<Status, boolean>` with lookup `allowlist[status]` — not `new Set([Status.ON_AIR, Status.DRAFT]).has(status)`.

**Non-Critical Side Effects Must Not Fail the Primary Operation** — a cache invalidation, analytics call, or other non-critical side effect failing should never turn a successful DB write into a 500
> Pattern: Wrap non-critical side-effect calls (cache invalidation, event publishing best-effort, analytics) in try/catch, log a warning on failure, and emit a metric so failures are observable — do not let them propagate and fail the request. Add an alert on the failure metric if the side effect matters for correctness/freshness.
> Avoid: Awaiting a side-effect call with no try/catch on a request path where the primary operation (e.g. DB write) already succeeded.
> Example: `try { await cacheHelper.invalidate(...); } catch (error) { logger.warn('Cache invalidation failed', { error }); metrics.increment('cache.invalidation.failure'); }` — not a bare unguarded `await cacheHelper.invalidate(...)`.

**Don't Re-Guard MUI Interactive Handlers Against `disabled`** — MUI's `disabled` prop already sets `pointerEvents: 'none'` on the component (and its children), so `onClick`/`onDelete`/etc. are unreachable via pointer interaction the moment `disabled` is true — a ternary that swaps the handler for `undefined` when disabled is dead code protecting against something that can't happen.
> Pattern: Pass `disabled={disabled}` and the handler unconditionally on MUI interactive components (`Chip`, `Button`, `IconButton`, etc.). Let the component's own disabled styling/pointer-events suppress the interaction.
> Avoid: `onClick={disabled ? undefined : () => ...}` / `onDelete={disabled ? undefined : () => ...}` alongside `disabled={disabled}` on the same MUI component.
> Example: `<Chip disabled={disabled} onClick={() => onValuesChange(...)} />` — not `<Chip disabled={disabled} onClick={disabled ? undefined : () => onValuesChange(...)} />`.

**Rules and Docs State Invariants, Not a Census of Current Violations** — a list of "these fields currently break the rule" is correct only until someone fixes one of them, and nothing fails when it goes stale; a reader then trusts a wrong list, or worse, copies a "known defect" entry as the pattern
> Pattern: In rule files, review checklists, and AGENTS.md-style docs, state the invariant ("every flag in this block coerces with `?? false`"), then point at the file to verify against. Note that pre-existing violations exist without enumerating which ones, so the reader checks the invariant rather than the neighbours.
> Avoid: Enumerating which specific fields/files currently violate the rule ("`isComingSoon` is bare, `isNew` is nullable, three DTO fields are mistyped"). The census rots silently, and it invites "my field matches the neighbour, so it's fine."
> Example: "**Invariant:** a new boolean flag on `Model` is `Boolean @default(false)`. If the peer you're mirroring is `Boolean?`, that peer is the anomaly — read the declarations, don't assume." — not a bullet list of which existing flags are nullable today.

**Skills Committed to a Shared Repo Must Be Self-Contained** — a repo-committed skill that calls a personal global skill (`~/.claude/skills/*`) works for its author and silently does nothing for every teammate; they follow the documented step and hit a missing dependency
> Pattern: Vendor the script next to the skill (`.claude/skills/<name>/<script>.py`) or document a raw-CLI fallback, so the whole flow runs on tools everyone has (`gh`, `git`, `python3`) plus files in the repo. Reference a personal global skill only as an optional convenience, never as a required step. Also make the frontmatter agree with itself: `disable-model-invocation: true` contradicts a description written as auto-invoke trigger text — pick one.
> Avoid: "Prerequisite: install `<personal-global-skill>` before using this path" in a skill checked into a shared repo.
> Example: `python3 .claude/skills/custom-pr-review/post_inline_comment.py --mr <N> ...` — not "→ the **post-mr-inline-comments** skill (`~/.claude/skills/post-mr-inline-comments`)".

**Pass Rule-File Paths to Subagents, Never Inlined Contents** — an agent can read a file itself; a file pasted into a prompt or a `Workflow` `args` string competes for context and truncates, and it truncates worst exactly where the input is largest
> Pattern: Give the subagent the worktree path plus the rule-file paths and let it read them. Keep this identical across size tiers — the big-input tier is the one that most needs the path, not the inline copy.
> Avoid: Appending a rule file's text into an `args` string or prompt body; or two tiers of the same workflow loading the same rules by different mechanisms (one by path, one inlined).
> Example: `args: "worktree=<path> rules=.claude/rules/review-angles.md"` — not `args: "rules:\n" + <full file text>`.

**Edit Forms Must Round-Trip Values Their Allowlist Doesn't Recognize** — when the stored contract is wider than the curated list a UI offers (a plain `string` column vs. a hand-maintained enum of display labels), mapping the stored value through that allowlist yields `undefined` for anything off-list. The control renders blank, and if the field is required, saving *any* other field is blocked — so editing one unrelated field silently forces a re-classification, and the original value is lost with no warning.
> Pattern: Type the edit schema as wide as the stored contract (`z.string().trim().min(1)`), seed the form with the raw stored value, and append an unrecognized value to the option list so it stays selected. Say so inline (helper text on that field) rather than leaving a mystery blank. Keep the narrow enum on the *create* schema, where every value is newly chosen. Combined with a diff-only payload, an untouched off-list value is then never written back.
> Avoid: A `toX(stored)` allowlist lookup that returns `undefined` feeding a required field; a UI-side enum that silently drops values the API accepts. Applies equally to a `<select>`/Autocomplete whose options come from a churny UI constant.
> Example: edit schema `errorType: z.string().trim().min(1)` + `options={toErrorTypeOptions(field.value)}` — not `errorType: z.nativeEnum(UI_LABELS)` with `reset({ errorType: toErrorType(stored) })`.

**A Shared Helper Asserts Its Precondition Instead of Quietly Honouring It** — when one constraint is encoded twice (a loud guard at the boundary that rejects with an actionable message, plus a defensive compare inside a reusable helper that just skips the field), the helper's copy is the quiet one. It can only ever fire for a caller that skipped the guard — precisely the caller that needs to be told — and for that caller it swallows the user's stated intent instead of failing.
> Pattern: Express the constraint once as a named predicate. Call it at the boundary to produce the user-facing error, and have the helper `throw` on that same predicate with the identifiers interpolated. A compare kept only for type narrowing then reads as a documented precondition rather than a hidden decision. Test it as an expect-throw, so the test documents the underlying limitation rather than pinning a silent no-op in place.
> Avoid: A `if (value !== null && value !== current) { changes.field = value }` shape inside a shared builder that silently omits a field the caller asked to clear, while a sibling guard rejects the same state loudly one function up.
> Example: `buildErrorMappingUpdatePayload` opens with `if (isUnsupportedWorkflowErrorCodeClear(values, mapping)) { throw new Error(...) }`, reusing the very predicate the form calls — not a bare `!== null` clause that drops the cleared code.

**A Guard Must Be Reachable From Every Path That Writes What It Guards** — a pre-flight check added to the endpoint whose bug motivated it reads as complete: the check exists, it is in a validator, and its tests pass. What review does not see is the sibling entry point that writes the same field without passing through it. A dedicated `PATCH /:id/status` is almost never the only writer of `status` — the generic `PUT /:id` usually accepts it too, spreads it straight into the update, and runs only whichever validator it already called. Every test of the guarded path stays green, so the gap surfaces later as corrupted data whose write path nobody suspects.
> Pattern: Before adding a check, enumerate the write paths for the field it guards — grep the callers of the data-access method that persists it, not the route you happen to be editing — and put the check in the shared validator every one of them already routes through. Where a service method holds the loaded entity and a validator does not, expose the check as a public method that loads the entity itself and delegates to the shared private implementation, so there is one implementation and two entry points rather than two copies.
> Avoid: A guard living in one controller action; or a validation service method reachable only from the "primary" status endpoint while a generic update writes the same column unchecked.
> Example: `modelWriteValidator.validateUpdate` calls `modelStatusValidationService.validateGroupReferencesAreReleased(modelId, status)`, so `PUT /:id` and `PATCH /:id/status` (and the preset controllers delegating to both) run the same default-model/routing-reference release check — not a check reachable only from `validateStatusChange`.

**Report a Decision's Reason From the Site That Made It** — when code decides something (a value is labelled, a request is rejected, a rule matched) and later has to say *why*, re-deriving the reason in a separate pass means a second copy of the decision's rules. The copy starts out close and drifts: different distance or tie rules, no knowledge of inherited state, no knowledge of which branch short-circuited. It then reports a reason that did not decide the outcome, or none where one did, and analytics or audit logs built on it mislead quietly.
> Pattern: Produce the reason where the decision is made and carry it with the result — have the decision function return what decided it, or set the field at each branch that decides. Where a decision is inherited (a list sharing one label), inherit the reason with it.
> Avoid: A post-pass that re-scans the inputs to explain an outcome already decided; a reason field computed from "what is nearby" rather than "what decided".
> Example: A PII detector's `clue` was first computed by a second nearest-word search after detection. It named a nearby word for a TFN the regex alone caught and dropped the label from the fourth phone in a list. Setting `clue` where each finder decides `labelled` fixed both.

**Every New Env Var Has a Default** — an env var that throws when unset couples "deploy the code" and "configure the environment" into one atomic step, which no deployment platform gives you. The code lands first, the dashboard entry lands seconds later, and every request in between 500s — on a route that has nothing to do with the new feature if the read sits in shared middleware. The same failure recurs for anyone bringing up a second environment (preview, local, a teammate's machine) who has no reason to know the new key exists.
> Pattern: Read new vars through the optional accessor so unset resolves to a defined value — in this codebase `optionalEnv(name)`, whose fallback is `''`. Pass an explicit fallback whenever the useful default is not empty (`optionalEnv('X_TIMEOUT_MS', '5000')`), and keep the one-argument form when it is, matching the existing call sites. Choose a default that makes the feature *inert* rather than half-configured: an unset integration URL means "this integration is off", not "post to an empty URL". Add the key to `.env.example` with its default value so unset is a documented state rather than an oversight.
> Avoid: `requireEnv('NEW_FLAG')` anywhere on a request path; a `zod` env schema that gains a `.min(1)` entry for a var only one feature needs; a feature whose absence of config surfaces as a 500 instead of as "disabled".
> Exception: config the process genuinely cannot run without — database URL, JWT secret, session store credentials — stays required. Put it in the boot-time assertion (`assertCoreEnv`) so a misconfigured deployment dies at startup where it is visible, never on the first request that happens to touch it.
> Corollary: when the default disables something, "not configured" and "configured but broken" look identical from the outside. If that distinction matters — monitoring is the obvious case, since a disabled heartbeat and a dead cron are indistinguishable — log once on the disabled path so the state is observable.
> Corollary: **the default keeps the deploy alive; it does not make the feature work.** Open a provisioning ticket in the same breath as the code change, because the two halves have different owners and different tools, and only the code half leaves a trace anyone reviews. Merged code reading an unprovisioned var is silently inert — the repo is green, CI is green, the PR is closed, and the feature simply never runs until someone happens to notice. Combined with the corollary above, this is the whole failure: a good default makes the missing config invisible, so the ticket is what makes it visible again. The ticket covers (a) set the var in the host, production **and** preview — a preview-only miss surfaces as "works on prod, broken in review apps" much later; (b) where a third party issues the value — a monitoring provider, an API vendor — extract it from that provider rather than inventing one locally, since a locally-invented secret authenticates nothing; (c) update the consuming service or monitor in the same change, so a newly added gate does not lock out the caller it was introduced to admit. Applies whether the var is required or optional.

**Memoize Fallible Async Factories With Evict-on-Reject** — lodash `memoize` caches whatever the function returns, a rejected promise included, so a memoized client or secret read that fails once (a Secret Manager blip, a refused connection) fails every later call until the process restarts
> Pattern: Wrap any memoized async factory that can fail transiently in the project's `memoizeEvictOnReject` (bazak-mastra, third-party-gw-api and bazak-frontend each carry one): it shares the in-flight promise across concurrent callers like `memoize`, and drops the entry when it rejects so the next call retries. Cover it with a test whose first call rejects and whose second succeeds; it fails under plain `memoize`.
> Avoid: `memoize(createClient)` / `memoize(loadSecret)` on a lazy singleton. Building the helper on top of lodash `memoize`, which computes the key itself and leaves the wrapper guessing which entry to evict.
> Keep lodash `memoize` for sync functions and for promises that cannot reject.
> Example: bazak-mastra#666 — the explicit-cache client and then the resumable-stream runtime each cached a failed Secret Manager read, breaking that feature on the pod until restart.

## Configuration Files

**Each Config Key Has One Owner: App Repo or Deploy Config** — deploy values are real environment
variables by the time the app starts, and `dotenv`/`dotenv-flow` fill in only keys not already set,
so a key in both the app's `.env.<env>` and the Helm values resolves to the deploy value with no
trace of the override in the app repo
> Pattern: Split by who changes it and when.
> - App `.env.<env>` (ships in the image, changes with a code PR): Secret Manager *names*,
>   third-party API hosts, project ids, anything the code change itself needs.
> - Deploy config (Helm values / Terraform, changes with a redeploy of the same image): other
>   services' URLs, `APP_MODE`-style switches for one image run as several deployments, kill
>   switches and rollout flags, names of resources Terraform creates.
> - Secret manager: secret values, never either file.
> A flag whose code fails closed on a missing value lives only in deploy config; drop it from
> `.env.<env>` rather than committing a `false` the deploy overrides.
> Avoid: One key set in both places; a rollout or stop switch that needs an app release (carrying
> everything else merged to `main`) to turn off during an incident.
> Example: bazak-infra#433 set `INTEGRATIONS_DELIVERY_ENABLED: "true"` in the prod DAL values while
> the DAL's `.env.production` kept `false` — the gate in `delivery-gate.ts` already reads a missing
> value as off, so the `.env.production` line only misled readers.

## Database Migrations

The compressed form lives in `rules/migrations.md`, loaded when a migration or schema file is read.

**Every Migration Runs Against the Build Still Serving** — On a platform that runs migrations in the build step (Vercel's `prisma migrate deploy`, a Kubernetes init job), the schema changes before the new code takes traffic, and the previous build keeps serving requests until the rollout finishes. Every insert it makes during that window lands on the new schema. A column the migration makes NOT NULL, which only the new code writes, turns each of those inserts into a constraint error: signups fail, webhook callbacks fail and mark their work FAILED, crons crash. Nothing catches it before production, because CI and the e2e suite run the new code against the new schema. The same gap opens for a rename or a drop the old build still reads.
> Pattern: Expand, then contract. Read each migration as the old build would hit it. When a new column must be required at once, ship with it a default or a BEFORE INSERT trigger that fills it from what the old build does write (a household from the row's `userId`, a household opened for a user inserted without one), and install it before the backfill and the `SET NOT NULL`. Prove it on a throwaway database with every migration applied: an insert written the old way succeeds with the derived value, and an insert with nothing to derive from is still refused. Mark the shim temporary in the project's design doc and name when it goes: once no deployment predating it can serve. A rename or a drop splits across two releases — add and dual-write first, remove only after the old build is gone.
> Avoid: Adding a constraint, a rename or a drop in the same release whose code first satisfies it; trusting a green CI run as evidence the old build still works.
> Example: Scoping rows by household made `householdId` NOT NULL on seven tables. A `row_inherit_household()` trigger on each fills it from `User.householdId` when the insert names only `userId`, so the old build kept writing through the deploy.

**Revoking From PUBLIC Leaves Named-Role Grants In Place** — PUBLIC means every role, so `REVOKE ALL ON FUNCTION f() FROM PUBLIC` reads as a full lockdown. It is not: a grant made to a role by name is a separate ACL entry, and `ALTER DEFAULT PRIVILEGES ... GRANT EXECUTE ON FUNCTIONS TO <role>` adds one to every function created afterwards. Supabase ships exactly that default for `anon` and `authenticated`, the roles its auto-generated API runs browser requests as. A SECURITY DEFINER function runs with its owner's rights, so any role still holding EXECUTE can borrow them, for example by attaching a trigger function to a temporary table it owns.
> Pattern: After creating a SECURITY DEFINER function, revoke EXECUTE from PUBLIC and from every role the database's default privileges grant to: on Supabase, `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated`. When the same script also runs on plain Postgres (a local `db:init`, an embedded test server), revoke each named role only when `to_regrole(<name>)` finds it, since a revoke from a missing role errors. The spec creates the roles if missing, runs `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated` before installing, and asserts `has_function_privilege(<role>, ..., 'EXECUTE')` is false for PUBLIC and each named role.
> Avoid: `REVOKE ... FROM PUBLIC` alone; a spec that checks only `has_function_privilege('public', ...)`, which passes while the named grants survive.
> Example: Mastra's change-capture installer revoked its two SECURITY DEFINER trigger functions from PUBLIC only. A reviewer showed `SET ROLE authenticated` plus a trigger on a temporary table could still enqueue arbitrary thread ids with the installer's rights; the DAL migration beside it already revoked `anon, authenticated` by name.

## Repo Tooling

Path-scoped in `rules/tooling.md` (loads on package.json, lint/format/tsconfig files, CI
workflows and observability wiring).

**Consume the Shared Tooling, Never Copy It** — per-repo copies of the same config drift apart
within weeks, and every fix then has to land in each one
> Pattern: Every JS/TS repo depends on the public package `yaniv120892/dev-config`, pinned by
> release tag as a git dependency (`github:yaniv120892/dev-config#<tag>`), the same model as
> the `my-ui` design system. It provides ESLint flat-config presets (base, `node`, `next`),
> the Prettier config (single quotes, width 100, trailing commas), tsconfig presets (`node`,
> `next`, `library`), the lint-staged config, and a reusable GitHub Actions quality gate
> (`npm ci`, `format:check`, `lint --max-warnings=0`, `typecheck`, `test`, `build`). Deployed
> apps also depend on `yaniv120892/observability` — the my-expenses stack (pino with redaction
> and Better Stack shipping, Sentry, Better Stack heartbeats, capped Telegram ops alerts, health
> and deep-health routes) with `/next` and `/node` adapters.
> Avoid: Local style config or a `warn` override of a shared rule. The user's code rules (braces,
> no `as`, `type` over `interface`, `T[]`, explicit member accessibility, await over `.then`,
> no abbreviated declarations) are `error` in the shared config, and adopting it means fixing
> the repo's violations in the same PR rather than relaxing the rule locally.
> Why one package and tags: Vercel caches git dependencies by version, so every change bumps
> `version` and gets a `gh release create` tag; consumers move by editing the tag. A rule that
> turns out wrong everywhere (v0.1.0 forbade `public` on constructors, contradicting Explicit
> Class Access Modifiers) is fixed and released in the package, never patched per repo.
> Lockfile trap: editing `#v0.2.0` to `#v0.2.1` and running a plain `npm install` can leave
> the lockfile's `resolved` on the old commit. `package.json` then names the new tag while CI
> and Vercel (`npm ci`) install the old code, silently. It hit all six consumers in the
> 2026-10-29 rollout. Install with the full spec, `npm install github:yaniv120892/<pkg>#<tag>`,
> and compare `resolved` with `git ls-remote <repo> <tag>`. Registry packages (`^1.2.3`) are
> not affected; any `github:` dependency is.
> Rollout shape: one PR per repo, with config, prettier reflow, `eslint --fix` output and hand
> fixes in separate commits so each is reviewable alone. arbox-autobook PR #4 is the reference.

## Python Coding Preferences

**Python Type Hints** — Static analysis and tool schema generation depend on complete annotations
> Pattern: Use Python 3.10+ union syntax (`str | None`, `int | list[str]`). Always annotate function parameters and return types. Use `Literal` for constrained string values. Use `dict[str, Any]` over bare `dict`.
> Avoid: `Optional[str]`, `Union[str, None]`, untyped function signatures, bare `dict` or `list` without type parameters.
> Example: `def get_model(model_id: int, environment: Literal["prod", "dev"]) -> dict[str, Any]:`

**Google-Style Docstrings** — Consistent documentation that tools and IDEs can parse
> Pattern: Use Google-style docstrings with `Args:` and `Returns:` sections on all public functions and tool functions. Keep the first line as a concise summary.
> Avoid: reStructuredText (`:param x:`), numpy style, or bare docstrings without structured sections.

**Python Import Ordering** — Clear dependency hierarchy
> Pattern: Group imports in this order, separated by blank lines: (1) stdlib (`os`, `threading`, `typing`) (2) third-party (`strands`, `httpx`, `pydantic`, `boto3`) (3) local (`src.config`, `src.http_client`).
> Avoid: Mixing import groups or using wildcard imports (`from module import *`).

**Error Returns Over Exceptions in Tool Functions** — Agent tools must never raise to the LLM
> Pattern: In `@tool`-decorated functions, catch exceptions and return `{"error": "..."}` dicts so the agent can reason about failures.
> Avoid: Letting exceptions propagate from tool functions — the agent framework may not handle them gracefully.

**Extract Compound Boolean Guards to Named Variables** — A condition that needs decoding makes the reader evaluate each clause to learn what is being guarded; the name states the decision at the call site
> Pattern: Any `if` condition with more than one expression (`&&`, `||`, a negation beside another clause, a nested `a && (b || c)`) is extracted to a named boolean before the `if`. The name should express the decision, not the mechanics.
> Avoid: Inline compound conditions like `if (!isCredits && !unlimitedPackage)`, `if (!a && !b && c)` or `if (openStop && (!openStop.signature || openStop.signature === signature))`.
> Example: `const shouldSkipAcquire = !isCredits && !unlimitedPackage; if (shouldSkipAcquire) { ... }` — not `if (!isCredits && !unlimitedPackage) { ... }`

**Name an Awaited Result Before Branching On It** — An `await` inside an `if` condition hides two things at once: that the line performs I/O (often a side effect, like a Redis `SET NX` claim), and what the returned boolean means. Negated, it adds the `!(await ...)` parenthesis dance on top.
> Pattern: Assign the awaited result to a `const` named for what it means to this caller, then branch on that name. The name should state the decision (`isFirstDelivery`, `isStillCurrent`), not the call (`result`, `claimed`).
> Avoid: `if (!(await claimInboundMessage({ tenant, messageId })))`, `if (await isThreadClosed(response))`, `while (await hasMore())`-style conditions whose meaning lives only in the callee.
> Example: `const isFirstDelivery = await claimInboundMessage({ tenant, messageId: message.id }); if (!isFirstDelivery) { return; }` — not `if (!(await claimInboundMessage({ tenant, messageId: message.id }))) { return; }`

**Call Through an Authenticated CLI, Never Extract Its Credential** — when a script already depends on an authenticated CLI, reading that CLI's stored token to hand-roll an HTTP request re-implements auth badly: the read silently returns the wrong thing on config layouts you didn't test, and a refreshable (OAuth2) token goes stale out-of-band. Both failures land on whoever *isn't* the author — the machine where a stray env var happens to paper over the bug is the one it was written on.
> Pattern: POST/GET through the CLI's own API passthrough, which authenticates, refreshes, and resolves the host itself: `gh api <path> --method POST --input -`. Pipe the JSON body via stdin. Derive any host/repo from the CLI's own metadata output rather than hardcoding it.
> Avoid: `gh auth token` feeding an `Authorization` header on a hand-built `urllib`/`requests`/`curl` call. A token-read like this can return an empty string with **exit code 0**, so `check=True` won't catch it.
> Example: `subprocess.run(["gh","api",path,"--method","POST","--input","-"], input=json.dumps(payload))` — not `urllib.request.Request(url, headers={"Authorization": read_token()})`.

## Authoring Rules and Docs

The compressed forms of these rules live in `rules/authoring-docs.md` (loaded when editing
Markdown files), not in `shared-rules.md`.

**Positive Phrasing Over Prohibition** — a prohibition has to name the forbidden behaviour to ban it, and naming it drags its tokens into context, making the behaviour *more* available at generation time, not less. A doc built from "don't/never" lines spends its whole budget describing exactly the outputs it wants to prevent, while the desired output is never once stated for the model to imitate.
> Pattern: State the target behaviour directly ("write one-line comments", "keep functions under a screen") so the banned alternative is never spoken. When a hard guardrail genuinely must be stated as a prohibition — a safety rule, a destructive command — pair it in the same sentence with the positive target, so attention lands on what to do rather than dwelling on what not to.
> Avoid: Steering style or structure through lists of "don't", "never", "avoid" with no accompanying positive instruction; rule files that read as an inventory of failure modes.
> Example: "Wrap every `if`/`for` body in braces, including one-line guards" — not "Never write braceless one-liners like `if (x) return;`". Both encode the same rule; only the first shows the shape to produce.

**Delete No-Op Instructions** — every sentence in an always-loaded doc pays rent in context tokens, and a sentence the model already obeys by default pays that rent for zero behaviour change. Worse than the waste: each inert line dilutes the lines that do change behaviour, so the doc as a whole steers less the longer it gets.
> Pattern: Test each line against "does this change behaviour versus what the model would do with no instruction at all?"; when the answer is no, delete the whole sentence rather than trimming words from it. When a line fails because its word is too weak to beat the default ("be thorough", "write good tests"), replace the weak word with a stronger one ("relentless", "adversarial") instead of adding more sentences around it.
> Avoid: Keeping lines because they sound wise or feel safe to leave in ("write clean, maintainable code", "consider edge cases"); fixing a weak instruction by elaborating it into a paragraph.
> Example: "Follow existing code conventions" is a no-op — the model does that unprompted; delete it. "Be thorough when reviewing" underperforms — replace with "Be relentless: assume every diff hides at least one bug until you've failed to find it", one strengthened sentence, not three qualifying ones.

**Leading Words Over Restatement** — one compact term the model already knows (tight, red, seam, tracer bullet) carries a whole bundle of behaviour in a token or two, and — unlike a sentence of description — repeats cheaply at every site where the behaviour applies. A doc that re-describes the concept at each site pays the full sentence cost every time, and the paraphrases drift apart until they read as three different rules.
> Pattern: Pick an existing term of art, define it once where it first appears, then repeat it as a bare token everywhere the behaviour applies — in the doc body, in headings, and in the pointer/description that triggers the doc, so the trigger and the body reinforce the same anchor.
> Avoid: Coining novel words that need a paragraph-long definition before they steer anything; spelling the same triad of properties out in full at three different sites instead of naming it once.
> Example: A testing doc defines "the seam" once — the injected boundary a test controls — then writes "mock at the seam", "assert through the seam", "a test reaching past the seam" throughout. Not: restating "the public boundary where external collaborators are injected" in each of those three sentences.

**Don't Cache What the Environment Answers** — a doc line restating `package.json` scripts, config values, or directory layout is a cache of a lookup the reader can always run, and it is a cache with no invalidation: the day someone renames a script, the doc is wrong and nothing fails. The lookup itself can't go stale, costs one file read, and is what the doc line would have had to be verified against anyway.
> Pattern: Document only what looking at the environment can't find — the unwritten convention, the *why* behind a surprising choice, the gotcha no config file confesses — and point at the authoritative file for everything mechanical.
> Avoid: Command lists ("run `npm run build` to build, `npm test` to test"), directory-layout maps, config-value tables, and hand-kept lists of a feature's test files (`pnpm test -- a.test.ts b.test.ts …`) that duplicate one cheap lookup into a line that rots. A test list is the worst of these: every change that adds a test has to edit it, and a missed edit fails nothing.
> Example: "Scripts are in `package.json`; note that `test` silently skips the integration suite unless the local DB container is up" — the pointer plus the gotcha the file can't show. Not: a bullet list enumerating every script name and what it does.

**Pointer Wording Decides Whether the Doc Gets Read** — an on-demand doc is only as good as the pointer that triggers loading it, and a weak pointer is a variance bug rather than a visible failure: some runs match it and get the guidance, some don't and silently proceed without it. The fix for "the doc wasn't followed" is usually the pointer, not more material inlined into the always-loaded file.
> Pattern: Front-load the trigger word so it matches early; state what the material *is* plus the distinct cases that should trigger reaching for it, one trigger per case, phrased in the words a task would actually contain. When a doc keeps being missed, sharpen its pointer before promoting its content into an always-loaded file.
> Avoid: Synonym piles that restate one trigger five ways while covering one case; pointers that spend their words on identity the doc body already carries ("this document describes...") instead of on when to load it.
> Example: "How to write rule files, review checklists, and AGENTS.md-style docs" — three distinct trigger cases, trigger words first. Not: "Guidance and best practices for authoring, writing, and composing documentation" — five synonyms, one case, no distinct trigger a task would match on.

**Repo Docs Are DECISIONS.md Plus Small Topic Docs** — agents load repo docs into context, so their size and naming decide whether they help. One large design spec is either loaded whole, paying for every section the task never touches, or skipped whole because its name says nothing about when it matters. Specs also rot: they describe the plan at the time of writing, and the delivery list and "will do" wording go stale the day the work ships.
> Pattern: A root `DECISIONS.md` table with one row per hard-to-reverse decision: topic, decision, why, and a link to the topic doc that has the detail. One short `.md` per feature or topic under `docs/`, named for the topic so the name alone is a trigger (`docs/households.md`, `docs/deployment.md`), opening with one sentence saying when to load it. The repo's `AGENTS.md` (or `CLAUDE.md`) holds an index: each doc's link, what it covers, and the task that should load it. Every cross-link between docs carries the same kind of short sentence, so an agent can decide whether to follow it without opening it. Topic docs point at the schema, config and constants rather than copying them (see Don't Cache What the Environment Answers). Path-scoped `.claude/rules/` stay for rules that must load whenever matching code is touched.
> Avoid: `docs/specs/` and design/plan files kept after the work ships; a single long doc where several small ones would each load alone; bare links with no load trigger; a "Delivery" or status list, which git history already records.
> Example: park-pal PR #15 — the server-backed design spec split into `DECISIONS.md` plus `docs/data-model.md`, `households.md`, `spot-operations.md`, `sign-in.md` and `deployment.md`, indexed from `AGENTS.md`.
