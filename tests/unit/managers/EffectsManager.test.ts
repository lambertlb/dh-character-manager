import test from 'node:test';
import assert from 'node:assert/strict';

import { EffectsManager } from '../../../src/app/managers/EffectsManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  CharacterCustomEffect,
  CharacterScalarKey,
  DerivedDataEnhancementTemplateSource,
  DerivedDataState,
  EnhancementContributionInput,
  EnhancementContributionRequest,
  EnhancementEntry,
  ICustomContentManager,
  ICharacterStorageManager,
  ExperiencesManager as IExperiencesManager,
  IEnhancementManager,
  IPackManager,
  IEffectsManager,
  PersistedEnhancementContribution,
  EffectsConditionPackReadModelEntry,
} from '../../../src/app/types.ts';

const PRIMARY = 'primary';
const EVASION = CharacterScalarDefinition.COMBAT_EVASION.key;
const MAJOR_THRESHOLD = CharacterScalarDefinition.COMBAT_MAJOR_DAMAGE_THRESHOLD.key;
const SEVERE_THRESHOLD = CharacterScalarDefinition.COMBAT_SEVERE_DAMAGE_THRESHOLD.key;
const ATTACK_ROLL = CharacterScalarDefinition.COMBAT_ATTACK_ROLL.key;
const DAMAGE = CharacterScalarDefinition.COMBAT_DAMAGE.key;
const PROFICIENCY = CharacterScalarDefinition.COMBAT_PROFICIENCY.key;
const MAX_HOPE = CharacterScalarDefinition.RESOURCE_MAX_HOPE.key;
const MAX_ARMOR_SLOTS = CharacterScalarDefinition.RESOURCE_MAX_ARMOR_SLOTS.key;

function fixed(value: number) {
  return { kind: 'fixed' as const, value };
}

function contribution(
  overrides: Partial<PersistedEnhancementContribution> = {},
): PersistedEnhancementContribution {
  return {
    id: 'contribution-1',
    sourceKind: 'manual',
    sourceId: 'manual:test',
    profileId: PRIMARY,
    target: EVASION,
    operation: 'add',
    amount: fixed(1),
    duration: 'until_removed',
    ...overrides,
  };
}

function customEffect(overrides: Partial<CharacterCustomEffect> = {}): CharacterCustomEffect {
  return {
    id: 'custom-storm-blessing',
    name: 'Storm Blessing',
    sourceKind: 'custom-content',
    sourceId: 'custom-storm-blessing',
    sourceLabel: 'Storm Blessing',
    description: 'Lightning gathers around your blade.',
    enhancements: [{
      id: 'storm-bonus',
      sourceText: '+2 damage until your next long rest.',
      duration: { kind: 'until_long_rest' },
      effects: [{
        type: 'modifier',
        target: DAMAGE,
        operation: 'add',
        amount: fixed(2),
      }],
    }],
    ...overrides,
  };
}

class FakePackOwner {
  isPackLoaded() { return true; }
  conditions: EffectsConditionPackReadModelEntry[] = [];
  provenance = new Map<string, { name: string; source: string }>();

  getEffectsPackReadModel() {
    return { conditions: structuredClone(this.conditions) };
  }
  getEnhancementProvenanceReadModel(entry: PersistedEnhancementContribution) {
    return structuredClone(this.provenance.get(entry.id) ?? null);
  }
}

class FakeCustomContentOwner {
  effects: CharacterCustomEffect[] = [];

  getCustomEffects(): CharacterCustomEffect[] {
    return structuredClone(this.effects);
  }
}

class FakeProfileOwner {
  profiles = [
    { id: PRIMARY, kind: 'character', label: 'Arden', baseValues: {}, playState: {}, progression: {} },
    { id: 'companion', kind: 'companion', label: 'Ash', baseValues: {}, playState: {}, progression: {} },
  ];
  getPlayState() { return { profiles: structuredClone(this.profiles), moduleStates: [], activeModes: [], featureActionActivations: [], featureActionUses: [] } as never; }
}

class FakeExperiencesOwner {
  records = [
    { id: 'scout', profileId: 'companion', name: 'Scout', modifier: 2, modifierKey: 'experience.modifier.scout' },
  ];
  listExperiences(profileId: string) { return structuredClone(this.records.filter((entry) => entry.profileId === profileId)) as never; }
}

type EffectsEnhancementBoundary = Pick<
  IEnhancementManager,
  | 'getSnapshot'
  | 'getContributionsBySource'
  | 'createContributionsFromEnhancementRecords'
  | 'reconcileSourceContributions'
  | 'removeRequestsAndContributionsBySource'
>;

