import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createLocalMessageRegion, createStatusBarRegion, getGlobalStatusMessage,
  readRestorableInputSnapshot, restoreInputFocus,
} from '../../../src/app/shell/status.ts';
import type { AppManagers } from '../../../src/app/types.ts';
import { FakeDomElement, installFakeDocument } from '../../support/testSupport.ts';

function managers(character: object, pack: object): AppManagers {
  return { settingsManager: { getSnapshot: () => ({ character, pack }) } } as unknown as AppManagers;
}

test('local Settings messages preserve owner error precedence, loading fallbacks, and empty states', () => {
  const { restore } = installFakeDocument();
  try {
    const errors = managers({ status: 'error', error: 'Character failed' }, { status: 'error', error: 'Pack failed' });
    assert.equal(createLocalMessageRegion('equipment', errors), null);
    assert.equal(createLocalMessageRegion('settings'), null);
    assert.match(createLocalMessageRegion('settings', errors)?.textContent ?? '', /Character failed/);
    assert.match(createLocalMessageRegion('settings', managers({ status: 'idle' }, { status: 'error', error: 'Pack failed' }))?.textContent ?? '', /Pack failed/);
    assert.match(createLocalMessageRegion('settings', managers({ status: 'loading', message: null }, { status: 'idle' }))?.textContent ?? '', /Reading the selected character/);
    assert.match(createLocalMessageRegion('settings', managers({ status: 'idle' }, { status: 'loading', message: null }))?.textContent ?? '', /Restoring saved imported rules/);
    assert.equal(createLocalMessageRegion('settings', managers({ status: 'ready' }, { status: 'ready' })), null);
    assert.equal(getGlobalStatusMessage(), null);
    assert.equal(createStatusBarRegion('Ready').textContent, 'Ready');
  } finally { restore(); }
});

test('focus snapshots accept only supported input roles and restore exact or end cursor positions', () => {
  const previousInput = Reflect.get(globalThis, 'HTMLInputElement');
  Reflect.set(globalThis, 'HTMLInputElement', FakeDomElement);
  try {
    const input = new FakeDomElement('input') as FakeDomElement & { selectionStart: number | null; selectionEnd: number | null; focus(options?: object): void; setSelectionRange(start: number, end: number): void };
    input.dataset.role = 'equipment-search-input';
    input.selectionStart = 2;
    input.selectionEnd = 4;
    assert.deepEqual(readRestorableInputSnapshot(input as never), { role: 'equipment-search-input', selectionStart: 2, selectionEnd: 4 });
    const card = new FakeDomElement('section');
    card.dataset.scrollRole = 'leveling-companion-training';
    card.scrollTop = 73;
    const companionInput = new FakeDomElement('input') as typeof input;
    companionInput.dataset.role = 'leveling-companion-input';
    companionInput.dataset.restorableKey = 'box-1';
    card.append(companionInput);
    assert.deepEqual(readRestorableInputSnapshot(companionInput as never), {
      role: 'leveling-companion-input', key: 'box-1', selectionStart: null, selectionEnd: null,
      scrollRole: 'leveling-companion-training', scrollTop: 73,
    });
    input.dataset.role = 'other';
    assert.equal(readRestorableInputSnapshot(input as never), null);
    assert.equal(readRestorableInputSnapshot(null), null);

    let range: [number, number] | null = null;
    const target = new FakeDomElement('input') as typeof input;
    target.value = 'value';
    target.focus = () => undefined;
    target.setSelectionRange = (start, end) => { range = [start, end]; };
    const container = { querySelector: () => target } as unknown as ParentNode;
    restoreInputFocus(container, null);
    restoreInputFocus({ querySelector: () => null } as unknown as ParentNode, { role: 'level-input', selectionStart: 0, selectionEnd: 0 });
    restoreInputFocus(container, { role: 'level-input', selectionStart: 0, selectionEnd: 1 });
    assert.deepEqual(range, [0, 1]);
    restoreInputFocus(container, { role: 'equipment-search-input', selectionStart: null, selectionEnd: null });
    assert.deepEqual(range, [5, 5]);
    restoreInputFocus(container, { role: 'equipment-search-input', selectionStart: 1, selectionEnd: 3 });
    assert.deepEqual(range, [1, 3]);

    const restoredCard = new FakeDomElement('section');
    restoredCard.dataset.scrollRole = 'leveling-companion-training';
    const restoredCompanion = new FakeDomElement('input') as typeof input;
    restoredCompanion.dataset.role = 'leveling-companion-input';
    restoredCompanion.dataset.restorableKey = 'box-1';
    Reflect.set(restoredCompanion, 'focus', () => undefined);
    restoredCard.append(restoredCompanion);
    Reflect.set(restoredCard, 'querySelectorAll', () => [restoredCompanion]);
    restoreInputFocus(restoredCard as unknown as ParentNode, {
      role: 'leveling-companion-input', key: 'box-1', selectionStart: null, selectionEnd: null,
      scrollRole: 'leveling-companion-training', scrollTop: 73,
    });
    assert.equal(restoredCard.scrollTop, 73);
  } finally {
    if (previousInput === undefined) Reflect.deleteProperty(globalThis, 'HTMLInputElement');
    else Reflect.set(globalThis, 'HTMLInputElement', previousInput);
  }
});
