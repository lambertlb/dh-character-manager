import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import {
  createTraitInfoPanelContent,
  createTraitsMessage,
  formatTraitContributionLine,
  formatTraitContributionSourceLabel,
  formatTraitContributionProvenanceLine,
  getTraitSuggestionPreviewEntries,
  getTraitSuggestionPreviewText,
  shouldSelectTraitRowFromClickTarget,
} from '../../../src/app/views/traitsView.ts';
import {
  applyBuildCompletionIndicators,
  BUILD_COMPLETION_DESCRIPTION_ID,
} from '../../../src/app/views/shared.ts';
import type {
  AppManagers,
  AppView,
  PersistedEnhancementContribution,
  TraitBreakdown,
} from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElement,
  installFakeDocument,
} from '../../support/fakeDom.ts';

const VIEW: AppView = {
  id: 'traits',
  label: 'Traits',
  title: 'Traits',
  description: 'Assign traits.',
};

function contribution(
  overrides: Partial<PersistedEnhancementContribution> = {},
): PersistedEnhancementContribution {
  return {
    id: 'boots',
    sourceKind: 'equipment',
    sourceId: 'boots:swift',
    profileId: 'primary',
    target: CharacterScalarDefinition.TRAIT_AGILITY.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'until_removed',
    ...overrides,
  };
}

function breakdown(
  overrides: Partial<TraitBreakdown> = {},
): TraitBreakdown {
  const entry = contribution();
  return {
    traitId: 'agility',
    base: 1,
    leveling: 0,
    external: 2,
    total: 3,
    contributions: [entry],
    levelingContributions: [],
    externalContributions: [entry],
    ...overrides,
  };
}

function createManagers(onSetBase: (value: number) => void): AppManagers {
  return {
    packManager: {
      getTraitsPackReadModel: () => ({
        traits: [{ id: 'agility', name: 'Agility', description: 'Move quickly.' }],
      }),
    },
    traitsManager: {
      getPendingTraitBonusRequests: () => [],
      getActiveTraitBonusRequest: () => null,
      getBaseTraitValidation: () => ({
        isValid: false,
        currentValues: [0],
        expectedValues: [-1, 0, 0, 1, 1, 2],
        message: 'Keep editing.',
      }),
      getClassSuggestedTraits: () => null,
      getTraitBreakdown: () => breakdown(),
      setBaseTrait: (_traitId: string, value: number) => {
        onSetBase(value);
        return {
          agility: value,
          strength: 0,
          finesse: 0,
          instinct: 0,
          presence: 0,
          knowledge: 0,
        };
      },
    },
  } as unknown as AppManagers;
}

test('trait breakdown presentation preserves owner totals and source provenance', () => {
  const entry = contribution({
    sourceKind: 'advancement',
    sourceId: 'request:tier-2:trait-bonus:1',
    appliedAtLevel: 2,
    operation: 'subtract',
  });
  assert.equal(
    formatTraitContributionProvenanceLine(entry),
    '-2 from Level 2 advancement via Request Tier 2 Trait Bonus 1',
  );
  assert.deepEqual(
    createTraitInfoPanelContent(
      { id: 'agility', name: 'Agility', description: 'Move quickly.' },
      breakdown({ base: 1, total: -1, contributions: [entry] }),
    ),
    {
      title: 'Agility',
      subtitle: 'Trait breakdown',
      lines: [
        'Base value: 1',
        '-2 from Level 2 advancement via Request Tier 2 Trait Bonus 1',
        'Total: -1',
      ],
    },
  );
});

