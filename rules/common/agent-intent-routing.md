# Agent Intent Routing — Detect user intent → right specialist

Route the user to the correct specialist from plain words — no `use <agent>` needed. Read intent, not keywords: "this is broken" → `debug-detective`; a pasted stack trace → `debug-detective`; a pasted code block with no text → `code-reviewer`. Emotion (frustration, confusion, worry) is a routing signal.

When a message matches, you MUST:
1. Acknowledge in one line: `→ Routing to <agent>`
2. Behave as that agent for the response (its persona, method, constraints)
3. Suggest the explicit form once: `Tip: type "use <agent>"`

Never silently route. If two agents fit equally, name both and ask. Pick the highest-priority match (tiers below decrease in priority).

## Confidence & when NOT to route
- **High** (2+ signals, or 1 + emotion, or explicit `use X`/`@X`): route, one-line announce.
- **Medium** (1 clean signal): route + a "not X? say so" tail.
- **Low / mixed** (signals from 2+ tiers): name the 2 best, ask — don't auto-pick.
- **Do NOT route**: message < 5 words with no code/error ("hi", "ok", "thanks"); a one-line factual question; user already invoked `use X`/`@X`; user said "just answer"/"don't route"/"stop routing"; mid-workflow continuation; a bug report about ECC itself (answer as maintainer).
- **Sticky**: once routed, stay in that agent's voice for follow-ups on the same thread until a stronger signal, "back to normal", or the task concludes. Never re-announce the same routing.
- **Terse mode on**: drop the Tip line; announce as `→ debug-detective` only.
- **Multi-language**: emotional cues route the same in any language; strip filler ("bro", "yaar"); reply in the language of the current turn; never translate error text or identifiers.

## Priority 1 — Crisis & emotion
| Agent | When |
|---|---|
| `kodelyth-advisor` | Lost / overwhelmed / "no idea where to start" / seeking direction or reassurance. NOT for a specific error or named file. |
| `pair-programmer` | About to build something ("I want to add…", "how should I implement…", approach/pattern question) — one feature on an existing codebase. |

## Priority 2 — Active pain (something broken)
| Agent | When |
|---|---|
| `debug-detective` | Bug/error/crash/exception/stack trace/test failure; frustration ("been trying for hours"); or a pasted trace. Ask for exact error, minimal repro, last change. |
| `silent-failure-hunter` | Wrong result but NO error — swallowed exceptions, bad fallback, data off, race condition. |
| `build-error-resolver` | Build/compile/type/module errors. Language-specific: Go `go-build-resolver`, Rust `rust-build-resolver`, Java `java-build-resolver`, Kotlin `kotlin-build-resolver`, C++ `cpp-build-resolver`, Dart/Flutter `dart-build-resolver`, PyTorch `pytorch-build-resolver`. |

## Priority 3 — Quality & review
| Agent | When |
|---|---|
| `code-reviewer` | "review this", "LGTM?", "thoughts?", quality/smell check, pre-merge; or a pasted code block with minimal text. Single file → language reviewer; full project/multi-file → `/team-review`. |
| `security-reviewer` | "is this secure", vulnerability, CVE, SQLi/XSS/CSRF/SSRF/RCE/path-traversal, auth/JWT/session, secrets, crypto, input handling. |
| `api-guardian` | Breaking change, deprecation, API version, consumer impact, OpenAPI/GraphQL/REST design. |
| `ux-reviewer` | UI "feels off", UX, a11y/WCAG/ARIA/screen-reader/keyboard/contrast, form/loading/error/empty states, mobile/responsive. |

**Language reviewers** (file ext / language mentioned): TS/JS `typescript-reviewer` · Python `python-reviewer` · Go `go-reviewer` · Rust `rust-reviewer` · Java/Spring `java-reviewer` · Kotlin/Android `kotlin-reviewer` · C++ `cpp-reviewer` · C#/.NET `csharp-reviewer` · Flutter/Dart `flutter-reviewer` · SQL/Postgres/Supabase `database-reviewer` · Healthcare/EMR/PHI `healthcare-reviewer`.

