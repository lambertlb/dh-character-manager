import test from 'node:test';
import assert from 'node:assert/strict';

import { ClassManager } from '../../../src/app/managers/ClassManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  CharacterAdvancementState,
  CharacterClassState,
  CharacterFeatureBuildChoice,
  CharacterFeatureBuildChoiceInput,
  CharacterPrimaryClassInitialization,
  CharacterState,
  DerivedDataRequest,
  EnhancementEntry,
  ICharacterStorageManager,
  IClassManager,
  IEnhancementManager,
  IPackManager,
} from '../../../src/app/types.ts';

const EMPTY_CLASS_STATE: CharacterClassState = {
  primary: { slot: 'primary', source: 'base' },
  secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
};

function request(id = 'request:multiclass'): DerivedDataRequest {
  return {
    id,
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: 'primary',
    appliedAtLevel: 5,
    requestKind: 'multiclass',
    status: 'pending',
    targetDomain: 'class',
    resolution: null,
  };
}

function marker(id = 'contrib:request:multiclass'): EnhancementEntry {
  return {
    id,
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: 'primary',
    appliedAtLevel: 5,
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  } as EnhancementEntry;
}

class FakeCharacterManager {
  classState = structuredClone(EMPTY_CLASS_STATE);
  featureChoices: CharacterFeatureBuildChoice[] = [];
  stanceAdvancement: Pick<CharacterAdvancementState, 'level' | 'stanceSelections'> = { level: 1 };
  replaceClassCount = 0;
  replaceChoicesCount = 0;
  applyCount = 0;
  resetWithClassCount = 0;
  resetCount = 0;
  unrelatedState = { note: 'preserved', equipmentIds: ['staff'] };
  lastInitialization: CharacterPrimaryClassInitialization | null = null;
  exportReconciler: ((document: CharacterState['document']) => CharacterState['document']) | null = null;

  getClassState(): CharacterClassState { return structuredClone(this.classState); }
  getAdvancementState() { return structuredClone(this.stanceAdvancement); }
  replaceClassState(value: CharacterClassState): CharacterState {
    if (JSON.stringify(value) !== JSON.stringify(this.classState)) this.replaceClassCount += 1;
    this.classState = structuredClone(value);
    return this.state();
  }
  getFeatureBuildChoices(): CharacterFeatureBuildChoice[] { return structuredClone(this.featureChoices); }
  replaceFeatureBuildChoices(value: CharacterFeatureBuildChoice[]): CharacterState {
    if (JSON.stringify(value) !== JSON.stringify(this.featureChoices)) this.replaceChoicesCount += 1;
    this.featureChoices = structuredClone(value);
    return this.state();
  }
  applyPrimaryClassInitialization(value: CharacterPrimaryClassInitialization): CharacterState {
    this.applyCount += 1;
    this.lastInitialization = structuredClone(value);
    this.classState = {
      ...this.classState,
      primary: { slot: 'primary', source: 'base', classId: value.classId },
    };
    return this.state();
  }
  resetToNewCharacterWithPrimaryClass(value: CharacterPrimaryClassInitialization): CharacterState {
    this.resetWithClassCount += 1;
    this.lastInitialization = structuredClone(value);
    const subclassId = Reflect.get(value, 'subclassId');
    this.classState = {
      primary: {
        slot: 'primary',
        source: 'base',
        classId: value.classId,
        ...(typeof subclassId === 'string' ? { subclassId } : {}),
      },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    };
    this.featureChoices = [];
    this.unrelatedState = { note: '', equipmentIds: [] };
    return this.state();
  }
  resetToNewCharacter(): CharacterState {
    this.resetCount += 1;
    this.classState = structuredClone(EMPTY_CLASS_STATE);
    this.featureChoices = [];
    this.unrelatedState = { note: '', equipmentIds: [] };
    return this.state();
  }
  registerExportReconciler(reconciler: (document: CharacterState['document']) => CharacterState['document']): void {
    this.exportReconciler = reconciler;
  }
  state(): CharacterState {
    return {
      document: {
        build: { classState: structuredClone(this.classState), featureBuildChoices: structuredClone(this.featureChoices) },
        enhancements: { requests: [], contributions: [] },
      },
    } as CharacterState;
  }
}

class FakeEnhancementManager {
  requests: DerivedDataRequest[] = [];
  contributions: EnhancementEntry[] = [];
  resolveCount = 0;
  rejectResolution = false;
  onResolve: (() => void) | null = null;