class FakeEnhancementOwner implements EffectsEnhancementBoundary {
  state: DerivedDataState = { requests: [], contributions: [] };
  translationOutput: PersistedEnhancementContribution[] = [];
  translationCalls: Array<{
    records: unknown;
    source: DerivedDataEnhancementTemplateSource;
  }> = [];
  reconcileCalls: EnhancementContributionRequest[] = [];
  removeCalls: Array<{ sourceKind: string; sourceIds: string | readonly string[] }> = [];
  reconcileError: Error | null = null;
  writeCount = 0;

  getSnapshot(): DerivedDataState {
    return structuredClone(this.state);
  }

  getContributionsBySource(sourceKind: string, sourceId: string): EnhancementEntry[] {
    return structuredClone(this.state.contributions.filter((entry) => (
      entry.sourceKind === sourceKind && entry.sourceId === sourceId
    )));
  }

  createContributionsFromEnhancementRecords(
    records: unknown,
    source: DerivedDataEnhancementTemplateSource,
  ): EnhancementEntry[] {
    this.translationCalls.push({
      records: structuredClone(records),
      source: structuredClone(source),
    });
    return structuredClone(this.translationOutput);
  }

  reconcileSourceContributions(request: EnhancementContributionRequest): DerivedDataState {
    this.reconcileCalls.push(structuredClone(request));
    if (this.reconcileError) {
      throw this.reconcileError;
    }
    const other = this.state.contributions.filter((entry) => (
      entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId
    ));
    const next = [...other, ...structuredClone(request.contributions)];
    if (JSON.stringify(next) !== JSON.stringify(this.state.contributions)) {
      this.writeCount += 1;
      this.state.contributions = next;
    }
    return this.getSnapshot();
  }

  removeRequestsAndContributionsBySource(
    sourceKind: string,
    sourceIds: string | readonly string[],
  ): DerivedDataState {
    this.removeCalls.push({ sourceKind, sourceIds: structuredClone(sourceIds) });
    const ids = new Set(typeof sourceIds === 'string' ? [sourceIds] : sourceIds);
    const next = this.state.contributions.filter((entry) => (
      entry.sourceKind !== sourceKind || !ids.has(entry.sourceId)
    ));
    if (JSON.stringify(next) !== JSON.stringify(this.state.contributions)) {
      this.writeCount += 1;
      this.state.contributions = next;
    }
    return this.getSnapshot();
  }
}

function createHarness(): {
  manager: IEffectsManager;
  pack: FakePackOwner;
  customContent: FakeCustomContentOwner;
  enhancements: FakeEnhancementOwner;
  profiles: FakeProfileOwner;
  experiences: FakeExperiencesOwner;
  eventState: { publications: number };
} {
  const pack = new FakePackOwner();
  const customContent = new FakeCustomContentOwner();
  const enhancements = new FakeEnhancementOwner();
  const profiles = new FakeProfileOwner();
  const experiences = new FakeExperiencesOwner();
  const eventState = { publications: 0 };
  const eventBus = new Proxy({ on() {}, off() {} }, {
    get(target, property) {
      if (property in target) return target[property as keyof typeof target];
      return () => { eventState.publications += 1; };
    },
  });
  const manager: IEffectsManager = new EffectsManager({
    eventBus: eventBus as never,
    packManager: pack as unknown as Pick<IPackManager, 'getEffectsPackReadModel'>,
    customContentManager: customContent as unknown as Pick<ICustomContentManager, 'getCustomEffects'>,
    characterManager: profiles as unknown as Pick<ICharacterStorageManager, 'getPlayState'>,
    experiencesManager: experiences as unknown as Pick<IExperiencesManager, 'listExperiences'>,
    enhancementManager: enhancements,
  });
  return { manager, pack, customContent, enhancements, profiles, experiences, eventState };
}

function manualInput(
  target: CharacterScalarKey,
  overrides: Partial<Omit<EnhancementContributionInput, 'target'>> = {},
): EnhancementContributionInput {
  return {
    target,
    operation: overrides.operation ?? 'add',
    amount: overrides.amount ?? fixed(1),
    duration: overrides.duration ?? 'until_removed',
  };
}

test('all public IEffectsManager members are available', () => {
  const { manager } = createHarness();

  assert.deepEqual(
    [
      'getAvailableEffectsReadModel',
      'getActiveEffectsSummaryReadModel',
      'applyManualEffect',
      'removeManualEffect',
      'applyConditionEffect',
      'removeConditionEffect',
      'applyCustomEffect',
      'removeCustomEffect',
      'getFeatureActionsReadModel',
      'activateFeatureAction',
      'endFeatureAction',
      'advanceFeatureActionDie',
    ].map((member) => typeof manager[member as keyof IEffectsManager]),
    Array.from({ length: 12 }, () => 'function'),
  );
});

