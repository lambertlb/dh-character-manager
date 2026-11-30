# Application Architecture

This note defines the starting application structure for the DH Character Manager as work shifts from pack compilation to the app itself.

Implementation follows the [Project Guide](project-guide.md), especially around object ownership, canonical data shapes, and avoiding duplicated handling of shared concepts.

## Contents

- [Views and workflows](#views-and-workflows)
- [Data model](#data-model)
- [Owner and interface boundaries](#owner-and-interface-boundaries)

## Views and workflows

### Core UI Rule

The application is a view-based editor and runtime sheet.

Primary navigation availability should be driven by manager-owned state, not by ad hoc checks in the shell or in unrelated managers.

If a view depends on data that has not been chosen yet, the view should still open and show:
- a clear warning about what is missing
- any content that can still be shown safely
- the actions or links needed to fill the missing prerequisite

The app should not lock navigation behind a rigid stepper, but it may disable views whose owning prerequisites are not yet satisfied.

### Shared Info Control

Important detail information must be available by tap/click, not by hover-only browser tooltips.

The app should use one reusable info affordance wherever a compact view needs to expose extra explanation:

- a small blue circular `i` button
- a shared in-app info panel/dialog
- title, optional subtitle, and readable detail lines or content
- close by visible close control
- close by Escape on keyboard devices

This control should be used consistently for focused secondary details such as derived-value breakdowns, enhancement details, and compact table explanations.

The shared `i` control should also use one compact size everywhere it appears.
Views should not define local info-icon sizing. If a dense table or panel needs
more room, adjust the surrounding cell or layout rather than resizing the shared
icon. The control should remain small enough for dense UI while still usable by
pointer, touch, and keyboard.

Browser `title` attributes may remain as optional desktop niceties, but they must not be the only way to access required user-facing information. This is especially important for iPad and other touch devices where hover does not exist.

Required details, disabled-action reasons, and calculated-value explanations must be visible inline or reachable through a tap/click surface. Do not put required copy only in browser `title` attributes, CSS hover-only tooltips, or one-off popups. If a compact row needs secondary details, prefer the shared blue `i` control and shared in-app info panel before introducing a new local overlay pattern.

### Shared Detail Managers

Reusable domain details must come from shared detail managers. A view may decide
where detail content appears, but it must not recreate or reorder reusable
domain detail content locally.

This applies to equipment, cards, features, enhancements, effects, conditions,
and other domain objects whose details can appear in more than one view. The
owning manager or read model should provide the facts, and the shared detail
manager should produce the reusable detail model. That model may then be
rendered in a popup, side panel, inline detail section, or full view. Build-time
views, runtime views, summary views, and future views should therefore show the
same domain detail content for the same domain object, even when they place it
in different UI surfaces.

Equipment should be the first concrete shared detail manager. Cards, features,
enhancements, effects, and conditions should follow the same pattern when their
details appear in more than one view.

Implementation direction:

- shared view detail managers should live in `src/app/views/detailManagers.ts`
  unless the module later becomes large enough to split by domain
- the first concrete manager should be `buildEquipmentDetailModel(...)`
- detail managers should return reusable detail models, not DOM nodes and not
  popup-specific structures
- popup, side-panel, inline, or full-view renderers should consume the same
  model rather than asking each view to format domain details itself

Current shared-control migrations:

- Traits final-value breakdowns use the shared info control.
- Equipment enhancement details use the shared info control.
- Domain Cards action guidance is shown inline in the action bar rather than hidden in hover-only button titles.
- Equipment Starting Items action status is shown in the panel message rather than hidden in a hover-only button title.

### Shared Numeric Stepper

User-facing numeric input in app views must use the shared
`createNumberStepper(...)` control from `src/app/views/shared.ts`.

The app should not use browser `input[type="number"]` for visible application
UI because that native control does not behave well enough on tablets. Numeric
editing should expose explicit `-` and `+` buttons, preserve the owning
manager's validation and persistence flow, and keep min/max bounds visible
through disabled button states when bounds are known.

This rule applies to ordinary numeric editors such as level, quantities,
enhancement amounts, and build-choice values. Runtime sheet resource tracks may
use their sheet-style passive marks plus `-` and `+` buttons, but they should
follow the same tablet-friendly interaction rule. Parser, import, validation,
and other non-user-facing technical boundaries are exempt.

### Current and Planned Primary Views

1. **Settings**
   - app settings, active pack, import/export, character file actions
2. **Leveling**
   - level state, advancement choices, advancement history
3. **Class / Subclass**
   - class selection, subclass selection, class features, class guidance
4. **Ancestry / Community**
   - ancestry, community, heritage-style starting choices
5. **Traits**
   - trait assignments, suggested spreads, validation feedback
6. **Equipment**
   - weapons, armor, inventory, and starting-item selection
7. **Domains / Cards**
   - card library, owned cards, loadout, vault, and card details
8. **Experiences**
   - starting Experiences, Experience editing, and Experience-related leveling request resolution
9. **Custom Content**
   - custom equipment, custom effects, and out-of-band enhancements
10. **Summary / Sheet**
   - derived character sheet and play-focused summary
11. **Notes / Background**
   - session notes, background text, reminders, table-use notes

These implemented views may be grouped in navigation, but they should remain
directly reachable.

The next planned primary view is **Companion**, which will provide
class-specific play surfaces for attached profiles and subsystem sheets such as
Ranger Companion. Alternate forms such as Druid Beastform switch the existing
`Summary / Sheet` to an alternate-profile presentation instead of duplicating
the character sheet. Companion must not appear as an empty navigation
destination before an attached/standalone module is implemented and supported
for the active character.

Naming decision (2026-09-07): the user-facing destination is `Companion`.
Earlier `Class Runtime` references in this document describe that same surface;
they do not authorize Runtime labels or public identifiers. Its implementation
uses generic `ClassFeature*` contracts. This navigation label does not restrict
the shell to a named class or feature: supported attached-profile and standalone
reference descriptors determine eligibility, and multiple modules use one
selector with owner-provided module names. An alternate form alone never adds
the destination. The shell displays identity, setup/availability status, and
reference content before the separately phased Companion play controls are
implemented.

#### Notes / Background view

`Notes / Background` captures character information that is useful at the table
but not owned by another build or runtime view.

First-pass sections:

- character portrait
- character description
- background question answers
- PC connections
- session notes
- reminders / scratchpad

Name remains owned by Settings/metadata and must not be editable in this view.
The view may show the character name as read-only context if useful. Pronouns
are not part of this view. The portrait is optional and cosmetic. The app may
store it as compressed text data in the character file, but it must not affect
rules, derived values, or runtime mechanics.

The view should follow the established application style: compact operational
sections, familiar controls, shared dirty-state/save-attention behavior, no
nested cards, and no decorative layout drift. The first-pass layout should use
two panels:

- left panel for character setup: portrait, description, background prompt
  answers, and connection prompt answers
- right panel for ongoing play: Reminders / Scratchpad at the top, then Session
  Notes below it

On narrow screens, these panels may stack. Collapsible sections are allowed if
the view becomes too tall.

Save controls should match usage frequency:

- the character setup panel should use one grouped Save Background / Discard
  control for description, background answers, and connection answers
- Reminders / Scratchpad should keep its own local save/discard behavior because
  it is edited more often
- Session Notes should keep its own Add, Save, and Delete controls
- Portrait should keep its own upload, replace, and remove controls

Portrait preview should use a square frame with image fit/cropping handled by
CSS, such as `object-fit: cover`. The first pass should not include a crop
editor. Portrait import should resize the longest side to 512px, prefer WebP
with JPEG fallback, target about 0.75 quality, and reject final stored data
URLs over 300 KB. User-facing failures can stay simple: unsupported file type,
image too large, or compression failed.

Text fields should use generous soft limits or warnings rather than hard
blocking limits unless a hard limit is needed for data safety.

Session notes are small user-authored highlights from play sessions. Each
session note stores `id`, `text`, `createdAt`, and `updatedAt`. The UI should
display the created date so the user can tell when the note was made. Do not
add a separate user-editable date field in the first pass; `createdAt` is the
note date. New notes get the current timestamp, and editing note text updates
`updatedAt`.

Session notes should use a compact master/detail layout rather than inline
editable rows:

- a grouped action row above the table with Add, Save, and Delete
- a scrollable table/list of notes showing created date and a short text preview
- a selected-note editor beside the table on desktop and below it on narrow screens
- Save disabled until the selected note is dirty
- Delete disabled unless a note is selected
- Add creates and selects a new note

The table should remain newest-first by `createdAt`. The selected-note editor
is where the user edits note text; table rows should stay compact and should
not carry their own per-row edit/delete buttons.

The existing long text area should be treated as Reminders or Scratchpad, not
as the primary Notes feature. It is optional supporting text for things the user
wants to remember outside the structured session-note list.

Class-guide background and connection prompts should come from the approved
pack/read-model surface. Users answer the selected class prompts; they do not
manually add or remove prompt rows in the first pass. Saved answers and
connections should preserve prompt text so exported character files remain
understandable without the active pack open.

When a character has a selected Transformation, its pack-authored narrative
questions join this same background-prompt surface with a clear Transformation
source label. The existing prompt read model may expose optional `sourceLabel`
as display metadata. The combined-prompts owner adds `Transformation: <name>` to
the selected Transformation question clones; Notes renders it separately from
the prompt text. Saved answers and prompt matching keep the original question
text, with no added label in persisted answers.
They are optional inspiration, never pending required work, and
use the existing grouped background Save/Discard behavior. Previously answered
Transformation prompts remain readable as background history after the
Transformation is cleared or replaced; do not add a second question editor or
answer store.

#### Runtime view split

Runtime play should separate active play, static character reference, and
workflow-heavy management:

- `Summary / Sheet` is the normal play surface for shared character data:
  current derived stats, resources, active equipment, inventory summary, and
  gameplay-facing reminders the player may need during play.
- `Character Info` is a read-only runtime reference surface for mostly static
  character information: portrait, character description, heritage identity,
  class/subclass identity, ancestry/community descriptions, and full reference
  text that is useful but not constantly acted on.
- `Equipment` is the acquired-gear management workflow for equip/unequip,
  quantity, use, and remove commands.
- `Cards` remain in their own view/workflow and should not be duplicated inside
  `Character Info`.
- `Class Runtime` is a separate play surface for attached profiles and
  class-specific subsystem sheets that are not replacements for the character.
- An `alternateForm` is still the same acting character. Activating one switches
  `Summary / Sheet` to that profile's effective values and form attack while
  retaining shared primary-character resource owners.

The split is a UI/workflow boundary, not a state-ownership boundary. Both views should continue to read and write through the appropriate managers, especially `CharacterManager`, `DerivedDataManager`, and any class-specific managers introduced later.

`Summary / Sheet` should use the standard Daggerheart character sheet as layout
inspiration, but not as a static paper replica. The runtime surface should feel
familiar to players while remaining interactive, dynamic, and manager-backed.

The first-pass layout should combine two ideas:

- a fixed top panel that resembles the upper portion of the character sheet
- a lower tab panel whose first tab resembles the lower portion of the sheet

The fixed top panel should keep upper-sheet identity, defense, trait, and
proficiency values visible:

- character name from Settings, read-only
- heritage
- class and subclass
- level
- Evasion
- Armor Score
- traits
- Proficiency

The lower panel includes a `Sheet` tab as the familiar runtime overview. It
stays visually close to the lower half of the paper sheet while using
web-native controls:

- Damage & Health
- Hope
- Experience
- Gold
- Active Weapons
- Active Armor
- equipped or carried inventory summary
- class/subclass feature summary

The `Sheet` tab should not duplicate the full details already available through
the shared info control and details panel. Active weapons, armor, items,
features, and derived values should show compact rows with the shared `i`
affordance when more text or breakdown detail is needed.

The implemented lower-panel tabs host app-native runtime features that do not
fit cleanly on the paper sheet:

- `Character Info` for mostly static character reference: portrait,
  description, heritage descriptions, class/subclass descriptions, and full
  non-card feature/reference text
- `Equipment` for equipped gear, carried inventory, and later equip/unequip or
  consume/use controls
- `Effects` for active effects, conditions, temporary modifiers, durations,
  and remove/expire controls
- `Rest` for rest controls, recovery choices, limited-use resources, and reset
- `Cards` for the active Loadout and shared card references
  behavior

Dice rolling is out of scope for the first runtime design because rolls happen
outside the app. Runtime should therefore prioritize play-state tracking,
reference, equipment/status awareness, and safe state-changing commands rather
than action-roll buttons.

Some runtime actions still require a rolled result before the app can apply the
state change. Rest recovery and consumable potions are the first known examples.
Those cases should use one shared dice-result resolution flow:

- the owning manager starts an action and identifies the canonical dice amount,
  target, operation, and source
- `DiceResolutionManager` asks the user to roll outside the app and enter the
  numeric result with the common stepper control in a modal/popup
- the owning manager completes the action through approved owner commands after
  the result is supplied
- views must not invent local dice-result request shapes or directly apply the
  consequences
- this is not an in-app dice roller; it is a result-entry workflow for actions
  whose dice have already been rolled at the table

Players and the GM resolve action rolls, Hope and Fear outcomes, positioning,
damage severity, Stress overflow, Vulnerable from full Stress, and death moves
at the table. The Sheet records the resulting state. Ranger’s Focus provides
an active reminder. Players track its actual target, Witch Hex targets and
tokens, and Assassin marks and poison tokens at the table. Interrupted rests
and consecutive short rests are likewise managed at the table.

Runtime controls should remain interactive only where the app owns the state and
has an approved manager command. In the first lower-sheet pass, HP, Stress,
Hope, Armor Slots, and Gold are active play controls and must go through
owner-backed runtime/equipment commands. Temporary effects, rest actions,
equip/unequip, and item consume/use behavior remain separate later phases unless
explicitly assigned. If a control changes the character, it must go through the
owning manager and preserve canonical state shapes.

`CharacterSheetManager` is allowed to orchestrate the `Summary / Sheet` read model,
but it should remain contract-first. It should ask other slices through their
public interfaces and read models. If the runtime sheet needs data that is only
understandable by reading another concrete manager's internals, that is a
boundary gap. Add the smallest owner-backed interface or read-model method
needed, or stop for design review, rather than duplicating that manager's rules
inside the runtime sheet.

The same owner composes attached-profile Sheet and export read models. It reuses
its existing attack presentation logic while querying Class Feature, Derived
Data, Experiences, Leveling, and Runtime Effects through their public read
boundaries. `ClassFeatureManager` exposes only its attached-profile owner facts
and commands; it does not become a second Sheet presenter or depend back on
`CharacterSheetManager`.

Equipping and consuming should be phased. The first runtime pass may show
currently equipped gear and inventory summaries. Later phases may add
equip/unequip and use/consume controls through `EquipmentManager` or another
approved owner, including confirmations for destructive or last-use actions.

Notes are intentionally not part of `Summary / Sheet`. Session notes,
Reminders / Scratchpad, background answers, and connections belong in the
`Notes / Background` view.

`Character Info` may read the character portrait and character description from
the Notes / Background owner as read-only reference content. Uploading,
removing, or editing portrait/description remains in `Notes / Background`.
Session notes, reminders, scratchpad text, background answers, and connection
answers should not be duplicated into `Character Info` unless a later design
explicitly asks for a read-only summary.

##### Runtime Sheet Layout Spec

Implementation workers should treat this section as the concrete layout brief
for the first `Summary / Sheet` runtime pass.

The goal is to stay close enough to the paper sheet that a Daggerheart player
recognizes the structure immediately, while still behaving like an app. Preserve
the sheet's strong labeled bands, compact bordered sections, clear resource
tracks, and two-column lower layout. Use the app's existing controls, spacing,
type scale, color system, shared info affordance, and details panel. Do not
introduce ornamental scanned-sheet textures, static background images, or custom
SVG decoration that makes the view harder to use or maintain.

The sheet header should use the character's selected class name as the prominent
title, matching the class-specific feel of the printed sheets. It should not use
the route title `Summary / Sheet` as the large sheet title. The runtime sheet is
only available after class selection, so the class name is required here.

Top fixed panel content and order:

1. Identity row
   - read-only character name
   - read-only heritage
   - read-only class and subclass
   - read-only level
2. Defense summary
   - Evasion
   - Armor Score
3. Trait row
   - Agility
   - Strength
   - Finesse
   - Instinct
   - Presence
   - Knowledge
   - Proficiency

Top panel behavior:

- It should remain visible while the lower runtime area changes tabs.
- First-pass stat and trait values are read-only derived values unless an
  approved runtime manager command exists for the value.
- HP, Stress, Hope, and Armor Slot tracks belong in the lower `Sheet` tab, not
  in the fixed top panel.
- Missing values should show compact empty states such as `Not selected`, `--`,
  or an inline warning rather than breaking layout.
- Character name remains owned by Settings and must not be editable here.
- Pronouns are not shown.

Lower runtime area:

- Use a tab strip or tab-ready lower panel below the fixed top panel.
- Show `Sheet`, `Character Info`, `Equipment`, `Cards`, `Effects`, and `Rest`
  when their implemented owner-backed content is available.
- Do not render disabled placeholder tabs for future surfaces such as Class
  Runtime before they have useful content.
- Selected tab state is UI/session state unless there is a deliberate reason to
  persist it outside the character document.

`Sheet` tab layout:

- Use a responsive two-column grid on desktop.
- Stack the columns on narrow screens.
- The lower sheet area should clearly read as two large sheet panels, not as a
  vertical list of cards.
- Use the official Bard sheet in
  `docs/Character-Sheets-and-Guides-Daggerheart-May212025.pdf` as the density
  reference for the compact runtime Sheet. The reference sheet fits one Letter
  page by using a short top identity/traits band, thin borders, tight section
  spacing, passive mark tracks, compact weapon/armor/inventory lines, and a
  bounded Class Feature area.
- The runtime Sheet should move toward that density before relying on
  print-only styling. Screen controls may remain interactive, but their visual
  footprint should be closer to a paper character sheet than a roomy dashboard.
- Exported pages keep each panel together when it fits within a page. Move
  a panel to the next page when the remaining space is insufficient. A panel
  longer than a page can continue across pages with readable headings and
  paragraph breaks. Apply this policy to the character sheet, feature
  references, cards, Character Info, alternate forms, and Companion pages.
- Character PDF export supplies the character name as the print document
  title so the browser can use it as the default saved filename. Restore the
  application title when printing finishes or is canceled.
- Left column sections, in this order:
  1. `Damage & Health`
  2. `Hope`
  3. `Experience`
  4. `Gold`
  5. `Class Feature`
- Right column sections, in this order:
  1. `Active Weapons`
  2. `Active Armor`
  3. `Inventory`

`Damage & Health` section:

- Show damage thresholds when available. Effective thresholds are equipped
  armor base thresholds plus the canonical level, feature, and effect
  contributions. Each character level supplies one source-linked `+1` from
  Leveling, starting at level 1. Leveling restores the initial contribution
  for older characters when rules are available. Later level contributions
  roll back with their corresponding levels.
- Show HP as a compact marked-slot track.
- Show Stress as a compact marked-slot track.
- Show Armor Slots here when armor data is available, unless a later approved
  design places them elsewhere.
- HP and Stress should be interactive in the first lower-sheet pass because
  players mark damage and Stress during play.
- Armor Slots should be interactive in the first runtime sheet pass because
  players mark used armor slots during play.
- Prefer sheet-like mark/unmark slots that work with pointer and touch for HP,
  Stress, and Armor Slots. If that is not practical, use compact
  increment/decrement controls.
- HP and Stress changes must go through approved runtime-module owner commands.
  Armor Slot changes must go through `EquipmentManager`, which owns the
  currently equipped armor's persisted marked-slot state. Views must not mutate
  or translate either state locally.
- Do not add dice rolling controls.

`Hope` section:

- Show current Hope as a marked-slot or token-style track.
- Keep the Hope feature text directly below the Hope track. Place the Focus
  and Refocus controls and the Favor track below that Hope group. Render each
  resource's controls only when the character has the corresponding feature.
  Stack all applicable controls below Hope.
- Show the Hope feature text or a compact unavailable state if no class feature
  text is available.
- Hope should be interactive in the first lower-sheet pass because players gain
  and spend Hope during play.
- Hope changes must go through an approved runtime/profile owner command, not
  view-local state mutation.

`Experience` section:

- Show current Experiences as compact rows.
- Include values/modifiers if the existing read model exposes them.
- The runtime sheet is read-only for Experience authoring; editing remains in
  the Experiences view.

`Gold` section:

- Show a compact gold summary in the same left-panel position as the standard
  sheet.
- Gold should be interactive in the first lower-sheet pass because players gain
  and spend gold during play.
- Use one canonical gold total measured in handfuls, with the SRD display scale
  derived from that total.
- Starting characters begin with 1 handful of gold after starting equipment is
  applied because the current SRD starting bundle contains a 1-handful gold
  grant. Do not add a second unconditional starting handful.
- Show one-line numeric stepper controls for Handful, Bags, and Chest.
- The displayed values are derived from the total: chest is
  `Math.floor(goldHandfuls / 100)`, bags is
  `Math.floor((goldHandfuls % 100) / 10)`, and handfuls is
  `goldHandfuls % 10`.
- The Handful control changes the total by 1, Bags changes it by 10, and Chest
  changes it by 100.
- The total clamps at 0 and has no app-level upper bound.
- Using `+` or `-` commits immediately and should not show save/revert controls.
- Directly typing into any Gold denomination creates a row-local draft. While the
  draft differs from the values derived from `goldHandfuls`, show compact
  `Save` and `Revert` controls for the Gold row.
- Saving manual edits recalculates the canonical total from the visible draft:
  `goldHandfuls = chest * 100 + bags * 10 + handfuls`.
- Reverting manual edits restores the fields from the current canonical total.
- Save/Revert controls disappear whenever the Gold entries are no longer dirty,
  including after save, after revert, or when the user edits back to the derived
  values.
- Disable the Gold row's `+` and `-` controls while manual Gold edits are dirty
  so the user must save or revert before applying incremental changes.
- Gold changes must go through the approved runtime/equipment owner command,
  not view-local state mutation.

`Class Feature` section:

- Show compact gameplay-facing reminders from class and subclass features when
  the text affects play and may be needed during a session.
- For Seraph Prayer Dice (R7), place the track below the Prayer Dice rules
  within that feature's row. Use the Hope track's plus and minus controls
  and one box per point of the subclass's current Spellcast trait. Display
  the count and capacity together, including 0 / 0 when capacity is zero.
  Save the player's count through reload and backup and restore. Players
  track the rolled faces and resolve spending, effects, and cleanup at the
  table.
- For Call of the Slayer (R8), place an optional Slayer Dice counter at
  the bottom of the panel and use the existing Slayer rules for guidance.
  Reuse the Hope-style boxes and plus and minus controls with one box per
  point of current Proficiency. The player tracks unrolled d6s as they
  are gained or spent and can clear all dice at session end. Saved counts
  follow the character through reload and backup and restore. The player
  resolves all gameplay effects, including session-end Hope and Martial
  Preparation.
- For Guardian Unstoppable (R9), show the die and its current face inside
  the existing active action. Start at 1 on activation and use a d4 before
  level 5 and a d6 thereafter. The player advances the die after dealing at
  least 1 HP with a damage roll and uses End Effect when the scene ends.
  Advancing past the maximum ends the action. A source-linked Enhancement
  adds the face to displayed weapon damage, appears in weapon details,
  and clears with the action. The existing rules text guides the player
  through incoming damage reduction and condition immunity at the table.
- Examples include Troubadour songs, class feature mechanics, subclass
  mechanics, or similar selected class/subclass features that change rolls,
  movement, resources, damage, equipment, or active options.
- Do not place ancestry, community, or broader heritage feature reminders in
  this section. Those belong in the right-column heritage feature section so
  the Sheet can use the available page space more evenly.
- Do not use this section for broad identity descriptions, lore, or static
  reference text that does not affect moment-to-moment play.
- Prefer concise rows with the shared `i` detail control only when the full text
  is too long for the Sheet.
- Do not duplicate attached class-runtime modules here. Companion and similar
  attached play surfaces belong in `Class Runtime`. An active `alternateForm`
  is the exception: it replaces the Sheet's displayed derived profile because
  it represents the same acting character in another form.

`Active Weapons` section:

- Show primary and secondary equipped weapons when present.
- Each weapon row should include only compact at-a-glance fields:
  - name
  - trait/range if available
  - damage dice/type if available
  - shared `i` control for full details
- Full feature text, enhancements, and explanatory formatting belong in the
  existing details panel opened by the `i` control.
- Do not add attack-roll or damage-roll buttons.

`Active Armor` section:

- Show equipped armor when present.
- Include compact fields:
  - name
  - base thresholds if available
  - base score or final Armor Score if available
  - shared `i` control for full details
- Armor Slot marking belongs to `Damage & Health`; avoid duplicate controls
  unless a later design explicitly calls for them.

`Inventory` section:

- Show a compact carried/equipped inventory summary.
- Keep this summary read-only; Runtime Equipment is the acquired-gear command
  surface.
- Use the shared `i` control for item details.
- Equip, unequip, consume, decrement, and remove commands live in Runtime
  Equipment and go through the approved equipment owner.

`Heritage Features` section:

- Show compact gameplay-facing reminders from selected ancestry, community, or
  other heritage-related features when the text affects play and may be needed
  during a session.
- Include selected Transformation features here. They use the same compact
  feature/action presentation and active-selection highlighting as other
  pack-authored features; placement in the Heritage Features section does not
  create a separate runtime subsystem.
- Place this section in the lower right column, after Active Weapons, Active
  Armor, and Inventory, to use the right column's available space instead of
  extending the left-column Class Feature section.
- Examples include Wildborne `Lightfoot`, Faerie `Wings`, Luckbender mechanics,
  community feature reminders, or similar selected heritage features that
  change rolls, movement, resources, damage, equipment, or active options.
- Do not include broad ancestry/community descriptions, lore, identity
  reference text, or full static reference blocks here. Those belong in
  `Character Info`.
- Keep rows compact enough for eventual one-page sheet/PDF export. If a feature
  is long, prefer the same compact row/detail behavior used by other Sheet
  feature rows rather than expanding the left or right column without bound.

##### Runtime Character Info Layout Spec

This section records the implemented layout contract for the `Character Info`
runtime tab.

Purpose:

- `Character Info` is a read-only character reference view, not an active play
  surface and not an editing workflow.
- It should answer "who is this character and what static/reference text defines
  them?" without cluttering the `Sheet` tab.
- Full reference text should be readable inline. Avoid making the user open many
  `i` detail popups to understand this view.
- The tab must not duplicate Cards. Domain cards, loadout, vault, and owned-card
  details belong in the Cards view.
- It should be display-only composition over existing owner surfaces. Prefer a
  pure read-model helper/factory near the view; do not create a new manager
  unless implementation discovers real business logic or state ownership.

Placement:

- Add `Character Info` as a runtime lower-panel tab whenever runtime is
  available for a loaded character.
- Do not hide the tab or core sections when fields are incomplete. Missing
  information should render short reminder empty states such as `No portrait
  added`, `No description added`, `Ancestry not selected`, `Community not
  selected`, or `Subclass not selected`.
- The selected runtime tab remains UI/session state, not persisted character
  data.
- The tab should not replace `Notes / Background`; it may show read-only
  portrait and description from that owner.

Overall layout:

- Use the existing runtime sheet visual language: strong labeled bands,
  compact bordered sections, readable typography, and restrained spacing.
- Do not use a marketing/hero layout, floating card stack, decorative portrait
  frame, or large image-first page.
- Desktop/tablet layout should use two columns:
  - left column: portrait, identity, and character description
  - right column: heritage and class/subclass reference sections
- Keep the left column narrower than the reference column when space permits;
  the reference text should receive most of the available width.
- The left column should render `Character` followed by `Description`. The
  right column should render `Heritage` followed by `Class / Subclass`.
- Narrow screens should stack the sections as `Character`, `Description`,
  `Heritage`, then `Class / Subclass`.
- Long text should wrap naturally and stay left-aligned.
- Use one scroll area for the Character Info tab content. Sections should grow
  with their content and must not introduce independent nested scroll panes in
  the initial implementation.

Section order:

1. `Character`
   - read-only character name from Settings/metadata
   - portrait if one exists
   - compact identity facts: level, class/subclass, ancestry/community
   - no edit/upload/remove controls
2. `Description`
   - read-only character description from Notes / Background
   - show an empty state if no description exists
   - full text inline
3. `Heritage`
   - ancestry and community names
   - ancestry/community descriptive reference text when available
   - selected ancestry/community feature text when it is useful as reference
   - full text inline unless a later design makes an individual section too
     large
4. `Class / Subclass`
   - class and subclass names
   - class/subclass descriptive reference text when available
   - selected class/subclass feature text that is useful as reference but does
     not need to stay on the Sheet
   - do not duplicate gameplay-facing reminders that remain on the Sheet unless
     the row is clearly part of a full read-only reference list

Content rules:

- `Sheet` keeps gameplay-facing reminders: feature text that changes rolls,
  movement, resources, damage, equipment, options, or other session actions.
- `Character Info` keeps fuller static/reference context: identity
  descriptions, heritage/class/subclass descriptions, and non-card feature text
  that is useful but not constantly acted on.
- Examples that can remain on the Sheet include Troubadour songs, Wildborne
  `Lightfoot`, Faerie `Wings`, Luckbender mechanics, and similar gameplay
  reminders.
- Examples that belong in `Character Info` include broad ancestry/community
  descriptions, class/subclass descriptions, and fuller reference text that
  would make the Sheet noisy.
- Session notes, reminders, scratchpad text, background answers, and connection
  answers stay in `Notes / Background`.
- Cards stay out of `Character Info`.

Control and detail rules:

- Do not provide edit controls for portrait, description, class, subclass,
  ancestry, or community. Editing remains in the owning build or
  Notes / Background view.
- Do not add runtime commands from this tab unless a later design explicitly
  assigns an owner-backed command.
- Do not add `i` controls in `Character Info`.
- Do not depend on popup/details panels for primary `Character Info` content.
- Use full inline text and normal scrolling/section layout instead of hiding
  reference text behind detail controls.

Acceptance examples:

- A Wildborne Faerie Troubadour can keep `Wings`, `Lightfoot`, Luckbender, and
  Troubadour gameplay reminders on the Sheet if those rows affect play.
- The same character's portrait, character description, Faerie/Wildborne
  identity descriptions, and Bard/Troubadour descriptive reference text appear
  in `Character Info`.
- Domain cards do not appear in `Character Info`; they appear in the Cards view.
- The tab is readable without opening a series of detail popups.

Print/PDF behavior:

- Character Info is appended to `Export Character Sheet PDF` after the
  original two pages and after any active-card pages.
- The original playable Sheet page and original Feature Reference page must
  remain exactly as they were before Character Info export was added. Do not
  rename, regroup, reorder, filter, or restyle either page.
- Character Info begins after any active-card pages, or directly after the
  original Feature Reference page when the Loadout is empty. It may flow onto
  additional pages.
- Duplicate information between the original Feature Reference page and
  Character Info is acceptable. Preserving the original pages takes priority
  over deduplication.
- The appended content must use the canonical `CharacterInfoReadModel`.
  Do not create a PDF-local character-information shape or query concrete owner
  implementations.
- Append portrait and identity first, followed by Description, Heritage, and
  Class / Subclass content. Preserve portrait aspect ratio and allow all text
  to flow without screen scroll or fixed-height clipping.
- Do not append runtime tabs, controls, details icons, interactive empty-state
  reminders, Cards, session notes, reminders, scratchpad text, background
  answers, or connection answers.

Runtime `Cards` tab:

- The runtime Cards tab is a read-only reference surface for active cards.
- Keep the tab available whenever runtime is available, including with an empty
  Loadout. Place it immediately after `Sheet` and before `Character Info`
  because active cards are expected to be the second most-used runtime surface.
- `Active` means cards currently in the character's Loadout. Available and
  Vault cards remain in the build-time `Domains / Cards` view.
- `DomainCardsManager` remains the owner of card catalog and
  owned/loadout/vault state. The runtime view reads the manager's canonical
  Loadout card entries and does not create a runtime-local card shape.
- Card acquisition, removal, and movement between Loadout and Vault remain in
  `Domains / Cards`. The runtime tab must not expose those commands.
- Show every Loadout card directly. Do not require row selection, an `i`
  control, or a detail popup to read an active card.
- Lay cards out horizontally from left to right in Loadout order. Use a
  responsive wrapping grid so cards move to a new row before they exceed the
  available width.
- Use one vertical scroll area for the complete card grid. Do not introduce
  horizontal scrolling or nested per-card scroll areas.
- Preserve a readable minimum card width. Narrow layouts may naturally show
  one card per row.
- Card height should grow naturally to show all content without clipping.
- The runtime card detail must use the exact same reusable detail model and
  renderer as the selected-card detail in `Domains / Cards`. Title, level,
  domain, card type, recall cost, structured options, and full card text must
  have the same content and ordering in both views.
- Reuse the build-time card frame, surface, spacing, typography, and visual
  treatment so each runtime entry reads as an individual card rather than
  unframed text stretched across the tab. Do not duplicate those styles in a
  runtime-only approximation.
- Context-specific surrounding UI, such as the build-time `Selected card`
  label, may remain outside the shared card detail renderer. Views must not
  recreate, reorder, or reformat the reusable card detail itself.
- When the Loadout is empty, show a concise local empty state. Do not block the
  runtime view or add card-management controls to the empty state.

Runtime Cards print/PDF behavior:

- `Export Character Sheet PDF` should include the character's active Loadout
  cards after the original Feature Reference page and before Character Info.
- The original playable Sheet page and original Feature Reference page remain
  unchanged.
- When active cards exist, begin Cards on a new page after Feature Reference.
  Cards may continue across additional pages as needed; Character Info begins
  after all Cards pages.
- When the Loadout is empty, omit the Cards print section rather than producing
  a blank page. Character Info then follows the original Feature Reference
  page directly.
- Use the same canonical Loadout entries, shared card detail model, and shared
  card detail renderer used by the runtime and build-time views. Do not create
  a PDF-local card shape or duplicate card formatting.
- Preserve Loadout order and use a horizontal wrapping print grid. Allow card
  details to grow and flow without clipping, horizontal scrolling, or nested
  scroll areas.
- Do not print runtime tabs, card-management controls, detail icons, selection
  controls, or the build-time `Selected card` context label.
- Preserve the existing iPad/Safari-safe print lifecycle.

Runtime `Equipment` tab:

- Runtime acquired-gear management surface, not a catalog or shop.
- Show only gear the character already has: acquired weapons, acquired armor,
  and acquired items.
- Use table layouts similar to the build-time Equipment view so users see the
  same kinds of columns in both places.
- Keep adding new gear in the build-time Equipment view for now.
- Runtime Equipment should allow the user to unacquire gear they no longer have.
- Runtime Equipment may expose item use for acquired consumables or activated
  items, but the view must not apply effects directly.
- Consumable or activated item rows should remain visible when quantity reaches
  0. Do not auto-delete an acquired item just because it was used up.
- Disable the item `Use` control while quantity is 0.
- Must not invent item command shapes; use the approved equipment owner.
- `EquipmentManager` owns equipment state changes and item-use coordination.
- When an equipment or item action involves authored enhancements or effects,
  `EquipmentManager` reads those authored records and calls the approved
  enhancement/effect manager to handle them.
- Runtime Equipment must not route consequences directly to HP, Stress, Hope,
  derived values, active effects, or any other target owner.

Runtime Equipment weapon table:

- Columns should be compact and familiar: `Active`, `Name`, `Slot`, `Burden`,
  `Trait / Range`, `Damage`, and `Feature`.
- The `Active` column uses a checkbox-style control, but checking or unchecking
  it must call an owner-backed equip or unequip command rather than mutating
  table state.
- A weapon's pack `slot` determines whether checking it equips primary or
  secondary.
- Checking another weapon in the same slot replaces the current active weapon
  for that slot.
- Unchecking the active weapon unequips that slot.
- A two-handed active primary weapon prevents secondary weapon activation.
- Checking a two-handed primary weapon should automatically clear any active
  secondary weapon.
- Secondary weapon checkboxes should be disabled while a two-handed primary
  weapon is active. No extra visible explanation is required.
- Some weapon-shaped pack entries, such as wheelchair or vehicle-style entries,
  may not actually occupy a weapon slot. Those entries should use explicit
  pack/read-model metadata such as `doesNotOccupyWeaponSlot: true`; they should
  not be special-cased by display name.
- Non-slot weapon entries still appear in the weapon table and still use the
  `Active` checkbox. Their active state must be owner-backed separately from
  `primaryWeaponId` and `secondaryWeaponId`, because they do not consume either
  slot.
- More than one non-slot weapon entry may be active at the same time unless a
  later rule introduces a real restriction.
- Pack-authored conditional weapon grants are composed by `EquipmentManager`
  into this same table and the Sheet's ordinary active-weapon read model. A
  qualifying grant is shown as source-granted rather than acquired, cannot be
  removed, and is not copied into inventory. When its condition stops matching,
  it disappears through owner reconciliation.
- Brawler's Strike is the first such source: it is effective as the primary
  weapon only while no other weapon is active. The view and manager must react
  to the generic `no_active_weapons` condition and weapon id, never the Brawler
  class or feature name.
- A class feature that supplies a conditional weapon grant uses the existing
  Class Feature active-action indication while its own grant is effective and
  active. Its displayed state follows the equipment owner's effective read
  model as weapons change; it has no separate Activate/End command or persisted
  activation. Match the source feature to its authored grant reference rather
  than dispatching on class, feature, or weapon names. The Sheet feature summary
  may expose optional `activeEquipmentGrant?: true` when a feature's authored
  equipment-grant id matches an active, source-granted weapon in the equipment
  owner's selected summary. Shared feature presentation renders a readonly
  `Active` indication with its existing action styling; do not fabricate a
  runtime action or clickable control for the conditional grant.
- Weapon damage presentation renders every structured damage term using current
  Proficiency. Compound expressions such as Brawler's Strike must display all
  terms; the view must not parse an authored damage string or silently drop the
  second term. An `attackTrait.kind = any` weapon displays `Any` and does not
  require a saved trait choice.
- Weapon rows should include a compact remove/unacquire control.
- Remove/unacquire is disabled while a weapon is equipped or active. The user
  must unequip or deactivate it first.

Runtime Equipment armor table:

- Columns should be compact and familiar: `Active`, `Name`, `Thresholds`,
  `Score`, and `Feature`.
- Checking armor equips it. Checking another armor replaces the current armor.
- Unchecking the active armor unequips it.
- No armor is a valid runtime state.
- Each acquired armor retains its own marked Armor Slots when unequipped or
  replaced. The Sheet shows only the currently equipped armor's remaining
  slots.
- Armor rows should include a compact remove/unacquire control.
- Remove/unacquire is disabled while armor is equipped. The user must unequip it
  first.
- Armor Slot usage remains in the Sheet `Damage & Health` section, not in this
  tab.

Runtime Equipment item table:

- Columns should be compact and familiar: `Name`, `Qty`, `Use`, `Remove`,
  `Feature`, and compact row controls when available.
- Do not add Active checkboxes for items.
- Items should include compact quantity `-` and `+` controls for adjusting the
  count of an already-acquired item during play. These are inventory ownership
  changes only, not item use.
- Runtime Equipment can increase quantity only for an item already present in
  the acquired item list. Adding a brand-new item still belongs in build-time
  Equipment/catalog flow.
- Item quantity has no app-level maximum. The UI may compact or adjust the
  visible quantity presentation when large values would not fit comfortably.
- Items with consumable or activated authored enhancements may include a compact
  `Use` control.
- Using a consumable decrements quantity, but quantity 0 is retained as an
  acquired item row until the user explicitly removes it.
- The `Use` control is disabled when quantity is 0.
- Pressing quantity `-` only lowers the count and must not apply item effects.
- Pressing `Use` is the action that invokes item-use behavior. `EquipmentManager`
  decides the result of that use and coordinates authored effects through the
  owner flow.
- The UI should keep `Qty` and `Use` visually distinct, for example with
  separate columns, so users can tell inventory adjustment from effect use.
- A compact delete/remove control should let the user explicitly remove
  non-equipped gear and consumable/item rows they no longer want listed.
- Remove deletes the acquired row regardless of quantity.
- Delete/remove is disabled for any equipped or active gear. The user must
  unequip or deactivate gear before removing it.
- Using an item must call `EquipmentManager`; `EquipmentManager` then coordinates
  item quantity changes and passes authored enhancements/effects to the approved
  enhancement/effect manager.
- Dice-based consumable outcomes use the shared runtime dice-result resolution
  flow. The user rolls outside the app, enters the result, and the owning
  manager applies the approved consequence.
- For dice-based consumables, `EquipmentManager` may handle use bookkeeping such
  as quantity decrement, but should not invent a local dice-result workflow.
- Item details should still use the shared info control when they expose
  additional enhancement/details text.
- Weapon, armor, and item details should follow the same detail/icon rules as
  the build-time Equipment view.

Runtime `Effects` tab:

- Show a `Conditions` panel above `Available Effects`, with the existing
  checkboxes and rules details for Hidden, Restrained, and Vulnerable. Keep
  these controls visible whether the conditions are active or clear.
  Track activation even when a condition has no scalar contribution.
  Show each condition's short rule summary in a `Description` column after
  `Name`, using the same wording as its Sheet reminder. Keep the full rule
  available through the existing details control.
- `Active Effects Summary` shows all active effects, including conditions.
- `Available Effects` is the control surface. It should be a scrollable,
  sortable table of effects the user can manually enable or disable.
- `Available Effects` table columns should include Active, Name, Type, Target,
  Operation, Amount, Duration, and Source.
- The Active column uses a checkbox. Checking applies the effect using the row's
  current operation, amount, and duration. Unchecking removes the active effect
  created by that row.
- Generic manual effects are listed as rows generated from the approved manual
  target allowlist. They should not use an effect dropdown.
- Generic manual-effect rows should support both add and subtract through an
  Operation selector. The default is add.
- Numeric manual-effect rows use the shared project `+`/`-` stepper control for
  Amount, not a native number input.
- Numeric manual-effect rows default to an amount of 1.
- Duration uses the shared duration dropdown. Rows may preselect a sensible
  default duration, but the user can change it before applying the effect.
- Generic manual-effect rows default to manual duration so they never expire
  unexpectedly.
- Table headers should support sorting by the practical text/value columns such
  as Name, Type, Target, Duration, and Source. Sorting must not remove rows or
  reset active state or unsaved row edits.
- `Available Effects` should contain only common effects and custom effects in
  the first pass.
- Common effects are generic reusable effects the user applies manually, such as
  common conditions or simple temporary modifiers. This is also how players can
  represent effects granted by cards, class text, or other rules that might
  apply to a different character or require table judgment.
- Manual common modifiers must use an explicit allowlist, not every technical
  `DerivedDataManager` target. First-pass manual modifiers may adjust traits,
  Evasion, Armor Score, damage threshold bonus, attack-roll bonus, spellcast
  bonus, damage bonus, max Hit Point slots, max Stress slots, max Hope slots,
  and max Armor Slots.
- Manual common modifiers must not adjust current tracked values such as marked
  Hit Points, marked Stress, marked Armor Slots, Hope, or Gold. Those remain
  Sheet/Rest/Equipment controls.
- `Max Hope Slots` and `Max Armor Slots` are capacity effects. They must use the
  canonical `resource.max_hope` and `resource.max_armor_slots` targets owned by
  `DerivedDataManager`; they are not alternate controls for current Hope or
  marked Armor Slots.
- `resource.max_hope` is the sole modifier path for Hope capacity. The effective
  maximum is the normal base of 6 plus canonical contributions from every
  source, including manual effects and any future automated feature, companion,
  advancement, or scar handling. Managers and views must not retain a separate
  hard-coded maximum or create source-specific capacity fields.
- `resource.hope` remains the current Hope value and must not be used to change
  capacity. `ClassFeatureManager` owns that current value and uses the
  effective maximum supplied through the derived-data owner when validating
  ordinary Hope gains and spends.
- A capacity change does not generically clamp or otherwise mutate its current
  resource. The resource owner changes current state only when an explicit SRD
  rule or a separate owner command requires it. Capacity-specific behavior must
  not be invented inside `DerivedDataManager`.
- A player may use a permanent subtract operation on Max Hope Slots to record a
  GM-resolved scar. The app does not automate the death move. Later automation
  may create a source-owned contribution against the same canonical target.
- Manual common modifiers must not expose Proficiency as a generic target.
  Proficiency can still be affected by explicit source-owned rules when a pack,
  item, card, feature, leveling grant, or custom effect directly states that
  Proficiency changes, but it should not appear as a broad manually applied
  "adjust any character value" option.
- Manual common modifiers must not expose build-time/legal-state targets such
  as multiclass state or domain-card selection.
- Custom effects come from Custom Content and should use the existing canonical
  custom effect/enhancement model.
- Custom effects with fully authored operation, amount, and duration should not
  expose those fields as editable in this table. Editable custom-effect fields
  require an explicit unresolved/custom authoring contract.
- Conditions and custom effects may use the shared small details icon when they
  have useful descriptive text. Generic manual-effect rows should avoid details
  controls unless there is meaningful explanatory text to show.
- The player can mark and clear SRD conditions even when their rules have no
  scalar modifier. Show the affected profile's active conditions beside
  **Armor Score** on the main Sheet as a compact borderless stack without a
  heading. Use one `EFFECT - DESCRIPTION` line per condition with abbreviated
  reminder text. Keep the full pack text in Effects. Fit all three lines within
  the Armor Score block at normal widths and wrap descriptions on narrow screens.
- `Available Effects` should not include equipment effects, item-use effects,
  card-owned effects, class-feature-owned effects, or rest effects in the first
  pass. Those should enter through their owning workflows or remain manual
  common/custom effects.
- The available list should stay visually stable. Enabling an effect checks its
  control. Disabling, rest expiration, or owner-driven removal clears the check
  without removing the row.
- Rest clearing an `until_short_rest` or `until_long_rest` effect should only
  update the active state/checkbox. It should not remove the available effect.
- `Active Effects Summary` is a read-only explanation surface. It should be a
  scrollable, sortable table showing all active contributions/effects regardless
  of source or target profile so the user can understand what currently affects
  the complete character and any attached profiles.
- `Active Effects Summary` table columns should include Name, Profile, Target,
  Operation, Amount, Duration, and Source. Type is omitted because the active
  effect's target and source provide the useful runtime context. Profile uses an
  owner-backed primary or attached-profile label; it is not inferred from an id.
- Dynamic record targets such as an Experience modifier resolve Target through
  the owning manager using the contribution's exact profile and stable record
  identity. They must not display a humanized modifier key or resolve a record
  from another profile.
- Name and Source resolve from stable typed contribution provenance to the
  exact originating item, feature, advancement, runtime option, or composed
  option feature. Humanized ids are a last-resort malformed-data fallback, not
  the normal presentation. The view does not inspect pack prose to recover a
  missing label.
- `Active Effects Summary` has no interactive controls or removal commands.
  Manual effects are disabled from `Available Effects`; source-owned effects
  are cleared through their owning workflow, such as unequipping an item or
  completing the applicable rest.
- The active summary table should use the same table-header sorting pattern as
  Available Effects.
- The view must not recompute derived values or maintain view-local effect
  arrays. It should use owner-backed read models and commands, with
  `DerivedDataManager` remaining the active contribution/effect ledger.
- `EffectsManager` owns manual and pack-authored effect activation,
  selected option identity, minimal spent-use state, recharge, and contribution
  orchestration through `DerivedDataManager`. The feature view highlights every
  selected option from the owner-backed activation read model, including
  display-only options with no automated mechanics. The enhancement ledger
  remains the only canonical mechanical-effect state, including targets,
  resolved amounts, contribution provenance, duration, and expiration. Feature
  actions are data-driven runtime effects and do not require another manager or
  view-local active state.
- Display-only runtime actions reuse the same Class Feature controls,
  option-selection dialog, selected-option emphasis, manual End command, and
  Active Effects presentation. They do not receive a separate panel or form.
  The absence of enhancements means the source rules remain player-managed; it
  must not suppress activation or cause the view to invent mechanics.

Runtime `Rest` tab:

- Rest is a runtime workflow, not a second resource model.
- The tab should offer Short Rest and Long Rest flows based on the SRD downtime
  rules.
- Each rest allows two downtime moves. The same move may be chosen twice.
- For Warlocks, both rest types offer **Pay Tribute to Your Patron** as a
  downtime choice. Apply the gain through the Favor owner on completion.
  See the [Warlock Favor](#warlock-favor).
- A completed rest refreshes the Martial Artist's **Refocus** allowance.
  The player uses **Refocus** from the Sheet during a calm moment, including
  during a rest, without using a downtime choice. See the
  [Focus](#focus).
- Short-rest recovery moves that use `1d4 + Tier` should create shared
  dice-result requests, then apply the entered result through runtime resource
  owners.
- Long-rest recovery moves that clear all HP, Stress, or Armor Slots can apply
  deterministic changes after confirmation.
- `Repair Armor`, `Repair All Armor`, and item-based Armor Slot recovery affect
  only the currently equipped armor through `EquipmentManager`. The first
  implementation does not select or repair unequipped armor; the user must
  equip the intended armor first.
- Prepare should update Hope through the runtime resource owner. The UI should
  distinguish solo preparation from party preparation because the Hope amount
  differs.
- Work on a Project should be shown as a reminder/action note unless a later
  project-countdown owner is designed.
- At rest completion, the approved effect/contribution owner should expire
  `until_short_rest` and/or `until_long_rest` effects as appropriate.
- The runtime-action owner separately expires typed `scene`, `next_rest`, and
  `next_long_rest` active markers according to the shared lifecycle matrix and
  refreshes usage counters according to recharge metadata. The Rest view does
  not inspect feature names, clear every active action, or end runtime-module
  modes such as Beastform.
- Rest may show GM-facing consequences, such as Fear gained, as reminders only.
  The app should not manage the GM's Fear pool in the first pass.
- Domain card movement, card refresh, card effects, and recall/rest timing
  remain player/GM managed unless a later card workflow explicitly changes that
  boundary.
- The app should not track, warn about, or enforce the SRD three-short-rest
  sequence rule in the first pass. The player and GM manage that detail.

First-pass exclusions:

- no dice roller
- no action-roll buttons
- no Notes / Background content
- no editable character name
- no pronouns
- no equip/unequip unless that owner command is implemented in the same phase
- no consume/use behavior unless that owner command is implemented in the same
  phase
- no attached-profile or subsystem-sheet mechanics inside `Summary / Sheet`;
  generic alternate forms may change the primary Sheet through a typed
  enhancement source batch

First known runtime-module presentations:

- `alternateForm`: Druid Beastform applies the selected form's effects to the
  primary character and presents the resulting effective stats, attack,
  trait/Evasion changes, and form features on the existing Main Sheet.
- `companion`: Ranger Companion uses Class Runtime to show companion state,
  advancement/options, runtime notes, and companion-specific play details.

##### Ranger Companion Sheet Layout

The Ranger Companion sheet must reuse the existing Main Sheet visual language
and shared presentation components. It must not introduce a separate Companion
card style, typography, border system, spacing system, or print treatment.

Approved first row:

1. Reuse the Main Sheet header-row structure and styling.
2. Show `Ranger Companion` in the sheet-title position.
3. Show the read-only Companion name to the right of the title, in the same
   position and style used for the character name on the Main Sheet.
4. Show the read-only animal type beside the Companion name. Its value comes
   from the existing Class-owned Companion setup; the runtime sheet does not
   add another editor.
5. Show the Companion's derived Evasion in the remaining space on that same
   row, using the existing Main Sheet stat presentation.

Keep this as one compact row on desktop and tablet, with proportional field
widths and no horizontal page overflow. Below the tablet breakpoint, the
existing shared responsive behavior may wrap the fields. Phone-specific
optimization is not required for this phase, though shared behavior may support
it.

The Companion has no Armor Score and no character trait row. Those controls
must not be shown with zero or placeholder values.

Companion Sheet navigation:

- The Companion has no internal tabs. Selecting its Class Runtime module opens
  the one active-play Sheet directly beneath the fixed header.
- The Sheet contains all active play information and every actionable rule,
  placed beside the Experiences, attack, Stress, or feature content it governs.
- Do not add Companion `Info`, `Equipment`, `Cards`, `Effects`, or `Rest` tabs.
  Those capabilities either do not belong to the Companion or remain in the
  character's existing owner views.
- Portrait and description editing occurs in the existing `Notes / Background`
  view. That view reuses the Experiences view's actual profile-selector
  presentation, option ordering, keyboard behavior, focus treatment, and
  responsive styling, offering the primary `Character` and each eligible
  attached profile such as `Ranger Companion`. If Experiences does not yet
  expose a reusable selector component, extract its existing implementation
  into one generic shared profile selector and have both views consume it
  without changing Experiences behavior. Notes supplies its own owner-backed
  options and does not inherit Experience pending counts or state. Selection is
  by exact profile id, never by label or class/feature dispatch. Do not copy the
  selector markup or CSS into Notes.
- When an attached Companion profile is selected, reuse the existing portrait
  and description editor, validation, image processing, save behavior, and
  accessibility. Do not show primary-only background answers, connections,
  session notes, or scratchpad fields for the attached profile, and do not add
  a separate Companion history field.
- The Companion Sheet displays the same owner-backed portrait and description
  read-only beneath Active Weapon. It does not own or edit them.

Do not add an inline incomplete-setup warning or a separate Available/
Unavailable display. Existing owner-scoped amber navigation identifies required
work in its owning view. The player determines availability from the visible
Stress track and its complete rules text.

Approved `Sheet` section — Companion Stress:

- A Companion has Stress but no Hit Points or damage thresholds. Do not show
  empty HP, Minor, Major, or Severe controls.
- Reuse the Main Sheet `Hope` section's actual structure and styling: section
  title, existing passive slot-track controls, then rules text directly beneath
  the controls. Do not create a separate Companion counter card style.
- Label the section `Companion Stress` and route its existing mark/clear
  controls through the attached-profile owner.
- Show the complete actionable Stress guidance immediately below the controls:
  damage marks one Stress, marking the last Stress makes the Companion
  unavailable, the next long rest returns it with one Stress cleared, and a
  downtime move that clears the character's Stress clears the same amount from
  the Companion.

Approved `Sheet` section — Companion Experience:

- Place `Companion Experience` immediately below Companion Stress; the
  Companion has no Hope section between them.
- Reuse the Main Sheet Experience section's actual component structure and
  styling. Show every exact-profile Companion Experience with its current
  effective modifier.
- Keep this runtime section read-only. Creation, editing, deletion, and pending
  Experience resolution remain in the existing Experiences view and use the
  same profile-scoped Experiences owner.
- Show the complete actionable guidance with the list: command the Companion
  using the character's Spellcast roll, spend the character's Hope to add an
  applicable Companion Experience, and gain advantage when the character's
  next action builds on the Companion's success with Hope.

Approved `Sheet` section — Companion Features:

- Place `Companion Features` immediately below Companion Experience and reuse
  the Main Sheet Class Feature component, typography, spacing, borders, feature
  cards, details behavior, and print treatment.
- Show only features currently owned or selected for the exact Companion:
  Leveling-owned Companion training selections and owner-resolved
  class/subclass features that apply to that Companion.
- This runtime section does not choose, add, remove, or edit persistent
  features. Companion training selection remains in Leveling; Companion setup
  and relevant class/subclass ownership remain in their existing Class and card
  owners.
- Passive features are summarized with their complete player-facing text.
  Activatable features reuse the existing shared feature-action presentation,
  exact action identity, option dialog, use state, and Activate/End behavior.
  The sheet must not create a second action implementation or dispatch on known
  feature names.
- Every consumer of the shared activatable-feature presentation uses the same
  active-state treatment. When activation selects an option, only that chosen
  option remains visibly highlighted until End clears the owner-reported active
  state; the containing feature row, card, and panel remain unhighlighted. An
  activatable feature without an option list uses its existing standard action-
  state indication and must not introduce whole-panel highlighting. This is a
  general feature-action behavior, not a Companion-specific style or state path.
- All actionable feature guidance remains visible on the Companion Sheet; it
  must not be moved into `Notes / Background`.

Approved `Sheet` right-column section — Active Weapon:

- Place `Active Weapon` first in the right column and reuse the Main Sheet's
  actual active-weapon component, row structure, typography, borders, spacing,
  details behavior, and print treatment.
- Represent the Companion's single standard attack. Its player-authored attack
  name/description and physical-or-magic damage type come from the existing
  Class-owned Configure Companion setup values through the canonical attack
  field references.
- Its current damage die and range come from pack-owned attack facts adjusted
  through existing Companion training owners. Its damage-dice count uses the
  primary character's current Proficiency; Proficiency is not copied into the
  attached profile and the view does not calculate damage.
- Show the complete actionable attack guidance directly below the weapon row:
  use the character's Spellcast roll to command the attack, apply benefits that
  normally apply to the character when the rule allows, and roll damage using
  the character's Proficiency and the Companion's current damage die.
- Do not create Companion equipment, inventory, equip state, or a second attack
  owner. The row is an owner-built presentation of the attached profile's
  standard attack.
- Use the otherwise available right-column space below Active Weapon for a
  read-only Companion portrait and description. Reuse the Main Sheet's existing
  portrait/description presentation; the profile-scoped `Notes / Background`
  view is the editing surface for the same owner-backed values. Implement this
  read-only projection with the Notes exact-profile extension; until that owner
  work is complete, leave the space empty rather than inventing temporary data
  access.

Experience and Active Weapon guidance arrives through explicit pack-owned
`ruleSectionIds` on their existing subsystem capability groups. The pack and
application boundaries validate those references, the owners preserve the
association, and the Sheet renders the resulting grouped guidance. It must not
place rules by matching section names, ids, prose, source order, or Ranger/
Companion identity. Unlinked overview prose remains reference-only and does not
create a general rules panel. Companion Stress continues to use its existing
structured rule and recovery fields.

Runtime presentation should prefer pack-linked external rules sections over
hard-coded class checks. An active link to an `optionCatalog`, `subsystemSheet`,
or fallback `rulesReference` supplies the generic module. The presentation is
chosen by generic profile/section kind rather than a class or feature name.

Class-specific runtime separates character modes from attached profiles:

- the primary profile is the acting character shown by `Summary / Sheet`
- an `alternateForm` is a runtime module that temporarily changes that primary
  profile through one enhancement source batch; it is not a secondary profile
- attached entities such as Companion use secondary profiles and appear in
  `Class Runtime`
- `DerivedDataManager` provides the primary derived state plus separate
  snapshots only for independently tracked attached profiles

The application should not hard-code ids such as `beastform` or
`ranger-companion`. Pack-linked external sections declare either a generic
runtime mode such as `alternateForm`, an attached profile such as `companion`,
or a fallback reference. The UI may branch on those generic kinds, not specific
class names.

Runtime presentation is not a general build/creation editor. It may update
runtime-module facts such as an active saved form or attached-profile Stress.
Primary-character HP, Stress, Hope, equipped armor, Armor Slots, traits,
defenses, and other values remain connected to their existing owners while a
runtime mode is active. A class feature that marks or repairs the primary
character's Armor Slots must use `EquipmentManager` for the currently equipped
armor rather than storing a profile-local Armor Slot counter. Persistent
creation/build criteria, such as defining companion details, belong in the
class-owned build workflow.

Secondary profile progression is not a duplicate of character leveling history.
It contains only profile-specific persistent choices such as Companion training
plus resolved request/provenance links. Reusable alternate-form definitions and
active selection live in primary-character runtime-module state, not secondary
profile progression.

Class-owned persistent profile setup controls belong in the `Class / Subclass` editor rail, not in the read-only details pane. The details pane should continue to show class and subclass rules text, and it may also host read-only linked reference details. The editor rail should keep setup fields focused on persistent build values rather than runtime selections.

The Martial Artist foundation uses the existing required choice controls for
two different Tier 1 stances. In `Leveling`, show one stance choice for each
eligible level gained. Use the tier of the level that granted the choice and
exclude stances already selected in setup or another advancement slot. Existing
characters can complete missing choices from either view after importing a pack
that contains structured stance data. Complete both foundation picks before
choosing a stance in `Leveling`. Clearing a foundation pick temporarily locks
the advancement selectors and preserves previously earned choices.
Show the selected stance's rules in the existing subclass details pane in
`Class / Subclass` and alongside its corresponding choice in `Leveling`.

Beastform should work as follows:

- the pack exposes Beastform categories as an `optionCatalog`
- the character does not choose or persist a Beastform category during `Class / Subclass` setup
- `Class / Subclass` may show Beastform rules/reference text, but it should not require a Beastform selector
- the Main Sheet exposes the pack-authored alternate-form action label inside
  the gameplay class-feature panel that owns the linked module; the core Druid
  pack uses `Beast Form`. The association uses the typed source link rather
  than a class/feature name. A focused dialog lists saved forms and supports
  creating, editing, and deleting reusable configurations
- a saved form contains one required pack-template reference, validated
  composition selections when required, and editable cosmetic customization;
  the pack remains authoritative for mechanics
- `ClassFeatureManager` owns template resolution,
  controlled selections, saved forms, and active custom-form reference, but it
  stores them as primary-character runtime-module state and creates no
  alternate-form profile
- the selector shows all pack categories, disables higher-tier templates with
  an explicit `Requires Tier N` reason, and keeps saved forms whose templates
  are missing visible but unavailable with an explicit missing-template reason
- choosing an active category reconciles one source-linked enhancement batch
  against the primary character for as long as that form is active
- the details should include examples, trait bonus, Evasion bonus, attack information, advantages, and feature text when available
- the player may save an optional animal/form label and appearance as custom-form
  convenience data; it is not a mechanical choice or build requirement and
  does not prevent describing the transformation differently during play

The transform dialog is one continuous form rather than separate list, create,
and edit screens. Its selector groups character-owned Saved Forms and immutable
Pack Templates. There is no blank `New Form` choice because every mechanically
valid saved form requires a pack template. Selecting a template starts an
unsaved cosmetic/configuration draft; saving creates a new custom form and never
changes the pack record. Saved forms may share the same cosmetic name; selector
labels include both the saved name and resolved category to distinguish them.

The middle area visibly separates editable cosmetic customization from fixed
mechanics. The player may edit only creature/form name, appearance/description,
notes, an optional portrait, and an optional cosmetic attack description.
The player can add, replace, or remove a portrait during initial configuration.
The portrait stays in the draft until the player chooses **Save** or
**Save & Transform**. Uploads use the character portrait limits and compression.
Editing the active form's portrait keeps the transformation and its spent
resources in place. Category, tier, examples,
trait and bonus, Evasion, attack mechanics, advantages, features/reminders,
enhancements, and costs are read-only. The selected mechanics appear as one
condensed SRD-style card containing category and tier, examples, trait and
Evasion bonuses, attack, advantages, and features. Headline statistics remain
visible while longer details may collapse, especially on narrow screens.
Owner-calculated effective preview values and noneditable module rules remain
visually separate.
Advantage and feature rules text is substantive reference content. The shared
details presentation must wrap and show it in full in the form dialog, active
Sheet, and active-form PDF; ellipsis, line clamping, overflow clipping, and
tooltip-only disclosure are not allowed for that content.

Templates that declare composition choices open a separate generic
`Configure Form` dialog driven by typed composition metadata. The view must not
check for a Hybrid name or id. Only one modal is active at a time: the main form
dialog is suspended while configuration is open, then resumes with a compact
selection summary and `Change Configuration` action. The configuration dialog
shows source-template selectors, allowed advantage/feature choices, remaining
counts, and bottom-aligned `Cancel` and `Apply` actions. On wide layouts, its
choice controls occupy a left column and a persistent right-hand details panel
uses the shared SRD-style details presentation for the currently focused or
selected choice. The presentation must distinguish the choice being inspected
from choices already selected. On narrow layouts, the same details appear
directly below the active choice rather than forcing two cramped columns. Full
rules text remains visible and wrapped in either layout; the view consumes
owner-resolved details and does not interpret choice mechanics. Applying sends
the controlled selections to the owner, which validates them against the
current pack. Applied composition selections persist with the reusable saved form.
The main dialog keeps that configuration summary read-only. Its
`Change Configuration` action belongs in the main dialog's sticky bottom action
row, never inside or beside the summary.
The main and configuration dialogs obtain unsaved mechanics previews through a
read-only `IClassFeatureManager` draft query. Views do not combine template
statistics, features, advantages, attacks, enhancements, or costs themselves;
the preview query has no persistence, event, resource, or contribution effects.
Selecting a source option, advantage, or feature must not move the dialog's
scroll position or force the user back to the first control. Preview-driven
rerenders preserve the active control and cursor/selection plus the main and
configuration dialog scroll positions. This is the shared interaction-
continuity rule, not a Beastform-specific workaround.

Changing the selector with unsaved edits requires an explicit
save/discard/cancel decision. Close, Escape, and backdrop dismissal instead
discard the entire draft immediately without saving or confirmation; reopening
starts from persisted state.

Activation-method controls and temporary activation inputs appear below the
saved definition because they do not persist with the custom form. One sticky
bottom action row contains every main-dialog action: Change Configuration when
applicable, Delete, Close, Save, and Transform or Save & Transform. No action button belongs in the header or
scrolling content. Delete is available only for a saved form and requires confirmation;
when the form is dirty, the Transform action becomes `Save & Transform` and
atomically saves and activates through the runtime-module owner. Fixed forms can use a
player-facing name such as `Shadow Wolf`. Editing an active form atomically
reapplies it; deleting an active form ends the form before removal.

Each transformation also selects a pack-authored activation method. Standard
Beastform marks the declared Stress cost. A source-linked alternative such as
Evolution may spend Hope, waive the base Stress cost, and request one temporary
trait choice. That trait choice belongs to the activation, not the reusable
saved form. The active-mode state persists the activation-mode id and typed
input selection so the sustained contribution can be restored without
recharging the cost; it does not persist the paid cost or resolved numeric
mechanics. Hybrid additional Stress remains an additive option cost unless
the pack explicitly says otherwise. The owner must validate all costs and
inputs before applying the activation as one logical operation.

The owning Beast Form feature control remains available regardless of current
resources because it opens form viewing, editing, and activation-method choice.
`ClassFeatureManager` exposes owner-calculated affordability and a specific
unavailable reason for the selected complete activation, including base,
waived, and additive costs plus required inputs. The dialog disables only
`Transform` or `Save & Transform` when that result is unavailable; it does not
calculate costs or disable Save, Close, configuration, or voluntary End.

The view calls only the owner-backed Activate, Change, and End commands. It
cannot set active-mode state directly. Those commands use the established
validate-first runtime-effect pattern: one runtime commit, one complete
enhancement-source reconciliation, and compensating runtime rollback on
reconciliation failure. The UI must not display activation success until the
whole command succeeds.

Automation stops at deterministic activation and sustained Sheet state. Fixed
trait/Evasion/threshold changes remain active through source-linked
primary-profile contributions until the player ends or changes the form.
The runtime-module owner's active-mode read model supplies the resolved attack,
weapon/domain-spell availability, and equipment/inventory Sheet visibility.
Those are not enhancement records. Last-Hit-Point,
Fragile/Major-damage, ally, attack, movement, resistance, roll, target, and
situational rules remain visible feature reminders. The app does not
automatically end Beastform for those events. Effects or spells active before
transformation remain untouched and follow their own duration/source rules.

While Beastform is active, the existing Main Sheet should:

- show the primary character's effective traits, Evasion, thresholds, and other
  values after the Beastform source batch is applied
- show the saved Beastform portrait when one is present
- continue to edit HP, Stress, Hope, Armor Score, Armor Slots, and other
  character state through their existing owners
- replace primary weapon rows with the Beastform attack through the existing
  read-only weapon-row presentation contract; do not show normal weapons as
  usable attacks while transformed and do not invent attack-roll or damage-roll
  controls
- hide the equipped armor's identity/details and the inventory summary because
  those objects merge into the form, while retaining the neutral Armor Score,
  thresholds, and Armor Slot track required by the SRD
- suppress or disable domain-card spell actions while transformed, without
  deleting card ownership or hiding non-spell reference information
- show only compact active-form identity/status within the transformed Sheet;
  use the existing upper-left Sheet name as that identity by showing the saved
  form name, falling back to the resolved pack template/category name when the
  form has no custom name; do not add a separate status line, lifecycle banner,
  badge, or normal-state comparison
- keep Activate, Change, and End in the exact owning class-feature panel using
  the same feature-action interaction pattern as other sustained class features
- show a compact `Beastform Notes` section led by optional player notes and only
  concise, actionable pack-authored reminders identified by typed links; do not
  dump full selected-feature prose or repeat the Form Details card; these are
  guidance only and have no triggers, counters, or automatic actions
- use the single Settings-owned character PDF export; when an approved active-
  form print model exists, that export appends the Beastform sheet after the
  normal character pages without exposing a separate Beastform export action

Ending the form removes the exact Beastform source batch and therefore restores
the ordinary primary derived state and presentation without rebuilding or
copying character state.

Shared presentation does not change ownership. The active-mode read model
supplies the Beastform attack to the existing weapon-row/attack read model; it
is not inserted into equipment, does not occupy an equipment slot, and does not
persist as inventory. The same read model declares unavailable action categories
and Sheet visibility. `CharacterSheetManager` uses those facts to replace weapon
rows and hide armor identity/inventory while the real armor remains
authoritative for Armor Score and Armor Slots. Scalar form effects target the
primary profile through enhancements, and resource costs use their existing
resource owners.

Views do not inspect pack or enhancement records. `ClassFeatureManager`
resolves the one active mode, and `CharacterSheetManager` exposes the resulting
typed attack, capability, and presentation read models. Pack rules use shared
typed identifiers rather than DOM ids or view selectors.

Beastform option details should be generated through one shared reference
renderer/model. The activation dialog and active Main Sheet should use that
shared output, and `Class / Subclass` may reuse it for read-only rules
reference. The app should not duplicate Beastform formatting across views.

Ranger Companion setup should work differently:

- the Class feature panel shows one `Configure Companion` button rather than
  inline setup controls or the SRD's full numbered Step text
- the button and owning Class tab are amber when required Companion-owned setup
  or a pending Companion-configuration request remains unresolved; Experience
  work does not contribute to this state
- the dialog places the setup field with pack-declared
  `semanticRole: "identityName"` in one full-width field at the top; the view
  must not identify it from a Companion label, feature id, or field id
- below the name, reuse the shared responsive choice/details layout. The left
  column contains labels and setup controls only; it must not repeat guidance,
  rules prose, or numbered Step text beneath those controls
- the right column is divided vertically into two persistent regions of equal
  height: the upper region shows fixed pack-backed Companion facts, and the
  lower region shows details for the currently focused, selected, or edited
  left-column field. On narrow layouts, preserve the same fixed-facts-then-field-
  details order in a stacked presentation
- every control in the left column updates the right focused-details panel when
  focused, selected, or edited. The panel explains the active field or choice
  using its pack-authored option text when available, otherwise the owning
  field's pack-authored guidance. It must not fabricate rules from ids or labels.
  Updating details must not replace the persistent fixed-facts region or
  disrupt input focus, cursor position, or dialog scroll
- the dialog content area, including both columns, scrolls independently above
  the fixed footer. Every setup control and its final dropdown option must be
  reachable without being clipped or covered by the footer
- Companion type, standard-attack description, and physical/magic damage type
  belong in this dialog; Evasion 10, d6 damage, Melee range, and three Stress
  slots are read-only pack facts. Training options and their requests, including
  Vicious, do not belong in setup
- all Save and Close/Cancel controls stay together in the dialog footer; Save
  validates and commits the complete draft atomically, while Close/Cancel
  discards it
- do not render the SRD's numbered setup Step text in the Class panel, dialog,
  focused details, or rules/reference UI. Preserve the unmodified source only
  as pack reference text; setup-field guidance must be concise, field-specific,
  and stripped of Step headings and unrelated instructions before it reaches
  the application read model. The application translation boundary rejects
  missing guidance and numbered-Step invariant violations so cached or imported
  older packs cannot send raw setup prose to the view; the view does not parse
  or sanitize that prose
- Companion Experiences are edited only in the existing Experiences view. That
  view becomes profile-aware and shows a profile selector when more than one
  Experience-owning profile exists; it defaults to the primary character
- companion setup details persist with the companion runtime profile, not as
  class details text or view-local state
- companion training choices from level-up belong in `Leveling`, not in the class setup editor
- the SRD picture prompt remains reference guidance until a shared character-
  image owner is designed

Class Runtime presents Companion availability and Stress as owner-backed play
state. Marking the last Stress makes the sheet unavailable until Long Rest
returns it with one Stress cleared. A self-targeted Stress-clearing downtime
move clears equal Companion Stress. The player marks Companion Stress through
the existing generic counter controls. Companion feature cards use the same
pack-driven passive or activatable presentation as ordinary class features and
are visible only while their exact Leveling selection exists. If Armored is
selected, its display-only Activate/End state highlights the card as a reminder
to use the existing primary Armor Slot controls; activation does not mark Armor,
create an enhancement, or add duplicate Equipment controls. Selected Bonded
uses the same display-only Activate/End highlighting while its trigger, dice,
Hit Point, and Stress resolution remain player-managed. Creature Comfort uses
one generic once-per-rest command with its two SRD alternatives.
Training options are edited only in Leveling; Vicious shows a required die/range
request for each selected box and Intelligent creates an exact-profile
Experience request. Leveling itself remains checkbox-only and never renders or
persists either downstream choice. Event/roll features remain readable
guidance, not automated buttons.

Equipment should remain primary-profile owned in the first pass. The current SRD does not require profile-owned equipment for Beastform or Companion. If future pack or custom content needs companion gear or form-applicable equipment, that should be added through explicit profile metadata rather than hidden class-specific behavior.

Beastform presentation does not mutate equipment state. The Equipment workflow
remains available, and ending the form restores the same equipped weapon,
armor, inventory, and marks. The Beastform feature explicitly prevents weapon
use and keeps armor mechanically active as part of the body; it does not define
a universal prohibition on all inventory use. Hiding inventory from the
transformed Main Sheet is therefore a clarity decision, not a new item-use
validation rule.

Classes without an attached/standalone runtime module should not receive an
empty Class Runtime destination. An alternate-form-only character receives the
Main Sheet activation control but does not need a Class Runtime tab.

### Martial Stances

Support the Brawler’s Martial Artist subclass using the existing class feature
controls. The player learns stances during character setup and advancement,
then uses the stances they know from the Sheet.

Reuse the existing components, styles, and interaction patterns. Use the
Class and Leveling controls for learning, the subclass details pane for rules,
the Hope track for adjusting Focus, and the existing class feature controls
and choice dialog for stance changes. Use the shared roll-result flow and the
existing rest completion workflow for Refocus. Add only the stance and Focus
rules and state needed to connect those paths.

#### Learn stances

The compiled Martial Stances reference links to the Martial Artist foundation.
It carries one structured entry per stance with its stable ID, tier, and rules
text alongside the complete reference.

Use the current SRD 2.0 Martial Stances section and the subclass’s linked
reference as the source for stance identities, tiers, and rules. When the
player takes the Martial Artist foundation, offer two distinct Tier 1
choices. Each level gained grants one additional choice from the character’s
tier or below. Use the existing setup and Leveling choice controls. Persist
the chosen stance identities with the character and reevaluate eligibility when the character changes level or loses the
subclass.

Keep the complete rules reference alongside the structured entries. The
class setup owner stores the two foundation picks, and the advancement owner
stores later picks against the levels that earned them. Both enforce the same
eligibility rules and prevent duplicates across setup and advancement. Check
the tier at the level that earned each pick, including when filling in choices
on an older save. A primary Martial Artist earns the first advancement pick
at level 2. A character who multiclasses into Martial Artist receives two
foundation picks when they gain the subclass and earns advancement picks at
subsequent levels. Use the existing multiclass advancement record to establish
the grant level. An eligible older character can fill any missing picks.

#### Use stances on the Sheet

Show one **Martial Stances** control to the owning class feature on
**Summary / Sheet**. Reuse the existing class feature buttons, active state,
and choice dialog. Show the known stances, the current stance and Focus, the
selected stance’s rules, and the cost of activation or switching.
Disable the Sheet action when the character has zero Focus and no active
stance. Keep it available while a stance is active so the player can end it
or switch using Flow State when eligible.

Use the Sorcerer’s **Transcendence** as the reference for the Sheet action,
choice dialog, trait selector, and sourced enhancement display. Reuse the
shared UI and enhancement paths. Martial Stances add their own availability,
Focus or Stress cost, and active stance replacement rules to that workflow.
Class / Subclass and Leveling are for learning stances. Entering, switching,
and ending them happen on the Sheet during play.

##### Focus

Use Hope as the model for the track and how players adjust it. Show the
six-slot Focus track and **Refocus** directly below Hope on the Sheet. Render
them only for characters with the Martial Artist feature, including when the
balance is zero. Filled slots show available Focus. Spending empties slots
and gaining fills them.
Use the same direct track interaction as Hope so players can account for
effects they resolve at the table, such as spending Focus with **Quick** or
gaining it with **Invigorating**.

Persist available Focus with the character’s runtime play state, following
the ownership pattern used for Hope. Use one owner-backed update path for
track edits, stance costs, and Refocus so every action reads and updates the
same balance. Enforce the SRD’s fixed range of 0–6 in that owner. Hope gets
its maximum from `DerivedDataManager` because enhancements can modify it.
Focus has a fixed maximum of six and needs no derived capacity. The app
starts eligible Martial Artists at three Focus when they have no saved
Focus state. A saved balance of zero remains zero.

Support **Refocus** once per rest during a calm moment. Use the existing
roll-result flow to record the highest of a number of d6s equal to Instinct
and replace the previous Focus total. Persist whether Refocus has been used
alongside the Focus balance and active stance. Completing a rest makes
Refocus available again. The player may refocus during the rest or save it
for a later calm moment. In the app, finish the rest to refresh eligibility,
then use **Refocus** on the Sheet. Refocus is separate from the two downtime
moves. The rest leaves the Focus balance as it was until the player uses
Refocus. For positive Instinct, accept an integer from 1 through 6 as the
highest die. The SRD does not give a result for rolling zero dice. At zero or
negative Instinct, tell the player that confirming Refocus will set Focus to
zero and use their allowance. Canceling leaves both values as they were.

##### Stance changes

Allow one active stance. Entering or switching to a known stance normally
costs 1 Focus. Offer the Stress alternative for switching when the character
has **Flow State**. Apply the cost, replace the old stance, and update its
benefits together. A rejected action preserves the previous state.

Use the existing enhancement system for ongoing modifiers the app can
apply, such as the threshold bonus from **Anchored**. Show rules that
depend on table circumstances alongside the active stance, such as the
advantage condition for **Isolating**. Provide **End** so players can clear
the stance when they take Severe damage, mark their last Hit Point, or reach
the end of a scene. Remove its ongoing modifiers when it ends.

For **Favored**, reuse the existing trait choice control in the stance dialog.
Default to the highest current trait and let the player select another trait.
Remember the chosen trait while Favored is active. Apply its bonus through a
source-linked **Damage** enhancement. The Sheet reads the resulting damage
modifier through the existing derived-data path. Include it in the active
weapon’s damage formula and show Favored in that weapon’s existing details
breakdown. Remove Favored’s enhancement when the stance ends or
the player switches away from it.

#### Verification requirements

Verify Tier 1 setup, a later stance choice, manual gains and spending,
Focus limits, Refocus, activation, switching, Flow State, and ending a
stance. Check that failed actions preserve the previous state and that
reload and character JSON restore the learned choices, available Focus,
Refocus eligibility, and active stance. Older characters can start with no
stance or Focus state. Verify the layout alongside other class feature
controls and update the player help with the finished workflow.

### Warlock Favor

Reuse the existing Hope track component and styles and the short and long
rest choice controls. Follow the existing runtime
resource update and persistence pattern for the Favor balance. Add the Favor
rules and downtime choice through those existing paths.

Show the six-slot Favor track below the Hope track and its feature text on
the Sheet. Stack it after Focus when both resources apply. Render it
only for characters with the Warlock Favor feature, including when the
balance is zero. Use the same direct interaction as Hope. Filled slots show
Favor available.
Below the track, show a reminder to spend one Favor to add the Patron Die
to an action roll related to the patron's sphere of influence. Display the
current die in the reminder, **1d6** before level 5 and **1d8** from level 5.
A Warlock starts with three Favor and can hold zero through six. Save the
balance with the character’s runtime play state and use the same owner-backed
update for track edits and downtime gains. The SRD defines a fixed cap of six.

The player can use the track to spend one Favor when calling on their patron
or add one Favor when taking it instead of Hope on a successful action roll
with Hope. The class feature text explains when those choices apply. The
player and GM decide whether a roll relates to the patron’s sphere of
influence, and the player rolls and applies the Patron Die at the table.

#### Downtime

Show **Pay Tribute to Your Patron** as a Warlock-only option in both the
**Short Rest** and **Long Rest** dialogs once the Warlock's Spellcast trait
is available. It uses one of the two downtime choices and follows the
existing rules for selecting the same move twice. Each tribute adds Favor
equal to the effective value of the Warlock subclass's Spellcast trait when
the rest is completed, capped at six. A trait at zero or below gives zero
Favor. Canceling before rest completion or completing a rest without tribute
leaves the Favor balance as it was.

Martial Artist Refocus has its own once-per-rest allowance and is used from
the Sheet. See the [Focus](#focus).

#### Verification requirements

Verify the starting balance, manual adjustments, and the fixed cap. Verify
tribute on both rest types, including two tribute choices, a gain at the cap,
and a canceled rest. Verify that Favor returns after reload and character JSON
export and import, and that the track and tribute option appear for Warlocks.

### Data Split

The app should keep two major data sources separate.

#### Pack data

Pack data is read-only reference content loaded from the active rules pack.

Examples:
- classes, subclasses, ancestries, communities
- traits, domains, cards
- weapons, armor, conditions
- authored descriptions and option metadata

#### Runtime character state

Character state is editable per character and belongs to the current working save.

The canonical character JSON document should be the same data shape used for:
- the current in-browser working character state
- local storage persistence
- exported character files
- imported character files once loaded into the app

Import and export are therefore interchange actions around the same canonical character document, not transformations between separate internal and external schemas.

By default, character state should persist to local storage. When the app is closed and reopened, it should restore the prior local working character state when possible so the user can continue where they left off.

Examples:
- chosen class, subclass, ancestry, community
- trait assignments
- selected equipment and cards
- custom equipment and custom effects
- level and advancement history
- notes
- current HP/stress/hope and other play-state values
- active temporary effects and manual adjustments

Pack data supplies options and authored text. Character state records selections, derived values, temporary play changes, and the locally persisted working character document.

Practical persistence rule:
- if something affects the character, it belongs in persisted character data
- if something only affects UI/session experience, it stays out of the character document

#### App/session UI state

App/session UI state is separate from the canonical character document unless there is a deliberate reason to persist a specific UI concern inside the character file.

Examples:
- selected tab or navigation state
- panel open/closed state
- temporary filter text
- other purely local UI session concerns

### View Scope and Domain Ownership

Each view corresponds to one main slice of character behavior and the related subset of pack data it needs to present.

That does **not** mean the view owns the underlying pack data or character data directly.

Instead:
- views provide the product-facing surface for a slice
- managers own the operational handling of that slice
- pack data remains managed centrally through pack-focused infrastructure
- character data remains managed centrally through character-focused infrastructure

Views should stay thin. In most cases, a view should primarily:
- present the current slice state
- show warnings and incomplete-state messaging
- collect user intent
- delegate commands and questions to the manager that owns the slice

In practice, if a rule exists primarily to explain or govern one data area, it should live with that slice's domain manager rather than being spread across unrelated views.

- **Settings**
  - responsible for the app/session surface for active pack, local persistence lifecycle, import/export, and new/open/save flows
  - keeps the character Name control disabled until a pack is loaded, using the
    same `PackManager`-owned readiness state that gates New Character
- **Leveling**
  - responsible for the leveling surface for progression, advancement selections, advancement audit trail, and level-based advancement rules
- **Class / Subclass**
  - responsible for the class-choice surface for class identity choices, class-derived option set, and class-specific selection rules
- **Ancestry / Community**
  - responsible for the ancestry/community surface for related choices and rules
- **Traits**
  - responsible for the trait-assignment surface and its validation feedback
- **Equipment**
  - responsible for the loadout and inventory surface, including equipment detail viewing and restrictions
- **Domains / Cards**
  - responsible for the domain-card browsing, acquisition, loadout/vault organization, and eligibility feedback surface
- **Experiences**
  - responsible for character-authored Experiences, starting Experience validation, and Experience-related request resolution
- **Custom Content**
  - responsible for build-time custom equipment, custom effects, and custom enhancements that do not come from the active pack
- **Summary / Sheet**
  - responsible for read-optimized presentation of the assembled effective character, but should not become the home for unrelated editing rules
- **Notes / Background**
  - responsible for character description, background answers, PC connections, optional portrait, structured session notes, and reminder/scratchpad text

Cross-view derived values should come from shared selectors/derivers when multiple managers or views need the same computed result, but the source rule ownership should still stay with the domain manager that governs that slice.

Avoid scattering rule logic across multiple views just because the outcome appears in multiple places.

### Experiences Direction

`Experiences` should be a primary build-time view and should appear before `Custom Content`.

The SRD grants two starting Experiences at character creation. Experiences are character-authored data, not pack-authored content. The app should store one canonical collection of Experience records. Each record contains its user-authored data, base modifier, and an immutable modifier key generated by the application. The shared derived/enhancement mechanism uses that key for bonuses and leveling-driven follow-up work.

The first-pass Experiences view should support:

- a compact table of current Experiences
- add, edit, save, and delete controls
- a clear starting requirement counter, such as `Starting Experiences: 1 / 2 complete`
- a plain remaining-needed message, such as `1 more Experience needed`
- a pending leveling request counter, such as `Pending Requests: 2`
- a selected-Experience detail/editor panel
- pending Experience request resolution from leveling
- validation warnings while editing, not hard blocking except for actions that cannot be completed safely

The top of the view should show both user-facing counters together so the user can immediately tell whether character creation Experiences are complete and whether leveling has created any unresolved Experience work.

Editing rules:

- users may delete any Experience
- deleting a starting Experience is allowed; the starting counter should show that another Experience is needed
- Experience names must be non-empty
- duplicate Experience names are not allowed
- save/add actions should be disabled while the name is blank or duplicates another Experience
- starting Experiences do not need a special visual indicator beyond the completion counter
- modifier breakdowns should use the shared blue `i` info control
- generated modifier keys are not displayed, entered, or edited

The view should resolve two request kinds from `DerivedDataManager`:

- `new-experience`
- `experience-bonus`

For `new-experience`, the Experiences view lets the user create a new Experience and links that Experience back to the originating request/source. If the source is later removed, the linked Experience should be removed through the same source-linked rollback path used elsewhere.

For `experience-bonus`, the Experiences view lets the user select the required existing Experiences for the request. The command identifies selections by stable Experience id. `ExperiencesManager` resolves each selected record to its immutable modifier key and creates the required source-linked contribution; the view does not pass a handwritten scalar address. Each displayed Experience modifier is derived independently from that record's base modifier plus contributions targeting its key.

Experience request ownership:

- `LevelingManager` decides when leveling should create or remove Experience requests
- `DerivedDataManager` stores pending requests and resolved contributions
- `ExperiencesManager` owns Experience entries and resolves `targetDomain: "experiences"` requests
- `ExperiencesManager` creates generated modifier keys, preserves them across
  rename/export/import, and prevents deletion from leaving dangling
  contributions
- the view asks `ExperiencesManager` for current state rather than reaching directly into `DerivedDataManager`

### Custom Content Direction

Current design direction:

- `Custom Content` follows Experiences in the build-time flow
- it is for character-authored content that does not exist in the active pack
- first priority is custom weapons, armor, items, and effects
- authoring custom runtime conditions is deferred

Examples:

- a GM-created weapon not present in the pack weapon list
- a custom armor entry
- a custom item with a passive or equipped enhancement
- a standalone custom effect

Workflow should stay simple:

1. create custom equipment in `Custom Content`
2. save it into character-owned custom content data
3. surface it in the normal `Equipment` catalogs
4. add/equip it through the ordinary `Equipment` flow

Custom effects should stay simple:

- custom effects are authored only in `Custom Content`
- they should be treated as named enhancements rather than as a separate effect-specific form model
- the reusable unit should be one shared `enhancement editor` section
- effect-specific UI should stay minimal: name plus that shared enhancement section
- use dropdowns when an enhancement field comes from a known list, such as duration
- custom effects should not require a second special apply step after creation

Custom descriptions should stay consistent:

- custom weapons, armor, items, and effects expose one user-facing `Description` field
- description text is user-facing reference, rules, or flavor text only
- description must not drive enhancement logic, derived values, validation beyond normal string handling, filtering, or sorting unless existing item text filtering intentionally uses item text
- long description text should appear in detail panels or shared info panels, not compact tables or primary list rows

Important boundary:

- `Custom Content` defines the custom record
- `Equipment` handles adding, availability, and equipping
- custom equipment should not have its own separate equip workflow

Enhancement handling:

- if the custom equipment includes enhancements, the user should not need to manually apply them after definition
- `EquipmentManager` and `DerivedDataManager` should handle custom equipment enhancements the same way they handle pack equipment enhancements when possible
- custom standalone effects should be stored in the same shape as enhancements because they are enhancements
- enhancement authoring should not be duplicated separately for effects, weapons, armor, and items
- custom effects should use the shared enhancement editor directly
- custom weapons, armor, and items should later attach enhancements through that same shared enhancement editor

Enhancement architecture should stay centralized:

- there should be one canonical enhancement data definition
- there should be one owning enhancement interface for normalization, validation, and translation
- every change to a derived character stat or derived capacity must be expressed
  as a canonical enhancement contribution, regardless of whether its source is
  leveling, equipment, a feature, a condition, a manual effect, custom content,
  or a future automated rule
- managers may provide the selected or pack-authored base value, but must not
  directly add to, subtract from, overwrite, or maintain a second effective
  value; the effective value comes from the canonical scalar derivation map
- `CharacterManager` persists singleton profile bases in `baseValues`, indexes
  scalar-bearing record bases by their factory-generated keys, and supplies one
  profile-scoped runtime base index; `DerivedDataManager` supplies the parallel
  effective index using the same `CharacterScalarKey` values
- only the composition root gives `DerivedDataManager` the privileged
  `ICharacterBaseScalarSource` snapshot interface needed to enumerate every
  profile and its complete runtime base index; views and ordinary managers do
  not receive or index that snapshot
- managers that compose app read models request base values from
  `ICharacterManager` and effective values or breakdowns from
  `IDerivedDataManager`, always by canonical scalar key; singleton keys come
  from generated smart-enum instances and record keys come from their owning records;
  consumers must not maintain local target maps, construct keys, or reproduce
  contribution arithmetic
- static scalar identity, short display names, categories, enumeration, and
  key lookup come from the generated smart-enum registry backed by the shared
  scalar-definition file; views must not show canonical keys merely because
  those keys are persisted command values
- rules that explicitly establish a base value update the raw map through their
  owning manager; bonuses and penalties from equipment, advancement, features,
  conditions, and runtime effects remain source-linked contributions
- every contribution must retain source identity so removal, level rollback,
  unequip, expiration, and details breakdowns all use the same mechanism
- every displayed derived stat or capacity must use the effective value returned
  by the enhancement owner and must make its base and active source-linked
  contributions reachable through the shared info control; creating a
  contribution without consuming it in the displayed effective value is a
  correctness defect
- current play-state counters such as current Hope, marked Hit Points, marked
  Stress, marked Armor Slots, and Gold are owner-managed runtime state rather
  than derived stats; changing those counters must not bypass the enhancement
  mechanism to alter a stat or capacity
- one concrete `DerivedDataManager` implements two public usage interfaces over
  the same state and transaction boundary: `IDerivedDataManager` exposes
  effective scalar reads, breakdowns, revisions, and derived-value events;
  `IEnhancementManager` exposes canonical enhancement queries, commands,
  normalization, validation, translation, batching, reconciliation, and
  expiration
- these two interfaces must share one enhancement ledger and recomputation
  cycle; they must not be backed by separate concrete managers, duplicate
  state, adapters, or synchronization logic
- `IEnhancementManager` should expose generic enhancement operations, not
  workflow-specific UI/editor contracts
- `DerivedDataManager` should not expose editor-specific or workflow-specific terms such as option-list DTOs or view-model shaping
- other managers such as `EquipmentManager`, `LevelingManager`, `TraitsManager`, and `CustomContentManager` should consume `IEnhancementManager` rather than reimplementing target, duration, value, or contribution translation logic
- owning runtime-profile or feature managers resolve template applicability to
  exact profile ids; other managers must not infer primary-vs-secondary routing
  from contribution provenance, and the centralized derivation surface accepts
  only canonical exact-profile requests/contributions
- view code should never define enhancement semantics on its own
- UI/editor shaping should live in a separate presentation/helper layer, not inside the core enhancement-owning manager

Enhancement amount authoring:

- the shared enhancement editor keeps target and amount type as separate controls
- the target dropdown identifies what changes, such as `Damage`, `Current Hit
  Points`, or `Current Stress`
- for static scalar targets, presentation helpers enumerate the generated
  smart-enum singleton subset, display its short name such as `Strength`, and
  submit its canonical key such as `trait.strength`; canonical keys are never
  used as visible dropdown labels, and unresolved record target kinds are not
  offered as ordinary applied scalar keys
- presentation may add the category when labels would otherwise be ambiguous,
  but it must not create a second target-name or target-key catalog
- an `Amount Type` dropdown offers `Fixed` and `Dice` for authored templates;
  applied scalar contributions are fixed after any dice result is entered
- an operation control offers `Add`, `Subtract`, or `Set` when those operations are valid
  for the selected target; targets with one meaningful direction may supply it
  automatically
- `Set` uses a fixed amount and temporarily establishes the base used for
  derivation without mutating the persisted base; ordinary add/subtract
  contributions still apply afterward
- `Fixed` uses the shared numeric stepper control
- `Dice` replaces that control with a positive dice-count stepper and a
  die-size dropdown containing `d4`, `d6`, `d8`, `d10`, `d12`, and `d20`
- the duration dropdown offers the broad contribution durations plus the
  applicable passive equipment duration; weapons and armor default to
  `while_equipped`, items default to `while_carried`, and custom effects default
  to `permanent`
- authoring a non-passive equipment duration makes the effect visible and
  persisted, but does not make it auto-apply before runtime activation/rest
  handling exists
- the editor must use the same controls and canonical input shape for custom
  weapons, armor, items, and named custom effects
- target-specific controls are presentation only; validation and translation into
  canonical amounts remain owned by `IEnhancementManager`
- the editor must save exactly one canonical `amount` object and must not retain
  stale fixed fields after switching to dice or stale dice fields after switching
  to fixed
- dice templates require an owning activation workflow; unsupported
  event-scoped dice modifiers remain descriptive rules text

Amount presentation and activation:

- compact equipment tables may summarize effects as `+1d6 damage` or `restore
  1d4 Hit Points`
- when an equipment enhancement has authored/source text, the table and details
  should prefer that player-facing text as the enhancement line and should not
  prepend internal labels such as duration, trigger, or enhancement name
- enhancement info details should include the equipment description when one
  exists, alongside the player-facing enhancement lines
- multiple enhancements may use the existing enhancement-count summary
  and shared info control
- detail breakdowns should retain source labels so the user can see which item
  or feature supplied each fixed contribution
- activated effects such as potions request a player-entered dice result when
  used; authoring does not roll them
- activated dice templates apply the entered result as a fixed value using the
  authored operation; for example healing adds Hit Points while clearing Stress
  subtracts Stress
- one-roll, one-attack, passive roll-modifier, and similar event-scoped dice
  effects remain visible rules text and are handled by the player

Catalog direction:

- custom weapons should appear in `Weapons`
- custom armor should appear in `Armor`
- custom items should appear in `Items`
- do not create a separate `Custom` category for equipment browsing
- instead, the `Equipment` view should eventually support a `Source` filter such as `All`, `Pack`, and `Custom`

Edit/delete direction:

- custom records can be edited at any time
- custom records can be deleted at any time
- deletion should always require confirmation
- if a custom record is already referenced, the confirmation should warn the user what will be affected
- if the user confirms, the delete should proceed and dependent references should be cleaned up automatically

Id/name direction:

- names do not need to be unique
- ids must be unique
- ids should follow the pack-style slug pattern
- if a generated id collides, append a suffix automatically

### Ancestry / Community Direction

Current design direction:

- keep a compact two-column structure:
  - selector rail on the left
  - text-first detail panels on the right
- keep the same overall density, spacing rhythm, simple dividers, and low-chrome presentation
- avoid replacing this with a wizard, card grid, or oversized panel layout

#### Visual target

The `Ancestry / Community` screen should preserve a compact, sheet-like presentation.

That means:

- same compact left selector rail
- same right-side ancestry/community detail blocks
- same simple text sections and dividers
- same tablet-friendly density

The goal is not to reinterpret the screen. The goal is to preserve the familiar look and only expand the controls where the newer rules require more state.

#### Mixed ancestry rule

Mixed ancestry should be explicit because it is the uncommon case.

The left rail should start with a `Mixed ancestry` checkbox.

When the checkbox is unchecked:

- show one ancestry selector
- use the normal ancestry flow
- the character receives both features from the selected ancestry

When the checkbox is checked:

- show a primary ancestry selector
- show a secondary ancestry selector
- show one feature picker for the primary ancestry
- show one feature picker for the secondary ancestry

Community should stay in the same position and visual style as the ancestry controls.

An optional `Transformation` selector follows Community in the same left rail.
It is class-independent, allows zero or one active-pack Transformation, and may
be changed when the GM grants, replaces, or removes that identity during play.
It must not create amber pending-work state because Transformations are
optional and GM-controlled. The right detail surface shows the selected
Transformation description, questions, and feature text using the existing
text-first style; it does not expose Beastform templates or form controls.

First-pass constraints:

- primary and secondary ancestry cannot be the same
- each mixed feature picker may only select a feature from its own ancestry
- mixed ancestry should persist the explicit selected feature ids so import/export stays unambiguous

#### Right-side detail behavior

The right side should read as a simple text-first summary surface:

- ancestry heading and blurb
- ancestry feature details
- divider
- community heading and blurb
- community feature details
- selected Transformation heading, description, and feature details when one
  is present

If mixed ancestry is active, the ancestry detail area may show both selected ancestries and the chosen feature outcome, but it should still preserve the same text-first presentation instead of introducing a different layout language.

#### Manager boundary

This slice should have a dedicated `HeritageManager`.

First-pass responsibility:

- own persisted ancestry/community mutations
- own the mixed-ancestry checkbox state as character build data
- own ancestry feature selection behavior
- own optional Transformation selection and the maximum-one constraint
- expose the read model used by the `Ancestry / Community` view

This keeps ancestry/community behavior out of unrelated view code and avoids overloading `CharacterManager` with slice-specific rules.

#### Navigation rule

`Ancestry / Community` should follow the current normal navigation order after `Class / Subclass`.

For the first pass:

- do not add any extra gating beyond the existing pack + character + primary class/subclass readiness
- do not create ancestry-specific navigation locks inside this slice
- once the view is reachable, it should stay reachable even if the user has not completed ancestry or community choices yet

### Equipment Direction

The Equipment view should use a compact table-driven layout based on the earlier prototype direction, with a top-level selector that changes the content mapped into the main panel.

The primary purpose of this view is to choose and maintain the equipment available to the character. It is not primarily the play-time quick-toggle surface. Fast equip and unequip controls should eventually live in Summary / Runtime, where players are actively using the character. Equipment may still show and edit current equipped state when useful, but its first-pass mental model should be "what gear does this character have available?"

Top-to-bottom structure:

1. Equipment mode selector
2. Main equipment panel
3. Selected Equipment / current equipment summary when useful

The mode selector should live above and outside the main panel. It should choose what gets mapped into the panel. First-pass modes are:

- Starting Items
- Weapons
- Armor
- Items

Starting Items replaces the earlier Suggested Equipment category. Suggested/recommended gear can still inform this mode later, but the main user-facing starting flow should be driven by the selected class's `startingInventory`.

When `Starting Items` is selected, the main panel should not behave like a normal catalog table. It should remap into a compact starting-items checklist:

- an `Add Starting Items` button at the top of the panel
- all `startingInventory.take[]` grants shown as checked outcomes the character automatically gets
- all `startingInventory.choices[]` options shown with checkboxes
- the first valid option in each choice group checked by default
- choice groups enforce their `choose` count; for `choose: 1`, checking one option unchecks the other options in that group
- fixed `take[]` grants should remain checked and should not be casually removed in the first pass
- the add button should apply the checked fixed and choice grants through their canonical owners
- item grants should add equipment to available inventory. Newly granted
  weapons and armor follow the same auto-equip rule as catalog additions,
  with primary weapon, secondary weapon, and armor checked independently.
- gold grants should update canonical starting gold and must not appear in inventory
- applying or changing starting selections should recalculate the starting grants without duplicating prior inventory or gold
- the panel should not include normal search, filters, sorting, selected-row controls, or equip actions

The view renders the typed starting-grant read model. It must not identify gold
by inspecting labels or item names. `EquipmentManager` may coordinate applying
the selected starting bundle, but it must route each typed grant to its
canonical owner and must not store gold as equipment.

When `Weapons`, `Armor`, or `Items` is selected, the main panel should behave like the normal catalog surface. The category dropdown should not be repeated inside the panel.

Selected Equipment can summarize available weapons, available armor, available items, and any current equipped selections when useful. It can also show readable feature/effect chips for selected or equipped items when the active pack exposes `features` or `enhancements`, but it should not dominate the Equipment screen.

The Equipment catalog should not behave like the runtime inventory-management surface. Inventory quantities will be managed in Summary / Runtime. In Equipment, catalog rows should focus on choosing what to add to the character's available gear.

Rows should avoid a generic leading `Actions` column and should not carry per-row add controls.

For normal catalog modes, the catalog panel header should put compact controls near the top of the panel:

- an up/down quantity counter for the amount to add
- an `Add` button that applies to the currently selected/highlighted catalog row.
  A newly added weapon or armor equips automatically when its assigned slot is
  empty and equipping it preserves the current loadout. Gear with an occupied
  slot or a two-handed conflict goes into inventory for manual equipping.
- an `Add and Equip` button that appears or enables only when the currently selected/highlighted row is equip-eligible
- inline replacement or restriction notes near those controls when add-and-equip would replace existing gear or violate a slot rule

This keeps the table readable, gives the user one obvious action area for the selected catalog item, and preserves the distinction between build-time equipment selection and runtime inventory handling.

The catalog sections should be searchable and filterable. Equipment tables can become large because the pack includes weapons, armor, loot items, class items, and other equipment-like entries. Users should narrow tables by readable fields such as name, tier, trait, range, damage type, burden, feature text, item type, and enhancement text. The UI should not expose pack ids as something users need to type.

Equipment enhancement details should use the shared info control when they do not fit comfortably in the table.

Direction:

- one enhancement may still display readable text inline
- multiple enhancements should display compact text such as `2 enhancements`
- full enhancement details should be available through the shared blue `i` info control
- required enhancement details should not rely on hover-only tooltips
- table rows should remain compact and should not become multi-line just to expose every enhancement

Primary and Secondary weapon tables should share the same general row shape:

- name
- tier
- trait
- range
- damage
- damage type
- burden
- features/effects
- suggested marker
- no row-level add controls; selected-row actions live in the catalog panel header

Armor rows should show:

- name
- tier
- armor score
- base thresholds
- armor slots
- features/effects
- suggested marker
- no row-level add controls; selected-row actions live in the catalog panel header

Items rows should show:

- name
- item type
- tier when available
- text/features/effects
- class or starter marker when available
- no row-level add controls; selected-row actions live in the catalog panel header

Class suggested loadout should be visible as guidance, not hidden automation, but it should not force Starting Items to behave like a generic catalog. Starting Items is a checklist/bundle setup flow; Weapons, Armor, and Items remain searchable catalogs.

The first pass should keep Items simpler than the weapon and armor catalogs:

- non-equip items should support choosing an amount and adding that amount to available carried items
- item removal and ongoing inventory quantity management belong in Summary / Runtime rather than the Equipment catalog
- `Add and Equip` is only needed where an item type actually supports equipping
- later Summary / Runtime work can add `Use`, remove/decrement, or other activation actions for consumables and triggered items

`while_carried` item effects should be treated differently from `while_equipped` weapon/armor effects. If an item's enhancement is defined as `while_carried`, having that item in the character's available carried items is enough for the passive effect to apply.

Equipment-specific rule ownership belongs in `EquipmentManager`, not in view component code. Examples include:

- primary and secondary weapon slot validation
- two-handed primary weapon restrictions against secondary weapons
- armor replacement rules
- maintaining selected available gear
- maintaining item quantities
- filtering out equipment above the current tier when appropriate
- applying and removing equipment-derived contributions

The design should also leave room for future equip-lock behavior. Some systems have cursed, bound, or otherwise locked gear that cannot be unequipped through the normal equipment flow. The first pass does not need to implement that logic, but later runtime effects should be able to mark an equipped item as locked, provide a readable lock reason, and disable normal unequip actions until the lock is cleared by some other rule.

Passive `while_equipped` enhancements should be applied through `DerivedDataManager` when equipment is equipped. Unequipping or replacing the source equipment should remove those contributions. Selecting an item as available should not apply its equipped effects by itself. Situational or activated enhancements should be displayed for user awareness, but should remain unapplied until runtime activation handling is designed.

Custom weapons, armor, and items are character-owned definitions surfaced
through the same Equipment catalog and owner workflows as pack equipment.
Equipment identity must therefore remain source-aware rather than assuming
every record is a pack id.

### Domains / Cards Direction

The Domains / Cards view should be a general-purpose card-management screen, not a one-time character-creation picker.

It needs to support:

- starting card selection during character creation
- additional domain cards gained from leveling
- future multiclass-driven domain access
- organizing owned cards between `Loadout` and `Vault`

The view should stay compact and tablet-friendly. Full card text should not be repeated everywhere.

Recommended layout:

1. top summary strip
2. active section table
3. right-side detail panel

Top summary strip should show:

- primary class
- subclass when relevant
- accessible domains
- `Loadout X / 5`
- manager-owned card-selection guidance such as `Selections Remaining: 1`
- simple local guidance when no cards or domains are available yet

The main list area should use compact, scrollable table-style sections rather than large visual card stacks.

Current direction:

- left side contains the active card table
- right side contains one detail panel for the selected card
- each row should stay compact and primarily show:
  - acquired
  - name
  - level
  - domain
  - type
- selecting a row updates the right-side detail panel with:
  - title
  - level
  - domain
  - type
  - recall cost
  - full card text

To conserve space, the left side should not try to show `Available`, `Loadout`, and `Vault` as three always-open full-height lists at once.

Instead, the view should expose one active section at a time, with section selection controlling which table is shown:

- `Available`
- `Loadout`
- `Vault`

Filters should sit above the active table and change based on the section when useful.

Expected first-pass filters:

- domain
- level
- type
- acquired state: `All`, `Acquired`, or `Not Acquired`

The first column in every card table should be `Acquired`:

- show a checked checkbox when the card is owned and an unchecked checkbox
  when it is not owned
- checking an unowned card acquires it through `DomainCardsManager`
- unchecking an owned card requests its removal through `DomainCardsManager`;
  the manager remains responsible for entitlement, source, Loadout, and Vault
  consistency
- if the manager rejects a change, restore the manager-owned checkbox state
  and show the existing row-level feedback
- clicking the checkbox changes ownership directly and must not be confused
  with row selection; row selection continues to control only the detail panel
- the `Acquired` header supports both filtering and sorting
- sorting toggles between acquired-first and not-acquired-first while
  preserving the existing card order within each group
- filtering offers `All`, `Acquired`, and `Not Acquired`
- acquired state is derived from the canonical owned-card state and must not be
  stored as a second UI-local flag

Expected first-pass actions:

- `To Loadout`
- `To Vault`

The existing contextual action button should remain, but card ownership and
card placement must be treated as separate actions:

- the `Acquired` checkbox owns acquire/remove interaction
- the contextual action button remains responsible for moving an acquired card
  between `Loadout` and `Vault`
- the button label should state the placement action, such as `To Loadout` or
  `To Vault`
- for an unacquired card, the placement action is hidden or disabled because
  the checkbox is the acquisition control
- do not retain a separate `Acquire` button mode once checkbox acquisition is
  available

The UI should enforce only the structural rule that `Loadout` may contain at most `5` domain cards.

For now, the app should not model rest timing or recall-cost enforcement.

Current rule simplification:

- moving cards between `Loadout` and `Vault` is always allowed in the UI
- recall cost should be displayed as card information, not enforced as app behavior
- downtime/rest timing should be left to the player and GM

Starting character flow should still work through this same general-purpose screen:

- show cards from the selected class domains in `Available`
- allow the player to acquire the starting two cards there
- later additions from leveling should use the same surface rather than a separate special-purpose picker

Important UI refinement:

- the section title should stay general-purpose, for example `Available`, not `Available Starting Cards`
- the guidance line under the section title should be driven by manager-owned entitlement state, not by special-case creation wording
- the key user-facing signal should be how many card selections remain, for example `Selections Remaining: 1`
- that same summary area should be able to represent:
  - the initial two-card starting allowance
  - later leveling-granted card picks
  - future card-grant effects from other systems
- row-level messages such as `Already owned` should remain row-specific acquisition feedback and should not replace the higher-level remaining-selections guidance

Leveling-driven card gains should follow the same cross-domain request pattern already used elsewhere:

- `LevelingManager` should create pending card-grant requests through `DerivedDataManager`
- `Domains / Cards` should be the owning surface that resolves those requests
- resolving a request should create a concrete owned-card record linked back to the originating request source
- if the originating leveling source is later unchecked or removed by level rollback, the matching owned card must be removed from `owned`, `Loadout`, and `Vault`
- `LevelingManager` should create one card-grant request for each new level or advancement source that grants a card, rather than adding cards directly

This means the Domains / Cards view is not only a browsing surface. It is also the place where pending card-entitlement requests are fulfilled.

Rule ownership belongs in a dedicated `DomainCardsManager`, not in the view.

`DomainCardsManager` should:

- read pack card and domain definitions
- determine which domains the character currently has access to
- determine which cards are eligible to acquire
- read and write owned/loadout/vault state through `CharacterManager`
- enforce the `Loadout` size limit
- resolve pending card-grant requests from `DerivedDataManager`
- remove request-backed owned cards when the originating request or leveling source is removed
- react to class, leveling, and future multiclass changes through the app event bus

Like other slices, this view may open before all prerequisites are resolved. In that case it should show local guidance, not hard navigation blocking.

### Manager-Owned Readiness And Events

Readiness rules should live with the manager that owns the underlying state.

- `PackManager` owns whether a pack is currently loaded
- `CharacterManager` owns whether a character is currently loaded
- `CharacterManager` also owns character-build readiness checks such as whether class and subclass have been chosen
- `SettingsManager` may compose those manager-owned answers into a navigation/read-model view, but it should not redefine what those states mean by inspecting raw snapshots itself

The event bus should be the default cross-manager notification path when readiness changes.

Current direction:

- `PackManager` emits `pack:changed` whenever pack lifecycle state changes
- `CharacterManager` emits `character:changed` whenever canonical character state changes
- consumers that care about navigation or view availability should react to those events and then query the owning managers for current truth

This keeps the design decoupled:

- managers own their state semantics
- the event bus broadcasts that something changed
- app shell and view orchestration react without embedding pack/character business rules

Navigation gating therefore follows this rule:

- the shell consumes a manager-owned access/read model
- that read model is built from manager-owned readiness queries
- readiness changes are observed through event-bus notifications, not through duplicated direct state interpretation in unrelated layers

### Leveling Direction

Implemented direction:

- `Leveling` precedes `Class / Subclass` in the build workflow
- starting level is an early character choice, not just a downstream edit
- higher-level characters may unlock more than one class, so class-selection
  rules consume owner-backed leveling state

#### Leveling UI rule

The `Leveling` screen should follow the familiar character-sheet layout players already know.

That means:
- keep level input and tier presentation recognizable from the sheet
- use the old leveling implementation as a UI/layout reference
- preserve the player-facing mental model even if the new internal implementation is different

#### Pack-driven content vs app-driven behavior

The runtime pack's `advancement` data should drive the content shown in the `Leveling` screen, including:

- tiers
- level ranges
- fixed-benefit text
- choice captions
- choose counts
- advancement option lists
- option metadata such as `kind` and any bounded option-specific fields

However, the app should still own the interaction model, including:

- sheet-style layout behavior
- checkbox or pick-budget interactions
- exclusivity and dependency handling
- validation and recording of chosen advancements
- downstream workflows such as multiclass or subclass-upgrade consequences

The pack should drive leveling content. App code should drive leveling behavior.

#### First option-mapping direction

For the first implementation pass, advancement option kinds should be interpreted in three buckets:

1. immediate contribution options
2. workflow options
3. structural progression options

##### Immediate contribution options

These should create or remove persisted applied contributions directly when selected or unselected in `Leveling`.

Current direction:

- `hit-point-slot`
- `stress-slot`
- `evasion-bonus`
- `proficiency-increase`
- `damage-threshold-bonus`

These are the safest first options to express through the enhancement/contribution system.

Pack-authored `scalar-step` options use the existing ordered-catalog request
workflow when the selected box permanently advances a bounded scalar. The
Leveling view remains checkbox-only; it does not contain a class-specific die
editor. `LevelingManager` creates the source-qualified request, and the owning
enhancement workflow resolves it against the pack catalog for the exact target
profile.

Brawler Combo Die advancement is the primary-profile use of this existing
contract. Its current value is read from `class.combo_die_size` through Derived
Data and displayed as a labeled value alongside the owning class's feature
details, including the Sheet/PDF class-feature surface. The pack supplies no
feature-to-scalar binding, so do not infer association with a particular feature
from its name or text. The view and manager must not branch on the Brawler class
or Combo Strike feature id.

`CharacterSheetFeatureReadModel` exposes optional `classScalarValues` rows of
`CharacterSheetClassScalarReadModel`: `classId`, typed
`target: StaticCharacterScalarKey`, `catalogId`, `label`, and `valueLabel`.
`ICharacterSheetManager.getReadModel` remains the public read boundary. Its owner
reads primary-class scalar-step choices, uses the option label and declared
target/catalog, and formats the current primary-profile Derived value through
the owning class catalog. Deduplicate repeated tier choices by target/catalog in
pack order. Omit rows lacking a valid declared catalog/current-value label rather
than guessing a display. No new pack field or persisted state is needed.

The Class view renders matching class-id rows before its existing feature list;
the Sheet and PDF render the same formatted rows in the class-feature surface.
Views neither replay advancement nor format/interpret source mechanics.

`damage-threshold-bonus` differs slightly from the checkbox-driven options above:

- it is granted automatically for each new level as part of the level-up procedure
- `LevelingManager` should create or remove the matching contribution records as the authoritative level changes
- lowering level should remove any threshold contributions whose `appliedAtLevel` is above the new level

##### Workflow options

These should record authoritative advancement state in `character.advancement`, but require downstream follow-up before they are fully resolved.

Current direction:

- `trait-bonus`
- `experience-bonus`
- `domain-card`
- `subclass-upgrade`
- `level-update-and-domain-card`

For `domain-card` options, `LevelingManager` should create request records rather than cards directly. This applies both to explicit advancement choices and to any per-level card grants the rules require. `Domains / Cards` should remain the resolving surface.

Tier-achievement Experience gains should use that same workflow pattern:

- when level reaches `2`, `5`, or `8`, `LevelingManager` should create a `new-experience` request rather than writing the final Experience directly
- `ExperiencesManager` resolves that request by letting the user create one new
  persisted Experience entry at `+2`
- if level is later reduced below the granting level, the matching request and resolved Experience should be removed through the same source-linked rollback path

The advancement option that increases two existing Experiences should remain a workflow option as well:

- `LevelingManager` records the box selection
- `LevelingManager` creates an `experience-bonus` request through `DerivedDataManager`
- `ExperiencesManager` resolves that request by choosing two existing
  Experience entries
- resolving the request creates source-linked contributions against the two
  selected Experience modifier keys
- only the selected Experiences receive the bonus in their effective values
- unchecking the originating box removes the exact per-key contributions tied
  to that request source

For these:

- `Leveling` records the pick and any workflow request state
- later slices or follow-up UI complete the detailed resolution
- contributions are only created once there is enough structured information to do so correctly

##### Structural progression options

These change what later parts of the character are allowed to do rather than directly creating ordinary stat contributions.

Current direction:

- `multiclass`

For these:

- `Leveling` records entitlement state
- later views, especially `Class / Subclass`, resolve that entitlement into actual class selections

#### Class / Subclass direction

The `Class / Subclass` slice should be modeled as a persisted build-state editor, not as a derived-value surface.

Current direction:

- class choice lives in persisted character data
- subclass choice also lives in persisted character data
- primary and multiclass selections are not interchangeable peers
- the data model should explicitly distinguish primary class state from optional secondary multiclass state

Suggested first-pass persisted shape:

```json
{
  "build": {
    "classState": {
      "primary": {
        "classId": "guardian",
        "subclassId": "stalwart"
      },
      "secondary": {
        "classId": "ranger",
        "subclassId": "wayfinder",
        "enabled": true,
        "source": "multiclass"
      }
    }
  }
}
```

This direction is preferred over a generic `classes[]` list because:

- it matches the actual game model more closely
- it keeps primary vs multiclass rules explicit
- it gives later domain/card validation a stable place to distinguish primary and secondary class behavior
- it avoids pretending that multiclass is just a second equal class track

Partial selection is allowed while the player is still resolving choices.

That means:

- `primary.classId` may exist before `primary.subclassId`
- `secondary.classId` may exist before `secondary.subclassId`
- the view and manager should treat those as incomplete but valid in-progress persisted states

#### ClassManager boundary

The `ClassManager` should own class-domain mutations and validations, but not leveling entitlement rules.

Current direction:

- `LevelingManager` owns whether multiclass has been granted as an advancement outcome
- `IEnhancementManager`, implemented by `DerivedDataManager`, exposes the
  centralized request queue and active contribution ledger for cross-domain
  workflows
- `ClassManager` owns choosing and updating primary class, primary subclass, secondary class, and secondary subclass
- `CharacterManager` persists the resulting canonical `build.classState`

This keeps responsibilities split cleanly:

- `LevelingManager` decides when multiclass can be requested
- `ClassManager` uses `IEnhancementManager` to store the pending request and
  later the active contribution marker
- `ClassManager` resolves that workflow into actual class selections
- `Class / Subclass` view presents the workflow and collects player intent

Suggested first-pass `ClassManager` surface:

- queries
  - `getSnapshot()`
  - `isPrimaryClassComplete()`
  - `hasSecondarySlot()`
  - `getPendingMulticlassRequest()`
- commands
  - `setPrimaryClass(classId)`
  - `setPrimarySubclass(subclassId)`
  - `setSecondaryClass(classId)`
  - `setSecondarySubclass(subclassId)`
  - `beginMulticlassResolution(requestId)`
  - `resolveMulticlass(requestId)`
  - `clearSecondarySlot(reason)`

The design intent is:

- the view submits user intent through `ClassManager`
- `ClassManager` is the only class-domain writer for `build.classState`
- `ClassManager` uses the complete new-character reset whenever an existing
  primary or secondary class/subclass selection is replaced
- `ClassManager` owns when a pending multiclass request is mature enough to become a resolved active contribution

#### Class change reset rule

Class is the parent selection for each class slot.

Replacing an existing class/subclass selection is a destructive whole-character
reset. After confirmation, the command must use the same canonical initializer
used for a new character. The class associated with the user's new selection is
then applied as the fresh character's primary class; if the user selected its
subclass, that subclass is applied to the primary slot. The reset never
recreates or preserves a secondary slot. It must not retain or individually
clean prior traits, equipment, leveling, profiles, notes, or other character
data.

The reset and class application form one logical command so consumers observe
only the newly initialized state. `ClassManager` must request the reset through
the approved `CharacterManager`/factory boundary rather than constructing a
second default character shape.

Removing an active secondary slot because its multiclass entitlement is rolled
back uses the same complete-character reset and leaves the fresh character with
no secondary slot. The application does not perform a slot-scoped cross-owner
cleanup of an established secondary class.

A request-only secondary placeholder with no selected class or subclass is not
an established secondary slot. If that pending entitlement disappears, clear
the empty placeholder without resetting the character. Every destructive reset
caused by a user class/subclass replacement requires confirmation before the
command is submitted.

Initial class/subclass selection for a pending secondary slot is construction,
not replacement, and must never reset the character. `ClassManager` must make
the request-to-contribution transition logically atomic across synchronous
owner events and reentrant snapshot/completion reads. Consumers must not observe
an intermediate state in which the request is gone but the secondary slot has
not adopted the contribution identity. All existing primary build and runtime
state remains intact; only the secondary selection and its owner-resolved state
are added. This does not change the established-secondary replacement policy
above.

The runtime UI must support a primary Druid Beastform and a secondary
Ranger/Beastbound Companion at the same time. Beastform continues to project a
primary-profile runtime mode, while the Companion uses its exact attached
profile/module id. Their actions, resources, effects, navigation destinations,
save/import state, and unified PDF targets must remain isolated. The unified
PDF order is normal primary pages, active Beastform pages when present, then the
Companion page final.

#### Class-based navigation gating rule

The current navigation rule should remain aligned with the existing app behavior.

Current direction:

- views after `Class / Subclass` stay disabled until the primary class slot has both a class and a subclass selected
- secondary multiclass incompleteness does not become an additional global navigation gate
- once a multiclass slot is pending or active, missing secondary class,
  secondary subclass, or required secondary feature choices make only the
  `Class / Subclass` tab and matching secondary controls incomplete
- the primary class slot is the required progression gate for later character-building views

This means:

- primary class flow is mandatory progression state
- secondary multiclass flow is optional additive state
- `CharacterManager` readiness queries may continue to expose this as the canonical class-readiness rule for navigation consumers

#### Class and subclass timing rule

Current direction:

- class selection can be done at any time
- subclass selection can also be done at any time
- multiclass resolution can also be done at any time after the multiclass entitlement exists

However, the existing navigation rule still gives primary subclass practical urgency:

- if the primary subclass is not chosen, later views remain locked
- so subclass is not forced immediately by the class workflow itself
- but it is effectively required before the user can progress much further through the rest of the app

This preserves flexible editing while still keeping the broader character-building flow gated by completion of the primary class slot.

#### Multiclass workflow direction

Multiclass should follow the same request-resolution pattern as other cross-domain workflows.

Current direction:

1. the player checks the multiclass advancement in `Leveling`
2. `LevelingManager` submits a multiclass request to `DerivedDataManager`
3. the request means the character has earned but not yet resolved a multiclass slot
4. `ClassManager` handles that request in the `Class / Subclass` slice
5. once the player chooses the actual secondary class/subclass, `ClassManager` removes the request
6. `ClassManager` then creates a multiclass contribution that acts as the durable active marker
7. `ClassManager` writes the resolved secondary class selection into persisted character build data

The request and contribution serve different purposes:

- request = unresolved multiclass entitlement
- contribution = resolved active multiclass entitlement

The contribution should not duplicate the entire secondary class record. It exists to:

- serve as a stable active reference point for systems that need to know multiclass is in force
- provide a clean rollback anchor if the originating leveling selection is later removed

The actual chosen class/subclass stays in persisted `build.classState`.

For the first pass, multiclass should only become resolved once both the secondary class and the secondary subclass are selected.

That means:

- choosing the secondary class alone creates or updates in-progress secondary slot state
- the original multiclass request remains pending during that in-progress state
- choosing the secondary subclass completes the slot and allows `ClassManager` to resolve the request into an active multiclass contribution

#### Class / Subclass view workflow direction

The `Class / Subclass` view should follow one persistent-screen workflow rather than a wizard.

Current direction:

- the primary class section is always visible
- the primary subclass section becomes meaningful once a primary class is chosen
- if there is a pending multiclass request or active multiclass contribution, show a secondary class section in the same screen
- unresolved multiclass should appear as an in-progress secondary slot, not as a separate popup-only workflow

First-pass interaction flow:

1. user chooses a primary class
2. user chooses a primary subclass
3. if multiclass is later requested from `Leveling`, the secondary slot appears in the same view
4. user chooses a secondary class
5. user chooses a secondary subclass
6. `ClassManager` resolves the pending multiclass request into an active contribution

This keeps the class workflow aligned with the single-sheet mental model instead of fragmenting class state into separate unrelated flows.

#### Class / Subclass visual direction

Current direction:

- keep the overall screen compact and sheet-like rather than dashboard-like
- use one main card for the class screen rather than multiple oversized panels
- use a two-column layout with a compact selector rail on the left and details on the right
- keep the left column sticky so selection controls remain visible while reading details
- keep the right column as readable details content, not as a stack of heavily decorated nested cards

Expected first-pass layout:

- left column
  - primary class selector
  - primary subclass selector once relevant
  - persistent profile setup controls for active linked runtime profiles, such as Companion setup
  - secondary class selector when multiclass is pending or active
  - secondary subclass selector once relevant
- right column
  - primary class summary
  - primary subclass summary
  - read-only linked class references when useful
  - secondary class summary when relevant
  - secondary subclass summary when relevant

Visual character to preserve:

- compact spacing
- simple select controls
- thin divider lines between sections
- small-radius card styling
- readable text-first summaries
- no oversized buttons
- no wizard-like step flow
- no decorative panel nesting that wastes tablet space

The goal is for the screen to feel like a compact rules reference and character-sheet companion rather than a large settings form.

More concrete layout requirements:

- one main `Class & Subclass` card
- one `grid2`-style interior layout
- left column width around `320px`
- right column uses the remaining width
- sticky selector rail on the left
- plain labels and native-style selects stacked vertically
- subclass selector hidden or de-emphasized until its class context exists
- right side uses stacked text summaries separated by thin divider lines

Primary summary structure should follow this detail rhythm:

1. heading
2. short blurb
3. compact metadata row area
4. optional short starting/class note
5. divider
6. feature list

Subclass summary structure should follow the same compact rhythm:

1. heading
2. short blurb
3. `Foundation Feature` text when present in the pack
4. divider
5. upgrade feature list

The `Foundation Feature` text belongs in the right details panel with the selected subclass. It should not be rendered as an editor control, and it should not reintroduce starting equipment context into the class details.

For the new implementation, the multiclass extension should reuse that same rhythm rather than introducing a different visual language.

Recommended adaptation:

- keep the primary class/subclass pair as the first and most prominent section
- if secondary multiclass is relevant, render a second parallel pair below it
- do not create a separate modal or unrelated layout for secondary class state
- do not replace the compact summary blocks with large cards-inside-cards

Compact spacing should remain:

- modest card padding
- small heading gaps
- 10px to 16px structural spacing
- thin divider lines between blocks
- avoid large decorative whitespace intended for desktop dashboards

#### Multiclass lockout rule

Multiclass is a global once-per-character choice even though Tier 3 and Tier 4 both create conceptual multiclass opportunities.

Current direction:

- only one multiclass checkbox is rendered in the UI, and it remains on Tier 3
- Tier 3 and Tier 4 each add one conceptual multiclass opportunity when unlocked
- selected `subclass-upgrade` choices across Tier 3 and Tier 4 spend from that shared opportunity count
- if a multiclass request is pending or a multiclass contribution is active, the visible multiclass source must still stay enabled for rollback
- if the pending request or active contribution is removed, the visible multiclass option becomes available again when the shared opportunity count allows it

This should be enforced as shared advancement logic, not as ad hoc UI-only logic.

There is also a tier-aware exclusion rule driven by when multiclass was chosen:

- selecting `subclass-upgrade` reduces the shared multiclass opportunity count
- selecting multiclass at Tier 3 levels disables Tier 3 `subclass-upgrade`
- selecting multiclass at Tier 4 levels disables Tier 4 `subclass-upgrade`
- the selected source must remain enabled so it can be unchecked

Authority split:

- `DerivedDataManager` is the source of current multiclass request/contribution existence
- `LevelingManager` uses that shared state when deciding whether another multiclass box can be selected
- the `Leveling` view renders the disabled state it is given

#### Fixed-benefit handling direction

Tier fixed benefits should be recorded explicitly, but not every sentence needs to become a fully structured contribution on day one.

Current first-pass rule:

- record only the fixed-benefit data we deliberately choose to persist as durable progression state
- create contributions immediately only for fixed benefits whose mechanical effect is already clear and bounded enough to model safely
- leave text-only fixed benefits out of the active checkbox-selection ledger unless the app truly needs them

For the current pack data, the clearest first-pass example is:

- fixed `+1 Proficiency` benefits can become contributions
- fixed `+1` damage-threshold gains from level-up should become contributions

Other fixed-benefit text such as:

- clearing trait marks
- GM-generated experiences

should be recorded first as advancement history or workflow state unless and until the relevant owning slice is ready to resolve them cleanly.

Tier-achievement Experience grants are now clear enough to model more directly:

- level `2`, `5`, and `8` should each create one `new-experience` workflow request
- that request should remain tied to the granting level so rollback can remove the exact matching Experience later

#### Leveling state direction

The `Leveling` slice should write to an explicit `character.advancement` section rather than inferring all state from level plus derived calculations.

The first implementation should expect `character.advancement` to hold:

- `level`
- per-tier state
- per-option selection state
- advancement selection ledger
- multiclass entitlement state

This lets the UI stay close to the character-sheet model while still giving the app a stable durable structure for repeated picks, workflow-driven options, and future validation.

Important clarification for advancement selections:

- `advancement.history` should not be modeled as an append-only audit log
- for checkbox-driven advancement choices, it should act as an active selection ledger
- every selectable box needs its own stable unique `boxId`
- each ledger record maps one `boxId` to the contribution ids created from that selection
- unchecking a box removes the exact matching ledger record and removes the linked contributions

In other words:

- `boxId -> ledger/history record -> contribution ids`

That direct mapping is what makes repeatable options and removals safe.

Additional fixed-step level outcomes should also carry stable source identity:

- per-level threshold increases should use level-derived `sourceId`s
- tier-achievement Experience grants should use granting-level `sourceId`s
- these grants are level-owned and must be removable when the granting level is removed

#### Relationship to the enhancement/contribution system

Advancement choices that affect derived character values should flow through the enhancement/contribution system rather than mutating derived values ad hoc inside the `Leveling` screen.

Authority split:

- `Leveling` owns the authoritative advancement selection state
- the enhancement/contribution system expresses the resulting value changes
- if a user checks or unchecks advancement choices in `Leveling`, that screen is the authority that creates, updates, or cancels the corresponding advancement-driven derived-data requests
- `DerivedDataManager` owns the shared request queue and only creates contributions once a request is specific enough to resolve safely

These advancement-derived contributions are therefore not general runtime-removable effects. They are stable consequences of advancement state, removable only through changes made in the `Leveling` screen itself.

Additional rollback rule:

- if the character level is lowered, remove every leveling-originated request and contribution whose `appliedAtLevel` is greater than the new level
- this must work both for stepping down one level and for direct level jumps such as 4 to 2

That rollback rule applies equally to:

- threshold contributions granted by level-up
- pending `new-experience` requests from tier achievements
- pending or resolved `experience-bonus` results
- pending or resolved `domain-card` requests and owned-card records

#### Ranger Companion training

If the active class/subclass creates a companion profile, `Leveling` should render a companion training subsection that follows the same compact checkbox style as normal advancement options.

This subsection is Leveling-owned because the SRD grants companion training when the character levels up. It should not be edited in `Class / Subclass`, and `Class Runtime` should only display or use the resulting companion state during play.

Current first-pass behavior:

- show the section only when the active character has the Beastbound Ranger companion profile, or more generally when a pack-linked companion subsystem exposes companion training options
- use pack-provided companion level-up option records rather than hard-coded option ids
- calculate a companion training budget from earned companion training picks
- grant one companion training pick for each character level-up after the companion exists
- add one extra pick when the Beastbound specialization card `Expert Training` is active
- add two extra picks when the Beastbound mastery card `Advanced Training` is active
- show remaining companion training picks near the section header
- render each option with repeated checkboxes according to the sheet's maximum count
- create the appropriate profile-aware request or contribution for each checked box
- keep this subsection checkbox-only; it must not render Experience selectors,
  Vicious target selectors, or any other downstream resolution control
- unchecking a box removes the exact linked request or contribution through the same `boxId -> ledger record -> contribution/request ids` pattern used by normal Leveling options
- lowering level or removing the Beastbound subclass removes companion training selections above the new allowance
- `Light in the Dark` creates a persistent add-1 `resource.max_hope`
  contribution for the primary character through that same selection and
  rollback path; it does not modify the companion profile or a separate Hope
  field

The Ranger Companion sheet shows these first-pass maximum checkbox counts:

- `Intelligent`: 3
- `Light in the Dark`: 1
- `Creature Comfort`: 1
- `Armored`: 1
- `Vicious`: 3
- `Resilient`: 3
- `Bonded`: 1
- `Aware`: 3

If future packs expose different companion training options, the UI should prefer explicit `maxSelections` from the pack. If `maxSelections` is missing, default to one checkbox rather than guessing.

The Experiences view uses one editor and one `IExperiencesManager` contract for
all profiles. The profile selector uses owner-provided labels, appears only
when multiple Experience-owning profiles exist, and indicates unresolved work
per profile. Records, capacity, validation, pending requests, and effective
modifiers are filtered by the exact selected profile. Primary and Companion
Experiences must not receive separate form implementations.

The selector composes its entries from the existing primary-profile and
attached-runtime-profile reads. Exact `profileId` is the only Experience data
distinction. The view must not require a new Experience-specific profile
descriptor, maintain its own profile registry, or infer identity from a label.

Initial Companion Experiences and future Companion Experience grants are
resolved here at +2. `Intelligent` Experience-bonus requests are also resolved
here against an exact Experience in the selected Companion profile. Experience
work controls only the Experiences tab's amber state; it must not keep the
Class tab amber or require Class-view cross-tab completion logic.

The Experiences tab is amber whenever any eligible profile has an incomplete
starting requirement or pending Experience request, not only when the currently
selected profile does. Each profile-selector option shows its own required and
pending counts when either is nonzero.
Creating, resolving, canceling, rolling back, or source-removing a request must
recompute both indicators immediately.

Starting requirements and pending requests are distinct UI facts. A selector
option may show both, but it must label the incomplete starting count as
`required` and reserve `pending` for persisted request records. Adding a primary
starting Experience decreases only the primary required count; it must not
increase the Companion required or pending count.

Leveling amber remains independent. It reflects only unresolved Leveling-local
selection count. Checking the last required training box clears Leveling amber
even when that choice creates a downstream request; the associated view then
owns the pending indicator. For `Intelligent`, that means Experiences amber can
turn on in the same command cycle that Leveling amber turns off.

### Manager Layer

Use a manager-oriented application layer between views and raw state.

"Manager" or "work manager" is acceptable terminology here. The important point is responsibility, not whether a given codebase would call something a model, controller, service, or store helper.

Recommended structure:
- foundational managers for broad app concerns, especially `PackManager` and `CharacterManager`
- domain or slice managers for focused areas such as Leveling, Class, Ancestry/Community, Traits, Equipment, Domains/Cards, and Conditions/Effects
- shared selectors/derivers where multiple managers or views need the same computed read model

Concrete manager hierarchy:

- every concrete application manager derives from `BaseManager` so shared
  lifecycle and safe-default capabilities have one implementation point
- managers that own one replaceable character-document slice derive from
  `CharacterSliceManager`
- a manager may stay directly on `BaseManager` when it orchestrates several
  owners, owns no character slice, or needs commit behavior that cannot be
  represented by the single-slice abstraction
- inheritance is an implementation reuse mechanism; consumers still receive
  named public interfaces and must not depend on concrete base classes
- do not add a new coordinator when a safe default on `BaseManager` plus child
  overrides expresses the behavior

Managers should own the operational logic for their slice, including:
- orchestration of multi-step updates
- validation and invariant checks
- derivation and recomputation triggers
- filtering and eligibility decisions
- command handling for user actions that affect that slice
- emitting or responding to cross-domain events when coordination is needed

Views should delegate to managers rather than embedding rule logic directly.

This does **not** imply one giant god-object manager. `CharacterManager` should coordinate whole-character concerns and persistence boundaries, but slice-specific rules should remain with the slice manager that owns that domain. For example, card eligibility belongs with the Domains/Cards domain, trait validation belongs with Traits, and equipment restrictions belong with Equipment.

This preserves the earlier architectural rule: ownership stays with the domain or slice that governs the data, even when other views or higher-level managers depend on the result.

### Cross-View Coordination

When one view needs another domain's state to change, it should not directly mutate that state.

Instead, cross-view coordination should go through an internal event bus.

That means:
- the non-owning view sends a command or request through its manager, rather than mutating another slice directly
- the owning manager or domain receives that message and decides how to handle it
- the owning manager runs its own validation, derivation, and rule checks before applying any change
- any resulting updates are then reflected back through normal state flow and shared derived values

This keeps rules attached to the data they govern. It also avoids scattered mutation logic where multiple views silently edit the same slice in different ways.

The event bus is an architectural boundary, not a library requirement. The implementation can vary, but the rule should remain the same: request across domains, validate within the owning domain, and keep direct mutation local to the owner.

### Traits Direction

Current design direction:

- keep the `Traits` screen compact and table-driven
- use a simple left/right layout:
  - trait table on the left
  - selected-trait details on the right
- preserve a text-first, sheet-like presentation rather than a dashboard or card-grid layout

#### Base trait rule

The `Traits` view owns base trait assignment.

For the first pass:

- the player manually assigns base trait values in the `Traits` view
- base values should be edited directly in the table
- class suggestions remain optional guidance, not required workflow
- after a primary class replacement, the entire character has already been
  reinitialized; the Traits view therefore begins with the newly applied
  class's suggestions and no previous assignment
- `Apply class suggestions` may exist as a convenience action, but the player must still be free to edit values directly
- when used, `Apply class suggestions` should explicitly overwrite the current base trait values

Validation rule:

- the legal starting spread must be enforced as a validation rule
- the view should not hard-lock table inputs while the player is editing
- if the current base spread is invalid, show clear inline feedback that the spread is in error
- the player should be allowed to continue editing until the spread returns to a valid state

#### Trait display model

The table should distinguish between:

- `Base`
  - manually assigned starting trait value
- `Leveling`
  - trait increases that come from leveling/advancement choices
- `External`
  - any other non-leveling modifiers or contributions
- `Total`
  - the effective value the player uses

This keeps the player-facing model clear:

- base assignment belongs to the `Traits` slice
- advancement bonuses still come from `Leveling`
- effective visible totals come from derived data

#### Trait-bonus request resolution

The `Traits` view also owns resolution of pending leveling-driven `trait-bonus` requests.

That means the screen is not only a base-assignment screen. It is also the place where the player chooses which traits receive requested +1 increases from advancement.

Direction:

- pending `trait-bonus` requests should be resolved one at a time
- the active pending request should appear in a compact top-of-view area
- the player should choose exactly two eligible traits for that request
- once resolved, the request becomes concrete derived trait contributions
- request resolution should use an explicit `Apply` action rather than auto-applying on the second pick

Lockout behavior:

- resolving one request may affect eligibility for the next request
- the `Traits` view should therefore process multiple pending requests sequentially rather than trying to resolve them all at once
- lockout behavior for trait eligibility should follow the established old-screen behavior
- this request-resolution area should remain clearly separated from ordinary base trait editing

#### Traits UI shape

The first real `Traits` view should follow this rhythm:

- top panel:
  - active pending trait-bonus request area
  - request count or progress when more than one request is pending
  - controls for choosing the two eligible traits for the current request
- left panel:
  - compact trait table
  - optional validation/status line
  - optional `Apply class suggestions` convenience action
- right panel:
  - selected trait name
  - short pack-authored help text
  - compact detail/copy block

#### Trait Info Control

Each trait row should also include the shared blue `i` info control for quick inspection of the final value breakdown.

Direction:

- clicking or tapping the info control should open the shared in-app info panel/dialog
- the panel should summarize how that trait's final value is calculated
- it should show:
  - `Base`
  - `Leveling`
  - `External`
  - `Total`
- when possible, the panel should also identify the concrete source of each non-base contribution

Examples:

- a leveling-derived trait increase should identify the leveling request or resolved contribution behind it
- an equipment-derived bonus should identify the equipment item contributing the modifier

This info panel is an explanation surface, not a separate editing flow.

The screen should stay compact, easy to scan, and tablet-friendly.

#### Manager boundary

This slice should have a dedicated `TraitsManager`.

First-pass responsibility:

- own base trait assignment behavior
- own base spread validation
- own class-suggestion application behavior
- own pending `trait-bonus` request resolution
- expose the final-value breakdown data needed by the shared trait info control

### Missing-Prerequisite Behavior

When a view depends on earlier choices, use warnings instead of blocking.

Examples:
- Class / Subclass can open before a class is chosen and show a "No class selected" warning.
- Domains / Cards can open before domains are known and explain that domain choices come from class or later selections.
- Summary / Sheet can open early and show partial data plus unresolved warnings.
- Leveling can open without a loaded character and explain what is required to advance.

Warnings should be local to the view, visible near the empty area, and written as guidance rather than hard errors.

### Build Completion Indicators

Build completion is compact visual guidance, not a checklist, wizard, or new
navigation gate.

- `BaseManager` provides the default empty missing-requirement property and the
  derived `hasMissingInformation` behavior in the [data model](#data-model).
- Relevant child managers override the property using their owned domain rules.
- The common capability is exposed through a shared public manager interface;
  navigation uses an interface-backed build-view-to-manager association from
  the composition root and never inspects concrete manager subclasses.
- Do not add a completion coordinator or recreate domain validation in
  navigation or views.
- An incomplete build view is indicated by an amber outline around its existing
  tab button.
- When that tab is active, its normal active-tab style remains visible and an
  amber inset outline preserves the incomplete indication.
- Inside the view, the specific incomplete control or section receives the same
  amber outline. The view may map owner-reported requirement ids to its existing
  elements but must not decide whether a requirement is complete.
- A requirement may outline only the tab where its resolving control or section
  is presented. Do not keep one tab incomplete for work actionable only in
  another tab. Multiple providers may map to one view only when all mapped
  requirements are actionable within that same view.
- Completion status updates immediately through the existing owner/event
  refresh path when relevant data changes.
- Do not add visible badges, counts, labels, checklist text, progress strips,
  tooltips, icons, or explanatory messages for completion.
- Do not depend on hover. The treatment must remain apparent on touch devices.
- Use hidden accessibility metadata so assistive technology can identify an
  incomplete tab or control without adding visible copy.
- Optional information never produces an amber completion outline.
- Multiclass itself is optional until selected. Once a canonical multiclass
  request or secondary slot exists, its secondary class, subclass, and required
  feature choices receive Class / Subclass amber guidance until complete; they
  never disable other build tabs.
- The Leveling advancement-selection outline clears when its displayed
  remaining count reaches zero. A Leveling-local companion choice may keep the
  Leveling tab incomplete, but advancement-created Trait, Experience, and
  Domain Card requests affect only their owning destination views.
- Equipment build completion ends when required starting-item choices are
  applied. Buying additional equipment and selecting the active Runtime
  weapon/armor loadout remain optional and do not keep the Build Equipment tab
  incomplete.
- Views without required build information remain visually unchanged.
- Completion indicators do not appear on Runtime tabs and do not restore the
  rejected runtime `Missing: ...` message.

### Warning and Error Presentation

View-local warnings and errors are the primary presentation model for issues that belong to a specific screen or data slice.

That means the main explanation should appear in the view where the problem is discovered, near the blocked, incomplete, or invalid content, with enough context for the user to understand what is wrong and what they can do next.

If a future issue genuinely affects multiple screens, the app may later introduce a temporary cross-app banner or other lightweight global treatment.

However, the current direction should **not** assume a permanent bottom status bar as standard UI chrome. In practice, always-present global status surfaces tend to duplicate local messaging, consume space, and drift toward developer-facing information rather than user help.

Default rule:
- explain issues locally, near the affected content
- use global messaging only when a real user-facing cross-screen need appears
- prefer temporary, situation-specific global messaging over a permanently reserved bar

Local context remains the primary place where warnings and errors are explained in detail.

### Current Settings Action Direction

For the current first working Settings slice:

- `New Character` is the primary creation action
- a separate reset/replace action is not currently assumed
- `New Character` should only enable when the entered character name is valid and an active pack is loaded
- creating a new character should create a fresh canonical character document, immediately make it current, and persist it to local storage
- the new character document should prefill pack metadata from the active pack where that metadata belongs in the character schema
- imported or newly created character data should then behave like the active pack: it remains the active local working data and restores automatically across app launches until replaced
- `Import Character JSON` should not require an active pack; users must be able to recover and inspect saved characters even before loading matching rules data
- `Export Current Character JSON` should not require an active pack; export is a save/interchange action on the current working character
- when the current character's stored pack metadata does not match the active pack, the app should surface a local compatibility warning rather than blocking access outright
- pack mismatch is therefore a warning-and-recovery concern first, and only later a potential restriction on pack-dependent editing flows
- the persisted character document should include anything that currently affects the character, including durable build state, advancement consequences, active conditions, and temporary runtime effects

#### PDF Export Direction

`Export Character Sheet PDF` is the single Settings-owned PDF action. It always
exports the normal primary character first, even when an alternate form is
active. When the owners expose an active-form print model, the same export
appends that Beastform sheet without replacing or mutating the normal pages.
When an owner-resolved printable attached profile exists, the same export also
appends its page. Settings exposes no separate Beastform or Companion export
action. Runtime-page detection uses owner capabilities, not class, subclass,
feature, or known-id dispatch.

Current export target:

- The original first two pages of `Export Character Sheet PDF` come from the
  normal primary Summary/Sheet print target with the active runtime-mode source
  excluded, never from the transformed Sheet projection.
- When an approved active-form print model exists, append its Beastform sheet
  after the normal primary pages. Preserve the owner-backed active-form content
  rules below; do not expose a second export command or button.
- When a printable Companion profile exists, append exactly one Companion page
  after all normal and active-form pages produced by the unified export. Do not insert
  it between, replace, or otherwise change those existing pages. The appended
  page contains the approved header, Stress, Experiences, Companion Features,
  Active Weapon, actionable rules, portrait, and description. It excludes tabs,
  controls, details icons, and editing UI. When no printable attached profile
  exists, the export remains unchanged.
- Screen presentation always shows complete rules and content. On the appended
  Companion PDF page, actionable rules must remain complete. If the page still
  cannot fit after tightening layout density and reducing the portrait, only
  the player-authored Companion description may be truncated with an ellipsis.
  Repeated training selections should be consolidated as `x2`, `x3`, and so on
  rather than repeated as duplicate rows.
- The export must not include the runtime tab bar, inactive runtime tabs, app
  navigation, Settings controls, or the export button itself.
- The first implementation may use the browser print flow rather than a fully
  managed PDF library.
- This should be treated as a preview/export spike so layout issues are visible
  before more Sheet layout decisions are locked in.
- The screen Sheet layout should be compacted before adding heavy PDF-only
  formatting. The print/PDF output should stay close to the actual runtime Sheet
  whenever possible instead of becoming a separate design too early.
- Active Loadout cards may be appended after the existing Sheet and Feature
  Reference pages, followed by Character Info. The original two pages must
  remain unchanged.

Appended active alternate-form target:

- use the same resolved form name as the transformed Sheet title and show the
  optional appearance/description; do not substitute or mutate the character's
  canonical name
- show the saved form's optional portrait on its appended page and keep the
  character portrait in the normal character pages
- include the same concise Beastform reminders and optional player notes shown
  by the active Sheet, without interactive controls or duplicated full feature
  prose
- use the primary character's effective traits, Evasion, thresholds, and other
  values with the active Beastform source batch included
- use the same primary HP, Stress, Hope, Armor Score, and Armor Slot owners as
  the transformed Main Sheet
- omit primary weapons, equipped armor identity/details, inventory, domain-card
  spell actions, normal Character Info appendices, and Loadout-card pages
- print shared resource tracks as blank markable boxes, consistent with the
  normal Character Sheet PDF
- omit active-form buttons, dialog controls, details icons, navigation, and
  other interactive chrome
- consume an owner-backed export/read model rather than scraping the visible
  DOM or defining a PDF-only persisted shape

Exporting inactive saved forms is deferred. If added later, it should use the
same unified, read-only custom-form projection without activating the form or
adding another Settings export action.

Print/export layout rules:

- Screen layout may use scrollable lists and fixed-height sections.
- Print layout must define separate `@media print` rules.
- For print, scroll containers should not silently clip content. They should
  either expand to show all rows or intentionally render a compact summary such
  as visible rows plus a remaining-count indicator.
- `Export Character Sheet PDF` may intentionally produce two pages:
  - page 1 is the playable character sheet
  - page 2 is feature reference text
- When active Loadout cards exist, Cards starts on page 3 and may continue onto
  later pages. Character Info begins after the final Cards page.
- When the Loadout is empty, omit the Cards page and begin Character Info on
  page 3.
- Page 1 should not spill accidentally. It should contain the playable sheet:
  identity, defenses, traits, resources, gold, experiences, active equipment,
  full current inventory, and compact feature names/summaries if useful.
- Full Class Feature and Heritage Feature text should move to the intentional
  page 2 reference area when it would otherwise force page 1 overflow.
- Runtime resource controls that are normally changed during play should print
  as blank markable boxes rather than current digital values. This includes HP,
  Stress, Armor Slots, and Hope. The printed copy is meant to be filled in by
  hand during play.
- Other values and controls should print their actual current values in
  read-only form, without interactive controls.
- A later `Full Character PDF` or Equipment/Inventory export may print more
  detailed equipment tables across multiple pages, but the Character Sheet PDF
  should show the full current inventory list on page 1 for now.
- Rows should avoid awkward page breaks where possible.
- PDF/print styling must not introduce persisted character fields or a separate
  export data model. It should read the same canonical character state and
  owner-backed read models used by the runtime views.
- Visual print/layout refinements should be accepted through manual PDF review.
  Do not add or keep unit tests for subjective spacing, exact CSS dimensions,
  visual compression, colors, or minor layout polish. Automated tests should
  cover behavior and contracts such as export availability, target isolation,
  owner wiring, and absence of tabs/navigation in the printable target.

Future export targets may include:
- `Equipment / Inventory PDF` for complete gear and inventory tables across
  pages.

### Compiler source-list workflow

In Settings, **Import rules**, **Export App Help**, and **Export SRD help**
sit together at the bottom of the permanent **Get started** panel. The panel
explains rules import and the two help exports. When no rules pack is loaded,
an amber outline marks **Import rules** and **Character Selection** disables
its name field and actions.

**Import rules** opens the saved list of web sources. The table
shows a selection control, source URL, and import status for each source.
**Add**, **Edit**, and **Remove** manage the list. **Import sources** detects
source formats automatically and validates the documents together. The
application independently verifies and activates a successful result. A failed
import leaves the previous usable rules active.

**Cancel** dismisses the import window before or during import and returns the
player to Settings with the previous usable rules still active. The window
also closes after successful activation. Settings provides manual-close
guidance if the browser keeps the window open.

A validated handoff determines application mode. Direct launch offers developer
inspection and **Download test snapshot**. The application hides those tools.
**Export App Help** always exports the bundled `DH_APP_HELP.md`.
**Export SRD help** exports `DH_SRD_HELP.md` when SRD Markdown is available
in memory. Additional SRDs use numbered suffixes starting at
`DH_SRD_HELP_2.md`. Reload restores the verified rules and clears the
in-memory SRD Markdown. Settings then shows “Reimport rules to export SRD help.”
See the [source-list and compiled-cache design](pack-compiler-architecture.md#web-source-list-and-format-detection).

### Help and AI Tutor Direction

#### Version 1 application help

Ship a maintained Markdown guide that helps players use the character manager
and gives their AI agent enough context to guide them through a task. The app
guide covers workflows and interface behavior. The exported SRD supplies the
game rules. A player can give both files to the same agent.

##### Guide content

Start with a reference organized by view. For each view, explain its purpose,
how to open it, and what each user-facing control does. Include controls in
subviews, dialogs, and conditional states. Use the visible label or describe
how to identify an unlabeled control. Explain when each control appears or is
enabled, what it changes, and how the player can tell it worked. Document
shared controls once and link to that explanation from the views that use them.
Identify controls by their purpose and label so instructions survive layout
changes.

Follow the reference with workflows organized around player goals. Link to
the relevant reference entries and show how the controls work together across
views.

- Get started by importing rules, creating a character, or opening character JSON.
- Build a character by choosing class and subclass, making build selections,
  adding starting equipment, and checking what remains incomplete.
- Play from the sheet by tracking resources, using class features, and saving
  and activating a Beastform.
- Save and share by backing up character JSON, exporting a character sheet
  PDF, and understanding what the browser retains.
- Recover from common problems such as disabled controls and failed rules imports.

Each workflow gives the starting screen, prerequisites, exact visible control
labels, ordered actions, expected results, and recovery steps. Call out choices
the player makes and actions that replace data or spend resources.

##### Guided walkthroughs

An agent should establish the player's goal and current screen, give the next
action or short group of actions, and check the expected result before moving
on. If the screen differs, ask what the player sees or inspect the page when
browser access is available. Pause at meaningful player decisions. With browser
access and the player's authorization, an agent may operate controls and verify
the results. The Markdown guide supplies the workflow and observable checks.

For example, a Beastform portrait walkthrough starts on **Summary / Sheet**.
It directs the player to **Beast Form**, then to a template or saved form and
**Add Portrait**. It checks for the preview and explains that **Save** stores a
new form for later, while **Save & Transform** also activates it and pays the
displayed cost. The active form portrait appears in **Form Details** and on the
appended Beastform PDF page.

##### Authoring and release

Review the design documents for intent and trace the workflows through the
current code and tests. Verify the main procedures in the running app, including
labels, availability, results, and recovery. Where the design and the shipped
interface differ, describe the behavior players can verify in the shipped version.
Review affected guide sections alongside changes to the UI or workflows.

Keep one maintained application guide in the repository and bundle it with the
matching app release. In Settings, show **Export App Help** and **Export SRD
help** side by side at the bottom of **Get started**. The app guide is always available as
`DH_APP_HELP.md`. The SRD button is enabled when imported SRD Markdown is
available in memory and exports `DH_SRD_HELP.md`. Additional files use
numbered suffixes starting with `DH_SRD_HELP_2.md`. With a cached pack and no
SRD Markdown, show “Reimport rules to export SRD help.”

Keep **Get started** visible in its own Settings panel. Direct players to
**Import rules**, then **Import sources**, then **Character Selection** to
create a character or open a backup. Explain where to find the exported files
and how an AI assistant can use app help for step-by-step guidance and rules
help to explain the game rules. Place **Import rules** with the help export
buttons at the bottom of the panel so players can edit sources and reimport.

Place **Display** below **Character Selection**. Default **Show details
icons** to off and honor the choice saved in the browser.
The same app guide can later supply an in-app Help view.

#### Planned in-app Help and AI Tutor

Help is optional application data, not application code. The single-file HTML
application remains self-contained, while versioned pack and Help data may be
loaded from a configured website such as published release assets or GitHub
Pages. Help must never block character creation, editing, play, import/export,
or any other application workflow.

#### Help sources and generated document

One generated Markdown document is the authoritative consumer artifact for
both the in-application Help page and external AI tutoring. The release
filename should be stable and neutral, such as `character-manager-help.md`. It
is rebuilt in full; it is not the hand-authored source and it is not
incrementally patched.

The Help build has three authoritative inputs:

1. the shared normalized SRD Markdown produced by the same extraction/normalization
   layer used by the application compiler and developer AI authoring;
2. product-team-authored curated Help topic definitions containing the concise
   rule explanations and application workflows that cannot be inferred from
   SRD prose; and
3. shared semantic application references for the views and actions mentioned
   by those workflows.

Application guidance will be generated as a separate file during the Help
feature and combined with the SRD rules document when assembling Help/AI tutor
output. The application-compilation work establishes the shared SRD Markdown;
it does not generate application guidance or implement Help assembly. Exact Help
authoring/assembly contracts are resolved when that paused feature resumes.

The October 28, 2026 follow-up retains normalized SRD Markdown in
memory after compilation, transfers it with the accepted model, and exposes
Export AI help Files in Settings. Implementation, automated gates and actual HTTP
download verification pass; the user confirmed successful saved-file download on
October 29, completing follow-up acceptance.
This downloads the
full extracted SRD source for external LLM use, not the future condensed combined
Help guide. The reference survives compiler closure but not refresh/closure of
the main application; persistent storage and integrated LLM access are deferred.
See the [in-memory reference decision](pack-compiler-architecture.md#planned-in-memory-srd-reference-and-download)
for lifecycle, cached-pack behavior and the required ownership/handoff design gate.

The product-development team owns the initial creation and review of the
complete curated Help knowledge. The user reviews product accuracy and
usability at phase checkpoints; the user is not responsible for authoring the
content. Curated knowledge is produced as an initial content-development phase
and then maintained only when supported rules or application workflows change.
It must live in data/content files, never as topic-specific prose or conditionals
inside compiler code.

The existing SRD extraction must be shared rather than reimplemented. After it
creates the normalized Markdown, independent deterministic targets build
the pack and Help document. The Help target combines current SRD facts and
source traceability with curated rule explanations and application workflow
knowledge. It resolves pack references against the newly built pack and
application references against the shared application registry. A missing or
incompatible SRD, pack, topic, view, or action reference fails the build.

The Help compiler always assembles metadata, contents, both major sections,
topics, and links into a new complete document and replaces the previous output
only after validation succeeds. It does not manage diffs or silently retain
content from an older build. Compiler logic remains generic: it understands the
Help schema and references, not named Daggerheart rules, classes, features, or
application workflows.

If the application already has an appropriate centralized view/action registry,
the Help build must reuse it. Otherwise, introduce one language-neutral manifest
as the single source for the semantic identifiers and labels consumed by both
the application build and Help compiler. Do not create a Help-only duplicate of
application labels. Pack references use canonical pack identifiers, and SRD
references use the shared Markdown provenance and accepted driver identity rules.

The generated document has two complementary purposes and two major sections:

Its neutral title is `Rules Reference and Character Manager Guide`. The
introduction identifies it as an independent `Daggerheart™ Compatible` guide,
subject to the validated attribution requirements below.

1. **Rules Reference** is a condensed Daggerheart SRD reference organized by
   rule domain. It explains what a rule means, when it is available, its
   prerequisites, consequences and limits, and the choices assigned to the
   player or GM. It must remain useful without the application.
2. **Using the Character Manager** is organized around user goals and
   workflows. Each topic gives a short rule recap, links to the complete Rules
   Reference topic, identifies the relevant application view and controls,
   provides the exact steps, distinguishes automated behavior from
   player/GM-managed behavior, and describes completion indicators and
   troubleshooting.

The Help view should expose `Rules Reference` and `Using the App` as separate
entry points while loading both from the same document. A capable AI receives
the complete document and may combine the rules explanation with the
application workflow when answering a question.

Full rules explanations must not be duplicated throughout the workflow guide.
Define each rule once in the Rules Reference, give its workflow topic only the
short context needed to follow the steps, and connect them with stable ids such
as `rule-multiclassing` and `workflow-multiclassing`.

Together, the two sections contain:

- distilled SRD knowledge needed to understand the supported character rules
- how the application represents those rules
- exact application workflows and control locations
- behavior the application automates
- behavior deliberately left to the player or GM
- supported limitations, troubleshooting, and related topics

The generated document must be self-contained enough that a user can upload it
by itself to a capable AI and ask how to accomplish supported tasks. It must
not assume the AI can inspect the running application, current character, or
rules pack.
It summarizes and connects SRD knowledge rather than copying an entire source
document or relying on unresolved links to supply essential context.

Use stable explicit topic ids. Rules Reference topics consistently contain the
rule meaning, availability and prerequisites, consequences and limits, player
or GM choices, and SRD traceability. Application workflow topics consistently
contain the short rule recap, link to the full rule topic, application location,
steps, automated behavior, player-managed behavior, completion indicators,
troubleshooting, and related topics. Front matter carries at least the Help
schema/version, compatible application version, rules-pack id, and compatible
rules-pack version. Missing or incompatible metadata makes the document
unavailable rather than partially rendering possibly incorrect guidance.

#### Licensing and attribution

Implementation and release must follow `docs/licensing-compliance.md`. Help may
explain Daggerheart rules in body text using the approved compatibility and
attribution presentation, but uses neutral document and major-section titles.
It must not imply endorsement or reproduce prohibited rulebook content,
artwork, trade dress, maps, or restricted Campaign Frame material.

The Help compiler generates a standalone legal/attribution topic from validated
metadata. The raw Markdown and rendered view both include the exact SRD/version,
copyright notice, Darrington Press attribution, official SRD and DPCGL links,
modification disclosure, non-endorsement statement, and license review/version
information. Missing legal metadata fails the build.

#### Runtime loading and rendering

The application loads the Markdown only when the user opens Help. Production
loads it from the compatible versioned URL selected by the content source;
development may use a local server URL or explicit local-file override. The
application does not require an adjacent local file and does not use `file://`
fetching as a production workflow.

The Help view renders Markdown at runtime through one bundled, well-defined
renderer. Raw HTML and executable content are disabled or sanitized, links are
validated, and stable topic ids drive the table of contents, internal links,
and AI references. Only the selected topic should be attached to the visible
DOM so a large guide does not create one oversized page. Search and navigation
indexes are transient and derived from the loaded document.

The loader enforces an explicit maximum download size and validates metadata
before rendering. An unavailable, invalid, incompatible, or oversized document
produces a concise Help-only error with retry and development import options;
it does not affect the rest of the application.

#### Storage and lifetime

Help is online, on-demand reference content because it is used primarily while
a player is learning the application. The application must not persist the raw
Markdown, rendered HTML, or search index in local storage, IndexedDB, Cache
Storage, character data, or pack data. It should request nonpersistent network
delivery where supported, retain only the current session/view state, remove
its own references when Help is closed, and fetch again when later needed.
Normal browser/network behavior is not an application-owned offline guarantee.

Offline Help is not required for the first implementation. If a later product
decision adds it, it must be an explicit opt-in action that displays the stored
size and provides removal controls; it must not silently compete with packs and
characters for device storage.

#### AI tutor workflow

The initial application does not embed an AI provider, API credential, local
model, or backend proxy. It exposes the exact validated raw Markdown for
download so the user can upload it to an AI of their choice. The rendered Help
page and downloaded tutor document must come from the same loaded bytes; there
is no separately maintained AI prompt or second Help source.

Application behavior changes that affect a documented workflow must update the
corresponding Help topic. Rules-pack or Help releases must preserve compatible
version metadata so an AI tutor is not trained on guidance that contradicts the
running application.

### Long-List UI Rule

Many screens will expose long collections. Default to a master-detail layout.

Use:
- a compact, scrollable list for browsing and filtering
- abbreviated row content in the list
- a nearby detail pane for full text and metadata
- shared info controls only for focused secondary details, not as the default way to read everything

This keeps navigation fast while still making long rules text accessible.

### Derived-Value Inspection Rule

Whenever the UI shows a calculated or derived value, the user should be able to inspect how that value was produced.

Prefer nearby inspection patterns, such as a detail pane, inline expansion, or the shared blue `i` info control, rather than forcing navigation to a separate screen.

Do not rely on hover-only `title` tooltips for required derived-value breakdowns.

The breakdown should be human-readable and identify the main contributing sources, for example base value, level-based adjustments, equipment modifiers, temporary effects, or other rule-driven changes.

This should be treated as a provenance feature, not just a display convenience. Effective values should be explainable as a structured list of contributions, with enough information to show:
- the amount or effect of each contribution
- the source of that contribution
- why it currently applies
- any relevant duration or condition for temporary effects

This rule applies anywhere derived numbers appear, including both editing views and the summary sheet.

### Runtime Derived Data

Use a centralized runtime-only `DerivedDataManager` to interpret the current character state and pack state into effective character data.

`DerivedDataManager` should be responsible for:
- managing the active contribution/effect ledger for the current character
- managing the centralized queue of pending derived-data requests
- indexing/querying active contributions by affected value, source, type, duration, or other useful dimensions
- indexing/querying pending requests by domain, target type, source, or resolution status
- answering questions such as "what currently affects Strength?"
- computing effective or derived values from base character state plus active contributions
- exposing generic profile-scoped effective-value and breakdown queries by
  canonical scalar key, while base-value reads remain on `ICharacterManager`
- applying each contribution to its exact resolved `profileId`; template scopes
  such as primary, profile kind, all profiles, and `sourceProfile` are resolved
  before applied contribution creation; Beastform scalar contributions target
  the primary profile because it is a character mode, not a profile
- providing an owner-calculated scalar value/breakdown that excludes one exact
  enhancement source when normal-character export must omit an
  active runtime-mode batch
- supplying structured contribution breakdowns for derived-value inspection
- serving runtime-ready values to summary or play-focused views
- handling lifecycle cleanup for temporary effects when events such as short rest, long rest, unequip, or condition removal occur
- emitting change events when the active runtime interpretation changes

This does **not** make `DerivedDataManager` the owner of all game rules.

Domain managers should still decide when a request, contribution, or effect should exist, change, or be removed. `DerivedDataManager` is the centralized request/ledger/derivation surface, not the source of rule authority for every domain.

Canonical ownership should remain split clearly:
- character state is canonical for persistent build facts and ordinary saved selections
- pending derived-data request records are canonical persisted character data while they remain unresolved
- active contributions are canonical persisted character data
- derived values are runtime-only computed results
- derived breakdowns may include both state-derived contributions and ledger-based contributions

This preserves provenance while avoiding a god-object manager. It also gives the rest of the app a consistent way to enumerate active contributions, explain effective values, and react when temporary effects expire or are cleared.

Every derived scalar shown by the application must come from this generic read
surface. Adding a new static scalar means adding one entry to the shared
definition file and its raw/base initialization; generated smart-enum output
and normal consumers should not need a new calculation branch. Current play
counters remain ordinary owner-controlled state and are not folded into the
scalar modifier map.

Activated pack templates may request an activation-time scalar lookup such as
`{combat.proficiency}`. The owning runtime workflow resolves every lookup from
one pre-activation derived snapshot and creates a fixed contribution. The
application does not continuously recalculate that amount while the effect is
active.

Derived scalar refresh is event-driven and transaction-coalesced. Character
load, base-value changes, profile changes, contribution reconciliation,
equipment changes, feature expiration, leveling, and rests mark scalar keys
dirty. `DerivedDataManager` recomputes at the outer commit boundary and emits
one consolidated notification only when values changed. Views must not add
their own debounce, recomputation loop, or per-contribution rerender path.

Bulk source changes use batch reconciliation. Import/load performs one full
rebuild; equipment with several enhancements, primary-class reset or
secondary-class cleanup, and
rest expiration each produce at most one derived recomputation notification.

#### Current owner contracts

`IDerivedDataManager` exposes effective scalar and breakdown reads.
`IEnhancementManager` exposes canonical request, template, contribution,
reconciliation, removal, and expiration commands over the same concrete owner
and ledger. `IDerivedDataStorageManager` remains the privileged persistence
boundary. Exact public members and transaction rules are canonical in
the [owner and interface boundaries](#owner-and-interface-boundaries); the view design does not maintain a second
method list.

Loose-coupling rule:

- views should not reach into `DerivedDataManager` directly
- cross-domain coordination should still default to the event bus
- a slice such as `Leveling` should update its own authoritative state, then emit the relevant cross-domain request/event
- the derived-data-owning side should apply contribution changes in response, rather than having unrelated views or managers mutate the ledger ad hoc

#### Current event contract

Cross-domain coordination uses named state-changed notifications:

- `derived-data:requests-changed`
  - emitted whenever the centralized pending-request queue changes
  - this is a general broadcast notification
  - interested views can inspect pending requests they know how to honor
- `derived-data:contributions-changed`
  - emitted whenever the active contribution ledger changes
  - consumers use this as the normal state-changed notification
- `derived-data:values-changed`
  - emitted once after coalesced recomputation when raw or effective scalar
    values actually changed
  - its named payload carries the scalar revision and changed keys; consumers
    query the derived-data owner for current values

Representative request payload:

```json
{
  "sourceKind": "advancement",
  "sourceId": "tier-2:trait-bonus:1",
  "sourceLabel": "Tier 2 Trait Bonus",
  "request": {
    "id": "request-001",
    "requestKind": "trait-bonus",
    "status": "pending",
    "targetDomain": "traits"
  }
}
```

Ownership rule:

- `Leveling` owns advancement checkbox/selection state
- `Leveling` emits a request for a given advancement source when more information is still needed
- `DerivedDataManager` stores that request centrally
- if the request can be handled immediately, `DerivedDataManager` creates the resulting contribution entries and removes the request from the queue
- otherwise `DerivedDataManager` broadcasts that pending requests changed
- owning views such as `Traits` query the centralized request queue for requests they can honor
- when a view supplies the missing choice, `DerivedDataManager` creates the resulting contribution entries and removes the original request from the queue
- other consumers react to the resulting `derived-data:contributions-changed` notification

This keeps `Leveling` authoritative over its own slice while preserving loose coupling between domain managers.

### Current Structural Baseline

The implemented structure is:
- one shared app shell with persistent navigation
- one character store for editable state, persisted locally by default
- one pack/reference store for loaded rules content
- foundational `CharacterManager` and `PackManager` layers over those stores
- focused slice managers for each primary domain, keeping rules close to the slice they govern
- shared derivation/validation logic consumed by managers and views as appropriate
- an internal event bus for cross-view and cross-manager requests and notifications between domains
- views that remain independently mountable and navigable
- import flows that load external character data into the local working store
- export flows that serialize the current local working store out to a user-facing file or transfer format

Import/export are not a separate persistence model. They are interchange actions around the primary local persistence model.

## Data model

### Goals

The data model should:

- support a canonical rules/content pack loaded into the app
- support multiple separate characters as portable files
- keep permanent character data separate from temporary runtime state
- support active temporary effects without corrupting the underlying build
- support advancement-derived contributions without mutating derived values ad hoc
- allow future rules-pack growth without rewriting the entire app
- support release packaging into a single HTML file while still allowing separate character and pack files

General persistence rule:

- if something affects the character, it should live in persisted character data
- if something is only UI/session state, it should not

### Model Layers

The app should treat data as four related layers.

#### 1. Canonical pack data

Static or versioned game content loaded into the app.

Examples:

- classes
- class features
- subclasses
- ancestries
- communities
- domains
- cards
- weapons
- armors
- conditions
- items

#### 2. Character build data

The player’s durable character choices and progression history.

Examples:

- identity
- heritage
- trait assignments
- selected cards
- selected class features
- selected equipment ids
- advancement history

#### 3. Runtime state

Temporary tracked values used during play.

Examples:

- marked HP
- marked stress
- current hope
- armor slot usage
- currently equipped gear state if it can change in play
- active class-specific runtime mode such as Druid Beastform
- class companion runtime state such as a Ranger companion when that feature is modeled

#### 4. Active effects

Temporary modifiers layered on top of the runtime sheet.

Examples:

- spell buffs/debuffs
- item-driven temporary modifiers
- condition penalties
- ad hoc GM-granted temporary changes

Some of these may later be seeded from optional validated numeric effect data on
pack entities, while still allowing fully manual ad hoc effects at runtime. The
canonical entity text still remains authoritative when any derived effect
metadata exists.

This same general contribution model should also support durable advancement-derived adjustments, even though those are only added or removed through the `Leveling` screen rather than during ordinary runtime play.

#### Runtime View State Boundary

The user-facing attached-profile destination is named `Companion` (approved
2026-09-07). Historical `Class Runtime` references below describe the same
surface. The name adds no class-specific ownership or persisted shape: generic
module descriptors still determine eligibility and renderer selection, and
panel/module selection remains transient UI state.

The UI should separate active play, read-only character reference, workflow
management, and class-specific runtime play:

- `Summary / Sheet` owns the general active-play surface for shared character
  state, resource controls, active equipment summaries, inventory summaries, and
  gameplay-facing reminders.
- `Character Info` is the read-only runtime reference surface for mostly static
  character context such as portrait, character description, heritage
  identity/descriptions, class/subclass identity/descriptions, and non-card
  feature reference text that would clutter the Sheet. It is not a new state
  owner.
- `Equipment` owns the acquired-gear workflow for equip, unequip, item quantity,
  use, and removal commands.
- `Cards` owns domain-card/loadout/vault reference and workflow; card data
  should not be duplicated into `Character Info`.
- `Class Runtime` owns attached-profile and subsystem-sheet play surfaces that
  are not replacements for the acting character.
- `Summary / Sheet` presents an active `alternateForm` from the primary
  character's derived state after applying the mode's enhancement source batch.

This separation should not create a second state model. Class-specific runtime facts that currently affect the character should still persist in character data under the normal runtime/effect structures, and any stat changes should flow through the shared enhancement/contribution path.

The normal `Summary / Sheet` runtime view uses a fixed top panel plus a lower
tab panel containing `Sheet`, `Character Info`, `Equipment`, `Cards`, `Effects`,
and `Rest`. That layout is presentation only and does not introduce tab-specific
persisted data shapes.

Runtime tabs such as `Sheet`, `Character Info`, `Equipment`, `Cards`,
`Effects`, and `Rest` should all read from the same canonical character state,
active contributions, pack read models, and owner-backed runtime commands. The
view may keep selected tabs, filters, or panel focus as UI/session state, but
HP, Stress, Hope, Armor Slots, active effects, conditions, equipment changes,
item use, and rest results belong to persisted character/runtime state when
they currently affect play. Armor Slot marks belong to the acquired armor
record owned by Equipment, not to profile play state.

Rest workflow state should be minimal and owner-backed. Rest should update the
same runtime counters, equipment state, and active contribution/effect records
used by the rest of Runtime. It must not introduce parallel HP, Stress, Hope,
Armor Slot, equipment, condition, or effect data. The app should not persist or
enforce short-rest streak tracking in the first pass; the SRD three-short-rest
sequence rule remains a player/GM responsibility.

`Character Info` must not introduce a new persisted slice. It is a read-model
composition over existing owners, preferably through a pure helper/factory near
the view rather than a new manager. Create a manager only if a later design adds
real business logic or state ownership.

- portrait and character description come from the Notes / Background owner
- class and subclass identity/descriptions come from class/pack read models
- ancestry and community identity/descriptions come from heritage/pack read
  models
- selected feature reference text comes from the owning class, heritage, or
  other approved read-model surface

Editing remains with the owning views. `Character Info` is read-only unless a
future design explicitly assigns a safe owner-backed command. The tab should
render for a loaded runtime character even when fields are incomplete; missing
values are displayed as short reminder empty states rather than hidden sections
or disabled tabs.

When Character Info is appended to the Character Sheet PDF, the exporter must
consume this same read model. It must not introduce a parallel persisted slice
or export-only character-information shape.

The single Character Sheet PDF export consumes the primary character while
excluding the active Beastform source batch for its normal pages. When an
approved active-form print model exists, the same export appends a Beastform
sheet using the active saved form, the primary derived state with that source
batch included, and the same primary resource/equipment owners used by the
switched Main Sheet. Export is a read-only projection and must not activate a
form or create/remove effects. It introduces no persisted PDF state, copies no
pack mechanics into character data, and exposes no separate Beastform export
action.

Known first-pass runtime-module needs:

- Druid Beastform changes the primary character's Main Sheet traits, attack,
  Evasion, features, and related presentation while active.
- Ranger Companion needs a dedicated Class Runtime surface for companion state
  and companion-specific play data.

The pack may expose class-runtime support through linked external rules sections:

- `optionCatalog` for selectable/tiered option lists such as Beastform forms
- `subsystemSheet` for larger class/subclass subsystems such as Ranger Companion
- `rulesReference` when the source text is linked but not safely parsed yet

Those linked sections are pack data. The character should only persist the
user's runtime facts and references, such as reusable custom Beastform
definitions, the closed active-mode reference and typed activation input while transformed, companion type, companion identity,
companion Experiences, selected companion training options, marked companion
Stress, or other state that currently affects play.

Other classes should not require custom runtime state unless a class feature creates a clear need.

#### Runtime Gold

Gold is runtime play state, not a generic loose inventory note.

The SRD character creation section gives every starting character one handful
of gold and instructs the player to mark one box in `Gold > Handfuls`. The app
stores gold as one canonical total measured in handfuls, then derives the SRD
display scale from that total:

- 10 handfuls become 1 bag
- 10 bags become 1 chest

The canonical runtime gold state should therefore be one integer value:

```json
{
  "goldHandfuls": 1
}
```

Runtime gold controls should update this canonical state through an approved
runtime or equipment owner command. Views must not treat gold as local state,
must not infer it from display text, and must not create ad hoc fields. The
display denominations are derived from the total:

- `chest = Math.floor(goldHandfuls / 100)`
- `bags = Math.floor((goldHandfuls % 100) / 10)`
- `handfuls = goldHandfuls % 10`

Gold controls change the same total by denomination value: chest changes by
100, bags by 10, and handfuls by 1. The total clamps at 0 and has no app-level
upper bound. There should be no independent stored handful/bag/chest state and
no rollover synchronization between separate fields.

Manual gold entry is still calculated back into the same canonical total. When
the user saves edited denomination fields, the owner stores:

```text
goldHandfuls = chest * 100 + bags * 10 + handfuls
```

Chest accepts any whole number greater than or equal to 0. Bags and handfuls are
display digits and remain limited to 0 through 9. Manual edits should be treated
as a draft until the user explicitly saves them; canceling or reverting returns
the display fields to the values derived from the current canonical total.

Starting gold is supplied by the selected class's canonical starting-item
grants. It is not a second unconditional amount added after starting items are
applied. The current SRD starting bundle grants 1 handful, so applying that
bundle initializes the character to 1 handful. Reapplying or changing the
starting bundle must recalculate its grants idempotently rather than increment
the existing gold repeatedly.

Starting-item entries are typed outcomes, not assumed inventory items:

```json
{
  "startingInventory": {
    "take": [
      { "kind": "item", "itemId": "torch", "quantity": 1 },
      { "kind": "gold", "handfuls": 1 }
    ],
    "choices": [
      {
        "id": "starter-potion",
        "label": "Choose one potion",
        "choose": 1,
        "options": [
          { "kind": "item", "itemId": "minor-health-potion", "quantity": 1 },
          { "kind": "item", "itemId": "minor-stamina-potion", "quantity": 1 }
        ]
      }
    ]
  }
}
```

The discriminator exists only on starting-item grants. It does not add a field
to every canonical item definition. `kind: "item"` routes a grant to equipment
inventory. `kind: "gold"` routes a grant to canonical runtime gold and must
never create an inventory entry. Future non-equipment outcomes require an
explicitly adopted grant kind, owner, compiler mapping, and validation rule;
they must not be inferred by application managers from display names.

#### Runtime Profiles

Runtime data separates scalar profiles from generic runtime-module state.

Profile `playState.activeConditionIds` optionally stores the stable pack IDs
of active, player-managed conditions. Older saves without the field have no
tracked conditions. `CharacterManager` persists the IDs, and `EffectsManager`
resolves their names and rules text from the active pack. Rules that have no
scalar contribution are displayed as reminders.

The primary profile is the normal character. Secondary profiles are independently
tracked attached entities created from pack-linked class/subclass rules.
Temporary modes that modify the acting character, such as Beastform, do not
create a secondary profile; they apply a source-linked enhancement batch to the
primary character.

Examples:

- Druid Beastform creates or updates an `alternateForm` runtime-module state and
  primary-targeted enhancement batch when active
- a Beastbound Ranger companion creates or updates a `companion` secondary profile
- future class mechanics can create additional secondary profile kinds without adding class-specific top-level fields

Attached-profile ids and internal labels should come from pack data, not
hard-coded application knowledge. A linked external rules section can declare
that it creates an attached runtime profile, including a generic `profileKind`
and default label. A separate runtime-mode declaration identifies a temporary
mode such as `alternateForm`; it must not imply creation of a scalar profile.
Profile labels are internal/navigation context only and should not become
user-editable names.

Suggested character-side shape:

The `baseValues` objects below are abbreviated for readability. A real profile
contains every canonical scalar key.

```json
{
  "runtime": {
    "profiles": [
      {
        "id": "primary",
        "kind": "character",
        "label": "Normal",
        "baseValues": {
          "trait.agility": 0,
          "combat.evasion": 0,
          "resource.max_hit_points": 0
        },
        "playState": {
          "markedHitPoints": 0,
          "markedStress": 0,
          "hope": 0,
          "goldHandfuls": 0
        },
        "progression": {
          "selectedOptionIds": [],
          "resolvedRequestIds": [],
          "contributionIds": []
        }
      },
      {
        "id": "ranger-companion",
        "kind": "companion",
        "label": "Companion",
        "sourceSectionId": "ranger-companion",
        "baseValues": {
          "trait.agility": 0,
          "combat.evasion": 0,
          "resource.max_hit_points": 0
        },
        "playState": {
          "markedStress": 0
        },
        "progression": {
          "selectedOptionIds": [],
          "resolvedRequestIds": [],
          "contributionIds": []
        }
      }
    ],
    "moduleStates": [
      {
        "id": "beastform-options",
        "kind": "alternateForm",
        "sourceSectionId": "beastform-options",
        "savedAlternateForms": [
          {
            "id": "form-shadow-wolf",
            "templateId": "beastform-options:pack-predator",
            "composition": null,
            "customization": {
              "name": "Shadow Wolf",
              "appearance": "A black wolf with silver markings",
              "attackDescription": "Silver claws",
              "notes": "Remember the form ends if I mark my last Hit Point."
            }
          }
        ]
      }
    ],
    "activeModes": [
      {
        "kind": "alternateForm",
        "moduleId": "beastform-options",
        "savedAlternateFormId": "form-shadow-wolf",
        "activationModeId": "standard",
        "inputSelections": []
      }
    ]
  }
}
```

Each profile stores the full canonical `baseValues` map rather than only deltas
from another profile. Play state contains only facts owned by that profile. An
attached profile such as a Companion may own declared counters such as Companion
Stress. Alternate-form module state contains no scalar map or copied resource
state; its active source batch temporarily modifies the primary character.

Reusable alternate-form configurations are strict character-owned definitions
stored on their source-linked runtime-module state. Each contains a generated stable
id, one required pack `templateId`, optional validated composition selections,
and closed cosmetic customization. The currently loaded pack remains the
authoritative source for category, tier, examples, statistics, attack mechanics,
advantages, features/reminders, enhancement templates, and activation costs.

`customization` contains only optional creature/form name,
appearance/description, player notes, and optional cosmetic attack description.
The cosmetic attack description cannot alter attack range, trait, damage, or
damage type. Saved forms contain no copied mechanics, resolved effective values,
contribution ids, module restrictions, profile ownership, or lifecycle data.
Pack updates therefore update the mechanics used by saved forms. A missing
template leaves the saved form present but unavailable with an explicit reason.

Composition advantages persist as distinct canonical advantage ids. Duplicate
advantages from different component templates do not count more than once.
Selected features persist as source-qualified
`{ componentTemplateId, featureId }` records so locally repeated feature ids
remain unambiguous.
Each pack option feature is a closed record that owns its id, name, source text,
and canonical enhancement templates. Text and mechanics are not stored as
parallel option-level collections. Feature-owned templates are not copied into
saved-form or active-mode state. During composed-form resolution, only
enhancements owned by selected source-qualified features join the active form's
one primary contribution batch; ordinary fixed-form resolution applies all of
its authored feature mechanics.

Active modes are stored once at the runtime root as a closed typed list unique
by mode kind. An active `alternateForm` stores the owning module id, saved-form
id, activation-mode id, and only typed input selections needed to restore its
sustained mechanics. It does not store paid costs, resolved values, attack,
pack text, contribution ids, or presentation flags. Activation resolves and
validates the referenced pack template and saved composition selections against
character level/tier and module ownership, then materializes one
primary-targeted source batch containing only numeric scalar contributions.
Editing cosmetic data on the active form uses one
atomic `Save & Transform` lifecycle operation. Deleting it atomically ends the
form before removal. Forms that become temporarily ineligible because
level/tier decreases remain saved but unavailable; losing the owning
class/subclass/source removes the runtime-module state and forms through normal
source cleanup.

Only one `alternateForm` can affect the acting character at a time. Activating
another replaces the existing entry and reconciles the one stable
`alternateForm` enhancement source. The current feature does not design
stacking or precedence for hypothetical simultaneous form modes.

The active runtime-mode read model is derived, never persisted. It resolves the
active entry against the currently loaded pack and exposes only what consumers
need: form identity/details, an optional typed attack override, typed
unavailable action categories, and typed Sheet visibility. The runtime-sheet
owner projects those facts into its normal attack and section read models.
Relevant action owners use the same availability result. Neither views nor the
enhancement ledger interpret presentation rules.

The saved form is not an equipment store. Its pack-resolved attack replacement is projected
into the existing Sheet weapon-row and attack/roll contract while active, but no
inventory item or equipped-weapon record is created. The character's real armor
continues to own Armor Score and Armor Slots; only its identifying presentation
is suppressed during transformation. Form-derived scalar changes are canonical
primary-profile enhancement contributions. Attack replacement, action
availability, and Sheet visibility are resolved from active mode plus current
pack data and are not enhancement records. Activation costs remain commands to
the existing resource owners.

No public command may establish an active `alternateForm` entry without performing
activation validation, costs, and contribution reconciliation. Activate,
Change, and End are the public lifecycle commands; imported active state is
restored only through owner reconciliation.

Activation method is chosen each time the saved form is used. The resource cost is
applied immediately through the primary resource owner and is not persisted as
alternate-form module state. Any activation-time input that affects sustained
mechanics, such as a temporary selected-trait bonus, is stored as a typed input
selection on the active-mode entry and materialized as a fixed source-linked
contribution; it is not copied into the saved form and its resolved numeric
value is not duplicated. Form-specific Hybrid/additional costs are resolved from the
referenced pack template and combined with the selected module activation mode;
they are not editable customization and are not application constants.

The application uses its established logical-atomic runtime-effect pattern:
validate the prospective runtime state, all resource costs, and the full source
contribution batch; then apply the resource, runtime-state, and contribution
owner operations with compensation for every earlier mutation if a later step
fails. Success is not returned for a partial operation. Import/startup
reconciliation restores sustained state without paying activation costs again.
This is deliberate command-level compensation through the existing owners, not
a second persisted transaction model.

Automatic drop triggers such as last Hit Point or form-specific damage events
are reminder-only under the accepted player-aid boundary. They do not add
persisted trigger state or event automation. Ending the form remains an
explicit player command that removes the active form's exact contributions.
Preexisting spells/effects are unrelated sources and remain active according to
their own duration rules.

The active form read model may compose a compact `Beastform Notes` presentation
from the form's optional player notes plus concise, actionable pack-authored
reminders identified by typed links. It must not dump the template's full
feature prose or repeat information already shown in Form Details. Mechanical
feature text is not player-editable. Notes do not create triggers, counters,
contributions, or other mechanical state.

The primary profile keeps normal character advancement and level state. Secondary profile `progression` should contain only profile-specific persistent choices, request resolutions, and contribution references, such as selected Companion training options. It should not duplicate the primary character's full level history.

Profile setup values that are descriptive or profile-defining should live under the secondary profile's `progression.setupValues` map. These are not pack ids and should not be modeled as derived contributions unless they change mechanics.

Known first-pass profile setup values:

- required Companion type and name
- an editable standard-attack description and physical-or-magic damage type
- pack-owned starting attack facts of d6 damage and Melee range
- pack-owned base Evasion 10 and three base Stress slots

The existing typed subsystem attack metadata must identify its editable setup
values explicitly with required `descriptionFieldId` and `damageTypeFieldId`
references. The description reference must resolve to a compatible text setup
field. The damage-type reference must resolve to a compatible option field
whose choices agree with the attack's closed damage-type catalog. Pack
validation and the application translation boundary fail closed when either
reference is missing, dangling, or incompatible. These references belong to
the attack capability; views must not infer them from setup-field ids, labels,
ordering, input kinds, or source-specific names.

Runtime guidance placement is also an explicit pack relationship. The existing
`subsystemSheet.experiences` and `subsystemSheet.attack` groups each carry a
required `ruleSectionIds: string[]` collection. Every id references a sibling
external-section `sections[]` record whose `kind` is `rules`. References retain
declared display order, must be unique within and across the two groups, and
must resolve during pack validation and application translation. An empty array
means that capability has no separate runtime guidance; the current release
Companion groups each require their applicable guidance references.

The application never derives these associations from section names, generated
ids, prose, ordering, class/card identity, or a Companion-specific table.
`IClassFeatureManager` preserves the resolved association and
`ICharacterSheetManager` projects Experience guidance with Experiences and
Attack guidance with the corresponding attack. Unlinked rule sections remain
reference material and are not placed on the active Sheet. Companion Stress
continues to use its existing structured `stress.rules` and `recoveryRules`;
it does not duplicate that text through `ruleSectionIds`.

An attached-profile attack keeps its damage die, range, description, and damage
type in the attached capability, but uses the primary character's current
Proficiency when composing damage dice and display. Proficiency is not copied
into the attached profile.

Pack-authored setup fields carry an optional closed semantic role. Companion
Name uses `semanticRole: "identityName"`; this lets a generic setup surface
place the identity field first without matching a feature id, field id, or
display label. Setup fields and Companion training are separate contracts.
`ClassFeatureProfileSetupDraftInput` contains only the exact `profileId` and the
complete editable `setupValues`. It does not contain training selections or a
generic selected-option collection.

Every setup field exposes pack-authored guidance. A focused choice uses its own
pack-authored description when the owning option contract provides one;
otherwise the field guidance is the authoritative explanation. The application
must not fabricate details from ids, labels, or feature-specific rules.
Setup guidance must be nonempty and must not contain numbered `STEP N` headings.
This is a pack-contract invariant enforced both by pack validation and by the
application translation boundary so stale cached or imported packs fail closed
instead of displaying raw setup prose. Views neither sanitize nor reinterpret
invalid guidance.

Companion Experiences are not profile `setupValues`. They use the same
`ICharacterExperience` collection, manager, generated-key lifecycle, and
request-resolution rules as primary Experiences, distinguished only by exact
`profileId`. The Experiences view owns their editing.

The linked Companion sheet asks for a picture. Companion portrait and optional
description are cosmetic character-owned data behind the existing Notes owner,
distinguished by exact profile id. They reuse the primary portrait's image
processing, bounds, validation, storage, import/export, and read-model rules;
they do not create a Companion-only media shape. The Companion `Sheet` projects
them read-only while the existing `Notes / Background` view edits the selected
profile's owner-backed values through the same exact-profile selector pattern
used by Experiences. The primary selector label is `Character`; attached labels
come from their owner read models, and all operations use exact profile ids.
When an attached Companion profile is selected, Notes exposes only portrait and
description; primary-only background answers, connections, session notes, and
scratchpad data remain on the primary profile. The Notes exact-profile extension
and both presentations are implemented together so the Sheet does not invent a
temporary cosmetic-data path. No separate Companion history field is required.

Ranger Companion training is separate from setup. The companion's identity and initial sheet fields belong in class-owned setup, but companion level-up/training selections belong to the `Leveling` slice because the SRD grants one companion training pick whenever the character levels up. Those selections should persist as active advancement selections, not as an append-only log.

Martial Artist foundation picks use the existing `build.featureBuildChoices`
records. Later picks use optional `advancement.stanceSelections` entries,
each containing the linked module ID, the character level that earned the
pick, and the chosen stance ID. The active pack supplies the names, tiers, and
rules text. Older character documents can omit the advancement field and fill
eligible picks through Leveling.

The optional `runtime.martialStance` state holds the linked module ID,
available Focus, whether Refocus has been used, and the active stance ID with
the selected trait ID when applicable. The class feature owner writes this
state and applies numeric stance effects through one source-linked enhancement
batch. Rest completion refreshes Refocus eligibility. The active pack supplies
stance rules and eligibility when restoring a character.

The optional `runtime.favor` record stores the owning class feature ID and
available Favor balance. `ClassManager` resolves the selected feature and its
subclass's Spellcast trait. `ClassFeatureManager` owns balance updates, the
default of three when no balance is saved, and the fixed cap of six.
`RestManager` applies confirmed tribute gains at rest completion through that
owner. A canceled or failed completion preserves the saved balance, including
the absence of a record in an older save.

The optional `runtime.prayerDice` record stores `featureId` and an integer
`count` stored as a nonnegative safe integer. The Sheet shows a box for each
point of current Spellcast from the effective Seraph subclass. Older documents without
the record start at zero when the feature is available. A normal rest leaves
the count intact. The player tracks the rolled faces and handles Devout,
spending, and
session-end cleanup.

`ClassFeatureManager` owns the count command. `CharacterManager` validates the
record during runtime replacement and character import. `ClassManager`
resolves the effective primary or eligible multiclass feature from the
compiler's source-backed `playResource: 'prayer-dice'` marker and carries
that same class selection's subclass Spellcast trait ID. The resource owner
reads its current derived value on the primary profile, using zero capacity
when the trait is missing or nonpositive. Counts are capped for display and
manual edits. A read or import does not rewrite an older over-cap saved
count. The next manual edit stores the bounded value. Devout never increases
the capacity.
`CharacterSheetManager` projects the resource when that feature is available.
Saved counts belong to their feature ID and persist through reload and
character JSON backup and restore.

#### Manual Slayer Dice counter

The optional `runtime.slayerDice` record stores `featureId` and a
nonnegative integer `count`. Older saves start at zero when the feature is
available. The counter records unrolled d6s and keeps its value through
ordinary rests. The effective maximum follows current primary combat
Proficiency from the derived-data owner. The player handles rolling,
gains, spending, Weapon Specialist rerolls, session-end
Hope, and Martial Preparation outcomes.

The compiler adds the optional `playResource: 'slayer-dice'` marker to
subclass cards whose source text grants the Slayer Dice pool.
`ClassManager` requires the selected primary or eligible multiclass
foundation feature and its actual active card ID from `DomainCardsManager`.
`ClassFeatureManager` owns count reads and updates. Clear sets the count to
zero through the same command. `CharacterSheetManager` projects the
resource as `{ current, maximum }` into the Sheet, which uses the shared
slot track with +/− and Clear and preserves focus during updates.

`CharacterManager` validates the record on import and runtime replacement.
Saved counts belong to their feature ID and persist through reload and
character JSON backup and restore. The Sheet displays the count when the
matching feature is available.
Changing this counter affects no other resource or enhancement. Counts are
bounded by current Proficiency when displayed or manually changed. Older
saved counts above the current maximum remain untouched on read or import.
Their displayed value is capped, and the next manual edit saves the bounded
value. Clear always saves zero. If Proficiency rises again before an edit,
the retained count becomes available up to that new maximum. The persisted
count remains a nonnegative safe integer.

Suggested companion-training progression shape:

```json
{
  "progression": {
    "trainingSelections": [
      {
        "moduleId": "ranger-companion",
        "optionId": "ranger-companion:intelligent",
        "boxId": "companion-training:level-2:intelligent:1"
      },
      {
        "moduleId": "ranger-companion",
        "optionId": "ranger-companion:resilient",
        "boxId": "companion-training:level-3:resilient:1"
      }
    ],
    "resolvedRequestIds": [],
    "contributionIds": []
  }
}
```

Each selected checkbox stores only exact module, option, and stable box identity.
It never stores the downstream choice or an open resolution object. Rollback
uses that identity to remove the exact profile-aware request, contribution,
runtime action, or use record. The UI should use `maxSelections` from the pack
when available. For the current Ranger Companion sheet, the known max counts
are `Intelligent` 3, `Light in the Dark` 1, `Creature Comfort` 1, `Armored` 1,
`Vicious` 3, `Resilient` 3, `Bonded` 1, and `Aware` 3.

`Light in the Dark` modifies the primary character rather than the companion
profile. Its pack option must carry a persistent `resource.max_hope` add-1
enhancement with primary-profile applicability. The existing companion-training
selection source and box id must own that contribution so unchecking or level
rollback removes it exactly; no companion-specific Hope-capacity field is
allowed.

Companion training allowance should be derived from active character state:

- one companion training pick for each character level-up after the companion exists
- one additional pick from Beastbound `Expert Training`
- two additional picks from Beastbound `Advanced Training`

Each Vicious checkbox creates a pending pack-bounded damage-die-or-range
request. The eventual resolution belongs to the Companion's associated profile
surface, never Leveling, and repeated selections reconcile one deterministic
source batch rather than competing `set` contributions. Intelligent creates an
Experience-bonus request targeted to the exact Companion profile; the
Experiences view resolves it through `IExperiencesManager`. Light in the Dark
targets primary Hope; Resilient and Aware target the Companion profile.
Training options without a safe automatic state change remain visible
player-managed rules rather than placeholder contributions.

Companion runtime rules:

- the player manually marks one Companion Stress after any amount of damage;
  when `Armored` applies, the player instead uses the existing primary Armor
  Slot controls owned by `EquipmentManager`
- marking the last Companion Stress makes the Companion unavailable; it returns
  at the start of the next long rest with exactly one Stress cleared
- when a self-targeted downtime move clears character Stress, the Companion
  clears the same amount, bounded by its marked Stress
- Creature Comfort is once per rest and offers either +1 primary Hope or one
  Stress cleared from both the primary character and Companion; its use state
  recharges on either rest
- attack presentation uses the current primary Proficiency with the Companion's
  effective damage die; rolls and consequences remain player-managed
- Spellcast commands, applicable Experience use, Ranger's Focus inheritance,
  Battle-Bonded, Loyal Friend, and Bonded triggers/dice remain visible guidance
  under the accepted player-managed event boundary

Companion mechanics use existing generic contracts. The attached-profile
declaration initializes the Companion's canonical scalar base map through
`createsRuntimeProfile.baseValues`; it does not introduce a second defaults
store. Evasion, maximum Stress, attack die size, and attack range step therefore
have the same raw/derived addressing rules as every other scalar. Ordered die
and range labels are pack catalogs, while applied `Vicious` selections are
ordinary fixed `set` contributions resolved from those catalogs.

`Intelligent` uses the existing Experience-target enhancement request.
Choice-bearing scalar steps use the same request pipeline with a closed
`scalar_step` resolution and still finish as normal enhancement contributions.
The closed resolution stores only the selected choice identity. The associated
profile owner materializes the generic definition from the active pack, while
`IEnhancementManager` previews and replays resolved choices in stable source
order against the ordered pack catalog, excluding its own prior batch. Each row
preview replays only the stable prefix before that row, so the row excludes its
own persisted resolution before inserting the proposed draft choice. It then
replaces one deterministic fixed `set` contribution per affected scalar. No
feature-specific scalar-step data or dispatch is embedded in application code.

SRD 2 Brawler Combo Die advancement reuses this exact contract on the primary
profile. The shared scalar manifest defines `class.combo_die_size`, the Brawler
class supplies primary-profile base value `4`, and the pack supplies the closed
ordered catalog `4, 6, 8, 10`. Each selected advancement emits an ordinary
`scalar_step` request targeting that scalar. `IEnhancementManager` replays the
stable request order and materializes the final fixed `set` contribution;
`IDerivedDataManager` exposes the effective value for formatting as `d4`, `d6`,
`d8`, or `d10`. The request path must accept primary and attached profiles and
must not dispatch on Brawler, Combo Strike, or a feature id.

Phase 9 canonical placement is on the class record using optional fields:

```json
{
  "baseValues": { "class.combo_die_size": 4 },
  "valueCatalogs": [
    {
      "id": "combo-die-size",
      "values": [
        { "value": 4, "label": "d4" },
        { "value": 6, "label": "d6" },
        { "value": 8, "label": "d8" },
        { "value": 10, "label": "d10" }
      ]
    }
  ],
  "advancementOptions": [
    {
      "id": "brawler-tier-2-combo-die-step",
      "tier": 2,
      "name": "Increase Combo Die",
      "text": "Source-authored advancement row.",
      "maxSelections": 1,
      "choice": {
        "input": { "kind": "choice", "label": "Increase", "required": true },
        "options": [
          {
            "id": "combo-die",
            "label": "Combo Die",
            "resolution": {
              "kind": "scalar_step",
              "target": "class.combo_die_size",
              "catalogId": "combo-die-size",
              "direction": 1
            }
          }
        ]
      }
    }
  ]
}
```

Emit an independent source-backed option for each applicable tier (2, 3, 4),
with a stable tier-specific id and the actual authored row text. Do not change
common `advancement.tiers` options for other classes. These class-local options
consume the normal advancement selection allowance and permit one selection
per declared tier, including when previous-tier options remain available.
The class-local catalog is resolved in the owning class context.

`baseValues` initializes class-owned primary-profile scalar bases, not applied
contributions or another persisted base store. `choice` reuses the existing
Companion level-up option input/options/resolution contract. The owning class
and Leveling paths materialize normal enhancement requests in Phase 11; do not
extend `enhancementRequestTemplates` with a second scalar-step representation.
Die formatting uses catalog labels; no formatting field is added to the scalar
manifest. Other class records omit these optional fields unless source-backed
mechanics require them. Phase 9 emits and validates data only.

Phase 11 scalar-step ownership extends the existing batch API to the already
defined `leveling` provenance kind. `LevelingManager` owns class advancement
selection and submits primary-profile requests through `IEnhancementManager`;
class-feature batches retain their existing ownership. Do not introduce a
second step operation, replay engine, or contribution store.

`reconcileScalarStepRequestBatches` gains an optional typed source-kind scope.
Its default remains the existing class-feature source kinds. An explicit
`leveling` scope reconciles only leveling scalar-step batches, including an
empty batch list for rollback; it must preserve Companion/class-feature
batches and all unrelated leveling contributions. Conversely, class-feature
reconciliation must preserve leveling batches. Reject unsupported/empty scopes
and batches outside the declared scope before mutation; an omitted scope must
not silently gain leveling ownership.

Group requests for the same owning class/catalog in one stable ordered replay
batch. Each leveling request retains its `appliedAtLevel`; the materialized
fixed `set` contribution records the latest applicable selected level. After
unchecking or level rollback, replay the remaining eligible requests to restore
the prior value. Empty reconciliation removes only that owner's prior scalar
step result. Existing primary scalar initialization consumes registered
class-category base values from the selected class data, without a Combo Die
name branch or second persisted base map.

Typed class read models expose the existing optional `valueCatalogs` and
`advancementOptions` contracts directly. Leveling translates a class advancement
into a scalar-step tier option with an optional canonical `choice`; the selected
primary class supplies ownership and catalog context. No additional persisted
choice or class-ownership field is needed.

For a scalar-step advancement with exactly one declared choice, checking the
advancement row explicitly selects that choice. `LevelingManager` creates the
ordinary request and resolves it through the existing enhancement-owner batch
API; unchecking and rollback use the scoped replay contract above. This depends
on choice cardinality, never class identity. Do not automatically choose among
multiple declared choices; a future multi-choice producer needs an explicit
owner command/read contract before UI support is added.

Current Companion Stress stays profile-owned play state. The existing generic
counter command handles player-requested marks and clears. Typed counter
policies tell `IClassFeatureManager` when that counter is unavailable or
recovered; they are not a second state store and do not interpret damage.
`Creature Comfort` uses the existing runtime-action coordinator, which
delegates Hope and profile-counter mutations to their existing owners.
When selected, `Armored` is an ordinary display-only class-feature activation:
`IEffectsManager` owns its minimal active/highlight state, it creates no
enhancement or resource outcome, and the player uses the existing primary Armor
Slot controls. Selected `Bonded` uses the same display-only activation state but
creates no automated trigger, dice, Hit Point, or Stress outcome; the player
resolves its rules. Leveling selection controls feature visibility; no
Companion-only feature registry or activation state is persisted.

`IClassFeatureManager` exposes only owner-backed attached-profile identity,
setup, counter, availability, and pack-rule facts. `ICharacterSheetManager`
composes the generic attached-profile Sheet/export read model from that owner
plus Derived Data, Experiences, Leveling, and Runtime Effects public reads. It
reuses the existing Sheet attack presentation logic; no formatted attack rows,
Experience records, training state, or action-use state are copied into Class
Feature persistence or reconstructed there.

If level or subclass changes reduce the allowance, selections above the new allowance should be removed along with their linked requests/contributions.

Beastform is not a class-build setup value. The option catalog provides
immutable runtime templates, while reusable configured forms live as
character-owned template references, validated composition selections, and
cosmetic customization in source-linked runtime-module state. Players may edit only cosmetic
customization; mechanical choices occur through pack-constrained Evolved/Hybrid
selectors owned and validated by `IClassFeatureManager`.

Each saved alternate form can include its own optional portrait, stored with
the existing character portrait metadata format. Older saves can omit it.
Character saves and JSON export carry the portrait with its form. The active
form's Sheet and appended PDF page read that portrait from the saved form.

`DerivedDataManager` computes the primary character from its base values plus
active source-linked contributions and computes separate snapshots only for
independently tracked attached profiles. Beastform does not create a second
derived snapshot or scalar store.

Class-specific choices that persistently define a profile should be edited in
the class-owned build view, not in a runtime surface. For example, defining
companion details belongs with class-related editing. Reusable alternate forms
are configured from the Main Sheet dialog and persisted through
`ClassFeatureManager`. Activating one saved form is runtime play state; the
custom definition itself is character-owned convenience data rather than a
class-build requirement.

Runtime surfaces may update play-state values owned by their profiles, such as
Companion Stress or another attached-profile counter. An `alternateForm` does
not receive copies of primary-character HP, Stress, Hope, equipped armor, or
Armor Slot state. The switched Main Sheet continues to call the existing
primary resource/equipment owners for shared HP, Stress, Hope, Armor Score,
thresholds, and Armor Slots. It hides weapon rows, armor identity/details, and
the inventory summary while transformed, but that presentation does not change
equipment ownership or persistence. A class feature that marks or repairs
Armor Slots therefore calls the equipment owner for the currently equipped
armor rather than storing Armor Slots on a runtime profile.
The boundary is: runtime may change state produced by play, but it should not
change data chosen from character-creation or class-build criteria.

Secondary profiles are created from active class/subclass pack links. Replacing
an existing class/subclass selection performs the complete-character reset, so
an obsolete secondary profile disappears with the prior character data rather
than through surgical profile cleanup. Profile option availability should
respect level/tier rules in the owning manager.

Enhancement/contribution applicability should be profile-aware:

- if an enhancement or contribution has no profile metadata, it applies to the primary profile
- parsed profile-specific data can explicitly target the source profile or a profile kind
- durable whole-character effects may explicitly target all profiles only when that is clear

Beastform effects target the primary profile because transformation is a
temporary mode of that character rather than a secondary entity. Companion and
future independently tracked entities use explicit secondary-profile scopes.

Equipment remains primary-owned for the first pass. Beastform explicitly
prevents weapon use while transformed and treats armor as part of the
character's body, while still allowing Armor Slots to be marked normally.
Existing equipment state and applicable armor mechanics therefore remain
primary-owned even when their item identity is hidden from the transformed
Sheet. The Beastform text does not universally prohibit all item use, so hiding
the inventory summary must not become a global inventory-use validation rule.
Secondary-profile equipment ownership can be added only when future pack or
custom content requires it.

### Current App-State Direction

The current app direction assumes:

- an active pack can be loaded and restored from local storage
- an active working character can be loaded and restored from local storage
- `Leveling` precedes `Class / Subclass` in the implemented build flow because
  higher-level characters may unlock additional class choices
- advancement choices that affect values should flow through the enhancement/contribution system rather than directly mutating derived values inside the view
- temporary runtime effects should also persist as part of character data when they currently affect the character
- alternate forms should modify and present the primary character through one
  enhancement source batch on the existing Main Sheet, while attached
  class-specific runtime profiles use a separate Class Runtime view; both share
  the same persisted character state and owners

### Ownership Rule For Loaded State

Loaded-state semantics belong to the managers that own the underlying data.

- `PackManager` owns the meaning of "pack loaded"
- `CharacterManager` owns the meaning of "character loaded"
- `CharacterManager` also owns persisted-build readiness checks derived from character data, such as whether class and subclass are selected

Other managers may compose those answers into higher-level read models, but they should not recreate the rules by reading raw snapshots directly.

### Event-Driven Coordination Rule

Cross-manager coordination should default to the app event bus.

For load/readiness workflows, the current direction is:

- `PackManager` emits `pack:changed` when pack lifecycle state changes
- `CharacterManager` emits `character:changed` when character lifecycle state changes
- consumers react to those events and then query the owning manager for the current authoritative state

This keeps the app loosely coupled while still preserving one canonical source of truth for each readiness rule.

### Important Pack Modeling Principle

The canonical pack should distinguish between:

- **master entity definitions**
- **reference-bearing canonical entities that point at those masters**

Examples:

- `weapons[]` defines what a Rapier is
- `armors[]` defines what Gambeson Armor is
- `cards[]` defines subclass and domain cards
- `classes[]` and `subclasses[]` should reference those entity ids rather than embedding duplicate definitions

This is important for:

- normalization
- expansion-pack compatibility
- validation
- avoiding duplicated game content

### Canonical Pack Shape

A first-pass canonical pack should look like this at a high level:

```json
{
  "meta": {},
  "traits": [],
  "classes": [],
  "classFeatures": [],
  "subclasses": [],
  "ancestries": [],
  "communities": [],
  "transformations": [],
  "domains": [],
  "cards": [],
  "weapons": [],
  "armors": [],
  "conditions": [],
  "items": []
}
```

#### Transformation definition

For this unreleased migration, acceptance uses fresh characters. Adding the
optional Transformation selection requires no saved-character migration or
schema-version bump. Verify new-state save/load and normal selection cleanup;
do not introduce conversion logic for old test characters.

`CharacterManager` remains the pre-commit document validation owner. Supply a
typed composition-root dependency that reads transformation IDs from the active
pack (`readonly string[] | null`, with null meaning no active pack). File import
and explicit document replacement reject a nonnull selection when that
dependency is absent, the pack is unavailable, or the ID is unknown. An active
empty collection is distinct from an unavailable pack.

Startup restores the cached pack before the cached character when both exist.
Cache restore validates selection type and, when a pack is available, its
reference. If no pack is available, retain the typed cached character without
erasing its selection or stored cache solely for that reason; reference
validation is unavailable in that startup case. This cache-only behavior does
not permit unchecked file import. Selection commands and feature reads use
the active pack through the heritage owner; add no post-import cleanup, second
character store, or migration.

Transformation selection and feature/question presentation use the Heritage
owner. Demigod Gifted applies its three authored enhancements through the
existing contribution path. Other Transformation mechanics are player-managed
source text. See the [compiler design](pack-compiler-architecture.md#deferred-transformation-mechanics)
for their deferred proposals.

SRD 2 Transformations are optional, persistent, class-independent feature
groups. They are not Druid Beastform templates and do not create alternate
profiles. The canonical compiler shape accepted in Phase 8 is:

```json
{
  "id": "werewolf",
  "name": "Werewolf",
  "text": "Transformation description.",
  "features": [
    {
      "id": "werewolf-wolf-form",
      "name": "Wolf Form",
      "text": "Feature rules text.",
      "enhancements": [],
      "runtimeActions": []
    }
  ],
  "questions": [
    {
      "id": "werewolf-question-who-cursed-you",
      "prompt": "Who cursed you to become a werewolf?"
    }
  ]
}
```

Direction:

- Transformation ids are canonical pack references; a character selects at
  most one through heritage state
- features reuse the same canonical enhancement, runtime-action, source-text,
  duration, and player-managed prose contracts as other pack-authored features
- narrative questions are stable pack prompts and create no enhancement or
  completion requirement
- individual temporary feature states may expire or end through existing
  effect lifecycle rules, but the Transformation selection itself is
  persistent until explicitly replaced or cleared
- Transformation records must not be represented as subclass cards, ancestry
  replacements, or alternate forms

Notably deferred for now:
- `creationRules`
- `guideContent`

The runtime pack may still expose shared `advancement` content for leveling tiers and choices, but that content should be treated as pack-driven authored input to the app, not as a full declarative leveling engine by itself.

### Character Model Direction

The canonical character document contains pack-aware metadata, advancement and
class-selection state, runtime profiles/resources, request/contribution
provenance, custom content, and runtime feature-action state. Alternate-form
Sheet mode and Class Runtime work must extend those existing owners rather than
introduce another character document.

#### Provisional versioning policy

Current pack and character metadata contains version information, and generated
Help will also contain schema, content, and compatibility metadata. Those fields
do not yet constitute complete shared version governance: the project does not
yet have one release-metadata owner, explicit version-bump tooling, or a general
character migration framework.

The Help tester release must therefore preserve existing pack and character
version behavior and keep their schemas stable. Help uses one fixed initial
schema/version value and the current application and pack metadata. The
application, pack, and Help are distributed as one matched tester bundle;
compatibility between independently mixed tester releases is not promised.

Do not add pack or character schema changes, migrations, or a partial central
version system as incidental Help work. An unavoidable schema change blocks the
tester release until the shared version-governance feature is addressed. The
durable requirements and post-Help implementation scope are recorded in
the [project roadmap](project-guide.md#roadmap).

#### Character metadata direction

Character metadata should carry enough pack information to support compatibility checks and recovery workflows.

Suggested direction:

```json
{
  "name": "Ryn the Bold",
  "packId": "daggerheart-core",
  "packName": "DaggerHeart Core",
  "packVersion": "0.0.0",
  "packSourceLabel": "daggerheart-core.pack.json",
  "createdAt": "...",
  "updatedAt": "..."
}
```

This metadata should allow the app to:

- create new characters against the active pack
- restore the active working character across app launches
- detect when a loaded character references a different pack or pack version than the active pack

#### Advancement state direction

`Leveling` should own explicit advancement state rather than relying on a single level number plus implicit derived assumptions.

Suggested top-level direction:

```json
{
  "advancement": {
    "level": 1,
    "tierStates": {
      "2": {
        "tier": 2,
        "unlocked": false,
        "optionStates": {}
      },
      "3": {
        "tier": 3,
        "unlocked": false,
        "optionStates": {}
      },
      "4": {
        "tier": 4,
        "unlocked": false,
        "optionStates": {}
      }
    },
    "history": [],
    "multiclass": {
      "availableSlots": 0,
      "claimedSlots": 0,
      "claims": []
    }
  }
}
```

Suggested state shapes:

##### Tier state

```json
{
  "tier": 2,
  "unlocked": false,
  "optionStates": {
    "trait-bonus": {
      "optionId": "trait-bonus",
      "selectedCount": 0,
      "workflowState": "none",
      "resolution": null,
      "contributionIds": []
    }
  }
}
```

##### Advancement option state

```json
{
  "optionId": "trait-bonus",
  "selectedCount": 0,
  "workflowState": "none",
  "resolution": null,
  "contributionIds": []
}
```

Notes:

- `selectedCount` supports repeated picks and gives the UI a quick summary count
- `workflowState` supports options that require downstream follow-up, such as subclass upgrades or domain-card choices
- `resolution` stores any structured follow-up result once that workflow is completed
- `contributionIds` links the option state to persisted applied contributions owned elsewhere in the character document

For repeated picks, `selectedCount` alone is not enough to model removals safely. Each concrete checked box should also have its own stable unique id recorded in the active selection ledger described below.

Allowed `workflowState` values should start small:

- `none`
- `requested`
- `resolved`

##### Advancement history record

```json
{
  "id": "adv-box:tier-2:hit-point-slot:1",
  "kind": "choice",
  "boxId": "tier-2:hit-point-slot:1",
  "tier": 2,
  "optionId": "trait-bonus",
  "appliedAtLevel": 2,
  "contributionIds": [
    "advancement:tier-2:hit-point-slot:1"
  ],
  "createdAt": "...",
  "notes": null
}
```

Suggested `kind` values:

- `fixed_benefit`
- `choice`

##### Class state

Class choice should live in persisted build data, not in derived data.

Suggested first-pass shape:

```json
{
  "classState": {
    "primary": {
      "slot": "primary",
      "source": "base",
      "classId": "guardian",
      "subclassId": "stalwart"
    },
    "secondary": {
      "slot": "secondary",
      "source": "multiclass",
      "enabled": true,
      "requestId": "req:multiclass:tier-3:1",
      "contributionId": "contrib:multiclass:tier-3:1",
      "classId": "ranger",
      "subclassId": "wayfinder"
    }
  }
}
```

Suggested slot shape:

```json
{
  "slot": "primary",
  "source": "base",
  "classId": "guardian",
  "subclassId": "stalwart"
}
```

```json
{
  "slot": "secondary",
  "source": "multiclass",
  "enabled": true,
  "requestId": "req:multiclass:tier-3:1",
  "contributionId": "contrib:multiclass:tier-3:1",
  "classId": "ranger",
  "subclassId": "wayfinder"
}
```

Why this direction:

- it keeps actual class/subclass selections in canonical persisted character build data
- it models the game more accurately than a generic `classes[]` array
- it makes primary vs multiclass state explicit
- it gives later domains a stable way to distinguish primary and secondary class behavior

Important direction:

- `primary` and `secondary` are not interchangeable peers
- `secondary` only exists when multiclass has been granted and later resolved
- partial in-progress state is allowed, so `classId` may be present before `subclassId`
- `primary.source` should remain stable as `base`
- `secondary.source` should remain stable as `multiclass`
- `requestId` gives the in-progress secondary slot a durable link back to the unresolved multiclass request while it is being filled
- `contributionId` gives the resolved secondary slot a durable link to the active multiclass contribution that keeps it valid

Field meaning:

- `slot`
  - identifies the logical class slot
- `source`
  - identifies why that slot exists
- `enabled`
  - only applies to `secondary`; indicates the slot is currently active for editing/persistence
- `requestId`
  - optional link to the pending multiclass request while resolution is still in progress
- `contributionId`
  - optional link to the active multiclass contribution after resolution
- `classId`
  - chosen class id for that slot
- `subclassId`
  - chosen subclass id for that slot

##### Multiclass entitlement state

The advancement section may still track multiclass slot availability at a coarse level, because leveling remains authoritative over whether multiclass can be claimed at all.

Suggested retained direction:

```json
{
  "multiclass": {
    "availableSlots": 1,
    "claimedSlots": 0,
    "claims": []
  }
}
```

However, the detailed resolution of multiclass should no longer live in `advancement.multiclass.claims`.

Current direction:

- `Leveling` owns whether a multiclass entitlement exists
- unresolved multiclass entitlement is represented as a persisted request in `enhancements.requests`
- resolved active multiclass entitlement is represented as a persisted contribution in `enhancements.contributions`
- actual chosen secondary class/subclass lives in `build.classState.secondary`

Important clarification:

- `advancement.history` should not be treated as an ever-growing audit log of every experiment the user tried
- for advancement box selections, it should behave as an active selection ledger
- each checked box gets a stable unique `boxId`
- the ledger record for that `boxId` identifies the matching `contributionIds`
- unchecking a box removes the matching ledger/history record and removes the linked contributions

So the durable mapping is:

- `boxId -> advancement history record -> contributionIds`

This is what makes repeated-box options removable without ambiguity.

#### Character-document placement

For the first implementation pass, advancement should live directly in the canonical character document as a top-level durable build/state section.

Suggested direction:

```json
{
  "metadata": {},
  "build": {
    "classState": {}
  },
  "advancement": {},
  "enhancements": {
    "requests": [],
    "contributions": []
  },
  "play": {},
  "notes": []
}
```

This keeps the durable progression model explicit and makes import/export straightforward.

### Class And Multiclass Workflow Direction

The `Class / Subclass` slice needs both persisted class data and a request-driven multiclass workflow.

#### Ownership split

Current direction:

- `LevelingManager` owns whether the multiclass advancement was selected
- `IEnhancementManager`, implemented by `DerivedDataManager`, exposes the
  shared request queue and contribution ledger
- `ClassManager` owns class/subclass mutations and multiclass request resolution
- `CharacterManager` persists the resulting canonical `build.classState`

#### ClassManager contract

`ClassManager` exposes owner-backed class/subclass snapshots, completion,
primary and secondary selection commands, feature-build choices, and
multiclass resolution. Views never patch `build.classState` directly. Replacing
an existing class/subclass selection performs the approved complete-character
reset. The class associated with the new selection becomes the fresh
character's primary class, and a selected subclass is applied to that primary
slot. No secondary slot survives or is recreated by reset. Replacement is not
a slot-scoped cleanup workflow.
Exact public members are maintained in the [owner and interface boundaries](#owner-and-interface-boundaries) and
the interface-unit suite rather than duplicated here.

#### Multiclass request and contribution

Multiclass should use the same workflow pattern as other cross-domain unresolved actions.

Suggested request shape:

```json
{
  "id": "req:multiclass:tier-3:1",
  "kind": "multiclass-slot",
  "source": {
    "kind": "leveling",
    "sourceId": "tier-3:multiclass:1"
  },
  "appliedAtLevel": 5,
  "status": "pending"
}
```

Suggested contribution shape:

```json
{
  "id": "contrib:multiclass:tier-3:1",
  "kind": "multiclass-slot",
  "source": {
    "kind": "leveling",
    "sourceId": "tier-3:multiclass:1"
  },
  "appliedAtLevel": 5,
  "value": 1
}
```

Direction:

- request means the character has earned but not yet resolved a multiclass slot
- contribution means the multiclass slot has been resolved and is actively in force
- the contribution is a durable reference point and rollback anchor
- the multiclass contribution is a typed capability marker, not a scalar
  modifier; it has no scalar target and is ignored by scalar derivation
- `IEnhancementManager` preserves this existing non-scalar request/contribution
  lifecycle alongside strict scalar enhancement entries without converting one
  into the other
- the contribution should not duplicate the full class/subclass selection data
- the actual selected secondary class/subclass stays in `build.classState.secondary`

#### Resolution lifecycle

Current direction:

1. player checks the multiclass box in `Leveling`
2. `LevelingManager` submits a multiclass request through `IEnhancementManager`
3. `ClassManager` sees the pending request through `IEnhancementManager` in
   `Class / Subclass`
4. player chooses the secondary class and later the secondary subclass
5. `ClassManager` removes the original request through `IEnhancementManager`
6. `ClassManager` creates the resolved multiclass contribution through
   `IEnhancementManager`
7. `ClassManager` writes the chosen secondary class state into `build.classState.secondary`

Rollback direction:

- if the source leveling box is later unchecked or rolled back by level reduction, the multiclass request or contribution tied to that source is removed
- once the active multiclass contribution no longer exists, `ClassManager` should clear `build.classState.secondary`

#### Class-slot replacement rule

Subclass data remains dependent on the selected class, but an established class
slot is not cleaned up field by field. Replacing an existing class/subclass
selection invokes the canonical complete-character reset. The newly selected
class becomes primary, its selected subclass may populate that primary slot,
and secondary remains absent. Removing an active secondary slot after its
multiclass entitlement is rolled back also resets the character and leaves
secondary absent. This rule is enforced by `ClassManager`, not scattered view
code. Initial selection on a fresh character is normal construction and does
not trigger another reset.

A secondary placeholder created only to resolve a pending multiclass request is
not an established class selection. If the request is removed before a
secondary class/subclass is selected, `ClassManager` clears that empty
placeholder without resetting the character.

Choosing the class and subclass for that pending secondary slot is initial
construction, not replacement. Resolving its request into a contribution must
be logically atomic: synchronous owner events or reentrant reads must never see
the request removed while the slot still depends on it, and must never invoke
the complete-character reset. The existing primary character, build data,
equipment, heritage, runtime modes, and unrelated profiles remain unchanged;
only the intended secondary selection, contribution, and secondary-owned state
are added. The established-secondary replacement policy above remains unchanged.

A primary Druid alternate form and a secondary Ranger/Beastbound attached
profile are valid simultaneous state. Beastform remains a primary-profile
runtime mode with source `runtime-mode/alternateForm`; the Companion remains an
exact attached profile whose id comes from its module. Their enhancements,
actions, resources, views, persistence, and printable projections must remain
distinct and may coexist in one character document.

#### Class readiness rule for navigation

The current app direction is:

- later character-building views unlock based on completion of the primary class slot
- completion means the primary slot has both `classId` and `subclassId`
- the optional secondary multiclass slot does not create an additional global navigation requirement

So the canonical readiness interpretation should remain:

- primary class and primary subclass are required progression data
- secondary class/subclass are optional additive data once multiclass exists

#### Build completion read model

Build completion is derived guidance and must not be persisted in the character
document. `BaseManager` should provide the common default completion behavior:
an empty typed collection of missing requirement ids and a generic
`hasMissingInformation` result derived from that collection. Managers that own
required build information override the missing-requirement property using
their own domain rules.

The same capability must be exposed through one shared public manager interface
so navigation and views consume contracts rather than concrete subclasses. The
composition root may associate each build view id with its owning completion
provider. Navigation reads only `hasMissingInformation`; the owning view reads
the typed requirement ids when it must outline a specific control or section.
Do not add a completion coordinator or duplicate the underlying character
values and validation rules.

Each missing requirement affects only the build view where the user can resolve
it. A view may aggregate multiple interface-typed providers when their owned
controls are presented together in that view, but no tab remains incomplete for
work actionable only in another tab.

Required completion information includes:

- a complete primary class/subclass slot
- any required class setup owned by that class workflow
- while a canonical multiclass slot is pending or active, a complete secondary
  class/subclass slot and any required setup owned by that secondary workflow;
  these requirements affect only Class / Subclass completion guidance and do
  not extend the primary-only navigation gate
- valid ancestry/community and mixed-ancestry feature selections
- a legal starting trait spread plus any unresolved trait grants created by
  Leveling; those grants affect only Traits completion
- applied starting-item choices; buying additional equipment and selecting the
  active Runtime weapon/armor loadout remain optional and do not affect Build
  completion
- two starting Experiences plus unresolved Experience grants
- unresolved domain-card selections
- a positive remaining Leveling advancement count or an unresolved
  Leveling-local companion choice; Trait, Experience, and Domain Card requests
  created by advancement selections affect only their owning destination views

Character name is already enforced when the character is created. Portrait,
description, background answers, connection answers, reminders, notes, custom
content, and other optional narrative information do not affect completion.
Views with no required information are complete by definition. Completion
guidance does not add new navigation or Runtime blocking beyond the existing
primary class/subclass readiness gate.

#### Selection timing rule

Current direction:

- class and subclass selections do not have to be completed in one atomic action
- primary class may be selected first and primary subclass may be filled in later
- secondary multiclass class/subclass resolution may also be completed later after the entitlement exists

Important clarification:

- this is a timing rule, not a readiness rule
- the data model should therefore allow partial in-progress persisted class state
- navigation readiness still depends on completion of the primary class slot

#### Global multiclass lockout

Only one multiclass may ever be active for a character, even though Tier 3 and Tier 4 both conceptually create multiclass opportunities.

Current direction:

- only one multiclass checkbox is shown in the UI, anchored on Tier 3
- Tier 3 and Tier 4 each contribute one conceptual multiclass opportunity once unlocked
- spent opportunities are counted from selected `subclass-upgrade` choices across Tier 3 and Tier 4
- multiclass is disabled when unlocked opportunities minus spent opportunities is zero or below
- if a multiclass request or contribution already exists, the visible multiclass source remains enabled only for rollback
- if the pending request or active contribution is removed, the visible multiclass source becomes selectable again when the opportunity counter allows it

This remains a global shared-state rule for multiclass vs multiclass interactions.

The SRD exclusivity rule between `multiclass` and `subclass-upgrade` still applies, but it now keys off the conceptual tier implied by the level when multiclass was chosen:

- selecting `subclass-upgrade` reduces the shared multiclass opportunity counter
- selecting multiclass at Tier 3 levels disables Tier 3 `subclass-upgrade`
- selecting multiclass at Tier 4 levels disables Tier 4 `subclass-upgrade`
- the currently selected box must still stay enabled so rollback works

### Advancement Mapping Direction

The runtime pack's `advancement` content should map into character state and contributions through app-owned rules rather than one generic automatic transform.

#### Option-kind mapping

Suggested first-pass mapping:

##### Immediate contribution kinds

These create or remove persisted applied contributions directly when selected or unselected:

- `hit-point-slot`
- `stress-slot`
- `evasion-bonus`
- `proficiency-increase`

Suggested resolution behavior:

- increment `selectedCount`
- create/remove the corresponding contribution entries
- store created contribution ids in `optionState.contributionIds`
- append an advancement history record

##### Workflow kinds

These create durable advancement state first and only later resolve into more detailed state or contributions:

- `trait-bonus`
- `experience-bonus`
- `domain-card`
- `subclass-upgrade`
- `level-update-and-domain-card`

Suggested resolution behavior:

- increment `selectedCount`
- set `workflowState` to `requested` until enough information is available
- store structured resolution data later in `optionState.resolution`
- only create contributions when the resolved structure is clear enough to do so correctly

##### Structural progression kinds

These change what the character is allowed to do later rather than behaving like ordinary stat modifiers:

- `multiclass`

Suggested resolution behavior:

- increment `selectedCount`
- update `advancement.multiclass`
- append a multiclass claim or entitlement record
- defer actual class selection to the `Class / Subclass` slice

#### Fixed-benefit mapping

Tier fixed benefits should be recorded explicitly in advancement history even when they are not yet fully modeled as structured mechanics.

Suggested first-pass rule:

- always record the fixed-benefit text in `advancement.history`
- create applied contributions only for fixed benefits that are already mechanically clear and safely modeled

Current first-pass examples:

- fixed `+1 Proficiency` benefits should become contributions
- fixed `+1` damage-threshold gains from level-up should become contributions
- tier-achievement new Experience grants at levels `2`, `5`, and `8` should become workflow requests rather than plain text history
- trait-mark clearing text should initially be history/workflow state
- GM-generated experience text should initially be history/workflow state

This keeps durable progression state explicit without forcing premature structure onto every sentence of tier text.

### Enhancement / Contribution Model Direction

The existing pack already contains authored `enhancements[]` on many entities. Those should be treated as reusable source templates, while the app runtime should manage active applied contributions separately.

#### 1. Pack-authored enhancement template

Suggested conceptual shape:

```json
{
  "id": "broadsword-reliable",
  "name": "Reliable",
  "sourceText": "+1 to attack rolls",
  "duration": { "kind": "while_equipped" },
  "trigger": { "timing": "on_success", "event": "attack" },
  "target": { "scope": "self" },
  "effects": []
}
```

Important observation from the current pack:

- the enhancement object itself is not strongly typed by one field
- the real typing happens inside `effects[]`

#### 2. Runtime applied contribution

First-pass contribution rule:

- keep the persisted applied-contribution schema minimal
- store only what is needed to compute derived values, explain provenance, and remove effects later
- do not require every contribution to mirror the richer pack-authored enhancement shape

Suggested first-pass shape:

```json
{
  "id": "contrib-001",
  "sourceKind": "advancement",
  "sourceId": "tier-2:trait-bonus:1",
  "target": "combat.evasion",
  "mode": "add",
  "value": 1,
  "duration": "permanent"
}
```

This runtime contribution layer should be what the runtime-only `DerivedDataManager` owns.

#### Enhancement template amounts and applied contributions

Enhancement targets identify what changes. Enhancement amounts identify how much
the target changes.

Canonical template amount kinds:

- `fixed`
  - adds a fixed integer
  - examples: `+2 damage`, restore `3` Hit Points, clear `1` Stress
- `dice`
  - adds or applies the result of one or more dice
  - examples: `+1d6 damage`, restore `1d4` Hit Points, clear `1d6` Stress

Dice notation is allowed in authored templates, not in applied scalar
contributions. When a supported sustained effect requires a roll, the shared
result-entry workflow collects the player's result and materializes a fixed
contribution. Event-scoped dice modifiers remain player-managed rules text.

Canonical persisted contribution example:

```json
{
  "id": "contrib-flaming-sword-fixed",
  "sourceKind": "equipment",
  "sourceId": "custom-weapon:flaming-sword",
  "target": "combat.damage",
  "mode": "add",
  "amount": {
    "kind": "fixed",
    "value": 2
  },
  "duration": "until_removed"
}
```

Canonical dice template example:

```json
{
  "id": "healing-potion-effect",
  "target": "resource.current_hit_points",
  "mode": "add",
  "amount": {
    "kind": "dice",
    "count": 1,
    "dieSize": 4
  }
}
```

The potion example is an enhancement effect template stored on the item, not an
active contribution. When the item is used, its owning runtime command requests a
dice result, then applies the entered result to current Hit Points.

Canonical amount rules:

- every applied contribution has exactly one fixed `amount`
- `mode` is `add`, `subtract`, or `set`
- fixed amounts use `amount.value`
- dice templates use `amount.count` and `amount.dieSize`
- `count` must be a positive whole number
- `dieSize` must be one of `4`, `6`, `8`, `10`, `12`, or `20`
- a dice template is executable only when an owning runtime workflow can collect
  the result and apply the resolved fixed value

Resolution behavior:

- activated dice effects request a dice result when the owning runtime action is
  used
- example: using a potion with `1d4` healing asks the user to enter the rolled
  result, then applies that result to current Hit Points through the owning
  runtime command
- example: an effect that clears `1d6` Stress uses target
  `resource.current_stress`, mode `subtract`, and a `1d6` amount
- one-roll, one-attack, passive roll-modifier, and similar event-scoped dice
  effects remain visible rules text and do not create scalar contributions
- `DerivedDataManager` owns amount validation and interpretation, but it does not
  invent when an activated item is used
- provenance remains source-linked so details and rollback identify the exact
  weapon, item, feature, or effect

Shared runtime dice-result requests:

- dice-result requests are runtime workflow state, not enhancement data and not
  view-local data
- the same request shape should serve rest recovery, consumable use, activated
  effects, and future feature actions
- `DiceResolutionManager` is the shared owner for pending dice-result
  requests and their read models
- source managers may create a pending request, but they must not define
  manager-local request variants for the same concept
- each request should identify the source, action label, canonical dice amount,
  target, operation, and any fixed modifier such as `+ Tier`
- the request should store only the pending request and the user-entered numeric
  result needed to complete the action; it should not store a random roll made
  by the app
- completing a request must call the owning manager or owner command, which then
  updates canonical character/runtime state
- canceling a request leaves character/runtime state unchanged except for any
  explicitly approved action bookkeeping
- `DiceResolutionManager` may expose read models for pending requests and
  command methods such as create, complete, and cancel, but views must not apply
  resource changes directly
- cross-owner workflows may call a side-effect-free completion-validation query
  that resolves the exact pending request and proposed result without removing
  it. After the initiating owner prevalidates and commits its compensatable
  resource/inventory work, it completes the dice request last; any earlier
  mutation is compensated if final completion fails. Validation does not reserve
  or mutate the request, and completion revalidates the same identity/result.
- initial dice-result entry should be presented as a modal/popup so Rest,
  Equipment, and future feature flows share the same UI behavior

Compatibility rule:

- there is no old character data migration requirement for legacy numeric
  `value` contribution records
- character imports and app-facing contracts should use only the canonical
  `amount` object
- legacy numeric `value` fields in imported character enhancement records should
  be rejected or stripped rather than converted into supported data

Derived-stat mutation invariant:

- a character stat or capacity has one selected or pack-authored base value and
  one effective value computed from that base plus active canonical enhancement
  contributions
- every bonus, penalty, permanent increase, temporary adjustment, equipment
  modifier, level benefit, feature benefit, condition, and manual stat effect
  must create or remove a canonical contribution through the enhancement owner
- no feature manager, workflow manager, view, persisted feature record, or
  runtime profile may directly mutate or separately store an effective stat
- canonical source identity and duration are required so details can explain
  every active modifier and so unchecking, unequipping, expiration, removal, and
  level rollback remove the exact originating contribution
- every semantic stat family needs its own canonical target; a contribution may
  not use an unrelated target as a placeholder and rely on `targetDomain` or
  other fields to reinterpret it later
- all effective-value consumers must use the enhancement owner's calculation
  and source breakdown; they must not ignore valid contributions or recompute a
  parallel total
- choosing initial/base character data is not an enhancement, and current
  play-state counters are not derived stats; their owners may update those
  values, but any change to a maximum or other derived value still requires an
  enhancement contribution

#### Canonical scalar value maps

All numeric character values that can participate in derivation should use one
generic scalar-value addressing model. This applies only to numeric scalars; it
does not turn ids, names, selections, lists, inventory records, or other
structured character data into an open-ended value bag.

- Every singleton scalar has one generated smart-enum instance with a canonical
  key such as `trait.strength` or `combat.proficiency`.
- User-created scalar-bearing records use immutable keys generated by one
  application key factory. An Experience modifier is the first adopted
  record-scoped scalar. Feature code must not construct these keys from names,
  ids, prefixes, or other record fields.
- `CharacterManager` owns one runtime base-value index per profile. It combines
  the persisted `baseValues` entries for singleton scalars with the one
  canonical base value stored on each scalar-bearing record.
- `baseValues` is the only canonical stored representation of singleton scalar
  bases. A scalar-bearing record stores its own base once; its value is not
  duplicated into `baseValues`.
- `DerivedDataManager` exposes a parallel derived scalar map with the same keys.
  Each derived entry reports its effective value and source-linked contribution
  breakdown.
- Application consumers request canonical base values through
  `CharacterManager` and effective values or breakdowns through
  `DerivedDataManager`, always by the same `CharacterScalarKey`. A singleton
  key comes from the generated smart-enum catalog; a record-scoped key comes
  from its owning record. Consumers must not index persisted state directly or
  recompute enhancements locally.
- Base-value writes still occur through the manager that owns the relevant
  selection or build rule. Views do not receive a generic write-by-string API.
- A rule that explicitly establishes a base value updates the raw map through
  its owner. A bonus, penalty, permanent increase, equipment modifier,
  advancement benefit, feature effect, condition, or temporary adjustment is
  an enhancement contribution.
- Equipment-authored bonuses and penalties must therefore enter through
  source-linked enhancements. If equipment text explicitly establishes a base
  value rather than modifying one, the Equipment owner may select that base
  value; it must not keep a parallel effective total.
- Current play counters remain owner-controlled state. Marked Hit Points,
  marked Stress, marked Armor Slots, current Hope, Gold, quantities, and similar
  mutable counters are not scalar derivation targets merely because their stored
  representation is numeric.
- Attached runtime profiles use the same scalar keys in separate profile maps.
  Temporary modes such as Beastform modify the primary profile and do not
  introduce a separate scalar map or profile-specific target names.

`CharacterScalarKey` is the modifier-target subset of the broader effect target
catalog. Resource-change, allowance, capability, and roll-rule targets may use
their own validated constants without becoming entries in the raw/derived
scalar maps.

One language-neutral scalar-definition data file is the source of truth used by
both the pack compiler and application. Each static definition supplies its
canonical key, short display name, category, and definition kind. It contains
singleton definitions and generic record target kinds such as
`experience.modifier`; it never contains character-instance generated keys.

The TypeScript build generates shared smart-enum instances from this file
for the compiler and the application. Each generated instance registers in one static collection
and supports enumeration and key lookup, so application code and presentation
helpers do not maintain parallel constant, label, validation, or dropdown
catalogs. The deterministic generated TypeScript file is checked in as a
derived artifact, is not manually edited, and must pass a stale-generation
check. Its generated module explicitly constructs every definition so module
loading and tree-shaking cannot omit registry entries. The single-HTML build
embeds this generated code and has no runtime dependency on the shared data
file.

Conceptual shared data:

```json
{
  "definitions": [
    {
      "key": "trait.strength",
      "displayName": "Strength",
      "category": "trait",
      "definitionKind": "singleton"
    },
    {
      "key": "experience.modifier",
      "displayName": "Experience",
      "category": "experience",
      "definitionKind": "record_target"
    }
  ]
}
```

The generated registry exposes the complete collection plus typed singleton
and record-target subsets. Only a singleton definition supplies a static
`CharacterScalarKey` accepted by the scalar read APIs. A record-target
definition is valid only while a selection-requiring template is unresolved;
it must be replaced by the selected record's generated key before application.

A record target kind is not an applied record key. The owning application
manager resolves the selected record to its persisted generated key before a
contribution is created. Parser validation rules remain compiler-owned, while
generated record-key lifecycle, record resolution, base-setting rules,
operation restrictions, formatting, and runtime policy remain
application-owned. Neutral identity and display metadata in the shared file do
not make those application rules compiler rules.

There is no migration requirement for character documents created before
`baseValues`. New characters use `baseValues` for singleton bases and the
canonical scalar-bearing records for record-scoped bases. Imports using
superseded duplicated numeric fields may be rejected.

Conceptual read surfaces:

```ts
interface ICharacterManager {
  getBaseScalarValue(key: CharacterScalarKey, profileId?: string): number;
}

interface ICharacterBaseScalarSource {
  getBaseScalarProfilesSnapshot(): CharacterBaseScalarProfilesSnapshot;
}

interface CharacterBaseScalarProfilesSnapshot {
  profiles: readonly CharacterBaseScalarProfileSnapshot[];
}

interface CharacterBaseScalarProfileSnapshot {
  profileId: string;
  profileKind: RuntimeProfileKind;
  values: CharacterPlayBaseIndex;
}

interface IDerivedDataManager {
  getDerivedScalarValue(key: CharacterScalarKey, profileId?: string): number;
  getScalarBreakdown(key: CharacterScalarKey, profileId?: string): DerivedValueBreakdown;
}

interface IEnhancementManager {
  // Canonical enhancement request/contribution queries and commands,
  // template resolution, validation, batching, reconciliation, and expiration.
}
```

`ICharacterBaseScalarSource` is a privileged owner-to-owner read boundary, not
a third general scalar API. `CharacterManager` implements it and the composition
root injects it only into `DerivedDataManager`. Its one defensive atomic
snapshot enumerates every profile and the complete owner-built runtime base
index, including generated record keys when their owning collection is later
integrated. Views and ordinary managers must not receive this interface or
index its maps. They continue to use the point-read APIs above.

One concrete `DerivedDataManager` implements both `IDerivedDataManager` and
`IEnhancementManager`. The former is the effective-value read boundary; the
latter is the enhancement query/command boundary. Both operate over one
enhancement ledger, one runtime derived map, and one atomic recomputation/event
transaction. `IDerivedDataStorageManager` remains the privileged persistence
surface for that same state. No second concrete enhancement manager or copied
state is introduced.

Static constants and factory-generated record keys remain string-valued for
persistence compatibility, but app-facing calls use the closed
`CharacterScalarKey` contract rather than arbitrary strings.

#### Scalar enhancement operations

Canonical scalar contributions support three operations:

- `add` adds the resolved fixed amount
- `subtract` subtracts the resolved fixed amount
- `set` temporarily establishes the base used for derivation without mutating
  the persisted base, after which ordinary add/subtract contributions still
  apply

Rules that permanently establish normal character data should set the raw/base
value through the owning build command rather than create a permanent `set`
contribution. `set` exists for source-linked effects with a lifecycle, such as
making one trait equal another until a rest. The first adopted `set` contract
uses fixed amounts only.

Pack-authored activated templates may use a bounded scalar lookup such as
`{combat.proficiency}`. A lookup is not a live contribution amount:

- activation resolves the key through the current profile's derived scalar map
- all lookups in one activation resolve from the same pre-activation snapshot
- the returned number is materialized as an ordinary fixed contribution amount
- the fixed amount remains unchanged until that contribution expires or is
  removed
- reload and export/import preserve the resolved fixed contribution, not a live
  expression
- reactivation resolves the then-current value again

This snapshot rule intentionally avoids live formulas, dependency graphs, and
runtime value oscillation. Lookup syntax is accepted only in validated source
templates; active persisted contributions contain fixed amounts only.

#### Derived scalar recomputation lifecycle

The derived scalar map is a revisioned runtime projection, not persisted
character data. It is rebuilt or incrementally recomputed whenever authoritative
inputs change.

Relevant inputs include character creation/load, base-value changes, runtime
profile changes, contribution reconciliation, equipment activation, leveling,
feature activation/expiration, and rest completion.

- An owning command completes its base-value and contribution changes before
  derived consumers are notified.
- A validated ledger commit becomes the manager's authoritative in-memory
  query state before its persistence call can synchronously notify other
  owners. Reentrant reconciliation reads that staged state, not the previous
  ledger. Persistence failure rolls back only if no newer nested commit has
  advanced the revision.
- Events raised during one logical command accumulate a set of dirty scalar
  keys at the outer commit boundary.
- `DerivedDataManager` reads one latest complete base-index snapshot through
  `ICharacterBaseScalarSource` plus the active contribution ledger, then
  recomputes each dirty key once.
- A full character load or profile replacement performs one complete rebuild.
- The manager publishes one consolidated derived-values-changed notification
  only when base, effective, or breakdown values actually changed.
- No-op commands publish no scalar notification.
- If authoritative input changes while a recomputation is in progress, at most
  one additional pass is scheduled after the current pass.
- `DerivedDataManager` does not subscribe to its own derived-values-changed
  notification.

This is transaction/revision coalescing, not a time-based UI debounce. Bulk
source operations such as equipping an item, reconciling a feature, expiring
rest effects, or loading a character must add/remove their related
contributions through one batch operation rather than emitting once per record.

Required first-pass fields:

- `id`
  - stable contribution id used for removal and provenance
- `sourceKind`
  - broad origin such as `advancement`, `equipment`, `condition`, `item`, or `manual`
- `sourceId`
  - specific originating record such as a leveling box id
- `target`
  - the derived value being adjusted, such as `combat.evasion`, `resource.max_hit_points`, or `combat.proficiency`
- `mode`
  - scalar operation: `add`, `subtract`, or `set`
- `amount`
  - strict fixed amount describing how much the applied contribution changes
    the target; dice exists only on unresolved templates
- `duration`
  - how long the contribution lasts

#### Profile applicability

Enhancement templates and applied contributions should understand whether they
affect the primary character profile or a secondary profile, but unresolved
template-relative scopes must not leak into applied records.

This is a shared enhancement/contribution concern, not a view-specific rule. Managers and views should not duplicate primary-vs-secondary interpretation logic.

Profile applicability rules:

- missing template profile metadata means the owning manager materializes the
  primary profile id
- `profile.scope = "primary"` means the owning manager materializes the normal
  character profile id
- `profile.scope = "sourceProfile"` is template-only metadata meaning the
  runtime profile created by the source option or external rules section
- `profile.scope = "profileKind"` means the owning manager materializes one
  applied record per matching profile id
- `profile.scope = "all"` means the owning manager materializes one applied
  record per profile id only when source text clearly says the whole character
  and attached profiles are affected

Before creating an applied contribution, the owning runtime-profile or feature
manager resolves `sourceProfile` to the exact target `profileId`. The applied
contribution persists that id. `DerivedDataManager` selects the profile by exact
id and never infers source relationships from ids or provenance. Applied
requests and contributions contain only exact target ids.

Pack-authored Beastform and Companion mechanics use the same canonical
enhancement/request shapes as other pack data. Beastform scalar effects resolve
to primary; Companion effects carry secondary-profile metadata.

#### First-pass scalar and effect target catalogs

The app should use one shared constant catalog of scalar target ids for raw and
derived values and structured derived modifiers.

These target ids should be used by persisted applied contributions, runtime derivation, and UI breakdowns so every slice refers to the same values consistently.

Adding an enhanceable scalar requires adding one constant definition and its
raw/base initialization. The parallel derived map, contribution filtering,
breakdown, and generic read methods must then work without target-specific
consumer arithmetic.

Suggested first-pass scalar key ids:

- `trait.agility`
- `trait.strength`
- `trait.finesse`
- `trait.instinct`
- `trait.presence`
- `trait.knowledge`
- `combat.evasion`
- `combat.attack_roll`
- `combat.damage`
- `combat.armor_score`
- `combat.proficiency`
- `combat.spellcast`
- `resource.max_hit_points`
- `resource.max_stress`
- `resource.max_hope`
- `resource.max_armor_slots`

Current mutable resources are not scalar-map entries. They remain state owned by
their domain managers, but activated enhancement templates may address them
through a separate resource-change target catalog:

- `resource.current_hit_points`
- `resource.current_stress`
- `resource.current_armor_slots`
- `resource.hope`

Why these targets:

- the scalar keys cover structured modifier stats and owner-backed capacities
  that may need a derivation breakdown
- the separate resource-change targets let activated effects request changes to
  current state without treating mutable counters as derived scalars

First-pass boundary rule:

- use scalar keys for numeric values or structured modifiers the app may derive
  and explain through contributions
- use resource-change targets only for commands that change owner-controlled
  current state
- do not use this target catalog for workflow entitlements such as multiclass access, subclass unlocks, or domain-card eligibility
- those remain ordinary character state or request/workflow state rather than numeric derived targets

Allowed first-pass `duration` values:

- `permanent`
- `until_short_rest`
- `until_long_rest`
- `until_removed`
- `conditional`

Examples:

- leveling bonuses should usually use `permanent`
- runtime effects may use `until_short_rest`, `until_long_rest`, or `until_removed`
- `conditional` is reserved for later cases such as while-equipped or other non-rest conditions

`EffectsManager` owns activation validation, minimal spent-use state,
recharge, and the commands that activate or manually end pack-authored runtime
effects. `EffectsManager` persists the selected option ids for each
currently active action so sustained options without automated mechanics still
have a visible, reload-safe selection. `DerivedDataManager` remains the sole
canonical owner of numeric targets, resolved fixed amounts, contribution
provenance, duration, and rest-driven expiration. Runtime action state must not
copy targets, contribution ids, resolved amounts, or enhancement details. Rest
completion remains owned by `RestManager`, which notifies the runtime-effects
owner through the approved event/command boundary so applicable activations end
and spent uses recharge.

`FeatureActionSourceKind` is closed to `class`, `subclass`, and
`subsystem_training`. `ILevelingManager` exposes selected subsystem action
sources through `getSelectedSubsystemRuntimeActionSources()`. Each transient
read row contains the exact profile, module, option, and repeated-box identity
plus its pack-authored action definition; unselected or rolled-back boxes are
absent. A canonical source factory derives one stable `sourceId` from that exact
identity for runtime-action persistence and provenance. The definition and its
labels are never copied into character state.

Runtime-action expiration is separate from contribution `duration` and from
usage recharge. Its closed values are `manual`, `scene`, `next_rest`, and
`next_long_rest`. Either completed rest clears active `scene` and `next_rest`
records; a long rest additionally clears `next_long_rest`. Manual End handles
earlier scene/event endings. Recharging a usage counter does not by itself end
an active `manual` record. Runtime-module modes such as Beastform retain their
own lifecycle and are not runtime-action records.

The strict persisted activation record is:

```json
{
  "sourceKind": "subclass",
  "sourceId": "warden-of-the-elements",
  "actionId": "elemental-incarnation",
  "profileId": "primary",
  "selectedOptionIds": ["air"]
}
```

An action with compiler-owned `advancingDie` metadata may also store an
optional integer `dieFace` on this activation record. This is the player's
current die face, not a copy of its enhancement or target. The pack supplies
ordered level/die-size rows and a validated Damage target. The action has one
option with no independent enhancements or outcomes.

For Unstoppable, activation starts at 1. `EffectsManager` owns Advance Die,
which increments the face and replaces the same profile-specific Enhancement
source batch. That sourced bonus adds the face exactly once to displayed weapon
damage and appears in weapon details. Advancing past the current die size uses
the existing End Effect lifecycle. Ending or resting clears the activation and
its bonus. Short rest does not refund its use. Long rest recharges it. Level 5
expands the die from d4 to d6. Lowering the level with a face above the new
maximum ends the action without refunding the spent use.

An older active record without `dieFace` starts at 1 and restores its sourced
bonus once usable current rules are available. Missing rules preserve saved
activation state. Repeated reads do not add duplicate contributions. The Sheet
owns no die mechanics, and PDF output shows the face without action controls.
Incoming physical damage reduction, condition immunity, and the qualifying
damage-roll event remain player-managed.

Advancing-die contributions use the ledger's `until_removed` lifetime so
`EffectsManager` can end the activation and remove its exact source batch
together. The action still exposes its authored scene/rest expiration. With
usable rules, reconciliation repairs an older active batch's duration or
missing bonus without duplicating it. Generic action contributions keep their
normal ledger-driven expiration.

At rest completion, the runtime-effects owner batches activation expiry and
use recharge in one runtime update and removes expired die sources in one
Enhancement command. A failed runtime or ledger write restores the previous
runtime, including spent uses. Character storage validates and persists the
candidate document before replacing its in-memory state, rebuilding base
indexes, or publishing a change, so a failed cache write leaves those unchanged.

The tuple of `sourceKind`, `sourceId`, `actionId`, and `profileId` is unique.
`selectedOptionIds` is nonempty, unique, and stored in canonical pack option
order. The action's duration is read from the owned pack action and is not
copied into character data. An activation exists for every selected sustained
option whether or not that option creates mechanical contributions.

The strict persisted usage record is:

```json
{
  "sourceKind": "subclass",
  "sourceId": "elemental-origin",
  "actionId": "transcendence",
  "profileId": "primary",
  "spentUses": 1
}
```

`sourceKind` is `class`, `subclass`, or `subsystem_training`. The tuple of
`sourceKind`, `sourceId`, `actionId`, and `profileId` is unique. Only positive
`spentUses` records are stored; absence means zero. Recharge metadata is read
from the owned pack action and is not copied into character data.

Optional later-growth fields:

- `sourceLabel`
- `templateRef`
- `metadata`
- richer effect structures for non-simple modifiers

If an applied contribution can be expressed as a simple numeric adjustment, use
a fixed amount. If an eligible sustained rule explicitly rolls dice, preserve a
dice template until activation, collect the result through the shared workflow,
and then create a fixed contribution.

More complex pack-authored enhancements can later expand into richer runtime structures only when the app actually needs them.

Example simple modifier:

```json
{
  "id": "contrib-001",
  "sourceKind": "advancement",
  "sourceId": "tier-2:trait-bonus:1",
  "target": "combat.evasion",
  "mode": "add",
  "amount": { "kind": "fixed", "value": 1 },
  "duration": "permanent"
}
```

Persisted-state rule for contributions:

- applied contributions that currently affect the character should be part of persisted character data
- that includes durable advancement-derived contributions and temporary runtime effects alike
- import/export should preserve those contributions, not rebuild them only from transient in-memory state

Level rollback rule for contributions:

- every leveling-originated contribution should record `appliedAtLevel`
- if character level is lowered, remove every contribution where `appliedAtLevel > newLevel`
- this must work both for one-level decreases and for direct jumps such as level 4 to level 2

#### Character-document placement

For the first implementation pass, persisted derived-data request records and persisted applied contributions should live directly in the character document under a dedicated top-level collection.

Suggested direction:

```json
{
  "enhancements": {
    "requests": [],
    "contributions": []
  }
}
```

This keeps the boundary explicit:

- character data remains the source of truth for what currently affects the character
- unresolved derived-data requests can survive reload, import, and export while still pending
- `DerivedDataManager` manages the active `requests` and `contributions` collections
- local restore, import, and export preserve those same collections unchanged

Coordination rule:

- the derived-data request and contribution collections are persisted character-data concerns
- but cross-domain updates to those collections should still be coordinated through the app event bus by default
- for example, `Leveling` should remain authoritative over advancement selection state and submit or cancel derived-data requests through the system boundary, rather than directly coupling its view logic to enhancement-ledger internals

### Event Contract Direction

The first `Leveling` to enhancement integration should use an event-bus request model rather than direct manager reach-through.

Final first-pass event names:

- `derived-data:requests-changed`
  - fired whenever pending requests are added, removed, or otherwise changed
- `derived-data:contributions-changed`
  - fired whenever applied contribution data changes
- `derived-data:values-changed`
  - fired once after a coalesced scalar recomputation when one or more raw or
    effective values changed; its named payload carries the scalar revision and
    changed keys

Consumers should treat these as general state-changed notifications and query `DerivedDataManager` for current state rather than expecting rich event-specific payload contracts.

Suggested direction:

- `Leveling` owns advancement selection state
- after that state changes, `Leveling` emits a request record for the affected advancement source
- `DerivedDataManager` stores that request in the centralized queue
- if the request can be handled immediately, `DerivedDataManager` creates the persisted contribution entries and removes the request from the queue
- otherwise a general pending-requests-changed event is broadcast
- another owning slice such as `Traits` or `Domains / Cards` can query for pending requests it knows how to resolve
- once another slice supplies the missing value, `DerivedDataManager` creates the persisted contribution entries and removes the original request from the queue
- normal state consumers then react to the resulting derived-data and enhancement-state change notifications

Suggested request payload shape:

```json
{
  "sourceKind": "advancement",
  "sourceId": "tier-2:trait-bonus:1",
  "sourceLabel": "Tier 2 Trait Bonus",
  "request": {
    "id": "request-001",
    "requestKind": "trait-bonus",
    "status": "pending",
    "targetDomain": "traits",
    "createdAt": "..."
  }
}
```

This same request model should cover the remaining leveling-owned Experience workflows:

- tier-achievement `new-experience` grants at levels `2`, `5`, and `8`
- checkbox-driven `experience-bonus` requests that choose existing Experiences
  and resolve into source-linked contributions targeting each selected
  Experience's generated modifier key

By contrast, per-level damage-threshold increases should be treated as immediate leveling contributions, because they do not require a downstream choice from another slice.

Suggested leveling-specific examples:

```json
{
  "id": "request-experience-002",
  "sourceKind": "leveling",
  "sourceId": "level:2:tier-achievement:new-experience:1",
  "requestKind": "new-experience",
  "targetDomain": "experiences",
  "workflowState": "requested",
  "appliedAtLevel": 2,
  "payload": {
    "startingModifier": 2,
    "grantCount": 1
  }
}
```

`new-experience` should behave similarly to domain-card requests in one important way:

- `LevelingManager` creates the request
- `ExperiencesManager` resolves it
- the resolved Experience entry must stay linked to the granting source so rollback can remove the correct entry later

Unlike domain cards, the user is creating the Experience entry rather than choosing a pack-authored record.

```json
{
  "id": "request-experience-bonus-001",
  "sourceKind": "leveling",
  "sourceId": "tier:2:option:experience-bonus:1",
  "requestKind": "experience-bonus",
  "targetDomain": "experiences",
  "workflowState": "requested",
  "appliedAtLevel": 3,
  "payload": {
    "chooseCount": 2,
    "bonusAmount": 1
  }
}
```

`experience-bonus` should behave differently from `new-experience` once resolved:

- the request still asks the Experience-owning slice to choose which two Experience entries are being advanced
- `ExperiencesManager` resolves those selected record ids to their immutable
  modifier keys
- the resulting applied effects are source-linked contributions targeting the
  two selected keys rather than persisted rewrites of either base modifier
- rollback removes the exact contributions created for that request source

```json
{
  "id": "contribution-threshold-003",
  "sourceKind": "leveling",
  "sourceId": "level:3:damage-threshold:+1",
  "appliedAtLevel": 3,
  "targetType": "damage-thresholds",
  "modifier": {
    "mode": "add",
    "value": 1
  }
}
```

This is intentionally a centralized unresolved-request record, not a low-level imperative command. That keeps queueing logic in one place while preserving source-slice authority over why the request exists.

Suggested minimal persisted request shape:

```json
{
  "id": "request-001",
  "sourceKind": "advancement",
  "sourceId": "tier-2:trait-bonus:1",
  "requestKind": "trait-bonus",
  "targetDomain": "traits",
  "status": "pending",
  "resolution": null
}
```

Required first-pass request fields:

- `id`
- `sourceKind`
- `sourceId`
- `requestKind`
- `targetDomain`
- `status`
- `resolution`
- `appliedAtLevel`

That is enough to identify who created the request, what kind of follow-up it needs, who can resolve it, and whether it is still pending.

Level rollback rule for requests:

- every leveling-originated request should record `appliedAtLevel`
- if character level is lowered, remove every pending request where `appliedAtLevel > newLevel`
- this must work both for one-level decreases and for direct jumps such as level 4 to level 2

Lifecycle rule:

- requests are temporary workflow records, not derivation inputs
- derived numbers should be computed only from `contributions[]`
- if a request is fulfilled immediately, convert it into contribution entries and remove the request
- if a request is fulfilled later by another slice, convert it into contribution entries and remove the original request

#### Effect direction

The current pack suggests a useful first set of effect variants:

- `modifier`
- `roll_rule`
- `resource_cost`
- `extra_target`
- `capability`
- `alternate_profile`

Those should remain the starting point for the runtime contract as well.

#### Authority split

- pack entities provide reusable enhancement templates
- runtime managers submit, resolve, or cancel derived-data requests and create/remove active applied contributions through the shared boundary
- `DerivedDataManager` stores and queries both centralized requests and active contributions
- domain managers remain the authority for why a contribution exists

Important runtime modeling rule:

- base character state is persisted
- pending request records that affect the character are persisted while unresolved
- active contributions are persisted
- final derived values are runtime-only computed data and should not become a separate persisted dataset by default

So the runtime split is:

- `CharacterManager` owns persisted character state
- `PackManager` owns pack/reference data
- `DerivedDataManager` owns centralized request handling, active contribution reconciliation, and effective-value interpretation

For advancement specifically:

- `Leveling` owns the authoritative checkbox/selection state
- checking or unchecking advancement choices creates, resolves, or removes the corresponding request/contribution records
- those contributions are durable consequences of advancement state, not ordinary runtime-removable buffs

### Leveling and Class Relationship

The current rules direction and pack structure support the same conclusion:

- `Leveling` should be designed before `Class / Subclass`
- multiclass is fundamentally an advancement choice, not a class-first choice
- `Leveling` should unlock or grant multiclass/class-selection entitlements
- `Class / Subclass` should later resolve those entitlements into actual class choices

### Equipment data and projection

The [compiler design](pack-compiler-architecture.md#canonical-pack-contract)
and the TypeScript pack contracts define the complete canonical catalog. This
section describes the equipment data the app consumes.

#### Weapon definition

The app uses the same structured `attackTrait` and
`damage` contract to pack and persisted custom weapons. Fresh-character custom
creation/edit commands must produce that structure; retain no authoritative
custom `traitId` or `damage.die` representation. No old custom-data migration
or dual runtime model is required. Existing editor controls can translate their
fixed-trait/single-die inputs at the input boundary without layout redesign;
read models format structured values for display. Parsing bounded user input
at that boundary is distinct from interpreting weapon rules prose at runtime.
Reuse existing optional custom tier/burden semantics and owning validation.

This invented weapon illustrates the data structure. Its text is an original
example, not an entry from the imported rules catalog.

```json
{
  "id": "training-foil",
  "name": "Training Foil",
  "slot": "primary",
  "attackTrait": {
    "kind": "fixed",
    "traitId": "presence"
  },
  "range": "melee",
  "damage": {
    "terms": [
      {
        "die": "d8",
        "dicePerProficiency": 1
      }
    ],
    "modifier": 0,
    "type": "physical"
  },
  "burden": "one-handed",
  "features": [
    {
      "name": "Practice Sweep",
      "text": "An invented practice maneuver uses the extra-target action shown below."
    }
  ],
  "enhancements": [
    {
      "id": "training-foil-practice-sweep",
      "name": "Practice Sweep",
      "sourceText": "An invented practice maneuver uses the extra-target action shown below.",
      "trigger": { "timing": "activated" },
      "effects": [
        { "type": "resource_cost", "resource": "stress", "amount": 1 },
        { "type": "extra_target", "scope": "within_weapon_range", "value": 1 }
      ]
    }
  ]
}
```

SRD 2 pack builds use one structured weapon attack/damage contract rather than
mixing legacy display strings with a special compound format:

- `attackTrait.kind = fixed` carries one canonical `traitId`
- `attackTrait.kind = any` means the player may choose any character trait for
  each attack and requires no persisted one-time selection
- `attackTrait.kind = spellcast` preserves an authored Spellcast attack and
  carries no `traitId`. Resolve it through the character's selected subclass
  Spellcast trait context, including the existing choice between differing
  multiclass Spellcast traits. It is neither a fixed trait nor any character
  trait; preserve ordinary magic-weapon eligibility rules.
- `damage.terms[]` contains every die term; `dicePerProficiency` is the count of
  that die contributed by each point of current Proficiency
- `damage.modifier` is the authored fixed numeric modifier and defaults to zero
- presentation formats the complete expression from the structured terms; it
  must not parse or rewrite an authored damage string at runtime

For example, Brawler's Strike uses `attackTrait: { "kind": "any" }` and two
terms, one `d8` and one `d6`, each with `dicePerProficiency: 1`. At Proficiency
2 its displayed expression is `2d8 + 2d6 physical`.

Pack-authored features may grant equipment conditionally through a generic
equipment reference:

```json
{
  "equipmentGrants": [
    {
      "id": "brawler-i-am-the-weapon-strike",
      "kind": "weapon",
      "equipmentId": "brawlers-strike",
      "condition": { "kind": "no_active_weapons" },
      "effectiveSlot": "primary"
    }
  ]
}
```

The referenced weapon remains a normal canonical `weapons[]` record.
`EquipmentManager` composes a qualifying grant into effective active equipment;
it does not copy the granted weapon into persisted inventory. When the condition
stops matching, the effective grant and its ordinary equipment enhancement
sources disappear through normal reconciliation. Conditions are closed,
validated pack values and must never be inferred from a class or feature id.

Read boundaries expose typed canonical `attackTrait` and structured
`damage` on equipment catalog entries for formatting, and typed
`equipmentGrants` on class-feature pack read models. Existing display strings
are formatted read-model output, not a second authoritative weapon format.

An optional readonly `sourceGranted: true` marks only a currently projected,
qualifying grant row in effective catalog/runtime equipment read models. It is
not persisted and does not globally classify every referenced canonical weapon
as grant-only. Projected rows cannot be acquired, removed, or unequipped as
grant mutations. Ordinary acquired entries remain independently controllable,
even when they reference the same canonical weapon.

Canonical catalog acquisition by weapon id may create an independent ordinary
inventory entry even while that weapon is projected. It does not acquire or
copy the grant row. Grant-row UI actions must not present that command as an
acquire/remove/unequip operation on the transient grant.

Evaluate `no_active_weapons` against persisted active primary, secondary, and
non-slot weapons, excluding projected grants themselves. `getEquipmentState`
continues to return persisted inventory; effective grants are transient.
Use the existing event bus and standard character/pack hooks to reconcile
effective equipment sources on class, pack, or equipment changes, with a
reentrancy guard and one enhancement-owner batch. Identical inputs are a no-op;
do not introduce grant persistence, event storms, or an alternate effect store.

`IEnhancementManager.reconcileSourceContributionBatches` accepts a nonempty
`{ sourceKind, sourceSystem }` scope and readonly existing
`EnhancementContributionRequest` batches. Equipment passive reconciliation uses
`{ sourceKind: 'equipment', sourceSystem: 'equipment-passive' }`. Validate unique
source ids and every contribution's batch kind/id and scoped system before
atomically replacing contributions in that scope. Preserve contributions outside
the scope and all requests, including equipment action requests. An empty batch
list clears scoped passive contributions; identical results are a no-op. The
existing single-source API remains available. Equipment uses this enhancement
owner boundary rather than writing directly to derived-data storage.

Brawler's Strike declares the source-backed primary slot but omits `tier` and
`burden`, which are not supplied by its feature or guide. Do not invent a tier
or handedness. An absent burden imposes no secondary-weapon blocking rule;
the grant's `no_active_weapons` condition independently controls availability.

Weapons occupy their declared `slot` by default. The weapon `slot` still
identifies whether a normal weapon equips as primary or secondary, and `burden`
identifies whether a primary weapon blocks secondary weapon use.

Some pack entries may be represented in the weapon collection even though they
do not actually occupy a primary or secondary weapon slot during play, such as
wheelchair or vehicle-style entries. Those exceptions should use an optional
field that appears only when needed:

```json
{
  "doesNotOccupyWeaponSlot": true
}
```

Runtime equipment logic should treat absence of this field as normal slot
occupancy. The app should not infer this exception from display names or local
view logic. If the pack compiler must create this field for SRD exceptions, it
should do so through a centralized exception mapping.

#### Armor definition

```json
{
  "id": "gambeson-armor",
  "name": "Gambeson Armor",
  "baseThresholds": {
    "major": 5,
    "severe": 11
  },
  "armorScore": 3,
  "armorSlots": 3,
  "features": [
    {
      "name": "Flexible",
      "text": "+1 to Evasion"
    }
  ],
  "enhancements": [
    {
      "id": "gambeson-armor-flexible",
      "name": "Flexible",
      "sourceText": "+1 to Evasion",
      "duration": { "kind": "while_equipped" },
      "effects": [
        { "type": "modifier", "stat": "evasion", "value": 1 }
      ]
    }
  ]
}
```

Note: this document prefers storing armor’s authored threshold values as canonical armor data, leaving final derived thresholds to app logic, for example by adding character level during character creation or play.

### Notes / Background State

The Notes / Background slice stores narrative and table-reference data that is
authored by the user and not owned by another character-building view.

Canonical shape:

```json
{
  "notes": [
    {
      "profileId": "profile:primary",
      "description": "",
      "backgroundAnswers": [
        {
          "id": "background-answer:1",
          "prompt": "What did you leave behind?",
          "answer": ""
        }
      ],
      "connections": [
        {
          "id": "connection:1",
          "characterName": "",
          "prompt": "How are you connected?",
          "description": ""
        }
      ],
      "sessionNotes": [
        {
          "id": "session-note:1",
          "text": "Found the blue key under the old chapel.",
          "createdAt": "2026-06-20T00:00:00.000Z",
          "updatedAt": "2026-06-20T00:00:00.000Z"
        }
      ],
      "freeform": "",
      "portrait": {
        "mimeType": "image/webp",
        "dataUrl": "data:image/webp;base64,...",
        "updatedAt": "2026-06-19T00:00:00.000Z"
      }
    }
  ]
}
```

Notes:

- `notes` is one canonical collection using the same profile-scoping convention
  as `experiences`; every `IProfileNotesState` record carries an exact
  `profileId`
- a profile has at most one Notes record; duplicate profile ids are invalid
- the primary Notes record uses the character's actual primary profile id, not
  a separately hard-coded identity; the example id above is illustrative only
- a missing eligible profile record reads as an empty Notes state without
  persisting anything; the first accepted Notes mutation creates that profile's
  record through `INotesManager`
- every Notes read and command requires exact `profileId`; remove unscoped
  overloads, aliases, and the old singular storage path, and have existing
  primary consumers pass the actual primary profile id
- strict import/cache validation accepts only the canonical collection shape;
  per the accepted project decision, the application does not migrate or retain
  compatibility with the prior singular Notes object
- `description` is the character description, not the character name
- character name remains owned by metadata/settings and is not editable in the
  Notes / Background view
- pronouns are not stored in this slice
- background answers and connections use stable ids so rows can be edited,
  reordered, and removed safely
- active Transformation questions join the existing pack-authored background
  prompt catalog using source-qualified stable ids; their answers remain normal
  `backgroundAnswers` records and require no new persisted collection
- Transformation questions are optional and do not create pending-work or
  character-completion requirements
- when a Transformation is cleared or replaced, previously answered prompts
  remain readable as character background history; unanswered inactive prompts
  need not remain in the active prompt list
- prompt text is stored with user answers so exported character files remain
  understandable without an active guide open
- `sessionNotes` stores small user-authored highlights from play sessions
- session notes use stable ids so entries can be edited and deleted safely
- session notes store `createdAt` as the note date shown to the user
- session notes do not have a separate user-editable date in the first pass
- editing a session note updates `updatedAt` but does not change `createdAt`
- `freeform` is reminder/scratchpad text, not the primary session notes list
- `portrait` is optional and may be `null`
- portrait data is cosmetic and must not affect rules, derived values, or
  runtime mechanics
- the Runtime `Character Info` tab may display `description` and `portrait` as
  read-only reference content, but editing/upload/removal remains owned by
  Notes / Background
- portrait image data should be resized/compressed before storage and stored as
  bounded text data such as a Base64 data URL
- portrait compression should resize the longest side to 512px, prefer WebP
  with JPEG fallback, target about 0.75 quality, and reject final stored data
  URLs over 300 KB
- text fields should use generous soft limits or warnings rather than hard
  blocking limits unless a hard limit is needed for data safety

### Character File Shape

A first-pass character file might look like this:

```json
{
  "meta": {},
  "identity": {},
  "heritage": {},
  "traits": {},
  "progression": {},
  "experiences": [],
  "notes": [],
  "equipment": {},
  "inventory": {},
  "cards": {},
  "derived": {},
  "resources": {},
  "runtime": {},
  "activeEffects": []
}
```

### Character Experiences

Experiences are character-authored build data. They should live in character data, not in the active pack.

The SRD grants two starting Experiences during character creation, each with the starting/base Experience modifier. The app should treat the Experience text itself as user-authored, while the final modifier is derived from the base modifier plus active Experience-related contributions.

Suggested first-pass container:

```json
{
  "build": {
    "experiences": [
      {
        "id": "bodyguard",
        "profileId": "primary",
        "modifierKey": "experience-modifier:550e8400-e29b-41d4-a716-446655440000",
        "name": "Bodyguard",
        "baseModifier": 2,
        "description": "",
        "sourceKind": "starting",
        "sourceId": "starting:experience:1"
      }
    ]
  }
}
```

Experience entries should store:

- stable `id`
- required exact `profileId`
- immutable, unique `modifierKey` created by the centralized scalar-key factory
- user-facing `name`
- numeric `baseModifier`
- optional `description`
- `sourceKind`
- `sourceId`
- optional request linkage when the Experience resolves a leveling request

Experience names should be unique within their exact profile. Blank names and
duplicates in the same profile should be rejected by manager validation. The
same display name may exist in independent profiles.

Users may delete any Experience. Deleting a starting Experience does not need special rollback behavior; it simply lowers the starting completion count so the view can tell the user another starting Experience is needed.

The generated key is opaque application data. The centralized factory creates
an Experience modifier namespace plus a UUID and is the only code allowed to
validate that representation. Other application code must not parse the
namespace or UUID. The key is never entered or edited by the user, derived from
the Experience name, or reconstructed by a consumer. Export/import preserves
it. Import validation rejects missing, malformed, or duplicate generated keys
rather than inventing replacement identities.

Each Experience stores its base modifier once, but not its final modifier. The
displayed modifier is resolved through the scalar read boundary using that
Experience's `modifierKey`.

First-pass modifier direction:

- starting/base Experience modifier is `+2`
- `experience-bonus` leveling results become source-linked contributions
  targeting the selected Experience records' generated modifier keys
- each Experience row may therefore display a different effective modifier

The Experiences manager/view model should expose user-facing counters derived from character data and pending requests:

- starting Experiences complete count
- starting Experiences required count, initially `2`
- remaining starting Experiences needed
- pending Experience request count

Experience request handling should use the existing derived/enhancement mechanism:

- `LevelingManager` creates `new-experience` requests for tier-achievement Experience grants
- `LevelingManager` creates `experience-bonus` requests for advancement options that improve Experiences
- `DerivedDataManager` stores those pending requests and resolved contributions
- `ExperiencesManager` queries and resolves requests with
  `targetDomain: "experiences"`
- selection commands identify Experiences by stable record id;
  `ExperiencesManager` resolves each selected record to its `modifierKey`
  before requesting contribution creation
- resolved Experience entries and contributions must stay source-linked so rollback can remove the correct data when level is reduced or an originating checkbox is unchecked

`ExperiencesManager` owns one canonical profile-scoped collection and its
scalar-key lifecycle. Primary and attached profiles use identical creation,
editing, deletion, validation, capacity, generated-key, request-resolution, and
enhancement behavior. Creating a record requires an exact existing profile id
and generates its key once. Renaming preserves the key. Deleting a record must
remove its source-linked modifier contributions as part of the same owner
command, or reject the deletion if safe cleanup cannot be proven; dangling
contributions are invalid state. No attached-profile Experience type or second
collection is permitted.

`profileId` is the complete Experience-profile discriminator. Existing
primary/runtime-profile reads provide the ids and labels needed by the view;
the application must not introduce an Experience-specific profile descriptor
or duplicate profile registry. Companion source removal caused by replacing a
class or subclass uses the existing complete-character initialization/reset
command. The selected class becomes primary and secondary remains absent.
Because the reset clears the entire previous character document, Experiences
and enhancement entries do not
need profile-specific deletion APIs or cross-owner compensation. The
application does not offer an independent delete-Companion command while its
owning class/subclass remains selected.

`CharacterManager` builds each profile's runtime base-value index from that
profile's singleton `baseValues` plus scalar-bearing records such as Experiences
whose `profileId` matches exactly. That index is derived runtime state, not a
persisted copy. Views enumerate Experiences through `ExperiencesManager` with
an exact profile id; they do not inspect the index or manufacture keys.

The required two starting Companion Experiences are ordinary Companion-profile
records with base modifier +2. At the fixed tier achievements for levels 2, 5,
and 8, `LevelingManager` creates independent, profile-qualified
`new-experience` requests for the primary profile and each currently eligible
attached subsystem profile from the same canonical reconciliation. Resolving
the primary request does not create or change an attached-profile request, and
resolving an attached-profile request does not change the primary request.
`IClassFeatureManager` must not infer progression from an
`experiences:created` notification. Pending and resolved requests persist
across reload and retain stable source identity so level rollback removes the
exact primary and attached-profile work without duplication.

The Experiences view should be added before Custom Content in the UI flow because it is part of normal character creation, while Custom Content is out-of-band user-authored material.

### Character-side Reference Principle

Character data should generally store references to pack entities rather than copying their definitions.

Examples:

- `classId`
- `subclassId`
- `primaryWeaponId`
- `secondaryWeaponId`
- `armorId`
- `domainCardIds[]`
- `classFeatureIds[]`

This keeps the character file smaller, more portable, and more compatible with pack validation.

### Suggested Character Sections

#### Heritage

`heritage` should be persisted character data.

It should not be a single text field. The first-pass shape should support both standard ancestry and mixed ancestry from the beginning.

Suggested shape:

```json
{
  "heritage": {
    "ancestryMode": "standard",
    "primaryAncestryId": "clank",
    "secondaryAncestryId": null,
    "selectedAncestryFeatureIds": [
      "clank-purposeful-design",
      "clank-efficient"
    ],
    "communityId": "highborne",
    "transformationId": null
  }
}
```

Notes:

- `ancestryMode` should start with:
  - `standard`
  - `mixed`
- `primaryAncestryId` is always the main ancestry reference
- `secondaryAncestryId` is only populated when `ancestryMode` is `mixed`
- `selectedAncestryFeatureIds[]` stores the actual ancestry-feature outcome so mixed ancestry remains explicit and export-safe
- `communityId` stores the chosen community reference
- `transformationId` optionally references one active-pack Transformation; null
  means the character has none

Direction:

- ancestry and community ids should reference active pack entities rather than copying pack text into character data
- the view should remain compact and text-first, but the data model must support mixed ancestry cleanly
- community remains a single choice
- Transformation remains an optional single choice independent of class,
  subclass, multiclass slots, and domain-card loadout
- ancestry may be either one ancestry with its two features or a mixed selection resolved through explicit chosen feature ids
- the UI should expose mixed ancestry through an explicit checkbox rather than hiding it inside a mode selector
- when `ancestryMode` is `standard`, `selectedAncestryFeatureIds[]` should contain both features from the selected ancestry
- when `ancestryMode` is `mixed`, `selectedAncestryFeatureIds[]` should contain one feature from `primaryAncestryId` and one feature from `secondaryAncestryId`
- this slice should be owned by a dedicated `HeritageManager`
- `HeritageManager` enforces at most one Transformation and exposes its features
  as another heritage feature source; it does not interpret or apply those
  features itself
- clearing or replacing a Transformation removes its active feature/effect
  sources through the existing owning managers; answered narrative prompts
  remain ordinary background history rather than being silently destroyed
- ancestry/community completion should not introduce new navigation gating beyond the existing reachability rules for later character-building views

#### Traits

The primary runtime profile's `baseValues` map stores the character's assigned
base traits using the canonical trait scalar keys.

Suggested shape:

```json
{
  "baseValues": {
    "trait.agility": 0,
    "trait.strength": 0,
    "trait.finesse": 0,
    "trait.instinct": 0,
    "trait.presence": 0,
    "trait.knowledge": 0
  }
}
```

Direction:

- `baseValues` is the only stored copy of manually assigned base trait values
- leveling bonuses should not be copied into `baseValues`; they remain derived contributions
- effective trait totals should be computed from:
  - base trait values in the primary profile's `baseValues`
  - leveling-derived trait bonuses
- other external contributions when present
- class-authored `suggestedTraits` remain optional guidance data, not mandatory persisted workflow state
- changing the primary class runs the complete new-character reset, so the
  prior base-trait assignment disappears with all other prior character data;
  the newly applied class supplies the applicable suggestions
- if the player uses `Apply class suggestions`, it should overwrite the current base trait assignment rather than partially merge into it
- the `Traits` view should allow direct table editing of base values rather than forcing a separate wizard-like assignment flow
- base-trait legality should be enforced through validation feedback rather than by locking the inputs during intermediate edits
- pending `trait-bonus` requests from `Leveling` should be resolved inside the `Traits` slice, one request at a time
- resolving a pending `trait-bonus` request should not mutate `baseValues`
  directly; it should create concrete derived trait contributions for the
  selected trait targets
- direct edits and class-suggestion application write the complete affected
  base-trait batch through the privileged typed CharacterManager scalar-write
  boundary; callers never read or replace `baseValues` directly
- resolving one trait-bonus request into its two fixed contributions is an
  atomic `IEnhancementManager` operation: all inputs are validated before the
  request is removed, and no partial contribution set is persisted or emitted
- sequential request resolution matters because one resolved request may lock out trait choices for the next request
- the `Traits` slice should also expose a breakdown surface for final trait values so the UI can explain specific contribution sources, including equipment-derived modifiers when present
- the `Traits` slice should be owned by a dedicated `TraitsManager`

#### Equipment

```json
{
  "availableWeaponIds": ["rapier", "small-dagger"],
  "availableArmors": [
    {
      "armorId": "gambeson-armor",
      "markedSlots": 0
    }
  ],
  "availableItems": [
    {
      "itemId": "health-potion",
      "quantity": 2
    }
  ],
  "equipped": {
    "primaryWeaponId": "rapier",
    "secondaryWeaponId": "small-dagger",
    "armorId": "gambeson-armor",
    "activeNonSlotWeaponIds": []
  }
}
```

This section should contain references or character-owned item state, not copied weapon, armor, or item definitions.

First-pass equipment state should be pack-backed:

- `availableWeaponIds` references pack `weapons[]` entries the character has available
- `availableArmors[]` is the canonical owned-armor collection; each typed record
  references one pack `armors[]` entry by `armorId` and stores that armor's
  non-negative integer `markedSlots`
- `availableItems[]` references pack `items[]` entries the character has available and stores quantity
- `equipped.primaryWeaponId` references an available weapon currently active as primary
- `equipped.secondaryWeaponId` references an available weapon currently active as secondary
- `equipped.armorId` references an available armor currently active
- `equipped.activeNonSlotWeaponIds[]` references acquired weapon entries that are
  active but do not occupy a primary or secondary weapon slot

When the player adds a slot-occupying weapon or armor from the Equipment
catalog or through Add Starting Items, `EquipmentManager` may fill its empty
slot as part of acquisition. Automatic equipping preserves the current
loadout and observes two-handed restrictions in both directions. Each starting
weapon or armor grant is checked against its own slot.

Armor Slot state is equipment-owned runtime state:

- `availableArmors[]` replaces an armor-id-only acquired collection; do not add
  a second map or list for Armor Slot state
- newly acquired armor starts with `markedSlots: 0`
- equip and unequip preserve the owned armor record and its marked slots
- removing an unequipped acquired armor removes its entire record
- the Sheet displays remaining slots for the currently equipped armor, but the
  canonical record stores marked slots
- `EquipmentManager` computes remaining slots from the equipped record and the
  owner-backed effective maximum; the view must not perform this translation
- no armor equipped means there is no usable current Armor Slot pool
- Rest and item recovery affect only the currently equipped armor; repairing an
  unequipped armor requires equipping it first
- no armor-selection or multi-armor repair workflow is included in the first
  implementation

The Equipment view's main job is selecting and maintaining the equipment
available to the character. Runtime Equipment should work from this current
acquired gear, not from pack catalogs. Fast equip and unequip actions belong in
the runtime surface, where the player is actively using the character during
play.

This split can evolve based on user feedback, but the first pass should treat
build-time Equipment as the acquired-gear selection view and Summary / Runtime
Equipment as the quick active-gear surface. Runtime Equipment may change
equipped weapon and armor references through `EquipmentManager`. Runtime
Equipment may also remove acquired weapons, armor, and item quantities because
the player is responsible for maintaining current gear during play. It should
not add newly acquired gear or browse catalogs.

Runtime weapon equip rules should be owner-backed:

- a weapon's `slot` determines whether it equips primary or secondary
- checking another weapon in the same slot replaces the active weapon in that
  slot
- unchecking an active weapon clears that slot
- an active two-handed primary weapon prevents secondary weapon activation
- equipping a two-handed primary weapon clears the secondary slot
- weapons with `doesNotOccupyWeaponSlot: true` do not equip into primary or
  secondary and do not affect two-handed restrictions
- weapons with `doesNotOccupyWeaponSlot: true` may still be active through
  `activeNonSlotWeaponIds[]`
- more than one non-slot weapon may be active at the same time unless a later
  rules source introduces a real restriction
- removing acquired weapons or armor is disabled while the gear is equipped or
  active; users must unequip or deactivate it first
- decrementing, incrementing, or removing acquired items changes inventory
  ownership only; it is not the same as consuming or using an item
- runtime quantity increment is allowed only for items already present in the
  acquired item list; acquiring a brand-new item remains build-time Equipment
  catalog behavior
- acquired item quantity has no app-level maximum; UI surfaces may compact large
  values for layout, but the owner should not impose an arbitrary cap
- acquired items may remain in the inventory list at quantity 0 so repeated
  consumables stay visible for future reacquisition or tracking
- explicit remove/delete is the only operation that removes an acquired item row
  from the list
- explicit remove/delete removes the acquired item row regardless of quantity

Runtime item use should also be owner-backed:

- the Runtime Equipment view sends a use-item intent to `EquipmentManager`
- `EquipmentManager` owns item quantity changes and the fact that an acquired
  item was used
- consumable quantities can exceed five
- using a consumable or activated item decrements quantity but should not
  automatically remove the item row when quantity reaches 0
- pressing quantity `-` only lowers the count and must not apply item effects
- pressing `Use` is the action that invokes item-use behavior; `EquipmentManager`
  decides the result and coordinates authored effects through the approved
  manager flow
- item use should be disabled when the acquired quantity is 0
- if the used item has authored enhancements or effects, `EquipmentManager`
  calls the approved enhancement/effect manager to handle those records
- the Runtime Equipment view must not directly apply healing, stress changes,
  Hope changes, derived modifiers, active effects, or other consequences
- dice-based consumable outcomes use the shared runtime dice-result request
  flow; the user rolls outside the app and enters the result
- using a dice-based consumable may still update use bookkeeping such as
  quantity, but runtime equipment should not invent a local dice-result shape

Current implemented direction:

- Runtime Effects provides common/manual effects, custom effects, active
  contribution summaries, and pack-authored runtime feature actions
- `Experiences` and `Custom Content` are implemented build slices
- `Custom Content` means character-authored equipment, effects, and enhancements that do not exist in the active pack
- a common example is a GM-created weapon or item with custom enhancement behavior
- this custom content should live in character data rather than being forced back into pack data

Current data direction:

- character-authored custom content should live under `build.customContent`
- custom weapons, armor, items, and effects should reuse the same entry shape as their pack equivalents whenever possible
- the main difference is storage location: pack-authored content lives in pack data, character-authored content lives in character data
- custom ids should follow the same slug-style pattern used by pack ids

Current container direction:

```json
{
  "build": {
    "customContent": {
      "weapons": [],
      "armor": [],
      "items": [],
      "effects": []
    }
  }
}
```

- `weapons[]` should use the same shape as pack `weapons[]`
- `armor[]` should use the same shape as pack `armors[]`
- `items[]` should use the same shape as pack `items[]`
- `effects[]` should use the same shape as enhancement records, because custom effects are enhancements
- custom weapons, armor, and effects may include optional `description?: string`
- custom items present the same user-facing Description field and persist it in pack-compatible item text/description shape
- `description` is non-mechanical user text and must not affect enhancements, derived values, validation beyond normal string handling, filtering, or sorting unless existing item text filtering already intentionally uses item text

Current workflow direction:

- users define custom equipment in `Custom Content`
- after save, that equipment should appear in the normal `Equipment` catalogs
- users then add and equip it through the ordinary `Equipment` flow
- custom equipment should not require a second special apply/equip workflow
- custom effects are authored only in `Custom Content` for now
- custom effects should be treated as named enhancements, not as a separate effect-specific schema

Current catalog direction:

- custom weapons belong in the `Weapons` catalog
- custom armor belongs in the `Armor` catalog
- custom items belong in the `Items` catalog
- the Equipment view should eventually distinguish source with a `Pack / Custom / All` style filter rather than a dedicated custom-only category
- custom-content tables and compact lists should not show long `description` text as primary row data
- `description` should only appear in detail panels or shared info panels

Current info-display direction:

- required detail information should be available by tap/click, not by hover-only browser tooltips
- the app should use one shared blue `i` info control for compact secondary detail access
- table cells may stay compact, but full enhancement or derived-value details should be reachable through the shared info control when the nearby detail panel is not enough
- browser `title` attributes may be optional desktop niceties only, not the primary access path for required information

Current enhancement direction:

- when custom equipment includes enhancements, the user should only define them once on the custom record
- `EquipmentManager` and `DerivedDataManager` should handle those enhancements the same way they handle pack equipment enhancements when possible
- enhancement authoring should center on one shared `enhancement editor` section
- custom effects should use that shared enhancement editor directly, because they are just named enhancements
- custom weapons, armor, and items should later use that same shared enhancement editor to attach enhancements to the equipment record
- effect-specific UI should stay minimal: name plus shared enhancement section
- use dropdown inputs for enhancement fields whose values come from a known list, such as duration

Current enhancement ownership direction:

- there should be one canonical enhancement definition shared across the app
- there should be one owning enhancement interface for enhancement normalization, validation, and translation
- one concrete `DerivedDataManager` implements `IDerivedDataManager` for derived reads and `IEnhancementManager` for centralized enhancement handling
- both interfaces operate over the same ledger and transaction boundary; a separate concrete enhancement manager is not introduced
- `IEnhancementManager` should remain generic and should expose enhancement CRUD-style operations plus normalization, validation, and translation
- the owning enhancement surface should not expose workflow-specific editor models, dropdown option DTOs, or other presentation-facing contracts
- feature managers should submit or consume enhancement data through that centralized surface rather than each manager reimplementing enhancement conversion rules
- this applies broadly across enhancement-producing managers, including `LevelingManager`, `EquipmentManager`, `TraitsManager`, and `CustomContentManager`
- custom equipment enhancements, custom effects, leveling-derived enhancements, and pack-authored equipment enhancements should all converge on that same canonical handling path over time

Runtime Effects view direction:

- runtime `Effects` should not introduce a second effect store
- the first-pass view should have `Available Effects` and `Active Effects
  Summary`
- `Available Effects` is a stable control list composed from common effects and
  custom effects
- `Available Effects` is represented to the view as a sortable table read model
  with stable rows; row ordering is presentation state and must not change the
  underlying active effect identity
- available effect rows expose display fields for Active, Name, Type, Target,
  Operation, Amount, Duration, and Source
- generic manual effects are one row per approved manual target; the row carries
  the canonical target and default amount/duration inputs, not a view-local
  effect shape
- generic manual effects support add and subtract operations, defaulting to add
- generic manual effects default to fixed amount 1
- generic manual effects default to manual duration so they do not expire
  unexpectedly
- checking an available row creates or activates the canonical contribution or
  effect records for that row using the current row operation, amount, and
  duration
- unchecking an available row deactivates only the active records created for
  that row
- amount editing for manual numeric effects uses the shared stepper semantics;
  persisted/applied data remains the canonical operation plus nested amount
- duration editing uses the existing canonical duration values; any default is
  a preselected value, not a separate duration type
- sorting available rows must preserve active state and unsaved row edits
- common effects are reusable manual effects, including common conditions and
  generic temporary modifiers the user may need to apply because a rule, card,
  or table event affects this character
- generic manual modifiers use a curated target allowlist rather than exposing
  the entire technical derived-data target catalog:
  - allowed first-pass manual targets are character traits, Evasion, Armor
    Score, damage threshold bonus, attack-roll bonus, spellcast bonus, damage
    bonus, max Hit Point slots, max Stress slots, max Hope slots, and max Armor
    Slots
  - current tracked values such as marked Hit Points, marked Stress, marked
    Armor Slots, Hope, and Gold are not manual effect targets because the Sheet,
    Rest, and Equipment views already own those runtime values
  - max Hope slots and max Armor Slots are derived capacities, not direct edits
    to current Hope or marked Armor Slots; manual effects may adjust them so the
    player can record GM-directed outcomes such as a scar or temporary armor
  - `resource.max_hope` is the only modifier target for Hope capacity: its base
    is 6 and all manual or source-owned capacity changes contribute through the
    existing canonical ledger; `resource.hope` continues to mean current Hope
    only
  - no manager, view, advancement record, or feature-specific state may keep a
    parallel effective maximum-Hope value; the runtime-module owner uses the
    one derived capacity when validating ordinary Hope gains and spends
  - changing a maximum does not generically clamp or otherwise mutate the
    corresponding current resource; only an explicit SRD rule or separate
    owner command may change current state
  - Proficiency is not a generic manual effect target; SRD and pack-authored
    rules may still create source-owned Proficiency contributions when the
    source explicitly says Proficiency changes
  - build-time/legal-state targets such as multiclass state and domain-card
    selection are not runtime manual effect targets
- card effects are not app-owned card automation in the first pass; if a card
  grants a temporary modifier, the user represents it through a common or custom
  effect
- custom effects remain available whether active or inactive
- custom effects with fully authored operation, amount, and duration should not
  expose those fields as editable in the runtime table unless a later contract
  explicitly marks a field as unresolved/editable at application time
- common effects remain available whether active or inactive
- activating an available effect should create active contribution/effect
  records through the approved owner path
- disabling an available effect should remove/deactivate only the active
  contribution/effect records created for that available effect
- rest expiration should clear the active state for expired effects without
  removing rows from `Available Effects`
- checkbox state should be derived from the active contribution/effect ledger,
  not stored as an independent view-local truth
- `Active Effects Summary` should read from `DerivedDataManager` or an
  owner-backed runtime effects read model over the same active contribution
  ledger
- active summaries should include source, exact target profile, target,
  operation/amount, and duration
- `Active Effects Summary` is also represented as a sortable table read model
  with Name, Profile, Target, Operation, Amount, Duration, and Source fields
- the summary row carries closed `targetProfileId` and owner-resolved
  `targetProfileLabel` fields; dynamic Experience targets resolve their display
  name through `IExperiencesManager` using that exact profile and stable record
  identity rather than humanizing a modifier key
- active summaries are display-only and expose no removal command; manual
  effects are disabled through `Available Effects`, while source-owned effects
  are cleared through their owning workflow
- equipment effects, item-use effects, rest effects, class-feature-owned
  effects, and card-owned effects should not be listed as available first-pass
  controls unless a later design assigns ownership for that workflow

Current edit/delete direction:

- custom records are editable at any time
- custom records are deletable at any time with confirmation
- if a custom record is currently referenced, the confirmation should warn the user what will be affected
- if the user confirms deletion, dependent references should be cleaned up automatically rather than blocking the delete

Current id/name direction:

- names may duplicate
- ids must remain unique
- generate ids from the pack-style slug of the name
- if the generated id collides, append a suffix automatically

The Equipment screen should have a mode selector above and outside the main panel. `Weapons`, `Armor`, and `Items` should map the panel to normal searchable catalog behavior: select/highlight one catalog row, choose an amount where relevant, add it, and add-and-equip when that selected row supports equipping. The category selector should not be duplicated inside the panel.

`Starting Items` should map the panel to a specialized checklist flow instead of the normal catalog. It should read the selected primary class's `startingInventory`, show `take[]` entries as checked fixed grants, show `choices[]` options as checkbox groups, preselect the first valid option in each group, enforce each group's `choose` count, and apply the checked bundle through its typed grant owners. Item grants add to available inventory; gold grants initialize or update canonical gold and never become inventory rows. Starting Items should not expose search, filters, sorting, selected-row add controls, equip actions, removal, decrement, use, or consumption behavior.

The first pass should keep separate character-side collections for weapons, armor, and items rather than forcing everything into one generic equipment list. That is simpler to reason about and fits the current pack shape cleanly.

The UI should never require the user to know or type ids. Search, filters, and table row actions should work from readable names and feature text, while the character document stores stable ids internally.

The custom-content direction should not invent a second parallel schema for weapons, armor, items, or effects unless the pack shapes prove insufficient later.

Equipment should be owned by an `EquipmentManager`.

`EquipmentManager` should:

- read available equipment definitions from the active pack
- expose starting inventory from the selected primary class's `startingInventory`
- expose suggested equipment from the selected class's `suggestedLoadout` when present if useful as guidance
- support selected-row add behavior for normal catalog modes, using a compact quantity counter plus `Add` and, when appropriate, `Add and Equip` commands
- support starting-items bundle application from checked `take[]` and selected `choices[]` typed grants
- route item grants to equipment inventory and gold grants to the canonical gold owner without interpreting display names
- make starting-bundle application idempotent so reapplying or changing selections does not duplicate inventory or gold grants
- expose searchable/filterable catalogs for weapons, armor, and items
- read and write equipment references through `CharacterManager`
- maintain the available-equipment lists selected by the user
- add requested quantities to available carried items without turning Equipment into the inventory decrement/removal surface
- maintain the currently equipped references when needed
- enforce simple slot rules such as primary-only, secondary-only, and two-handed weapon restrictions
- apply passive pack-authored equipment enhancements through `DerivedDataManager`
- remove equipment-derived contributions when the source equipment is unequipped or removed

The design should leave room for a future equip-lock concept. A later runtime effect or rule may need to mark an equipped item as locked, cursed, or otherwise not freely removable. That lock state should be reflected by the equipment surfaces, but it should be created and cleared by the owning rule/effect system rather than invented ad hoc by the equipment UI itself.

Pack `features` and `enhancements` have different roles:

- `features` are readable source text for the user
- `enhancements` are structured numeric modifier templates that the app may turn into runtime contributions

For the first pass:

- `while_equipped` enhancements should be applied automatically only for equipped weapons and armor
- `while_carried` enhancements should be applied automatically when the relevant item exists in available carried items
- custom equipment may still author broader durations such as `permanent`,
  `until_short_rest`, `until_long_rest`, `until_removed`, or `conditional`; those
  non-passive equipment effects are visible and persisted, but are not
  automatically applied until the relevant runtime handling exists
- consumable or triggered item effects should be visible in the UI but should not be applied automatically just because the item exists in inventory
- non-equip items in the Equipment view support choosing an amount and adding
  it; remove/decrement and use/activate behavior belongs to Runtime Equipment

The implemented Equipment slice includes Starting Items, weapons, armor, and
items, with simpler item rows where weapon/armor slot details do not apply.

Equipped passive contributions should keep a source reference that maps back to the equipment selection. This allows removal to be direct and predictable when the item is unequipped, replaced, or deleted.

#### Cards

```json
{
  "owned": [
    {
      "cardId": "domain-grace-rallying-anthem",
      "sourceKind": "starting",
      "sourceId": "starting:class:bard:1",
      "requestId": null,
      "acquiredLevel": 1
    }
  ],
  "loadout": ["domain-grace-rallying-anthem"],
  "vault": []
}
```

This section should store character-owned card state as references to pack cards, not copied card definitions.

First-pass direction:

- `owned[]` records which domain cards the character has acquired
- `sourceKind` explains why the card was acquired
- `sourceId` gives the precise rollback anchor for the granting source
- `requestId` is optional and links the owned card back to the specific pending request it resolved
- `acquiredLevel` is optional but useful for later rule handling and diagnostics
- `loadout[]` contains active domain card ids
- `vault[]` contains owned but currently inactive domain card ids
- first pass should use simple card ids rather than unique acquisition-instance ids

Recommended initial `sourceKind` values:

- `starting`
- `leveling`
- `multiclass`
- `exchange`

The Domains / Cards view should be general-purpose rather than character-creation-only, so this structure needs to support both the initial two-card choice and later growth.

Current simplification:

- assume a card is either owned or not owned
- do not model duplicate owned copies of the same card unless later rules prove that is necessary
- if duplicate ownership becomes necessary later, the shape can be expanded to unique acquisition records without changing the pack-side card ids
- UI read models may expose a derived `acquired` boolean for a catalog row, but
  it must be calculated from `owned[]` and must not be persisted as additional
  character state

For now:

- the app should enforce only that `loadout[]` contains at most `5` cards
- moving cards between `loadout[]` and `vault[]` should be freely allowed in the UI
- recall-cost and rest-timing rules should not yet be enforced by app logic

This means the app can still show a card's recall cost and authored text while leaving actual timing restrictions to the player and GM.

`cards` should be owned by a dedicated `DomainCardsManager`.

`DomainCardsManager` should:

- derive accessible domains from character state
- expose eligible pack cards for acquisition
- persist owned/loadout/vault card state through `CharacterManager`
- respond to class, leveling, and multiclass changes through the event bus
- keep structural invariants intact, especially loadout size and membership consistency
- expose manager-owned card-selection entitlement state, including how many unresolved card picks remain
- resolve pending card-grant requests into source-linked owned-card records
- remove owned-card records whose originating request or source is removed

Card-grant workflows should use the same request-resolution model already adopted for other cross-domain workflows:

- `LevelingManager` creates card-grant requests through `DerivedDataManager`
- each granting source creates its own request record
- `DomainCardsManager` resolves a selected card against one specific request
- the resulting owned-card record stores `sourceKind`, `sourceId`, and optionally `requestId`
- if the request or its originating leveling source is later removed, `DomainCardsManager` removes the matching owned-card record and clears it from `loadout[]` and `vault[]`

That means leveling should never add cards directly. It should only create or remove the request records that the Domains / Cards slice knows how to fulfill.

Suggested card-grant request direction:

```json
{
  "id": "request-card-001",
  "sourceKind": "leveling",
  "sourceId": "level:3:domain-card:1",
  "requestKind": "domain-card",
  "targetDomain": "cards",
  "workflowState": "requested",
  "appliedAtLevel": 3,
  "payload": {
    "grantCount": 1,
    "eligibleDomainIds": ["codex", "splendor"]
  }
}
```

Minimal intent:

- one request per granted card choice
- `appliedAtLevel` supports level rollback
- payload can narrow eligible domains when needed
- `DomainCardsManager` is the resolver, not the requester

UI-facing implication:

- the Domains / Cards surface should not depend on a special-purpose `starting` mode label to explain availability
- instead, it should read manager-owned entitlement state and show a general counter such as `Selections Remaining: N`
- that count should cover the initial two-card selection as well as later granted card picks from leveling or other future systems
- row-level acquire blockers like `Already owned` or `Requires level 2` remain specific to the selected card and should not replace the higher-level remaining-selections signal
- card tables should expose canonical ownership as a first-column `Acquired`
  checkbox; checking or unchecking it sends the ownership request to
  `DomainCardsManager`
- the `Acquired` column may filter and sort the read model, but filter and sort
  state are view/session concerns rather than persisted character data
- moving a card between `loadout[]` and `vault[]` remains a distinct contextual
  action and must not be conflated with the ownership checkbox

The character document should not copy domain, level, recall-cost, or rules text into this section. Those remain pack-authored reference data loaded by id.

### Derived Value Policy

The app should compute baseline derived values from:

- canonical pack data
- character build choices
- progression state
- referenced equipment selections

The app should compute effective visible values from:

- baseline derived values
- runtime state
- active effects

If the pack later includes optional structured numeric effect metadata inferred
from entity text, that metadata should be treated as a helper input to
runtime-state/effect tooling, not as a replacement for the entity text or for
app-side validation. Current shipped subsets are intentionally narrow and
validator-bounded for weapons, armors, items, and conditions.

This should happen through a clear derivation pipeline rather than ad hoc component logic.

### Deferred Structures Note

These structures are intentionally deferred for now:

- `creationRules`
- `advancementRules`
- `guideContent`
- pack-authored background/connection prompt catalogs
- other guided-workflow support structures

They may be added later once:

- the canonical content layer is stable
- UI/runtime needs are clearer
- the right boundaries are better understood

## Owner and interface boundaries

This document defines the intended object ownership and interface boundaries for the core architecture refactor. It is a design target for implementation phases, not a statement that the code already fully complies.

### Boundary Rules

- Persisted data objects must have one owner.
- Persisted data objects must have one canonical shape.
- Persisted data objects must have explicit canonical interfaces.
- Creation, mutation, normalization, validation, and pack translation must happen through the owning boundary.
- Views should consume view models and call manager commands. Views should not construct persisted business objects.
- Event payloads are runtime notifications. They are not persisted data objects.
- Event payloads still require named canonical interfaces and must not use ad-hoc object shapes.
- Concrete managers should be created only by an approved composition root or factory. Consumers receive interfaces.
- Canonical persisted objects should be created through owner commands or approved factories, not scattered object literals.
- Display text from pack data should remain pack data unless a documented design decision says it must be copied into character data.

### Composition Boundary

The application should have one approved composition boundary that constructs concrete managers, connects shared services, and returns interface-typed dependencies to the rest of the app.

- Ordinary views and managers should not instantiate concrete managers.
- Concrete classes may be imported by composition, factories, owner implementations, and tests.
- App shell code should receive an `AppManagers` surface typed by public interfaces.
- Internal collaboration interfaces may be passed only by composition to approved owner managers.
- Static guard checks should fail when concrete managers are imported or constructed outside approved files.

### Manager Interfaces

Each manager should expose a named interface. App composition can instantiate concrete classes, but consumers should depend on the interface.

Concrete application managers should derive from the project `BaseManager`.
Managers that own one replaceable character-document slice should use
`CharacterSliceManager` unless a documented ownership or commit requirement
makes that abstraction unsuitable. Shared base behavior must also be represented
on a public interface when consumers need it; inheritance does not permit views
or collaborating managers to depend on concrete classes.

Implementation work should be contract-first:

- public interfaces and read models are the contract for cross-manager use
- views and orchestrating managers should not rely on concrete manager internals
- if an implementation worker must read another concrete manager to discover
  what data is available, treat that as a boundary/design gap
- the preferred fix is a minimal owner-backed interface or read-model addition,
  not duplicated logic in the caller
- concrete manager source may be inspected to preserve existing behavior during
  a targeted owner change, but it should not become the caller's dependency
  contract
- tests for consumers should prefer interface/read-model behavior over
  assertions coupled to another manager's private implementation details

### Play and Feature Terminology

`Runtime` is not an application-domain term and must not appear in public
application identifiers, filenames, or user-facing labels. Use the owning
domain or the concrete play concept instead. The canonical rename families are:

| Old family | Canonical family |
| --- | --- |
| `RuntimeModuleManager`, `IRuntimeModuleManager` | `ClassFeatureManager`, `IClassFeatureManager` |
| `ClassRuntimeModule*`, `ClassRuntimeSubsystem*`, `ClassRuntimeMode*` | `ClassFeatureModule*`, `ClassFeatureSubsystem*`, `ClassFeatureMode*` |
| `CharacterRuntime*` except the three profile types below | `CharacterPlay*` |
| `CharacterRuntimeProfile`, `CharacterRuntimeProfilePlayState`, `CharacterRuntimeProfileProgression` | `CharacterProfile`, `CharacterProfilePlayState`, `CharacterProfileProgression` |
| `RuntimeProfileSetup*` | `ClassFeatureProfileSetup*` |
| `RuntimeSheet*`, `IRuntimeSheetManager` | `CharacterSheet*`, `ICharacterSheetManager` |
| `RuntimeEffect*`, `RuntimeEffects*`, `IRuntimeEffectsManager` | `Effect*`, `Effects*`, `IEffectsManager` |
| `RuntimeFeatureAction*` | `FeatureAction*` |
| `RuntimeRest*`, `IRuntimeRestManager` | `Rest*`, `IRestManager` |
| `RuntimeResolutionManager`, `IRuntimeResolutionManager` | `DiceResolutionManager`, `IDiceResolutionManager` |
| `RuntimeDiceResult*` | `DiceResult*` |
| `RuntimeCharacterInfo*` | `CharacterInfo*` |
| `RuntimeEquipmentDetailReadModel`, `RuntimeEquipmentWeaponReadModel`, `RuntimeEquipmentArmorReadModel`, `RuntimeEquipmentItemReadModel`, `RuntimeEquipmentReadModel` | `EquipmentPlayDetailReadModel`, `EquipmentPlayWeaponReadModel`, `EquipmentPlayArmorReadModel`, `EquipmentPlayItemReadModel`, `EquipmentPlayReadModel` |
| `RuntimeSheetEquipmentReadModel` | `CharacterSheetEquipmentReadModel` |
| `EquipmentRuntimeActionInfo`, `EquipmentRuntimeActionInput`, `EquipmentRuntimeEquipLockState` | `EquipmentPlayActionInfo`, `EquipmentPlayActionInput`, `EquipmentPlayEquipLockState` |
| `RuntimeEquipmentUseEnhancementInput` | `EquipmentUseEnhancementInput` |

The general public profile boundary is `ICharacterProfile`. Canonical persisted
profile types shared by primary and attached profiles are `CharacterProfile`,
`CharacterProfilePlayState`, and `CharacterProfileProgression`; they must not be
named as class-feature-only types. Setup/counter types use
`ClassFeatureProfileSetup*` or `CharacterProfileCounter*` according to ownership.
`EquipmentActionInfo` remains the distinct catalog Add/Add & Equip eligibility
contract; it must not be merged with `EquipmentPlayActionInfo`. Do not
mechanically delete `Runtime` when that would create an ambiguous or colliding
name. This is terminology-only: persisted JSON field names, pack
schema fields, event string values, and user-visible behavior remain unchanged
unless a separate approved migration explicitly changes them.

| Interface | Owner responsibility |
| --- | --- |
| `IPackManager` | Active pack loading, pack status, pack metadata, and pack-loaded readiness. |
| `ICharacterManager` | Canonical character document storage, import/export, local persistence, top-level normalization, character-loaded readiness, and profile-scoped base scalar-value reads across singleton and scalar-bearing record values. |
| `IClassManager` | Class/subclass commands, class feature build choices, multiclass class-slot workflow, and class-owned setup fields. |
| `IHeritageManager` | Ancestry/community commands, the optional persistent Transformation selection, and heritage feature selections. |
| `ITraitsManager` | Base trait editing, trait validation, trait suggestion application, and trait request resolution. |
| `IEquipmentManager` | Equipment inventory, starting items, equipment catalogs, equip rules, generic pack-authored conditional equipment grants, and equipment enhancement reconciliation. |
| `IDomainCardsManager` | Card acquisition, ownership, loadout/vault movement, card request resolution, and card capacity rules. |
| `IExperiencesManager` | Exact-profile Experience collection reads, creation/edit/delete, immutable generated modifier-key lifecycle, capacity, per-profile duplicate-name validation, Experience request resolution, and deletion cleanup of Experience-targeted contributions. |
| `ICustomContentManager` | Custom equipment/effect records and custom enhancement authoring. |
| `ILevelingManager` | Level, tier unlocks, advancement selections, companion training selections, and level-driven request/contribution sources, including pack-authored scalar-step requests for primary or attached profiles. |
| `IClassFeatureManager` | Class/subclass feature-module discovery, alternate-form workflows, and independently tracked attached-profile lifecycle/setup/play state. |
| `IEffectsManager` | Manual and pack-authored effect activation, option validation, spent-use state, recharge, expiration, and contribution orchestration through `IEnhancementManager`. |
| `ICharacterSheetManager` | Summary / Sheet read-model orchestration across owner-backed manager interfaces. |
| `IDerivedDataManager` | Profile-scoped effective scalar snapshots, scalar reads, scalar breakdowns, derived revisions, and derived-value change notifications. |
| `IEnhancementManager` | Scalar and structured enhancement queries/commands, template resolution, normalization, validation, source batches, reconciliation, expiration, provenance, and supported effect metadata. |
| `IDerivedDataStorageManager` | Privileged hydration and replacement of the shared derived/enhancement state during character persistence workflows. |
| `ISettingsManager` | Settings-facing orchestration only; it must not own pack or character data rules. |

### Canonical Data Object Interfaces

Every data object used by the application should have a named canonical interface. Manager interfaces control behavior; data interfaces control shape. Both are required.

This applies broadly:

- persisted character document objects
- persisted character sub-objects
- persisted pack-facing reference objects consumed by app managers
- runtime-only computed snapshots
- view models passed to views
- event bus payloads
- command/input objects passed into managers
- normalization results

Strict data interfaces should not extend `Record<string, unknown>` unless the object is deliberately extensible and that extensibility is documented. Unknown imported fields should be stripped, rejected, or quarantined consistently at the normalization boundary.

Feature code should not be able to add fields to any strict data object by passing arbitrary object literals. Approved extensions must be added to the interface or represented as explicit discriminated unions.

Recommended first-pass data interfaces:

| Interface | Canonical object |
| --- | --- |
| `ICharacterDocument` | Full exported/imported character document |
| `ICharacterMetadata` | Character metadata |
| `ICharacterBuildState` | `build` root |
| `ICharacterClassState` | Class/subclass state |
| `ICharacterHeritageState` | Ancestry/community state |
| `ICharacterBaseValues` | One profile's constant-keyed singleton scalar base map |
| `ICharacterEquipmentState` | Equipment inventory/loadout state |
| `ICharacterCardsState` | Domain card state |
| `ICharacterExperienceState` | Experience state |
| `ICharacterExperience` | One exact-profile Experience record, including profile id, immutable generated modifier key, and base modifier |
| `ICharacterCustomContentState` | Custom content state |
| `ICharacterAdvancementState` | Leveling/advancement state |
| `ICharacterPlayState` | Attached-profile collection plus generic runtime-module state |
| `ICharacterProfile` | One independently tracked primary or attached scalar profile |
| `IRuntimeModuleState` | One source-linked runtime mode's saved configuration and active reference; no copied effective mechanics |
| `IDerivedDataRequest` | One persisted enhancement/derived-data request |
| `IEnhancementContribution` | One persisted applied enhancement contribution |
| `IProfileNotesState` | One exact-profile Notes/background record: `profileId`, description, background answers, PC connections, session notes, optional portrait, and reminder/scratchpad text |

`IDerivedDataRequest` and `IEnhancementContribution` are early refactor priorities because they currently demonstrate the risk: feature-specific fields can leak into exported character data. They are examples of the broader rule, not exceptions or the only affected objects.

Event payloads should have explicit interfaces too, but those are runtime notification interfaces rather than persisted data interfaces.

### Event Payload Interfaces

Events are decoupling signals, not storage shortcuts. Each event should have:

- one named payload interface
- one event name constant or typed event-map key
- one owner that emits the event
- documented consumers when the event is part of a workflow
- no persisted business-object mutation by listeners unless it goes through the owning manager command

Event payloads may reference object ids, source ids, and compact status data. They should not carry full mutable persisted slices when the consumer can query the owning manager.

### Cross-Manager Request Shape Rule

Managers must not define private request, command, contribution, or event payload shapes for shared concepts.

If more than one manager needs to ask for enhancement work, derived-data work, card grants, Experience grants, or any other cross-slice behavior, the receiving owner must define one canonical input interface and command method. Calling managers pass that owner-defined input. They do not create their own near-copy of the same shape.

For enhancement and derived-data flows, this means:

- `IEnhancementManager` owns enhancement request inputs, contribution inputs, amount validation, target compatibility, request normalization, contribution normalization, and request-to-contribution translation.
- `ILevelingManager`, `IEquipmentManager`, `ITraitsManager`, `ICustomContentManager`, and other feature managers may decide when a request or contribution should exist, but they must submit canonical inputs through `IEnhancementManager`.
- Feature managers must not persist or emit workflow-specific variants such as `LevelingEnhancementRequest`, `EquipmentModifierRequest`, or ad-hoc `{ stat, value }` records when the shared enhancement contract applies.
- Event payloads may announce that a source changed, but persisted request/contribution data must still be created by the owning manager command.
- If an existing canonical input cannot express a needed request, stop and update the architecture and owner interface before coding.

Required guard tests:

- a request or contribution persisted by different feature managers has the same canonical keys and nested amount shape
- unknown or manager-specific fields are stripped, rejected, or quarantined at the owning boundary
- feature managers cannot bypass `IEnhancementManager` to write `enhancements.requests` or `enhancements.contributions` directly
- local aliases or duplicate interfaces for shared request/contribution shapes are not introduced outside the owner module

### Ownership Closure Contracts

Typed source semantics are resolved once. `IPackManager` exposes closed
read-model facts for runtime-module setup, training allowances, and other
behavioral metadata; application managers never dispatch on pack names or
prose. Public owner commands validate supplied ids and values against those
typed facts before persistence rather than relying on a view or later
completion check.

`IEnhancementManager` is the only boundary that normalizes enhancement effects,
constructs canonical requests/contributions, attaches persisted provenance,
and reconciles source batches. Feature managers submit owner-defined template
inputs plus stable source context. They do not parse modifier, allowance,
resource-change, duration, trigger, or profile records into near-copy shapes.
The enhancement boundary returns a closed typed effect plan when a workflow
must coordinate non-ledger consequences. The appropriate resource, allowance,
or domain owner still performs its own mutation; the initiating workflow
prevalidates the complete plan and compensates every completed owner mutation
if a later step fails.

`ILevelingManager` owns the current progression tier and the complete Leveling
presentation model, including canonical box ids, bundles, visibility,
availability, remaining counts, and the one-visible-multiclass constraint.
Other managers query the tier read boundary and views render the Leveling model
without recreating its rules. `IClassFeatureManager` similarly owns composed
form configuration rows, selected membership, remaining counts, disabled
states, validation messages, and `canApply`; its view retains only transient
focus, scroll, and draft-control state.

Settings owns export availability and labels using character/runtime owner
queries. Experiences owns capacity and input validation. Views display these
owner results and never reconstruct readiness or validation branches from raw
status fields.

`IDiceResolutionManager` exposes a side-effect-free validation/preview of a
pending dice-result completion for cross-owner atomic workflows. The preview
contains only typed owner-resolved completion facts and does not remove or
reserve the request. The initiating workflow commits compensatable resource or
inventory changes, completes the request last with the same identity/result,
and restores earlier owner mutations if that final command fails.

### Strict Data Interface Pattern

Every strict data object should follow the same pattern:

- the interface lists all approved fields
- the owner exposes construction or mutation methods
- callers pass narrow command/input objects instead of full persisted objects when possible
- import normalization removes or rejects unknown fields
- display-only data is resolved through view models instead of copied into persisted state
- tests verify the object cannot persist arbitrary fields

Example request shape:

```ts
interface IDerivedDataRequest {
  id: string;
  sourceKind: string;
  sourceId: string;
  appliedAtLevel?: number;
  requestKind: DerivedDataRequestKind;
  status: DerivedDataRequestStatus;
  targetDomain: DerivedDataTargetDomain;
  resolution: IDerivedDataRequestResolution | null;
  target?: DerivedDataTarget;
  mode?: ContributionMode;
  value?: number;
  duration?: ContributionDuration;
  createdAt?: string;
}
```

Enhancement templates may contain a fixed or dice amount. A dice template must
use the shared result-entry workflow. After the player enters the rolled result,
the owning runtime command creates an ordinary fixed contribution. Persisted
active contributions never contain unresolved dice notation.

The target identifies what changes. The amount identifies how much it changes.
Fixed and dice amounts are reusable across all compatible targets rather than
being encoded into target names.

Example contribution shape:

```ts
interface IFixedEnhancementAmount {
  kind: 'fixed';
  value: number;
}

interface IDiceEnhancementAmount {
  kind: 'dice';
  count: number;
  dieSize: 4 | 6 | 8 | 10 | 12 | 20;
}

type IEnhancementTemplateAmount =
  | IFixedEnhancementAmount
  | IDiceEnhancementAmount;

interface IEnhancementContribution {
  id: string;
  sourceKind: string;
  sourceId: string;
  appliedAtLevel?: number;
  target: DerivedDataTarget;
  mode: 'add' | 'subtract' | 'set';
  amount: IFixedEnhancementAmount;
  duration: ContributionDuration;
}
```

Boundary rules:

- applied scalar targets remain semantic values such as `trait.strength`,
  `combat.evasion`, or `combat.proficiency`
- `mode` identifies scalar behavior and applied scalar contributions are fixed
- dice counts and die sizes exist on templates only and are always positive
- the runtime workflow resolves a dice template before calling contribution
  creation; consumers never interpret unresolved dice in the derived map
- `IEnhancementManager` owns construction, normalization, validation, grouping,
  and formatting of fixed applied contributions
- `IEffectsManager` and other owning managers submit canonical inputs
  through the enhancement interface and must not create persisted contribution
  literals
- imported character enhancement records must use canonical `amount`; legacy
  numeric `value` fields are rejected or stripped rather than migrated

### Canonical Scalar Read Boundary

Numeric character values that participate in derivation use one closed
`CharacterScalarKey` contract. Singleton values use generated smart-enum
instances whose keys include `trait.strength` and `combat.proficiency`.
Scalar-bearing user records use opaque keys created by the centralized
application key factory.

Conceptually, `CharacterScalarKey` is the union of definition-generated
`StaticCharacterScalarKey` values and factory-created
`RecordCharacterScalarKey` values. The distinction controls creation and
validation; both are accepted by the two scalar read APIs and neither accepts a
plain application string.

- `ICharacterManager` persists the complete profile-scoped `baseValues` map for
  singleton scalars, builds a runtime base index that also includes canonical
  bases from scalar-bearing records, and provides generic base-value queries.
- `ICharacterBaseScalarSource` is a privileged internal read interface
  implemented by `CharacterManager` and injected only into
  `DerivedDataManager`. It returns one defensive atomic snapshot containing
  every profile id, profile kind, and complete owner-built runtime base index.
  It is not exposed to views or ordinary managers.
- `IDerivedDataManager` provides generic effective-value and breakdown queries.
- `IDerivedDataManager` also provides one owner-calculated breakdown/value query
  that excludes an exact enhancement source. This is used when normal-character
  export must omit the active runtime-mode batch; callers must
  not subtract contribution arrays themselves.
- One concrete `DerivedDataManager` implements both `IDerivedDataManager` and
  `IEnhancementManager`. The interfaces are usage boundaries over one state,
  one enhancement ledger, and one atomic recomputation/event transaction; they
  do not authorize a second concrete manager or synchronization layer.
- Both interfaces accept the same `CharacterScalarKey` type. Callers use a
  generated constant for singleton values or the immutable key supplied by an
  owning scalar-bearing record.
- The runtime base and derived indexes have the same key set for a given
  profile.
- `DerivedDataManager` enumerates that key set only through
  `ICharacterBaseScalarSource`; it must not index persisted `baseValues`, build
  a static-only catalog, probe opaque record keys, or inspect concrete
  `CharacterManager` internals.
- `sourceProfile` is template-only applicability metadata. The owning
  runtime-profile or feature manager resolves it to an exact `profileId` before
  contribution creation. Applied contributions persist that id, and
  `DerivedDataManager` must not infer source/profile relationships from ids,
  provenance strings, or profile kind.
- Beastform is not a secondary profile and needs no cross-profile applicability
  scope. Its source batch targets the primary character directly. Secondary
  profile applicability remains available for independently tracked attached
  entities such as Companion.
- `IEnhancementManager` owns numeric contributions and their source-batch
  lifecycle. It does not own attack replacement, action availability, Sheet
  visibility, or view instructions. Those non-scalar facts are resolved from
  active runtime-module state by `IClassFeatureManager` and projected by the
  relevant read-model owner.
- `baseValues` is the sole persisted representation of each singleton base.
  Each scalar-bearing record stores its own base once; no second copy is placed
  in `baseValues`.
- Base-editing read models query `ICharacterManager`; all effective-value and
  explanation read models query `IDerivedDataManager` rather than adding
  contributions themselves.
- Domain managers retain their normal command ownership. The generic scalar
  read contract does not create a public generic scalar mutation command.
- Scalar-owning domain managers may receive a privileged typed base-scalar
  batch-write boundary implemented by `CharacterManager`. It accepts only
  canonical `CharacterScalarKey` values with an exact profile id, validates the
  complete batch before committing, and never exposes `baseValues` or generic
  character-document mutation.
- Rules that establish a base value update the raw map through the owning
  manager. Every subsequent bonus, penalty, equipment modifier, advancement,
  feature, condition, or temporary adjustment must use a source-linked
  contribution.
- Current play counters remain under their runtime owners and are changed by
  owner commands or resource-change workflows, not scalar modifier
  contributions.
- Pack template lookup expressions are resolved by the runtime action owner
  through `IEnhancementManager`, then submitted as normal fixed contributions.
  Active contributions never retain an unresolved lookup string.

App-facing keys must use the named `CharacterScalarKey` contract. Singleton
keys come only from the generated smart-enum catalog. Record keys come only from
the centralized factory, are immutable, and are validated for format and
uniqueness on import. Application code must not handwrite, concatenate, parse,
or infer either kind of key.

`CharacterScalarKey` is the subset accepted by scalar `modifier` effects.
Resource changes, allowances, capabilities, and roll rules remain separate
typed effect contracts even when their payloads contain numbers.

The existing multiclass-slot request and resolved rollback marker are typed
capability records in the shared request/contribution ledger exposed by
`IEnhancementManager`. They do not carry a `CharacterScalarKey`, do not
participate in scalar derivation, and must not be converted to a fake scalar
enhancement merely to share ledger lifecycle operations.

Runtime feature actions reuse `IEffectsManager`. That boundary owns
activation validation, selected option identity, minimal spent-use state,
recharge, and the commands that activate or manually end an action. Recharge
supports short rest, long rest, or the next completed rest of either kind; the
rest owner remains the source of completion events. Persisted
activation state contains only action/profile identity and selected option ids
so options without automated mechanics remain visible during their sustained
lifecycle. `IEnhancementManager` remains the sole canonical owner of numeric
targets, resolved amounts, contribution provenance, duration, and expiration;
runtime-action state must not duplicate targets, contribution ids, or resolved
effect details. The same boundary owns display-only sustained actions whose
external or event-scoped mechanics remain player-managed. Their selected option
and active state are tracked exactly like mechanical actions, but they create no
synthetic enhancement merely to appear active. `IEffectsManager`
delegates mechanical contribution
creation and removal to that boundary and reacts to rest completion from the
rest owner to clear applicable activations and reconcile action uses. Views do
not own action state, and no separate runtime-feature manager is introduced.
Its Active Effects Summary projection enumerates the complete enhancement
ledger across primary and attached profiles. Summary rows carry exact target
profile identity and an owner-resolved profile label. Dynamic record targets
such as Experiences are resolved through `IExperiencesManager` using the exact
profile and stable record identity; `IEffectsManager` must not copy Experience
state, humanize modifier keys as normal presentation, or create synthetic
contributions for display. These are read-only dependencies on existing public
owners and do not change contribution ownership.
Runtime-action expiration is a closed lifecycle fact independent from recharge:
`manual`, `scene`, `next_rest`, or `next_long_rest`. A completed short rest
expires `scene` and `next_rest`; a completed long rest expires `scene`,
`next_rest`, and `next_long_rest`. `scene` remains manually endable at the actual
scene boundary because the app does not own scene state; rest is only the
generic guaranteed fallback boundary. Recharge never clears an unrelated
manual activation merely because its use counter refreshes.

The compiler and application consume one language-neutral scalar-definition
file. It owns each static definition's canonical key, short display name,
category, and definition kind, including singleton definitions and generic
record target kinds. It does not contain character-instance generated keys.

The compiler loads that file into its validation lookup. The TypeScript build
generates a smart-enum class registry from it. Construction registers every
generated definition in one static collection; the application uses that
registry for typed constants, enumeration, and key lookup. Duplicate keys or
invalid definitions fail generation, and generated output is never manually
edited. One deterministic generated file is checked in as a derived artifact,
and repository checks fail when regeneration would change it. The generated
module explicitly constructs the full registry so bundler tree-shaking cannot
remove unreferenced definitions. The registry also exposes typed singleton and
record-target subsets.
Only singleton definitions yield static keys accepted by scalar read APIs; a
record-target definition cannot be passed as an applied scalar key. No second
application catalog is permitted.

A pack target such as `experience.modifier` remains unresolved until
`IExperiencesManager` maps a selected Experience id to its generated modifier
key. Generated record keys implement the same scalar-key read contract but do
not join the static smart-enum collection. Base initialization, generated-key
lifecycle, operation restrictions, resolver behavior, and UI eligibility rules
remain application contracts; compiler parsing and extraction rules remain
compiler contracts.

Record-scoped Experience keys use a factory-owned Experience namespace plus a
UUID. The factory owns creation and representation validation. All other code
treats the result as opaque and may compare or persist it but must not parse or
reconstruct it.

### Derived Scalar Event And Batch Boundary

Scalar derivation reacts to authoritative state changes rather than assuming a
one-time initialization order.

- Character/base changes and contribution-ledger changes identify affected
  scalar keys or conservatively request a full rebuild.
- One logical owner command batches its base and contribution writes before the
  outer event boundary.
- `DerivedDataManager` coalesces dirty keys by source revision, recomputes each
  key once, and emits one named derived-values-changed event only when values
  differ.
- Batch contribution commands operate by source so equipment, features, rests,
  imports, and rollbacks do not publish once per contribution.
- Resolving one canonical request into multiple contributions is one atomic
  `IEnhancementManager` command: validate every fixed contribution first, then
  remove the request and add the complete contribution set in one ledger,
  recomputation, persistence, and event boundary. Partial resolution is not
  observable.
- No-op writes emit nothing.
- Before ledger persistence can synchronously publish character-change events,
  `DerivedDataManager` stages the validated next ledger as its authoritative
  query state. Reentrant owner reconciliation must therefore read the new
  ledger rather than a stale pre-commit snapshot.
- A failed persistence write restores the prior staged state only when no newer
  nested commit has advanced the ledger revision. Completion of an outer commit
  must never overwrite state produced by a nested reconciliation.
- Changes arriving during recomputation cause at most one follow-up pass.
- Derived-value notifications are outputs and must not feed back into the same
  derivation handler.

The derived-values-changed payload should be narrow and named, carrying a
revision plus changed scalar keys. Consumers query `IDerivedDataManager` for the
authoritative map and breakdown rather than treating the event payload as a
second state object.

Example class state shape:

```ts
interface ICharacterClassState {
  primary: ICharacterPrimaryClassState;
  secondary: ICharacterSecondaryClassState;
}

interface ICharacterPrimaryClassState {
  slot: 'primary';
  source: 'base';
  classId?: string;
  subclassId?: string;
}

interface ICharacterSecondaryClassState {
  slot: 'secondary';
  source: 'multiclass';
  enabled: boolean;
  requestId?: string;
  contributionId?: string;
  classId?: string;
  subclassId?: string;
}
```

Example runtime profile shape:

```ts
interface ICharacterProfile {
  id: string;
  kind: RuntimeProfileKind;
  label?: string;
  baseValues: Readonly<Record<StaticCharacterScalarKey, number>>;
  playState: ICharacterProfilePlayState;
  progression: ICharacterProfileProgression;
}
```

Reusable alternate forms are strict canonical character-owned definitions in
the primary character's runtime-module state. Beastform does not create an
`alternateForm` profile or a second scalar map. `IClassFeatureManager` is their
creation, validation, mutation, activation, and removal boundary and also owns
attached-profile lifecycle. The superseded profile-manager interface is removed
rather than retained as an alias.

Final Beastform ownership map:

| Fact | Canonical owner/source | Persisted character data |
| --- | --- | --- |
| Category statistics, attack, advantages, features, composition, and costs | Current pack template | No |
| Saved form | `IClassFeatureManager` | Template id, validated composition ids, and cosmetic customization only |
| Active transformation | `IClassFeatureManager` | Module id, saved-form id, activation-mode id, and typed activation inputs only |
| Trait, Evasion, and threshold changes | `IEnhancementManager` | One fixed primary-profile contribution batch under the active-mode source |
| Form attack and action availability | `IClassFeatureManager` active-mode read model | No |
| Sheet row/section visibility | `CharacterSheetManager` projection of the active-mode read model | No |
| HP, Stress, Hope, armor score, thresholds, and armor slots | Existing primary-character owners | Existing canonical state only |
| Normal and active PDF models | Existing export/read-model boundary | No |

No other Beastform state owner, secondary scalar profile, virtual equipment,
presentation-effect ledger, or view-authored rule is permitted.
Selecting a pack form creates a character-owned saved form with a stable
generated id. Its required `templateId` references the currently loaded pack's
authoritative mechanics. The saved form also contains only validated
Evolved/Hybrid composition selections when required and editable cosmetic
customization: optional creature/form name, appearance or description, player
notes, and optional cosmetic attack description.

Saved forms do not copy category, tier, statistics, attack mechanics,
advantages, features/reminders, enhancements, or activation costs. Pack updates
therefore update the mechanics used by the form. A missing or tier-ineligible
template makes the saved form unavailable with an owner-provided reason; it
does not fall back to stale mechanics. Structural import validation rejects
copied or open mechanical fields, while semantic owner validation resolves and
validates the referenced template and controlled selections.

For composition choices, advantages are selected from the distinct canonical
union exposed by the chosen component templates and cannot be selected or
counted twice. Feature identities are source-qualified as
`{ componentTemplateId, featureId }` because feature ids are local to a template
and may repeat. The owner validates both forms before persistence or preview.
Each component feature owns its canonical enhancement templates. The
runtime-module owner resolves the selected source-qualified feature records and
submits their complete templates unchanged to `IEnhancementManager`; it does
not copy feature prose separately from mechanics or calculate their effects.
Fixed forms submit all included feature templates, while composed forms submit
only templates owned by selected features. `IEnhancementManager` remains the
sole materialization and source-batch reconciliation boundary.
Each composition-choice read-model entry also carries its typed,
owner-resolved pack detail for presentation. This is transient read-model data,
not persisted selection state; views render it through the shared details
presentation and do not resolve or interpret choice mechanics.

`IClassFeatureManager` exposes a read-only draft-preview query accepting a
runtime-module id and unsaved template/composition/customization input. It performs the
same ownership, tier, template, and composition validation used by Save and
returns the typed mechanics presentation used for saved forms. It does not
persist, publish events, charge resources, reconcile enhancements, or allow the
view to calculate composed mechanics.

Runtime-root active-mode state is a closed typed list unique by mode kind. An
`alternateForm` entry references the owning module id, saved custom-form id,
activation-mode id, and only typed input selections required to restore its
sustained mechanics. It does not copy costs, pack mechanics, resolved values,
contribution ids, attack data, or presentation state. Editing an active form
reconciles it atomically through `Save & Transform`, and deleting it ends the
form before removal. Only one `alternateForm` may be active; activating another
replaces it.

Ordinary callers must not set active-mode state directly. The public
runtime-module boundary exposes validated Activate, Change, and End commands;
only those commands may establish or replace active alternate-form state.
Import/reconciliation may restore already-persisted state through the same
owner validation, but it is not a cost-bypassing activation command.

Alternate-form activation accepts a saved custom-form id, one pack-authored
activation-mode id, and only the typed inputs required by that mode. The runtime
module owner validates resource affordability and every selection before
coordinating primary resource commands and source-linked contributions as one
logical operation. Activation-time inputs and base module costs/restrictions
are not added to the saved form; the owner combines the selected module mode
with the referenced pack template's validated additive costs.

Alternate-form mechanics reuse existing owner boundaries. Numeric changes are
ordinary enhancement contributions to the primary profile, and resource costs
are applied only through their existing resource owners. Attack replacement,
action availability, and Sheet visibility are not ledger effects: the runtime
module owner resolves them from the one active mode and current pack template.
The pack-resolved active form attack is projected through the normal Sheet
attack/weapon read contract but is not equipment and must not be inserted into
inventory or equip slots. Existing equipped armor remains the Armor Score and
Armor Slot owner; the Sheet may suppress its identity but must not create
virtual armor.

The minimum active-mode read boundary returns the resolved form identity and
details, one optional typed attack override, typed unavailable action
categories, and typed Sheet visibility. Runtime Sheet and action owners consume
that read model. Views do not read pack records, inspect enhancement records, or
decide mechanics. No generic presentation-effect engine or conflict-precedence
system is part of this feature.
Combat/damage triggers do not call this owner automatically; ending a form is
an explicit command under the accepted player-aid boundary.

Alternate-form activation follows the existing runtime-effect logical-atomic
pattern: validate every input, resource cost, and prospective contribution
first; apply resource-owner commands, commit the complete runtime-module state,
and reconcile the complete enhancement source batch as one logical command.
Any later failure compensates every earlier mutation, including paid resources.
The command reports success only after all owner operations succeed. Import or
startup reconciliation restores sustained state without charging activation
costs again. This reuses current owner APIs and does not introduce a parallel
state store or a new cross-owner transaction manager.

All active `alternateForm` scalar contributions use one deterministic source
identity derived from the runtime-mode kind, not from a saved form or pack
template. Change therefore replaces one complete batch and End removes that
same batch. Form/module/template identity remains in active module state and
display provenance; it is not encoded as competing enhancement sources.

PDF export must request an explicit target from the approved export boundary.
The normal character target reads the primary profile while excluding the active
Beastform source batch. The active alternate-form target combines the active
saved form with the primary derived snapshot including that batch and the same
primary resource/equipment owners. Views may request these exports but must not
scrape their own DOM or construct a local export model.

Example event payload shape:

```ts
interface ILevelingSelectionChangedEvent {
  sourceKind: string;
  sourceId: string;
  tier: number;
  optionId: string;
  optionKind: string;
  selectedBoxes: Array<{
    boxId: string;
    appliedAtLevel: number;
  }>;
}
```

If any data object truly needs flexible data, it must be documented as an extensible object and the owner must define exactly where unknown fields are allowed. Otherwise, strict data objects should reject or strip unknown fields during normalization.

### Universal Data Object Requirements

Each data object should have:

- a named canonical interface
- one owning manager/interface
- one creation path
- one mutation path
- one normalization path if it crosses trust boundaries
- one validation path if it accepts user or file input
- one translation path if it maps from pack/source data
- tests for unknown-field handling when strict
- tests for creation/mutation through the owner boundary

Creation paths should be executable boundaries, not just conventions. Use owner commands or factories so callers cannot casually add fields or skip normalization.

### Persisted Object Creation

Only the following boundaries should create canonical persisted objects:

| Persisted object | Creation boundary |
| --- | --- |
| `CharacterDocument` and metadata | `ICharacterManager` |
| `CharacterClassState` | `IClassManager` command, stored through `ICharacterManager` |
| `CharacterHeritageState` | `IHeritageManager` command, stored through `ICharacterManager` |
| Profile `baseValues` | Relevant domain-owner command, stored through `ICharacterManager` |
| `CharacterEquipmentState` | `IEquipmentManager` command, stored through `ICharacterManager` |
| `CharacterCardsState` | `IDomainCardsManager` command, stored through `ICharacterManager` |
| `CharacterExperienceState` | `IExperiencesManager` command, stored through `ICharacterManager` |
| `CharacterCustomContentState` | `ICustomContentManager` command, stored through `ICharacterManager` |
| `CharacterAdvancementState` | `ILevelingManager` command, stored through `ICharacterManager` |
| `CharacterProfile` | `IClassFeatureManager` command, stored through `ICharacterManager` |
| `PersistedDerivedDataRequest` | `IEnhancementManager` only |
| `PersistedEnhancementContribution` | `IEnhancementManager` only |
| Notes/background | `INotesManager`, stored through `ICharacterManager` |

`ICharacterManager` is the storage and import/export boundary. Domain managers own domain commands. Code outside the owner should not construct and replace full persisted slices when a domain command exists.

`INotesManager` owns commands and read models for character description,
background answers, PC connections, structured session notes, optional portrait,
and reminder/scratchpad text. Session notes are manager-owned entries with
stable ids, text, `createdAt`, and `updatedAt`; add, edit, and delete commands
must go through the Notes manager. The view may handle browser file selection
and preview mechanics, but final portrait state stored in the character
document must pass through the Notes manager boundary. Name remains owned by
metadata/settings, is edited only through the Settings surface, and is not part
of the Notes/background interface. Pronouns are not part of the Notes/background
interface.

### Persisted Object Mutation

Mutations should flow through the owner command, then through `ICharacterManager` for storage.

- Direct `replace*` methods on `ICharacterManager` should be treated as storage primitives, not general business APIs.
- Views should call domain manager commands, not storage primitives.
- Cross-slice cleanup should be coordinated by events or explicit owner methods. A manager should not mutate another manager's data shape directly.
- Enhancement request and contribution mutation must go through `IEnhancementManager`.

### Import Normalization

`ICharacterManager` owns top-level import normalization because it turns unknown file content into the canonical character document.

Domain-specific normalization rules should be delegated or mirrored behind one documented owner:

- scalar key set and numeric `baseValues` shape: `ICharacterManager`
- class ids and class slot shape: `IClassManager` design owner
- heritage mode and feature selections: `IHeritageManager` design owner
- optional Transformation selection and its one-selection constraint:
  `IHeritageManager` design owner
- trait assignment and spread validity over primary `baseValues`: `ITraitsManager` design owner
- equipment inventory/equipped shape: `IEquipmentManager` design owner
- card ownership/loadout/vault shape: `IDomainCardsManager` design owner
- experience entries: `IExperiencesManager` design owner
- custom content records: `ICustomContentManager` design owner
- advancement selections: `ILevelingManager` design owner
- attached runtime-profile and runtime-module state shapes: `IClassFeatureManager` design owner
- request/contribution shape: `IEnhancementManager` design owner

The implementation may keep physical normalization code in `CharacterManager` initially, but the owner and canonical shape must be explicit and tested.

### Pack-To-Character Translation

Pack translation must be owned by the manager that owns the resulting character data:

| Translation | Owner |
| --- | --- |
| pack class/subclass data to class state or setup choices | `IClassManager` |
| pack ancestry/community/Transformation data to heritage selections | `IHeritageManager` |
| pack class suggestions to primary-profile base trait keys | `ITraitsManager` |
| pack starting inventory to equipment state | `IEquipmentManager` |
| pack domain/card rules to card ownership or requests | `IDomainCardsManager` |
| pack leveling options to advancement selections | `ILevelingManager` |
| pack feature equipment grants to effective equipment | `IEquipmentManager` |
| pack attached-profile metadata to runtime profiles | `IClassFeatureManager` |
| pack runtime-mode metadata to runtime-module state | `IClassFeatureManager` |
| pack enhancement templates to requests/contributions | `IEnhancementManager` |

#### SRD 2 feature-source ownership

- A Transformation is an optional class-independent feature source owned as
  part of heritage identity. `IHeritageManager` owns selecting, replacing, and
  clearing its pack id and enforces the maximum of one. It does not own the
  Transformation's mechanical effects.
- Transformation features enter the same existing feature-presentation,
  `IEffectsManager`, and `IEnhancementManager` paths used by other pack-authored
  features. A Transformation never creates an alternate profile and must not be
  routed through Beastform runtime-mode ownership.
- Transformation question prompts are pack facts. `INotesManager` owns only the
  player's answers through the existing background-answer collection; no
  Transformation-specific answer store or manager is allowed.
- A pack-authored conditional weapon remains equipment. `IEquipmentManager`
  owns whether the grant is currently effective, exposes it through ordinary
  equipment read models, and reconciles its equipment enhancements. Views and
  class managers must not materialize or format a parallel weapon record.
- A scalar-step advancement remains an enhancement request regardless of the
  source profile. `ILevelingManager` owns the selected advancement and request
  source; `IEnhancementManager` previews and resolves the ordered catalog;
  `IDerivedDataManager` exposes the effective scalar. Attached-profile-only
  restrictions must not be copied into this generic contract.

### View And Read-Model Boundary

#### Attached-profile navigation and shell

The play destination is labeled `Companion`; its public application identifiers
remain generic `ClassFeature*` names. `IClassFeatureManager` owns eligibility
for the destination through the read-only
`getStandaloneModuleReadModel(): ClassFeatureModulePackReadModel` query. It
reuses the canonical descriptor collection and the owner's existing active
source discovery. It includes supported standalone subsystem and reference
modules, excludes alternate-form-only modules, and performs no persistence or
event emission. Consumers must not rediscover active class/subclass sources
through PackManager or raw character state.

Structured Martial Stances use Class / Subclass and Leveling for learning and
the Sheet for play. Their linked reference does not open the Companion
destination. Any eligible attached or standalone module can still open it,
including one granted by multiclassing.

The shell reuses `getSetupStates()`'s explicit `externalSectionId` to `profileId`
association to connect module descriptors to `getAttachedProfileReadModels()`.
It must not infer that profile and module ids are interchangeable. Setup and
availability remain owner-reported facts; there is no shell-specific status
store or counter interpretation. Reference modules need no attached profile.
Module selection remains transient presentation state, and generic descriptor
kinds choose renderers. The Phase 8 shell exposes identity/status and reference
content only; Companion play controls are a separate phase. Preserved fallback
reference text does not authorize displaying raw numbered setup instructions
for structured subsystem profiles; those use existing typed non-setup rule
sections and owner-reported status. The descriptor's raw `setupGuidance.text`
is not shell display content. A module without safe reference content has no
empty details popup; the shell must not invent replacement rules.

Views should consume view models and commands:

- view models contain display-ready values and ids needed for commands
- commands call manager interfaces
- views do not construct persisted objects
- views do not parse raw pack records
- views do not read full character documents when an owner-specific read model is practical

Pack read models should translate raw pack data into app-facing typed structures before the data reaches views. Raw `Record<string, unknown>` belongs at parser, import, validation, or approved translation boundaries only.

Pack display text should normally be read by view models from the active pack. Persist character ids and choices, not copied pack prose.

### Event Payloads

The event bus should expose a closed event map with explicit payload interfaces:

| Event | Allowed payload |
| --- | --- |
| `pack:changed` | `PackState` or a future minimal `PackChangedEvent` |
| `character:changed` | `CharacterState` or a future minimal `CharacterChangedEvent` |
| `derived-data:requests-changed` | `DerivedDataState` or a future `DerivedDataRequestsChangedEvent` |
| `derived-data:contributions-changed` | `DerivedDataState` or a future `DerivedDataContributionsChangedEvent` |
| `derived-data:values-changed` | `DerivedScalarValuesChangedEvent` containing a revision and changed scalar keys |
| `leveling:selection-changed` | `LevelingSelectionIntent` |
| `experiences:created` | `ExperienceCreatedEvent` containing exact profile, Experience, and source identity |

Future event payloads should be added explicitly. Do not keep the event map open with `Record<string, unknown>`.

Events should carry enough information to notify subscribers and let them query owners for authoritative state. Events should not become a second persisted data shape.

`ExperienceCreatedEvent` is emitted once after a successful
`IExperiencesManager` create command and contains `profileId`, `experienceId`,
`sourceKind`, and `sourceId`. It is a notification, not a copy of the
Experience. Consumers query `IExperiencesManager` for authoritative data.
Import, reload, rename, and deletion do not emit creation events. Subsystem
progression must not be inferred from this event. `LevelingManager` creates
profile-qualified tier-achievement Experience requests directly from the same
canonical level reconciliation that creates the primary request.

### Base Class Candidates

Base classes should only be introduced where they reduce duplication and increase cohesion.

Recommended candidates:

- `BaseStateManager<TState>` for defensive snapshot reads and consistent clone behavior.
- `BaseCharacterSliceManager<TSlice>` for managers that read a character slice, validate a command, and commit through `ICharacterManager`.
- `BaseCatalogManager<TEntry>` only if multiple catalog managers share meaningful pack filtering/sorting behavior.
- `BaseEventPublisher` or event helper functions for typed event publication, if that keeps event payloads consistent.

Do not create base classes just to satisfy style. Use them when shared behavior is real and stable.

### Specialized Child Class Candidates

Recommended candidates:

- Character slice managers can derive from `BaseCharacterSliceManager` while keeping domain rules in child classes.
- Enhancement request/contribution builders can share a base canonical builder and use specialized child builders for request categories only if the category-specific logic cannot remain data-driven.
- Runtime profile managers may later use specialized profile handlers by
  attached-profile kind, such as `companion`, while still exposing a common
  profile interface. Temporary runtime modes such as `alternateForm` are not
  profile kinds and must not receive scalar-profile handlers.

Avoid class-specific child classes such as `RangerCompanionManager` unless generic pack/profile metadata is insufficient.

#### Companion ownership boundaries

- Pack subsystem metadata owns fixed Companion setup facts, training choice
  descriptors, rule text, and closed damage/range advancement catalogs.
- Pack subsystem Experience and Attack capability groups own ordered
  `ruleSectionIds` references to sibling typed rule sections. Pack validation
  and application translation reject missing, dangling, non-rule, duplicate,
  or multiply assigned references. Managers and views never infer placement
  from titles, ids, prose, ordering, or source-specific identity.
- Pack setup-field metadata owns the optional closed semantic role used for
  generic presentation. `identityName` identifies the full-width leading field.
  Setup drafts contain only `profileId` and complete editable `setupValues`;
  class-feature setup contracts must not expose training `levelUpOptions` as
  available/selected setup options.
- `IClassFeatureManager` owns the attached Companion profile, player-authored
  setup, current Stress, availability, pack rules, and their owner read model.
  It does not compose Sheet presentation owned by other managers.
- `ICharacterSheetManager` composes the capability-based attached-profile Sheet
  read model from existing owner interfaces. Attack presentation remains in
  this existing Sheet owner; `IClassFeatureManager` must not depend back on it
  or duplicate its formatting/calculation.
- `IClassFeatureManager` preserves the pack-declared Experience/Attack rule
  associations in its attached-profile owner model.
  `ICharacterSheetManager` resolves them into the corresponding Experience and
  Attack presentation groups. Unlinked general reference prose is not promoted
  into an active-play rules panel. Stress uses its already structured rule and
  recovery fields.
- `LevelingManager` owns tier-achievement progression. When its canonical
  fixed-level reconciliation grants a new Experience at levels 2, 5, or 8, it
  creates independent, profile-qualified pending requests for the primary
  profile and every currently eligible attached subsystem profile. Resolution
  of one profile's request does not create, resolve, or alter another profile's
  request. `IClassFeatureManager` must not infer these grants from
  `experiences:created`.
- `IExperiencesManager` owns one `ICharacterExperience` collection for primary
  and attached profiles. Every record has an exact `profileId`; behavior is
  otherwise identical. `CharacterManager` indexes each record only into that
  profile. Runtime modules must not copy Experience names, modifiers, or keys
  into setup values or profile progression.
- Exact `profileId` is the only identity distinction between primary and
  attached-profile Experiences. The Experiences view obtains profile ids and
  owner-provided labels from the existing primary/runtime-profile reads; no
  Experience-specific profile descriptor, copied selector model, or second
  profile registry is permitted.
- Companion profile disappearance is not a surgical cross-owner cleanup
  workflow. A class or subclass replacement that removes the Companion's source
  invokes the existing complete-character initialization/reset command. The
  selected class becomes the fresh character's primary class; no secondary slot
  survives or is recreated. That reset already
  clears Experiences, enhancement ledger entries, equipment, runtime profiles,
  and other prior character data together. Do not add profile-cleanup or
  rollback-receipt APIs to `IExperiencesManager` or `IEnhancementManager` for
  this case.
- Leveling owns Companion training allowance and checkbox selections only. A
  selection stores module, option, and box identity and creates/removes the
  appropriate request, contribution, or runtime-action source. Leveling never
  persists or renders the downstream Experience or scalar-step choice.
- The Experiences view resolves exact-profile Experience requests through
  `IExperiencesManager`. Other typed enhancement requests are resolved by the
  associated profile surface through `IEnhancementManager`; views do not author
  contribution records.
- `RestManager` remains the sole rest coordinator and source of completed-rest
  timing. Attached-profile recovery applies pack-declared generic counter policy
  through the existing counter owner command; it does not add a Companion rest
  implementation. Equipment owns primary Armor Slot mutation. `Armored` is
  an ordinary selected display-only class-feature activation: `IEffectsManager`
  owns its highlight state, while the player uses the existing primary Armor
  Slot controls instead of a Companion damage command. Activation does not call
  Equipment or create an enhancement. Selected `Bonded` uses the same display-
  only activation/highlight state; its trigger, dice, Hit Point, and Stress
  resolution remain player-managed and create no automated outcome. Other
  Companion commands may coordinate owners only through their public boundaries
  and must not reproduce their state or mutate their documents directly.
- Views render typed setup/runtime models and submit commands only. Spellcast
  rolls, damage adjudication, situational triggers, and player/GM adjudication
  remain player-managed unless a later approved requirement assigns them to an
  owner.
- Companion profile defaults are canonical scalar base values, and Companion
  training modifiers are normal enhancement requests/contributions. Ordered
  step selection may add a generic `scalar_step` request resolution, but the
  resolved contribution must contain a fixed value and use
  `IEnhancementManager` like every other numeric effect.
- Attached-profile counter policies and runtime-action option outcomes are
  metadata consumed by `IClassFeatureManager` and the existing runtime-action
  coordinator. They may coordinate Rest and primary resources only through
  those public owners. They must not create a Companion-only rest,
  resource, equipment, enhancement, or persistence path.
- Leveling's exact selected-option identity gates Companion feature visibility.
  Passive and activatable cards reuse the existing pack-driven class-feature
  presentation and `IEffectsManager` lifecycle; no Companion feature registry,
  activation store, or name/id dispatch is introduced.
- Repeated scalar-step choices reconcile as one deterministic source batch
  through `IEnhancementManager`. They must not read raw base values and create
  one competing `set` contribution per checkbox.
- `IEnhancementManager` exposes generic scalar-step preview, resolution, and
  batch-reconciliation operations. Their typed inputs contain only closed
  source identity, exact profile/option/request identity, scalar targets,
  ordered pack catalogs, directions, and display labels. Production code must
  not dispatch on `Vicious`, Companion, class, subclass, or feature names/ids.
- `IClassFeatureManager` is the sole attached-profile translator of pack
  scalar-step definitions and exposes owner-backed request rows through the
  complete profile-setup draft. Choice edits only request owner previews;
  Cancel writes nothing, while one Save resolves every row atomically.
  `ILevelingManager` remains
  the checkbox selection/request source and neither constructs scalar-step
  definitions nor resolves or calculates their effects.
- Scalar-step request resolution persists only its closed operation kind and
  chosen option id. The resulting ledger state is an ordinary fixed `set`
  contribution with canonical provenance. Pack targets, catalogs, labels,
  directions, and step values are never copied into feature-specific persisted
  character state.
- Cross-owner Companion runtime commands follow the existing logical-atomic pattern:
  prevalidate the entire owner-resolved plan, apply only compensatable public
  owner commands, commit action/use last, and compensate all
  earlier mutations if a later operation fails. No new transaction manager is
  introduced.
- `IClassFeatureManager` and `IEffectsManager` must remain acyclic.
  Leveling exposes selected subsystem action sources through the narrow
  `getSelectedSubsystemRuntimeActionSources()` read boundary. Each row has exact
  profile/module/option/repeated-box identity and a pack-authored action
  definition; a canonical factory derives the stable source id. Runtime Effects
  discovers and owns action state from that boundary.
  Class Feature does not query Runtime Effects while building its owner read
  model. `ICharacterSheetManager` projects their separate read models for UI and
  export without copying either owner's state.
- Downtime Stress mirroring occurs inside the Rest owner's logical command from
  the exact committed primary Stress delta and is compensated on failure. The
  completed-rest event handles rest-boundary recovery only; no transient
  cross-command accumulator or per-move event is permitted.
- Attached-profile owner read models remain narrow and domain-specific.
  `ICharacterSheetManager` composes their capability-based generic Sheet model:
  identity, setup status, scalar rows, counters, attacks, Experiences, training
  summary, and rules/actions are typed capability records. The core interface
  must not expose Companion-named fields or omit pack-provided labels and limits.
- Subsystem attack metadata owns required references to its editable description
  and damage-type setup fields. Pack validation and application translation
  verify those references. `ICharacterSheetManager` resolves the referenced
  attached setup values and combines them with the exact primary Derived
  Proficiency; views receive the completed typed attack presentation and never
  match setup-field ids, labels, order, or input kinds.
- The same composed model exposes `features` using the existing
  `CharacterSheetFeatureSummaryReadModel`, whose canonical source kinds include
  `subsystem_training`. Rows come from the exact profile's selected Leveling
  options and existing owner-resolved class/subclass references matched by
  canonical source kind/id, preserving owned-card filtering. They reuse the
  existing shared feature card/action dialog. Action
  lookup stays within that profile's owner-provided actions; view code must not
  manufacture provenance or substitute a primary/class action identity.
- Command/reference guidance uses existing typed non-setup rule sections from
  the pack boundary. The view never parses raw numbered setup prose. Attached
  Sheet printing renders the same owner-built model through the existing
  Settings-owned `Export Character Sheet PDF` lifecycle. A printable attached
  profile contributes one conditional final page after all existing pages
  produced by the normal character export; it does not expose a separate export
  command, owner, or persisted export state.
- `INotesManager` remains the portrait/description owner. Its existing cosmetic
  read and command boundary is replaced with exact-`profileId` reads and
  commands. `CharacterDocument.notes` is one `IProfileNotesState[]` collection,
  following the same profile-scoping convention as Experiences, with at most
  one record per profile. Existing primary consumers pass the actual primary
  profile id; no unscoped overload, alias, legacy singular storage path, or
  Companion-specific record is retained. Missing eligible records read as
  empty and the first accepted Notes mutation creates the record through the
  owner. Strict import/cache validation accepts only the collection shape; no
  migration from the former singular object is required. The existing
  `Notes / Background` view uses the same owner-provided profile-selector pattern
  as Experiences and reuses one portrait/description implementation for primary
  and attached profiles. Attached Companion selection exposes only those two
  cosmetic fields; primary-only Notes data remains primary-scoped. The Companion
  Sheet projects them read-only. Views do not create attached-profile media
  state or a second editor.
