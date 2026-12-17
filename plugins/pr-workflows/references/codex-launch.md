# Launching Codex reviews

When launching `codex review` from a sandboxed Codex session on macOS, run the
launch through the host execution tool with `sandbox_permissions="require_escalated"`.
macOS refuses the nested sandbox with `sandbox-exec: sandbox_apply: Operation not permitted`;
the outer launch must leave the parent sandbox so the child can apply its own.
Pass `codex --sandbox workspace-write review ...` to keep the reviewer sandbox enabled.
Use the host approval flow; if escalation is unavailable or denied, report the
independent check as blocked or unverified. Do not disable the child sandbox or
use `--dangerously-bypass-approvals-and-sandbox` as a fallback.
Outside a sandboxed macOS parent, launch normally with the child sandbox enabled.