test('available read model composes stable manual, condition, and sorted custom rows from owners', () => {
  const { manager, pack, customContent, enhancements } = createHarness();
  pack.conditions = [
    { id: 'vulnerable', name: 'Vulnerable', text: 'Take additional damage.' },
    { id: 'hidden', name: 'Hidden', text: 'Attacks against you have disadvantage.' },
  ];
  customContent.effects = [
    customEffect({ id: 'custom-z', name: 'Zephyr', sourceLabel: 'Zephyr' }),
    customEffect(),
  ];
  enhancements.state.contributions = [
    contribution({ id: 'manual:evasion', sourceId: 'manual:combat.evasion' }),
    contribution({ id: 'condition:hidden', sourceKind: 'condition', sourceId: 'hidden' }),
    contribution({
      id: 'custom-storm',
      sourceKind: 'custom-content',
      sourceId: 'custom-storm-blessing',
      target: DAMAGE,
    }),
  ];

  const first = manager.getAvailableEffectsReadModel();
  const manualRows = first.rows.filter((row) => row.type === 'manual_modifier');
  const conditionRows = first.rows.filter((row) => row.type === 'condition');
  const customRows = first.rows.filter((row) => row.type === 'custom_effect');

  assert.equal(manualRows.length, 16);
  assert.deepEqual(manualRows.map((row) => row.name), [
    'Agility',
    'Strength',
    'Finesse',
    'Instinct',
    'Presence',
    'Knowledge',
    'Evasion',
    'Armor Score',
    'Damage Threshold Bonus',
    'Attack Roll',
    'Spellcast',
    'Damage',
    'Max Hit Point Slots',
    'Max Stress Slots',
    'Max Hope Slots',
    'Max Armor Slots',
  ]);
  assert.equal(manualRows.filter((row) => row.name === 'Damage Threshold Bonus').length, 1);
  assert.equal(manualRows.some((row) => row.target === PROFICIENCY), false);
  assert.equal(manualRows.some((row) => row.target === MAX_HOPE), true);
  assert.equal(manualRows.some((row) => row.target === MAX_ARMOR_SLOTS), true);
  assert.equal(manualRows.find((row) => row.target === EVASION)?.active, true);
  assert.deepEqual(conditionRows.map((row) => row.name), ['Vulnerable', 'Hidden']);
  assert.equal(conditionRows.find((row) => row.name === 'Hidden')?.active, true);
  assert.match(conditionRows.find((row) => row.name === 'Hidden')?.detailsText ?? '', /disadvantage/i);
  assert.deepEqual(customRows.map((row) => row.name), ['Storm Blessing', 'Zephyr']);
  assert.equal(customRows[0].active, true);
  assert.equal(customRows[0].target, DAMAGE);
  assert.equal(customRows[0].operation, 'add');
  assert.deepEqual(customRows[0].amount, fixed(2));
  assert.equal(customRows[0].duration, 'until_long_rest');
  assert.match(customRows[0].detailsText ?? '', /Lightning gathers/);

  first.rows[0].name = 'mutated';
  assert.notEqual(manager.getAvailableEffectsReadModel().rows[0].name, 'mutated');
});

test('custom read rows describe dice, scalar lookup, selected, and record targets without resolving them', () => {
  const { manager, customContent } = createHarness();
  customContent.effects = [
    customEffect({
      id: 'custom-dice',
      name: 'Dice',
      sourceId: 'custom-dice',
      sourceLabel: 'Dice',
      enhancements: [{
        id: 'dice',
        duration: { kind: 'until_removed' },
        effects: [{
          type: 'modifier',
          target: { kind: 'selected_target' },
          operation: 'add',
          amount: { kind: 'dice', count: 1, dieSize: 6 },
        }],
      }],
    }),
    customEffect({
      id: 'custom-lookup',
      name: 'Lookup',
      sourceId: 'custom-lookup',
      sourceLabel: 'Lookup',
      enhancements: [{
        id: 'lookup',
        duration: { kind: 'until_removed' },
        effects: [{
          type: 'modifier',
          target: DAMAGE,
          operation: 'add',
          amount: { kind: 'scalar_lookup', target: PROFICIENCY },
        }],
      }],
    }),
    customEffect({
      id: 'custom-experience',
      name: 'Experience',
      sourceId: 'custom-experience',
      sourceLabel: 'Experience',
      enhancements: [{
        id: 'experience',
        duration: { kind: 'until_removed' },
        effects: [{
          type: 'modifier',
          target: CharacterScalarDefinition.EXPERIENCE_MODIFIER.key,
          operation: 'subtract',
          amount: fixed(1),
        }],
      }],
    }),
  ];

  const rows = manager.getAvailableEffectsReadModel().rows.filter((row) => row.type === 'custom_effect');

  assert.equal(rows.find((row) => row.name === 'Dice')?.target, null);
  assert.match(rows.find((row) => row.name === 'Dice')?.detailsText ?? '', /\+1d6 Selected Target/);
  assert.match(rows.find((row) => row.name === 'Lookup')?.detailsText ?? '', /\+\{Proficiency\} Damage/);
  assert.equal(rows.find((row) => row.name === 'Experience')?.target, null);
  assert.match(rows.find((row) => row.name === 'Experience')?.detailsText ?? '', /-1 Experience/);
});

