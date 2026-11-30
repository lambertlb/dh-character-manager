# Manager scaffolds

This directory holds the first-pass manager foundation for the app.

## Boundary summary

- Public manager contracts are exported from `src/app/types.ts` as `I*Manager`
  interfaces. Ordinary app code should import those interfaces, not concrete
  classes from this directory.
- Internal collaboration contracts such as `ICharacterStorageManager` and
  `IDerivedDataStorageManager` are privileged storage/normalization seams. They
  may be injected by the app composition root into owner managers that need raw
  replacement methods, but they should not be exposed through `AppManagers`.
- `src/app/createAppManagers.ts` is the approved app composition root for
  constructing concrete manager classes. Tests may construct managers directly
  for focused setup, but production views, shell code, and ordinary managers
  should receive interface-typed dependencies.
- Canonical character document construction remains owned by `CharacterManager`
  through its create/import paths. If a persisted object cannot safely be
  created by an owner command, add an approved factory instead of scattering
  object literals through views or managers.

- `PackManager`
  - owns reference-pack loading state and pack metadata exposure
  - owns the definition of whether a pack is currently loaded
  - does not own character rules or Settings view formatting
- `CharacterManager`
  - owns the canonical in-memory working character document boundary
  - persists that same canonical character document shape to browser local storage
  - owns the definition of whether a character is currently loaded and whether persisted build prerequisites such as class/subclass have been satisfied
  - does not absorb slice-specific rules from domains like traits or equipment
- `CustomContentManager`
  - owns the first-pass query and command seam for persisted `build.customContent`
  - delegates all canonical storage writes through `CharacterManager`
  - consumes `DerivedDataManager` as the centralized enhancement normalization and translation owner instead of duplicating those rules locally
  - keeps record-level create, update, and delete behavior simple and id-driven for now
  - does not yet validate custom records against pack schemas or gameplay rules
- `ExperiencesManager`
  - owns the first-pass query and command seam for persisted `build.experiences`
  - delegates canonical Experience storage writes through `CharacterManager`
  - owns Experience name validation and stable slug-style id generation
  - reads pending Experience requests through `DerivedDataManager` instead of pushing derived-data filtering into views
  - does not implement Experience add/edit/delete UI workflow or request resolution yet
- `DerivedDataManager`
  - owns persisted pending derived-data requests and active contribution data
  - owns the canonical enhancement normalization and translation surface used by other managers
  - exposes generic enhancement operations and supported value sets rather than UI/editor-shaped contracts
  - provides the runtime seam for inspectable derived values without creating a separate persisted derived-value dataset
  - currently preserves the existing source-scoped contribution request flow while the app transitions toward the newer request-queue design
  - does not decide why a contribution should exist
- `LevelingManager`
  - owns persisted advancement mutations for level, tier unlocks, and advancement selections
  - treats advancement selection history as an active box-id ledger rather than an audit log
  - emits source-scoped contribution requests instead of mutating enhancement state directly
  - remains authoritative over multiclass advancement selection and global once-only multiclass lockout inputs
  - does not absorb later workflow resolution from unrelated domains
- `ClassManager`
  - now owns the first-pass query and command seam for persisted class/subclass mutations
  - reads canonical `build.classState` through `CharacterManager`
  - detects pending multiclass work through `DerivedDataManager`
  - remains intentionally light until later phases add pack validation, cleanup rules, and full multiclass resolution anchoring
- `DomainCardsManager`
  - owns the first-pass query and command seam for persisted `build.cards`
  - reads canonical class and level context through `CharacterManager`
  - resolves pack-backed card metadata and accessible domains without pushing that logic into views
  - keeps full authored card text as the current player-facing source of truth
  - does not auto-apply general card text into derived or runtime effects yet
  - exposes simple seams for later card-rule handling such as loadout-cap exceptions, self-vaulting cards, and loadout-composition-sensitive cards
- `SettingsManager`
  - coordinates Settings-facing workflows across managers
  - may compose manager-owned answers into Settings or navigation read models
  - does not become the owner of pack state or character state

## Event bus direction

Cross-manager coordination should go through the internal app event bus when a change crosses ownership boundaries. Managers still validate and mutate only the state they own.

For readiness and load-state concerns, the owning manager should emit change events and consumers should then query that manager for authoritative truth rather than recreate the readiness rule elsewhere.

App/session UI state, such as the selected tab, stays outside the canonical character document unless there is a deliberate future reason to persist a specific UI concern.

This is intentionally a scaffold pass. The goal is to establish seams and ownership, not to implement full business logic yet.