  getPendingRequests(): DerivedDataRequest[] {
    return structuredClone(this.requests.filter((entry) => entry.status === 'pending'));
  }
  getPendingMulticlassRequests(): DerivedDataRequest[] {
    return this.getPendingRequests().filter((entry) => entry.requestKind === 'multiclass' && entry.targetDomain === 'class');
  }
  getContribution(id: string): EnhancementEntry | null {
    return structuredClone(this.contributions.find((entry) => entry.id === id) ?? null);
  }
  getActiveMulticlassContributions(): EnhancementEntry[] {
    return structuredClone(this.contributions.filter((entry) => entry.kind === 'multiclass-slot'));
  }
  hasActiveMulticlassContribution(): boolean { return this.getActiveMulticlassContributions().length > 0; }
  hasPendingMulticlassRequest(): boolean { return this.getPendingMulticlassRequests().length > 0; }
  resolveMulticlassRequest(id: string): EnhancementEntry | null {
    const pending = this.requests.find((entry) => entry.id === id && entry.status === 'pending');
    if (!pending) return null;
    this.resolveCount += 1;
    if (this.rejectResolution) {
      this.onResolve?.();
      return null;
    }
    this.requests = this.requests.filter((entry) => entry.id !== id);
    const contribution = marker(`contrib:${id}`);
    this.contributions.push(contribution);
    this.onResolve?.();
    return structuredClone(contribution);
  }
}

const packManager = {
  getClassPackReadModel: () => ({
    classes: [{
      id: 'guardian', name: 'Guardian', description: '', overviewText: '', domains: [], startingStats: [],
      startingEvasion: 9, startingHitPoints: 7, startingStress: 5, classItems: [],
      startingInventory: { take: [], choices: [] }, suggestedTraits: [], suggestedLoadout: [],
      backgroundQuestionPrompts: [], connectionQuestionPrompts: [],
      features: [{
        id: 'guardian-style', name: 'Guardian Style', text: '', kind: 'feature',
        buildChoices: [{
          id: 'style', label: 'Style', kind: 'single_select', sourceText: '', required: true,
          options: [{ id: 'shield', label: 'Shield', value: 'shield' }],
        }],
      }],
      subclasses: [{
        id: 'stalwart', classId: 'guardian', name: 'Stalwart', description: '', foundationFeatureText: '',
        features: [{
          id: 'stalwart-focus', name: 'Stalwart Focus', text: '', kind: 'foundation',
          buildChoices: [{
            id: 'focus', label: 'Focus', kind: 'number', sourceText: '', required: true,
            min: 1, max: 3, step: 1,
          }],
        }],
      }],
    }, {
      id: 'wizard', name: 'Wizard', description: '', overviewText: '', domains: [], startingStats: [],
      startingEvasion: 11, startingHitPoints: 4, startingStress: 6, classItems: [],
      startingInventory: { take: [], choices: [] }, suggestedTraits: [], suggestedLoadout: [],
      backgroundQuestionPrompts: [], connectionQuestionPrompts: [], features: [], subclasses: [{
        id: 'scholar', classId: 'wizard', name: 'Scholar', description: '', foundationFeatureText: '',
        features: [{
          id: 'scholar-discipline', name: 'Scholar Discipline', text: '', kind: 'foundation',
          buildChoices: [{
            id: 'discipline', label: 'Discipline', kind: 'single_select', sourceText: '', required: true,
            options: [{ id: 'history', label: 'History', value: 'history' }],
          }],
        }],
      }],
    }],
  }),
} as Pick<IPackManager, 'getClassPackReadModel'>;

function createHarness(classPackManager = packManager): {
  manager: IClassManager;
  character: FakeCharacterManager;
  enhancements: FakeEnhancementManager;
} {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const manager: IClassManager = new ClassManager({
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    packManager: classPackManager,
  });
  return { manager, character, enhancements };
}

test('snapshot and readiness reads are defensive, primary-only, and side-effect free', () => {
  const { manager, character } = createHarness();
  const snapshot = manager.getSnapshot();
  snapshot.primary.classId = 'mutated';
  assert.deepEqual(manager.getSnapshot(), EMPTY_CLASS_STATE);
  assert.equal(manager.isPrimaryClassComplete(), false);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  assert.equal(manager.isPrimaryClassComplete(), true);
  character.classState.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard' };
  assert.equal(manager.isPrimaryClassComplete(), true);
  assert.equal(character.replaceClassCount, 0);
});

test('completion reports class, subclass, and required feature choices through class-owner transitions', () => {
  const { manager } = createHarness();
  assert.deepEqual(manager.missingRequirementIds, [
    'class.primary-class',
    'class.primary-subclass',
  ]);
  assert.equal(manager.hasMissingInformation, true);

  manager.setPrimaryClass('guardian');
  assert.deepEqual(manager.missingRequirementIds, [
    'class.primary-subclass',
    'class.required-feature-choices',
  ]);
  manager.setPrimarySubclass('stalwart');
  manager.setFeatureBuildChoice({
    sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style',
    buildChoiceId: 'style', value: 'shield',
  });
  assert.deepEqual(manager.missingRequirementIds, ['class.required-feature-choices']);
  manager.setFeatureBuildChoice({
    sourceKind: 'subclass', sourceId: 'stalwart', featureId: 'stalwart-focus',
    buildChoiceId: 'focus', value: 2,
  });
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.clearFeatureBuildChoice({
    sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style', buildChoiceId: 'style',
  });
  assert.deepEqual(manager.missingRequirementIds, ['class.required-feature-choices']);
  assert.equal(manager.hasMissingInformation, true);
});