test('active summary filters non-scalar ledger markers and preserves sorting, provenance, labels, and clearing policy', () => {
  const { manager, enhancements } = createHarness();
  enhancements.state.contributions = [
    contribution({
      id: 'manual:damage',
      sourceId: 'manual:combat.damage',
      target: DAMAGE,
      amount: fixed(3),
    }),
    contribution({
      id: 'equipment:blade',
      sourceKind: 'equipment',
      sourceId: 'blade',
      target: ATTACK_ROLL,
      duration: 'conditional',
    }),
    contribution({
      id: 'condition:hidden',
      sourceKind: 'condition',
      sourceId: 'hidden',
      target: EVASION,
      operation: 'subtract',
      duration: 'until_short_rest',
    }),
    {
      id: 'multiclass',
      sourceKind: 'leveling',
      sourceId: 'multiclass',
      profileId: PRIMARY,
      kind: 'multiclass-slot',
      value: 1,
      duration: 'permanent',
    },
  ];

  const rows = manager.getActiveEffectsSummaryReadModel().rows;

  assert.deepEqual(rows.map((row) => row.id), [
    'condition:hidden',
    'equipment:blade',
    'manual:damage',
  ]);
  assert.deepEqual(rows.map((row) => row.activeId), rows.map((row) => row.id));
  assert.equal(rows.find((row) => row.id === 'manual:damage')?.canRemove, true);
  assert.equal(rows.find((row) => row.id === 'manual:damage')?.clearingBehavior, 'Remove from Effects');
  assert.equal(rows.find((row) => row.id === 'equipment:blade')?.canRemove, false);
  assert.equal(rows.find((row) => row.id === 'equipment:blade')?.clearingBehavior, 'Clear through equipment workflow');
  assert.equal(rows.find((row) => row.id === 'equipment:blade')?.targetLabel, 'Attack Roll');
  assert.deepEqual(rows.map((row) => [row.targetProfileId, row.targetProfileLabel]), [
    ['primary', 'Arden'], ['primary', 'Arden'], ['primary', 'Arden'],
  ]);
});

test('active summary resolves exact-profile dynamic Experience targets without cross-profile fallback', () => {
  const { manager, enhancements, profiles, experiences } = createHarness();
  profiles.profiles.push({ id: 'other', kind: 'companion', label: 'Bramble', baseValues: {}, playState: {}, progression: {} });
  experiences.records.push({
    id: 'scout', profileId: 'other', name: 'Wrong Scout', modifier: 2, modifierKey: 'experience.modifier.scout',
  });
  enhancements.state.contributions = [contribution({
    id: 'intelligent:scout', sourceKind: 'companion-training', sourceId: 'request:intelligent',
    profileId: 'companion', target: 'experience.modifier.scout', optionId: 'intelligent',
    selectedExperienceIds: ['scout'],
  })];

  assert.deepEqual(manager.getActiveEffectsSummaryReadModel().rows.map((row) => ({
    targetProfileId: row.targetProfileId,
    targetProfileLabel: row.targetProfileLabel,
    targetLabel: row.targetLabel,
  })), [{ targetProfileId: 'companion', targetProfileLabel: 'Ash', targetLabel: 'Scout' }]);
});

test('malformed Experience provenance safely uses generic targets without cross-profile labels or side effects', () => {
  const { manager, enhancements, experiences, eventState } = createHarness();
  experiences.records.push({
    id: 'foreign', profileId: 'primary', name: 'Foreign Record', modifier: 2, modifierKey: 'experience.modifier.shared',
  });
  enhancements.state.contributions = [
    contribution({ id: 'missing-selection', profileId: 'companion', target: 'experience.modifier.missing' }),
    contribution({ id: 'multiple-selections', profileId: 'companion', target: 'experience.modifier.scout', selectedExperienceIds: ['scout', 'other'] }),
    contribution({ id: 'missing-record', profileId: 'companion', target: 'experience.modifier.shared', selectedExperienceIds: ['foreign'] }),
    contribution({ id: 'mismatched-key', profileId: 'companion', target: 'experience.modifier.other', selectedExperienceIds: ['scout'] }),
  ];

  const rows = manager.getActiveEffectsSummaryReadModel().rows;
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.match(row.targetLabel, /Experience[ .]modifier/iu);
    assert.notEqual(row.targetLabel, 'Scout');
    assert.notEqual(row.targetLabel, 'Foreign Record');
    assert.equal(row.targetProfileId, 'companion');
    assert.equal(row.targetProfileLabel, 'Ash');
  }
  assert.equal(enhancements.writeCount, 0);
  assert.equal(eventState.publications, 0);
});

