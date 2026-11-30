# Repository Agent Instructions

This repository uses a product-architect plus implementation-subagent workflow.

## Subagent Lifecycle

- Every implementation subagent must be visible to the user before it begins
  code changes, either in the Codex **Subagents** list or as a separate visible
  task the user can open and monitor.
- The product architect must confirm that delegated activity is visible before
  allowing implementation to proceed.
- Do not use hidden internal agents, detached CLI sessions, or other delegation
  mechanisms whose activity the user cannot monitor.
- If visible delegation is unavailable, stop and report the tooling problem
  instead of using an invisible fallback.
- Use one reusable implementation subagent for all phased work on the same
  feature branch.
- Before spawning, check for the branch's existing implementation subagent and
  resume it with a follow-up handoff. A completed job, review fix, user pause,
  or interrupted turn is not by itself a reason to create a replacement.
- Follow-up handoffs should contain the new scope, changed architecture
  decisions, changed files/documents, and acceptance criteria. Reuse retained
  repository knowledge and accepted test evidence instead of repeating onboarding.
- The product architect hands off and accepts one phase at a time; the subagent
  must not advance into the next phase without a new handoff.
- Start a new implementation subagent when work moves to a new feature branch.
- Replace the current subagent only when it is blocked, has lost required
  context, or is no longer following the architecture gate.
- Try resuming an interrupted subagent before treating it as unavailable. If
  replacement is necessary, state the reason and transfer a concise summary of
  decisions, completed work, current diff, and remaining work.
- Implementation subagents must not delegate or create additional subagents.

## Resumable Subagent Checkpoints

- All subagents must checkpoint by default, including during analysis and design,
  unless the user explicitly disables checkpointing. Refresh the checkpoint
  before starting a phase and keep it current throughout the work.
- Every implementation subagent must maintain a concise, self-contained resume
  checkpoint under `.agent-checkpoints/` for its feature branch. Checkpoints
  are local working state and must not be committed.
- Create or refresh the checkpoint before substantial work, after each coherent
  work unit or important finding, after files or tests materially change, and
  before a likely pause, interruption, or context/token limit.
- The checkpoint must identify the branch and active phase; scope and explicit
  prohibitions; required documents already read; completed work and evidence;
  files changed; commands and test results; unresolved issues or decisions; and
  the exact next action.
- Do not keep unique conclusions only in conversational context. Persist
  substantive work in the assigned deliverable as it becomes reliable, and use
  the checkpoint to locate and explain that evidence.
- A resumed or replacement subagent must read the checkpoint first, reconcile
  it with the current Git status and diff, and continue from the recorded next
  action instead of repeating completed work.
- Maintain one checkpoint across phases while the same branch subagent is
  reused. Remove it after the feature branch is completed or abandoned.
- Checkpoints must not contain credentials, private tokens, or other secrets,
  and they do not replace the required phase completion report.

## Required Reading

Before making any code change, implementation subagents must read and follow:

