# Proof of Work

This goes in the PR's Proof of Work comment (SKILL.md → Proof of Work is a PR comment).

**Run it, and paste what happened — both ways.** The reviewer should be able to see what the code does wrong without this PR and what it does instead with it, from output you actually produced on your machine.

Run the service locally where the change is reachable that way (`docker compose up`, `pnpm dev`, the worker entrypoint) and drive the changed path for real. Where it is not reachable — no running service, external keys needed, a database-dependent flow — write a script that drives the real module with realistic data, and run that instead. Either way, produce the *without* half too: `git stash`, check the files out from the base branch, or turn the new path off, and run the identical command again.

**Format:**

````markdown
## Proof of Work
Head: 3f2a9c1e5b7d4a6f8c0e1d2b3a4f5e6d7c8b9a0f

Ran the worker locally over 200 source images with `scripts/repro-oom.sh`.
**Without this change** it is killed at 12 images (peak RSS 3.9GB); **with it** all 200 finish in 41s (peak RSS 412MB).
**Not proven locally:** the dev pod is capped at 4Gi, half this laptop's headroom.

<details><summary>Output</summary>

Without:
```
[worker] processed 12 images
Killed (exit 137), peak RSS 3.9GB
```

With:
```
[worker] processed 200 images
done in 41s, peak RSS 412MB
```

</details>
````

**The visible lines carry the verdict; the `<details>` block carries the evidence.** A reviewer reads the result without scrolling past logs, and can still open them. Several scenarios become one short table (scenario, without, with) above a single `<details>` holding all their output, not one open block per scenario. Videos and GIFs stay visible: they are the evidence a UI reviewer opens the PR for.

- **Tests are not evidence anywhere in the description** (Core principle). The shape to catch yourself writing here is "Also ran/added the new `x.test.ts` (`→ ok`)", tacked on after real output because it felt generous — or the same sentence relocated to a risk note. Cut it; what you ran above already carries the section.
- **Both halves, same command.** One-sided output proves the code runs, not that it fixes anything.
- **Say how you ran it** — the command, the script, the endpoint — so a reviewer can reproduce it. Paste a short script inline in a fenced block, or commit it and name the path.
- **Paste real output**, trimmed to the lines carrying the claim. A description of the output is not the output.
- **Close with `**Not proven locally:**`** naming what the run could not reach. `## Verify on dev` opens with that same line as its `**Only dev can prove:**` — carry it down as-is rather than rewording it.
- **Analytics proof shows the recorded values.** When the claim is that events fire (PostHog and the like), read them back from the store and table the actual properties per scenario (`Scenario | event A | event B`). Not a prose summary of what fired, and no link to the analytics project or a dashboard: the reviewer may lack access, and the link proves nothing by itself.
- Where there is genuinely no *before* — a brand-new endpoint — the 404 from the base branch is the before. Show it.
- **When the before can't be reproduced locally, capture it on dev.** Dev runs the base branch, so a request or a message sent there, or a UI flow recorded there, is the before half — check what dev is running first (the deployed image tag or commit), and say which in the run line. The after half then comes from the PR's ticket env or a local run against the same input. **Never production**: not for a request, not for a chat message, not even when the before is "it gets blocked" — a read-only-looking flow on prod still writes analytics and traces against real data.

**What counts as the run:**
- A live call: `curl` against the local service, plus the response body.
- A Temporal workflow run ID + status (the run ID is in the local UI at `http://localhost:8233`), or the history event showing the new field.
- Log lines showing the new behavior, on both sides.
- A metrics sample: `curl localhost:9090/metrics | grep <metric_name>`.
- For a UI flow, a numbered frame sequence (`01-empty-form.png` → `04-success.png`) or a GIF — the route, not just the destination. Attach each file with `--attach` on the comment; cite a frame only once it is attached.
- A script that imports the real module and runs on real data shapes — labeled `Script output:`, not dressed up as a live service call.