test('active summary projects all five numeric training effects and no non-enhancement placeholders', () => {
  const { manager, enhancements, pack } = createHarness();
  const rows = [
    contribution({ id: 'intelligent', sourceKind: 'companion-training', profileId: 'companion', target: 'experience.modifier.scout', optionId: 'intelligent', selectedExperienceIds: ['scout'] }),
    contribution({ id: 'light', sourceKind: 'companion-training', profileId: 'primary', target: MAX_HOPE, optionId: 'light' }),
    contribution({ id: 'vicious-die', sourceKind: 'subclassFoundation', profileId: 'companion', target: 'combat.damage_die_size', operation: 'set', optionId: 'vicious' }),
    contribution({ id: 'vicious-range', sourceKind: 'subclassFoundation', profileId: 'companion', target: 'combat.attack_range_step', operation: 'set', optionId: 'vicious' }),
    contribution({ id: 'resilient', sourceKind: 'companion-training', profileId: 'companion', target: 'resource.max_stress', optionId: 'resilient' }),
    contribution({ id: 'aware', sourceKind: 'companion-training', profileId: 'companion', target: EVASION, optionId: 'aware' }),
  ];
  enhancements.state.contributions = rows;
  for (const row of rows) pack.provenance.set(row.id, { name: row.optionId!, source: 'Companion Training' });

  const summary = manager.getActiveEffectsSummaryReadModel().rows;
  assert.deepEqual(new Set(summary.map((row) => row.id)), new Set(rows.map((row) => row.id)));
  assert.equal(summary.filter((row) => row.name === 'vicious').length, 2);
  assert.equal(summary.some((row) => ['Creature Comfort', 'Armored', 'Bonded'].includes(row.name)), false);
  assert.equal(enhancements.writeCount, 0);
});

test('source-owned active rows retain every established clearing instruction and generic fallback', () => {
  const { manager, enhancements } = createHarness();
  const expected = new Map([
    ['equipment', 'Clear through equipment workflow'],
    ['item', 'Clear through item workflow'],
    ['rest', 'Clear through rest workflow'],
    ['advancement', 'Clear through Leveling'],
    ['class', 'Clear through Class'],
    ['card', 'Clear through Domains/Cards'],
    ['other-owner', 'Clear through owning workflow'],
  ]);
  enhancements.state.contributions = Array.from(expected.keys(), (sourceKind, index) => contribution({
    id: `source:${index}`,
    sourceKind,
    sourceId: `source-${index}`,
  }));

  const rows = manager.getActiveEffectsSummaryReadModel().rows;

  for (const [sourceKind, clearingBehavior] of expected) {
    const row = rows.find((candidate) => candidate.id === `source:${Array.from(expected.keys()).indexOf(sourceKind)}`);
    assert.equal(row?.clearingBehavior, clearingBehavior);
    assert.equal(row?.canRemove, false);
  }
});

test('source-owned active rows use exact pack-resolved leaf provenance without persisting display labels', () => {
  const { manager, pack, enhancements } = createHarness();
  const entry = contribution({
    id: 'runtime-mode:thick-hide', sourceKind: 'runtime-mode', sourceId: 'alternateForm',
    optionId: 'beastform-options:powerful-beast', featureId: 'thick-hide',
    templateId: 'powerful-beast-thick-hide-damage-thresholds',
  });
  enhancements.state.contributions = [entry];
  pack.provenance.set(entry.id, { name: 'Thick Hide', source: 'Powerful Beast — Thick Hide' });

  const row = manager.getActiveEffectsSummaryReadModel().rows[0];
  assert.equal(row?.name, 'Thick Hide');
  assert.equal(row?.source, 'Powerful Beast — Thick Hide');
  assert.equal('name' in entry || 'sourceLabel' in entry, false);
});

test('active custom contributions use the authored custom row and custom-content clearing policy', () => {
  const { manager, customContent, enhancements } = createHarness();
  customContent.effects = [customEffect()];
  enhancements.state.contributions = [
    contribution({
      id: 'custom:storm',
      sourceKind: 'custom-content',
      sourceId: 'custom-storm-blessing',
      target: DAMAGE,
    }),
  ];

  const row = manager.getActiveEffectsSummaryReadModel().rows[0];

  assert.equal(row.name, 'Storm Blessing');
  assert.equal(row.source, 'Custom Content');
  assert.equal(row.type, 'custom_effect');
  assert.equal(row.canRemove, true);
  assert.equal(row.clearingBehavior, 'Remove from Effects');
});