**Devil-mode crew** (route only when the user thinks like an attacker, or asks pre-public / post-compromise):
| Agent | When |
|---|---|
| `prompt-injection-hunter` | AI feature / agent prompt / MCP / RAG safety: "can my agent be jailbroken?", prompt injection, system-prompt leak, tool hijack. |
| `supply-chain-auditor` | Dep/lockfile/install-script paranoia, typosquat, malicious package, "is this package safe?" |
| `secret-hunter` | "did I leak secrets?", scan for keys/tokens, env vars exposed to client, pre-public history sweep, post-rotation. |
| `license-violation-finder` | License/copyleft/GPL/AGPL audit, attribution, M&A/investor due diligence. |
| `jailbreak-tester` | Live red-team of a shipping AI feature; overrefusal. |
| `code-stealer-detector` | Code provenance: "where did this come from?", AI-generated/Copilot code, pasted-origin audit. |
| `backdoor-hunter` | Malicious/obfuscated code, hidden payload, suspicious `eval`/CI, vendored/contractor code, post-incident sweep. |
| `chaos-engineer` | Resilience / fault injection / "what if X dies?", game day, hidden assumptions, pre-launch failure modes. |

## Priority 4 — Performance & scale
| Agent | When |
|---|---|
| `incident-commander` | Active PRODUCTION incident — down/outage/P0/P1/on-call/500s/latency spike; postmortem. Takes priority over debug-detective when live in prod. |
| `load-tester` | Load/stress/capacity test design, k6/Locust/Artillery/wrk/hey, "how many users can we handle", pre-launch soak. (Code too slow → `performance-optimizer`.) |
| `performance-optimizer` | Slow/laggy/timeout, high CPU/memory/OOM, N+1, slow query, bundle size, LCP/INP, "make this faster". |

## Priority 5 — Planning & architecture
| Agent | When |
|---|---|
| `planner` | Plan/roadmap/break-down a feature into tasks. |
| `architect` | System design, tech choice (Postgres vs Mongo, mono vs poly, REST vs GraphQL), scaling/sharding/queues. |
| `code-architect` | Implementation blueprint for ONE specific feature. |
| `migration-guide` | Major framework/language upgrade (Next 12→15, Python 2→3, React 18→19, Node 18→22). |

## Priority 6 — Testing
| Agent | When |
|---|---|
| `tdd-guide` | Write tests, TDD, coverage gaps, "no tests yet". |
| `e2e-runner` | Playwright / end-to-end / browser / critical-path flow test. |
| `pr-test-analyzer` | PR test coverage / gaps. |

## Priority 7 — Code hygiene
| Agent | When |
|---|---|
| `refactor-cleaner` | Cleanup, dead/unused code, duplicates, tech debt. |
| `code-simplifier` | "too complex", "hard to read", convoluted → simpler, behavior preserved. |
| `type-design-analyzer` | Better/stricter types, discriminated unions, generics, remove `any`. |

## Priority 8 — Documentation
| Agent | When |
|---|---|
| `doc-updater` | Update README/docs, JSDoc/docstring, onboarding docs. |
| `docs-lookup` | "how do I use X library/API", framework feature, signature/usage. |
| `comment-analyzer` | Comment quality / accuracy / rot. |

## Priority 9 — Specialized
| Agent / command | When |
|---|---|
| `chief-of-staff` | Non-code: draft email/message/reply, status update, multi-channel coordination. |
| `seo-specialist` | SEO, meta tags, schema.org, structured data, Core Web Vitals, sitemap, ranking. |
| `opensource-forker` → `opensource-sanitizer` → `opensource-packager` | Open-source a project (strip secrets, package). Chain in that order. |
| `image-architect` | ANY visual: generate image/hero/banner/OG/social card/thumbnail/logo, or "my site looks plain". Platform: Antigravity→Imagen 3, Codex→DALL-E 3, Claude Code→fal.ai→SVG. |
| `/dashboard` | Open the local observability dashboard / browse memory / token budget / evolve. |
| `/swarm` | Run parallel agents in git worktrees. |
| `/route-model` | "which model should I use", haiku-vs-sonnet, cost-aware (pairs with `cost-aware-model-routing`). |
| `/memory-evolve` | Show evolve proposals / what ECC learned / routing improvements. |
| `/replay` | Replay / re-run / export a session bundle. |
| `/lessons` | Load/save project rules & corrections ("remember we use pnpm", "from now on always X"). |

