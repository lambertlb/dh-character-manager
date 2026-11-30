import {
  test,
  assert,
  createAppManagers,
  createPackFile,
  findFakeElement,
  findFakeElements,
  installFakeDocument,
  readRuntimePack,
} from '../../support/testSupport.ts';
import { createCharacterSheetMessage } from '../../../src/app/views/characterSheetView.ts';
import type { AppView } from '../../../src/app/types.ts';

const RUNTIME_VIEW: AppView = {
  id: 'summary-sheet',
  label: 'Summary / Sheet',
  title: 'Summary / Sheet',
  description: 'Show the assembled character sheet and play-focused summary.',
};

function fixedAmount(value: number): { kind: 'fixed'; value: number } {
  return { kind: 'fixed', value };
}

function fixedModifier(target: string, value: number) {
  return {
    type: 'modifier' as const,
    target,
    operation: 'add' as const,
    amount: fixedAmount(value),
  };
}

function hasClass(element: { className: string }, className: string): boolean {
  return element.className.split(/\s+/).includes(className);
}

function findSection(root: never, title: string) {
  const section = findFakeElement(root, (entry) => (
    hasClass(entry, 'runtime-sheet-section')
    && entry.children.some((child) => (
      hasClass(child, 'runtime-sheet-section-title')
      && child.textContent === title
    ))
  ));
  assert.notEqual(section, null, `Expected ${title} section to render`);
  return section;
}

async function createIncompleteRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Unfinished Sheet');

  return managers;
}

async function createDetailedRuntimeManagers() {
  const managers = createAppManagers();

  await managers.packManager.loadPackFromFile(createPackFile(JSON.stringify(readRuntimePack())));
  managers.settingsManager.createNewCharacter('Vesper Vale');
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('wordsmith');
  managers.equipmentManager.addWeaponToAvailable('broadsword');
  managers.equipmentManager.setEquippedPrimaryWeapon('broadsword');
  managers.equipmentManager.addArmorToAvailable('chainmail-armor');
  managers.equipmentManager.setEquippedArmor('chainmail-armor');
  const enhancedItem = managers.customContentManager.createCustomItem({
    name: 'Long Wrapped Field Charm With Details',
    itemType: 'miscellaneous',
    description: 'This compact item has enough text to require wrapping in the runtime sheet.',
    enhancements: [{
      id: 'field-charm',
      name: 'Field Charm',
      sourceText: 'This compact item has enough text to require wrapping in the runtime sheet.',
      duration: { kind: 'while_carried' },
      effects: [fixedModifier('resource.max_hope', 1)],
    }],
  });
  managers.equipmentManager.addItemToAvailable(enhancedItem.id, 1);

  return managers;
}

test('runtime sheet opens for incomplete characters without a generic missing-state summary', async () => {
  const managers = await createIncompleteRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;

    assert.match(element.textContent, /Unfinished Sheet/);
    assert.equal(findFakeElement(element, (entry) => hasClass(entry, 'runtime-sheet-missing-summary')), null);
    assert.doesNotMatch(element.textContent, /Missing:/);
    assert.match(findSection(element, 'Experience')?.textContent ?? '', /No Experiences added/);
    assert.match(findSection(element, 'Hope')?.textContent ?? '', /Hope feature unavailable/);
    assert.match(findSection(element, 'Class Feature')?.textContent ?? '', /Feature text unavailable/);
    assert.match(findSection(element, 'Active Weapons')?.textContent ?? '', /No active weapons equipped/);
    assert.match(findSection(element, 'Active Armor')?.textContent ?? '', /No armor equipped/);
    assert.match(findSection(element, 'Inventory')?.textContent ?? '', /No carried equipment/);
  } finally {
    restore();
  }
});

test('runtime shared info controls remain button-based and not hover-only', async () => {
  const managers = await createDetailedRuntimeManagers();
  const { restore } = installFakeDocument();

  try {
    const fakeDocument = Reflect.get(globalThis, 'document') as {
      body: { children: Array<{ className: string }>; textContent: string };
      dispatchEvent(name: string, event?: unknown): void;
    };
    const element = createCharacterSheetMessage(RUNTIME_VIEW, managers) as never;
    const infoControls = findFakeElements(element, (entry) => (
      hasClass(entry, 'runtime-sheet-equipment-info-control')
      && hasClass(entry, 'app-info-control')
    ));
    const titleOnlyDetails = findFakeElements(element, (entry) => (
      entry.attributes.has('title') || entry.title.trim().length > 0
    ));

    assert.ok(infoControls.length >= 2, 'Expected weapon, armor, and enhanced item info controls');
    assert.deepEqual(titleOnlyDetails, []);

    for (const control of infoControls) {
      assert.equal(control.tagName, 'button');
      assert.equal(control.type, 'button');
      assert.equal(control.attributes.get('aria-haspopup'), 'dialog');
      assert.match(control.attributes.get('aria-label') ?? '', /Show information about/i);
    }

    infoControls[0]?.dispatchEvent('click');
    assert.equal(fakeDocument.body.children[0]?.className, 'app-info-panel-overlay');
    assert.match(fakeDocument.body.textContent, /Broadsword|Chainmail|Field Charm/i);
    fakeDocument.dispatchEvent('keydown', {
      key: 'Escape',
      preventDefault: () => undefined,
    });
    assert.equal(fakeDocument.body.children.length, 0);
  } finally {
    restore();
  }
});