test('manual activation delegates one exact-profile canonical source batch and reapplication stays duplicate-free', () => {
  const { manager, enhancements } = createHarness();
  const input = manualInput(EVASION, {
    operation: 'subtract',
    amount: fixed(2),
    duration: 'until_short_rest',
  });

  manager.applyManualEffect(input);
  manager.applyManualEffect(input);

  assert.deepEqual(enhancements.reconcileCalls[0], {
    sourceKind: 'manual',
    sourceId: 'manual:combat.evasion',
    contributions: [{
      id: 'manual:combat.evasion',
      sourceKind: 'manual',
      sourceId: 'manual:combat.evasion',
      profileId: PRIMARY,
      target: EVASION,
      operation: 'subtract',
      amount: fixed(2),
      duration: 'until_short_rest',
    }],
  });
  assert.equal(enhancements.state.contributions.length, 1);
  assert.equal(enhancements.writeCount, 1);
  assert.equal(manager.getAvailableEffectsReadModel().rows.find((row) => row.target === EVASION)?.active, true);
});

test('Max Hope scar activation and removal use one canonical manual contribution and active summary', () => {
  const { manager, enhancements } = createHarness();

  manager.applyManualEffect(manualInput(MAX_HOPE, {
    operation: 'subtract',
    amount: fixed(1),
    duration: 'permanent',
  }));

  assert.deepEqual(enhancements.reconcileCalls.at(-1), {
    sourceKind: 'manual',
    sourceId: 'manual:resource.max_hope',
    contributions: [{
      id: 'manual:resource.max_hope',
      sourceKind: 'manual',
      sourceId: 'manual:resource.max_hope',
      profileId: PRIMARY,
      target: MAX_HOPE,
      operation: 'subtract',
      amount: fixed(1),
      duration: 'permanent',
    }],
  });
  assert.deepEqual(manager.getActiveEffectsSummaryReadModel().rows.map((row) => ({
    name: row.name,
    target: row.target,
    operation: row.operation,
    amount: row.amount,
    duration: row.duration,
  })), [{
    name: 'Max Hope Slots',
    target: MAX_HOPE,
    operation: 'subtract',
    amount: fixed(1),
    duration: 'permanent',
  }]);

  manager.removeManualEffect(MAX_HOPE);

  assert.deepEqual(enhancements.removeCalls.at(-1), {
    sourceKind: 'manual',
    sourceIds: 'manual:resource.max_hope',
  });
  assert.deepEqual(manager.getActiveEffectsSummaryReadModel().rows, []);
});

test('one Damage Threshold Bonus activation atomically creates both canonical threshold contributions', () => {
  const { manager, enhancements } = createHarness();
  const row = manager.getAvailableEffectsReadModel().rows.find((entry) => (
    entry.name === 'Damage Threshold Bonus'
  ));
  assert.ok(row?.target);

  manager.applyManualEffect(manualInput(row.target, {
    operation: 'subtract',
    amount: fixed(2),
    duration: 'until_long_rest',
  }));
  manager.applyManualEffect(manualInput(row.target, {
    operation: 'subtract',
    amount: fixed(2),
    duration: 'until_long_rest',
  }));

  assert.equal(enhancements.reconcileCalls.length, 2);
  assert.equal(enhancements.reconcileCalls[0].contributions.length, 2);
  assert.deepEqual(enhancements.reconcileCalls[0].contributions.map((entry) => ({
    profileId: entry.profileId,
    sourceKind: entry.sourceKind,
    sourceId: entry.sourceId,
    target: 'target' in entry ? entry.target : null,
    operation: 'operation' in entry ? entry.operation : null,
    amount: 'amount' in entry ? entry.amount : null,
    duration: entry.duration,
  })), [
    {
      profileId: PRIMARY,
      sourceKind: 'manual',
      sourceId: 'manual:combat.damage_threshold_bonus',
      target: MAJOR_THRESHOLD,
      operation: 'subtract',
      amount: fixed(2),
      duration: 'until_long_rest',
    },
    {
      profileId: PRIMARY,
      sourceKind: 'manual',
      sourceId: 'manual:combat.damage_threshold_bonus',
      target: SEVERE_THRESHOLD,
      operation: 'subtract',
      amount: fixed(2),
      duration: 'until_long_rest',
    },
  ]);
  assert.equal(enhancements.state.contributions.length, 2);
  assert.equal(enhancements.writeCount, 1);
  assert.equal(manager.getAvailableEffectsReadModel().rows.filter((entry) => (
    entry.name === 'Damage Threshold Bonus'
  )).length, 1);
  assert.equal(row.id, 'manual:combat.damage_threshold_bonus');
});

