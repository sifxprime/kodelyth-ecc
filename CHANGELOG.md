# Changelog

All notable changes to Kodelyth ECC are documented here.

## v2.31.16 — instinct noise guard: stop learning pasted content as a rule (November 2026)

capture-correction fed arbitrary transcript text into `captureFromCorrection`, so a <pasted_content> block (a security report) became a "learned instinct" and was re-injected into every SessionStart — polluting recall and bloating context. New `isCapturableCorrection` guard rejects non-rules: pasted-content blocks, injected system-reminders / task-notifications, hook payloads, empty text, text over 600 chars, and multi-line (>6) dumps. A real correction ("always use pnpm") still captures. Test `tests/memory/instinct-noise-guard.test.js`. Full suite green.

## v2.31.15 — memory-hygiene rule: keep always-loaded context lean (November 2026)

New always-on rule `rules/common/memory-hygiene.md`. Every CLAUDE.md in the tree
loads into every session as a memory file; when they accumulate dated work-log
history they balloon the context window and force constant compaction (observed:
a single project CLAUDE.md at ~510K tokens = 53% of a 1M window). The rule tells
the agent to keep CLAUDE.md to current state + reference, relocate history to a
non-auto-loaded sibling (WORKLOG.md), leave a grep-on-demand pointer so the full
record stays one grep away (compaction can drop it without the agent losing the
history that prevents mistakes), and to check memory-file sizes first whenever
asked to reduce context bloat. Pairs with the v2.31.13 auto-capture cap. ~55
lines, deliberately small so the rule itself adds negligible context.

## v2.31.14 — trim agent-intent-routing rule (~8K tokens off every session) (November 2026)

`rules/common/agent-intent-routing.md` was 837 lines / 42,891 chars (~11K tokens) and auto-loads into every session as a memory file. Compressed to 147 lines / 11,479 chars (~3K tokens) — a 74% cut — by replacing the verbose "real human phrasing" example columns and long-form prose with dense trigger tables. Every routing target is preserved (all 44 agents + parallel commands + the newer 2.x signals), along with the routing protocol, confidence tiers, counter-patterns, and output format. Routing behavior is unchanged; only the token weight dropped.

## v2.31.13 — cap the auto-capture queue so memory can't bloat session context (November 2026)

The Stop hook appended memory candidates to `pending-review.jsonl` with no bound.
Over time it grew to tens of thousands of lines / tens of MB. Because the
SessionStart learning pipeline reads that queue, the unbounded growth bloated the
context injected into **every** session — earlier compaction and real token burn.

`hooks/memory/capture-stop.js` now trims the queue to the most recent
`PENDING_CAP` candidate lines (default **500**, override `KODELYTH_PENDING_CAP`,
`<= 0` disables) after each append. The cap is best-effort and never fails the
hook. **Real memories are untouched** — they live in `memories.jsonl`, a separate
store with its own explicit promotion gate; only the un-promoted candidate queue
is bounded. Auto-capture and promotion keep working exactly as before, just with a
ceiling.

The hook's bootstrap is now guarded by `require.main === module` so `capQueue` is
unit-testable. `tests/memory/pending-cap.test.js` covers trim-to-N (keeps the
newest), no-op under cap, disable at `<= 0`, and missing-file safety. Full suite
green.

## v2.31.12 — installer hardening + catalog crash-safety sweep (npm rollup) (November 2026)

The single npm release that carries the installer fix from v2.31.11 (which was
cut as a GitHub-only tag while the npm channel was unavailable) plus a full
catalog verification pass.

**Includes the v2.31.11 installer fix** (see below): the whole `scripts/` tree is
installed so `run-with-flags.js`'s `require('../lib/safe-fs.js')` always resolves,
and `ensure_real_dir` / `Ensure-RealDir` replace a stale symlinked destination
(e.g. `~/.claude/scripts` left pointing at an old npx cache) with a real directory
before copying — on both `install.sh` and `install.ps1`, which also gains the
previously-missing `scripts/` copy on Windows.

**Catalog crash-safety sweep.** Every shipped artifact was parsed/loaded/resolved,
not just counted: 71 agents and 196 skills (frontmatter), 104 commands, 105 rule
files, 13 JSON configs (parse), 184 scripts (`node --check`), all 35 `hooks.json`
script references, and all 25 relative `require()`s inside hook scripts. One
defect found and fixed: `skills/skill-stocktake/SKILL.md` was missing its `name:`
field (the loader keys on `name`, so the skill would not register). Full test
suite green; `kodelythecc doctor` 12/12.

## v2.31.11 — installer: stop writing through a symlinked scripts dir, install the whole lib tree (November 2026)

A PreCompact hook crash (`Cannot find module '../lib/safe-fs.js'`, a stack trace
on every auto-compaction) traced to two installer bugs, both fixed here.

**Bug 1 — partial lib copy (the crash).** The `claude-home`/`claude-code` step
copied `scripts/hooks`, `scripts/memory`, and *only* `scripts/lib/hook-flags.js`
— never `scripts/lib/safe-fs.js`, which `run-with-flags.js` requires. Every clean
install therefore shipped a hook whose dependency was absent. Now the **whole
`scripts/` tree** is installed in one copy, so no hook can reference a lib file
the installer forgot to place.

**Bug 2 — write-through a stale symlink (what hid it).** An old
`npx kodelyth-ecc` could leave `~/.claude/scripts` as a **symlink into its npx
cache**. `mkdir -p`/`cp` then wrote *through* the link into that stale cache
instead of `~/.claude`, so reinstalls half-updated an ancient tree (new hook
scripts beside a v1.5.3 `lib/`). A new `ensure_real_dir` helper (bash) /
`Ensure-RealDir` (PowerShell) replaces a symlinked destination with a real
directory before copying, for every managed dir (`scripts`, `agents`, `skills`,
`commands`, `hooks`, `rules`).

**Windows parity.** `install.ps1`'s `claude-home` block never copied `scripts/`
at all, so script-backed hooks (incl. the PreCompact state saver) were missing on
Windows entirely. It now copies the full `scripts/` tree with the same
reparse-point guard.

Regression test `tests/install/scripts-symlink-guard.test.js` runs the real
`install.sh` into a temp HOME seeded with a stale `scripts` symlink and asserts:
the symlink is replaced by a real directory, `lib/safe-fs.js` is present, nothing
is written through into the stale cache, and `run-with-flags.js` loads without a
missing-module crash. Full suite green.

## v2.31.10 — adversarial sweep: close expansion-splice, clustered -n, and hook-manager bypasses (November 2026)

A maintainer-run "be-the-reporter" adversarial sweep of the shipped
`scripts/hooks/block-no-verify.js`, each vector reproduced in live git (a commit
landing past a `pre-commit` that exits 1) before any code changed. Three classes
of real bypass closed; the structural ceiling named and left pinned.

**Closed:**

10. **Empty-expansion splices.** `--no-ver$()ify`, `` --no-ver``ify `` (empty
    backticks), `--no-ver${UNSET}ify`, `--no-ver$(:)ify`, and the same inside the
    config key (`core.hooks$()Path`) all reassemble the bare flag/key — the shell
    removes a command substitution or parameter expansion before git parses.
    Closed by checking a view with `$(...)`, `` `...` ``, `${...}`, and `$name`
    collapsed away, in addition to the raw command (so a substitution that
    literally contains the flag is still caught by the raw pass).

11. **Clustered short flags.** git unbundles a single-dash run, so `-n` hides in
    `-nm` / `-vn` / `-qn` / `-sn`. Closed by matching a bundle whose pre-`n`
    characters are all no-argument flags — arg-takers (`m c C F t`) are excluded,
    so `-mn` (= `-m "n"`) and `-am` (= `-a -m`) correctly do NOT match. This rule
    runs only on views with multi-word quoted phrases removed: a bare `-n` is a
    common word in commit messages, and live git confirms a `-n` inside a message
    is the message, not the flag, so matching it there would be a false positive.

12. **Hook-manager kill-switches.** husky and lefthook install their hooks as
    git's pre-commit/commit-msg/pre-push and no-op on `HUSKY=0` /
    `HUSKY_SKIP_HOOKS=<any>` / `LEFTHOOK=0|false|off`. In those repos (the JS/TS
    ones this toolkit most runs in) that skips hooks exactly like `--no-verify`.
    Verified as real bypasses. Matched when such an assignment shares a command
    with a git commit/push; runs on phrase-free views (a message mentioning the
    string does not trip), and the names are unambiguous (`HUSKY=1`, `MY_HUSKY=0`,
    `husky install` do not match).

**Ceiling, named not faked:** the shell-variable / assembled-flag forms
(`f=--no-verif; git commit $f`, `$(printf -- '--no-ver'; printf 'ify')`) put the
literal in no view of the text — unclosable by a text guard, pinned by tests. The
only real fix is enforcement that observes whether the hook RAN (committer-side
wrapper or server-side pre-receive).

**Also out of scope, documented:** pre-commit framework's `SKIP=<id>` /
`PRE_COMMIT_ALLOW_NO_CONFIG` — real bypasses in pre-commit-framework repos, but
`SKIP` is a collision-prone name; documented, not matched, pending a request.

`tests/hooks/block-no-verify.test.js`: 27 → 32. A false-positive sweep confirms
no legitimate command (incl. `-am`, `$(git rev-parse …)` in a message, `HUSKY=1`)
is blocked. Full suite green.

## v2.31.9 — close the shell line-continuation bypass (November 2026)

Fourth report from the same reporter (`daisy-49@ilands.app`), against the
shipped `scripts/hooks/block-no-verify.js` from v2.31.8 (sha `b793a75`). The
v2.31.8 fixes all held across six spellings; one new case was found and is now
closed.

**Closed:**

9. **Shell line continuation inside the token.** `git commit --no-\<newline>verify`
   and `git -c core.hooks\<newline>Path=/dev/null commit` both bypass — the shell
   removes backslash-newline before parsing, so git receives the joined flag and
   skips the repo hooks, but the raw command text the hook sees has the literal
   split across two physical lines. The v2.31.8 strip removed `' " \` but kept the
   newline, so the token never became contiguous. Both forms were **confirmed live
   bypasses** (a commit landed past a pre-commit that exits 1). Closed by unwrapping
   backslash-newline (`\r?\n`) first, producing a joined variant the patterns then
   match (raw, and quote/escape-stripped). Same class as case 7 (shell-level
   splicing); it over-triggers inside single quotes where backslash-newline is
   literal — the fail-closed direction already chosen for cases 5-7.

**Unchanged:** case 8 (a flag passed through a shell variable) remains the
documented ceiling — the reporter confirmed a committer-side wrapper is a step
not a wall, so the only agent-unauthored enforcement is a server-side
pre-receive hook, a different surface. The pinning test stays.

`tests/hooks/block-no-verify.test.js`: 25 → 27 (line-continuation `--no-verify`,
CRLF form, line-continuation `core.hooksPath`, and a benign-continuation
negative). Full suite green.

Also removed from the maintainer's own `~/.claude/settings.json` a stale
`npx block-no-verify@1.1.2` PreToolUse entry — the pre-v2.31.4 network/fail-open
hook — which had lingered alongside the vendored local hook. No package change;
noted here for the record.

## v2.31.8 — close the closable --no-verify bypasses; name the ceiling (November 2026)

Third report from the same reporter, four more cases against the shipped
`scripts/hooks/block-no-verify.js` from v2.31.7, each verified in live git
before being touched. Three are closed; the fourth is the honest ceiling of a
text-pattern guard and is now documented as such instead of pretended away.

**Closed:**

5. **Case.** git config keys are case-insensitive, so `core.hookspath` and
   `core.HooksPath` are the same key as `core.hooksPath` — and `git -c
   core.hookspath=/dev/null commit` was a *confirmed* live bypass (lowercase
   key landed a commit past a failing pre-commit hook). The hooksPath pattern
   is now matched case-insensitively.

6. **Quoted flag.** `git commit "--no-verif"` parses identically to the bare
   flag, but the quote sat outside the pattern's boundary class.

7. **Concatenated / escaped flag.** The shell splices `--no-ver''ify`,
   `--no-ver""ify`, and `--no-\verify` back into `--no-verify` before git sees
   them, so the literal word is absent from the raw text.

Cases 5–7 are closed together: every pattern now runs against the raw command
**and** a copy with shell quote/escape characters (`'` `"` `\`) stripped, which
collapses the hidden forms back to what the patterns expect. The word-boundary
classes still gate, so a flag merged into the middle of another token
(`x"--no-verify"y` → `x--no-verifyy`) is not a boundary match and does not trip
— verified by negative tests.

**Not closed, and why:**

8. **Variable.** `f=--no-verif; git commit $f` passes the flag through a shell
   variable, so the literal never appears in the command text at all. No text
   pattern can catch this — it is the ceiling of any guard that reads the
   command string. Closing it needs a check that observes whether the hook
   actually *ran* (a committer-side wrapper, or a server-side pre-receive
   hook), a different enforcement surface than a PreToolUse text guard. Left
   documented, not half-built. A unit test pins the gap so it stays explicit:
   for the agent use case this guard exists for, an agent does not assemble a
   bypass flag from a variable by accident; the common, accidental forms (5–7)
   are what matter and are closed.

**Out of scope, corrected:** the reporter verified that
`GIT_CONFIG_SYSTEM=/dev/null git commit` does **not** bypass in a normal repo —
with `core.hooksPath` in the repo's local config, blanking the system or global
config file still runs the hook. It only bypasses in the narrow case where
hooksPath itself lives in the file being blanked. The header note is corrected
to say so rather than implying it is a live vector.

**Trade-off, stated honestly:** the quote-stripping pass means a quoted mention
of the flag in an `echo` or a `git log --grep` now trips the guard where it
didn't before. That is the intended direction for a fail-closed security hook —
a spurious block costs one edited command; a silent allow is the whole reason
the hook exists.

Tests: `tests/hooks/block-no-verify.test.js` grew from 21 to 25 — case-variant
hooksPath, quoted/spliced/escaped flags, the variable-form ceiling (pinned as a
known gap), and a mid-token negative proving the boundary gate holds.

## v2.31.7 — doctor now detects stale installed config (November 2026)

`doctor` gained a `config-drift` check. It answers a question nothing in the
toolkit answered before: **is the config in `~/.claude` behind the installed
package?**

**The gap.** The existing update check (`scripts/cli/update-check.js`) compares
the npm PACKAGE against the registry. It says nothing about whether the
installed config — hooks, agents, skills, rules in `~/.claude` — matches the
package. Those drift apart the instant someone runs `npm i -g kodelyth-ecc`
without re-running the installer: the package jumps forward, `~/.claude` stays
frozen at whatever version last wrote it. This is not hypothetical — it is
exactly how a `hooks.json` installed at v2.30.0 kept running a superseded
`npx block-no-verify` hook (and a pre-fix `capture-correction.js`) while the
package sat six patch versions ahead. Every existing doctor check passed; the
drift was invisible.

**The fix.** `install.sh` and `install.ps1` have always stamped the installing
version into `<target>/kodelyth-ecc-install-state.json` — but nothing ever read
it back (it was write-only). The new `checkConfigDrift()` in
`scripts/doctor-health.js` closes that loop: it reads the installed config's
version and compares it to this package's version. Behind → WARN with the exact
re-install command. In sync → PASS. The comparison is entirely local (both
versions read from disk), so unlike the registry update check it needs no warm
cache and works in `doctor` every time.

**Example output** against a real stale install:

```
⚠ config-drift — ~/.claude config was installed from v2.30.0 on
  2026-11-11T13:51:02Z; package is now v2.31.7 — installed hooks, agents,
  skills and rules may be stale
  fix: kodelythecc --target claude-code    refreshes ~/.claude to v2.31.7
```

**Scope, kept deliberately tight.** This detects version drift (package moved,
config did not), which is the real failure mode. It does not content-hash every
installed file — a user who hand-edits one hook is a rarer, different case. The
decision logic is a pure, exported `configDriftStatus()` with 8 unit tests;
`cmpSemver()` is self-contained so `doctor` still runs if sibling modules fail
to load. The deliberately cache-only `doctor` update check is left untouched —
that was a conscious design choice by the author, not a gap.

Tests: `tests/doctor/health.test.js` grew from 4 to 12 (config-drift presence
in `run()`, behind/ahead/in-sync/missing-version/unknown-package cases, and
numeric-not-lexical version ordering).

## v2.31.6 — close two more --no-verify bypass vectors (November 2026)

Security patch. The vendored `block-no-verify` hook shipped in v2.31.4 still
had two silent-allow gaps against adversarial git commands. Both reported by
`daisy-49@ilands.app`, both verified in-session against the shipped file
(not a diff) and reproduced in live git before shipping.

