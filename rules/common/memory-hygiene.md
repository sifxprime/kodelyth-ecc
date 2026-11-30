# Memory Hygiene — keep always-loaded context lean

Every `CLAUDE.md` in the tree (project + parents + `~/.claude`) is loaded into
**every** session's context as a "memory file." When they grow large they eat the
window, force frequent compaction, and burn tokens. Keep them lean without losing
information.

## The rule

A `CLAUDE.md` should hold **current state and reference** — the map a session
needs up front. It should NOT accumulate **history**: dated work-logs, "prior
…" narratives, changelogs, or post-mortems. History belongs in a sibling file
that is **not** auto-loaded.

Watch for the smell: a `CLAUDE.md` over ~40K characters, a single giant run-on
"Last updated / prior / prior…" paragraph, or a `## Work Log` / `## History`
section that grows every session.

## The fix (non-destructive — never delete, relocate)

1. Back up the file first.
2. Move the history section into a sibling `WORKLOG.md` (or `HISTORY.md`) — a
   plain Markdown file, not a `CLAUDE.md`, so it is never auto-loaded.
3. In the lean `CLAUDE.md`, leave a pointer that tells the reader to reach the
   history **on demand** rather than loading it:

   > Full history is in `WORKLOG.md`. It is large — `grep` it for the date or
   > topic and read only that section before any change that depends on a past
   > decision. The tables here are the current state; WORKLOG is why.

4. Append new history to `WORKLOG.md` going forward, not back into `CLAUDE.md`.

This keeps the always-loaded context small while the full record stays one `grep`
away — so compaction can drop it from context without the agent losing the
history it needs (which is how mistakes happen).

## Companion controls

- **Auto-capture queue** (`pending-review.jsonl`) is capped (see
  `hooks/memory/capture-stop.js`, `KODELYTH_PENDING_CAP`) so it cannot balloon the
  injected memory block.
- **Recall memory** (`memories.jsonl`) is separate, curated, and small — never
  touched by the above. It survives every session.
- When asked to "reduce context / memory bloat / stop compaction," check the
  memory-file sizes first (the Context panel's "Memory files" line), find the
  biggest `CLAUDE.md`, and apply this split — that is almost always the cause.