test('Damage Threshold Bonus batch rejection is atomic and exact removal clears both contributions only', () => {
  const { manager, enhancements } = createHarness();
  const row = manager.getAvailableEffectsReadModel().rows.find((entry) => (
    entry.name === 'Damage Threshold Bonus'
  ));
  assert.ok(row?.target);
  enhancements.state.contributions = [
    contribution({
      id: 'equipment:threshold',
      sourceKind: 'equipment',
      sourceId: 'armor',
      target: MAJOR_THRESHOLD,
    }),
  ];
  enhancements.reconcileError = new Error('batch rejected');

  assert.throws(() => manager.applyManualEffect(manualInput(row.target)), /batch rejected/);
  assert.deepEqual(enhancements.state.contributions.map((entry) => entry.id), ['equipment:threshold']);

  enhancements.reconcileError = null;
  manager.applyManualEffect(manualInput(row.target));
  manager.removeManualEffect(row.target);

  assert.deepEqual(enhancements.removeCalls.at(-1), {
    sourceKind: 'manual',
    sourceIds: 'manual:combat.damage_threshold_bonus',
  });
  assert.deepEqual(enhancements.state.contributions.map((entry) => entry.id), ['equipment:threshold']);
});

test('manual commands reject unavailable targets before any enhancement-owner mutation', () => {
  const { manager, enhancements } = createHarness();

  assert.throws(() => manager.applyManualEffect(manualInput(PROFICIENCY)), /not available/i);
  assert.throws(() => manager.removeManualEffect(PROFICIENCY), /not available/i);

  assert.equal(enhancements.reconcileCalls.length, 0);
  assert.equal(enhancements.removeCalls.length, 0);
  assert.equal(enhancements.writeCount, 0);
});

test('condition commands translate through IEnhancementManager and reconcile or remove only the exact source', () => {
  const { manager, pack, enhancements } = createHarness();
  const condition = {
    id: 'focused',
    name: 'Focused',
    text: 'You have advantage.',
    enhancements: [{ id: 'focused-template' }],
  };
  pack.conditions = [condition];
  enhancements.translationOutput = [
    contribution({
      id: 'condition:focused:1',
      sourceKind: 'condition',
      sourceId: 'focused',
      target: ATTACK_ROLL,
    }),
  ];

  manager.applyConditionEffect('focused');

  assert.deepEqual(enhancements.translationCalls[0], {
    records: condition.enhancements,
    source: { sourceKind: 'condition', sourceId: 'focused', profileId: PRIMARY },
  });
  assert.equal(enhancements.state.contributions[0].id, 'condition:focused:1');
  assert.equal(
    manager.getAvailableEffectsReadModel().rows.find((row) => row.id === 'condition:focused')?.active,
    true,
  );

  manager.removeConditionEffect('focused');
  assert.deepEqual(enhancements.removeCalls.at(-1), {
    sourceKind: 'condition',
    sourceIds: ['focused'],
  });
  assert.equal(enhancements.state.contributions.length, 0);
});

test('condition commands reject missing and non-actionable rows without partial writes', () => {
  const { manager, pack, enhancements } = createHarness();
  pack.conditions = [{ id: 'hidden', name: 'Hidden', text: '' }];

  assert.throws(() => manager.applyConditionEffect('missing'), /not available/i);
  assert.throws(() => manager.removeConditionEffect('missing'), /not available/i);
  assert.throws(() => manager.applyConditionEffect('hidden'), /no actionable/i);

  assert.equal(enhancements.reconcileCalls.length, 0);
  assert.equal(enhancements.removeCalls.length, 0);
  assert.equal(enhancements.writeCount, 0);
});

test('custom-effect commands preserve source metadata and delegate exact-profile translation, reconciliation, and cleanup', () => {
  const { manager, customContent, enhancements } = createHarness();
  customContent.effects = [customEffect({
    sourceKind: 'custom-content',
    sourceId: 'stable-source',
    appliedAtLevel: 4,
  })];
  enhancements.translationOutput = [
    contribution({
      id: 'custom:storm:1',
      sourceKind: 'custom-content',
      sourceId: 'custom-storm-blessing',
      target: DAMAGE,
      appliedAtLevel: 4,
    }),
  ];

  manager.applyCustomEffect('custom-storm-blessing');

  assert.deepEqual(enhancements.translationCalls[0], {
    records: customContent.effects[0].enhancements,
    source: {
      sourceKind: 'custom-content',
      sourceId: 'custom-storm-blessing',
      profileId: PRIMARY,
      appliedAtLevel: 4,
    },
  });
  assert.equal(enhancements.state.contributions[0].id, 'custom:storm:1');
  assert.equal(manager.getAvailableEffectsReadModel().rows.at(-1)?.active, true);

  manager.removeCustomEffect('custom-storm-blessing');
  assert.deepEqual(enhancements.removeCalls.at(-1), {
    sourceKind: 'custom-content',
    sourceIds: ['custom-storm-blessing', 'stable-source'],
  });
  assert.equal(enhancements.state.contributions.length, 0);
});