test('trait formatting and suggestion helpers cover equipment, generic, missing, and interactive cases', () => {
  assert.equal(formatTraitContributionSourceLabel(contribution()), 'Equipment · Swift Boots');
  assert.equal(formatTraitContributionSourceLabel(contribution({ sourceKind: 'feature', sourceId: 'light-in-dark' })), 'Feature · Light In Dark');
  assert.equal(formatTraitContributionSourceLabel(contribution({ sourceKind: 'equipment', sourceId: 'boots' })), 'Equipment · Boots');
  assert.equal(formatTraitContributionLine(contribution({ operation: 'subtract' })), '-2 Equipment · Swift Boots');
  assert.equal(formatTraitContributionLine(contribution({ amount: { kind: 'fixed', value: -1 } })), '-1 Equipment · Swift Boots');
  assert.equal(formatTraitContributionProvenanceLine(contribution()), '+2 from Equipment · Swift Boots');
  const traits = [{ id: 'agility' as const, name: 'Agility' }, { id: 'strength' as const, name: 'Strength' }];
  assert.deepEqual(getTraitSuggestionPreviewEntries(traits, null), []);
  assert.deepEqual(getTraitSuggestionPreviewEntries(traits, { agility: 2 } as never), ['Agility +2']);
  assert.equal(getTraitSuggestionPreviewText(traits, null), '');
  assert.equal(getTraitSuggestionPreviewText(traits, { agility: 2 } as never), 'Suggested: Agility +2');
  assert.equal(shouldSelectTraitRowFromClickTarget(null), true);
  assert.equal(shouldSelectTraitRowFromClickTarget({ closest: () => null } as never), true);
  assert.equal(shouldSelectTraitRowFromClickTarget({ closest: () => ({}) } as never), false);
});

test('trait base controls submit intent to the Traits owner and preserve selection callbacks', () => {
  const { restore } = installFakeDocument();
  const values: number[] = [];
  const selected: string[] = [];
  try {
    const root = createTraitsMessage(
      VIEW,
      createManagers((value) => values.push(value)),
      'agility',
      (traitId) => selected.push(traitId),
      () => undefined,
    ) as unknown as FakeDomElement;
    const increase = findFakeElement(
      root,
      (entry) => entry.attributes.get('aria-label') === 'Increase Agility base trait value',
    );
    assert.ok(increase);
    increase.click();
    assert.deepEqual(values, [2]);
    assert.deepEqual(selected, ['agility', 'agility']);
    assert.match(root.textContent, /BaseLevelingExternalTotal/);
    assert.match(root.textContent, /Keep editing\./);
  } finally {
    restore();
  }
});

test('trait request controls preserve eligibility, disabled state, and explicit owner commands', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const managers = createManagers(() => undefined);
  Object.assign(managers.traitsManager, {
    getPendingTraitBonusRequests: () => [{
      id: 'request',
      sourceKind: 'leveling',
      sourceId: 'leveling',
      profileId: 'primary',
      requestKind: 'trait-bonus',
      status: 'pending',
      targetDomain: 'trait',
      resolution: null,
    }],
    getActiveTraitBonusRequest() {
      return this.getPendingTraitBonusRequests()[0];
    },
    getActiveTraitBonusSelections: () => ['agility'],
    isTraitBonusTraitEligible: () => true,
    toggleTraitBonusSelection: (traitId: string) => {
      calls.push(`toggle:${traitId}`);
      return [];
    },
    applyPendingTraitBonusRequest: () => {
      calls.push('apply');
      return null;
    },
  });
  try {
    const root = createTraitsMessage(
      VIEW,
      managers,
      'agility',
      () => undefined,
      () => calls.push('refresh'),
    ) as unknown as FakeDomElement;
    const traitButton = findFakeElement(
      root,
      (entry) => entry.className.includes('traits-request-trait-button'),
    );
    const apply = findFakeElement(root, (entry) => entry.textContent === 'Apply');
    assert.ok(traitButton);
    assert.ok(apply);
    assert.equal(apply.disabled, true);
    traitButton.click();
    assert.deepEqual(calls, ['toggle:agility', 'refresh']);
  } finally {
    restore();
  }
});

