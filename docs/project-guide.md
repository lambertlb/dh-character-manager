# Project Guide

- [Core guidelines](#core-guidelines)
- [Project coding notes](#project-coding-notes)
- [Roadmap](#roadmap)

## Core guidelines

Use these rules for implementation unless a documented design decision says otherwise.

These guidelines are reusable across projects. Keep repository-specific file
paths, commands, domain data, and workflow configuration in project instructions.

1. Use object-oriented design.
2. Expose behavior through interfaces, not concrete classes.
3. Put truly shared behavior in base classes.
4. Put specialized behavior in child classes.
5. Give each important concept one clear owner.
6. Give each important concept one canonical data shape.
7. Persisted data objects must have explicit canonical interfaces and must not be open-ended unless the design explicitly marks them as extensible.
8. Do not extend strict persisted data objects with `Record<string, unknown>` or arbitrary extra fields.
9. Create and mutate persisted data objects only through their owning interface, manager, or approved factory.
10. Do normalization, validation, and translation in one place only.
11. Keep business logic out of views.
12. Prefer high cohesion.
13. Prefer low complexity.
14. Do not duplicate shared logic.
15. For changes to objective logic, state, ownership, validation, or interaction
    behavior, write requirement-focused failing tests before production code.
    Purely visual changes do not require unit tests for subjective appearance;
    accept them through visual or manual review.
    Classify each handoff before implementation. It is purely visual only when
    it changes no objective behavior. API/data/owner changes, persistence,
    navigation, selection, focus/scroll continuity, and other interaction state
    are logic-bearing even when implemented in a view.
16. Wire concrete objects only through approved composition roots or factories.
17. Refactoring preserves public interfaces, read-model shapes, and externally visible behavior.
18. If ownership or expected behavior is unclear, stop and define it before coding.
19. Unit-test each implementation through its public interface with collaborating
    owners replaced by mocks or fakes at their public boundaries.
20. Give every public interface member and accepted owner requirement isolated
    unit coverage; integration tests and code-coverage percentages are not
    substitutes for requirement coverage.
21. Unit tests must cover success, validation/rejection, no-op behavior, state
    transitions, persistence side effects, and emitted events when those
    behaviors are part of the interface contract.
22. Keep unit and integration test cycles separate. Integration tests validate
    collaboration among owners and must not be the only evidence for behavior
    owned by one interface.
23. Keep unit tests deterministic and fast enough to run continuously during
    implementation.

### Enforcement Rules

Use these concrete mechanisms to satisfy the rules above.

- Export public interfaces to ordinary consumers, not concrete classes.
- Instantiate concrete classes only in approved composition or factory code.
- Treat refactoring as an internal implementation change only.
- Do not change public interfaces, view-model/read-model shapes, persisted shapes, event payloads, or user-visible behavior during a refactor unless an approved design task explicitly says to do so.
- If reducing complexity appears to require a public boundary change, stop and report the design issue instead of coding around it.
- Create canonical data objects through owner commands or approved factories, not scattered object literals.
- Request, command, and contribution payloads that cross manager boundaries must use canonical named interfaces owned by the receiving boundary; do not create manager-local variants for the same concept.
- If multiple managers need to request the same kind of change, create one shared owner API and input interface instead of copying a similar object literal into each manager.
- Split public interfaces from internal privileged interfaces.
- Keep raw storage, replacement, normalization, and mutation methods off public interfaces.
- Give event payloads named interfaces; do not emit ad-hoc payload shapes.
- Use JavaScript `#private` fields or methods for internals that must not be reachable at runtime.
- Put shared manager behavior in base classes before duplicating it in child managers.
- Use protected base-class hooks for shared workflows that child classes specialize.
- Use typed registries or dispatch tables for repeated kind, mode, event, target, or source handling.
- Avoid cascading `if` or `switch` blocks when a typed lookup table can express the rule more simply.
- Keep registry handlers small, cohesive, and named for the behavior they own.
- Views must use manager commands and view models, not persisted data construction or mutation.
- Keep `Record<string, unknown>` at parser, import, validation, or translation boundaries. App-facing data should be typed.
- Add guard tests for illegal concrete imports, owner bypasses, duplicate data shapes, app-facing `Record<string, unknown>`, `as any`, concrete construction outside composition, and public exposure of internal methods.
- Before changing a module, reuse its accepted interface-requirement mapping
  and update the entries affected by the change. A behavioral refactor requires
  reviewing every public member and accepted behavior of the affected owner;
  a small additive change does not require rebuilding unchanged evidence or
  repairing unrelated historical test gaps. Follow the agreed testing budget
  and reuse successful evidence when the relevant code has not changed.
- Test the concrete implementation through the public interface. Constructing
  the application composition root or real collaborating managers makes the
  test an integration test, not a unit test.
- Use mocks or in-memory fakes for collaborating owner interfaces. Do not mock
  the unit under test or assert its private implementation details.
- Treat code coverage as a gap detector only. A high percentage does not prove
  requirement preservation, and execution-only assertions must not be added to
  raise coverage.
- Automated tests must assert objective contracts. Do not unit test subjective
  typography, color, spacing, dimensions, responsive arrangement, text density,
  or visual similarity. Reusing an already-tested component does not require a
  duplicate test merely because it appears in another view. Test only new logic,
  owner wiring, state/interaction behavior, stable accessibility requirements,
  or other machine-verifiable product contracts; use visual/manual review for
  appearance.
- Preserve integration tests for cross-owner workflows, but recreate any
  single-owner responsibility they currently cover as isolated unit evidence.
- Treat every checkpoint that the user will manually accept and commit as a
  completion boundary. Logic-bearing checkpoints must pass the active unit gate;
  checkpoints changing cross-owner workflows, persistence, navigation,
  composition, or objective interaction must also pass the active integration
  gate. Logic-bearing checkpoints must pass the standard independently enforced
  active-module coverage gate. Only unrelated milestone/release gates may be
  deferred.
- Never call a checkpoint complete with a required gate unrun or failing. If the
  testing budget cannot accommodate the required gate, report the checkpoint as
  incomplete and obtain a scope or budget decision.
- Measure cyclomatic complexity with one configured static-analysis tool.
  Editor diagnostics should use the same metric and thresholds.
- Prevent complexity in the initial design: identify small cohesive
  responsibilities, reuse existing owners and helpers, and assess branching
  before implementation. Target complexity 0-4 for new functions. Final lint
  is confirmation, not a planned write-then-refactor stage.
- Treat cyclomatic complexity `0-4` as acceptable, `5-9` as warning/review, and `10+` as must-refactor unless an exception is explicitly documented.
- Treat nesting depth greater than `3` as warning/review.
- Treat function or method length greater than `80` lines as warning/review.
- Do not add new production functions or methods with complexity `10+`.
- Touched production functions or methods with complexity `10+` must be reduced below `10` unless an exception is documented before coding.
- Complexity findings should trend down during refactoring phases.

### Required Architecture Gate

Before any design, task, or code decision, apply these checks:

1. Who owns this concept?
2. What is its canonical interface?
3. Is this creating a second shape?
4. Is this bypassing the owning manager, interface, or factory?
5. Is this duplicating normalization, validation, or translation?
6. Is this creating a manager-local request, command, event, or contribution shape where a canonical owner input should exist?
7. Is this exposing a concrete class where an interface should be used?
8. Is this exposing an internal method on a public interface?
9. Is this refactor preserving public interfaces, read models, persisted shapes, event payloads, and externally visible behavior?
10. Should this repeated branch logic be a typed registry or dispatch table?
11. Should this duplicated behavior live in a base class?
12. Is this object being created through the owning command or approved factory?
13. Is this event using a named payload interface?
14. Is this local fix consistent with the whole application architecture?
15. Does every changed public interface member and owner requirement map to an
    isolated unit test through the public interface?
16. Are collaborating owners mocked/faked rather than reached through the
    composition root?
17. Is an integration test being used as the only evidence for behavior owned
    by this unit?

If any answer is unclear, stop and document the decision before coding.

Every implementation handoff to a subagent must include this gate:

```text
Mandatory architecture gate:
Follow these guidelines and the project's approved architecture and interface contracts.
Do not invent local data shapes.
Do not create manager-local request, command, event, or contribution variants for a shared concept.
Do not bypass owners, managers, interfaces, or factories.
If the task appears to require a new data object, field, event, owner, or interface, stop and report instead of coding.
```

Every implementation review must explicitly report:

- Architecture check: passed or failed
- Data shape check: passed or failed
- Owner/interface check: passed or failed
- Complexity check: passed, warning, or failed
- Tests/checks: passed or failed

### Quick Review Checklist

- Is this concept already implemented elsewhere?
- Does this class own the data it is manipulating?
- Are we introducing a second shape for the same concept?
- Is this manager creating a request, command, event, or contribution object whose shape already belongs to another owner?
- Is this persisted data object protected by an explicit canonical interface?
- Can this persisted object be created or mutated only through its owning boundary?
- Are we adding arbitrary fields to a strict persisted object?
- Is translation happening in more than one place?
- Is a concrete class imported outside approved composition, factory, or test code?
- Is a concrete object constructed outside approved composition, factory, owner, or test code?
- Is a public interface exposing privileged storage or replacement methods?
- Does this event payload have a named interface?
- Is `Record<string, unknown>` confined to parser/import/validation/translation boundaries?
- Is this refactor internal-only, with no public interface, read-model, persisted-shape, event-payload, or user-visible behavior change?
- Did any touched `10+` complexity function get reduced or explicitly documented?
- Is repeated event, kind, mode, target, or source handling implemented through a registry?
- Is duplicated manager workflow implemented in a base class?
- Should TypeScript `private` become JavaScript `#private` for runtime enforcement?
- Is the view doing manager work?
- For each changed objective logic or behavior requirement, was the smallest
  useful failing test written before implementation—and were subjective visual
  requirements kept in visual/manual acceptance instead?
- Is every public interface member and accepted behavior mapped to an isolated
  unit test?
- Do unit tests use mocked/fake dependencies at public boundaries rather than
  the composition root or real collaborating managers?
- Are success, rejection, no-op, state, persistence, and event behaviors tested
  where the interface requires them?
- Are integration tests reserved for genuine cross-owner workflows rather than
  substituting for missing owner-level unit tests?
- Does coverage reveal any untested production path, and were gaps closed with
  meaningful requirement assertions rather than execution-only tests?
- Did the configured complexity check run, and did it avoid new or touched `10+` production functions?
- Does this change improve cohesion and reduce complexity?

## Project coding notes

These notes apply the generic core guidelines to this project.

Repository handoffs cite the [core guidelines](#core-guidelines) and the
[application owner and interface boundaries](app-ui-architecture.md#owner-and-interface-boundaries).

### Current Direction

- manager ownership should be strong
- shared concept handling should be centralized
- `CharacterManager` is the persistence boundary for character document writes
- feature managers should coordinate through owned APIs instead of duplicating shared logic
- every concrete application manager should derive from `BaseManager`
- a manager that owns one replaceable character-document slice should derive
  from `CharacterSliceManager` unless it documents a concrete reason the slice
  abstraction does not fit

### Implementation Subagent Direction

- use one reusable implementation subagent for all phases performed on the same
  feature branch
- find and resume the existing branch subagent before considering a new one;
  use concise follow-up handoffs and preserve its repository/test context
- reread only changed or newly relevant instructions when prior reading is
  retained; do not repeat full onboarding for each phase or review fix
- hand off and accept one phase at a time so each phase keeps its own
  architecture and verification gate
- start a new implementation subagent when the feature branch changes
- replace a same-branch subagent only when it is blocked, loses required
  context, or stops following the architecture gate
- implementation subagents must not create or delegate to further subagents

### Shared Concept Direction

- enhancements should converge on one canonical definition
- one owning enhancement interface should normalize, validate, and translate enhancements
- one concrete `DerivedDataManager` implements `IDerivedDataManager` for derived reads and `IEnhancementManager` for enhancement queries/commands over one shared ledger and transaction boundary
- do not introduce a second concrete enhancement manager, duplicate state, adapters, or synchronization between the two interfaces

### Manager Extension Decision

Before introducing a new manager, coordinator, or service:

- inspect `BaseManager`, `CharacterSliceManager`, and the existing public manager
  interfaces for an appropriate extension point
- when all relevant owners share a hierarchy and the behavior has a safe
  default, prefer a base implementation with polymorphic child overrides
- expose the shared capability through public interfaces so consumers do not
  depend on concrete manager classes
- extend an existing owner when the behavior belongs to that owner's domain
- introduce a coordinator only when it genuinely orchestrates multiple owners
  or owns workflow state that cannot be expressed by the existing hierarchy
- every proposed new manager must explain why an existing base capability,
  owner, or interface cannot provide the behavior

### Complexity prevention

- For this TypeScript application, `npm run lint:complexity` runs ESLint's
  `complexity` rule and is the authoritative complexity command. VS Code
  CodeMetrics should use matching thresholds.
- For nontrivial work, briefly identify the existing owner, small cohesive
  responsibilities, and any reusable helpers or typed dispatch before writing
  production code. Include this in the normal handoff; do not create a separate
  design document or review cycle for routine changes.
- Design new functions for complexity 0-4. Keep validation, orchestration, and
  rendering separate where they are distinct responsibilities; prefer guard
  clauses and existing polymorphic/typed dispatch over nested branching.
- Do not write a large branch-heavy implementation with a planned cleanup pass.
  If the proposed function needs complexity 5-9, assess its cohesion before
  coding. Complexity 10+ is not an acceptable first implementation for new code.
- Check touched legacy functions before extending them so required simplification
  is part of the initial design, rather than a surprise at final acceptance.
- Run the authoritative complexity check after the first coherent implementation
  of nontrivial changed code, before broad test/coverage gates. Reuse that result
  at acceptance if production code has not changed; rerun only when invalidated.
- Split by responsibility, not merely to lower a metric. Do not add needless
  indirection, wrappers, managers, or public interfaces to evade complexity limits.

### View Boundary

- views render and collect input
- views call managers
- views do not define rule semantics
- views do not implement shared concept translation
- views do not recreate reusable domain detail formatting; equipment, cards,
  features, enhancements, effects, conditions, and similar domain details should
  use shared detail managers
- views must use the shared info-control component and shared compact info-icon
  size; do not define local `i` icon sizing per view
- user-facing numeric controls in app views must use the shared
  `createNumberStepper(...)` control from `src/app/views/shared.ts`
- do not use browser `input[type="number"]` controls for app UI; they do not
  behave reliably enough on tablets
- Interactive rerenders must preserve the user's working position. Replacing a
  dialog, form, list, or control subtree after an input/change event must not
  reset the active control, text cursor/selection, dialog scroll position, or
  relevant nested scroll position. Prefer targeted DOM updates when practical;
  when replacement is required, capture stable semantic focus/scroll anchors
  before rendering and restore them after rendering.
- A reusable dialog or form that rerenders from owner previews must have stable
  interaction tests covering consecutive text edits and consecutive selections
  below the initial viewport. Testing only the resulting values is
  insufficient.
- parser, import, validation, and other non-user-facing technical boundaries are
  exempt, but subagents should call out any exception in their completion report

### Test Boundary

#### Testing time budget and execution cadence

- Budget testing at no more than one third of planned active phase time.
  Include test/fixture authoring, test debugging, execution, coverage analysis,
  and test-evidence review; do not count only command runtime. Exclude user or
  usage-limit waits, and do not double-count overlapping checks.
- The architect states implementation and testing time estimates in the
  handoff. Reassess before adding checks or approaching the budget; report
  actual time by category at completion. Never pad implementation time to meet
  the ratio. If required checks cannot fit, report the remaining work and obtain
  a scope/budget decision rather than silently overrun or claim unrun checks passed.
- During implementation, write focused failing tests only for changed objective
  logic or behavior requirements and run only the affected test/module suite.
  Pure styling, layout, and other subjective presentation changes use visual or
  manual acceptance instead. Reuse existing fixtures and accepted interface or
  shared-component evidence. Do not rebuild a whole-owner test matrix, duplicate
  a component's tests for each consumer, or fix unrelated historical test gaps
  for a small additive change; full interface re-inventory is for refactors that
  can affect existing owner behavior.
- Before handoff, classify the work as `purely visual` or
  `logic-bearing/mixed`. Purely visual means no objective contract changes.
  Changes to APIs, canonical or persisted data, owners, events, read models,
  validation, navigation, profile selection, focus/scroll continuity, saving,
  or other interaction state are logic-bearing/mixed. The presence of styling
  work does not make a mixed checkpoint eligible for the visual-only exception.
- For logic-bearing/mixed work, run the applicable final unit and integration
  gates once after the implementation stabilizes. Run pack, typecheck, and
  complexity gates as required by the repository and task plan. Run independent
  checks concurrently when their tooling does not share mutable outputs. The
  architect audits the diff and supplied evidence rather than repeating the
  subagent's successful commands.
- A user-reviewed, separately committed checkpoint is a completion boundary,
  not merely an intermediate edit. Every logic-bearing/mixed checkpoint runs
  `npm test`. It also runs `npm run test:integration` when it changes a
  cross-owner workflow, persistence, navigation, composition, or objective
  interaction behavior. Task plans may defer unrelated all-module coverage or
  release gates, but may not defer these directly applicable gates.
- Use focused module coverage during implementation to locate objective evidence
  gaps. At every logic-bearing/mixed completion boundary, run
  `npm run test:coverage` once so every active module passes independently. That
  final run replaces a separate final focused coverage run for the same code.
  Release/milestone acceptance may repeat the all-active gate after later work.
- After a failure or later edit, rerun the failing/affected checks only. Broaden
  again only for a concrete uncovered risk. Stop once required gates pass.
- A required gate that cannot fit the agreed testing budget is reported as
  unfinished work. The checkpoint remains incomplete until the architect and
  user change scope/budget or the gate passes.
- Keep completion reports concise: changed requirements, command results,
  coverage, exceptions, and time split. Reference existing evidence instead of
  reproducing exhaustive unchanged-member tables.

#### Unit boundaries and quality requirements

- permanent unit tests exercise one manager, read model, parser, compiler unit,
  or other owner through its public interface
- replace collaborating managers and external boundaries with mocks or
  in-memory fakes that implement their public interfaces; do not construct the
  application composition root or use real collaborators in a unit test
- before refactoring a module, inventory every public member and accepted
  requirement of every interface the module implements or exposes and map each
  to isolated unit tests
- cover success, validation/rejection, no-op behavior, state transitions,
  persistence/cache effects, and emitted events whenever the interface owns
  those behaviors
- integration/workflow tests are a separate cycle for collaboration among
  owners; they must not be the only coverage for a requirement owned by one
  interface
- `npm test` runs the current active isolated-unit gate
- `npm run test:module -- <ModuleName>` runs the tests cataloged for one module
- `npm run test:coverage:module -- <ModuleName>` runs that module's isolated
  unit coverage and prints the summary in the terminal
- `npm run test:coverage` runs every active refactored production module as a
  separate coverage gate and reports each module independently; it must not
  merge percentages in a way that lets strong modules hide a weak module
- refactored logic-bearing production modules require at least 90% line,
  statement, and function coverage and 85% branch coverage; investigate every
  shortfall, but add a test only when an objective requirement is missing
- exclude only generated, type-only, or purely declarative presentation code
  from coverage, and document any presentation-code exception before
  implementation; never exclude view logic, owner wiring, interaction state,
  or accessibility behavior
- coverage is a gap detector, not proof of correctness; do not add
  execution-only assertions or tests coupled to private implementation merely
  to raise a percentage
- unit tests should target an average of at most 10 ms per test, with no
  individual unit above 100 ms without a documented reason
- the active task plan controls when integration and complete application
  suites run; do not silently fold them into the unit-test command
- `npm run test:pack` is the permanent pack regression gate once established;
  every later implementation phase runs it even when pack code was not touched
- do not unit test subjective view appearance, including typography, colors,
  spacing, dimensions, responsive arrangement, text density, or visual
  similarity; verify those qualities through visual/manual acceptance
- do not assert CSS classes, pixel values, DOM nesting, screenshots, or snapshots
  merely to preserve an appearance; a deliberately automated visual-regression
  system requires separate approval and is not part of the unit suite
- keep only minimal view tests proving new objective behavior: owner wiring,
  shared control use, accessibility-critical semantics, interaction continuity,
  stable content presence/absence, or another machine-verifiable product
  contract
- when a view only composes an already-tested shared component without changing
  its behavior, do not duplicate that component's tests in the consuming view
- after a view design is accepted, remove temporary acceptance tests or convert
  any enduring objective assertion into a manager/read-model/contract test

## Roadmap

Keep active implementation tasks in [UiTasks.md](../UiTasks.md). This section
holds deferred work and design commitments that survive replacement of that plan.

### Future enhancement — Generic class-resource tracking

Status: **proposed; design and implementation not yet approved**.

Focus and Favor already have owner-backed tracks. A future design may define
generic pack-authored resources with initial values and limits, saved character
values, and manual adjustment. Define source ownership and
reuse existing managers/contracts where possible before implementation. Do not
parse arbitrary prose in the application or introduce class-name dispatch.
Automated spending/recovery rules are a separate scope decision.

### Version 1 help exports

Settings exports the bundled application guide as `DH_APP_HELP.md` and the
imported rules reference as `DH_SRD_HELP.md` when SRD Markdown is available.
Players can give both files to an external AI assistant for workflow guidance
and rules explanations. See the [Help and AI Tutor design](app-ui-architecture.md#help-and-ai-tutor-direction).

### Next project-wide feature — Shared version governance

Status: **deferred until after Version 1**.

Reason for deferral: version governance affects application builds, pack builds,
Help builds, character persistence, compatibility checks, migrations, and
release operations. Implementing it inside the Help feature would materially
delay delivery to testers and obscure the Help work.

The feature must cover:

- an inventory of every existing application, pack, Help, and character version
  or compatibility field and its current owner
- a clear distinction between application release versions, pack content
  versions, Help content versions, and pack/Help/character schema versions
- one source-controlled, language-neutral source of release and compatibility
  metadata consumed by every build target
- explicit developer commands for setting or incrementing versions; ordinary
  builds must remain deterministic and must not increment versions implicitly
- generated pack and Help metadata derived from the shared source rather than
  edited in generated artifacts
- the current character schema version embedded by the application in new and
  newly saved migrated character files
- explicit, ordered character migrations for supported older schemas and clear
  rejection of unsupported future or obsolete schemas
- compatibility rules among the application, pack, Help, and character formats
- build validation that rejects stale, contradictory, or unsupported metadata
- release tests and documentation describing which version changes require
  content-version changes, schema-version changes, migrations, or compatibility
  changes

Acceptance requires proving that one intentional version change flows through
all applicable generated artifacts, that unchanged inputs remain byte-for-byte
deterministic, and that supported/unsupported character and content versions
are handled predictably.

#### Provisional tester-release policy

Until shared version governance is implemented:

- preserve the existing pack and character version behavior
- use one fixed initial Help schema/version value supplied to the Help build
- generate Help compatibility metadata from the current app and pack metadata
- ship the application, pack, and Help together as a matched bundle
- do not change the pack or character schema as part of the Help feature
- avoid changing the Help schema after testers receive the first bundle
- do not promise compatibility between independently mixed tester releases
- record any unavoidable schema change as a blocker requiring this roadmap item
  to be started before that change is released
