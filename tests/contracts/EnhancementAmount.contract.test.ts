import test from 'node:test';
import assert from 'node:assert/strict';

import { createManagers } from '../support/testSupport.ts';
import { CharacterScalarDefinition } from '../../src/app/scalars/scalarDefinitions.generated.ts';
import type {
  EnhancementEntry,
  EnhancementTemplateRecord,
  IEnhancementManager,
  PersistedEnhancementContribution,
} from '../../src/app/types.ts';

function enhancements(): IEnhancementManager {
  return createManagers().derivedDataManager;
}

test('applied scalar contributions use one fixed canonical amount shape', () => {
  const manager = enhancements();
  const contribution: PersistedEnhancementContribution = {
    id: 'contract:fixed',
    sourceKind: 'contract',
    sourceId: 'fixed',
    profileId: 'primary',
    target: CharacterScalarDefinition.COMBAT_EVASION.key,
    operation: 'add',
    amount: { kind: 'fixed', value: 2 },
    duration: 'permanent',
  };

  manager.addContribution(contribution);

  assert.deepEqual(manager.getContribution(contribution.id), contribution);
  assert.equal('value' in manager.getContribution(contribution.id)!, false);
});

test('dice and scalar lookups remain template-only and materialize fixed contributions', () => {
  const manager = enhancements();
  const templates: EnhancementTemplateRecord[] = [{
    id: 'contract:lookup',
    name: 'Lookup',
    duration: { kind: 'permanent' },
    effects: [{
      type: 'modifier',
      target: CharacterScalarDefinition.RESOURCE_MAX_HOPE.key,
      operation: 'add',
      amount: {
        kind: 'scalar_lookup',
        target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
      },
    }],
  }];

  const [materialized] = manager.createContributionsFromEnhancementRecords(templates, {
    sourceKind: 'contract',
    sourceId: 'lookup',
    profileId: 'primary',
  });

  assert.deepEqual(materialized.amount, { kind: 'fixed', value: 1 });
  assert.equal((materialized as EnhancementEntry).target, CharacterScalarDefinition.RESOURCE_MAX_HOPE.key);
});

test('unresolved dice templates are rejected at the applied-contribution boundary', () => {
  const manager = enhancements();

  assert.throws(() => manager.addContribution({
    id: 'contract:dice',
    sourceKind: 'contract',
    sourceId: 'dice',
    profileId: 'primary',
    target: CharacterScalarDefinition.COMBAT_EVASION.key,
    operation: 'add',
    amount: { kind: 'dice', count: 1, dieSize: 6 },
    duration: 'permanent',
  } as unknown as EnhancementEntry), /fixed/i);
});