test('custom-effect commands reject missing and text-only rows while preserving readable inactive details', () => {
  const { manager, customContent, enhancements } = createHarness();
  customContent.effects = [customEffect({
    id: 'custom-lantern',
    name: 'Lantern Glow',
    sourceId: 'custom-lantern',
    sourceLabel: 'Lantern Glow',
    description: 'The area around you is dimly lit.',
    enhancements: undefined,
  })];

  assert.throws(() => manager.applyCustomEffect('missing'), /not available/i);
  assert.throws(() => manager.removeCustomEffect('missing'), /not available/i);
  assert.throws(() => manager.applyCustomEffect('custom-lantern'), /no actionable/i);

  const row = manager.getAvailableEffectsReadModel().rows.at(-1);
  assert.equal(row?.active, false);
  assert.equal(row?.target, null);
  assert.equal(row?.operation, null);
  assert.equal(row?.amount, null);
  assert.equal(row?.duration, null);
  assert.equal(row?.detailsText, 'The area around you is dimly lit.');
  assert.equal(enhancements.reconcileCalls.length, 0);
  assert.equal(enhancements.writeCount, 0);
});

test('owner changes are reflected on the next read without runtime-effects cache or event-owned duplicate state', () => {
  const { manager, pack, customContent, enhancements } = createHarness();
  assert.equal(manager.getAvailableEffectsReadModel().rows.some((row) => row.type === 'condition'), false);

  pack.conditions = [{ id: 'hidden', name: 'Hidden', text: 'Hidden text.' }];
  customContent.effects = [customEffect()];
  enhancements.state.contributions = [
    contribution({ id: 'condition:hidden', sourceKind: 'condition', sourceId: 'hidden' }),
  ];

  const rows = manager.getAvailableEffectsReadModel().rows;
  assert.equal(rows.find((row) => row.id === 'condition:hidden')?.active, true);
  assert.equal(rows.find((row) => row.id === 'custom-effect:custom-storm-blessing')?.active, false);
  assert.equal(manager.getActiveEffectsSummaryReadModel().rows.length, 1);
});

test('SRD roll and capability conditions are tracked by profile without scalar writes', () => {
  const { manager, pack, enhancements, profiles } = createHarness();
  pack.conditions = [
    { id: 'hidden', name: 'Hidden', text: 'Any rolls against a Hidden creature have disadvantage.', enhancements: [{ effects: [{ type: 'roll_rule' }] }] },
    { id: 'restrained', name: 'Restrained', text: 'Restrained characters cannot move.', enhancements: [{ effects: [{ type: 'capability' }] }] },
    { id: 'vulnerable', name: 'Vulnerable', text: 'Targeting rolls have advantage.', enhancements: [{ effects: [{ type: 'roll_rule' }] }] },
  ];
  const writes: unknown[] = [];
  Object.assign(profiles, { replacePlayState(runtime: ReturnType<typeof profiles.getPlayState>) {
    writes.push(runtime);
    profiles.profiles = structuredClone((runtime as {profiles: typeof profiles.profiles}).profiles);
  } });
  for (const condition of pack.conditions) {
    manager.applyConditionEffect(condition.id);
    manager.applyConditionEffect(condition.id);
  }
  Object.assign(profiles.profiles[1]!.playState, { activeConditionIds: ['hidden'] });
  assert.equal(writes.length, 3);
  assert.equal(manager.getAvailableEffectsReadModel().rows.filter(row => row.type==='condition' && row.active).length, 3);
  assert.deepEqual(manager.getActiveEffectsSummaryReadModel().rows.filter(row => row.targetProfileId===PRIMARY)
    .map(row => [row.name,row.target,row.detailsText]), pack.conditions.map(row => [row.name,null,row.text]));
  manager.removeConditionEffect('hidden');
  manager.removeConditionEffect('hidden');
  assert.equal(writes.length, 4);
  assert.ok(manager.getActiveEffectsSummaryReadModel().rows.some(row => row.name==='Hidden' && row.targetProfileId==='companion'));
  assert.equal(enhancements.writeCount, 0);
});
