import test from 'node:test';
import assert from 'node:assert/strict';

import type { ClassFeatureReferenceModule, ClassFeatureSubsystemSheetModule, ClassFeatureModulePackReadModel } from '../../../src/app/types.ts';
import { APP_VIEWS, DEFAULT_VIEW_ID } from '../../../src/app/views.ts';
import {
  createPlaceholderMessage, createNavigationTabButtons, createTabButton, getNavigationGateState, resolveAllowedActiveViewId,
} from '../../../src/app/shell/navigation.ts';
import { installFakeDocument } from '../../support/testSupport.ts';

test('navigation gate defaults to every view and resolves invalid or blocked selections predictably', () => {
  assert.deepEqual([...getNavigationGateState().enabledViewIds], APP_VIEWS.filter((view) => view.id !== 'class-features').map((view) => view.id));
  const gate = getNavigationGateState({ enabledViewIds: ['settings', 'traits'] });
  assert.equal(resolveAllowedActiveViewId('traits', gate), 'traits');
  assert.equal(resolveAllowedActiveViewId('missing', gate), DEFAULT_VIEW_ID);
  assert.equal(resolveAllowedActiveViewId('equipment', gate), 'traits');
  assert.equal(resolveAllowedActiveViewId('settings', { enabledViewIds: new Set() }), DEFAULT_VIEW_ID);
});

test('navigation controls expose tab semantics, disabled behavior, and placeholder content', () => {
  const { restore } = installFakeDocument();
  try {
    const selected: string[] = [];
    const view = APP_VIEWS[1]!;
    const button = createTabButton(view, view.id, false, (id) => selected.push(id)) as never as { dispatchEvent(name: string): void; disabled: boolean; tabIndex: number; attributes: Map<string, string> };
    assert.equal(button.disabled, false);
    assert.equal(button.tabIndex, 0);
    assert.equal(button.attributes.get('role'), 'tab');
    button.dispatchEvent('click');
    assert.deepEqual(selected, [view.id]);
    const disabled = createTabButton(view, 'settings', true, (id) => selected.push(id)) as never as { dispatchEvent(name: string): void; disabled: boolean; tabIndex: number };
    disabled.dispatchEvent('click');
    assert.equal(disabled.disabled, true);
    assert.equal(disabled.tabIndex, -1);
    assert.deepEqual(selected, [view.id]);
    const placeholder = createPlaceholderMessage(view);
    assert.match(placeholder.textContent ?? '', /Leveling/);
  } finally {
    restore();
  }
});


test('standalone navigation is absent without owner modules and present without build completion for every supported module count', () => {
  const { restore } = installFakeDocument();
  try {
    const reference: ClassFeatureReferenceModule = { id: 'reference', kind: 'reference', name: 'Rules', text: 'Rules.',
      sourceOwnership: 'primary', sourceLink: { sourceKind: 'classFeature', sourceId: 'source', referenceText: 'Rules', externalSectionId: 'reference' }, profile: null, runtimeMode: null };
    const subsystem: ClassFeatureSubsystemSheetModule = { ...reference, id: 'subsystem', kind: 'subsystemSheet',
      profile: { profileKind: 'companion', defaultLabel: 'Companion', baseValues: {} }, sections: [], setupFields: [], setupGuidance: null,
      experiences: null, attack: null, stress: null, valueCatalogs: [], counterPolicies: [], levelUpOptions: [], trainingAllowance: null };
    const modules: ClassFeatureModulePackReadModel = { modules: [reference] };
    const enabled = new Set(APP_VIEWS.map((view) => view.id));
    assert.ok(APP_VIEWS.some((view) => view.id === 'class-features' && view.label === 'Companion'));
    assert.equal(createNavigationTabButtons('settings', enabled, undefined, () => undefined).some((button) => button.dataset.viewId === 'class-features'), false);
    const hidden = createNavigationTabButtons('settings', enabled, undefined, () => undefined, { modules: [] });
    assert.equal(hidden.some((button) => button.dataset.viewId === 'class-features'), false);
    for (const read of [modules, { modules: [subsystem] }, { modules: [reference, subsystem] }]) {
      const buttons = createNavigationTabButtons('settings', enabled, undefined, () => undefined, read);
      const button = buttons.find((entry) => entry.dataset.viewId === 'class-features');
      assert.ok(button);
      assert.equal(button.textContent, 'Companion');
      assert.equal(button.disabled, false);
      assert.equal(button.className.includes('app-tab--incomplete'), false);
    }
    const blocked = createNavigationTabButtons('settings', new Set(['settings']), undefined, () => undefined, modules);
    assert.equal(blocked.find((entry) => entry.dataset.viewId === 'class-features')?.disabled, true);
    const gate = getNavigationGateState({ enabledViewIds: [...enabled] }, { modules: [] });
    assert.equal(gate.enabledViewIds.has('class-features'), false);
    assert.notEqual(resolveAllowedActiveViewId('class-features', gate), 'class-features');
    assert.equal(getNavigationGateState({ enabledViewIds: [...enabled] }, modules).enabledViewIds.has('class-features'), true);
  } finally { restore(); }
});