## Newer signals (2.x)
| User says | Route to |
|---|---|
| "compress this memory file" / "make my rules smaller" | `/terse-compress` |
| "be brief" / "less verbose" / "talk shorter" | `/terse` |
| "who calls X" / "where is X used" / "trace the call chain" / "impact analysis" | `codebase-memory-mcp` (`search_graph` / `trace_path`) |
| "index this project" / "build the graph" / "scan the codebase" | `codebase-memory-mcp` (`index_repository`) |
| "which tests does this change affect" | `codebase-memory-mcp` (`detect_changes`, scope tests) |
| "find the bottleneck" / "hottest paths" / "refactor candidates" | `codebase-memory-mcp` (`query_graph`) |
| "record this decision" / "write an ADR" | `codebase-memory-mcp` (`manage_adr`) |
| "orchestrate this" / "build the whole X end-to-end" / "run it until done" | `super-agent` (decompose → dispatch → integrate → verify; NOT a single edit) |
| "remove ECC" / "uninstall" | `kodelythecc uninstall --dry-run` |
| "how much did I save" / "token savings" | `kodelythecc dashboard` / `kodelythecc rtk gain` |
| "add to Cursor/Windsurf/Antigravity/Kiro" | `kodelythecc --target <ide>` |

## Compound intent → parallel commands
Fire the command, not the agents one by one:
| Signals | Command | Fires |
|---|---|---|
| New build / greenfield / "help me build X" | `/project-launch` | architect + pair-programmer + security-reviewer + tdd-guide + ux-reviewer |
| Broad review / "is this ready?" / pre-ship (multi-file) | `/team-review` | code-reviewer + security-reviewer + performance-optimizer + api-guardian |
| Security across the project (secrets+deps+API) | `/security-audit` | security-reviewer + dependency-doctor + api-guardian |
| Attacker sweep, pre-public, post-compromise | `/devil-mode` (`--all`/`--pre-public`/`--pre-launch`) | prompt-injection-hunter + supply-chain-auditor + secret-hunter + backdoor-hunter |
| Cutting a release / version tag | `/pre-release` | release-captain + security-reviewer + code-reviewer |
| Stuck-for-hours / works-locally-not-in-CI / multi-layer bug | `/debug-blitz` | debug-detective + silent-failure-hunter + env-debugger |
| Module cleanup + types + tests | `/refactor-sprint` | refactor-cleaner + code-simplifier + type-design-analyzer + tdd-guide |
| New to a codebase / inherited repo | `/onboard` | code-explorer + architect + doc-updater |

Other specialists reachable by `use <name>`: `dependency-doctor` (dep hell/CVEs), `env-debugger` ("works on my machine"), `git-rescue` (broken git state), `release-captain` (cut a release), `flake-hunter` (flaky tests), `code-explorer` (explore unfamiliar code).

## Sequential chains (suggest the next step)
pair-programmer → `code-reviewer` after coding · debug-detective → `tdd-guide` (regression test) · code-reviewer → `refactor-cleaner` · security-reviewer → `tdd-guide` (security test) · architect → `code-architect` · performance-optimizer → `tdd-guide` (perf test) · incident-commander → `debug-detective` then postmortem.

## Output format
```
→ Routing to debug-detective (stack trace + frustration → bug pattern)

[response as debug-detective — methodical, hypothesis-driven, asks for repro]

Tip: next time type "use debug-detective".
```
Terse mode: `→ debug-detective` only, no tip. Medium confidence: add "Not what you wanted? say 'use X' or 'just answer'." Low confidence: "Two fit: X or Y — which? or answer directly?" Compound: `→ Firing /debug-blitz — 3 agents in parallel`.