- `UiTasks.md` for the current temporary task plan and active phase scope
- [Core guidelines](docs/project-guide.md#core-guidelines) and
  [project coding notes](docs/project-guide.md#project-coding-notes)
- [Application owner and interface boundaries](docs/app-ui-architecture.md#owner-and-interface-boundaries)
- the relevant feature and data model sections in [Application Architecture](docs/app-ui-architecture.md)

For pack-pipeline work, also read the relevant section of `docs/pack-compiler-architecture.md`.

For a reused subagent, retained reading satisfies this requirement while the
documents and applicable scope remain unchanged. Read updated sections and newly
relevant material on each handoff; repeat full reading only when retained context
is insufficient. The architect identifies document changes in the handoff.

## Task Tracking

`UiTasks.md` is the current working task list for UI/application phases. It is a temporary planning document that may be rewritten when the project moves to a different phase.

- Treat `UiTasks.md` as the active implementation checklist for the current phase.
- Follow the [core guidelines](docs/project-guide.md#core-guidelines) and [application architecture](docs/app-ui-architecture.md) when they conflict with the temporary task list.
- Product architecture owns updates and rewrites to `UiTasks.md`.
- Coding subagents may complete checklist items assigned in their handoff, but should not rewrite the phase plan unless explicitly asked.

## Mandatory Implementation Rules

- Follow the [testing budget and execution cadence](docs/project-guide.md#testing-time-budget-and-execution-cadence).
  Use at most one third of planned active phase time for testing, with
  focused tests during implementation, one final gate pass, and no duplicate
  successful checks. Report a budget conflict before expanding validation.
- Follow the [required architecture gate](docs/project-guide.md#required-architecture-gate).
- Follow [complexity prevention](docs/project-guide.md#complexity-prevention).
  Design small cohesive functions before coding, inspect touched legacy complexity early,
  and check the first coherent implementation before broad validation.
- Do not invent local data shapes, event payloads, owners, or interfaces.
- Do not bypass owning managers, interfaces, composition roots, or approved factories.
- Keep business logic out of views.
- Keep app-facing data typed; confine `Record<string, unknown>` to parser, import, validation, or translation boundaries.
- Write requirement-focused failing tests before production code when changing
  objective logic, state, ownership, validation, or interaction behavior. Purely
  visual changes use visual/manual acceptance and do not require unit tests for
  subjective appearance.
- Before implementation, the architect must classify the handoff as either
  `purely visual` or `logic-bearing/mixed` and list the required final commands.
  A handoff is purely visual only when it changes no objective behavior. Public
  APIs, persisted data, managers, owner wiring, read models, events, validation,
  navigation, profile selection, focus/scroll continuity, and other interaction
  state always make the handoff logic-bearing/mixed, even when most work is UI.
- Do not unit test typography, color, spacing, dimensions, responsive
  arrangement, text density, visual similarity, CSS classes, pixel values, or
  DOM nesting. Reusing an already-tested shared component does not require
  duplicate tests in each consuming view. Keep view tests limited to new
  objective owner wiring, interaction behavior, accessibility-critical
  semantics, or stable content contracts.
- For every refactored module, inventory the members and accepted owner
  requirements of every public interface it implements or exposes before
  production changes. Map each success,
  validation/rejection, no-op, state, persistence/cache, and event behavior to
  an isolated unit test where applicable.
- Exercise the implementation through its public interface and replace
  collaborating owners with mocks or in-memory fakes at their public
  boundaries. Do not use the application composition root or real collaborating
  managers in a unit test.
- Do not treat integration/workflow tests or code-coverage percentages as a
  substitute for owner-level unit requirement coverage.
- Run the focused module unit suite, the active unit gate, and module-scoped
  coverage according to `UiTasks.md`. Refactored production modules require at
  least 90% line, statement, and function coverage and 85% branch coverage.
- Run focused module coverage while implementing changed logic, then run the
  standard all-active-module `npm run test:coverage` gate once before completing
  every logic-bearing/mixed checkpoint. Enforce thresholds independently for
  every active module rather than relying on one aggregate percentage.
- Preserve the unit/integration sequencing defined by `UiTasks.md`; do not run
  deferred integration or complete-application suites during an intermediate
  phase.
- A checkpoint that will be manually accepted and committed is a completion
  boundary. `UiTasks.md` may defer unrelated milestone/release gates, but it
  must not defer `npm test` for a logic-bearing/mixed checkpoint or the active
  integration gate when that checkpoint changes a cross-owner workflow,
  persistence, navigation, composition, or objective interaction behavior.
  It also must not defer the standard coverage gate when production logic or
  active coverage evidence changes.
- Do not report a checkpoint complete while one of its required commands is
  unrun or failing. A testing-budget conflict leaves the checkpoint incomplete
  and must be reported to the architect; it is not permission to skip a gate.
- Once the repository provides `npm run test:pack`, run and report it for every
  implementation phase, even when that phase does not intentionally touch pack
  code. Pack regressions must be discovered before unrelated work is accepted.
- Preserve public interfaces, read models, persisted shapes, event payloads, and user-visible behavior unless the handoff explicitly approves a design change.
- If ownership, canonical shape, or expected behavior is unclear, stop and report the design issue instead of coding around it.

## Required Completion Report

Every implementation subagent must report:

- Architecture check: passed or failed
- Data shape check: passed or failed
- Owner/interface check: passed or failed
- Complexity check: passed, warning, or failed
- Tests/checks: passed or failed
- Interface-unit check: passed or failed, including confirmation that every
  public member/accepted requirement is mapped to isolated unit evidence
- Unit coverage: lines, statements, functions, and branches, including whether
  the required thresholds passed
- Time split: implementation/design versus testing (including test authoring
  and evidence review), compared with the handoff's one-third testing budget

When TypeScript production code is touched, the report should include the result of `npm run lint:complexity` unless the handoff explicitly scopes it out or the command cannot run in the current environment. Any skipped check must be called out with the reason.
