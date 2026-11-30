import test from 'node:test';
import assert from 'node:assert/strict';

import { createHeritageMessage, getHeritageFeatureDisplayCopy, getHeritageSummaryFeatures } from '../../../src/app/views/heritageView.ts';
import type { AppManagers, AppView, HeritagePackReadModel } from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const VIEW: AppView = { id: 'heritage', label: 'Heritage', title: 'Heritage', description: 'Choose heritage.' };
const CATALOG: HeritagePackReadModel = {
  ancestries: [
    { id: 'elf', name: 'Elf', description: 'Elven.', features: [{ id: 'quick', name: 'Quick', text: 'Quick: Move swiftly.' }, { id: 'keen', name: 'Keen', text: 'Keen' }] },
    { id: 'dwarf', name: 'Dwarf', description: 'Dwarven.', features: [{ id: 'stout', name: 'Stout', text: 'Remain standing.' }] },
  ],
  transformations: [{ id: 'spirit', name: 'Spirit', text: 'A spectral identity.', features: [{ id: 'phase', name: 'Phase', text: 'Pass through.' }], questions: [{ id: 'memory', text: 'What do you remember?' }] }],
  communities: [{ id: 'wild', name: 'Wildborne', description: 'From wilds.', feature: { id: 'wild-feature', name: 'Wild', text: 'Survive.' } }],
};

function managers(active: boolean, mode: 'standard' | 'mixed', calls: string[], missing = false): AppManagers {
  return {
    packManager: { getHeritagePackReadModel: () => CATALOG, getSnapshot: () => ({ activePack: active ? { name: 'Core' } : null }) },
    heritageManager: {
      getSnapshot: () => ({ ancestryMode: mode, primaryAncestryId: missing ? 'missing' : 'elf', secondaryAncestryId: mode === 'mixed' ? 'dwarf' : undefined, selectedAncestryFeatureIds: mode === 'mixed' ? ['quick', 'stout'] : [], communityId: missing ? 'missing-community' : 'wild' }),
      setMixedAncestryEnabled: (value: boolean) => calls.push(`mixed:${value}`),
      setPrimaryAncestry: (value: string) => calls.push(`primary:${value}`),
      setSecondaryAncestry: (value: string) => calls.push(`secondary:${value}`),
      setSelectedAncestryFeature: (slot: string, value: string) => calls.push(`${slot}-feature:${value}`),
      setCommunity: (value: string) => calls.push(`community:${value}`),
      setTransformation: (value: string | null) => calls.push(`transformation:${value}`),
    },
  } as unknown as AppManagers;
}

test('heritage feature helpers normalize duplicate, prefixed, empty, and selected feature copy', () => {
  assert.deepEqual(getHeritageFeatureDisplayCopy({ id: 'a', name: '', text: 'Body' }), { title: null, body: 'Body' });
  assert.deepEqual(getHeritageFeatureDisplayCopy({ id: 'b', name: 'Keen', text: 'Keen' }), { title: null, body: 'Keen' });
  assert.deepEqual(getHeritageFeatureDisplayCopy({ id: 'c', name: 'Quick', text: 'Quick: Move.' }), { title: 'Quick', body: 'Move.' });
  assert.deepEqual(getHeritageSummaryFeatures('standard', CATALOG.ancestries[0]!), CATALOG.ancestries[0]!.features);
  assert.deepEqual(getHeritageSummaryFeatures('mixed', CATALOG.ancestries[0]!, 'quick').map((entry) => entry.id), ['quick']);
  assert.deepEqual(getHeritageSummaryFeatures('mixed', null, 'quick'), []);
  assert.deepEqual(getHeritageSummaryFeatures('mixed', CATALOG.ancestries[0]!, 'missing'), []);
});

test('heritage view renders active standard selections and routes selector commands to its owner', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const root = createHeritageMessage(VIEW, managers(true, 'standard', calls)) as unknown as FakeDomElement;
    assert.match(root.textContent, /Elf.*Elven.*Quick.*Move swiftly.*Wildborne.*Survive/s);
    const checkbox = findFakeElements(root, (entry) => entry.tagName === 'input')[0]!;
    checkbox.checked = true; checkbox.dispatchEvent('change');
    const selects = findFakeElements(root, (entry) => entry.tagName === 'select');
    selects[0]!.value = 'dwarf'; selects[0]!.dispatchEvent('change');
    selects[1]!.value = 'wild'; selects[1]!.dispatchEvent('change');
    assert.deepEqual(calls, ['mixed:true', 'primary:dwarf', 'community:wild']);
  } finally { restore(); }
});

test('heritage mixed selectors route both feature choices and render missing saved state', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const root = createHeritageMessage(VIEW, managers(true, 'mixed', calls)) as unknown as FakeDomElement;
    const selects = findFakeElements(root, (entry) => entry.tagName === 'select');
    for (const [index, value] of ['elf', 'dwarf', 'quick', 'stout', 'wild'].entries()) { selects[index]!.value = value; selects[index]!.dispatchEvent('change'); }
    assert.deepEqual(calls, ['primary:elf', 'secondary:dwarf', 'primary-feature:quick', 'secondary-feature:stout', 'community:wild']);
    assert.match(root.textContent, /Mixed ancestry is active/);
    assert.match((createHeritageMessage(VIEW, managers(true, 'mixed', [], true)) as unknown as FakeDomElement).textContent, /not present in the active pack/);
  } finally { restore(); }
});

test('heritage view exposes unloaded-pack guidance and empty summaries', () => {
  const { restore } = installFakeDocument();
  try {
    const emptyManagers = managers(false, 'standard', []);
    Object.assign(emptyManagers.heritageManager, { getSnapshot: () => ({ ancestryMode: 'standard', primaryAncestryId: undefined, secondaryAncestryId: undefined, selectedAncestryFeatureIds: [], communityId: undefined }) });
    const root = createHeritageMessage(VIEW, emptyManagers) as unknown as FakeDomElement;
    assert.match(root.textContent, /No active pack.*Import rules.*Choose an ancestry.*Choose a community/s);
  } finally { restore(); }
});


test('optional Transformation selector routes select, replace and clear and renders source detail without required-work markers', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const owners = managers(true, 'standard', calls);
    Object.assign(owners.heritageManager, { getSnapshot: () => ({ ancestryMode: 'standard', selectedAncestryFeatureIds: [], transformationId: 'spirit' }) });
    const root = createHeritageMessage(VIEW, owners) as unknown as FakeDomElement;
    assert.match(root.textContent, /Spirit.*A spectral identity.*Phase.*Pass through.*What do you remember/s);
    const selector = findFakeElements(root, (entry) => entry.tagName === 'select').at(-1)!;
    selector.value = 'spirit'; selector.dispatchEvent('change');
    selector.value = ''; selector.dispatchEvent('change');
    assert.deepEqual(calls, ['transformation:spirit', 'transformation:null']);
    assert.equal(findFakeElements(root, (entry) => String(entry.dataset.buildCompletionTargets ?? '').includes('transformation')).length, 0);
  } finally { restore(); }
});