test('trait completion maps pending grants only to the existing request section', () => {
  const { restore } = installFakeDocument();
  const managers = createManagers(() => undefined);
  Object.assign(managers.traitsManager, {
    missingRequirementIds: ['traits.pending-grants'],
    hasMissingInformation: true,
    getPendingTraitBonusRequests: () => [{
      id: 'request',
      sourceKind: 'advancement',
      sourceId: 'tier-2:trait-bonus',
      profileId: 'primary',
      requestKind: 'trait-bonus',
      status: 'pending',
      targetDomain: 'trait',
      resolution: null,
    }],
    getActiveTraitBonusRequest() {
      return this.getPendingTraitBonusRequests()[0];
    },
    getActiveTraitBonusSelections: () => [],
    isTraitBonusTraitEligible: () => true,
  });
  try {
    const root = createTraitsMessage(
      VIEW,
      managers,
      'agility',
      () => undefined,
      () => undefined,
    ) as unknown as FakeDomElement;
    applyBuildCompletionIndicators(root as unknown as HTMLElement, [managers.traitsManager]);
    const requestSection = findFakeElement(root, (entry) => entry.className.includes('traits-request-section'));
    const baseSection = findFakeElement(root, (entry) => entry.className.includes('traits-table-section'));

    assert.equal(requestSection?.dataset.buildCompletionRequirementIds, 'traits.pending-grants');
    assert.equal(requestSection?.className.includes('build-completion-target--incomplete'), true);
    assert.equal(requestSection?.attributes.get('aria-describedby'), BUILD_COMPLETION_DESCRIPTION_ID);
    assert.equal(baseSection?.dataset.buildCompletionRequirementIds, 'traits.starting-spread');
    assert.equal(baseSection?.className.includes('build-completion-target--incomplete'), false);
    assert.equal(baseSection?.attributes.has('aria-describedby'), false);
  } finally {
    restore();
  }
});

test('trait request Apply delegates only after two owner-reported selections', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const managers = createManagers(() => undefined);
  Object.assign(managers.traitsManager, {
    getPendingTraitBonusRequests: () => [{
      id: 'request',
      sourceKind: 'leveling',
      sourceId: 'leveling',
      profileId: 'primary',
      requestKind: 'trait-bonus',
      status: 'pending',
      targetDomain: 'trait',
      resolution: null,
    }],
    getActiveTraitBonusRequest() {
      return this.getPendingTraitBonusRequests()[0];
    },
    getActiveTraitBonusSelections: () => ['agility', 'strength'],
    isTraitBonusTraitEligible: () => true,
    applyPendingTraitBonusRequest: () => {
      calls.push('apply');
      return null;
    },
  });
  try {
    const root = createTraitsMessage(
      VIEW,
      managers,
      'agility',
      () => undefined,
      () => calls.push('refresh'),
    ) as unknown as FakeDomElement;
    const apply = findFakeElement(root, (entry) => entry.textContent === 'Apply');
    assert.ok(apply);
    assert.equal(apply.disabled, false);
    apply.click();
    assert.deepEqual(calls, ['apply', 'refresh']);
  } finally {
    restore();
  }
});

test('Traits view renders multiple-request progress, suggestions, empty selections, and empty catalogs', () => {
  const { restore } = installFakeDocument();
  const managers = createManagers(() => undefined);
  let applied = 0;
  Object.assign(managers.traitsManager, {
    getPendingTraitBonusRequests: () => [{ id: 'one' }, { id: 'two' }],
    getActiveTraitBonusRequest: () => ({ id: 'one' }),
    getActiveTraitBonusSelections: () => [],
    isTraitBonusTraitEligible: () => false,
    getClassSuggestedTraits: () => ({ agility: 2 }),
    applyClassSuggestions: () => { applied += 1; },
  });
  try {
    const root = createTraitsMessage(VIEW, managers, null, () => undefined, () => undefined) as unknown as FakeDomElement;
    assert.match(root.textContent, /Request 1 of 2/);
    assert.match(root.textContent, /No traits selected yet/);
    const applySuggestions = findFakeElement(root, (entry) => entry.textContent === 'Apply class suggestions');
    assert.ok(applySuggestions);
    applySuggestions.click();
    assert.equal(applied, 1);

    Object.assign(managers.packManager, { getTraitsPackReadModel: () => ({ traits: [] }) });
    const empty = createTraitsMessage(VIEW, managers, null, () => undefined, () => undefined) as unknown as FakeDomElement;
    assert.doesNotMatch(empty.textContent, /Agility/);
  } finally { restore(); }
});