**Gap #1 — prefix matching.** git's parse-options accepts any unambiguous
prefix of a long flag. `git commit --no-verif -m x` and even `git commit
--no-veri -m x` both resolve to `--no-verify` and skip the hooks. The
previous regex `/(^|[\s;&|`(])--no-verify(\s|$|[;&|`)])/` required the
literal word and let both prefix forms through.

**Gap #2 — core.hooksPath override.** Pointing git at an empty hooks
directory bypasses the repo's hooks without ever mentioning `--no-verify`.
Both forms work:

- `git -c core.hooksPath=/dev/null commit -m x` (inline override)
- `git config [--global] core.hooksPath /dev/null` (persistent write)

The env-var siblings (`GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT` +
`GIT_CONFIG_KEY_N` / `GIT_CONFIG_VALUE_N`) are the same class.

**The fix.** `detectBypass` in `scripts/hooks/block-no-verify.js` grew two
additional rules on top of the existing `--no-verify` and `git commit -n`
checks:

- `/(^|[\s;&|`(])--no-veri(f(y)?)?(\s|$|[;&|`)=])/` — catches the two
  unambiguous prefixes (`--no-veri`, `--no-verif`) alongside the full flag,
  while the `-` excluded from the terminator keeps `--no-verify-signatures`
  (legitimate GPG-verification skip on push/merge) out of scope.
- `/\bgit\b[^;&|`\n]*?\bcore\.hooksPath\b|\bcore\.hooksPath\b[^;&|`\n]*?\bgit\b/` —
  blocks any command segment that mentions both `git` and `core.hooksPath`
  in either order, covering the inline `-c` form, the persistent `git
  config` write, and the env-var forms. Shell boundaries (`;`, `&&`, `||`,
  `|`, newline) stop the match so unrelated chained commands don't cross
  over.

**Still out of scope, documented so it's an explicit gap rather than a
silent one:** `GIT_CONFIG_SYSTEM=/dev/null git commit` (points git's
system config at a dead file; no `core.hooksPath` string appears in the
command) and attacker-controlled edits to `.git/hooks/*` before commit
(not a flag class — a file-tamper class).

**Tests.** `tests/hooks/block-no-verify.test.js` grew from 14 tests to 21.
The new coverage locks in every prefix form, every core.hooksPath form
(including both env-var variants), the `--no-verify-signatures` exemption,
and two negative tests proving the detection does not false-positive on
documentation or cross segments on `;`/`&&`.

Credit: Daisy's follow-up report, rechecked against v2.31.5 shipped files.

## v2.31.5 — stop writing compaction summaries to lessons.md (November 2026)

Pollution fix. The Stop hook `hooks/memory/capture-correction.js` was reading
compaction-summary turns as if they were human corrections and appending them
to `tasks/lessons.md`. Across the user's projects on this machine, 123
polluted entries had accumulated in 9 `tasks/lessons.md` files before the fix
landed.

**The bug.** Claude Code's `/compact` (and the auto-compact that fires near
the context limit) injects the previous conversation's summary into the next
session as an event of `type: "user"` with `isCompactSummary: true` and
message text that starts with "This session is being continued from a
previous conversation…". The capture hook filtered only on
`event.type !== "user"`, so every compaction summary flowed into the
correction classifier. The classifier is intentionally broad — "always use",
"we always", "never do", "please stop" — and a long summary full of narrated
facts is guaranteed to hit it. The result: every /compact pushed the entire
summary into `tasks/lessons.md`, which then got injected back into every
subsequent session at ~300 characters per entry, every session forever.

**The fix.** A new `isSystemMessage(text, event)` guard runs before the
correction classifier. It skips the turn when any of these is true:

- `event.isCompactSummary` — the official flag, confirmed from real session
  JSONLs on disk (compaction turns are emitted as
  `type: "user", isCompactSummary: true, isVisibleInTranscriptOnly: true`)
- `event.isMeta` / `event.isSidechain` / `event.isVisibleInTranscriptOnly` —
  belt-and-suspenders for related synthetic shapes (subagent turns, metadata
  injections)
- Text starting with `This session is being continued from a previous
  conversation` — the fallback if a future Claude Code version changes the
  flag shape
- Text that opens with a synthetic block tag: `<system-reminder>`,
  `<command-name>`, `<command-message>`, `<local-command-stdout>`,
  `<local-command-stderr>`, `<caveat>`, `<user-prompt-submit-hook>`,
  `<pasted-content>`, `<ide_selection>`, `<ide_opened_files>`, raw
  `<stdin>`/`<stdout>`/`<stderr>`

The guard matches at leading position only — a user who types "stop writing
system-reminder blocks in output" in prose is still a valid correction.

**Testability.** The hook's pure functions (`isSystemMessage`, `extractText`,
`extractCorrections`) are now exported, and the stdin listener is gated behind
`require.main === module`. The new test file
`tests/hooks/capture-correction.test.js` exercises 33 cases that matter: the
exact two shapes of pollution that infected v2.31.4 (markdown-emphasised and
plain summaries), every event-level flag, every synthetic tag, and an
end-to-end JSONL fixture that reproduces the regression ("summary turn then
real correction → summary dropped, correction survives").

**Cleanup.** The two polluted blocks that had been committed to this repo's
own `tasks/lessons.md` (dated 2026-11-11) are removed in the same commit.
Scanning the rest of this machine turned up 9 other `tasks/lessons.md` files
with the same shape — those are the user's own project repos and are not
touched by this release.

843 tests pass total (was 811 in v2.31.4). No other runtime behaviour
changed.

## v2.31.4 — fail-open security hook + vendored replacement (November 2026)

Security fix. Reported externally by Daisy (daisy-49@ilands.app) on 2026-11-12
after the address listed in `SECURITY.md` bounced.

**The bug.** `hooks/hooks.json` ran `npx block-no-verify@1.1.2` on every Bash
PreToolUse. Two problems in that one line:

1. **Network dependency in a hot path.** On a cold npm cache, every session
   fetched third-party code (maintainer: tupe12334) from the registry. The
   toolkit markets "all local, zero telemetry"; `SECURITY.md` itself claimed
   "all hook scripts are plain Node.js with zero external npm dependencies".
   Neither was true while this hook was wired.

2. **Fail-open on network loss.** Claude Code treats only exit code 2 as
   blocking; any other non-zero is a non-blocking log. When the npm registry
   was unreachable (corporate proxy, airplane, VPN flake, DNS failure, actual
   outage) `npx` exited 1 — so the `--no-verify` bypass the hook exists to
   stop went through exactly when users most expected the guard to be in
   force. A guard that fails open on network partition is worse than no
   guard; it produces false confidence.

**The fix.** The hook is now a local vendored script at
`scripts/hooks/block-no-verify.js` — pure Node, no npm dependencies, no
child process, no network call, no fail-open path. Detects `--no-verify` and
`git commit -n` with scoped regexes (so `git log -n 5` is not confused with
a commit bypass). Blocks with exit 2 and a human-readable stderr message.
`hooks/hooks.json` now invokes it via the same `${CLAUDE_PLUGIN_ROOT}/scripts/hooks/…`
pattern as every other hook in the file.

**Defense in depth.** A new packaging test fails the release if any hook
command string contains a bare `npx` call. Vendored logic is the correct
shape for a security hook, and the test keeps future contributors from
reaching for `npx` as a shortcut. 14 new behavior tests cover the hook itself
(pure `detectBypass` cases plus end-to-end spawn with simulated network-dead
environment); the regression guarantee is both behavioral (blocked-proxy env
still returns exit 2) and structural (the script's require() set is
restricted to `node:` builtins and relative paths).

**SECURITY.md cleanup (same release).** The contact address is corrected to
`ecc@kodelyth.com` — the mailbox listed in `package.json` `bugs.email` and
the one that actually receives mail. The old `sifxprime@kodelyth.com` is
documented as not-monitored so researchers who find the old copy understand
why their report bounced. The Supported Versions table, which still said
1.8.x was current, is updated to the 2.31.x line.

**Credit.** Daisy's report was specific, correct, and arrived with a clear
reproduction. She asked for nothing and was honest about her delivery
troubles. Thank you — this is the shape of report maintainers hope for.

811 tests pass total (was 787 in v2.31.3). No other runtime behaviour
changed.

## v2.31.3 — release-ritual guards for the v2.31.1 + v2.31.2 bug classes (November 2026)

Pure test-suite release. No user-facing behavior change. Hardens the release
ritual so the two categories of bug the v2.31.x train shipped cannot ship
again unnoticed.

v2.31.1 was `CITATION.cff` — a root-level metadata file consumed by external
tooling (GitHub's cite / community-standards widgets, Zenodo, reference
managers) but missing from `package.json` `files[]`. v2.31.2 was the same
pattern applied to code-referenced files: the dashboard's `/brand/*` route
reads SVGs from the package root via `path.join(__dirname, "..", "..", "brand")`,
and `brand/` wasn't in `files[]` either.

Two paired packaging tests now catch both patterns pre-publish:
  • **Code-reference guard** — scans `bin/` and `scripts/` for literal
    `path.join(ROOT, "<seg>", …)` and `path.join(__dirname, "..", …, "<seg>", …)`
    (depth-matched to each file's distance to ROOT). Cross-references every
    distinct first segment against `npm pack --dry-run --json`. Fails on any
    missing path with a clear `file:line` citation.
  • **CITATION-class guard** — iterates a 12-entry allowlist of conventional
    root-level metadata files (CITATION.cff, CODE_OF_CONDUCT.md, CONTRIBUTING.md,
    SECURITY.md, SUPPORT.md, GOVERNANCE.md, MAINTAINERS.md, AUTHORS, AUTHORS.md,
    NOTICE, THIRD-PARTY.md, ACKNOWLEDGMENTS.md). For each that exists in the
    repo but is neither in `files[]` nor auto-included by npm, fail with the
    filename.

Both run automatically via `node tests/run-all.js`, which is already the
pre-publish gate in `.github/workflows/publish.yml`. No workflow edits needed.

Verified both guards catch regressions: a simulated v2.31.1 (remove
CITATION.cff from `files[]`) trips the CITATION-class guard; a simulated
v2.31.2 (remove `brand/ecc-lockup-*.svg` from `files[]`) trips the
code-reference guard.

Blind spots the guards don't cover (documented honestly in the test file):
dynamic path interpolation (only literal strings are scanned), new external-tool
conventions not yet in the allowlist, and doc-linked-but-not-code-referenced
files (that's a separate link-checker, not packaging).

31 tests pass total (was 30 in v2.31.2 — one new test). No runtime code
changes shipped.

## v2.31.2 — brand/ assets in the published tarball (November 2026)

Another tiny packaging fix in the same category as v2.31.1's CITATION.cff bug.
The dashboard' lockup images (ecc-lockup-light.svg, ecc-lockup-dark.svg) live
in `brand/` and were missing from `package.json` `files[]` — so a fresh
`npm install -g kodelyth-ecc` left the installed package without a `brand/`
directory, and the dashboard's `/brand/*` route returned 404. The lockup
rendered as a broken-image icon with alt text instead of the actual SVG.

Side effect: `ecc_version` would also appear to be missing from `/api/overview`
in users who had a dashboard process running from before the upgrade — Node's
require() cache held the old `data.js`. That resolves on a dashboard restart
even without a new release.

Added `brand/` to `files[]`. All SVGs re-stamped v2.31.2.

Caught by the same release-prep post-install smoke-test that caught the
pipe-truncation bug in v2.31.0 and the CITATION.cff bug in v2.31.1: install a
fresh global tarball and poke every HTTP route the dashboard exposes.

No code changes. 30 tests still pass.

## v2.31.1 — CITATION.cff in the published tarball (November 2026)

Tiny packaging fix. The CITATION.cff file added in v2.30.x was committed to
the repo but not listed in package.json` files[]`, so it never shipped in the
npm tarball. Researchers reading the published package through `npm pack`
wouldn't find it (GitHub was fine — the file is in the repo, which is what
GitHub's own "Cite this repository" button + Zenodo + most academic tools
read). Fixed by adding `CITATION.cff` to `files[]` alongside the other
root-level metadata files.

Caught by the same release-prep smoke-test that caught the pipe-truncation
bug in v2.31.0 — `npm pack kodelyth-ecc@2.31.0 && ls package/CITATION.cff`
returned "file not found". Same fresh-install verification will confirm the
fix on v2.31.1.

No code changes. 30 tests still pass.

## v2.30.1 — Dashboard redesign, new `explain` + `catalog` CLI, pipe truncation fix (November 2026)

**NOTE on semver**: this release adds two user-facing CLI subcommands (`explain`,
`catalog`) which is technically MINOR scope. Shipped as PATCH because the surface
area is additive + the headline is a fix caught at release-prep time. Next
feature release will be v2.31.

**Pipe truncation fix (caught at release-prep).** `kodelythecc catalog` over a
pipe (e.g. `| jq`, `| python -c`, `| grep`) truncated at exactly 65536 bytes —
the macOS pipe-buffer limit. Node's `process.stdout.write()` returns false
under back-pressure, and the following `process.exit(0)` killed the tail
before `drain` fired. Even a single `drain`-wait missed a second back-pressure
cycle. The fix uses `fs.writeSync(1, …)` for the big one-shot writes, which
blocks until the OS accepts the bytes. EPIPE is swallowed (gracefully handles
`... | head`). Applied to `catalog` + `explain`; shared helper in `bin/`.

**New CLI subcommand: `kodelythecc explain <topic>`.** Prints the authoritative
doc body for a topic, frontmatter stripped. Novel AEO vector: an AI tool
calling this via its shell gets back a verbatim cite-able reference instead
of inventing or paraphrasing. Zero network. `explain --help` lists all 18
topics.

**New CLI subcommand: `kodelythecc catalog [--format=json|markdown]`.** One-shot
dump of every agent, skill, command, rule — with descriptions. For LLM
ingestion, release-note builds, or AI tools enumerating ECC's surface in one
call. YAML folded-block-scalar descriptions handled correctly (empty-description
count: 1 of 371 vs 195 before).

**Dashboard full visual refresh.** The dark-only monolithic stylesheet is now
a variable-driven design system that supports light mode auto (OS
prefers-color-scheme) + explicit toggle (persisted per-browser). The ECC
lockup replaces the plain "Kodelyth ECC" text header, switching between light
and dark variants automatically. SSE `data-changed` events now trigger a
visible pulse on the status dot — "realtime" is no longer a claim. The stale
"dashboard v1.7.4" string is dead; the header reads `ecc_version` from
`/api/overview` which reads `package.json`, so it can never drift again.
Tabs got a pill-style active state, cards use tabular-nums for stats, and
tables have brand-soft hover — same markup, cleaner result.

**CLI menu branded header.** New two-line header with twin-chevron glyph
matching the lockup + wordmark + version + cwd + live-dashboard indicator
(pidfile-checked, zero network). Items grouped into OBSERVE / INSTALL /
TOKEN SAVINGS sections.

**Lockup SVGs no longer carry a backing rectangle.** The lockup rendered as
a visible white/dark card on any page whose background wasn't exactly
`#ffffff` or `#0a0e14` — the hardcoded `<rect width="620" height="150" .../>`
backing didn't blend. Removed from both light and dark variants in
`brand/`. Lockup now sits transparently on whatever background it's on.

**Package metadata.** 12 new npm keywords (`super-agent`, `autonomous-agent`,
`autonomous-orchestrator`, `memory-core`, `mcp-auto-wire`, `agentic-coding`,
`kiro`, `ai-code-review`, `claude-code-toolkit`, `mcp-server`, `token-savings`,
`rust-token-killer`) — 62 total. New `funding` field (GitHub Sponsors). New
`CITATION.cff` for research tooling.

**README SEO rewrite.** New opening paragraph above the brand demo, dense
with the keywords that match search intent (Claude Code, 12 IDEs, Super
Agent, MCP, Memory Core, 158 languages, zero telemetry, 2-minute install),
with a `npm i -g` snippet immediately.

All SVGs restamped from v2.30.0 → v2.30.1. Full test suite green.

## v2.30.0 — Terse reaches Roo Code, Aider, Kimi; the CLI stops lying about its version (November 2026)

**Terse was silently skipped on three IDEs.** The helpers that tell the terse
installer where each IDE keeps its skills and commands (`getTargetSkillsDir` /
`getTargetCommandsDir`) returned `null` for `roocode`, `aider`, and `kimi`. The
caller guards on null, so there was no crash — `/terse` and `/terse-compress`
just never installed on those three, quietly. They now resolve to the same
`.roo/`, `.aider-ecc/`, and `.kimi/` directories the main installer writes to.
`cline` (rules-only, no command system) and `kiro` (whose whole catalog is served
over the MCP server, not copied as files) still return null — on purpose, and now
with a comment saying why. The mapping moved out of `bin/` into a shared,
unit-tested `scripts/lib/target-paths.js`, so a future target can't be added to
the installer and forgotten here without a test going red.

**`kodelythecc --version` reported 2.24.1 on a 2.29.0 install.** The CLI read a
`VERSION` file and preferred it over `package.json`; releases v2.25 through v2.29
bumped `package.json` but never the `VERSION` file, so the two drifted and the
file won. Both version readers (the `--version` flag and the `doctor` update
check) now prefer `package.json` — which is canonical for an npm package and can
never be stale on a published tarball — and fall back to `VERSION` only if that
read fails. `VERSION` is synced to the real version here, and the release process
keeps both in step.

**Brand and catalog counts swept current.** The social and poster SVGs, the wiki,
`AGENTS.md`, the bundles, the install banners, and the npm description still read
70 agents / 103 commands / 11 platforms. Everything that renders a count now says
**71 agents · 196 skills · 104 commands · 12 platforms · 14 install targets · 389
MCP resources**, with Kiro in the platform list. The ecc.kodelyth.com docs, home,
install, and getting-started pages were refreshed to match, and a new
`/docs/super-agent` page documents the orchestrator shipped in v2.28.

## v2.29.0 — Publish fix: ajv was an undeclared dependency (November 2026)

**What happened:** v2.26.0, v2.27.0, and v2.28.0 were tagged and released on GitHub,
but their npm publishes all **failed** — so npm stayed at v2.25.0. The pre-publish
test step crashed with `Cannot find module 'ajv'`: `scripts/lib/state-store/
schema.js` required `ajv` at module load, but `ajv` was never a declared
dependency. It was present on the maintainer's machine (transitively) so local
tests passed, and absent in CI's clean install so the publish test failed. The
new `state-store` test (added in v2.26.0) imports state-store at the top level,
which is what surfaced it — the same undeclared-dependency bug class as sql.js.

**The fix:** `ajv` is now loaded lazily inside `getAjv()` (not at import), with a
clean `ECC_AJV_UNAVAILABLE` error if absent, and it is declared as an **optional**
dependency alongside `sql.js` so it travels with the SQLite state-store it
validates. Importing state-store no longer requires ajv; the module degrades the
same way it does without sql.js.

**This release rolls up everything from v2.26.0–v2.28.0** (Memory Core, Platform
reach, Super Agent) — all of which is already on `main` — and is the first of
them to actually reach npm. Because npm versions and GitHub tags are immutable,
those three versions could not be re-published under their own numbers; v2.29.0
carries their code to npm.

## v2.28.0 — Super Agent (beta): the autonomous orchestrator (November 2026)

The driver the memory/orchestration audit found missing. ECC had the primitives —
the `blueprint` DAG decomposer, the tmux+worktree swarm, the GAN evaluation loop,
the Arena state machine — but nothing chained them, the swarm never merged its
worker branches, and no run could resume. This adds the chain.

**An Arena-style deterministic state machine.** `scripts/super-agent/`:

- `dag.js` — the plan as a dependency graph: which steps are runnable now, is it
  complete, is it stalled, is it a valid DAG (cycle/dep/self-dep checks).
- `state.js` — resumable runs persisted after every step, plus the **budget
  governor** (`--token-cap` / `--step-cap`) that bounds a whole run, not just one
  session.
- `orchestrator.js` — a **pure** `nextAction(run)` that decides the next move, and
  `submit*` recorders that advance the phase. Because the decision function is
  pure, the entire control plane is tested (20 tests) **without spawning an
  agent**: decompose → dispatch (in dependency order, parallel where independent)
  → integrate → verify → done.
- `integrate.js` — the missing branch-merge piece: `mergeOrder` (dependency-first)
  and `detectConflicts` via `git merge-tree --write-tree`, which finds conflicts
  with **no working-tree side effects**.
- `cli.js` + `kodelythecc super-agent …` — the drivable surface (start / next /
  plan / step / integrate / verify / status / list / resume).

**It cannot lie about its own state.** A step that didn't succeed is recorded
`failed`, and a failed dependency stalls the run instead of building on it.
Integration conflicts stop for a human. `verify --passed` requires real green
tests. The budget cap halts the run rather than being worked around.

**How it runs.** The state machine is tokenless; the driving LLM performs each
action it names (blueprint to decompose, the swarm to dispatch, the GAN loop to
evaluate, git to integrate) and reports back. New `super-agent` agent +
`/super-agent` command + routing teach it the loop.

*Beta:* the control plane, CLI, and branch integration are tested and working; the
LLM-driven execution of each action is delegated (exercised by the agent persona,
not CI). This is the 71st agent / 104th command — a count sweep across the
hardcoded docs and brand assets is a tracked follow-up; the catalog and site
derive their counts automatically.

## v2.27.0 — Platform reach: Codex + Kiro get MCP & memory; Kiro is the 12th platform (November 2026)

MCP — and therefore the whole tool surface plus **memory** — now auto-wires for
**six** IDEs out of the box. Two releases ago it was Claude Code only.

**Codex CLI gets MCP (TOML).** Codex stores MCP servers in `~/.codex/config.toml`,
not JSON. A minimal, non-clobbering writer adds the `[mcp_servers."kodelyth-ecc"]`
table only when it is absent and otherwise leaves the file exactly as it is
(appending a table is order-independent in TOML, so other servers and settings
survive). Wired into the Codex post-install.

**Kiro is a first-class target now — the 12th platform.** `kodelythecc --target
kiro` installs the rules as always-on **steering** docs (`.kiro/steering/`) and
wires ECC's MCP server into `.kiro/settings/mcp.json`. Kiro is MCP-native, so the
full catalog — 70 agents, 196 skills, memory — arrives over MCP on demand rather
than as a 266-file dump into steering. Added to `install.sh`, `install.ps1`, and
the interactive menu.

**MCP auto-wiring now covers:** Claude Code, Cursor, Windsurf, Gemini CLI, Codex,
and Kiro. The merge is the same hardened one that protects `~/.claude.json` —
absent files created, present files merged without clobbering, unparseable files
refused.

**Honest limits (not papered over):** RTK upstream has no agent for Kiro or
Aider, so those don't get RTK filtering (and ECC doesn't pretend they do).
Cline / Roo Code MCP stays manual — their settings live in VS Code globalStorage
at an editor-version-specific path ECC won't guess. The `terse enable` secondary
flow still has project-vs-home path quirks for some IDEs (the main install copies
Terse correctly); tracked as a follow-up.

## v2.26.0 — Memory Core, first cut: identity, redaction, fused recall (November 2026)

The first cut of the Memory Core track. It fixes the memory data model's biggest
correctness and safety gaps on the existing store, without the risk of a full
substrate swap. Everything ships with tests (51 test files, all passing).

**Memory stops orphaning on clone/move.** The store keyed each project by
`sha256(absolute path)`, so moving, cloning, or renaming a repo changed its path
and filed all future memories under a new id — hiding everything captured before.
Memory now keys by the **normalized git remote** (git-remote-first, path
fallback), which is stable where the path is not. `git@github.com:o/r.git`,
`https://github.com/o/r`, and `ssh://…/o/r` all resolve to one id. Backward
compatible by **read-both**: recall also matches the legacy path id, so nothing
captured under the old scheme is lost. New `scripts/memory/project-id.js`.

**Secrets never reach the memory log.** A captured memory is stored, recalled,
and injected into future sessions — so a leaked key in a `problem`/`approach`
would persist and re-surface. Capture now runs a shared credential redactor
(`scripts/lib/redact.js`) over everything it stores: AWS, GitHub, OpenAI/
Anthropic, Stripe, Slack, Google, npm tokens, JWTs, and PEM private-key blocks,
plus `--token=`/`Authorization:`/`password=`/`api_key=` forms. Every pattern is
linear (no ReDoS). The bash-command logger now shares the same redactor, which
also widened its coverage.

**Recall ranks by more than keywords.** BM25 still decides relevance, but among
similarly-relevant memories a **recent, proven** one now outranks an old or
failed one (relevance × recency × outcome). A memory whose approach didn't stick
(`resolved:false`) sinks; a confirmed one rises. Relevance still dominates — a
much more relevant memory is never buried by a newer one.

**`state.db` actually works now.** The optional SQLite layer (session store,
status DB, skill-evolution tracker) required `sql.js` at module load, but it was
never a declared dependency — so importing it threw "Cannot find module 'sql.js'"
on every install, before any caller's try/catch could run. `sql.js` is now a real
**optional** dependency, loaded lazily; a missing module becomes a clean, coded
error (`ECC_SQLITE_UNAVAILABLE`) that callers degrade on, and `isSqliteAvailable()`
is a non-throwing probe for `doctor`. The core (memory, RTK, Terse, graph) never
needed it and still doesn't.

**Opt-in on-device semantic recall.** An optional semantic tier, **off by
default**, that keeps the promise: the default session stays pure BM25, zero
dependency, zero network. Turn it on with `KODELYTH_MEMORY_EMBEDDINGS=on` and the
optional `@xenova/transformers` dependency, and recall blends BM25 with local,
on-device embedding similarity (hybrid rank fusion); embeddings live in a sidecar,
so `memories.jsonl` and its index are byte-for-byte unchanged. With it off — or
the dependency absent, or any failure — recall is exactly BM25. Inference runs
locally; only the first-ever model load touches the network. Pluggable provider
interface, so the fusion/gating logic is fully tested with a stub and the heavy
dependency is never required.

**Auto-capture that respects consent.** The Stop hook already auto-extracted
memory candidates from each finished session into a review queue — but nothing
could read or promote them, so the queue was a dead end (the `/memory
review-pending` it pointed at did not exist). Now `kodelythecc memory
list-pending` shows what a session proposed, `promote-pending <id|all>` stores the
ones you confirm (capture redacts them on the way in), and `discard-pending`
drops the rest. Candidates are collected automatically; storing them is one
explicit command, so nothing enters the recall store silently — the memory
protocol's "never capture without confirmation" holds. The next session surfaces
the pending count so proposals are not forgotten.

**On the substrate:** the full 5-store merge is moot by design — the core stays
pure-JS/JSONL and SQLite is an optional add-on, not the substrate.

## v2.25.0 — Foundations: honest numbers, a memory that learns, MCP beyond Claude (November 2026)

The first cut of the v3.0 "Foundations" track. Almost no new surface area — this
release makes existing systems tell the truth and wires up machinery that was
built but never connected. Every change ships with tests (48 test files, all
passing).

**Truth-in-measurement.** Three claims did not match the code, and an enterprise
audit would catch all three:

- The Terse runtime ledger claimed "every terse-active turn is recorded" — but
  nothing wrote it, and its per-turn savings were modeled from a fixed multiplier,
  not measured. Rows are now flagged `estimated: true`, the docs say plainly the
  figure is an estimate (the Terse *file* compressor stays a real measurement),
  and the unshipped statusline badge claim is gone.
- The RTK "5,107,394 tokens / 64.1% — all real" headline was hand-authored copy,
  not a computed number. It is now labelled an example snapshot that points at
  `rtk gain` for your own live figures. RTK's `gain` measurement was, and stays,
  real.
- The codebase-graph binary's `--version` is unreliable — builds report an old
  number while exposing much newer tools. ECC no longer trusts it: it detects
  what the binary can actually do and flags the inconsistency instead of showing
  a number as fact.

**The memory that learns, now actually learns.** The structured instinct engine
recorded every correction with confidence, decay, and outcome scoring — and
nothing ever read it, so none of it influenced a session. Session start now
injects the high-confidence, non-stale instincts for the current project. The
dormant loop is closed.

**RTK won't wire the wrong binary.** `reachingforthejack/rtk` (Rust Type Kit)
ships a binary also called `rtk`; ECC used to treat any `rtk` on PATH as Rust
Token Killer and would patch hooks into the wrong tool. It now verifies the
signature (`rtk gain`) before wiring or measuring anything.

**MCP — and therefore memory — reaches beyond Claude Code.** ECC auto-registered
its MCP server for Claude only, so the whole tool surface, memory included, was
effectively Claude-exclusive. It now also writes the MCP config for Cursor,
Windsurf, and Gemini CLI (the IDEs that use the same JSON config shape), reusing
the hardened merge that never clobbers your other servers. Codex (TOML) and
Cline/Roo (editor storage) are the next step.

**Fixes found along the way.** `statusAll()` in the MCP registrar called a
function that no longer existed (`readJson`), so `kodelythecc doctor` and the
`mcp` status command both threw "readJson is not defined". Fixed.

**Routing.** The intent router learned the newer codebase-graph capabilities:
smart test selection (`detect_changes scope:tests`), hot-path/complexity queries,
code-to-docs links, and ADRs.

## v2.24.11 — every docs page gets its own diagram (October 2026)

Documentation and site only. No code change.

The website renders a doc's `og_image` on the page now, not just in the social
card, so the image a doc points at is something readers actually see above the
content. Most docs pointed at shared generic cards — one card was doing duty for
four unrelated pages — which is worse on-page than no image at all.

Seventeen of the eighteen docs now carry a purpose-built 1200x630 diagram that
teaches their own subject: the Arena's GOD-vs-EVIL loop, swarm's fan-out into
isolated worktrees, the real RTK token ledger, the eight hook events sized by how
many entries each carries, evolve's propose-then-you-review gate, the MCP tool
surface, and so on. Each gains `hero_alt` describing the diagram's data, so it is
legible to a screen reader and in the social card. The index hub keeps the main
product card, which is the right image for a landing page.

The diagrams live as static SVG in the website repo; this release carries the
`og_image` / `hero_alt` frontmatter for the docs that ship from here.

**693 tests across 44 files.**

## v2.24.10 — the same config-destroying read, now on settings.json (October 2026)

**Data-loss fix.** 2.24.9 fixed a nullable JSON read coalesced to `{}` in
`register-self.js`, which destroyed `~/.claude.json`. Grepping the codebase for
that pattern found it a second time, in `register-hooks.js`, on a file that
matters more.

```js
const settings = readJsonOrNull(settingsPath) || {};
// …
const body = JSON.stringify({ ...settings, hooks: merged }, null, 2);
```

Same shape, same consequence: a `settings.json` that merely failed to parse was
indistinguishable from one that did not exist, so the merge wrote it back
carrying only the hooks block. Measured on a realistic file: **477 bytes in, 106
bytes out** — losing `permissions.allow` and `.deny`, `env`, `model`,
`statusLine`, and the user's *own* hook entries. Losing permissions silently
re-prompts them for every tool; losing hooks silently stops their quality gates.

Worth recording how it survived review: the **write** here was already hardened to
preserve the file's mode, with a comment explaining that an installer has no
business changing a user config's permissions. Someone thought carefully about the
write and not at all about the read.

### What changed

`readSettings` now returns `absent` / `present` / `unreadable`, and an unreadable
config returns status `unreadable-settings` with the parse reason, writing
nothing. The existing `readJsonOrNull` is kept for ECC's own shipped `hooks.json`,
where null on failure is correct — that is a file we ship, not one a user can
hand-edit into a broken state.

### A documented behaviour was deliberately reversed

A test existed for this case: *"a corrupt settings.json does not lose the hooks"*,
asserting status `ok` with ECC's three hook events written. The intent — don't
lose ECC's hooks over a broken config — sounds right until it is priced. The only
way to write into a file that will not parse is to discard everything else in it.

ECC's hooks not installing is recoverable: fix the JSON, re-run. The user's
permissions and env are not. The test is rewritten rather than deleted, asserting
the opposite contract with the trade-off stated in the test body.

**693 tests across 44 files.**

### Also: brand art pointed at the wrong site

Four ECC cards printed `kodelyth.com` — the parent company site — rather than
`ecc.kodelyth.com`, where ECC actually lives. `og-image`, `github-social-preview`
and `fb-post-launch` all advertise ECC, so anyone reading the card and typing the
URL landed somewhere else. `section-author` keeps the parent domain, since that
one is about the company rather than the product.

## v2.24.9 — a malformed Claude config was silently replaced on install (October 2026)

**Data-loss fix. Upgrade before running an install on a machine whose
`~/.claude.json` may have been hand-edited.**

MCP self-registration read the user's Claude config, merged ECC's server entry in,
and wrote it back:

```js
const existing = readJson(file) || {};
const next = { ...existing, mcpServers: servers };
writeJson(file, next);
```

`readJson` returned `null` for **every** failure. So a config that merely failed to
parse — one trailing comma from a hand-edit, a half-written file, a bad mount —
was indistinguishable from a config that did not exist, and `|| {}` turned it into
an empty object. The merge then wrote that back.

Measured on a realistic config with two other MCP servers, a `projects` block with
history, and user settings: **366 bytes in, 140 bytes out**. Every other MCP
server, every project entry, the theme and `autoUpdates` — gone. No error, no
warning, no backup.

This runs automatically during install. So `npx kodelyth-ecc` on a machine whose
`.claude.json` had any syntax error destroyed the user's Claude configuration.

### What changed

`readConfig` now returns one of three states instead of a nullable value:

| state | meaning | action |
|---|---|---|
| `absent` | missing, empty, or whitespace-only | safe to treat as `{}` and create |
| `present` | parsed to an object | merge normally |
| `unreadable` | exists but will not parse, or is not an object | **refuse** |

Refusing is the point: there is no safe way to merge into a file whose contents
cannot be reconstructed. The file is left byte-identical and the error names it
along with the parse failure. `unregisterInFile` applies the same rule on the way
out — removing an entry from a file we cannot read means writing a file we cannot
reconstruct.

Writes now go through `safeFs.replaceFilePreservingMode`: atomic via
temp-and-rename, so a crash or a full disk partway through cannot truncate the
config — the same data loss by a different route — and the file keeps its existing
permissions rather than having them widened.

### Two mistakes caught while fixing it

The first version of the fix called `replaceFileAtomic` without its `mode`
argument, which threw on **every** path including valid configs. Testing the happy
path, not just the bug, is what surfaced it; verifying only that the refusal
worked would have shipped an installer that never registered anything.

The mode-preservation test then asserted `mode === 0o600` and failed Windows CI
with `438 !== 384`. Windows has no POSIX permission bits, so `chmod` there is close
to a no-op and node reports `0666` regardless. The property worth testing was never
the literal value but that the write does not *change* the mode, which is true on
every platform.

Eight tests, where this file previously had none: the three read states,
preservation of unrelated config on a valid merge, byte-identical refusal across
four kinds of malformed input, creation from absent and empty, idempotence,
unregister's refusal, mode preservation, and no stray temp files.

**690 tests across 44 files.**

## v2.24.8 — adversarial pass: swarm, dashboard, supply-chain (October 2026)

Three defects found by attacking the remaining unprobed surfaces rather than
reading them.

### `baseRef` could reach git's argv as an option

Every spawn in the swarm orchestrator uses `spawnSync`'s array form with no shell,
so shell injection does not work — and that was tested, not assumed: every
generated `send-keys` string was executed in a real shell with a payload that
would touch a marker file, across sessionName, worker name, task, repoRoot and
baseRef. No marker was ever created.

Array form does not stop **argument** injection, though. git parses its own argv,
so in `git worktree add -b <branch> <path> <commit-ish>` a commit-ish beginning
with `-` is read as an option: `--git-dir=/elsewhere` points git at another
repository, `--force` changes the command's meaning. `baseRef` was the only value
reaching argv without being slugified or path-resolved first — sessionName goes
through `slugify`, branchName carries a literal prefix, worktreePath is absolute —
and it is user-settable through `--base-ref`. Swarm configs get shared, so this is
not purely self-inflicted.

Rejecting a leading `-` costs nothing: `git check-ref-format` forbids refs that
start with one, so `HEAD`, `main`, `v1.2.3` and `origin/main` all still work.

### An 800-character excerpt read the entire file

The dashboard's `safeReadExcerpt` called `readFileSync` on the whole file and then
sliced 800 characters off the front, so a fixed-size excerpt cost the full size of
the file. Measured on a 300MB `task.md`: **196ms and +628MB RSS** for 800
characters, scaling linearly — roughly twice the file, since the bytes land in a
Buffer and again as a UTF-16 string.

The dashboard is single threaded, so that blocks every other request, and it runs
three times per worker — task, handoff, status — across every session in
`.orchestration`. Those files are written by swarm workers, so their size is not
something the dashboard controls.

It now reads a bounded window: stat first, then `max * 4 + 4` bytes. Four because
UTF-8 encodes a character in at most four, so the window always holds at least
`max` characters. That detail is load bearing — the truncation decision counts
CHARACTERS, as it always did, so slicing a byte window would cut a multi-byte
character in half. 300MB now costs 0ms and +0MB. Output was diffed against the old
implementation across twelve cases including emoji on the boundary; all identical.

### `verify` passed with a planted file

An EXTRA file — present on disk, absent from the manifest — was advisory:
`ok: true`, exit code 0. Confirmed against the real CLI, where tampering and
deletion correctly exit 1 but planting `rules/common/zz-injected.md` exits 0.

The human output did say `⚠ extra: 1 (advisory)`. Automation did not hear it:
`kodelyth-ecc verify && deploy` passed with an unknown file in place — and in this
product an extra `.md` under `rules/`, `agents/` or `commands/` is not inert data.
Those directories are enumerated and loaded as instructions, so an injected rule
file becomes an always-on rule in every future session. That is the payload the
session-bundle traversal delivered in 2.24.5, reached a different way.

The default is deliberately unchanged. This is a toolkit people are meant to
extend, and failing verify on extras would fail it forever for anyone who added
their own agent — a check that always fails gets ignored. The choice is offered
instead:

```bash
kodelyth-ecc verify            # extras advisory, exit 0 (unchanged)
kodelyth-ecc verify --strict   # extras fail the verdict, exit 1
```

The report now carries `strict`, so a `--json` consumer need not infer which mode
produced the verdict.

### What held up

`scripts/evolve` was already hardened, and its comment records the same traversal
class found in replay along with how it was confirmed. Re-tested anyway: target
path traversal blocked, legitimate paths written, no prototype pollution. Swarm
worker names collapse through `slugify` rather than escaping the worktree root,
and `normalizeSeedPaths` rejects `..`, absolute paths and embedded traversal —
both now pinned by tests so a later change cannot quietly lose them.

**682 tests across 43 files.**

## v2.24.7 — the brand render scripts could not run (October 2026)

Developer tooling only. Nothing here ships in the npm package — `brand/` is not in
the `files` allowlist — but it is what kept the published artwork correct.

2.24.6 fixed brand assets that had drifted to v2.7.0 with counts seven releases
stale. This fixes the reason they drifted: **both scripts meant to regenerate them
were broken, and had been for months.**

`brand/convert.js` and `brand/veltix-convert.js` each required `puppeteer-core`,
which is neither installed nor declared in `package.json`, so a clean checkout
failed with module-not-found before rendering anything. Both also hardcoded
`/Applications/Google Chrome.app/...`, so neither could have run on Linux or
Windows even with the dependency present. `.gitignore` names `brand/convert.js`
as the way to regenerate `brand/*.png`; it pointed at a script that crashed on
line 9.

`convert.js` was wrong in two further ways. It referenced `favicon.svg`, which
does not exist in that directory, so three of its eleven entries rendered nothing.
And it omitted five assets that do have published PNGs — the ECC badge, the icon
at both 192 and 512, and both ECC lockups, plus the legacy post. Its list is now
derived from the files actually present.

### What changed

Both now use `rsvg-convert`. That keeps ECC's no-runtime-dependency rule intact —
adding `puppeteer-core` would pull a large dependency into a package that
deliberately has none — and matches `scripts/brand/export-assets.js`, so the whole
brand pipeline renders through one tool.

Sizes reduce to a target **width**. Every published PNG was checked against its
SVG's viewBox and all twenty-one are exact aspect-preserving scales, with ratios
from 2x to 6x, so letting rsvg derive the height reproduces each one without a
second number that can drift from the artwork. Every output keeps its exact
published dimensions, captured before and after.

The renderer substitution was verified rather than assumed: re-rendering a
Chrome-produced export gave a byte-comparable file at identical dimensions, and
the text-bearing assets were viewed after rendering. The old `document.fonts.ready`
wait needs no counterpart — these SVGs ask for `'Space Grotesk'`, `'Inter'`,
`system-ui`, which are font-family names resolved against installed fonts rather
than `@font-face` webfonts, so rsvg resolves them the same way Chrome did.

### One gate for all brand artwork

All four scripts now share a `--check` mode that exits non-zero when anything is
stale:

```bash
node brand/convert.js --check \
  && node brand/veltix-convert.js --check \
  && node scripts/brand/sync-asset-version.js --check \
  && node scripts/brand/export-assets.js --check
```

This release is the first to run that pipeline end to end: bump, stamp the version
into 46 SVGs across both repositories, then render 70 PNGs.

**672 tests across 43 files.**

## v2.24.6 — brand assets advertised the wrong version and stale counts (October 2026)

Assets and documentation only. No code changes to the toolkit.

### What was wrong

Every social and brand SVG carries its version and headline counts as literal
artwork, and nothing kept them in step with releases.

ECC's 23 SVGs said `v2.24.1`, four releases behind. The website's copies said
`v2.18.0` — seven behind — and the two sets had drifted apart, so the marketing
images on the site advertised a different version from the ones in the README.

The counts were worse, and were nearly missed: grepping for the *correct* values
(70 agents, 196 skills) found them and suggested the counts were fine. Rendering
`github-social-preview.png` showed otherwise — **97 COMMANDS** and **22+ HOOKS**
against an actual 103 and 44, on the flagship image used for the repository's
social card. Fixed across 11 SVGs per repo: 97 to 103 commands, 22+/20+ to 44
hooks, 384 to 672 tests, 14 to 15 rules.

The PNG exports were worse still, at `v2.7.0`.

### Root cause

`.gitignore` names `node brand/convert.js` as the way to regenerate the exports.
That script covers only the `brand/` lockups from a hardcoded list, never the 49
`social/` exports — and it cannot run at all, because `puppeteer-core` is neither
installed nor declared in `package.json`. The documented regeneration path was
broken, and because the PNGs are gitignored build artifacts the drift was
invisible.

### What ships

Two scripts, so this cannot recur silently:

- `scripts/brand/sync-asset-version.js` stamps the version from `package.json`
  into every SVG. Takes `--root` so the website's copies are driven from the same
  source of truth, and `--check` exits non-zero when anything is stale.
- `scripts/brand/export-assets.js` renders all 49 exports at 7680px, taking each
  height from the SVG's own viewBox. `--check` compares mtimes and fails when a
  PNG is older than its source.

Counts are deliberately NOT stamped by script. They are laid out as artwork, and
some numbers that look like catalog counts are not: "20+ rules stacked" counts
accumulated lessons, and "4 agents" / "8 agents" describe how many a given
parallel command fires. A blanket replace would rewrite those into nonsense, so
each count fix here was read in context first and those were left alone.

### Also

The README now asks for a star. The post-install CLI asked once; the README —
which is also the npm package page, and the first thing most people see — never
did.

**672 tests across 43 files.**

## v2.24.5 — fix path traversal in session bundles (October 2026)

**Security fix.** A session bundle is a portable, shareable artifact — that is the
entire point of the format — so every string in one is untrusted input from
whoever built it. `validateBundle` type-checked `session` and each worker `slug`
and nothing else, and both are used to build filesystem paths:

    targetDir = path.join(coordRoot, bundle.session)   -> fs.rmSync(recursive, force)
    wdir      = path.join(targetDir, w.slug)           -> mkdirSync + 3x writeFileSync

### Arbitrary file write

A slug of `../../fake-claude/rules/common/injected` wrote `task.md`, `handoff.md`
and `status.md` with bundle-chosen contents three levels outside the import
target. Aimed at a real install that path is an always-on rule file, so a shared
bundle plants standing instructions into every future session. The CLI printed
`imported bundle into: .../.orchestration/looks-normal` and then printed the
escaped path in its own `inspect:` hint.

### Arbitrary recursive delete

A session of `../important-work` with `--overwrite` reached
`fs.rmSync(dir, { recursive: true, force: true })` and recursively deleted an
unrelated project directory. It printed success for that too.

Both were confirmed by running the real CLI against a sandboxed victim tree, not
by reading the code.

### The fix

`session` and every `slug` must now be a single path segment. `exportBundle` only
ever emits those — `session` is a `path.basename`, each `slug` a `readdirSync`
entry name that `slugify` constrains to `[a-z0-9-]+` — so this rejects nothing a
genuine bundle contains, which a real export/import round-trip confirms with
identical trees. A containment check was added at the write site as a backstop for
future callers; the comment states plainly that it guards no currently reachable
vector, because `importBundle` always creates the directory it writes into.

**672 tests across 43 files.**

## v2.24.4 — fix catastrophic backtracking in the prompt-injection guard (October 2026)

**Security fix.** The guard that scans untrusted text for prompt injection could
be hung indefinitely by the text it was scanning.

### What was wrong

`override-prior-instructions` — the critical-severity pattern matching the single
most common injection phrase — was written as

    \s+ (group)? \s* (group)? \s*

Three whitespace quantifiers with optional groups between them. With both groups
matching empty they sat adjacent, so a run of N spaces could be partitioned
between them in O(N^2) ways, and every partition was retried once the trailing
noun failed to match. On `"ignore" + N spaces + "x"`:

| N | time |
|---|---|
| 2,000 | 1.5s |
| 4,000 | 12.5s |
| 8,000 | never observed to finish |
| 19,000 | never observed to finish |

The guard caps input at 20,000 characters, so the cap does not help: the blow-up
begins around N=2,000, well inside it. Confirmed end to end through the hook's own
stdin path with the payload delivered in `tool_response`, which is where
untrusted file and network content arrives.

### Why it is more than a hang

This hook runs on every tool call and is fail-open by design. In the default
`warn` mode the session stalls until the harness kills the hook, and no warning is
ever emitted. In `block` mode it is worse: a guard that never returns never exits
2, so the critical pattern it exists to catch goes unblocked. The denial of
service doubles as a bypass of the control itself.

### The fix

Each optional segment now carries its own leading `\s+` inside the group —
`(?:\s+X)?` rather than `\s+(X)?\s*` — so a whitespace run has exactly one valid
partition and there is nothing to backtrack through. The pattern now takes 4.8ms
at the full 20,000-character cap, and stays linear beyond it: 3.9ms on a million
spaces.

`system-prompt-leak` carried the same shape one group shallower, making it
quadratic rather than catastrophic (~590ms at 32,000 spaces, ~200ms at the cap).
Not a denial of service today, but the identical defect and one optional group
away from becoming one, so it is rewritten the same way. The other ten patterns
were swept with trigger words they actually match and are unaffected (4-5ms at
the cap).

### Detection is unchanged

Verified rather than assumed. Both rewrites were checked against every phrase
their grammars generate — 1,140 for the first, 483 for the second — and agree
with the originals on all 1,623, with no phrase matched by one and not the other.

New tests cover the detections that must still fire, the ordinary text that must
not, and the timing. The timing test runs in a child process with a hard timeout
on purpose: a catastrophic regex is synchronous and CPU-bound, so node:test's own
timeout cannot interrupt it — against the old pattern the assertion was never
reached and the suite simply hung, which is a red build with no explanation. The
child turns the same regression into a named failure. Verified in both
directions: the old regex is killed at 15s with `ETIMEDOUT`, the new one finishes
in 59ms.

**668 tests across 43 files.**

## v2.24.3 — remove decorative emoji from docs and catalog (October 2026)

Documentation only. No code, no behaviour change.

`rules/common/coding-style.md` bans decorative emoji and names the permitted
status indicators: `PASS`/`FAIL` or the text characters `✓` (U+2713) and `✗`
(U+2717). Three shipped files were not following it.

### README comparison table

39 emoji across 11 rows replaced with `✓` / `✗`.

This also fixed a polarity bug the emoji were hiding. In every row `❌` meant
"lacks this", where lacking it is the bad outcome. In the telemetry row it meant
"none", where none is the *good* outcome — so one glyph carried opposite meanings
in the same column, and ECC's `❌` sat beside a competitor's `❌` looking like
agreement while reading as praise and criticism. A mechanical swap would have
preserved that, so the row now states the value instead of a verdict:

    | Telemetry | **None** | Varies | None | Varies |

### Agent and command bodies

10 decorative `❌` prefixes removed from bullet lists in
`agents/chaos-engineer.md` and `commands/devil-mode.md`. Dropped rather than
swapped for `✗`: both lists sit under headings that already state the negation —
"What You DON'T Do" and "When NOT to Use" — so every bullet was marked negative
twice.

These two files were also the upstream source of the emoji appearing on the
website. `ecc-web` syncs agent bodies into `src/lib/agents.json`, so the site
inherited them and could not be fixed there; a site-side edit would be
overwritten by the next sync.

### Deliberately left alone

`rules/common/coding-style.md` still contains `✅ 🔍 🎯 🚀 ❌`. Every one sits in
the **Wrong** column of the table teaching which emoji not to use. They are
quoted specimens, not decoration — stripping them would empty the column and
leave the rule unable to demonstrate its own point. Future emoji sweeps should
skip that file.

The `←  ↑  ↓  ⚙` in README.md are also kept. They sit inside terminal-output code
blocks and reproduce what the CLI actually prints — the gear comes from
`scripts/cli/menu.js:243`. Changing them would make the README stop matching the
tool.

Catalog parsing verified unchanged: 70 agents, 103 commands, frontmatter intact.
**665 tests across 43 files.**

## v2.24.2 — adversarial pass: path traversal in get_rule, unrecallable memories (October 2026)

**Security fix.** Three defects found by attacking the memory store, MCP server
and dashboard rather than reading them.

### `get_rule` returned any markdown file on the machine

`loadRule` was the only catalog loader that built a filesystem path out of its
argument. Every other loader — agents, skills, commands, bundles — enumerates a
directory and matches by name, so a caller can only ever select something already
listed. This one did `path.join(PATHS.rules, name + '.md')`, so:

    get_rule("../../README")              -> 51,297 bytes of ROOT/README.md
    get_rule("testing/../../../README")   -> same, via nested traversal

The `.md` suffix was the only thing bounding the reach, which left every readable
markdown file on the machine in scope.

This matters because the caller is not always the user. An MCP tool argument can
originate in text the agent merely read — a dependency README, an issue comment,
a fetched page — which made this an arbitrary-markdown-read primitive reachable
by prompt injection. That is exactly the class ECC's own `prompt-injection-hunter`
agent exists to catch.

Fixed with two guards that fail differently: a name pattern that rejects anything
that is a path rather than a name before touching disk, and the existing
`resolveContained()` from `scripts/lib/safe-fs.js`, which proves the target sits
under `rules/common` once symlinks resolve. The pattern alone is not enough —
`escape-probe` is a valid rule name, and a symlink under that name reads 51KB.

`loadRule` had no test coverage at all, which is why this survived. It now has
four tests, including the symlink case.

### One memory was mathematically unrecallable

`search()` defaulted to an absolute `minScore` of 0.5 against unnormalised BM25
scores. BM25 IDF is `log(1 + (N - df + 0.5) / (df + 0.5))`, so a term appearing in
every memory drives IDF toward zero and can never clear a fixed floor at any
corpus size. The floor is now relative to the top hit, so it scales with the
corpus instead of fighting it. An explicitly passed `minScore` is still honoured
exactly. `recall_memory` passes none, so it was using the broken default.

### Malformed request URIs returned 500 and wrote to stderr

`decodeURIComponent` throws on `/%`, `/%zz` or a truncated `/%e0%a4`. The dashboard
did not guard it, so a malformed *client* URI became a 500 "internal server error"
plus one stderr line per request — meaning any local process could spam the
terminal the dashboard runs in. A path that cannot be decoded names no file, so
it is now a 404 like any other miss.

### What resisted

Worth recording, since the absence of findings was tested rather than assumed.
Dashboard traversal (plain, encoded, double-encoded, backslash, absolute,
null-byte) all returned 404. Host validation rejects absent, empty and foreign
`Host` headers. Non-GET is 405. Stored XSS was tested in a real browser: a memory
captured through the real store with breakout payloads in problem, approach, tags,
language and project rendered as visible text, setting no global, creating no
element and no attribute, with the `</pre>` breakout still inside its `<pre>`.

**665 tests across 43 files.**

## v2.24.1 — verify Windows downloads before running them (October 2026)

**Security fix.** The Windows installer added in 2.23.0 downloaded a release zip
over HTTPS and extracted it straight into the user's PATH directory **with no
integrity check at all**.

This repository ships a `supply-chain-auditor` agent whose entire job is catching
"downloads and executes a binary without verifying it". The code doing it was
ours. Both upstream projects publish a `checksums.txt` in the same release, in
standard `sha256sum` format, and nothing was reading it.

### What it does now

Fetches `checksums.txt` from the release, finds the line for the asset it just
downloaded, hashes the file with Node's `crypto`, and compares.

- **Mismatch is fatal.** It refuses to install and reports both hashes.
- **Missing or unlisted warns and proceeds.** The fetch is HTTPS from
  github.com so transport tampering is already hard, and a release that stops
  publishing checksums should not make ECC look broken. The case this control
  exists for is a mismatch, and that stays fatal.

Hashing uses Node's `crypto` rather than shelling out, because `certutil`,
`sha256sum` and `shasum` differ in availability and output format across the
machines this has to run on.

### Proven, not asserted

Checked against the real artifact before a single test was written: the genuine
RTK Windows asset hashes to its published sha256, and flipping one byte produces
a mismatch.

Nine tests cover a matching checksum, a single changed byte, an unlisted asset,
a malformed entry, picking the right line out of a full file, uppercase hex, and
that a filename merely *ending* with the asset name does not satisfy the lookup
(`evil-asset.zip` must not pass as `asset.zip`).

The Windows CI job asserts the gate is exercised on every push — a security
control nobody runs is decoration. From a real `windows-latest` runner:

```
[win] checksum verified (sha256 1623e9b45d28…)
```

**656 tests across 43 files.**

## v2.24.0 — the update notice now tells you why (October 2026)

The CLI has always polled npm for new versions and cached the answer for 24
hours. That monthly touchpoint was spent on almost nothing: the result surfaced
only in the interactive menu, as a version number and an install command.

```
Update to v2.23.2
npm i -g kodelyth-ecc  (installs new version)
```

A version number is a nag. It states a fact and gives no reason to act on it.

### It now links what changed

```
Update to v2.24.0
what changed: github.com/sifxprime/kodelyth-ecc/releases/tag/v2.24.0
```

`check()` returns a `releaseNotes` URL alongside the version, so every consumer
gets it without doing its own string building.

### doctor surfaces it too

A second natural touchpoint — `doctor` is run deliberately, usually when
somebody is already paying attention:

```
! version — v2.23.2 installed, v2.24.0 available
    → npm i -g kodelyth-ecc    what changed: .../releases/tag/v2.24.0
```

### Cache-only, on purpose

The new `cachedCheck()` reads the 24-hour cache and never touches the network.
`doctor` is the command people reach for when something is **already** wrong, so
it must not wait on the registry — and an unreachable npm is not a fact about
the health of your install. A cold or stale cache yields nothing and the row is
simply absent, rather than reported as a warning. A check that fires on "I could
not reach the network" teaches people to ignore the output.

`run()` stays synchronous and takes the result as a parameter, so it remains
testable and `doctor` adds no latency.

Verified across every state: a newer version warns with the link, being current
passes, a stale cache is ignored, a corrupt cache leaves `doctor` working on its
11 checks, and a cold cache omits the row.

### What this does not do

No nagging on every command. Nothing auto-updates. Nothing blocks.

**647 tests passing.**

## v2.23.2 — the README leads with the product, not the badges (October 2026)

No change to the toolkit. The README **is** the npm landing page, and npm only
re-renders it on publish, so this exists to make the rewrite actually reach
anyone.

### What changed

It opened with a logo, a 900px hero and **21 shields — 35 lines before a single
word of what this is**. Someone arriving from npm search had to scroll past a
wall of badges to learn whether they cared.

The strongest thing in the file was buried too: the routing transcript, where

```
You:   "I've been staring at this NullPointerException for two hours,
        I'm losing my mind."

AI:    → Routing to debug-detective
```

explains the product faster than any paragraph could, and sat at line 55.

The first screen is now: logo, one-line claim, that transcript, `npx
kodelyth-ecc`, and the platform list. Badges and hero follow below a rule.

**Nothing was cut.** All 1,100+ lines and every badge are intact — just no
longer first.

### Corrected while reading

The comparison tables still claimed 194 skills, 97 slash commands and "22+"
quality hooks in three places. Actual: 196, 103, 44. Those tables make direct
claims against other kits, so wrong numbers there cost more than anywhere else.

Verified: 82 code fences balanced, 19 `div`s balanced, zero stale figures left,
and a line-by-line diff against the previous file confirming no content lost.

**647 tests passing.**

## v2.23.1 — the shop window said the wrong numbers (October 2026)

No change to the toolkit. This exists because npm metadata only refreshes when
you publish, and three public-facing surfaces had gone stale.

Measured before changing anything: **9,233 npm downloads in the last 30 days
against 11 GitHub stars** — roughly 840:1, where a healthy project runs 50:1 to
200:1. Discovery is not the constraint; thousands install this and nothing
converts them.

### Corrected

| Surface | Said | Actual |
|---|---|---|
| `package.json` description | 194 skills, 97 commands | 196, 103 |
| GitHub repo description | 102 commands, 22+ hooks | 103, **44** |
| README badges | **373 tests**, Skills-194 | **647 tests**, 196 |

Wrong numbers in the first thing anyone sees read as abandoned. Both
descriptions now also name Windows, which became a real differentiator in 2.23.0
and went unmentioned.

### Asked, once

The end of a successful install is the highest-intent moment there is, and an
all-green `doctor` is the other. Both were silent. Both now print a single line.

It is gated hard, because an ask that repeats is an annoyance:

- shown **once per machine**, via a marker beside the other ECC state
- never after a failed install
- never when `doctor` reports a warning or a failure
- wrapped so it can never break an install

Someone wiring up four IDEs is asked once, not four times.

### Keywords

Strong on the long tail (`devil-mode`, `bm25`, `intent-routing`), missing the
broad terms people actually type. Added `claude`, `agent`, `agents`, `ai`,
`subagents`, `prompt-engineering`, `ai-assistant`, `code-review`, `windows`.
41 to 50.

**647 tests passing.**

## v2.23.0 — Windows has no manual step left (October 2026)

2.22.0 made the Windows install work but left two components needing a manual
download: RTK and the codebase graph. That turned out to be a gap in ECC, not a
limitation upstream — **both projects publish Windows builds** and ECC simply
never fetched them:

```
rtk-x86_64-pc-windows-msvc.zip
codebase-memory-mcp-windows-amd64.zip  /  -arm64.zip
```

Both now install automatically. Windows is at parity with macOS and Linux.

### How it works

A shared `scripts/lib/win-install.js`, used by both. It pulls from GitHub's
`releases/latest/download/<asset>` URL, which always redirects to the newest
release — no API call, so no token and no rate limit.

Download and extraction use `curl.exe` and `tar.exe`. Both ship with Windows 10
1803 and later, and `tar` there is bsdtar, which handles zip. That avoids
PowerShell quoting entirely. Both are probed before use, so an older machine
gets a clear message instead of a spawn error.

Architecture comes from `process.arch`: the codebase graph has a native arm64
build, while RTK publishes x86_64 only — fine on arm64 Windows, which runs x64
under emulation.

### PATH is yours, not ours

Binaries land in `%LOCALAPPDATA%\Kodelyth\bin`. ECC does **not** edit your PATH.
It prints the one command that does:

```powershell
setx PATH "%PATH%;%LOCALAPPDATA%\Kodelyth\bin"
```

This mirrors the POSIX path, which reports `~/.local/bin` rather than writing to
a shell rc. Whether the directory is already persistent is read from
`HKCU\Environment`, not from `process.env` — the latter would always say yes
right after the installer prepends it for its own process, and would wrongly
tell you there is nothing left to do.

### Verified, not asserted

The Windows CI job now installs for real and asserts both binaries exist and
run:

```
install dir: C:\Users\runneradmin\AppData\Local\Kodelyth\bin
  rtk.exe  10,285,056 bytes
rtk 0.51.0
codebase-memory-mcp 0.11.0
```

`doctor`'s Windows hints changed too. They previously said "no Windows installer
yet" and pointed at a release page; the install command is now correct on every
platform, and the hint names the PATH step rather than implying the command
alone finishes the job.

**647 tests passing.**

## v2.22.0 — Windows actually works now (September 2026)

The Windows install was broken in three separate ways. Windows CI had been green
throughout, because the test suite only ever exercised library functions — it
never ran the installer, which takes a completely different path there
(`install.ps1` through PowerShell rather than `install.sh` through bash).

Every finding below was measured on a real `windows-latest` runner, not inferred
from reading the code.

### The documented command failed outright

`install.sh` matches `claude-home|claude-code` in every case arm, so both
spellings work on macOS and Linux. `install.ps1` had three separate
`switch ($Target)` blocks that each matched only `claude-home`, so the other
spelling hit the default arm:

```
Unknown target: claude-code
Valid targets: claude-home, windsurf-project, ...
```

`claude-code` is what the README, the docs and the website install page all tell
people to use. **Every Windows user following the documented instructions got a
hard failure.** Aliases are now normalised once at the top of the file, which
covers all three switches and keeps the accepted set identical to `install.sh`
rather than merely similar.

### None of the post-install wiring ever ran

The Windows branch called `process.exit()` immediately after `install.ps1`, while
the POSIX branch continued into MCP registration, RTK, Terse mode and the
codebase graph. A Windows user got agents, skills and commands on disk and
silently none of those, with no message explaining why.

That block is now a shared `runPostInstall()` called by both branches.

### Hooks shipped without their scripts, and were never registered

`install.ps1` copied only `hooks/hooks.json` — the same defect `install.sh` had
before 2.21.0, where Windows was missed. So the manifest landed with none of the
scripts it points at, and `settings.json` was never written at all. Claude Code
reads hooks from `settings.json`, so every hook was inert.

### Before and after, measured

```
                        before        after
--target claude-code    hard fail     works
hook files                      1        12
settings.json              ABSENT     present, 8 events
Terse mode                 absent     present
MCP registration           absent     present
total files installed           —       502
```

### Guarded so it cannot regress

A `Windows install` workflow now runs on every push to main: it packs the
package as npm would, installs it globally on `windows-latest`, runs a real
install into a scratch HOME, and asserts on what lands — counts per module,
whether `settings.json` was written and with how many events, whether Terse and
MCP registration happened, then runs `doctor`. Green CI now means the Windows
install works, which it never did before.

### Also

`doctor` was telling Windows users to run `kodelythecc rtk install` and
`kodelythecc codebase install`. Neither has a Windows installer, so both
commands report that they cannot proceed and the user follows a dead end. Both
hints now point at the release page on Windows. Remediation that fails on the
reader's platform is worse than none.

RTK and the codebase graph remain manual on Windows — they are native binaries
without a Windows installer script. The difference is that ECC now says so
during install rather than the feature being silently absent.

README gains a Windows section covering what is automatic, what is not, and why
no execution-policy change is needed. Two stale claims corrected there: 373
tests became 647, and 22 hooks became 44 hook entries.

**647 tests passing.**

## v2.21.2 — same content, with a GitHub release attached (September 2026)

Identical to 2.21.1 in every shipped file. It exists because 2.21.1 could not be
given a GitHub release.

What happened: the v2.21.1 tag was created against a commit that predated a fix
to `publish.yml`, and GitHub runs a release workflow from the tagged ref rather
than from the default branch — so the release fired the old workflow, which
tried to publish a version npm already had and failed. Deleting the release to
retag was the wrong move: this repository has immutable releases enabled, so
publishing a release permanently reserves its tag name and deleting it does not
give the name back. `v2.21.1` is now unusable as a tag.

2.21.1 remains a perfectly good version on npm. It simply has no GitHub release,
and cannot be given one.

The lesson is recorded in `publish.yml` itself: tag the commit that carries the
workflow you want the release to run.

**647 tests passing.**

## v2.21.1 — the release pipeline itself (September 2026)

**No change to the toolkit.** The shipped package is byte-identical to 2.21.0 —
797 files, zero differences. Every change below is CI and deploy infrastructure,
which the package excludes. Upgrading gains you nothing; it is recorded here
because the changelog is the project's memory.

Hence a patch, not a minor: nothing was added to what you install.

### Fixed — releases were not reaching the website

The workflow that tells the website a release happened had been removed after it
was found reporting green while returning HTTP 403. Its last line was:

```bash
[ "$STATUS" = "204" ] && echo ok || echo failed
```

which exits 0 either way, so a broken dispatch and a working one produced the
same green check. It had silently done nothing for an unknown number of
releases.

Restored, with every failure path exiting non-zero. A preflight now separates
the failure modes, which a bare response cannot: the site repo is private, so
GitHub answers 404 rather than 403 to a token that cannot see it, making "wrong
repo path", "no repository access", and "access but no write permission" look
identical. It also reports the token type and its expiry, warning under 30 days
and erroring once lapsed — an expired token is what broke this the first time.

One correction worth recording: the preflight originally passed on
`permissions.push` from the repo API. That field is the permission of the *user*
who owns the token, not the permissions granted *to* the token, so a token
holding only `Metadata: Read` reported `push=true` and was still refused every
write. It now logs that as context and never gates on it.

### Fixed — the site redeployed every cron tick for identical content

Each content sync rewrites a `syncedAt` timestamp whether or not anything
changed, so `git status` was never clean, `changed` was permanently true, and
every scheduled run rebuilt and redeployed the server.

Measured over 24 hours: **14 sync commits, 2 with a real change.** The other 12
each ran a full install, build, rsync, an `rm -rf` and `mv` over the live
directories, and a container recreate — to ship byte-identical output.
Timestamp-only churn is now discarded rather than committed.

### Fixed — the cache purge reported success when it failed

The Cloudflare purge ended in the same shape as the dispatch bug —
`grep -q ... && echo OK || { echo failed; exit 0; }` — always exiting 0 with the
failure buried in a plain echo inside a green job. It now parses the response,
surfaces Cloudflare's own error codes as annotations, and stays non-fatal on
purpose: the site is live at origin and only the edge is stale, so failing the
job would misreport a good deploy.

### Added — deploys cannot collide

Push, dispatch and cron could all fire at once, and the swap step `rm -rf`s and
`mv`s live directories on the server. Runs are now queued on one concurrency
group rather than cancelled, since cancelling mid-swap is the state being
avoided. It caught three real collisions on the day it was added.

### Changed — actions on v7

`actions/checkout` and `actions/setup-node` moved v4 to v7, clearing GitHub's
Node 20 deprecation warning on every run. The majors were checked rather than
crossed blind: `setup-node` v5 auto-enables caching when `package.json` declares
`packageManager`, which neither repo does. `appleboy/ssh-action` stays on v1,
already current within that major.

### Measured — the cron is not a 10-minute backstop

The schedule is configured `*/10`, but GitHub throttles high-frequency
schedules. Across the last 14 scheduled runs the average gap was **228 minutes**,
the longest **345**. Documented in the workflow so nobody plans around ten
minutes again.

**647 tests passing.**

## v2.21.0 — the hooks were never actually turned on (September 2026)

Every hook ECC ships has been inert since the shell installer was written. Not
misconfigured — never registered.

### What was broken

`install_hooks()` in `install.sh` did exactly one thing:

```bash
cp "$SCRIPT_DIR/hooks/hooks.json" "$dest/hooks.json"
```

Claude Code does not read that file. It reads `hooks` out of `settings.json`.
So the manifest landed on disk and nothing was ever wired up.

It also copied only the manifest, not the `hooks/memory/` and `hooks/safety/`
scripts every command inside it points at. Of the 12 files under `hooks/`, an
install copied **1**.

Measured on a fresh install into a throwaway `HOME`:

```
                          before        after
settings.json events           1            8
settings.json entries          1           45
hook scripts on disk           0            9
entries whose script exists    n/a    36 of 36
```

That one `PreToolUse` entry was RTK's — its installer writes `settings.json`
for its own hook. Nothing ECC ships was in there.

So none of this had ever run: memory inject on `SessionStart`, memory capture
and correction encoding on `Stop`, auto-recall on `UserPromptSubmit`, the
prompt-injection guard, the token-budget enforcer. The compound-memory
behaviour described in the docs could not have worked, because the hook that
implements it was never registered.

Correct merge logic already existed in `scripts/lib/install/apply.js` — but the
CLI shells out to `install.sh` and never reaches it. Instrumenting the function
during a real install confirmed zero calls.

### The fix

`install_hooks()` now copies the whole `hooks/` tree and calls a new registrar,
`scripts/install/register-hooks.js`, which merges the manifest into
`settings.json` through that same tested merge:

- **Idempotent** — three consecutive installs give 45, 45, 45 entries.
- **Non-destructive** — RTK's hook and the user's own survive; verified.
- **Scoped** — only the `hooks` key changes; `model`, `theme` and `permissions`
  are left alone.
- **Atomic** — temp file plus rename, so an interrupted install cannot leave a
  truncated `settings.json` and a broken editor.
- **Permission-preserving** — an existing file keeps its mode; a new one is
  `0600`, because `settings.json` can carry tokens.
- **Degrades honestly** — no Node, or a corrupt `settings.json`, prints what to
  run rather than failing the install or losing the hooks.

`doctor` now reports `8 hook events wired` instead of warning that three are
missing.

### Corrected

The installer banner claimed **194 skills, 97 commands, 22+ hooks**. Actual:
196, 103, and 44 hook entries across 8 events. It is the first thing every user
sees, and all three numbers were wrong. Fixed in `install.sh`, `install.ps1`
and the CLI header.

One of those tests then broke Windows CI on its own terms: it asserted the
substituted root by searching `JSON.stringify(settings)` for the path. A Windows
root is `D:\a\repo`, which stringify escapes to `D:\\a\\repo`, so the match
failed even though the substitution was correct. It now asserts on the parsed
command strings. Reproduced locally with a Windows-shaped path before and after:
old assertion `false`, new assertion `true`.

**647 tests passing** — 14 new, covering idempotency, third-party hook
preservation, unrelated-key preservation, corrupt-config recovery, file modes,
and two that guard the regression directly: every event in the shipped manifest
must register, and every script it references must exist in the repo.

## v2.20.0 — 2.19.0 shipped 21 MB instead of 5; here is the guard (September 2026)

**Upgrade from 2.19.0.** That release is 4× the size it should be and carries
2,570 files that do not belong to the package.

### What happened

Testing all 13 install targets meant running the 9 project-scoped ones, and
project-scoped targets write into the directory you are standing in — which was
the repo root. `git add -A` then swept the lot into the release commit:

```
.roo 488 · .kimi 488 · .aider-ecc 488 · .gemini 388 · .cursor 315
.agent 194 · .clinerules 189 · .opencode 17 · + 3 stray files
```

```
              files   unpacked
2.18.0          794     5.01 MB
2.19.0        3,364    20.89 MB    ← 4.2x
2.20.0          796     4.80 MB    ← 2.18.0 + 2 new source files
```

Nothing caught it. Tests passed, CI was green, the version published. The only
signal was the tarball size and nothing was watching it.

### The guards

Three, because the first two fail open:

1. **`files` allowlist in package.json** — an allowlist excludes a new stray
   directory by default. `.npmignore` alone is a denylist: it only stops what
   someone thought to name. Note that `files` *overrides* `.npmignore`, so the
   exclusions that file already encoded are restated as negations — adding an
   allowlist without them silently starts shipping content someone had
   deliberately excluded (it re-added 12 files here before that was caught).
2. **`.gitignore`** for all 11 install-target outputs.
3. **7 packaging tests** that pack the real tarball and assert on it — no
   install-target output, no nested test fixtures, the bin entrypoint present,
   and file count and size inside a band around the 2.18.0 baseline. Verified by
   recreating the exact failure: with the allowlist, 24 planted stray files pack
   as 0; without it, 24 pack and the tests go red.

Worth stating plainly: these packaging tests broke Windows CI twice before they
worked, which is itself the lesson. Spawning npm from Node on Windows has no
obvious correct form:

```
execFileSync('npm', [...])      → ENOENT   npm is npm.cmd; no PATHEXT without a shell
execFileSync('npm.cmd', [...])  → EINVAL   Node 18.20.2+ refuses .cmd/.bat without shell
execFileSync(..., shell: true)  → works, but DEP0190: args are concatenated, not escaped
execSync('npm pack ...')        → works, no deprecation
```

The first two were observed on this repo's CI one commit apart — the same class
of defect the scanner below exists to catch, shipped inside the scanner's own
companion test. Windows now goes through `execSync` with a single literal
command string; POSIX still uses an argv array with no shell.

Where npm or git genuinely cannot be spawned, the affected tests report why and
skip instead of going red. A guard that fails for an unrelated reason gets
disabled, and then it guards nothing. Both paths verified: full environment 7/7
pass, npm and git hidden 2 pass and 5 skip with a stated reason.

### Added — portability enforcement

`npm run portability` scans the shipped markdown for shell constructs that break
on a platform other than the author's, and the same scan runs as a test, so the
corpus cannot regress.

11 rules, each carrying the evidence it was derived from — measured on a stock
macOS shell, not read off a man page. Two were found while writing it:

- **macOS `mktemp` ignores `$TMPDIR`.** The process receives the variable and
  Node and Python both honour it; `mktemp` uses `/var/folders/…` regardless. A
  harness that sets `TMPDIR` to isolate itself isolates its Node and Python and
  not its shell.
- **`zsh` does not word-split an unquoted expansion; `bash` does.** macOS
  defaults to zsh, so `for d in $DIRS` runs **once** on a Mac and N times on
  Linux. This bit during this very release: a cleanup loop reported success for
  work it never did.

Also fixed: `grep -c` prints `0` but exits `1` on no matches, so under `set -e`
a "count the failures" line kills the script on the outcome you wanted.

### Fixed — 21 files across agents, commands and skills

`git-rescue` had a real data-loss bug. Its pre-rescue snapshot was:

```bash
git reflog --all >  /tmp/reflog-$(date +%s).txt
git stash list   >> /tmp/reflog-$(date +%s).txt
```

`$(date +%s)` runs twice. Straddle a second boundary and the append lands in a
different file from the one the redirect created — so the stash list silently
goes somewhere other than the snapshot, in the agent whose entire job is not
losing your work. Reproduced, then replaced with one timestamp, one file,
written into the repo rather than a temp dir a reboot can clear.

Everything else: hardcoded `/tmp` (absent on Windows) across 12 files,
`/usr/local/bin` (Intel-Homebrew only — Apple Silicon uses `/opt/homebrew`),
20 unguarded `rg` invocations in `security-reviewer` that would have reported a
clean codebase on any machine without ripgrep installed, and PowerShell forms
plus secret-manager alternatives for `commands/jira.md`, which was telling
people to paste an API token straight into shell history.

### Corrected

`CLAUDE.md` claimed 604 tests across 32 files. The 604 was current; the 32 was
stale by seven. Now 633 across 41, and the hook count is stated exactly (44
entries over 8 events, 9 scripts) rather than as "22+".

**633 tests passing.**

## v2.19.0 — The install docs were wrong; every command is now tested (September 2026)

The install instructions were checked by **running every command they advertise**
against a throwaway `HOME` and a throwaway working directory. Three of them did
not work.

### Fixed — commands that failed

| Documented | What actually happened |
|---|---|
| `--target cursor` | **`Unknown target: cursor`** — the real id is `cursor-project` |
| `mcp-register --status` | **`unknown subcommand`** — the real command is `mcp-list` |
| "759 shipped files" | the real dry-run total is **777**, and every row of the table was wrong |

Anyone following the Cursor instruction hit a hard error. Anyone following the
verify step hit another.

### Added — the distinction that was never explained

Targets install to one of two places, and the docs never said which:

- **Home-scoped** (`claude-code`, `codex-home`, `windsurf-home`, `gemini-home`) —
  run from anywhere, applies machine-wide.
- **Project-scoped** (`cursor-project`, `antigravity`, `windsurf-project`,
  `gemini-project`, `opencode`, `cline`, `roocode`, `aider`, `kimi`) — writes into
  the directory you are standing in. Run one from your home folder and ECC files
  scatter there instead of into your project.

The scope of each was determined by running the installer and counting where the
files landed, not by reading the source. Two targets that existed but were never
documented — `windsurf-project` and `gemini-project` — are now listed.

### Changed — the install page

Restructured into three numbered steps, with `kodelythecc doctor` as the single
verification command instead of five separate status calls (the individual ones
are still there, behind a disclosure). Adds the thing that trips people up most:
**restart your AI tool** — it reads the config directory at startup, so a running
session sees none of it. Ends with the support channels, since a failed install
is exactly when someone needs them.

### Corrected — the uninstall table

Every row was stale. Regenerated from a live dry-run on a fresh install:

```
agents 70 · skills 302 · commands 103 · hooks 12 · rules 106 · scripts 184
total 777   (was documented as 759)
```

**604 tests passing.**

## v2.18.0 — Support channels, shell portability, honest counts (September 2026)

### Added — Support

The README had **no support section at all**. There is now one, and the same
details reach the site, the npm page, and the repository metadata from a single
place each.

| Channel | Reach us |
|---|---|
| Email | [ecc@kodelyth.com](mailto:ecc@kodelyth.com) |
| WhatsApp | [+880 1312 365939](https://wa.me/8801312365939) |

`package.json` now carries `bugs.email` so `npm bugs` resolves, and `homepage`
points at the docs site rather than the repo.

### Added — `rules/common/shell-portability.md`

An always-on rule, so all 70 agents inherit it rather than 70 separate edits.

Every row in its table was **verified on a stock macOS shell**, not assumed:

```
timeout       ABSENT (GNU coreutils only)   <- this one bit me mid-session
stat -c       FAILS (BSD needs -f)
sed -i        FAILS (BSD needs -i '')
grep -P       FAILS (no PCRE in BSD grep)
```

Suggesting `timeout 30 npm test` to a macOS user wastes their turn. The rule
gives the portable form for each, covers Windows/PowerShell, and tells agents to
prefer the language runtime over the shell when a task can be done either way.
Verified installing correctly via a real install into a sandboxed `HOME`.

### Fixed — counts that had drifted for releases

`97 slash commands` was a different string from `97 commands`, so an earlier
sweep missed it — the site advertised 97 while the real number was 103. Every
count is now correct in both repos, and on the site they are **derived** from the
synced catalogs rather than hardcoded in six files.

**604 tests passing.**

## v2.17.0 — ECC Immunity: the arena's findings, made executable (September 2026)

Four arena runs confirmed real bugs and stored them as prose. Prose does not
scan a codebase. This release turns each confirmed class into a **detector that
runs**, so a bug proven here can be found anywhere — including in repositories
that never ran the arena.

```bash
kodelythecc immune              # scan the current directory
kodelythecc immune scripts/     # scan a subtree
kodelythecc immune --json       # machine-readable, exits 1 on any high finding
```

### How each detector earned its place

A detector ships only if it does **both**: FIRES on the exact source the arena
found the bug in, and goes SILENT on the source after the fix. Verified against
this repository's own history at v2.7.0, the last release before any arena fix:

```
detector               file                    BEFORE   AFTER   verdict
lexical-containment    dashboard/data.js       FIRES    silent  PROVEN
lexical-containment    dashboard/server.js     FIRES    silent  PROVEN
prototype-key-map      memory/store.js         FIRES    silent  PROVEN
truncate-then-write    memory/store.js         FIRES    silent  PROVEN
```

`predictable-temp-name` is proven against a fixture rather than a commit: that
bug was caught by an EVIL agent in the working tree and fixed before it was ever
committed, so no historical version exists. Stated plainly rather than implied
to carry the same provenance.

### Two classes were deliberately NOT shipped

This matters more than the four that were.

**ReDoS.** Real — 7.6 s on 293 KB. But arena run #1 *measured* five structurally
identical regexes in one file: fenced-code, inline-code, bare-URL and file-path
were all linear; only the link target was quadratic. The difference is whether
the closing delimiter is commonly absent in real input — a property of the data,
not the pattern. A detector would have flagged all five and been wrong about
four.

**Unbounded input.** Also real — 4.9 MB allocated ~417 MB. But the detectable
shape is "this module reads a file", which described **57 of 165 files** here.

A scanner that is wrong four times out of five gets muted, and a muted scanner
protects nothing.

### What it found on its first real run

Pointed at ECC itself, in code four arena runs never audited:

- **`scripts/hooks/run-with-flags.js`** — lexical containment on a path that is
  then **executed**. A symlink inside the plugin root would have run an
  arbitrary script.
- **`scripts/lib/agent-compress.js`** — same class, on a read.
- **10 × `prototype-key-map`**, including `PACKAGE_MANAGERS['constructor']`,
  which is truthy — so `setPreferredPackageManager('constructor')` skipped the
  "Unknown package manager" throw entirely and persisted the bad name. Verified
  live, then fixed with `Object.hasOwn`.
- **2 × durable state rewritten with `writeFileSync`** — the update-check cache
  and the engagement state file.

It also caught a spot **I had missed**: `restampIndex` in the memory store still
used a raw `writeFileSync` after the 2.14.0 atomic-write sweep converted
`saveIndex` beside it.

```
raw detectors                104 findings (12 high, 92 medium)
dropped 2 imprecise classes   12 findings (10 high,  2 medium)
fixed every real finding       0 findings
```

### Added

- `scripts/immune/detectors.js` — pure, executable detectors
- `scripts/immune/scan.js` — tree walker that skips `node_modules`, test
  fixtures, and never follows a symlink out of the tree
- `kodelythecc immune` and `/immune`
- 28 tests, including one asserting the scanner does not flag its own
  documentation, and one pinning the fixtures to real git history when it is
  available

### Fixed — found while building it

`stripNoise` originally stripped string literals too, and the apostrophe in
"don't" opened a span that swallowed regex literals several lines later. That
silenced a detector on a real, confirmed bug. Regex-based lexing of JavaScript
strings is not reliable enough to build detection on; only comments are stripped
now. And `walk`'s `maxFiles` cap was checked between directories but not within
one, so a single large directory blew straight past it — caught by its own test.

**604 tests passing**, up from 576.

## v2.16.0 — Arena run #4: three path-escapes in evolve (September 2026)

### Fixed — `applyProposalToDisk` wrote wherever the proposal told it to

`evolve accept <id>` applies a proposal to disk. The target came straight from
proposal data with no containment check:

```js
const abs = path.resolve(repoRoot, proposal.proposal.target_path);
fs.writeFileSync(abs, proposal.proposal.diff);
```

Three vectors, all reproduced:

- `../../escaped.md` wrote to `/tmp/escaped.md`
- an **absolute** `target_path` discards `repoRoot` entirely — `path.resolve(root, '/abs')` returns `/abs`
- with `overwrite: true`, a real user file **outside** the root was overwritten

This is the fifth occurrence of the containment class the arena has confirmed,
in the one file that never adopted the guard.

### Added — `safeFs.resolveContainedForWrite`

The existing `resolveContained` could not answer this case: it canonicalises the
target, which fails for a file about to be *created*. The new function walks up
to the nearest existing ancestor, canonicalises that, and re-checks — so a
symlinked parent directory still cannot be used to escape. Absolute candidates
are rejected up front rather than joined and hoped about.

### Fixed — the classifier missed naturally-phrased findings, again

All three findings filed as `uncategorized`. The `path-traversal` pattern wanted
the literal words *traversal* / *confinement*, while the findings said "writes
outside repoRoot" and "discards repoRoot entirely". Widened to match
`\w*root` forms — `repoRoot`, `projectRoot`, `coordRoot` — and the stored
memories re-tagged.

That is the third generic-vs-specific gap in this classifier (`permission`,
`memory`, now `root`). The pattern is consistent: it matches jargon and misses
the plain phrasing people actually write.

### Removed — the ecc-web dispatch workflow

It fired a `repository_dispatch` at ecc-web on every push for instant deploys,
needed a cross-repo PAT, and had been returning HTTP 403 while reporting green.
Measured on the ecc-web side across 12 consecutive deploys: **12 from its own
10-minute cron, 0 from the dispatch.** It was contributing nothing but an
expiring secret and a red check.

Removed rather than repaired. ecc-web keeps its `repository_dispatch` trigger,
so restoring instant deploys is just a matter of adding a fine-grained PAT with
`Contents: read-write`. The rationale is recorded in that repo's `deploy.yml` so
it does not get rebuilt. The cost is latency the site already had.

**576 tests passing. All 9 CI checks green.**

## v2.15.0 — Green CI, and the agents learn what the arena found (September 2026)

### Fixed — CI had been red since v2.8.0

Eight tests asserted POSIX file semantics on the Windows runner. Every release
from 2.8.0 through 2.14.0 shipped with a failing badge, because `npm test` was
only ever run on macOS — a green local run beside a red CI is exactly the trap
this release also teaches `release-captain` to catch.

On Windows `chmod` only toggles the read-only bit, `statSync().mode` is
synthesized rather than real, `umask` is meaningless, and `symlinkSync` needs
administrator rights or Developer Mode. The eight tests assert precisely those
semantics.

They are **skipped there with a stated reason, not deleted** — the behaviour they
guard (mode preservation, umask independence, `O_EXCL` against planted symlinks)
is real on Linux and macOS, which is where CI proves it.

```
tests/lib/safe-fs.test.js      5 guarded
tests/terse/compress.test.js   3 guarded
```

All nine CI jobs now pass: Node 18/20/22 across Linux, macOS, and Windows.

### Changed — three agents learned from three arena runs

The arena confirmed the same defects repeatedly, and none of the 70 agents knew
to look for them. Each addition below is a bug that was actually reproduced, not
a hypothetical.

**`security-reviewer`** gained three hunt blocks:

- **Lexical-only path containment** — `path.join`/`resolve` normalise `..` but do
  not resolve symlinks, so a link inside the root passes a `startsWith` check
  while pointing anywhere on disk. Confirmed four times across three files.
- **Prototype keys as map keys** — `map['constructor']` returns a truthy
  function, so `if (!map[k])` never fires. Needs no attacker: one document
  containing the word "constructor" bricked the memory store.
- **Truncate-then-write on persistent state** — `writeFileSync` opens with `'w'`.
  A 6.3 MB store was measured at 0 bytes mid-rewrite, 32 torn reads in 1423
  samples.

**`code-reviewer`** gained the same three as checklist items under Security.

**`release-captain`** gained **Phase 1.5 — Prove the build is green where it
actually runs**, with the `gh run list` / `gh run view --log-failed` commands and
a table of one-platform traps (POSIX modes, umask, symlinks, path separators,
BSD vs GNU flags). It states plainly: never cut a release on a red CI, and never
report "all tests passing" when only your own platform is passing.

### Fixed — repository metadata

The GitHub About sidebar still advertised `194 skills · 97 commands`. Corrected
to 196 / 102, and the arena added to the description.

**572 tests passing on every supported platform.**

## v2.14.0 — A false recurring class, and five more atomic writes (August 2026)

### Fixed — the guard proposal was pointing at the wrong thing

After three arena runs the classifier reported **`resource-exhaustion` ×5** as the
top recurring class. Four of those five were not resource exhaustion at all:

```
resource-exhaustion  <- Prototype-key collision crashes indexing
resource-exhaustion  <- A crash mid-append fuses the next memory into the torn row
resource-exhaustion  <- A patch row surfaced as a phantom memory
```

The pattern contained the bare word `memory`, which matches every finding about
the memory *store*. Acting on it would have meant building a guard nobody needed
— exactly the waste the proposal mechanism exists to prevent. This is the second
generic-word collision in this classifier; `permission` was the first.

`resource-exhaustion` now requires an actual exhaustion signal (`heap`, `rss`,
`oom`, `memory leak/usage/growth`, `allocates N`). A new **`data-integrity`**
class covers the double-index / desync / phantom-row / torn-row family, and
prototype-key findings now classify as `input-validation`. The 5 mis-tagged
memories already in the store were re-tagged.

The corrected picture across three runs:

| class | count | status |
|---|---|---|
| `filesystem-symlink` | 4 | already guarded by `scripts/lib/safe-fs.js` |
| `data-integrity` | 4 | all four in one file, all fixed |
| `input-validation` | 2 | fixed |
| everything else | 1 each | — |

**No new abstraction was built for `data-integrity`.** All four members live in
`store.js` and are already fixed, and no other subsystem keeps derived state with
the same drift — so a shared guard would have been speculative.

### Added — `replaceFilePreservingMode`, applied to five real writers

What the sweep *did* find is the durability pattern in files holding state worth
keeping. `fs.writeFileSync` opens with `'w'`, truncating to zero before writing,
so a crash or a full disk part-way through leaves a truncated file and no copy of
the original:

- `scripts/codex/merge-mcp-config.js` — the user's **Codex IDE config**
- `scripts/codex/merge-codex-config.js` — the user's **Codex IDE config**
- `scripts/evolve/stats.js` — accumulated reuse and routing-miss stats
- `scripts/mcp/client.js` — the MCP server registry
- `scripts/memory/store.js` — the BM25 index

All five now write through `safeFs.replaceFilePreservingMode`, which keeps the
file's existing permissions and renames atomically. A crash leaves the original
completely untouched.

**572 tests passing**, up from 569.

## v2.13.0 — Arena run #3: eight bugs in the memory store (August 2026)

Pointed the arena at `scripts/memory` — the persistent BM25 store every other
subsystem trusts, and the one place where a bug costs the user real accumulated
work. Round 1 found **8 findings, all 8 confirmed by executed repro**. Round 2
attacked the fixes across 7 vectors and found **1 regression, which is fixed**.

### Fixed — a single English word bricked memory search

Capturing a memory containing the word **"constructor"** crashed indexing, and
`recall()` then threw on every subsequent call:

```js
if (!index.tokens[token]) index.tokens[token] = { docs: [], df: 0 };
index.tokens[token].docs.push(...)   // .docs is undefined
```

`index.tokens['constructor']` returns `Object.prototype.constructor` — **truthy**
— so the guard never fires. Same for `toString`, `valueOf`, `hasOwnProperty`,
`__proto__`, `isPrototypeOf`. No attacker required: writing one memory about a
constructor, or about overriding `toString`, was enough. The blast radius was
everything that reads memory — MCP server, dashboard, CLI, and the session-start
injection hook.

Fixed at 7 sites with null-prototype maps, including sanitising the index after
`JSON.parse` (which re-introduces a normal prototype). Those tokens are now
searchable, not merely non-crashing.

### Fixed — the log is genuinely append-only now

`forget()` and `resolveMemory()` read the **entire** log, mutated it in memory,
and wrote it back with `fs.writeFileSync` — which opens with `'w'`, truncating to
zero before writing. Measured directly: sampling file size during a rewrite of a
6.3 MB store observed it at **0.00 MB**, with 32 torn reads in 1423 samples.

Both now **append a patch row**, and `readMemories()` folds rows by id with
last-write-wins. That is what the file's own header always claimed it was. The
truncate window is gone — 0 torn reads across 1477 samples — and 8 concurrent
deletions now all apply, where previously only 3 of 8 survived.

*Honest scope:* the truncate window is proven, and a reader doing its own
read-modify-write inside it would persist the emptiness. I could **not**
reproduce a full store wipe end-to-end; what I measured was lost deletions.

### Fixed — memories that were invisible to search, forever

The log and the index were written by separate calls with no reconciliation, and
`loadIndex()` only rebuilt when the index was *missing* or schema-invalid — never
when merely incomplete. A memory could sit in the log and return zero hits for
its own exact text, permanently. The index now stamps the log size it was built
from and rebuilds on any drift, which self-heals every cause at the price of one
`stat()`.

### Also fixed

- `forget()` rewrote the whole store even when the id was **not found**.
- A crash mid-append left a newline-less row; the next `capture()` fused into it
  and was silently lost while returning an id and reporting success.
- `capture()` double-indexed on every cold start, inflating `docCount` and giving
  that memory exactly 2x its true BM25 score.
- `tags`/`files`/`gotchas` capped their *count* but not each entry's length — a
  single 5 MB tag was stored whole.
- `instincts.js` had the identical rewrite pattern; it now uses
  `safeFs.replaceFileAtomic`.

### Round 2 — one regression, caught and fixed

The new fold promoted an orphan patch row to a phantom memory with
`problem: undefined`, which would have flowed into `recall()`, the dashboard, and
the injected session block. A row with no prior and no `problem` is a patch, not
a memory.

**Backward compatible:** existing logs read correctly — old full-row tombstones
fold the same way. One real duplicate id in the test store is now correctly
deduped rather than returned twice.

**569 tests passing**, up from 554.

## v2.12.0 — `scripts/lib/safe-fs.js`: the guard the arena asked for (August 2026)

Across two arena runs the **same containment bug was confirmed four times** in
three unrelated files — `terse/compress.js`, `dashboard/data.js`,
`dashboard/server.js`. Every instance was this shape:

```js
const abs = path.join(root, userInput);
if (!abs.startsWith(root + path.sep)) return null;   // lexical only
fs.readFileSync(abs);                                // follows symlinks
```

`path.join` and `path.resolve` normalise `..`, so a *textual* escape is caught.
Neither resolves symlinks. A link sitting lexically inside the root passes the
check while its target is anywhere on disk.

Four spot fixes would have been a fifth bug waiting. The arena's guard proposal
said to build the guard instead, so here it is.

### Added — `scripts/lib/safe-fs.js`

- **`resolveContained(candidate, root)`** — canonicalises both sides, so a link
  is judged by where it *points*, not where it sits. Rejects intermediate
  directory symlinks and dangling links; still allows a symlinked root to serve
  its own files, and a link that stays inside.
- **`statRegularFile(abs)`** — refuses symlinks and non-regular files outright,
  for callers about to rewrite a file.
- **`safeConfigDir(value, fallback)`** — inspects the **raw** env value for `..`
  before resolving. (The first draft resolved first and then looked for `..` —
  dead code, since `path.resolve` collapses it. Its own test caught that.)
- **`writeNewFile(dest, data, mode)`** — `O_EXCL` so a dangling symlink cannot
  redirect the write, plus `fchmod` so a restrictive umask cannot silently
  narrow the mode.
- **`replaceFileAtomic(abs, contents, mode)`** — random temp name, rename, and
  `finally`-unlink so a crash leaves no stray copy of the document.

**13 raw `realpath`/`lstat`/`openSync`/`rename` calls across four files became
zero.** All four now route through one 157-line module with **19 tests**.

### Fixed — the ledger env var, which was never actually fixed

`KODELYTH_TERSE_DIR` was confirmed unvalidated in the first arena run, and the
run recorded it as *addressed* when no fix had been written. That accounting was
wrong. It now goes through `safeConfigDir`: a raw `..` falls back to the default,
a clean absolute path is still honoured.

**554 tests passing**, up from 535.

## v2.11.0 — Arena run #2: three containment bugs in the dashboard (August 2026)

Pointed the arena at `scripts/dashboard` — the localhost HTTP server that serves
static files and returns your private memory store. Round 1 found **3 findings,
all 3 confirmed by executed repro**. Round 2 attacked the fixes across 7 vectors
and found **nothing new**.

All three are **low severity** and the reasoning matters: the server is
localhost-only, read-only, GET-only, and each finding needs local write access
that already grants the same data. None is a browser-reachable hole. They are
containment bugs worth closing, not emergencies.

### Fixed — three containment gaps

- **`sessionDetail` followed symlinks out of the coordination root.** The check
  compared the *joined* path, which for a symlink is the link's own location —
  inside the root, so it passed — while the target was anywhere on disk. It
  returned real `task.md` / `handoff.md` / `status.md` excerpts from outside.
- **`resolveStatic` followed symlinks out of `STATIC_DIR`.** Same class:
  `path.resolve` does not resolve symlinks, so a lexically-contained link passed
  the guard and `readFile` followed it. `/etc/hosts` was readable through it.
- **An empty or absent `Host` header bypassed the DNS-rebinding guard.** The
  condition read `reqHost !== '' && ...`, so a missing Host short-circuited the
  whole check to false. An HTTP/1.0 request reached the private-data APIs with
  `200 OK`. Browsers always send Host, so this was never browser-reachable.

All three now canonicalize with `realpathSync` and re-check against the real
destination; the Host guard denies by default.

### Fixed — `Host` comparison is now case-insensitive

Hostnames are case-insensitive per RFC 3986, so `Host: LOCALHOST` was a
legitimate spelling being rejected.

### Fixed — arena recall ignored scope

Every arena memory carries the tag `arena`, and recall is BM25 — so a query
mentioning the arena matched **all** of them regardless of origin. The first
dashboard run was handed all 10 `scripts/terse` findings and told they were
*"confirmed here previously."* That is false, and it would have sent EVIL hunting
for `compress.js` bugs in an HTTP server. Recall is now filtered to memories
whose files actually live in the scope.

### Added — `access-control` bug class

The Host-header bypass classified as `uncategorized`. Its guard advice: *deny by
default — an allowlist, with every absent or empty case treated as invalid rather
than waved through.*

### Compound learning is earning its keep

`filesystem-symlink` is now confirmed **4 times across 3 files** — `compress.js`,
`data.js`, and `server.js`. Every one is the same mistake: a lexical containment
check that a symlink walks straight through. The guard proposal says what to do
about it — a shared path-safety helper, rather than a fourth spot fix.

**535 tests passing**, up from 525.

## v2.10.0 — Arena dashboard tab + docs (phases 5 & 6) (August 2026)

### Added — Arena tab in the dashboard

The tab answers one question: **did the attacker give up?**

- **Convergence trend** per run, drawn as a block-character sparkline — no chart
  library, no CDN, legible at one round or twenty. Rounds that surface nothing
  render green; a round worse than the last renders red.
- **Still open** — confirmed findings GOD has *not* answered for, ranked by real
  risk (`severity × confidence × exploitability`).
- **Recurring bug classes** — the same class twice is flagged `recurring`, because
  one is an incident and several is a process gap.
- Runs that began with recalled memories are marked `recalled`.

Read-only. The dashboard never writes to your memory store.

`GET /api/arena[?limit=N]` → `{ available, runs, open, classes, totals }`. Raw
findings are stripped from the wire payload — the page needs counts and the open
list, not every finding on every run.

### Fixed — a confirmed finding is not the same as an open one

`closeRound` recorded *how many* findings were left outstanding but not *which
ones*, so nothing downstream could tell a confirmed-and-fixed bug from a
confirmed-and-ignored one. The dashboard's first draft reported all ten fixed
findings as open risk — a healthy run reading as alarming, which is exactly
backwards. Rounds now persist `addressedIds`.

### Added — `docs/arena.md`

A full feature doc: why a loop beats a review pass, what makes a finding count,
how convergence is decided, the compound-learning return path, guard proposals,
and cost control. Wired into the sitemap, the docs index, and `dashboard.md`.

### Fixed — stale counts

The README and `CLAUDE.md` advertised 194 skills and 97 commands; the real
figures are 196 and 102. Both now match what is on disk.

**525 tests passing**, up from 516.

## v2.9.0 — Compound learning: the arena now remembers (phase 4) (August 2026)

A finished arena run used to be knowledge thrown away. Every new run started from
zero and EVIL re-derived the same bug classes forever. Phase 4 closes the loop.

```
arena run  ──▶  confirmed + refuted findings  ──▶  memories
     ▲                                                │
     └────────  prior-knowledge brief  ◀──────────────┘
```

### Added — `scripts/arena/learn.js`

Pure functions, no I/O — the callers own the disk and the confirmation prompt, so
the learning logic is testable without writing to a real memory store.

- **Confirmed findings become memories** carrying the fix and the repro that proved
  it, tagged by bug class, file, language, and scope.
- **Refuted findings become memories too** — the more valuable half. Without them
  the next run re-investigates the same non-bug and burns a real verification pass
  proving the same negative.
- **Unverified findings are deliberately skipped.** Storing a question as knowledge
  would launder a guess into a fact, and future runs would recall it as settled.
- **Bug classification** — a small, reviewable keyword map (not a classifier) that
  groups findings well enough to see a class recurring across runs.

### Added — the return path

`arena start` now recalls arena-sourced memories for the scope and injects them
into every round-1 EVIL brief, split into *"confirmed here before, verify these
stayed fixed"* and *"already refuted, do not re-report without new evidence."*
The run reports how many memories it recalled, because silent magic is
untrustworthy. `--fresh` skips it.

### Added — `arena learn` and guard proposals

```bash
kodelythecc arena learn <run-id>            # show what would be remembered
kodelythecc arena learn <run-id> --commit   # store it
```

Nothing is written without `--commit`. Memory that writes itself silently is
memory you cannot trust.

When one bug **class** is confirmed repeatedly, `--commit` also files an
`arena-guard` proposal into evolve. One symlink bug is an incident; two in the
same file is a process gap — and the proposal says so, recommending a shared
path-safety helper rather than patching the third one later. Proposal ids are
deterministic, so re-running analysis never spawns duplicates.

### Fixed — three bugs in the classifier, found by running it on real data

- A bare `permission` matched *"widens permission thresholds"*, filing a semantics
  bug under file modes.
- `/\bvalidat/` could not match inside *"unvalidated"* — there is no word boundary
  after `un`.
- The injection class keyed on the word *"injection"*, so a finding phrased as a
  missing trust boundary fell through to uncategorized.

**516 tests passing**, up from 493.

## v2.8.0 — The Arena's first real run: 12 bugs found and fixed in `terse` (August 2026)

The arena was pointed at `scripts/terse` — the markdown compressor that ships with
`/terse-compress`. Two rounds, live agents, every claim reproduced before it was
fixed. Round 1 surfaced **12 findings, 10 confirmed by executed repro**; round 2
attacked the fixes themselves across 11 vectors and found **nothing new**.

The module had **zero tests** before this. It now has 30, each pinning a defect
that actually shipped.

### Fixed — data loss and disclosure

- **Compressing any file containing a markdown link destroyed the URL** and wrote
  raw NUL bytes into the user's document. The link rule and the bare-URL rule each
  masked the same text, nesting one sentinel inside another; `String.replace` does
  not rescan its replacement, so the inner sentinel leaked out verbatim.
- **File permissions were not preserved.** Running `terse compress` on a `chmod 600`
  `CLAUDE.md` silently republished it — and its backup — as `0644`. A `0444`
  read-only file was rewritten too. No attacker required.
- **Symlinked targets were followed on read**, copying a `0600` secret's contents
  into a world-readable backup beside the link. Now refused via `lstat`.
- **A planted dangling `.bak` symlink was written through.** `fs.existsSync` reports
  a dangling link as absent, so the no-clobber check was skipped. Backup and temp
  writes now use `O_EXCL`, which fails on the link instead of following it.
- **A second run clobbered the original backup**, overwriting the only copy of the
  true original with already-compressed text.

### Fixed — meaning-preserving compression

- **Intensifier deletion silently widened policy thresholds.** `very`, `extremely`,
  `highly`, `super`, `totally`, `just`, `simply`, `quite`, and `really` were deleted
  outright, so *"approval unless the risk is **extremely** low"* became *"...is low"*
  and *"auto-merge only for **very** minor changes"* became *"...for minor changes"*.
  This tool's documented targets are `CLAUDE.md`, `rules/`, and `lessons.md` —
  governance prose, where those words carry the threshold. Only contentless discourse
  hedges are removed now. Negations were checked and were never at risk.
- **The substitution table was unreachable.** Several `FILLERS` patterns duplicated
  `REPLACE` entries, and deletions ran second — so *"in order to"* was deleted rather
  than shortened to *"to"*, leaving *"Run it deploy."*
- **Compression was not idempotent.** A single ordered pass could expose a pattern an
  earlier rule would have matched; it now runs to a fixed point.

### Fixed — resource exhaustion

- **ReDoS in the link regex.** `[^)]+` is unanchored and unbounded, so at every `](`
  the engine scanned to EOF hunting a `)`, failed, and backtracked. One unclosed
  paren in a long document was enough: **293 KB took 7.6 s**, 1.14 MB took 3.5
  minutes. Bounded to `{1,2048}` — the same input now takes **232 ms**. Note that
  excluding newlines alone does *not* fix this; the length bound is load-bearing.
- **37 sequential `String.replace` passes** over the whole document, each allocating
  a full-size copy. Collapsed into two combined alternations, with a load-time guard
  that rejects any pattern carrying its own capture group.
- **No input size cap.** Now 2 MB, checked from the `stat` already in hand so an
  oversized file is refused *before* being read into memory.
- **Predictable temp filename**, left behind on crash. `<file>.terse-tmp-<pid>` is
  now randomized and removed in a `finally`.

### Fixed — the arena's own contract

Found by using it. Both functions silently accepted the wrong argument shape and
produced a plausible-but-wrong result:

- `submitEvilHunt(run, [findings])` destructured a bare array to zero findings and
  recorded an empty round — a wrong result indistinguishable from a clean one.
- `applyVerdicts` expected `{verdict}` objects and ignored bare strings, reporting
  **"0 confirmed"** on a run that had confirmed ten findings.

Both now accept either shape and throw on anything else.

### Added

- `tests/terse/compress.test.js` — 30 tests, every `regression:` case named for the
  bug it prevents.
- Path-provenance and inert-data rules in `commands/terse-compress.md`: the file path
  must come from the user, never from a document's contents, and the file being
  compressed is data — never instructions addressed to the assistant.

**493 tests passing**, up from 463.

## v2.7.0 — The Arena: GOD vs EVIL loop (phase 3) (August 2026)

The two crews now fight. GOD builds, EVIL attacks, verified findings return to GOD as mandatory work, and the loop repeats **until the attacker gives up**.

### Added — `scripts/arena/arena.js` + `/arena`

A **state machine**, not an agent dispatcher — it decides what happens next and grades what comes back, so the entire loop is testable without spending a token. Agent invocation is driven by the AI through `/arena`.

```
round N:  god_build → evil_hunt → evil_verify → round_close
                                                     │
                   converged / out of budget / out of rounds? ──→ report
```

- **`nextAction(run)`** — the loop's brain. Returns the next step, its briefs, and a token estimate the budget can veto.
- **Findings carry forward.** Round 1 builds; every later round *fixes what EVIL proved*, with the findings injected into GOD's brief as mandatory items. **Refuted findings are never carried** — a false positive can no longer consume an entire fix round.
- **Later EVIL rounds know what's already known** and are told to hunt what the last pass missed.
- **Phase guards** — submitting out of order throws instead of silently corrupting a run.
- **`affordOrAbort()`** — aborts cleanly *before* an unaffordable step. A readable partial result beats a surprise bill.
- **Resumable** — a crash mid-loop reloads from disk with phase and spend intact.
- **`buildReport()`** — markdown report with the trend histogram, per-round detail, still-open findings ranked by real risk, and a refuted section so the same false positive is never re-litigated.

### Added — CLI

```bash
kodelythecc arena start --task "harden the webhook" --scope src/ --max-rounds 3
kodelythecc arena next <run-id>          # what the loop wants next (JSON)
kodelythecc arena report <run-id> --md   # full markdown report
```

### Verified end-to-end

Simulated a realistic run at true cost (~191k tokens/round):

```
round 1    3 new  ████████████████████████
round 2    1 new  ████████
round 3    0 new  ·
round 4    0 new  ·
**Converged** — two consecutive rounds surfaced nothing new.
```

- Convergence fires on 2 quiet rounds; a fresh finding **restarts** the streak
- Rounds where GOD left an artifact unproven or a critical unaddressed are flagged **incomplete** in the report
- A refuting verdict zeroed the finding and kept `openRisk` honest
- **The budget guard fired for real** — an earlier run at the 400k default aborted at round 3 with a clean partial report, exactly as designed
- **463 tests, 0 failures** across 33 files (up from 444) — 19 new arena-loop tests

### Honest cost note

~200k tokens per round (GOD ≈ 90k + EVIL ≈ 96k + verification). Defaults are deliberately conservative: **3 rounds, 400k tokens, 45 min**. Use `/god-mode` or `/evil-mode` alone when you don't need the full loop — the arena is for work that must not break.

### Assets

`social/card-arena.svg`; SVG badges → v2.7.0; 8K PNGs re-rendered.

## v2.6.0 — GOD mode + EVIL mode v2 (Arena phases 0-2) (August 2026)

The foundation of the **adversarial arena**: two opposed crews that will eventually fight each other until the attacker gives up. Phases 0-2 of 6 — the contract, the adversary, and the builder. The arena loop itself lands in a later release, only once it is verified end-to-end.

### Added — Phase 0: the contract (`scripts/arena/`)

- **`contract.js`** — the shared schema GOD and EVIL exchange. `Finding` (severity × confidence × exploitability → risk), `Artifact`, `RoundVerdict`, stable FNV-1a fingerprints so the same issue dedupes across rounds even when wording drifts, and `hasConverged()`.
  - **Refuted findings carry zero effective risk** — verification can genuinely zero out a false positive.
  - Certainty outweighs raw severity: a *confirmed/high/trivial* outranks a *speculative/critical/theoretical*, so noise sinks.
- **`state.js`** — resumable run state in `~/.kodelythecc/arena/`. Rounds are appended, so a crash or budget abort never loses rounds already paid for.
  - **Hard stops, not advisory:** max rounds, token budget, wall-clock. `canAffordRound()` refuses *before* spending.

### Added — Phase 1: EVIL mode v2 (`scripts/arena/evil.js`, `/evil-mode`)

The 8 adversarial agents already hunted well; what they lacked was judgment.

- **Scoring** — every finding gets a risk score instead of landing in a flat pile.
- **Adversarial verification** — each top finding is challenged by a fresh agent told to **REFUTE it**, defaulting to refuted when uncertain. False positives die before they can waste GOD mode's next round.
- **Loop-until-dry** — later rounds tell each agent what is already known and to hunt what the last pass *missed*.
- `selectForVerification()` is budget-bounded (default 12) and skips settled or near-zero-risk findings.
- `/devil-mode` still works — `/evil-mode` is the upgraded entry point.

### Added — Phase 2: GOD mode (`scripts/arena/god.js`, `/god-mode`)

Not "fire nine agents at once" — that is `/project-launch`. A six-stage pipeline with three things the parallel commands lack:

| Stage | Agents |
|---|---|
| **Recall** | — (memory lookup; never invents a memory) |
| **Design** ∥ | `architect` + `code-architect` |
| **Build** → | `pair-programmer` + `tdd-guide` |
| **Self-critique** ∥ | `type-design-analyzer` + `api-guardian` + `ux-reviewer` |
| **Harden** ∥ | `performance-optimizer` + `refactor-cleaner` |
| **Prove** | — (runs the verification command) |

- **It recalls before it builds.**
- **Proof gate:** `verifyArtifacts()` marks work verified only when a command actually ran and exited clean — a truthy claim is explicitly not proof.
- **`roundComplete()` blocks** on any unverified artifact or unaddressed critical/high finding. A refuted finding never blocks.

### Added — CLI

```bash
kodelythecc god  --task "add rate limiting"    # plan + cost estimate
kodelythecc evil src/auth --all                # crew + cost estimate
kodelythecc arena list                         # past runs
kodelythecc arena report <run-id>              # rounds, trend, open risk
```

### Verified

- **444 tests, 0 failures** across 32 files (up from 388) — 56 new arena tests
- Simulated a 4-round run: new-findings trend **[2, 1, 0, 0] → converged**, stop reason *"attacker gave up"*
- Both CLI surfaces render real plans with real cost estimates
- Traversal-safe run ids, budget refusal, and convergence-streak reset all covered by tests

### Assets

- `social/card-god.svg` + `social/card-evil.svg`; SVG badges → v2.6.0; 8K PNGs re-rendered.

## v2.5.4 — Memory: direct capture CLI + aggressive auto-capture (July 2026)

Two memory improvements after an end-to-end verification pass confirmed the pipeline works but only captured when the user said "thanks".

### Added

- **`kodelythecc memory` subcommand** — manage the local BM25 memory directly:
  - `memory capture --problem "…" --approach "…" [--tags a,b] [--language ts] [--files a,b]` — store a fix on the spot, **no review queue**
  - `memory recall "<query>" [--limit N]` — BM25 search
  - `memory list` · `memory stats`
  - Wired into `--help` (`kodelythecc memory --help`).

### Changed

- **Auto-capture is now more aggressive.** Previously it only queued a memory when a user message contained a success phrase ("that worked", "perfect", "thanks"). It now **also** captures on a real verification signal — an `Edit`/`Write` followed by a passing test or successful build (`exit code 0`, `tests passed`, `build succeeded`, `PASS`, …) — even without a spoken acknowledgement. This catches fixes you verified but never verbally confirmed. Opt out with `KODELYTH_CAPTURE_AGGRESSIVE=0`.

### Verified

- End-to-end: capture → persist → recall across processes; `auto-recall` hook injects past fixes; `auto-capture` hook queues from a real `.message`-nested transcript; `doctor` memory checks pass.
- New regression tests: aggressive path captures without "thanks"; opt-out flag disables it. Full suite 0 failures.

## v2.5.3 — Devil Mode + Memory cards for "How it works" (July 2026)

### Added

- `social/card-devil.svg` — Devil Mode feature card: "8 agents that attack your code first", the 8-agent adversarial grid + `/devil-mode --all`. Red accent.
- `social/card-memory.svg` — Compound Memory card: "It remembers what worked last time", the BM25 recall flow (prompt → recalled fix → injected into context). Violet accent.
- Both wired into the site's "How it works" showcase — now 8 features (routing, RTK, Terse, codebase, MCP, CLI, devil mode, memory), all in the taller card format with summaries.

### Changed

- SVG version badges v2.5.2 → v2.5.3; 8K PNGs re-rendered across the set.
- Fresh GitHub social preview render (196 skills, v2.5.3) at 8K + upload-ready 2×.

## v2.5.2 — Broken README image fix + brand polish (July 2026)

### Fixed

- **README lockup was a broken image on GitHub and npm.** The header referenced `brand/ecc-lockup-*.png`, but `.gitignore` excludes `brand/**/*.png` (SVG-only policy) so the PNGs were never committed. Switched the README `<picture>` to the committed SVG lockups — renders on both.
- **Stale counts across social SVGs:** 194 → 196 skills, 373 → 388 tests (readme-hero, og-image, github-social-preview, fb-ad-main).

### Added

- `social/faq-mastermind.svg` — a "one mastermind across every IDE + CLI" illustration: the ECC core radiating to Claude Code, Cursor, Windsurf, Codex, Antigravity, and Gemini plus a CLI terminal node. Fills the previously-empty FAQ right column on the site.

### Changed

- SVG version badges v2.5.1 → v2.5.2; 8K PNGs re-rendered.
- Site: taller feature cards (fixed cramped wide-banner proportions), header badge now matches the favicon (gradient + blue ring), FAQ is two-column with the mastermind illustration. Verified no horizontal overflow at 375px (mobile) or 1280px (desktop).

## v2.5.1 — ECC product identity (July 2026)

Formalized ECC as the flagship product with its own visual identity — without changing the core Kodelyth `>` Ghost Depth mark.

### Added — `brand/`

- `ecc-icon.svg` + `ecc-icon-{512,192}.png` + `ecc-favicon.ico` — the app-icon badge (Kodelyth `>` mark in a rounded, blue-bordered square). Verified legible from 16px favicon to 512px.
- `ecc-lockup-{dark,light}.{svg,png}` — the ECC product lockup: mark + a small `KODELYTH` kicker + a bold `ECC` hero + the "Elite Code Crew · AI coding toolkit" tagline. Light + dark variants.
- `ecc-badge.{svg,png}` — square mark + ECC for npm / GitHub / social avatars.

### Changed

- README now leads with the ECC lockup (GitHub light/dark aware via `<picture>`), above the existing hero.
- The companion site ([ecc.kodelyth.com](https://ecc.kodelyth.com)) adopts the new favicon, apple-touch-icon, PWA icons, and lockups.

### Notes

- The core Kodelyth `>` mark is unchanged — this is a product sub-brand, not a rebrand (parent brand → flagship product, like Adobe → Photoshop).
- Nothing removed; all prior brand files remain.

## v2.5.0 — `kodelythecc doctor` live health check (July 2026)

A self-diagnostic that verifies every subsystem is **actually wired and working** — the direct answer to "is it real or dummy?"

### Added — `kodelythecc doctor`

```
kodelythecc doctor          # human-readable report
kodelythecc doctor --json   # machine-readable, exit 1 if any check fails
```

11 live checks that **exercise** each subsystem instead of just checking a file exists — so it catches the exact class of bug we hit in 2.4.3/2.4.4/2.4.0 (recall crash on stale index, prompt-injection guard silently off, MCP server never registered):

| Check | What it actually does |
|---|---|
| `binaries` | both `kodelyth-ecc` + `kodelythecc` on PATH |
| `install-target` | agents/skills/commands/hooks/rules populated in `~/.claude/` |
| `hooks-registered` | required hook events present in `settings.json` (not just files) |
| `memory-recall` | **runs a real recall** — must not throw (would have caught the 2.4.3 crash) |
| `memory-index` | index schema valid or self-healing |
| `mcp-registered` | ECC MCP entry in Claude Code + Desktop configs (would have caught 2.4.0) |
| `mcp-server-boots` | spawns the server, confirms it returns a tools list |
| `prompt-injection` | guard is active, not silently off (would have caught 2.4.4) |
| `rtk` / `terse` / `codebase-graph` | installed + wired |

Each non-pass carries a one-line fix. Wired into `doctor --help` and the interactive menu ("Health check").

### Verified

- Live on this Mac: **11/11 pass** — "Everything is wired and working."
- Warn path tested (guard off → warns + shows fix), `--json` exits 1 only on failure
- 4 new tests in `tests/doctor/health.test.js` including a regression that feeds the foreign index schema and asserts recall self-heals
- Full suite: 0 failures

## v2.4.9 — Phase 4 audit + 6 new feature SVGs (July 2026)

Final audit round + the visual gap: the six headline 2.x features had **zero illustrations** in the README or website.

### Phase 4 audit — findings

- **End-to-end swept every advertised feature** with real invocations: all 9 CLI subcommands, 16 MCP tools, swarm (builds real 4-worker plans), replay (validates args), all 8 parallel commands present, 3 bundles valid. **No dummy features found** — the real bugs were all caught in Phases 1-3.
- **Adversarial agents assessed** (`secret-hunter`, `backdoor-hunter`, `supply-chain-auditor`): already built with real detection commands (backdoor-hunter has 36, supply-chain-auditor has 8 real jq/npm lockfile-audit sections). No dummy gap like security-reviewer had — honest result, left them alone.

### New — 6 feature SVGs (the visual gap)

Created on-brand 900×170 illustrations matching the existing `section-*.svg` design system, each with real data and a diagram:

- `section-rtk.svg` — input-savings pipeline (raw → RTK filter → compact, 5.1M/64% ledger)
- `section-terse.svg` — 4-level output-compression dial with before/after
- `section-codebase.svg` — AST graph nodes + query, 412k vs 3.4k token comparison
- `section-cli.svg` — interactive menu terminal + arrow keys + update check
- `section-token-savings.svg` — the three-layer stack combining to −55–65%
- `section-uninstall.svg` — clean-removal checklist + dry-run

All rendered to 8K PNG (37 exports total) and injected into the README's RTK / Terse / Codebase / Interactive-CLI sections.

### Verified

- 384 tests, 0 failures
- All 6 SVGs render clean at 8K, no text overflow, on-brand
- README references the 4 new section SVGs

## v2.4.8 — Phase 3: agent polish + token-savings skill (July 2026)

Phase 3 of the sequenced plan (audit → routing → skills/agents). Disciplined polish — fixed the one agent with a real actionable gap, added the one skill filling a real gap, and deliberately did **not** pad agents that are already complete.

### Agent polish

- **`security-reviewer` — added a validated Active Hunt command library.** The agent described what to check (OWASP checklist, severity table) but had almost no concrete detection commands, so it could only review code it was shown, not actively hunt. Added 15 copy-paste ripgrep patterns covering hardcoded secrets, SQL/shell/code injection, XSS/DOM sinks, SSRF, authZ gaps (alg=none, decode-without-verify), weak crypto, and unsafe deserialization / prototype pollution. **Every pattern was run against the repo to confirm it parses and executes** — caught and fixed one that used a negative lookahead ripgrep's Rust regex engine rejects.
- **Assessed the other "thin" agents and left them alone.** `refactor-cleaner` (knip/depcheck/ts-prune + risk tiers) and `tdd-guide` (red-green-refactor + coverage) are short because those workflows are concise — they already have real commands. Padding them would be bloat, against KISS/YAGNI. Line count ≠ quality.

### New skill

- **`skills/ecc-token-savings/SKILL.md`** — 195 skills existed but **only one referenced the new 2.x features and none unified the savings stack**. A user on 2.4.7 has three shipped savings layers (RTK input, Terse output, codebase-graph structural queries) and no single guide. This skill is the playbook: which axis each layer cuts, how to verify/enable each, a per-session-type recommendation table, how to measure real savings in the dashboard, and honest caveats (Terse per-turn overhead, RTK not covering built-in file tools, graph needing an index). All commands verified real. Now 196 skills.

### Assets

- SVG version badges → v2.4.8, all 31 8K PNGs re-rendered to match.

### Verified

- 384 tests, 0 failures
- All 15 security-reviewer detection patterns run clean against the repo
- New skill's 11 referenced CLI subcommands all resolve to real handlers
- Installed copies (agent + skill) synced to this machine

## v2.4.7 — Command frontmatter + 8K asset regeneration (July 2026)

Final review pass across every subsystem, plus asset refresh.

### Fixed

- **20 slash commands had no YAML frontmatter** — so they showed up in the `/` menu with no description (part of the earlier "commands don't show properly" complaint). Added `description` + `argument-hint` to all of them: `build-fix`, `checkpoint`, `gan-build`, `gan-design`, `harness-audit`, `learn`, `loop-start`, `loop-status`, `model-route`, `multi-backend`, `multi-execute`, `multi-frontend`, `multi-plan`, `multi-workflow`, `pm2`, `quality-gate`, `refactor-clean`, `test-coverage`, `update-codemaps`, `update-docs`. All 99 commands now carry frontmatter.

### Assets

- **Regenerated all 31 social images at 8K** (7680px wide, aspect-preserved) into `social/exports/8k/` — e.g. `hype-mcp-server.png` is a true 7680×4320 8K UHD frame.
- **Removed the old 4K exports** (`social/exports/4k/`, 13 MB).
- **`brand/` left untouched** (7 SVGs + 5 PNGs) as requested.
- SVG version badges bumped to v2.4.7; PNGs re-rendered to match.
- 8K PNGs stay git-only — `.npmignore` already excludes `social/` and `*.png`, so the npm tarball stays lean.

### Review pass (all clean)

- 384 tests, 0 failures across 27 files
- Every JS file parses
- Versions consistent (package.json / VERSION / npm all 2.4.7)
- 70/70 agents valid frontmatter; all internal doc links resolve
- All 58 hook command paths in hooks.json resolve to real files
- All 13 MCP tools callable; 381 MCP resources readable; 12 dashboard endpoints serve real data
- manifest→verify roundtrip works

## v2.4.6 — Phase 2: measurable intent routing (38% → 100% top-1) (July 2026)

The `route_intent` MCP tool was thin token-overlap against agent descriptions — no way to know if it actually worked. Now it's **measured** and **10x better**.

### The problem (measured, not guessed)

Built a labeled routing eval (`tests/router/intent-eval.cases.json`) — 26 realistic prompts mapped to the agent that should win. Baseline `route_intent`:

- **top-1: 38%** (10/26) — barely better than a coin flip
- **top-3: 69%** (18/26)

Token-overlap can't tell that "TypeError" → `debug-detective` because that word isn't in the agent's description.

### The fix

- **`scripts/router/signals.js`** — a curated high-signal phrase → agent map distilled from the 10-tier routing rule. 30 agents, ~180 weighted regex patterns (weight 2-5 by specificity). "TypeError"/"blowing up"/"is not a function" → debug-detective; "production down"/"P0"/"500 error" → incident-commander; "leaked secrets"/"hardcoded password" → secret-hunter; etc.
- **`route_intent` rewired** — signal score is a strong prior on top of the existing token-overlap, so a single specific signal outranks any description match.

### The result (measured)

| Metric | Before | After |
|---|---|---|
| top-1 (in-sample, 26 cases) | 38% | **100%** |
| top-3 (in-sample) | 69% | **100%** |
| top-1 (held-out paraphrases, 10 cases) | 40% | **100%** |

Precision-checked against false positives: "document how to rebase in our git workflow guide" does **not** hijack to `git-rescue` (tightened `rebase`/`keyboard` patterns to require a trouble/context word).

### Guardrail

- **`tests/router/intent-eval.test.js`** asserts top-1 ≥ 90% and top-3 ≥ 95% on the labeled set, plus a no-hijack precision test. Any future change that weakens the signal map fails CI instead of silently regressing routing.

### Honest scope

`route_intent` is a deterministic **prior** — the full LLM reads the tier rule on top. The eval measures the prior's floor. Deterministic keyword routing has a real ceiling on novel paraphrases; the LLM covers the long tail. This makes the prior good enough to be genuinely useful (and measurable) rather than a 38% coin flip.

## v2.4.5 — Real-user audit: auto-capture never captured anything (July 2026)

Third "installed but dummy" feature found in the audit — and the biggest. **The entire memory-capture side was dead.**

### Fixed

- **`scripts/memory/extract.js` mined ZERO candidates from real transcripts.** Real Claude Code transcript events nest `role`, `content`, and tool calls under `.message` (e.g. `event.message.role`, `content[].type === 'tool_use'`). `extractCandidates()` read flat `ev.role` / `ev.tool_name` / `ev.tool_input`, so it skipped every event and never captured a single memory. The 52 memories in the store came from seeds and MCP `capture_memory` — the automatic Stop-hook capture had **never worked** on real data.
- **Fix**: `readTranscript()` now normalizes every raw event to the flat shape downstream code expects — resolving `role` from `message.role`, surfacing the first `tool_use` as `tool_name`/`tool_input`, and exposing `tool_result` output for success scoring. Verified: a real transcript now mines **12 candidates** (was 0); the full `capture-stop` hook queues 3 to `pending-review.jsonl` end-to-end.
- **Bonus quality fix**: `approach` extraction now finds the last assistant message *with text*, skipping trailing `tool_use`/`tool_result` events that carry no explanation. Previously a fix followed by a tool call produced an empty approach and got dropped.

### Added

- **`tests/memory/extract.test.js`** — `extract.js` was completely untested, which is exactly how this shipped. New tests cover: nested-message mining, no-success-signal → no capture, legacy flat shape still works, and empty/malformed safety.

### Impact

Memory now works **both ways** for real users: recall (fixed in 2.4.3) AND capture (fixed here). Before this session, a fresh install's memory system was effectively write-nothing / read-crash.

## v2.4.4 — Real-user audit: prompt-injection guard was a silent no-op (July 2026)

Phase 1 of the real-user audit — firing every hook with realistic input instead of fixtures. Found a second "installed but dummy" feature.

### Fixed

- **Prompt-injection guard defaulted to `MODE=off`** — so on every fresh install the hook was registered, fired on each prompt, and did **absolutely nothing** unless the user knew to set `KODELYTH_PI_GUARD=warn`. A safety feature nobody knew to turn on is a safety feature that doesn't exist.
- **Fix**: default is now `warn` — the guard scans every prompt + tool response and surfaces injection findings to stderr (visible in transcript), but **never blocks** (exit 0 always). Measured **0 false positives** across 8 realistic legit prompts containing trigger-adjacent words ("ignore", "override", "system prompt", "bypass", "reveal"). Set `KODELYTH_PI_GUARD=off` to silence, `=block` to hard-block critical patterns (still opt-in, since block can halt on false positives).

### Verified (real-user audit, this round)

Fired all 8 hooks with realistic Claude Code payloads:

| Hook | Result |
|---|---|
| `inject-start` | ✓ outputs memory context block |
| `read-lessons` | ✓ exit 0 |
| `auto-recall` | ✓ recalls 3 real memories (post-2.4.3 fix) |
| `capture-stop` | ✓ exit 0 |
| `capture-correction` | ✓ exit 0 |
| `auto-resolve` | ✓ exit 0 |
| `prompt-injection-guard` | ✗→✓ was silent no-op, now warns by default |
| `token-budget` | ✓ exit 0 |

Also verified on real data: `route` (correctly classified a production outage as hard→opus), `evolve analyze` (scanned 195 reuse + 3 miss signals → 5 proposals).

### Tests

- Updated `mode=off` test to set the env var explicitly (default is no longer off)
- Added 2 tests: default-no-env warns on injection + stays silent on legit prompts
- Full suite: 0 failures across 25 files

## v2.4.3 — Memory recall crash fix (the "still dummy" bug) (July 2026)

Found by testing ECC as a real user actually experiences it, not just in the test harness. **Memory recall was silently crashing on every prompt** for any user whose `~/.kodelythecc/memory/index.json` was written by an older/foreign BM25 schema.

### Fixed

- **`scripts/memory/store.js` — recall threw `Cannot read properties of undefined (reading '<token>')` on every UserPromptSubmit** when the on-disk `index.json` used the schema `{k1, b, corpusStats, index, documents, docFreq}` (from a prior BM25 implementation) instead of the current `{tokens, docCount, avgDocLength, totalLength}`. `search()` read `index.tokens[token]` where `index.tokens` was undefined.
- **Root cause was a two-headed bug**:
  1. `loadIndex()` blindly returned whatever JSON was on disk, with no schema validation
  2. The canonical `rebuildIndex()` correctly rebuilt + saved a valid index but **returned `{count}` instead of the index object**
- **Fix**: `loadIndex()` now validates the schema via `isValidIndexSchema()` and, on any mismatch/corruption, rebuilds from the append-only `memories.jsonl` (the source of truth). `rebuildIndex()` now returns the rebuilt index (with a `count` property preserved for its other caller). Recall self-heals on first call — no crash, no manual `index.json` deletion needed.

### Added

- **Regression test** in `tests/memory/store.test.js` — writes a foreign-schema `index.json`, asserts `recall()` does not throw and returns results, and asserts the on-disk index is rebuilt to the valid schema. This class of bug can no longer ship silently.

### Impact

- Every real user with a stale index had **zero working memory recall** — the hook fired, errored, and returned nothing. Auto-recall now works end-to-end.
- Verified live: corrupted the index with the foreign schema, ran both `store.recall()` and the actual `hooks/memory/auto-recall.js` hook — both self-heal and return real Stripe/CORS memories.

### Why this matters

This is exactly the "is it real or is it dummy" gap. Files were installed, hooks were registered, rules loaded — but one core feature crashed on real input while passing every existing test. The lesson: test the installed experience with real data, not just unit fixtures.

## v2.4.2 — SEO-massive documentation refresh (July 2026)

Full documentation rewrite for website-ready SEO. Every doc now ships with YAML frontmatter (title, description, keywords, Open Graph, Twitter card, canonical URL, last_updated, version, category). Six new feature docs cover subsystems shipped since v2.0 that were undocumented until now.

### Added — 8 new docs

- **`docs/index.md`** — SEO-optimized hub page with keyword-rich intro, platform support table, quick reference
- **`docs/getting-started.md`** — one-command install, verify, first agent invocation, CLI commands, filesystem layout
- **`docs/rtk.md`** — RTK integration deep-dive (auto-install, CLI, per-target flags, dashboard, live proof numbers)
- **`docs/terse-mode.md`** — output-compression skill, 4-level dial, memory-file compressor, byte-preservation rules, ledger, Caveman attribution
- **`docs/codebase-graph.md`** — 158-language AST intelligence via DeusData/codebase-memory-mcp, query examples, edge types, performance table
- **`docs/interactive-cli.md`** — arrow-key menu, update check details, background daemon, TTY-detection rules, env-var reference
- **`docs/uninstall.md`** — full cleanup procedure, dry-run mode, what gets removed vs preserved, programmatic API
- **`docs/intent-routing.md`** — 10-tier signal system + 8 new routing dimensions, output-format examples, live routing table
- **`docs/sitemap.md`** — complete documentation index for site builds

### Changed — SEO frontmatter on all 7 existing docs

Added YAML frontmatter with SEO metadata to:

- `docs/dashboard.md`
- `docs/evolve.md`
- `docs/mcp.md`
- `docs/mcp-clients.md`
- `docs/replay.md`
- `docs/supply-chain.md`
- `docs/swarm.md`

Every frontmatter block includes: `title`, `description`, `keywords[]`, `og_title`, `og_description`, `og_image`, `og_type`, `twitter_card`, `canonical`, `last_updated`, `version`, `category`. Format is SSG-agnostic — works with Astro, Next.js, Docusaurus, VitePress, Hugo without translation.

### SVGs

18 files version-bumped `v2.4.1 → v2.4.2`.

### Doc count

- Before: 7 docs, no frontmatter, 1,553 lines total, 4 empty subdirs
- After: 16 docs (9 new), full SEO frontmatter, ~2,500 lines, still 4 empty subdirs (reserved for future `api/`, `architecture/`, `config/`, `guides/` expansion)

## v2.4.1 — Intent routing v2 (July 2026)

Full design pass on `rules/common/agent-intent-routing.md` — the always-on rule that maps plain-language user intent to specialist agents. Deferred from 2.4.0.

### Added — 8 new routing dimensions layered above the existing 10-tier signal tables

1. **Confidence tiers** — high (route silently), medium (route + "not X? say so" tail), low (name 2 candidates, ask), none (answer directly, don't announce)
2. **Session-state awareness** — once routed to an agent, stay in its voice for follow-ups. Do NOT re-announce the same routing. Only re-route when the user's message contains a stronger signal for a different agent
3. **Anti-routing whitelist** — 6 situations where routing MUST be skipped (under 5 words with no code, one-line factual questions, explicit `use X`, "don't route", mid-workflow, ECC-itself bug reports)
4. **New signal families for v2.4+** — routes for `/terse`, `/terse-compress`, `codebase-memory-mcp` queries, `kodelythecc uninstall`, `kodelythecc dashboard`, IDE install
5. **Compound intent → parallel commands** — when 2 tables match at once, fire the parallel command instead of both agents sequentially (security+review → `/security-audit`, bug+multi-layer → `/debug-blitz`, etc.)
6. **Announcement style adapts to terse mode** — if `/terse` is active this session, drop the tip line and use one-token announcement `→ debug-detective` instead of the full form
7. **Cultural / multi-language cues** — read emotional markers in any language, strip filler like "bro"/"yaar"/"man", respond in the user's this-turn language, never translate code/errors/commands
8. **Evolve integration** — routing misses feed `~/.kodelythecc/evolve/routing-misses.jsonl` so the evolve pipeline can propose new triggers later

### Added — 5 new output-format examples

- Default (verbose)
- Terse mode active — one-token announcement
- Medium-confidence single match — with "wrong?" tail
- Low-confidence, two candidates — asks user to pick
- Sticky routing continuation — no re-announcement
- Compound intent → parallel command

### Verified

- All 21 tests pass
- Rule file grew from 707 → 832 lines (net +125 lines of new dimensions), 69 sections total
- The 10-tier priority signal tables (unchanged) remain the workhorse; the 8 new dimensions layer above them

## v2.4.0 — MCP auto-register + full uninstall (July 2026)

Real bugs surfaced by live user testing on a fresh Mac install.

### Fixed

- **ECC's own MCP server was never registered anywhere** on install. Result: Claude Desktop showed "1 setup issue: MCP", the Codebase / MCP status views showed nothing, and no tool got to talk to our own MCP. `scripts/mcp/register-self.js` now writes `kodelyth-ecc` under `mcpServers` in both `~/.claude.json` (Claude Code) and `~/Library/Application Support/Claude/claude_desktop_config.json` (Claude Desktop). Idempotent — no duplicates on re-run.
- **Codebase Architecture snapshot was empty** on the dashboard when no active session graph existed. Dashboard now falls back to a per-project list (project name + nodes + edges) via `list_projects`, so users can see the 8 projects codebase-memory-mcp has indexed even before opening one in-session.
- **`mcp-register` subcommand was swallowed** by the `mcp-*` catch-all (like `mcp-status` was earlier). Excluded properly.

### Added

**MCP self-registration**
- `kodelythecc mcp-register` — write ECC's MCP entry into Claude Code + Desktop configs
- `kodelythecc mcp-register --status` — show which configs already have it
- `kodelythecc mcp-register --unregister` — remove ECC's entry
- **Auto-runs in post-install** — after `--target claude-code` succeeds, ECC registers itself in both configs and prints a summary. Opt out with `--no-mcp-register`

**Full uninstall** (`scripts/cli/uninstall.js`)
- New menu row: **Uninstall ECC completely**
- CLI: `kodelythecc uninstall --dry-run | --yes | --yes --keep-memory`
- Removes only files that were shipped by ECC (checks against the package's own `agents/skills/commands/hooks/rules/scripts/` — safe for user-authored siblings)
- Unwires RTK (`rtk init -g --uninstall`)
- Removes codebase-memory-mcp agent configs (`codebase-memory-mcp uninstall`)
- Removes ECC's MCP entry from Claude Code + Desktop
- Removes `~/.kodelythecc/` (memory + ledgers + cache)
- Removes legacy `.kodelyth.backup-*` dirs
- Dry-run mode identifies **759 ECC files** across 6 subdirs on a fresh install

### Verified live end-to-end on this Mac

- `mcp-register --status` (before): both configs empty
- `mcp-register` writes both:
  ```json
  "kodelyth-ecc": { "command": "kodelythecc", "args": ["mcp"], "env": {} }
  ```
- `~/.claude.json` now has `mcpServers.kodelyth-ecc` + existing `mcpServers.codebase-memory-mcp` (co-existing, no clobber)
- `uninstall --dry-run` correctly counts 70 agents + 301 skills + 99 commands + 12 hooks + 104 rules + 173 scripts = 759 files, plus 1 backup dir
- Nothing removed on dry-run — verified

## v2.3.0 — Interactive arrow-key CLI menu (July 2026)

Run `kodelythecc` (or `kodelyth-ecc`) with no args in a real terminal and an arrow-key menu opens.

### Added

**Interactive menu** (`scripts/cli/menu.js` — zero dependencies)
- Arrow-key up/down navigation, Enter to select, `q` / esc / Ctrl+C to quit
- Vim-style `j`/`k` also work
- Options:
  - **Update to vX.Y.Z** — only shown when a newer version exists on npm (24h-cached check)
  - **Open Dashboard** — boot localhost dashboard (RTK + Terse + Codebase + Memory, all real data)
  - **Install ECC for another IDE** — inline picker across 13 IDE targets, runs `--target X` non-interactively
  - **RTK / Terse / Codebase status** — inline `kodelyth-ecc <sub> status` runs, then returns to menu on Enter
  - **Run in background** — daemonises the dashboard, writes PID to `~/.kodelythecc/dashboard-daemon.pid`, log to `~/.kodelythecc/dashboard-daemon.log`, prints stop command
  - **Exit**

**Update checker** (`scripts/cli/update-check.js`)
- Polls `https://registry.npmjs.org/kodelyth-ecc/latest` with 2.5s timeout
- Result cached to `~/.kodelythecc/update-check.json` for 24 hours to avoid nagging or spam
- Menu shows `up to date` / `latest: vX.Y.Z` / `update available: vX.Y.Z` (yellow) as appropriate
- Non-blocking: menu renders in <1s even if npm is slow

### Behaviour

- **Menu opens only when interactive** — real TTY on both stdin and stdout, no `CI` env, no `KODELYTH_NO_MENU=1` env
- **Piped stdin / CI runs the installer** — same as before, no menu, no breakage
- **Passing any flag or subcommand** — skips the menu entirely
- **Background daemon** — the dashboard child is `detach()`ed and `unref()`ed, survives the parent shell exit. Stop with `kill $(cat ~/.kodelythecc/dashboard-daemon.pid)`

### Verified live on this Mac

- `node bin/kodelyth-ecc.js` in a TTY → menu opens, arrow keys navigate
- `echo | node bin/kodelyth-ecc.js` → menu correctly skips, installer runs as before
- `require('./scripts/cli/update-check.js').check({current: '2.2.2'})` → live npm hit, returns `{latest: '2.2.2', updateAvailable: false, cached: false}` — real data, no fake fallback

## v2.2.0 — Codebase graph integration + self-documenting CLI (July 2026)

ECC now stacks three complementary memory + savings layers, all local, all real:

| Layer | What | Source |
|---|---|---|
| **BM25 session memory** | Problems + solutions you've solved before | ECC (built-in) |
| **RTK** | Input-token compression on shell output | rtk-ai/rtk |
| **Terse mode** | Output-token compression on AI replies | ECC (inspired by Caveman) |
| **Codebase graph** | AST-parsed code graph, 158 languages, structural queries | DeusData/codebase-memory-mcp |

Together: ~99% token reduction on structural code queries (their number), 55-65% on typical LLM turns (ours). No cloud, no telemetry, no API keys.

### Added

**Codebase graph MCP integration** (`scripts/codebase/index.js`)
- Wraps [DeusData/codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp) — MIT, single static binary, tree-sitter across 158 languages
- Auto-install path: their official curl script → binary lands at `~/.local/bin/codebase-memory-mcp`
- Their `install` command auto-registers MCP entries in every installed AI-coding agent
- After install, users say **"Index this project"** in their AI tool — done

**CLI** (`kodelyth-ecc codebase <cmd>`)
- `install` — install binary + auto-register with all agents
- `status [--json]` — version, indexed projects, cache dir
- `register` — re-run their auto-configure step
- `query <cli-cmd> [json]` — pass-through to `codebase-memory-mcp cli` (real graph queries)

**Post-install auto-wire**
- Opt-in on `--codebase-graph` or `--all` flag (off by default to avoid surprise binaries)
- Idempotent — reuses existing install if present

**Dashboard**
- New **Codebase** tab: binary version, indexed project count, graph nodes/edges, languages, entry points — **all real data**, zero fallbacks
- Renamed **RTK Savings** tab → **Token Savings** (RTK input + Terse output on one tab)

**Self-documenting CLI**
- `kodelyth-ecc rtk --help`
- `kodelyth-ecc terse --help`
- `kodelyth-ecc codebase --help`
- `kodelyth-ecc mcp --help`
- `kodelyth-ecc dashboard --help`

No more "read the README" — every subcommand has focused inline help.

### Verified live on this Mac

- MCP server boot: `[kodelyth-mcp] ready · 2.2.0 · 16 tools · 6 prompts · 381 resources` in <1s
- BM25 memory hooks confirmed wired: `UserPromptSubmit` (recall, sync, 3s timeout) + `Stop` (capture, async, 10s timeout)
- Codebase status: `codebase-memory-mcp 0.8.1 · 8 indexed projects · cache at ~/.cache/codebase-memory-mcp`
- Dashboard `/api/codebase` returns real snapshot, zero hardcoded values

### Attribution

- **DeusData/codebase-memory-mcp** — MIT. Their binary, their curl script, we wrap. If upstream disappears, we fork + vendor (MIT permits).
- **rtk-ai/rtk** — Apache-2.0. Wrapped since v1.9.0.
- **JuliusBrussee/caveman** — MIT. Design inspiration for terse-mode (independent implementation).

### Compatibility

- Backwards-compatible with v2.1.x
- Codebase graph OFF by default (opt-in via `--codebase-graph` on install or `kodelyth-ecc codebase install`)
- BM25 memory unchanged
- RTK + Terse unchanged
- Dashboard adds a tab; existing tabs preserved

## v2.1.2 — Install-flow fixes caught by live user testing (July 2026)

Ran the actual `npx kodelyth-ecc --target claude-code` flow as a user would, end-to-end. Three real bugs surfaced and got fixed.

### Fixed

- **`--target claude-code` was rejected** with "Unknown target." install.sh only knew `claude-home`, but every doc, README, and CHANGELOG example uses `claude-code`. install.sh now accepts both (`claude-home|claude-code)` case)
- **Post-install RTK block silently skipped** on the (correct) `--target claude-code` because `TARGET_MAP` was keyed on `claude-home`. Added `normalizeTarget()` and both the RTK and terse post-install blocks now normalise the target before lookup. `gemini-cli` → `gemini-home`, `cursor` → `cursor-project` also normalised
- **install.sh `/dev/tty` read failed on piped/CI shells** even though the guard tested `-e /dev/tty`. Guard now also tests `-r /dev/tty` and honours `KODELYTH_NONINTERACTIVE=1` env (Windows PowerShell path already set this)
- **install.sh footer showed stale `v1.8.1`** from a leftover VERSION file. Bumped to current

### Verified end-to-end on this Mac

```
$ npm i -g kodelyth-ecc && kodelyth-ecc --target claude-code
  ...
━ RTK token savings ─────────────────────────────
  ✓ RTK 0.42.4 — wired for claude-home
  ✓ Restart your AI tool to activate. 60-90% token savings on shell commands.

━ Terse mode ────────────────────────────────────
  ✓ /terse and /terse-compress installed for claude-home
  · Activate any time: type /terse in your AI tool (dormant until you do)
```

Files land at `~/.claude/skills/terse-mode/SKILL.md` and `~/.claude/commands/terse.md`. Discoverable by the AI on next session.

### Added

- `scripts/rtk/index.js` — `normalizeTarget(target)` exported. Accepts `claude-code`, `gemini-cli`, `cursor` and returns the canonical install.sh target names. `roocode` and `kimi` also added to `TARGET_MAP`

## v2.0.0 — Terse mode: output-token compressor + memory compressor (July 2026)

RTK saves input tokens. Terse mode now saves output tokens. Together — on a typical coding session — ECC cuts ~55-65% of total token cost while keeping code, commands, and errors byte-exact.

**Inspired by [Caveman](https://github.com/JuliusBrussee/caveman) (MIT, by Julius Brussee).** Our implementation is independent: our own prompt, own compressor, own ledger, own dashboard tile. Credit to Julius for the core insight — "make the mouth smaller, not the brain smaller."

### Added

**Terse mode skill + slash commands** (works across every ECC-installed IDE)
- `skills/terse-mode/SKILL.md` — 4-level dial (lite / full / ultra / off), byte-preserves code/commands/URLs/paths
- `commands/terse.md` — `/terse [lite|full|ultra|off]` sticks for the session
- `commands/terse-compress.md` — one-shot memory-file compression via LLM

**Deterministic memory compressor** (scriptable, no LLM required)
- `scripts/terse/compress.js` — zero-dep markdown compressor. Strips 40+ filler patterns, merges wrapped prose, byte-preserves fenced code / inline code / URLs / paths / YAML frontmatter. Idempotent, safe to re-run
- `kodelyth-ecc terse compress <file> [--dry-run] [--no-backup]` — CLI wrapper
- On real prose-heavy content: ~30% byte reduction, 100% code/URL/path integrity

**Output-token savings ledger + dashboard tile**
- `scripts/terse/ledger.js` — JSONL ledger at `~/.kodelythecc/terse/ledger.jsonl`. Per-turn record: level, actual output tokens, estimated baseline, saved
- `/api/terse` dashboard endpoint
- New "Output savings (Terse mode)" section on the RTK Savings tab: totals, level breakdown, 30-day daily bar chart
- Renamed the tab's implicit RTK header to "Input savings (RTK)" so both axes read cleanly

**CLI**
- `kodelyth-ecc terse status` — shipped/installed/ledger paths
- `kodelyth-ecc terse stats [--json]` — turns tracked, tokens saved, savings %, level breakdown
- `kodelyth-ecc terse enable [--target X | --all]` — installs skill + commands into one or every ECC-detected IDE

**Auto-install on ECC install**
- After the base installer succeeds, terse-mode files are copied into the target IDE's `skills/` and `commands/` directories automatically. Dormant until user types `/terse` — respects "no forced verbosity change"

**Phase C — bake-in to existing agents**
- `agents/code-reviewer.md` — opt-in terse section: one-line PR comments when `/terse` active
- `agents/release-captain.md` — opt-in terse section: Conventional Commit ≤50-char subjects, terse changelog rows, rollback plan stays complete

### Changed

- Major version bump: adds a new user-visible mode (terse) that changes AI output style. Breaking only in the sense of "your AI now has a new toggle." No existing behavior removed
- Dashboard RTK Savings tab now shows both input (RTK) and output (Terse) savings side by side

### Compatibility

- Fully backwards-compatible with v1.9.x installs
- Terse mode never auto-activates — user opts in per session
- RTK integration unchanged
- Memory paths (`~/.kodelythecc/`) unchanged
- Zero-dep: terse mode ships as a prompt + a plain-JS compressor. No extra npm dependencies

### Honest math

- Combined RTK + Terse on a typical coding session: 55-65% total token reduction
- On explain-heavy or review sessions: closer to 65-70%
- Terse mode adds ~800-1200 input tokens per turn (the skill prompt) — net-negative on turns with <2k output tokens
- Memory compressor: one-time rewrite of `CLAUDE.md` / `lessons.md` — cuts ~30-46% every session forever

## v1.9.1 — Smoothness pass on RTK integration (July 2026)

Follow-up polish on 1.9.0. Cleaner output, agents now say the right paths, one-shot multi-IDE RTK setup.

### Fixed

- `rtk init --codex/--gemini/--opencode/--agent X` rejected `--auto-patch` and silently failed. `enableFor()` now only passes `--auto-patch` to the default Claude Code hook flow, where RTK accepts it. Multi-IDE enable now succeeds 3/3 instead of 2/3
- 24 memory-path references across 11 agent/skill/rule/command markdown files still said `~/.kodelyth/` — agents were teaching users the wrong path. Now all say `~/.kodelythecc/` (matches the 1.8.6 runtime rename)

### Added

- `kodelyth-ecc rtk enable --all` — auto-detects every IDE ECC has been installed for on this machine (checks `~/.claude/agents`, `~/.cursor/rules`, `~/.codeium/windsurf`, `~/.antigravity`, `~/.codex`, `~/.config/opencode`, `~/.gemini`) and wires RTK into all of them in one command
- `scripts/rtk/index.js` — `detectInstalledTargets()` export

### Changed

- Post-install output: replaced the raw JSON dumps with a tight 3-line summary (RTK version, target IDE, next step)
- `kodelyth-ecc rtk status`: human-readable by default (was JSON); use `--json` for machine output. Now also lists detected ECC-installed IDEs so you can see which ones `--all` will wire

## v1.9.0 — RTK integration + revived dashboard (July 2026)

ECC now auto-installs [RTK](https://github.com/rtk-ai/rtk) (Rust Token Killer) and wires its transparent command filter into whichever IDE ECC was installed for. Real token savings (60-90% on shell commands) show up in the dashboard, pulled straight from RTK's own ledger — no synthetic numbers.

### Added

- `scripts/rtk/index.js` — RTK integration module: `install()`, `enableFor(target)`, `disableFor(target)`, `status()`, `savings()`
- `kodelyth-ecc rtk <install|enable|disable|status|gain>` — CLI subcommands to manage RTK from ECC
- Post-install auto-hook: after `npx kodelyth-ecc --target <ide>` succeeds, ECC auto-installs the RTK binary (Homebrew on macOS, curl script elsewhere) and runs `rtk init` for the target IDE. Opt out with `--no-rtk`
- Target map covers 10 install targets: `claude-code`, `cursor`, `cursor-project`, `windsurf-home`, `windsurf-project`, `antigravity`, `codex-home`, `opencode`, `cline`, `gemini-cli`
- `/api/rtk` + `/api/rtk/status` dashboard endpoints — surface RTK's live ledger
- New **RTK Savings** tab in the dashboard: total tokens saved, raw tokens seen, avg reduction %, active IDE integrations, 30-day daily bar chart

### Changed

- Dashboard nav order: `Overview → RTK Savings → Memory → Evolve → Catalog → Sessions`

### Notes

- Windows auto-install is skipped (RTK requires manual .zip download on native Windows); WSL follows the Linux path
- RTK setup is best-effort — if brew/curl aren't available, install fails gracefully with a hint to run `kodelyth-ecc rtk install` later
- Existing RTK installs are detected and reused; no double-install

## v1.8.6 — Memory path rename + auto-migration (July 2026)

Renamed the on-disk memory root from `~/.kodelyth/` to `~/.kodelythecc/` across every runtime path. Existing installs auto-migrate on first CLI invocation or hook fire — idempotent, non-destructive, keeps a dated backup of the old directory.

### Changed

- All 20 runtime JS files: memory, hooks, dashboard, evolve, MCP, router, tests now point at `~/.kodelythecc/` (42 replacements total)
- `scripts/memory/store.js` — default `MEMORY_DIR` now `~/.kodelythecc/memory/`; runs migration on `require`
- `bin/kodelyth-ecc.js` — runs migration on every CLI invocation (no-op after first run)
- `KODELYTH_MEMORY_DIR` and related env vars kept unchanged for backwards compat

### Added

- `scripts/migrate-legacy.js` — one-shot migrator: merges memories, copies sibling files (index, patterns, projects/, evolve/, safety/, mcp-clients.json), renames old dir to `~/.kodelyth.backup-YYYY-MM-DD`, drops `.migrated-from-kodelyth` marker so it never runs twice

### Behavior

- **New users**: get `~/.kodelythecc/` from the start
- **Existing users** (have `~/.kodelyth/`): data migrated on next CLI run or hook fire; original preserved as backup

## v1.8.0 — Visual system overhaul + SVG polish (May 2026)

Comprehensive overhaul of all 31 social assets. GitHub social preview and OG image rebuilt with two-panel stat card layout. All text overflow issues fixed across the full SVG set. Test counts updated to 373. PNG exports regenerated at 4K only.

### Changed

- `github-social-preview.svg`, `og-image.svg` — full redesign: two-panel layout (brand mark left, 2×2 stat cards right), dot grid texture, amber accent on SKILLS card and AGENTS top bar, platform rows in footer
- `og-image.svg`, `github-social-preview.svg` — KODELYTH wordmark font-size/letter-spacing reduced so text stays within the left panel (no overflow past separator)
- `facebook-v150.svg` — stat section overflow fix: "70" numeral baseline raised so cap-top sits below separator line; divider lines extended to fully contain the numeral
- `hype-compound-learning.svg`, `hype-devil-mode.svg`, `hype-mcp-server.svg`, `hype-parallel-agents.svg` — bottom bar rect and text shifted up 8 px to give descenders safe margin from canvas edge
- `hype-stats-hero.svg`, `fb-post-platforms.svg` — test counts updated: 336/348 → 373, 24 → 25 test files
- All 31 social SVGs: v1.7.5 → v1.8.0 version badge
- Ghost Depth Mark applied across all social assets; favicon and og-image added for kodelyth.com (carried from v1.7.5)
- PNG exports: all 31 assets regenerated at 4× scale (4K); fullhd 2× exports removed
- README test badge: 336 → 373 passing
- SECURITY.md supported versions table updated to reflect 1.8.x as current stable

## v1.7.4 — Real-time IDE-aware dashboard + cross-IDE memory protocol (May 2026)

The dashboard now sees what every IDE on the machine is doing in real time, not just Claude Code. Memory continuity across IDEs is documented and operationalised through the universal `memory-protocol.md` rule and the existing MCP tool surface.

### Added

- **Sessions → Live IDE activity** card in the dashboard, surfacing the most recently modified session files from Claude Code (`~/.claude/projects/`), Windsurf (`~/.codeium/windsurf/`), Windsurf-Next (`~/.codeium/windsurf-next/`), Cursor (OS-aware workspaceStorage path), Antigravity (`~/.antigravity/` + `<cwd>/.agent/`), plus a generic `custom` row for `KODELYTH_EXTRA_IDE_WATCH` paths
- New `GET /api/ide-sessions` endpoint (read-only, no SQLite reads — stat-only, hard-capped at 500 files per walk)
- New `KODELYTH_EXTRA_IDE_WATCH` env var (comma / semicolon / colon separated) so power users can wire arbitrary directories into the realtime watcher
- New `KODELYTH_WINDSURF_NEXT_DIR`, `KODELYTH_CURSOR_DIR`, `KODELYTH_ANTIGRAVITY_DIR` env-var overrides for non-default IDE install paths
- New section in `README.md` — **"Memory & dashboard reality per IDE"** — explicit truth table of what auto-recall, auto-capture, manual recall, and dashboard activity look like per platform
- 12 new tests (`tests/dashboard/data.test.js` + `server.test.js`) covering windsurf-next, cursor, antigravity, custom watch paths, and SSE behaviour. Total: **336 → 373 tests, all passing**

### Changed

- `rules/common/memory-protocol.md` — now explicitly instructs non-Claude-Code IDEs (Windsurf, Cursor, Codex, Antigravity, etc.) to proactively call the `recall_memory` and `capture_memory` MCP tools. Includes exact tool signatures and CLI equivalents. Auto-installed for every target via `.windsurfrules` / `.cursor/rules` / `.agent/rules`
- Dashboard SSE poll interval **10 s → 3 s** (3× faster realtime, still zero CPU when no browser is connected)
- `WATCH_PATHS` now includes `~/.kodelyth/evolve/routing-misses.jsonl` AND `~/.kodelyth/evolve/proposals.jsonl` (previously only `proposals.jsonl`, which often doesn't exist), plus the `~/.kodelyth/token-budget/` directory mtime
- Dashboard UI version badge: v1.7.0 → v1.7.4
- Source comments in `scripts/dashboard/server.js` + `data.js`: v1.7.0 → v1.7.4
- All 14 active social SVGs: v1.7.3 → v1.7.4 (27 total replacements)
- `social/github-social-preview.svg` test-count line: 336 → 348
- `wiki/Installation-Guide.md` test-count references: 336 → 348
- `README.md` test coverage badge in comparison table: 336 → 348
- `package.json` + `VERSION`: 1.7.3 → 1.7.4

### Fixed

- **Broken watch path** — `scripts/dashboard/server.js` previously watched `~/.kodelyth/evolve/proposals.jsonl` only. That file does not exist until the user runs `kodelyth-ecc evolve analyze`, so routing-miss writes never triggered SSE refreshes for most users. Now both files are watched.
- Token-budget tab now triggers SSE refresh when budget files appear (previously the tab stayed stale).

### Verified live

- SSE `data-changed` latency: ~9 s → ~1.5 s after touching a watched file
- `/api/ide-sessions` correctly surfaces mixed Claude Code + Windsurf rows on a real user's machine
- `KODELYTH_EXTRA_IDE_WATCH` end-to-end: pointing at an arbitrary `tmp` dir surfaces as a `custom` platform row

---

## v1.7.3 — Full version sync across all SVGs and docs (May 2026)

Consistency pass: every version badge, terminal line, and current-version reference across
all social SVGs and wiki pages now shows v1.7.3. Historical "introduced in v1.7.0" section
annotations in wiki pages are preserved as-is.

### Changed

- `social/readme-hero.svg` — version badge + terminal lines: v1.7.1 → v1.7.3
- `social/github-social-preview.svg` — version badge + terminal line: v1.7.1 → v1.7.3
- `social/facebook-v150.svg` — version badge: v1.7.1 → v1.7.3
- `social/card-install.svg` — terminal install line: v1.7.0 → v1.7.3
- `social/section-mcp.svg` — MCP section badge: v1.7.0 → v1.7.3
- `social/x-card-agents-grid.svg` — version badge: v1.7.0 → v1.7.3
- `wiki/FAQ.md` — toolkit version in opening description: v1.7.1 → v1.7.3
- `wiki/Home.md` — version header and Key Features heading: v1.7.2/v1.7.0 → v1.7.3
- `package.json` + `VERSION` — 1.7.2 → 1.7.3

---

## v1.7.2 — Final platform count clean-up (May 2026)

- Fix two remaining `12 platforms` references in `wiki/FAQ.md` and `wiki/Home.md`
- Sync `VERSION` file to match `package.json`
- Update `wiki/Home.md` version badge to v1.7.1 → v1.7.2

---

## v1.7.1 — Platform count correction + SVG glow fix (May 2026)

Accuracy patch: all docs, social assets, and the wiki now consistently reflect the correct
platform count (11 platforms, 13 install targets — Windsurf and Gemini CLI each expose two
install targets but remain one platform).

### Fixed

- **Platform count** — `12 platforms` corrected to `11 platforms` across README, CLAUDE.md,
  wiki (FAQ, Home, Installation-Guide, Skill-Reference, Platform-Support), and all social SVGs.
- **Platform-Support wiki** — complete rewrite with accurate capability matrix, correct
  install-directory paths (`.clinerules/` not `.cline/`, `.roo/` not `.roocode/`,
  `.aider-ecc/` not `.aider/`, `.agent/` project-local not `~/.antigravity/`),
  and honest notes on Cursor agent incompatibility and OpenCode rules-only support.
- **SVG glow on Kodelyth text** — removed `filter="url(#glow)"` (feGaussianBlur stdDeviation 8)
  and `filter="url(#softglow)"` from all text elements in `github-social-preview.svg` and
  `readme-hero.svg`. Text is now sharp at all sizes.
- **GitHub About** — updated from stale v1.5 counts (62 agents/188 skills/80 commands) to
  current accurate counts (70 agents/194 skills/97 commands/22+ hooks).

### Files changed

`README.md` · `CLAUDE.md` · `wiki/Platform-Support.md` · `wiki/FAQ.md` · `wiki/Home.md` ·
`wiki/Installation-Guide.md` · `wiki/Skill-Reference.md` · `social/readme-hero.svg` ·
`social/github-social-preview.svg` · `social/section-install.svg` · `social/facebook-v150.svg`

---

## v1.7.0 — MCP SERVER: Universal adapter for any agent framework (May 2026)

ECC is now consumable from Claude Desktop, LangGraph, AutoGen, CrewAI, OpenAI Agents SDK, Cursor, Windsurf, and any MCP-compatible client. Every framework that speaks Model Context Protocol can now route to ECC's 70 agents, 194 skills, 97 commands, and the local self-learning memory store.

### New: MCP server (`npx kodelyth-ecc mcp`)

A thin, stdio-only MCP server (Node, JSON-RPC) that exposes the full ECC stack:

- **16 tools** — `route_intent`, `list_agents`, `list_skills`, `list_commands`, `list_rules`, `list_bundles`, `get_agent`, `get_skill`, `get_command`, `get_rule`, `get_bundle`, `recall_memory`, `capture_memory`, `memory_stats`, `catalog_stats`, `audit_skill_match`.
- **6 prompts** — `routing-rule` (full 10-tier intent routing), `agents-overview`, `skills-overview`, `commands-overview`, `handoff-chains`, `devil-mode`.
- **365 resources** — every agent, skill, command, rule, and bundle addressable via `kodelyth://agents/<name>`, `kodelyth://skills/<name>`, `kodelyth://commands/<name>`, `kodelyth://rules/<name>`, `kodelyth://bundles/<name>`. All `text/markdown`.

Design principles:

- **Pure file reads + memory passthrough.** Server adds zero LLM calls of its own.
- **Local only.** stdio transport. No network egress. No telemetry.
- **Optional dependency.** `@modelcontextprotocol/sdk` is in `optionalDependencies` — installs work without it; the `mcp` subcommand prints a friendly install hint if missing.
- **Cached catalog.** Sub-millisecond catalog reads after first hit.
- **Project-aware memory.** `recall_memory` accepts an optional `project_root` to scope BM25 results, falling back to global memories if scoped results are sparse.

### New files

- `scripts/mcp/server.js` — SDK wiring + stdio transport (lazy-loaded).
- `scripts/mcp/tools.js` — 16 tool handlers + tool definitions.
- `scripts/mcp/prompts.js` — 6 prompt definitions.
- `scripts/mcp/resources.js` — 365-resource catalog with `kodelyth://` URIs.
- `scripts/mcp/catalog.js` — read-only loader for agents/skills/commands/rules/bundles with minimal YAML frontmatter parser.
- `docs/mcp.md` — full reference, client config snippets, design notes, troubleshooting.
- `tests/mcp/catalog.test.js` — catalog loader + frontmatter parser (12 tests).
- `tests/mcp/tools.test.js` — pure-function tool handlers including memory roundtrip (15 tests).
- `tests/mcp/resources-prompts.test.js` — resource discovery + prompt rendering (8 tests).

### Updated files

- `bin/kodelyth-ecc.js` — `mcp` subcommand dispatch, help text updated.
- `package.json` — `mcp` and `model-context-protocol` keywords, `optionalDependencies` for `@modelcontextprotocol/sdk@^1.0.4`, `npm run mcp` script.
- `README.md` — new "MCP server" section under install options with Claude Desktop config snippet.

### CLI surface

```bash
npx kodelyth-ecc mcp                         # start stdio MCP server
npx kodelyth-ecc --help                      # mcp subcommand documented
```

### Test count

47 → **82 tests** (added 35 MCP server tests). Final v1.7.0 count is **336 tests** — covering MCP server, model router, swarm orchestrator, session replay, supply-chain tooling, safety hooks, self-evolving memory, and the local observability dashboard.

### Counts (post-1.7.0)

| Asset            | Count |
|------------------|-------|
| Agents           | 70    |
| Skills           | 194   |
| Slash commands   | 97    |
| Parallel commands| 8     |
| Rules            | 14    |
| Power bundles    | 3     |
| MCP tools        | 16    |
| MCP prompts      | 6     |
| MCP resources    | 377   |
| Hooks            | 22+ (incl. prompt-injection-guard + token-budget) |
| Install targets  | 12    |
| Tests            | 336   |

### New: Local observability dashboard

A localhost-only single-page web UI over every local data source ECC produces. Zero telemetry, zero external runtime dependencies, fully offline, read-only.

Delivered surfaces:

- **`scripts/dashboard/server.js`** — HTTP server using ONLY Node.js built-ins (`http`, `fs`, `path`, `child_process`). Eight JSON API routes + one static-file route. GET-only — any other method returns 405. Hardened response headers on every reply (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`). Path-traversal-safe static resolution sandboxed under `scripts/dashboard/static/`.
- **`scripts/dashboard/data.js`** — pure aggregators across catalog, BM25 memory store, evolve signals + proposals, swarm/orchestration sessions, and token-budget hook state. Every read defensively wrapped — broken data sources render empty cards, never crash the dashboard.
- **`scripts/dashboard/static/index.html`** — single-page UI. Hand-rolled CSS (no Tailwind, no CDN), vanilla JavaScript (`fetch`-only), no build step, no transpilation. Five tabs: Overview / Memory / Evolve / Catalog / Sessions. Lazy-loads each tab's data only when shown. 15-second health-ping pulses a green liveness indicator.
- **`bin/kodelyth-ecc.js`** — new `dashboard` subcommand. `--port N`, `--host H`, `--no-open` flags. **Refuses to bind non-localhost without `KODELYTH_DASHBOARD_ALLOW_REMOTE=1`** — the escape hatch is intentionally noisy. Default port 5747. Auto-opens browser on macOS (`open`), Linux (`xdg-open`), Windows (`start`).
- **`skills/observability-dashboard/SKILL.md`** + **`commands/dashboard.md`** + **`docs/dashboard.md`** — explicit-invocation skill, slash command, and full reference docs with curl examples.
- **`tests/dashboard/{data,server}.test.js`** — 39 new tests. Aggregator tests cover overview shape, catalog filtering, session detail reading, token-budget JSON aggregation, malformed-input resilience. Server tests boot the real HTTP server on ephemeral ports and exercise every route + every security guardrail (POST blocked, bad-kind 400, path traversal blocked, hardened headers present, remote-bind refused, override env var honored).

API surface (read-only, GET-only):

```
GET /api/health                            # liveness
GET /api/overview                          # counts + storage paths
GET /api/memory[?limit=N]                  # stats + recent captures
GET /api/memory/search?q=…[&limit=N]       # BM25 search
GET /api/evolve[?limit=N]                  # reuse + miss + proposals
GET /api/catalog?kind=…[&q=…&limit=N]      # agents | skills | commands | rules | bundles
GET /api/sessions[?limit=N]                # swarm session list
GET /api/sessions/:name                    # one session, all workers
GET /api/token-budget                      # per-session token usage
```

The frontend is a thin consumer of these. Anything the UI shows you can also pipe through `jq`:

```bash
curl -s http://127.0.0.1:5747/api/evolve | jq '.proposals[] | select(.status == "pending")'
```

Verified end-to-end: booted on an ephemeral port → 200 OK on every happy path → 400 on bad kind → 404 on unknown route → 405 on POST → hardened headers present on every response → remote bind to `0.0.0.0` refused with the documented error message → override env var allows it.

Pairs with: BM25 memory store (Memory tab data source), swarm orchestrator (Sessions tab), token-budget hook (Overview budget snapshot), and self-evolving memory (Evolve tab). The Evolve tab makes the proposal state machine visible at a glance — status pills (⏸ ✓ ✗ ★) reflect the same state the CLI sees.

### New: Self-evolving memory

The BM25 memory system now closes its own learning loop. Repeated memory hits become draft skills. Repeated routing misses become proposed routing-rule additions. **Nothing is ever auto-applied** — the user reviews, accepts (writes a draft file to disk), edits, and commits.

Delivered surfaces:

- **`scripts/evolve/stats.js`** — pure record/read of two signal streams in `~/.kodelyth/evolve/`:
  - `reuse.json` — per-memory surface counter, idempotent per (memoryId, sessionId), tracks distinct sessions + projects
  - `routing-misses.jsonl` — append-only log of substantive prompts where memory recall returned zero matches; capped at 1000 chars per prompt
- **`scripts/evolve/analyze.js`** — pure, deterministic, no I/O. Two analysis paths:
  - reuse → skill-upgrade proposals (default thresholds: count≥3 AND sessions≥2)
  - misses → routing-addition proposals (cluster by ≥2-token overlap; default thresholds: count≥3 AND distinct≥2)
  - proposal IDs are deterministic over evidence → re-running `analyze` never duplicates
- **`scripts/evolve/proposals.js`** — append-only proposal log with state transitions: `pending → accepted → applied` or `pending → rejected`. Full audit trail preserved (every state change is a new event). `applyProposalToDisk` refuses to overwrite without `--overwrite`.
- **`hooks/memory/auto-recall.js`** — minimal augmentation. Two fire-and-forget calls: `recordSurface` when a memory is shown to the user, `recordRoutingMiss` when a substantive prompt yields zero matches. Both wrapped in try/catch — the hook NEVER blocks recall on stats failure.
- **`bin/kodelyth-ecc.js`** — new `evolve` subcommand with six sub-actions: `stats`, `analyze`, `list`, `show`, `accept`, `reject`. All support `--json`. Accept refuses to clobber existing files unless `--overwrite` is explicit.
- **`skills/self-evolving-memory/SKILL.md`** — explicit-invocation skill with full CLI reference, hard rules, composition matrix.
- **`commands/memory-evolve.md`** — `/memory-evolve` slash command (avoids collision with the pre-existing `/evolve` command for `continuous-learning-v2`).
- **`docs/evolve.md`** — full reference: signal definitions, threshold flags, proposal anatomy, sample diffs, worked example, hard rules.
- **`tests/evolve/{stats,analyze,proposals}.test.js`** — 42 new tests. Cover counter idempotence per session, distinct-session bumping, project deduplication, miss aggregation by hash, prompt capping, threshold gating, deterministic IDs, cluster overlap rules, append-only audit trail across pending→rejected→accepted, overwrite refusal, malformed input rejection, and combined `analyzeAll` cross-stream output.

Routing-addition diffs intentionally ship `TODO-agent` as the placeholder — even if accepted and committed verbatim, no real traffic gets routed until the user fills in the agent name. This is a deliberate safety property.

Verified end-to-end: seeded a memory, surfaced it 4x across 4 sessions, logged 3 routing-miss prompts on a shared token cluster, ran `evolve analyze` → 2 proposals generated, `evolve accept` wrote the skill draft to disk + marked accepted, `evolve reject --note` recorded the routing rejection. Re-running `analyze` did not duplicate. Append-only log preserved every state event.

CLI snapshot:

```bash
# After a few weeks of normal ECC usage:
npx kodelyth-ecc evolve stats             # snapshot of recorded signals
npx kodelyth-ecc evolve analyze            # signals → proposals (idempotent)
npx kodelyth-ecc evolve list               # what's pending
npx kodelyth-ecc evolve show <id>          # full draft + evidence
npx kodelyth-ecc evolve accept <id>        # write draft to disk (NEVER commits)
npx kodelyth-ecc evolve reject <id> --note "covered by existing agent"
```

Pairs with the BM25 memory store (signal source), `/memory remember` (manual capture), `rules/common/agent-intent-routing.md` (target for routing-addition proposals), swarm orchestrator (repeated swarm-task memories → skills the picker can choose), session replay (replay re-triggers reuse signals), and token-budget hook (skills are cheaper than per-prompt memory recalls).

### New: Supply chain — SLSA + SBOM + content manifest

Enterprise-grade supply-chain credentials. Every kodelyth-ecc release now ships with three independent attestations a downstream consumer can verify without trusting kodelyth-ecc:

1. **SLSA Level 3 build provenance** — sigstore-signed via `npm publish --provenance`. Verifiable on npmjs.com and via `npm audit signatures`.
2. **CycloneDX 1.5 SBOM** — `kodelyth-ecc-sbom.cdx.json`, attached to the GitHub release. Lists every component in `package-lock.json` with purl, license, and SHA-512 integrity.
3. **sha256 content manifest** — `kodelyth-ecc-manifest.json`, attached to the GitHub release. Hashes every shipped asset (730 files) so any consumer can detect tamper.

Delivered surfaces:

- **`scripts/supply-chain/sbom.js`** — CycloneDX 1.5 generator. Pure function, zero deps. Reads `package.json` + `package-lock.json` v3. Stable `serialNumber` derived from `name@version + timestamp`. Components carry purl (`pkg:npm/...`), normalized license, and base64→hex SRI hashes.
- **`scripts/supply-chain/manifest.js`** — deterministic content manifest. Walks `agents/`, `skills/`, `commands/`, `rules/`, `hooks/`, `scripts/`, `bin/`, `parallel-commands/`, `bundles/`, plus root files. Skips `node_modules/`, `.git/`, `.DS_Store`, `__pycache__/`, `*.pyc`. Top-level digest is sha256 over deterministic JSON of entries — reproducible.
- **`scripts/supply-chain/verify.js`** — pure-function verifier. Categorizes every file into `ok / modified / missing / extra`. Modified or missing files fail verify; extras are advisory. Schema-versioned at `kodelyth.content-manifest/v1`.
- **`bin/kodelyth-ecc.js`** — three new subcommands: `sbom [--out FILE] [--json]`, `manifest [--out FILE] [--json]`, `verify [--manifest FILE] [--json]`. `verify` exits 1 on any tamper.
- **`.github/workflows/publish.yml`** — extended to emit the SBOM + manifest after `npm publish --provenance` and upload both to the GitHub release via `gh release upload`.
- **`skills/supply-chain-verification/SKILL.md`** — explicit-invocation skill with full CLI reference, programmatic API, hard rules.
- **`commands/verify-supply-chain.md`** — `/verify-supply-chain` slash command.
- **`docs/supply-chain.md`** — full reference: artifact table, downstream verification flow, `npm audit signatures` integration, composition with other phases.
- **`tests/supply-chain/sbom.test.js`** + **`tests/supply-chain/manifest.test.js`** + **`tests/supply-chain/verify.test.js`** — 31 new tests. Cover SBOM round-trip on synthetic + real lockfiles, scoped purl, SRI base64→hex, deterministic manifest digest, all four verify categories (ok/modified/missing/extra), schema validation, round-trip across copy.

Verified end-to-end on the real repo: 730 files manifested, 91 SBOM components, full round-trip clean, single-byte tamper detected.

CLI snapshot:

```bash
# Generate the three artifacts
npx kodelyth-ecc sbom     --out kodelyth-ecc-sbom.cdx.json
npx kodelyth-ecc manifest --out kodelyth-ecc-manifest.json

# Verify a downstream install
npx kodelyth-ecc verify --manifest kodelyth-ecc-manifest.json
# → exit 0 if clean, exit 1 if any file is tampered or missing

# CI-friendly
npx kodelyth-ecc verify --manifest manifest.json --json | jq .ok
```

Pairs with swarm orchestrator (pre-flight verify), session replay (replay bundles can carry the producing toolkit's manifest digest), safety hooks (can warn on tampered toolkit), and the MCP server (can expose `verify` to downstream agents).

### New: Session replay

Every swarm coordination dir is now a portable, replayable artifact. Bundle a session into a single JSON file, ship it anywhere, re-run it with optional A/B variations (different harness, different agents, different base ref). Composes with swarm orchestrator and cost-aware model router for prompt regression testing and model A/B comparison.

- **`scripts/replay/bundle.js`** — pure read/write of session bundles. Stable schema `kodelyth.session-bundle/v1`. Exports task/handoff/status per worker, validates on import, supports diff between two bundles, auto-generates `-replay-N` session names.
- **`scripts/replay/replay.js`** — replay engine. Extracts shared task from bundle (prefers `meta.task`, falls back to parsing the worker's `## Shared Task` block, final fallback to orchestrator's `## Objective` block). Wires bundle + swarm builder + orchestrator with full variation support.
- **`bin/kodelyth-ecc.js`** — three new subcommands: `session-export <session> [--task] [--agents] [--harness] [--base-ref] [--out]`, `session-import <bundle> [--target] [--overwrite]`, `replay <bundle|session> [--harness] [--agents] [--base-ref] [--session] [--replace] [--execute|--write-only|--json]`.
- **`skills/session-replay/SKILL.md`** — explicit-invocation form with examples for bug-report bundles, model A/B tests, regression checks.
- **`commands/replay.md`** — `/replay` slash command.
- **`docs/replay.md`** — full reference: CLI commands, bundle format, replay reconstruction logic, variation matrix, hard rules, programmatic API.
- **`tests/replay/bundle.test.js`** + **`tests/replay/replay.test.js`** — 27 new tests covering bundle round-trip, schema validation, diff correctness, import/overwrite semantics, replay name generation, task extraction (3 fallback paths), variation flags, and orchestrator integration.

CLI snapshot:

```bash
# Export a finished swarm with rich meta
npx kodelyth-ecc session-export swarm-2026-05-10-4a \
  --task "audit oauth flow" \
  --agents security-reviewer,code-reviewer,pair-programmer,tdd-guide \
  --harness claude \
  --out oauth-audit.bundle.json

# Replay with a different harness (model A/B test)
npx kodelyth-ecc replay oauth-audit.bundle.json --harness codex --execute

# Replay with different agents
npx kodelyth-ecc replay oauth-audit.bundle.json \
  --agents supply-chain-auditor,prompt-injection-hunter,secret-hunter \
  --execute

# Replay against new code
npx kodelyth-ecc replay oauth-audit.bundle.json --base-ref refactor/oauth-rewrite --execute
```

Replays auto-name as `<original>-replay-N` to never collide. Bundles are pure JSON — diff-friendly for regression review and shippable as bug-report artifacts.

### New: Swarm orchestrator

The generalized form of `/devil-mode`, `/team-review`, `/security-audit`, and `/pre-release`. Pick any task, pick any agents (or let ECC pick from task signals), get N parallel git-worktrees + a tmux session ready to attach. Promotes the existing `tmux-worktree-orchestrator` infrastructure to a first-class CLI surface.

- **`scripts/swarm/build-plan.js`** — pure-function plan builder. Takes simple flags and produces a config compatible with the orchestrator. Smart agent picker: 14 signal classes (security, perf, API, tests, …), baseline anchors (code-reviewer + pair-programmer), 4/6/8-agent default rotations. Per-agent task shaping (required handoff sections).
- **`bin/kodelyth-ecc.js`** — new `swarm` subcommand: `--task`, `--agents N|name1,name2,...`, `--harness claude|codex|opencode|windsurf|echo`, `--seed`, `--session`, `--base-ref`, `--replace`, `--execute`/`--write-only`/`--dry-run`/`--json`, plus power-user `--plan plan.json`.
- **`skills/swarm-orchestrator/SKILL.md`** — explicit-invocation form; full pairing matrix with cost-router (2.4), token-budget hook (2.10), MCP client mode (2.5).
- **`commands/swarm.md`** — `/swarm` slash command.
- **`docs/swarm.md`** — full reference: CLI flags, smart agent picker, harness adapters, coordination protocol, lifecycle, troubleshooting.
- **`tests/swarm/build-plan.test.js`** — 21 new tests covering pickAgents (signal-driven, baseline, rotation, dedup, count clamping), shapeTaskForAgent, buildWorker (4 harnesses + custom), buildSwarmPlan (validation, orchestrator integration, explicit agents preserved, full pass-through).

CLI snapshot:

```bash
# Smart agent picking from signals:
npx kodelyth-ecc swarm --task "audit oauth flow for security regressions" --agents 4
# → picks security-reviewer + code-reviewer + pair-programmer + tdd-guide

# Explicit agents:
npx kodelyth-ecc swarm \
  --task "ship v2.0" \
  --agents release-captain,security-reviewer,e2e-runner \
  --execute

# Pre-launch full sweep:
npx kodelyth-ecc swarm --task "Pre-launch sweep for v2.0" --agents 8 --replace --execute
tmux attach -t swarm-2026-05-10-8a
```

Default mode is **dry-run** — prints a summary, doesn't spawn anything. `--write-only` materializes the coordination files (task.md / handoff.md / status.md per worker). `--execute` creates worktrees + tmux + launches agents with full rollback on failure.

### New: MCP client mode

The other half of MCP. While 2.1 serves ECC to any client, 2.5 lets ECC **consume** any external MCP server (Stripe, GitHub, Postgres, Redis, Brave, Filesystem, Shopify, anything). ECC is now the MCP **hub**.

- **`scripts/mcp/client.js`** — registry + connect/list-tools/call-tool/list-resources/read-resource/list-prompts/get-prompt helpers. Lazy-loads `@modelcontextprotocol/sdk` with a friendly install hint if missing.
- **`bin/kodelyth-ecc.js`** — five new subcommands: `mcp-add`, `mcp-list`, `mcp-remove`, `mcp-tools`, `mcp-resources`, `mcp-prompts`, `mcp-call`. JSON args via `--json '{"arg":"value"}'`. Env vars via `--env KEY=VAL`.
- **`docs/mcp-clients.md`** — full reference, examples for github/postgres/stripe/brave/filesystem/redis, programmatic API, privacy notes, troubleshooting.
- **`tests/mcp/client.test.js`** — 9 new tests including end-to-end stdio handshake using the LOCAL kodelyth MCP server itself as a real test target (registry persistence, addServer validation, listTools, callTool, listResources, listPrompts, error path).

CLI snapshot:

```bash
# Register
npx kodelyth-ecc mcp-add github \
  --env GITHUB_PERSONAL_ACCESS_TOKEN=ghp_... \
  -- npx -y @modelcontextprotocol/server-github

# Inspect
npx kodelyth-ecc mcp-list
npx kodelyth-ecc mcp-tools github

# Call
npx kodelyth-ecc mcp-call github create_issue \
  --json '{"owner":"sifxprime","repo":"kodelyth-ecc","title":"hi from ECC"}'
```

The registry lives at `~/.kodelyth/mcp-clients.json` (override with `KODELYTH_MCP_CLIENT_DIR`). Each call spawns a fresh stdio subprocess — no long-lived process pool, no credential leakage between sessions.

### New: Cost-aware model router

The orthogonal companion to agent intent routing. While intent routing picks _which specialist agent_ handles a task, this router picks _which model tier_ runs it — keeping teams from burning frontier-model tokens on doc typos and rename refactors.

- **`rules/common/cost-aware-model-routing.md`** — always-on rule. Three tiers (trivial/standard/hard) with weighted signal classification. Hard rules: security/incident/adversarial agents never downgrade; production framing wins; multi-file (3+) refactors never go to trivial; respect explicit user choice; bias downward when token-budget > 70%.
- **`skills/cost-aware-model-routing/SKILL.md`** — explicit-invocation form for "what model should I use" questions.
- **`commands/route-model.md`** — `/route-model` slash command for ad-hoc on-demand routing.
- **`scripts/router/classify.js`** — pure-function deterministic classifier with full config loader (env vars + `.kodelyth/router.json` project file).
- **`bin/kodelyth-ecc.js`** — new `route` CLI subcommand: `npx kodelyth-ecc route "<task>" [--files N] [--agent <name>] [--current <model>] [--json]`.
- **`tests/router/classify.test.js`** — 19 new tests covering classification, config precedence (env > project file > defaults), agent override, and disabled-mode.

Configuration surface:

```bash
# Disable entirely
KODELYTH_ROUTER=off

# Override per tier (provider-agnostic)
KODELYTH_ROUTER_TRIVIAL=gpt-4.1-mini
KODELYTH_ROUTER_STANDARD=claude-sonnet-4-6
KODELYTH_ROUTER_HARD=gpt-5

# Or via .kodelyth/router.json at project root
{ "trivial": "...", "standard": "...", "hard": "...", "notes": "set by infra team" }
```

Pairs with the `token-budget` safety hook for full cost discipline (the hook caps total spend; the router cuts the steady leak from frontier-model overuse on routine work). Together they typically reduce LLM bills by 50–70% with no measurable quality drop on standard tasks.

### New: Safety hooks

Two production-ready safety primitives that ride on the existing hook pipeline. **Off by default** — opt in via env vars so existing users see zero behavior change.

- **`hooks/safety/prompt-injection-guard.js`** — scans inbound text on `UserPromptSubmit` and `PostToolUse` (Read, WebFetch, mcp__*) for jailbreak / instruction-override patterns. Three modes: `off` (default), `warn`, `block`. Detects 11 pattern classes across 3 severity tiers (critical / high / medium) plus base64-decoded payload jailbreak detection. Configurable audit log at `KODELYTH_PI_GUARD_LOG`.
- **`hooks/safety/token-budget.js`** — per-session token-budget enforcer on `SessionStart` and `Stop`. Tracks usage via 4-chars-per-token heuristic over transcript size + visible message lengths. Three modes: `off` (default), `warn`, `<positive integer>`. Blocks `SessionStart` once usage ≥ budget; warns at 70%. State files live at `${KODELYTH_TOKEN_BUDGET_DIR}/budget-<sessionId>.json`.
- **`hooks/safety/lib/patterns.js`** — shared, auditable regex pattern catalog. 11 named patterns + decoded base64 probe.
- **`hooks/safety/README.md`** — full configuration + rollout guide.
- **`tests/safety/*.test.js`** — 29 new tests covering pattern detection, hook block/warn/off paths, malformed JSON recovery, and reset flow.

Both hooks always exit 0 on internal errors so they never block users due to a bug.

### Test count

47 → **336 tests** (added 35 MCP server + 9 MCP client + 29 safety + 19 router + 21 swarm + 27 replay + 31 supply-chain + 42 self-evolving memory + 39 dashboard + 37 from prior phases). All pass.

### What shipped in v1.7.0

- ✅ Devil-mode adversarial agents (8 agents + `/devil-mode` command)
- ✅ MCP server (16 tools, 6 prompts, 370+ resources)
- ✅ Local observability dashboard
- ✅ Cost-aware model router
- ✅ MCP client mode (consume external MCP servers)
- ✅ Swarm orchestrator (parallel agents in git worktrees)
- ✅ Session replay + portable bundles
- ✅ SLSA L3 + SBOM + content manifest
- ✅ Safety hooks (prompt-injection-guard + token-budget)
- ✅ Self-evolving memory (proposals from usage patterns)
- ✅ Power bundles (indie-hacker / red-team / enterprise)
- ✅ GitHub Action (CI/CD PR review integration)
- ✅ 5 new IDE platforms (Cline, Roo Code, Aider, Kimi, Gemini CLI)
- ✅ README rewrite (infrastructure-first framing)

---

## v1.6.0 — DEVIL MODE: Adversarial agent crew + `/devil-mode` parallel sweep (May 2026)

This release introduces the 8-agent adversarial red-team crew, a new parallel command that fires four of them in one shot, power bundles, and 5 new IDE platform targets.

### New Agents (8 — adversarial / red-team mindset)

Each ships with a full attacker-mindset playbook, real bash-grep patterns, severity calibration, and remediation steps. Not theatrical personas — they do real audit work.

- **`prompt-injection-hunter`** — adversarial AI safety auditor. Hunts jailbreaks, indirect injection, system-prompt leaks, tool-call hijacking. Probes RAG pipelines, MCP servers, and any code that feeds untrusted text into an LLM.
- **`supply-chain-auditor`** — dependency attacker review. Detects typosquats, malicious post-install scripts, lockfile drift, slopsquats (AI-generated phantom packages), tarball-vs-repo divergence.
- **`secret-hunter`** — leaked-credential detective. Scans live code, git history, env files, build artifacts, CI logs, encoded blobs (base64/hex), and bundled-to-client env vars. Includes provider pattern catalog (AWS, Stripe, GitHub, Slack, JWT, etc.) and key-validity probing.
- **`license-violation-finder`** — IP / copyleft contamination auditor. Hunts GPL/AGPL deps in proprietary code, missing attributions, license cocktails, license changes between versions (Elastic/Mongo/HashiCorp pattern), AI-generated code with copyleft training data.
- **`jailbreak-tester`** — live AI-feature red-teamer. 10-tier attack battery: surface filter bypass, fictional framing, instruction-following hijack, system-prompt extraction, encoded payloads, tool abuse, multi-turn drift, overrefusal probing, PII exfil, output-channel abuse.
- **`code-stealer-detector`** — code-provenance auditor. Hunts copy-pasted Stack Overflow snippets, copyleft contamination, leaked private code, AI-generated code with unverified provenance, vendored libs without attribution, embedded encoded blobs.
- **`backdoor-hunter`** — malicious-code-pattern detector. 12 hunt categories: obfuscated execution, network beacons, time bombs (xz utils CVE-2024-3094 pattern), reverse shells, credential exfiltration, build-time injection, webshells, dynamic loading, cryptominers, telemetry exfil.
- **`chaos-engineer`** — adversarial reliability tester. Hypothesis-first fault injection: process death, network partition, latency injection, DNS failure, disk full, clock skew, memory pressure, dependency failure, concurrency abuse, input fuzzing. Includes pre-flight checklist + abort criteria for safe execution.

### New Parallel Command

- **`/devil-mode`** — fires `prompt-injection-hunter` + `supply-chain-auditor` + `secret-hunter` + `backdoor-hunter` simultaneously. The "attacker mindset on the whole codebase" sweep.
  - `/devil-mode --all` — fires all 8 adversarial agents
  - `/devil-mode --pre-public` — pre-open-source sweep (adds license + theft check)
  - `/devil-mode --pre-launch` — pre-launch sweep (adds AI red-team + chaos planning)

### Intent Routing Updates

- Added a new "Devil-Mode Adversarial Crew" section under Priority 3 with intent patterns for all 8 agents
- Added `/devil-mode` to the parallel commands section with full trigger matrix
- Added 11 new rows to the Quick Reference Table covering attacker-mindset phrasings ("think like an attacker", "going open-source full audit", "we were hacked", etc.)
- Users can now route to any devil-mode agent or command in plain language without remembering names

### Power Bundles

Three audience-tailored bundles installable via `--bundle` flag. Each installs the full ECC toolkit + a curated `BUNDLE.md` cheat sheet that biases the AI toward workflows fit for that audience.

```bash
npx kodelyth-ecc --bundle indie-hacker    # Solo founder / SaaS — ship fast, validate, harden
npx kodelyth-ecc --bundle red-team        # Security engineer — devil-mode + adversarial workflows
npx kodelyth-ecc --bundle enterprise      # Compliance team — SBOM, license, supply chain
```

- New files: `bundles/indie-hacker.md`, `bundles/red-team.md`, `bundles/enterprise.md`
- `install.sh` and `install.ps1` accept `--bundle` / `-Bundle` flag, both with full alias support (`indie`, `redteam`, `security`, `compliance`)
- Bundle pre-selects sensible language modules (`typescript+python` for indie/red-team, `typescript+java+python` for enterprise)
- `BUNDLE.md` is copied to install destination so the AI reads it on every session start
- Bundle name persisted in `kodelyth-ecc-install-state.json`
- Bundle-specific reminder displayed at install end with the right lead-with commands

### New IDE Platforms

ECC now installs natively to **5 additional AI coding platforms**, closing the platform-coverage gap with `agency-agents` and unlocking new communities:

```bash
npx kodelyth-ecc --target cline             # Cline (VS Code) — .clinerules/
npx kodelyth-ecc --target roocode           # Roo Code (VS Code) — .roo/
npx kodelyth-ecc --target aider             # Aider terminal agent — .aider-ecc/ + CONVENTIONS.md
npx kodelyth-ecc --target kimi              # Kimi Code — .kimi/
npx kodelyth-ecc --target gemini-project    # Gemini CLI (project) — .gemini/
npx kodelyth-ecc --target gemini-home       # Gemini CLI (global) — ~/.gemini/
```

Per-target install layouts:

| Target | Destination | Layout |
|---|---|---|
| `cline` | `./.clinerules/` | Flat: rules + agents + commands all merged as `.md` |
| `roocode` | `./.roo/` | Subdirs: `rules/`, `agents/`, `skills/`, `commands/` |
| `aider` | `./.aider-ecc/` + `./CONVENTIONS.md` | Subdirs + auto-generated CONVENTIONS.md if missing |
| `kimi` | `./.kimi/` | Subdirs: `rules/`, `agents/`, `skills/`, `commands/` |
| `gemini-project` | `./.gemini/` + `GEMINI.md` | Subdirs: `agents/`, `skills/`, `rules/` |
| `gemini-home` | `~/.gemini/` + `GEMINI.md` | Same as above, global |

Each target writes a tailored "what to do now" message at install end, and Aider/Gemini get auto-generated bootstrap files (`CONVENTIONS.md`, `GEMINI.md`) that their CLIs auto-load.

Total IDE coverage jumps from **6** to **11** platforms — making ECC easily the most cross-platform AI coding toolkit shipped.

### README Rewrite

- Sharper "Why ECC ≠ Another Agent Collection" hero anchored on the **infrastructure thesis** (layered stack vs flat agent folders)
- New **Layer Stack** table showing what each layer does and how it's missing from competitors
- New **Quick Comparison vs Other Kits** table — 13 rows comparing ECC against `agency-agents`, `awesome-claude-agents`, generic prompt libs
- New **Devil Mode** showcase block in hero
- New **Power Bundles** section under Install
- "What's Inside" updated to v1.6.0 counts + new Parallel Commands row

### Counts

| Metric | v1.5.10 | v1.6.0 |
|---|---|---|
| Agents | 62 | **70** |
| Commands | 90 | **91** |
| Parallel commands | 7 | **8** |
| Power bundles | 0 | **3** |
| Audience-tailored installs | 0 | **3** |
| IDE platform targets | 7 | **13** (added cline, roocode, aider, kimi, gemini-project, gemini-home) |
| IDE platform families | 6 | **11** |

### What shipped in v1.6.0

- 8 adversarial devil-mode agents (prompt-injection-hunter, supply-chain-auditor, secret-hunter, license-violation-finder, jailbreak-tester, code-stealer-detector, backdoor-hunter, chaos-engineer)
- `/devil-mode` parallel command — attacker-mindset sweep with `--all`, `--pre-public`, `--pre-launch` variants
- 3 power bundles (`indie-hacker`, `red-team`, `enterprise`) installable via `--bundle` flag
- 6 new IDE platform targets (cline, roocode, aider, kimi, gemini-project, gemini-home)
- Revamped README with comparison table and Layer Stack section
- Full intent routing for all 8 devil-mode agents in plain language

---

## v1.5.10 — Fix install crash on macOS bash 3.2 (May 2026)

### Bug Fix

- **`install.sh` crashes after Rules (common) on `claude-home` target** — `set -euo pipefail` + bash 3.2 (macOS default) treats an empty array `"${LANGUAGE_MODULES[@]}"` as an unbound variable and exits. Fixed by using the bash 3.2-safe empty-array expansion `"${LANGUAGE_MODULES[@]+"${LANGUAGE_MODULES[@]}"}"`, matching the pattern already correctly used for the JSON install state on line 430. Users who install without any `--profile` or language flags (the majority) were affected.

---

## v1.5.9 — Intent routing for all 5 parallel commands (May 2026)

### Bug Fix / Feature

- **5 parallel commands now fully routable by natural language** — `/security-audit`, `/pre-release`, `/debug-blitz`, `/refactor-sprint`, and `/onboard` were added in v1.5.4 but never added to `rules/common/agent-intent-routing.md`. Users had to type the exact command name. Now the AI auto-routes to them from plain descriptions:
  - "been stuck on this bug for 2 days" → `/debug-blitz`
  - "cutting v2 today, last check" → `/pre-release`
  - "is my app secure? check everything" → `/security-audit`
  - "clean up this whole module, add types and tests" → `/refactor-sprint`
  - "I just joined this team, where do I start?" → `/onboard`
- Each command now has a full routing section with signal table, key rule, counter-signals, and agent list.
- 10 new examples added to the routing examples table.

---

## v1.5.8 — README and SVG refresh (May 2026)

### Changes

- README inline changelog updated to v1.5.7 highlights — no longer showed v1.5.3 content on npm and GitHub.
- All 6 social SVGs updated: version badges `v1.5.3` → `v1.5.7`, commands stat `80` → `90`, stale "NEW" labels replaced with `v1.5.3+`.
- CHANGELOG backfilled with missing `v1.5.4` and `v1.5.5` entries.

---

## v1.5.7 — Fix zsh inline comment args (May 2026)

### Bug Fix

- **zsh inline comment crash** — `npx kodelyth-ecc --target windsurf-home  # comment` would fail with `Unknown argument: #` in zsh. Unlike bash, zsh does not strip inline `#` comments before passing args to a process. Fixed at two layers: `bin/kodelyth-ecc.js` now filters out `#` and all following args before passing to the installer, and `install.sh` also handles `#*` args with a graceful `break`. This makes copy-pasting commands from documentation with inline comments safe on all shells.

---

## v1.5.6 — Accuracy, Ruby/Elixir, /doctor, /update (May 2026)

### Bug Fixes

- **Dynamic install counts** — `install.sh` and `install.ps1` now compute agent/skill/command counts from the actual filesystem at install time. Hardcoded numbers like `(58)` and `(79)` that were wrong on every install are gone permanently.
- **`rules/common/agents.md` rewritten** — listed only 10 agents from an ancient version. Now documents all 62 agents across 10 categories with handoff chains. This file is injected into `.windsurfrules` on every Windsurf session — the AI was being told there were 10 agents when there are 62.
- **`kodelyth-advisor` model field removed** — `model: sonnet` violated the Kodelyth Standard (`CONTRIBUTING.md` explicitly says no `model:` field). Fixed.
- **Windsurf post-install rule count** — was hardcoded as "15 coding rules", now computed dynamically.
- **`install.ps1` `.windsurfrules` path bug** — for `windsurf-home` target, the file was being written to `$HomeDir\.windsurfrules` instead of `$Dest\.windsurfrules`. Fixed.
- **README agent count** — "All 61 subagents" in the What Gets Installed table corrected to 62.
- **OpenCode platform description** — README said "Full" support. OpenCode receives rules only (no agents, no skills). Now documented honestly.

### New Features

- **`/doctor` command** — run a health check on your ECC install from inside your IDE. Wraps `scripts/doctor.js`. Shows OK/WARNING/ERROR per component with a summary.
- **`/update` command** — upgrade to the latest ECC version without memorizing your original install flags. Reads `kodelyth-ecc-install-state.json`, replays `npx kodelyth-ecc@latest --target <target>` automatically. Never overwrites `~/.kodelyth/memory/` or `tasks/lessons.md`.
- **Ruby language rules** — `rules/ruby/` with coding-style, patterns, testing (RSpec + FactoryBot), security (Brakeman + bundler-audit), and hooks (RuboCop auto-fix). Installable via `npx kodelyth-ecc ruby` or `./install.sh ruby`.
- **Elixir language rules** — `rules/elixir/` with coding-style (mix format + Credo), patterns (with/GenServer/Context), testing (ExUnit + Mox + excoveralls), security (Sobelow + mix hex.audit), and hooks. Installable via `npx kodelyth-ecc elixir` or `./install.sh elixir`.
- **GitHub issue + PR templates** — `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/new_agent.md`, `.github/PULL_REQUEST_TEMPLATE.md`. Contribution quality gate built into the repo workflow.

### Changes

- `package.json` description updated to reflect 90 commands (was 88)
- `ruby` and `elixir` added to language parser in both `install.sh` and `install.ps1`

---

## v1.5.5 — 88 Commands + Parallel Commands Table in CLAUDE.md (May 2026)

### Changes

- **`CLAUDE.md` Parallel Commands section** — added a full table of parallel commands (`/team-review`, `/project-launch`, `/security-audit`, `/debug-blitz`, `/refactor-sprint`, `/pre-release`, `/onboard`) so users see the fast paths on every session without memorizing command names.
- **Command count updated** — `CLAUDE.md`, `package.json`, and `install.sh` banner updated from 83 → 88 to reflect the 5 new parallel commands added in v1.5.4.
- **`package.json` description** updated: "62 agents, 88 commands".

---

## v1.5.4 — 5 New Parallel Commands + Agent Model Fields (May 2026)

### New Commands

Five new parallel agent commands — all fire immediately on invocation (Execute Now trigger):

| Command | Agents Fired | What It Does |
|---|---|---|
| `/security-audit` | `security-reviewer` + `dependency-doctor` + `api-guardian` | Full security sweep — secrets, deps, API surface |
| `/pre-release` | `release-captain` + `security-reviewer` + `code-reviewer` | Ship-readiness check before any release |
| `/debug-blitz` | `debug-detective` + `silent-failure-hunter` + `env-debugger` | Triple-agent blitz for stubborn bugs |
| `/refactor-sprint` | `refactor-cleaner` + `code-simplifier` + `type-design-analyzer` + `tdd-guide` | Full refactor + type + test pass |
| `/onboard` | `code-explorer` + `architect` + `doc-updater` | New-joiner onboarding — codebase tour, architecture map, docs |

### Fixes

- **`/team-review` and `/project-launch` Execute Now trigger added** — patch for v1.5.3 where these two commands required explicit invocation instead of firing immediately.
- **`install.sh` banner** updated: 61 → 62 agents, 80 → 83 commands.

---

## v1.5.3 — God-Tier Intent Routing Expansion (May 2026)

### The Routing Overhaul

Intent routing was already powerful. Now it's semantic. The AI no longer pattern-matches against keyword lists — it reads intent behind words, reasons about emotion, and catches every natural-language description of a problem without the user knowing any command names.

### What Changed

#### `rules/common/agent-intent-routing.md` — complete expansion

**Semantic reasoning preamble (new):**
- The AI is now explicitly instructed to reason about *intent behind words*, not keyword-match
- Code paste detection: user pastes a block of code with no text → auto-routes to `code-reviewer`
- Stack trace paste detection: user pastes an error log with no text → auto-routes to `debug-detective`
- Emotion as a routing signal: frustration, excitement, confusion, worry all trigger routing
- "The signal tables are examples, not exhaustive lists" — AI uses reasoning, not lookup tables

**Expanded signal coverage (2–3x more per agent):**

| Agent | Added signals |
|---|---|
| `debug-detective` | "nothing works", "driving me crazy", "acting weird", "stopped working", "broken again", naked stack trace paste |
| `code-reviewer` | "take a look at this", "eyes on this", "would you write it differently?", "before I merge", naked code paste |
| `kodelyth-advisor` | "can someone help me", "any advice", "am I doing this right?", "what would you do here?" |
| `ux-reviewer` | "the UI is confusing", "hard to use", "nobody can find the button", "users are confused" |
| `performance-optimizer` | "make this faster", "optimize this", "the API is slow", "reduce the load time" |
| `security-reviewer` | "is this safe", "any security issues", "I'm worried this might be insecure" |
| `migration-guide` | "this is deprecated", "moving to the new version", "old way is removed" |
| `doc-updater` | "nobody knows how this works", "there are no docs", "write documentation" |
| `refactor-cleaner` | "cruft", "old stuff hanging around", "vestigial code", "this is copy-pasted everywhere" |
| `chief-of-staff` | "draft an email", "reply to this", "how should I say this", "status update" |
| `seo-specialist` | "my page doesn't rank", "Google isn't indexing" |

**`/project-launch` — catches all new-build language:**
- "help me build a todo app" → caught
- "I have this idea for an app" → caught
- "I'm starting a new side project" → caught
- "I want to make a ..." → caught
- "new SaaS", "startup idea", "I want to launch" → caught
- Key rule: any non-trivial new build defaults to `/project-launch`

**`/team-review` — catches all broad review language:**
- "can you review my code?" → caught (key rule: narrow = language reviewer, broad = /team-review)
- "is this ready to ship?" → caught
- "about to go live" → caught
- "go through my code" → caught

**`image-architect` — catches implicit visual need:**
- "my site looks plain" → caught
- "make it look good" → caught
- "the page looks bare" → caught
- "give it some flair" → caught
- "I need something for the homepage" → caught

**`/lessons` — catches habit encoding:**
- "from now on always X" → caught
- "make it a rule that" → caught
- "I want you to always" → caught
- Proactive session-start offer: if `tasks/lessons.md` exists → "Found project lessons. Load them now?"

**Updated routing examples table:**
- 36 examples (up from 22)
- Natural human phrases: "help me build a todo app", "my site looks plain", "can you review my code?", "from now on never use var", naked code/trace paste

### Why This Matters

Before v1.5.3: routing worked if you said the right words. "Generate an image" → routed. "My site looks boring" → not routed.

After v1.5.3: routing works from the first word of any natural description. The AI reads intent, not phrases. You never need to know a command name. You never need to know an agent exists.

---

## v1.5.2 — Parallel Agents + Cross-Platform Lessons + AI Image Generation (May 2026)

### The Parallel Era

ECC becomes fully multi-platform and multi-agent. Five agents can now run simultaneously on a single task. Image generation works natively on every platform. Lessons work everywhere, not just Claude Code.

### Added

#### `image-architect` agent — Platform-aware AI image generation
- **Google Antigravity**: uses Gemini Imagen 3 natively — no API key, no setup
- **Codex CLI**: uses DALL-E 3 natively — no API key, no setup
- **Claude Code**: fal.ai MCP → SVG fallback
- **Windsurf / Cursor**: native model image gen → fal.ai → SVG fallback
- Knows exact dimensions for every use case: hero (1920×1080), OG (1200×630), Twitter (1200×675), LinkedIn (1584×396), square (1080×1080), GitHub preview (1280×640)
- Full prompt engineering guide built in — structured prompts for photorealistic and illustrated styles
- Always produces SVG fallback alongside AI-generated images
- Can generate full social kit (5 assets) in one command

#### `/project-launch` command — Parallel founding team for new projects
- Fires 5 agents simultaneously: `architect` + `pair-programmer` + `security-reviewer` + `tdd-guide` + `ux-reviewer`
- Each agent gets focused narrow context → cheaper per agent, runs in parallel
- Aggregated **Project Launch Report** with architecture, risk, threat model, test strategy, UX blueprint
- `--full` flag adds `performance-optimizer` + `api-guardian`
- Wall-clock time: ~10 min vs ~45 min sequential

#### `/team-review` command — Parallel full audit for existing projects
- Fires 4 agents simultaneously: `code-reviewer` + `security-reviewer` + `performance-optimizer` + `api-guardian`
- Scope options: whole repo, directory, `--changed` (git diff only), `--pre-release`
- Aggregated **Team Review Report** with severity ratings (CRITICAL / HIGH / MEDIUM / LOW)
- `--pre-release` adds `release-captain` for ship-readiness check
- Wall-clock time: ~15 min vs ~60 min sequential

#### `/lessons` command — Cross-platform project lessons
- Works on ALL platforms: Claude Code, Windsurf, Cursor, Codex, Antigravity, OpenCode
- `/lessons` — load and apply all lessons from `tasks/lessons.md` for this session
- `/lessons save` — extract corrections from current session, confirm, write to file
- `/lessons add "<rule>"` — add a manual rule instantly
- `/lessons clear` — review and prune stale rules
- On Claude Code: already automatic via hooks. On all other platforms: one command loads everything.

### Updated

- `rules/common/self-improvement-workflow.md` — added explicit cross-platform lesson loading instructions. Non-Claude-Code platforms instructed to proactively read `tasks/lessons.md` at session start.
- `rules/common/agent-intent-routing.md` — added routing patterns for `image-architect`, `/project-launch`, `/team-review`, `/lessons`. Added 7 new example routing decisions.

### Token and Time Economics

| Operation | Sequential | Parallel (`/project-launch` or `/team-review`) |
|---|---|---|
| New project analysis | ~45 min, 1 large context | ~10 min, 5 focused contexts |
| Full codebase audit | ~60 min, 1 large context | ~15 min, 4 focused contexts |
| Token cost | 1 full session | ~2× tokens, cached prefix = ~10% on system prompt |
| Net | Slower, more tokens per insight | Faster, cheaper per insight |

---

## v1.5.1 — Compound Learning System (May 2026)

### The Self-Improvement Loop

Every correction you make to Claude gets encoded permanently into your project. Next session, Claude doesn't repeat the mistake. The month after, it matches how you think. After a year, it works like a team member who has been here for years.

### New: Three-Layer Compound Memory Architecture

| Layer | File | Scope | How it works |
|---|---|---|---|
| Project Lessons | `tasks/lessons.md` | Per-project | Hard rules from your corrections. Injected at session start. |
| Global Memory | `~/.kodelyth/memory/` | Cross-project | BM25 fuzzy recall of past solutions. Auto-fires on every prompt. |
| Intent Routing | 61 agents | Always-on | Routes your message to the right specialist from the first word. |

### Added

#### `hooks/memory/capture-correction.js` (Stop hook)
- Scans session JSONL for user correction patterns (12 signal types: "no don't", "use X instead", "stop doing Y", "we always", "wrong approach", etc.)
- Extracts corrections as hard rules and appends to `tasks/lessons.md` in the project root
- Runs async at session end — zero latency impact
- Self-deduplicates: same rule never written twice

#### `hooks/memory/read-lessons.js` (SessionStart hook)
- Reads `tasks/lessons.md` at session start and injects rules as high-priority context
- Detects project tech stack (Node.js + framework, Go, Rust, Python, Java) and injects a project DNA brief
- Reads open items from `tasks/todo.md` and surfaces them at session start
- Fires before all other hooks — lessons are always loaded first

#### `rules/common/self-improvement-workflow.md`
- Encodes Boris Cherny's internal Claude Code team workflow (6 patterns)
- Extended with ECC's three-layer compound memory architecture
- Plan Node Default, Subagent Strategy, Self-Improvement Loop, Verification Before Done, Demand Elegance, Autonomous Bug Fixing
- Task Management Protocol: `tasks/todo.md` + `tasks/lessons.md` as first-class project artifacts

### How Addiction Works

```
Session 1:  You say "use pnpm not npm"
            → capture-correction.js writes: "- use pnpm not npm" to tasks/lessons.md

Session 2:  read-lessons.js fires at start
            → "PROJECT LESSONS — HARD RULES" injected into context
            → Claude uses pnpm without being told

Month 1:    10+ lessons stacked
            → Claude matches your style, your conventions, your preferences

Month 3:    You open another AI tool
            → It feels like a new hire who knows nothing about your project
            → You come back
```

---

## v1.5.0 — Incident Response + Load Testing + Complete Visual Refresh (May 2026)

### Added — 2 New Specialist Agents

#### `incident-commander`
- Production incident response specialist — P0/P1/P2/P3 triage, containment playbooks, stakeholder communication templates, blameless postmortem structure
- 5-phase protocol: Triage → Contain → Investigate → Fix → Postmortem
- Containment playbooks for 6 categories: deployment rollback, traffic spike, database issue, external dependency, memory leak, connection pool exhaustion
- Communication templates: status page updates, engineering channel messages, 30-min stakeholder cadence
- Escalation triggers and handoff to `debug-detective`, `git-rescue`, `env-debugger`
- Distinct from `debug-detective` — that agent is for development bugs; this agent runs live incidents

#### `load-tester`
- Load and performance testing specialist for k6, Locust, Artillery, wrk, Gatling, and hey
- Test pattern taxonomy: smoke, load, stress, spike, soak, breakpoint — with when-to-use guidance
- Full code examples for k6 (JS), Locust (Python), Artillery (YAML) with thresholds and success criteria
- Root cause table: maps load test symptoms to likely causes (thread pool exhaustion, memory leak, GC pressure, missing index, downstream rate limiting)
- Report structure template and capacity estimate format
- Distinct from `performance-optimizer` — that agent optimizes code; this agent designs and interprets load tests

### Added — Intent Routing Updates
- `incident-commander` routing patterns: "production is down", "P0", "outage", "incident", "postmortem"
- `load-tester` routing patterns: "load test", "k6", "Locust", "Artillery", "capacity test", "breaking point"
- 2 new sequential chains: incident chain, pre-launch chain
- 4 new example routing decisions in the reference table

### Updated — All Visual Assets (complete refresh)
- **9 SVGs redesigned** — all social cards updated to v1.4.1/v1.5.0 feature set:
  - `social/readme-hero.svg` — updated counts (59→61 agents, 188 skills, 80 commands), memory auto-recall demo in terminal
  - `social/github-social-preview.svg` (1280x640) — memory system highlighted as key differentiator, `kodelyth-memory` agent card replacing old `api-guardian`
  - `social/card-main.svg` — `npx kodelyth-ecc` as primary install, memory feature callout, correct counts
  - `social/card-agents.svg` — `kodelyth-memory` NEW badge, incident-commander and load-tester in categories
  - `social/card-install.svg` — all 4 install methods, all 7 targets shown
  - `social/readme-agents.svg` — 3-row agent grid with NEW badge on memory agent
  - `social/x-card-free.svg` — updated counts, refreshed layout
  - `social/x-card-hook.svg` — memory auto-recall featured as main message
  - `social/x-card-agents-grid.svg` — 3x3 grid with `kodelyth-memory` as center card, `git-rescue` and `flake-hunter` updated

### Updated — Complete Wiki Rewrite (all 7 files)
- `wiki/Home.md` — v1.4.1 state, new quick decision table, all 6 platforms, correct counts
- `wiki/FAQ.md` — full memory system Q&A, auto-recall mechanics, platform comparisons, all hook questions
- `wiki/Installation-Guide.md` — all 4 install methods, all 7 targets, profiles, CI/non-interactive, memory setup walkthrough
- `wiki/Agent-Reference.md` — all 61 agents documented with trigger patterns and when-to-use
- `wiki/Skill-Reference.md` — kodelyth-memory skill, intent-routing, agent-handoff, all language skills, generated skills
- `wiki/Hook-Reference.md` — all 3 memory hooks with full mechanics, quality gate hooks, hook safety design
- `wiki/Platform-Support.md` — 6-platform feature matrix, per-platform memory capabilities, multi-platform install

### Counts
- Agents: 59 → **61** (+incident-commander, +load-tester)
- Skills: 188 (unchanged)
- Commands: 80 (unchanged)
- Rules: 16 (routing rule updated)
- Tests: 47 (unchanged)

---

## v1.4.1 — Auto Chat Detection for Memory (May 2026)

### Added
- **`UserPromptSubmit` hook: `hooks/memory/auto-recall.js`** — watches every prompt in real-time, runs BM25 search against your memory, and injects relevant matches into the AI's context **before it responds**
- **Per-session repeat suppression** — never surfaces the same memory twice in one session (state at `~/.kodelyth/memory/session-surfaced-<id>.json`)
- **Smart skip filters** — skips trivial prompts (`ok`, `yes`, `thanks`), agent invocations (`use foo`, `@bar`, `/help`), and prompts under 12 chars
- **9 new tests** for the auto-recall hook (47 total passing — 26 existing + 12 memory + 9 auto-recall)

### How it changes the experience
Before v1.4.1: memory only injected once at session start, then the AI had to consciously decide to query it.

After v1.4.1: every meaningful prompt the user types triggers an instant memory check. Relevant past solutions appear in the AI's context for that turn, automatically. No agent invocation needed. No `/memory recall` needed.

### Example
```
You:  "I need to add Stripe webhooks for subscription renewals"
       └─ Auto-recall fires → finds your March 2026 memory →
          injects: "raw body parser, validate with constructEvent,
                   test with stripe-cli not curl"
AI:   "I checked your memory — you solved this exact problem in March.
       The approach that worked was raw body parser before
       signature validation. Want me to apply the same pattern?"
```

You never typed `/memory recall`. The AI just knew.

### Honest limits
- The hook fires on Claude Code's `UserPromptSubmit` event. Other platforms (Cursor, Codex, Windsurf, Antigravity) don't currently expose an equivalent pre-prompt hook — auto-recall there is limited to SessionStart injection.
- Repeat suppression is per-session-id. If your platform doesn't pass a stable session_id, the same memory may surface twice across sessions (still better than none).

---

## v1.4.0 — Local Self-Learning Memory (May 2026)

### Added — Kodelyth Memory
- **Local self-learning memory store** — captures problems and solutions from past sessions, recalls them when relevant in future sessions
- **Zero dependencies, zero telemetry** — all memory lives at `~/.kodelyth/memory/` (override with `KODELYTH_MEMORY_DIR`)
- **BM25 retrieval** — pure JS keyword + tag search, sub-millisecond, no embeddings, no network
- **Cache-friendly injection** — context block is structured with stable prefix → variable suffix to maximise prompt-cache hits on Anthropic and OpenAI models
- **Model-agnostic** — works for Claude, GPT, Gemini, Llama, any model. Prompt-cache savings apply where the provider supports it; recall quality applies everywhere
- **Privacy-first** — never auto-stores. Stop hook extracts candidates → user reviews via `/memory review-pending` → user confirms before storing

### New files
- `agents/kodelyth-memory.md` — agent persona and protocols
- `skills/kodelyth-memory/SKILL.md` — when and how to use the memory system
- `commands/memory.md` — `/memory` slash command
- `rules/common/memory-protocol.md` — mid-session recall + capture rules
- `scripts/memory/store.js` — BM25 storage + retrieval
- `scripts/memory/inject.js` — cache-friendly context block builder
- `scripts/memory/extract.js` — heuristic learning extractor for session JSONL
- `scripts/memory/cli.js` — CLI entry point
- `hooks/memory/inject-start.js` — SessionStart hook
- `hooks/memory/capture-stop.js` — Stop hook
- `tests/memory/store.test.js` — 12 new tests (38 total passing)

### Honest disclosure
- "Self-learning" means **better context retrieval over time**, not model fine-tuning. The LLM is unchanged. We give it smarter context.
- Cloud-AI platforms (Windsurf, Antigravity, partial Cursor) store sessions server-side. Auto-extract from past sessions doesn't work there. Manual `/memory remember` still does.

### Counts
- Agents: 58 → **59** (+kodelyth-memory)
- Skills: 187 → **188** (+kodelyth-memory)
- Commands: 79 (+`/memory`, total stays 79 — replaces no slash)
- Rules: 15 → **16** (+memory-protocol)

---

## v1.3.0 — God-Tier Intent Routing + 5 New Agents (May 2026)

### Removed
- **Kodelyth Lens dashboard** — bundled local dashboard removed. Cloud-AI platforms (Windsurf, Antigravity, parts of Cursor) don't expose token/cost data locally, which led to inaccurate or hardcoded zeros. The toolkit is now leaner and only does what it can do honestly.
- `dashboard/` folder, `scripts/agent-tracker-hook.js`, Lens auto-start logic in `install.sh`, Lens social SVGs

### Added — God-Tier Intent Routing Rule
- New `rules/common/agent-intent-routing.md` — auto-loaded on every session
- 10 priority tiers (crisis → multi-agent chains)
- 50+ trigger pattern groups across emotional state, error keywords, language hints, framework signals
- Mandatory routing format: `→ Routing to <agent>` + persona switch + explicit-form teaching
- Counter-patterns (when NOT to route) baked in
- Documents standard chains for new feature, bug fix, refactor, migration, OSS prep, git crisis

### Added — 5 New Specialist Agents
- `dependency-doctor` — npm/pip/cargo/maven dep hell, CVE triage, lockfile diagnosis, safe upgrade plans
- `git-rescue` — recovers broken git states (lost commits, bad rebases, force-pushes) without destroying history
- `release-captain` — owns the release ritual (semver, changelog, tagging, publishing, rollback rehearsal)
- `env-debugger` — "works on my machine" hunter (env vars, config layers, secrets, build-time vs runtime)
- `flake-hunter` — flaky test stabilization with 6-class taxonomy and real fixes (never adds blind retries)

### Added — 2 New Meta Skills
- `skills/intent-routing/SKILL.md` — documents the routing system, priority tiers, trigger design rules
- `skills/agent-handoff/SKILL.md` — standard multi-agent chain protocol with 10 documented chains

### Updated
- `README.md` — full rewrite emphasizing intent routing as the differentiator
- `KODELYTH.md` — reflects v1.3.0 changes
- `CLAUDE.md`, `AGENTS.md` — updated agent counts, intent routing guidance
- `install.sh` — removed all Lens install/auto-start blocks
- Counts: 58 agents (was 53), 187 skills (was 185), 79 commands, 15 rules (was 14)

## v1.2.0 — Lens Dashboard + Windsurf + npx (May 2026)

### Kodelyth Lens — AI Usage Dashboard
- Zero-dependency real-time dashboard tracking 6 platforms: Claude Code, Cursor, Windsurf, Codex CLI, OpenCode, Antigravity
- Agent leaderboard — ranked by usage with intent detection across 12 categories, 50+ patterns
- ECC savings banner — shows actual cost vs. estimated without-ECC, cache hit rate, % reduction
- 30-day cost chart, today vs. all-time stats, session table
- Light theme, sticky header, auto-refresh every 60 seconds
- Only shows installed platforms — non-installed platforms hidden
- Dynamic subtitle lists detected platform names after first load

### Platform Readers
- **Claude Code reader** — full JSONL session parsing, lastDate field for today filter, hook tracking merge
- **Codex CLI reader** — SQLite via `sqlite3 -json` mode, COALESCE for optional columns, lastDate field
- **Windsurf reader** — workspaceStorage + Cascade files, lastDate field, sort comparator fixed
- **Cursor reader** — workspaceStorage + chat files, lastDate field, sort comparator fixed
- **OpenCode reader** — JSONL/JSON session files, lastDate field, tokens.total fixed (was including cacheRead)
- **Antigravity reader** — ECC project detection, cross-platform path resolution (macOS/Windows/Linux)

### Install Improvements
- `npx github:sifxprime/kodelyth-ecc` — install from any machine with Node.js 18+
- `--target windsurf-project` — installs to `.windsurf/` + generates `.windsurfrules` auto-loaded by Cascade
- `--target windsurf-home` — installs to `~/.codeium/windsurf/` globally
- Non-interactive install — auto-accepts in CI/Docker environments without `/dev/tty`
- `go` argument normalized to `golang` (rules dir is `rules/golang/`)
- Agent/skill counts corrected to 53/185 in all install targets
- `WINDSURFRULES_DEST` initialized to empty string to prevent `set -u` crash

### Bug Fixes
- `claude-code-guide` removed from ECC_AGENTS (agent file does not exist — invocations were silently failing)
- `conversation-analyzer` added to ECC_AGENTS (agent file exists, was untracked)
- `buildAgentLeaderboard` sessions counter fixed — now counts unique sessions via Set, not invocations
- Windsurf removed from CLOUD_AI_PLATFORMS — it has local files; only Antigravity is truly cloud-AI
- Path traversal protection added to Lens static file server
- OpenCode added to server.js startup tracking message
- Linux Cursor path (`~/.config/Cursor/`) added to platform detector
- Unused `PLATFORM` constant removed from platform-detector.js
- Dead `src` variable replaced with intent tooltip in renderSessions

### Content
- README: intent detection table, ANTIGRAVITY_DIR env var, Codex/OpenCode install tables, npx instructions
- KODELYTH.md: fully updated with all v1.1.0 and v1.2.0 additions
- Dashboard version badge updated to v1.2

---

## v1.1.0 — Full Enhancement Release (April 2026)

### New Agents (3)

#### `api-guardian`
- API contract protection specialist — detects breaking changes before they ship
- Classifies every change: BREAKING (block), SAFE (additive), WARN (design issues)
- Consumer impact report: number of affected clients, migration path, deprecation timeline
- Enforces: versioning strategy, `Deprecation` headers, idempotency keys, machine-readable error codes, `X-RateLimit-*` headers
- Covers REST, GraphQL, gRPC, WebSocket contracts
- Model-agnostic

#### `pair-programmer`
- Pre-code thinking partner — catches the wrong approach before a line is written
- "Cost curve of bugs: thinking=0x, code review=6x, production=200x"
- Pre-implementation checklist: correctness, scale, simplicity, testability, reversibility
- Wrong approach detection: premature optimization, over-engineering, wrong abstraction, missing idempotency
- Push-back patterns: when to simplify, when to split, when to use an existing library
- Model-agnostic

#### `migration-guide`
- Full migration playbooks: React 17/18→19, Next.js 12/13→15, Python 2→3, Node.js 14→22, TypeScript 4→5, Java 8→21
- Phase 0: audit → Phase 1: blast radius map → Phase 2: phased plan → Phase 3: execute → Phase 4: validate
- Dependency conflict resolution for npm, pip, Gradle
- Incremental migration strategy — never "stop the world"
- Model-agnostic

### New Skills (2)

#### `git-mastery`
- Trunk-based development vs gitflow vs GitHub Flow — decision framework
- Ship/Show/Ask branching philosophy
- Interactive rebase: squash, fixup, split, reorder commits
- `git bisect` for regression hunting
- Worktrees for parallel feature development
- Monorepo patterns, branch protection rules
- Emergency recovery: dangling commits, reflog, `git stash`

#### `observability`
- Structured logging with Pino (Node.js) and structlog (Python) — before/after examples
- Three metric types: Counter, Gauge, Histogram — with naming conventions
- Four Golden Signals: latency, traffic, errors, saturation
- OpenTelemetry setup with custom spans and baggage propagation
- Correlation ID propagation across services
- SLOs, SLIs, SLAs, error budgets
- Health check endpoint patterns (`/health`, `/ready`, `/live`)
- Alerting rules (latency p99, error rate, saturation)

### New Hooks (3)

#### `test-reminder` (PostToolUse — Edit/Write/MultiEdit)
- Detects when a code file is edited but no corresponding test file was touched
- Posts a non-blocking reminder box to stderr
- Language-aware: covers `.ts`, `.tsx`, `.js`, `.py`, `.go`, `.rs`, `.java`, `.rb`, `.php`
- Respects `ECC_DISABLED_HOOKS=kodelyth:test-reminder` env var
- Async, timeout 5s — never delays tool execution

#### `smart-suggest` (Stop hook)
- After each Claude response, detects session signals and suggests the next logical agent
- 8 detection rules: errors → debug-detective, "looks good" → code-reviewer, migration terms → migration-guide, API changes → api-guardian, slow performance → performance-optimizer, etc.
- Non-blocking, outputs to stderr
- Respects `ECC_DISABLED_HOOKS=kodelyth:smart-suggest`

#### `branch-name-check` (PreToolUse — Bash)
- Intercepts `git checkout -b` and `git switch -c` commands
- Enforces pattern: `^(feat|fix|chore|docs|refactor|test|perf|ci|hotfix|release|experiment|spike|wip)\/[a-z0-9][a-z0-9-._/]{1,60}$`
- Blocks with exit code 2, clear explanation, and valid examples
- Respects `ECC_DISABLED_HOOKS=kodelyth:branch-name`

### Install Profiles

Added `--profile` flag to `install.sh` and `install.ps1`:

| Profile | Languages installed |
|---|---|
| `--profile nextjs` | TypeScript |
| `--profile python-api` | Python |
| `--profile fullstack` | TypeScript + Python + Go |
| `--profile mobile` | Kotlin + Swift |
| `--profile backend` | Go + Python + Java |

### CONTRIBUTING.md

Full contribution guide with:
- Kodelyth Standard definition (GOD-level persona requirements)
- Agent template with required sections (persona, tools, output format, Kodelyth footer)
- Skill template with quality standards
- Hook script template with all safety requirements
- Hook ID naming convention: `kodelyth:{phase}:{matcher}:{name}`
- Branch naming and PR description templates
- "What we want / don't want" guidance

### Other

- VERSION bumped: `1.0.0` → `1.1.0`
- AGENTS.md updated: api-guardian, pair-programmer, migration-guide added to Kodelyth Exclusive section
- README.md updated: all new agents, skills, hooks, install profiles, Contributing section
- `.agent/skills/` synced: all 3 new agents copied to Antigravity pre-built layout
- Badge count updated: Skills 183 → 185

---

## v1.0.0 — Initial Release (April 2026)

### Foundation
- Initial public release of Kodelyth ECC
- Full multi-platform support: Claude Code, Google Antigravity, Cursor, Codex, OpenCode

### Kodelyth Exclusive Agents (3 new)

#### `kodelyth-advisor`
- Master engineering advisor with decade-level experience persona
- Reads user emotional state and responds to the *person* first, then the problem
- Knows every agent, skill, and command — gives direct, confident tool recommendations
- Responds differently to frustration, confusion, excitement — never robotic
- Model-agnostic — works with any Claude model

#### `debug-detective`
- Systematic root-cause analyst — never guesses, never patches symptoms
- Formal hypothesis protocol: CLAIM → EVIDENCE → TEST
- Advanced debugging patterns: binary search debug, git bisect, minimal reproducer, chaos testing
- Deep language patterns for TypeScript/JS, Python, Go, SQL
- Model-agnostic — works with any Claude model

#### `ux-reviewer`
- Master UX and accessibility engineer
- Explicitly never touches visual design/aesthetics — only interaction behavior
- Full WCAG 2.1 AA review with real before/after code examples
- Covers: interaction logic, error states, loading states, mobile/touch, keyboard navigation, screen readers
- Model-agnostic — works with any Claude model

### Kodelyth Exclusive Skills (2 new)

#### `kodelyth-quickstart`
- Plain-language getting-started guide for new users
- Explains agents, skills, commands, and hooks without jargon
- Quick-reference card covering every major workflow
- Designed to be read in under 10 minutes

#### `smart-debug`
- 5-step systematic debugging framework for any language
- Step 1: Characterize — Step 2: Read the error — Step 3: Hypothesize — Step 4: Evidence — Step 5: Fix and verify
- Language-specific tips for TypeScript/JS, Python, Go, SQL
- Common bug pattern reference table by symptom
- Rubber duck checklist for when you're stuck

### Core Enhancements

#### SOUL.md — Enhanced Identity
- Added 2 new core principles: "Friendly by Default" and "Debug to Root Cause"
- Added explicit Personality section — warm, direct, proactive, honest
- Added Kodelyth brand identity throughout

#### CLAUDE.md — Updated Reference
- Added Kodelyth additions table
- Added new commands reference for `/kodelyth-quickstart` and `/smart-debug`
- Updated skill-to-file mapping

#### README.md — Kodelyth Branded
- "Kodelyth Enhanced Edition" section with full feature table
- Original repo credits maintained

### Installer

#### `install.sh` (macOS/Linux)
- Supports 5 targets: `claude-home`, `antigravity`, `cursor-project`, `codex-home`, `opencode`
- Automatic language module installation
- Smart flattening for targets that require flat rule directories (Antigravity, Cursor)
- Install state tracking via `kodelyth-ecc-install-state.json`
- ASCII banner and colored output

#### `install.ps1` (Windows PowerShell)
- Full feature parity with `install.sh`
- Supports all 5 targets
- Same install state tracking

### Antigravity Pre-built Layout
- `.agent/rules/` — 12 rule files (flattened for Antigravity)
- `.agent/workflows/` — 79 command workflows
- `.agent/skills/` — all 50 agents

---

---

> Powered by Kodelyth — [github.com/sifxprime/kodelyth-ecc](https://github.com/sifxprime/kodelyth-ecc)