test('feature build choice commands validate exact owner, feature, kind, and value before persistence', () => {
  const { manager, character } = createHarness();
  character.classState.primary = {
    slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart',
  };

  const invalidInputs: CharacterFeatureBuildChoiceInput[] = [
    { sourceKind: 'class', sourceId: 'wizard', featureId: 'guardian-style', buildChoiceId: 'style', value: 'shield' },
    { sourceKind: 'subclass', sourceId: 'guardian', featureId: 'guardian-style', buildChoiceId: 'style', value: 'shield' },
    { sourceKind: 'class', sourceId: 'guardian', featureId: 'missing', buildChoiceId: 'style', value: 'shield' },
    { sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style', buildChoiceId: 'missing', value: 'shield' },
    { sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style', buildChoiceId: 'style', value: 'sword' },
    { sourceKind: 'subclass', sourceId: 'stalwart', featureId: 'stalwart-focus', buildChoiceId: 'focus', value: 2.5 },
    { sourceKind: 'subclass', sourceId: 'stalwart', featureId: 'stalwart-focus', buildChoiceId: 'focus', value: 4 },
  ];

  for (const input of invalidInputs) {
    assert.deepEqual(manager.setFeatureBuildChoice(input), []);
  }
  assert.equal(character.replaceChoicesCount, 0);

  assert.deepEqual(manager.setFeatureBuildChoice({
    sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style',
    buildChoiceId: 'style', value: 'shield',
  }).map((entry) => entry.value), ['shield']);
  assert.equal(character.replaceChoicesCount, 1);
});

test('completion reports only active secondary multiclass requirements through every owner transition', () => {
  const { manager, character, enhancements } = createHarness();
  character.classState.primary = {
    slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart',
  };
  character.featureChoices = [{
    id: 'class:guardian:guardian-style:style', sourceKind: 'class', sourceId: 'guardian',
    featureId: 'guardian-style', buildChoiceId: 'style', value: 'shield',
  }, {
    id: 'subclass:stalwart:stalwart-focus:focus', sourceKind: 'subclass', sourceId: 'stalwart',
    featureId: 'stalwart-focus', buildChoiceId: 'focus', value: 2,
  }];
  assert.deepEqual(manager.missingRequirementIds, []);

  enhancements.requests = [request()];
  assert.deepEqual(manager.missingRequirementIds, [
    'class.secondary-class',
    'class.secondary-subclass',
  ]);

  manager.setSecondaryClass('wizard');
  assert.deepEqual(manager.missingRequirementIds, ['class.secondary-subclass']);

  manager.setSecondarySubclass('scholar');
  assert.deepEqual(manager.missingRequirementIds, ['class.secondary-required-feature-choices']);

  manager.setFeatureBuildChoice({
    sourceKind: 'subclass', sourceId: 'scholar', featureId: 'scholar-discipline',
    buildChoiceId: 'discipline', value: 'history',
  });
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  manager.clearFeatureBuildChoice({
    sourceKind: 'subclass', sourceId: 'scholar', featureId: 'scholar-discipline',
    buildChoiceId: 'discipline',
  });
  assert.deepEqual(manager.missingRequirementIds, ['class.secondary-required-feature-choices']);
});

test('initial primary selection applies generated class bases once while same-id selection is a no-op', () => {
  const { manager, character } = createHarness();
  assert.deepEqual(manager.setPrimaryClass('  guardian  ').primary, { slot: 'primary', source: 'base', classId: 'guardian' });
  assert.equal(character.applyCount, 1);
  assert.equal(character.resetWithClassCount, 0);
  assert.deepEqual(character.lastInitialization, {
    classId: 'guardian',
    baseValues: [
      { key: CharacterScalarDefinition.COMBAT_EVASION.key, value: 9 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_HIT_POINTS.key, value: 7 },
      { key: CharacterScalarDefinition.RESOURCE_MAX_STRESS.key, value: 5 },
      { key: CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key, value: 0 },
    ],
  });
  manager.setPrimaryClass('guardian');
  assert.equal(character.applyCount, 1);
});

test('an unavailable class id preserves selection behavior with neutral canonical class bases', () => {
  const { manager, character } = createHarness();
  assert.equal(manager.setPrimaryClass('homebrew').primary.classId, 'homebrew');
  assert.deepEqual(character.lastInitialization?.baseValues.map((entry) => entry.value), [0, 0, 0, 0]);
});

test('replacing an existing primary class performs one destructive canonical reset and class application', () => {
  const { manager, character } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  character.featureChoices = [{
    id: 'class:guardian:feature:choice', sourceKind: 'class', sourceId: 'guardian',
    featureId: 'feature', buildChoiceId: 'choice', value: 'old',
  }];

  const result = manager.setPrimaryClass('wizard');
  assert.deepEqual(result, {
    primary: { slot: 'primary', source: 'base', classId: 'wizard' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  assert.equal(character.resetWithClassCount, 1);
  assert.equal(character.replaceClassCount, 1);
  assert.deepEqual(character.featureChoices, []);
  assert.equal(character.lastInitialization?.baseValues[0].value, 11);
});

test('blank primary selection is a no-op when empty and a canonical reset when populated', () => {
  const { manager, character } = createHarness();
  manager.setPrimaryClass('   ');
  assert.equal(character.resetCount, 0);
  manager.setPrimaryClass('guardian');
  manager.setPrimaryClass('   ');
  assert.equal(character.resetCount, 1);
  assert.deepEqual(manager.getSnapshot(), EMPTY_CLASS_STATE);
});

test('initial primary subclass selection is ordinary construction while replacement resets to its class as fresh primary', () => {
  const { manager, character } = createHarness();
  manager.setPrimaryClass('guardian');
  const before = character.replaceClassCount;
  manager.setPrimarySubclass(' stalwart ');
  assert.equal(manager.getSnapshot().primary.subclassId, 'stalwart');
  assert.equal(character.resetWithClassCount, 0);
  manager.setPrimarySubclass('stalwart');
  assert.equal(character.replaceClassCount, before + 1);

  manager.setPrimarySubclass('other-path');
  assert.equal(character.resetWithClassCount, 1);
  assert.deepEqual(manager.getSnapshot(), {
    primary: { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'other-path' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });

  manager.setPrimarySubclass(' ');
  assert.equal(character.resetWithClassCount, 2);
  assert.deepEqual(manager.getSnapshot().primary, { slot: 'primary', source: 'base', classId: 'guardian' });
});

test('pending multiclass queries prefer the linked request and expose entitlement without mutating state', () => {
  const { manager, character, enhancements } = createHarness();
  enhancements.requests = [request('first'), request('linked')];
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, requestId: 'linked',
  };
  assert.equal(manager.getPendingMulticlassRequest()?.id, 'linked');
  assert.equal(manager.hasSecondarySlot(), true);
  character.classState.secondary = structuredClone(EMPTY_CLASS_STATE.secondary);
  assert.equal(manager.getPendingMulticlassRequest()?.id, 'first');
  assert.equal(character.replaceClassCount, 0);
});

test('beginning multiclass resolution accepts only a canonical pending multiclass request', () => {
  const { manager, character, enhancements } = createHarness();
  enhancements.requests = [request(), { ...request('wrong'), requestKind: 'trait-bonus', targetDomain: 'trait' }];
  manager.beginMulticlassResolution('wrong');
  manager.beginMulticlassResolution('missing');
  manager.beginMulticlassResolution(' ');
  assert.equal(character.replaceClassCount, 0);
  assert.deepEqual(manager.beginMulticlassResolution('request:multiclass').secondary, {
    slot: 'secondary', source: 'multiclass', enabled: true, requestId: 'request:multiclass',
  });
});

test('initial secondary selection is entitlement-scoped while secondary-class replacement promotes the new class after reset', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  assert.equal(character.resetWithClassCount, 0);

  manager.setSecondaryClass('guardian');
  assert.equal(character.resetWithClassCount, 1);
  assert.deepEqual(manager.getSnapshot(), {
    primary: { slot: 'primary', source: 'base', classId: 'guardian' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
});

test('secondary-class replacement discards all former character feature choices through complete reset', () => {
  const { manager, character, enhancements } = createHarness();
  character.classState = {
    primary: { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' },
    secondary: {
      slot: 'secondary', source: 'multiclass', enabled: true,
      contributionId: 'active', classId: 'wizard', subclassId: 'scholar',
    },
  };
  enhancements.contributions = [marker('active')];
  character.featureChoices = [
    {
      id: 'class:guardian:guardian-style:style', sourceKind: 'class', sourceId: 'guardian',
      featureId: 'guardian-style', buildChoiceId: 'style', value: 'shield',
    },
    {
      id: 'subclass:stalwart:stalwart-focus:focus', sourceKind: 'subclass', sourceId: 'stalwart',
      featureId: 'stalwart-focus', buildChoiceId: 'focus', value: 2,
    },
    {
      id: 'class:wizard:wizard-tradition:tradition', sourceKind: 'class', sourceId: 'wizard',
      featureId: 'wizard-tradition', buildChoiceId: 'tradition', value: 'knowledge',
    },
    {
      id: 'subclass:scholar:scholar-focus:focus', sourceKind: 'subclass', sourceId: 'scholar',
      featureId: 'scholar-focus', buildChoiceId: 'focus', value: 'runes',
    },
    {
      id: 'ancestry:clank:purpose:purpose', sourceKind: 'ancestry', sourceId: 'clank',
      featureId: 'purpose', buildChoiceId: 'purpose', value: 'protect',
    },
  ];

  const next = manager.setSecondaryClass('bard');

  assert.deepEqual(next, {
    primary: { slot: 'primary', source: 'base', classId: 'bard' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  assert.deepEqual(manager.getFeatureBuildChoices(), []);
  assert.equal(character.resetWithClassCount, 1);
});

test('multiclass stays pending until both secondary selections exist, then resolves once and anchors the marker', () => {
  const { manager, character, enhancements } = createHarness();
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  assert.equal(enhancements.resolveCount, 0);
  manager.setSecondarySubclass('scholar');
  assert.equal(enhancements.resolveCount, 1);
  assert.deepEqual(manager.getSnapshot().secondary, {
    slot: 'secondary', source: 'multiclass', enabled: true,
    contributionId: 'contrib:request:multiclass', classId: 'wizard', subclassId: 'scholar',
  });
  manager.resolveMulticlass('request:multiclass');
  assert.equal(enhancements.resolveCount, 1);
  assert.ok(character.replaceClassCount >= 3);
});

test('initial multiclass resolution remains stable during synchronous reentrant snapshot and completion reads', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  let reentrantSnapshot: CharacterClassState | null = null;
  let reentrantMissing: readonly string[] = [];
  enhancements.onResolve = () => {
    reentrantSnapshot = manager.getSnapshot();
    reentrantMissing = manager.missingRequirementIds;
  };

  const resolved = manager.setSecondarySubclass('scholar');

  assert.equal(character.resetCount, 0);
  assert.equal(character.resetWithClassCount, 0);
  assert.deepEqual(reentrantSnapshot, {
    primary: { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' },
    secondary: {
      slot: 'secondary', source: 'multiclass', enabled: true,
      classId: 'wizard', subclassId: 'scholar',
    },
  });
  assert.deepEqual(reentrantMissing, [
    'class.required-feature-choices',
    'class.secondary-required-feature-choices',
  ]);
  assert.deepEqual(resolved.secondary, {
    slot: 'secondary', source: 'multiclass', enabled: true,
    contributionId: 'contrib:request:multiclass', classId: 'wizard', subclassId: 'scholar',
  });
});

test('rejected initial multiclass resolution restores the pending link without resetting unrelated state', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  character.featureChoices = [{
    id: 'ancestry:clank:purpose:purpose', sourceKind: 'ancestry', sourceId: 'clank',
    featureId: 'purpose', buildChoiceId: 'purpose', value: 'protect',
  }];
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  enhancements.rejectResolution = true;
  enhancements.onResolve = () => {
    assert.equal(manager.getSnapshot().secondary.subclassId, 'scholar');
    assert.deepEqual(manager.missingRequirementIds, [
      'class.required-feature-choices',
      'class.secondary-required-feature-choices',
    ]);
  };
  const primaryBefore = structuredClone(manager.getSnapshot().primary);
  const unrelatedBefore = structuredClone(character.unrelatedState);

  const rejected = manager.setSecondarySubclass('scholar');

  assert.deepEqual(rejected, {
    primary: primaryBefore,
    secondary: {
      slot: 'secondary', source: 'multiclass', enabled: true,
      requestId: 'request:multiclass', classId: 'wizard', subclassId: 'scholar',
    },
  });
  assert.deepEqual(enhancements.requests, [request()]);
  assert.deepEqual(character.featureChoices.map((entry) => entry.id), ['ancestry:clank:purpose:purpose']);
  assert.deepEqual(character.unrelatedState, unrelatedBefore);
  assert.equal(character.resetCount, 0);
  assert.equal(character.resetWithClassCount, 0);
});

test('secondary-subclass replacement promotes its associated class and selected subclass after reset', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  manager.setSecondarySubclass('scholar');

  manager.setSecondarySubclass('other-discipline');
  assert.equal(character.resetWithClassCount, 1);
  assert.deepEqual(manager.getSnapshot(), {
    primary: {
      slot: 'primary', source: 'base', classId: 'wizard', subclassId: 'other-discipline',
    },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
});

test('explicit multiclass resolution rejects blank, unknown, mismatched, and incomplete requests', () => {
  const { manager, character, enhancements } = createHarness();
  enhancements.requests = [request()];
  manager.beginMulticlassResolution('request:multiclass');
  const before = character.replaceClassCount;
  manager.resolveMulticlass('');
  manager.resolveMulticlass('other');
  manager.resolveMulticlass('request:multiclass');
  assert.equal(enhancements.resolveCount, 0);
  assert.equal(character.replaceClassCount, before);
});

test('missing linked requests and contributions reset the complete character', () => {
  const { manager, character, enhancements } = createHarness();
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, requestId: 'missing', classId: 'wizard',
  };
  assert.equal(manager.hasSecondarySlot(), false);
  assert.deepEqual(manager.getSnapshot(), EMPTY_CLASS_STATE);
  assert.equal(character.resetCount, 1);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, contributionId: 'missing', classId: 'wizard', subclassId: 'scholar',
  };
  assert.equal(manager.hasSecondarySlot(), false);
  assert.deepEqual(manager.getSnapshot(), EMPTY_CLASS_STATE);
  assert.equal(character.resetCount, 2);
  enhancements.contributions = [marker('active')];
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true, contributionId: 'active', classId: 'wizard', subclassId: 'scholar',
  };
  assert.equal(manager.hasSecondarySlot(), true);
});

test('a missing request clears only an unestablished secondary placeholder', () => {
  const { manager, character } = createHarness();
  character.classState = {
    primary: { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' },
    secondary: {
      slot: 'secondary', source: 'multiclass', enabled: true, requestId: 'missing',
    },
  };

  assert.deepEqual(manager.getSnapshot(), {
    primary: { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  });
  assert.equal(character.resetCount, 0);
  assert.equal(character.resetWithClassCount, 0);
  assert.equal(character.replaceClassCount, 1);
});

test('clearing an established secondary slot performs one complete reset and suppresses an empty no-op', () => {
  const { manager, character, enhancements } = createHarness();
  manager.setPrimaryClass('guardian');
  manager.setPrimarySubclass('stalwart');
  enhancements.requests = [request()];
  manager.setSecondaryClass('wizard');
  const before = character.replaceClassCount;
  manager.clearSecondarySlot('manual-reset');
  assert.deepEqual(manager.getSnapshot(), EMPTY_CLASS_STATE);
  assert.equal(character.resetCount, 1);
  manager.clearSecondarySlot('manual-reset');
  assert.equal(character.resetCount, 1);
  assert.equal(character.replaceClassCount, before);
});

test('feature build-choice queries are defensive and commands upsert or remove exact canonical identities', () => {
  const { manager, character } = createHarness();
  character.classState.primary = {
    slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart',
  };
  const input: CharacterFeatureBuildChoiceInput = {
    sourceKind: 'class', sourceId: 'guardian', featureId: 'guardian-style', buildChoiceId: 'style', value: 'shield',
  };
  assert.deepEqual(manager.getFeatureBuildChoices(), []);
  manager.setFeatureBuildChoice(input);
  assert.deepEqual(manager.getFeatureBuildChoices(), [{ id: 'class:guardian:guardian-style:style', ...input }]);
  const read = manager.getFeatureBuildChoices();
  read[0].value = 'mutated';
  assert.equal(manager.getFeatureBuildChoices()[0].value, 'shield');
  manager.setFeatureBuildChoice({
    sourceKind: 'subclass', sourceId: 'stalwart', featureId: 'stalwart-focus', buildChoiceId: 'focus', value: 2,
  });
  assert.deepEqual(manager.getFeatureBuildChoices().map((entry) => entry.value), ['shield', 2]);
  manager.clearFeatureBuildChoice(input);
  manager.clearFeatureBuildChoice(input);
  assert.deepEqual(manager.getFeatureBuildChoices().map((entry) => entry.value), [2]);
  assert.equal(character.replaceChoicesCount, 3);
});


test('selected class data routes registered class-category primary bases without identity dispatch', () => {
  const character = new FakeCharacterManager();
  const catalog = structuredClone(packManager.getClassPackReadModel());
  catalog.classes[0].baseValues = { [CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key]: 4 };
  const manager = new ClassManager({
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: new FakeEnhancementManager() as unknown as IEnhancementManager,
    packManager: { getClassPackReadModel: () => catalog },
  });
  manager.setPrimaryClass('guardian');
  assert.equal(character.lastInitialization?.baseValues.find(
    (entry) => entry.key === CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key,
  )?.value, 4);
  manager.setPrimaryClass('wizard');
  assert.equal(character.lastInitialization?.baseValues.find(
    (entry) => entry.key === CharacterScalarDefinition.CLASS_COMBO_DIE_SIZE.key,
  )?.value, 0);
});

function spellcastHarness() {
  const character = new FakeCharacterManager();
  const enhancements = new FakeEnhancementManager();
  const model = structuredClone(packManager.getClassPackReadModel());
  model.classes[0].subclasses[0].spellcastTraitId = 'presence';
  model.classes[1].subclasses[0].spellcastTraitId = 'knowledge';
  const manager = new ClassManager({
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    packManager: { getClassPackReadModel: () => model },
  });
  character.classState.primary = {
    slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart',
  };
  character.classState.secondary = {
    slot: 'secondary', source: 'multiclass', enabled: true,
    classId: 'wizard', subclassId: 'scholar',
  };
  return { manager, character, enhancements, model };
}

test('selected Spellcast query includes consistent legacy, pending and resolved selections without mutation', () => {
  const { manager, character, enhancements, model } = spellcastHarness();
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence', 'knowledge']);
  character.classState.secondary.requestId = 'request:multiclass';
  enhancements.requests = [request()];
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence', 'knowledge']);
  character.classState.secondary.contributionId = 'active';
  enhancements.contributions = [marker('active')];
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence', 'knowledge']);
  model.classes[1].subclasses[0].spellcastTraitId = 'presence';
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence']);
  assert.equal(character.replaceClassCount, 0);
  assert.equal(character.resetWithClassCount, 0);
  assert.equal(character.resetCount, 0);
});

test('selected Spellcast query skips stale or ambiguous supplied references without snapshot cleanup', () => {
  const { manager, character, enhancements } = spellcastHarness();
  character.classState.secondary.contributionId = 'missing';
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence']);
  enhancements.contributions = [marker('missing'), marker('missing')];
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence']);
  delete character.classState.secondary.contributionId;
  character.classState.secondary.requestId = 'missing-request';
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence']);
  enhancements.requests = [request('missing-request'), request('missing-request')];
  assert.deepEqual(manager.getSelectedSpellcastTraits(), ['presence']);
  assert.equal(character.resetWithClassCount, 0);
  assert.equal(character.resetCount, 0);
  assert.equal(character.replaceClassCount, 0);
});

test('selected Spellcast query requires unique matching selected foundations and never invents a trait', () => {
  const { manager, character, model } = spellcastHarness();
  character.classState.secondary.enabled = false;
  delete model.classes[0].subclasses[0].spellcastTraitId;
  assert.deepEqual(manager.getSelectedSpellcastTraits(), []);
  model.classes[0].subclasses[0].spellcastTraitId = 'presence';
  model.classes[0].subclasses.push(structuredClone(model.classes[0].subclasses[0]));
  assert.deepEqual(manager.getSelectedSpellcastTraits(), []);
  model.classes[0].subclasses.pop();
  model.classes.push(structuredClone(model.classes[0]));
  assert.deepEqual(manager.getSelectedSpellcastTraits(), []);
  model.classes.pop();
  character.classState.primary.subclassId = 'scholar';
  assert.deepEqual(manager.getSelectedSpellcastTraits(), []);
  character.classState.secondary.enabled = true;
  delete character.classState.secondary.subclassId;
  assert.deepEqual(manager.getSelectedSpellcastTraits(), []);
});


test('Martial Stances setup rejects a stance already assigned to another foundation slot', () => {
  const stances = [
    { id: 'martial:quick', name: 'Quick', text: 'Quick rule.', tier: 1 },
    { id: 'martial:reliable', name: 'Reliable', text: 'Reliable rule.', tier: 1 },
  ];
  const getClassPackReadModel = () => {
    const read = packManager.getClassPackReadModel();
    const subclass = read.classes[1]!.subclasses[0]!;
    subclass.stanceCatalog = { moduleId: 'martial', stances };
    subclass.features[0]!.buildChoices = ['learn-stance-1', 'learn-stance-2'].map(id => ({
      id, label: id, kind: 'single_select', sourceText: '', required: true,
      options: stances.map(stance => ({ id: stance.id, value: stance.id, label: stance.name })),
    }));
    return read;
  };
  const { manager, character } = createHarness({ getClassPackReadModel });
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'wizard', subclassId: 'scholar' };
  const input = { sourceKind: 'subclass', sourceId: 'scholar', featureId: 'scholar-discipline' } as const;

  assert.equal(manager.setFeatureBuildChoice({ ...input, buildChoiceId: 'learn-stance-1', value: 'martial:quick' }).length, 1);
  assert.equal(manager.setFeatureBuildChoice({ ...input, buildChoiceId: 'learn-stance-2', value: 'martial:quick' }).length, 1);
  assert.equal(character.replaceChoicesCount, 1);
  const availability = manager.getAvailableFoundationStanceIds({ ...input, buildChoiceId: 'learn-stance-2' });
  assert.deepEqual(availability, ['martial:reliable']);
  assert.ok(manager.hasMissingInformation);
  assert.equal(manager.setFeatureBuildChoice({ ...input, buildChoiceId: 'learn-stance-2', value: 'martial:reliable' }).length, 2);
  assert.equal(manager.hasMissingInformation, false);
  character.featureChoices[1]!.value = 'martial:quick';
  assert.ok(manager.hasMissingInformation);
  character.stanceAdvancement = { level: 2, stanceSelections: [{ moduleId: 'martial', level: 2, stanceId: 'martial:reliable' }] };
  assert.deepEqual(manager.getAvailableFoundationStanceIds({ ...input, buildChoiceId: 'learn-stance-2' }), []);
  assert.equal(manager.setFeatureBuildChoice({ ...input, buildChoiceId: 'learn-stance-2', value: 'martial:reliable' })[1]!.value, 'martial:quick');
});

test('Favor eligibility follows its active feature and uses its own subclass trait across multiclass selections', () => {
  const getClassPackReadModel = () => {
    const model = packManager.getClassPackReadModel();
    model.classes[1]!.features.push({
      id: 'favor-source', name: 'Any', text: 'Any', kind: 'feature', playResource: 'favor', buildChoices: [], runtimeActions: [],
    });
    model.classes[1]!.subclasses[0]!.spellcastTraitId = 'presence';
    model.classes[0]!.subclasses[0]!.spellcastTraitId = 'knowledge';
    return model;
  };
  const { manager, character } = createHarness({ getClassPackReadModel });
  assert.equal(manager.getFavorSource(), undefined);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'wizard' };
  assert.deepEqual(manager.getFavorSource(), { featureId: 'favor-source' });
  character.classState.primary.subclassId = 'scholar';
  assert.deepEqual(manager.getFavorSource(), { featureId: 'favor-source', spellcastTraitId: 'presence' });
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  character.classState.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard', subclassId: 'scholar' };
  assert.deepEqual(manager.getFavorSource(), { featureId: 'favor-source', spellcastTraitId: 'presence' });
  character.classState.secondary.enabled = false;
  assert.equal(manager.getFavorSource(), undefined);
});

test('Favor projects the same class Patron Die by total character level for primary and secondary ownership', () => {
  const getClassPackReadModel = () => {
    const model = packManager.getClassPackReadModel();
    model.classes[1]!.features.push(
      { id: 'favor', name: '', text: '', kind: 'feature', playResource: 'favor', buildChoices: [], runtimeActions: [] },
      { id: 'pact', name: '', text: '', kind: 'feature', buildChoices: [], runtimeActions: [],
        patronDieByLevel: [{ level: 1, dieSize: 6 }, { level: 5, dieSize: 8 }] },
    );
    return model;
  };
  const { manager, character } = createHarness({ getClassPackReadModel });
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'wizard' };
  character.stanceAdvancement.level = 4;
  assert.equal(manager.getFavorSource()?.patronDieSize, 6);
  character.stanceAdvancement.level = 5;
  assert.equal(manager.getFavorSource()?.patronDieSize, 8);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian' };
  character.classState.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard', subclassId: 'scholar' };
  assert.equal(manager.getFavorSource()?.patronDieSize, 8);
  character.stanceAdvancement.level = 4;
  assert.equal(manager.getFavorSource()?.patronDieSize, 6);
});

test('Prayer Dice eligibility uses the effective typed feature for primary and legitimate multiclass', () => {
  let duplicate = false;
  const getClassPackReadModel = () => {
    const model = packManager.getClassPackReadModel();
    model.classes[1]!.features.push({ id: 'prayer-source', name: 'Unrelated label', text: '', kind: 'feature', playResource: 'prayer-dice', buildChoices: [], runtimeActions: [] });
    Object.assign(model.classes[1]!.subclasses[0]!, { spellcastTraitId: 'knowledge' });
    Object.assign(model.classes[0]!.subclasses[0]!, { spellcastTraitId: 'strength' });
    if (duplicate) model.classes[1]!.features.push({ ...model.classes[1]!.features.at(-1)!, id: 'other-prayer' });
    return model;
  };
  const { manager, character } = createHarness({ getClassPackReadModel });
  assert.equal(manager.getPrayerDiceSource(), undefined);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'wizard' };
  assert.deepEqual(manager.getPrayerDiceSource(), { featureId: 'prayer-source' });
  character.classState.primary.subclassId = 'scholar';
  assert.deepEqual(manager.getPrayerDiceSource(), { featureId: 'prayer-source', spellcastTraitId: 'knowledge' });
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  character.classState.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard', subclassId: 'scholar' };
  assert.deepEqual(manager.getPrayerDiceSource(), { featureId: 'prayer-source', spellcastTraitId: 'knowledge' });
  character.classState.secondary.enabled = false;
  assert.equal(manager.getPrayerDiceSource(), undefined);
  duplicate = true; character.classState.primary.classId = 'wizard';
  assert.equal(manager.getPrayerDiceSource(), undefined);
});

test('Slayer Dice requires the selected foundation feature and its active owned card', () => {
  const getClassPackReadModel = () => {
    const model = packManager.getClassPackReadModel();
    model.classes[1]!.subclasses[0]!.features.push({ id: 'slayer-foundation', name: 'Any label', text: '', kind: 'foundation', playResource: 'slayer-dice', buildChoices: [], runtimeActions: [] });
    return model;
  };
  const { manager, character } = createHarness({ getClassPackReadModel });
  assert.equal(manager.getSlayerDiceSource(['slayer-foundation']), undefined);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'wizard', subclassId: 'scholar' };
  assert.equal(manager.getSlayerDiceSource([]), undefined);
  assert.deepEqual(manager.getSlayerDiceSource(['slayer-foundation']), { featureId: 'slayer-foundation' });
  character.classState.primary.subclassId = 'unrelated';
  assert.equal(manager.getSlayerDiceSource(['slayer-foundation']), undefined);
  character.classState.primary = { slot: 'primary', source: 'base', classId: 'guardian', subclassId: 'stalwart' };
  character.classState.secondary = { slot: 'secondary', source: 'multiclass', enabled: true, classId: 'wizard', subclassId: 'scholar' };
  assert.deepEqual(manager.getSlayerDiceSource(['slayer-foundation']), { featureId: 'slayer-foundation' });
  character.classState.secondary.enabled = false;
  assert.equal(manager.getSlayerDiceSource(['slayer-foundation']), undefined);
});
