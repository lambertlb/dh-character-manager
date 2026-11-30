import test from 'node:test';
import assert from 'node:assert/strict';

import { createLevelingMessage } from '../../../src/app/views/levelingView.ts';
import type { AppManagers, AppView, LevelingTierDefinition, LevelingTierReadModel, LevelingViewModel } from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const VIEW: AppView = { id: 'leveling', label: 'Leveling', title: 'Leveling', description: 'Advance.' };
const TIERS: LevelingTierDefinition[] = [{
  tier: 2, levelRange: [2, 4], choiceCaption: 'Choose two.', chooseCount: 2, allowPreviousTierOptions: false,
  options: [{ id: 'trait', kind: 'trait-bonus', text: 'Raise traits.' }, { id: 'multi-old', kind: 'multiclass', text: 'Old multiclass.' }],
}, {
  tier: 3, levelRange: [5, 7], choiceCaption: 'Choose.', chooseCount: 1, allowPreviousTierOptions: true,
  options: [{ id: 'multi', kind: 'multiclass', text: 'Multiclass.' }, { id: 'custom', kind: 'unknown', text: 'Custom.' }],
}];

function model(activeCompanion = true, definitions: LevelingTierDefinition[] = TIERS): LevelingViewModel {
  const tiers: LevelingTierReadModel[] = definitions.map((tier) => ({
    ...tier,
    unlocked: tier.tier === 2,
    options: tier.options
      .filter((option) => option.id !== 'multi-old')
      .map((option) => ({
        ...option,
        bundles: [{
          boxes: Array.from({ length: tier.chooseCount + 1 }, (_, index) => ({
            id: `tier-${tier.tier}:${option.id}:${index + 1}`,
            selected: tier.tier === 2 && option.id === 'trait' && index === 0,
            disabled: tier.tier === 3,
          })),
        }],
      })),
  }));
  return {
    characterName: 'Vesper', currentLevel: 5, totalRemaining: 2, totalBudget: 4,
    tierSelections: {
      '2': { tier: 2, unlocked: true, selectedCount: 1, remainingPicks: 1, optionSelections: { trait: { optionId: 'trait', selectedBoxIds: ['tier-2:trait:1'] } } },
      '3': { tier: 3, unlocked: false, selectedCount: 0, remainingPicks: 1, optionSelections: {} },
    },
    tiers,
    profileTraining: {
      profileId: 'companion-section',
      active: activeCompanion, allowance: 1, selectedCount: 0, remainingPicks: 1,
      options: [
        { id: 'intelligent', name: 'Intelligent', text: 'Improve an Experience.', maxSelections: 2, boxes: [{ id: 'intelligent-1', selected: false, disabled: false }, { id: 'intelligent-2', selected: false, disabled: false }] },
        { id: 'vicious', name: 'Vicious', text: 'Improve damage or range.', maxSelections: 2, boxes: [{ id: 'vicious-1', selected: false, disabled: false }, { id: 'vicious-2', selected: false, disabled: false }] },
      ],
    },
  } as LevelingViewModel;
}

function managers(activePack: boolean, tiers: LevelingTierDefinition[], calls: string[], activeCompanion = true): AppManagers {
  return {
    packManager: { getLevelingPackReadModel: () => ({ tiers }), getSnapshot: () => ({ activePack: activePack ? { name: 'Core' } : null }) },
    levelingManager: {
      getLevelingViewModel: () => model(activeCompanion, tiers),
      setLevel: (level: number) => calls.push(`level:${level}`),
      isOptionBoxDisabled: (_tiers: unknown, tier: LevelingTierDefinition) => tier.tier === 3,
      setOptionBoxSelected: (_tiers: unknown, tier: LevelingTierDefinition, option: { id: string }, boxId: string, selected: boolean) => calls.push(`option:${tier.tier}:${option.id}:${boxId}:${selected}`),
      setCompanionTrainingBoxSelected: (optionId: string, boxId: string, selected: boolean) => calls.push(`companion:${optionId}:${boxId}:${selected}`),
    },
  } as unknown as AppManagers;
}

test('leveling view renders owner-provided canonical tiers and routes current controls to the owner', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  const previousWindow = Reflect.get(globalThis, 'window'); Reflect.set(globalThis, 'window', { requestAnimationFrame: (callback: () => void) => callback() });
  try {
    const root = createLevelingMessage(VIEW, managers(true, TIERS, calls)) as unknown as FakeDomElement;
    assert.match(root.textContent, /Remaining 2 of 4.*Tier 2.*Unlocked.*Includes earlier tier options.*Ranger Companion Training/s);
    assert.doesNotMatch(root.textContent, /Old multiclass/);
    const tiersGrid = findFakeElements(root, (entry) => entry.className.split(/\s+/u).includes('tiers-grid'))[0];
    const companionCard = findFakeElements(root, (entry) => entry.className.split(/\s+/u).includes('companion-training-card'))[0];
    assert.equal(tiersGrid?.dataset.buildCompletionRequirementIds, 'leveling.advancement-budget');
    assert.equal(companionCard?.dataset.buildCompletionRequirementIds, 'leveling.companion-training');
    const inputs = findFakeElements(root, (entry) => entry.tagName === 'input');
    const level = inputs.find((entry) => entry.dataset.role === 'level-input')!;
    Object.assign(level, { setSelectionRange: () => undefined });
    level.value = '6x'; level.dispatchEvent('input');
    level.dispatchEvent('focus'); level.dispatchEvent('select'); level.dispatchEvent('mouseup');
    const option = inputs.find((entry) => entry.attributes.get('aria-label') === 'Selection 1 of 3')!;
    option.checked = false; option.dispatchEvent('change');
    const companion = findFakeElements(companionCard!, (entry) => entry.tagName === 'input')[0]!;
    companionCard!.scrollTop = 47;
    companion.focus();
    companion.checked = true; companion.dispatchEvent('change');
    assert.equal(companionCard!.scrollTop, 47);
    assert.equal(Reflect.get(document, 'activeElement'), companion);
    assert.equal(findFakeElements(companionCard!, (entry) => entry.tagName === 'select').length, 0);
    assert.match(companionCard!.textContent, /Intelligent.*Improve an Experience.*Vicious.*Improve damage or range/s);
    assert.deepEqual(calls, ['level:6', 'option:2:trait:tier-2:trait:1:false', 'companion:intelligent:intelligent-1:true']);
  } finally { restore(); typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow); }
});

test('leveling view renders no-pack and empty-pack states without companion controls', () => {
  const { restore } = installFakeDocument();
  const previousWindow = Reflect.get(globalThis, 'window'); Reflect.set(globalThis, 'window', { requestAnimationFrame: () => undefined });
  try {
    assert.match((createLevelingMessage(VIEW, managers(false, [], [], false)) as unknown as FakeDomElement).textContent, /Load a pack to see tiers.*No active pack.*Import rules/s);
    assert.match((createLevelingMessage(VIEW, managers(true, [], [], false)) as unknown as FakeDomElement).textContent, /No advancement tiers in active pack.*does not expose advancement tier data/s);
  } finally { restore(); typeof previousWindow === 'undefined' ? Reflect.deleteProperty(globalThis, 'window') : Reflect.set(globalThis, 'window', previousWindow); }
});

test('Martial Stance selectors respect setup availability and route one earned slot to Leveling', () => {
  const { restore } = installFakeDocument();
  const app = managers(true, TIERS, []);
  const calls: Array<[number, string | null]> = [];
  const selected = { id: 'martial:quick', name: 'Quick', tier: 1, text: 'Quick rule.' };
  let available = false;
  let stanceId: string | null = null;
  app.levelingManager.getLevelingViewModel = () => ({
    ...model(), stancePicks: [{ level: 2, stanceId, options: [selected] }], stancePicksAvailable: available,
  });
  app.levelingManager.setStancePick = (level, id) => {
    calls.push([level, id]);
    stanceId = id;
    return {} as ReturnType<AppManagers['levelingManager']['setStancePick']>;
  };
  const read = () => createLevelingMessage(VIEW, app) as unknown as FakeDomElement;
  const find = (root: FakeDomElement) => findFakeElements(root,
    entry => entry.tagName === 'select' && entry.attributes.get('aria-label') === 'Martial Stance learned at level 2')[0]!;
  try {
    const blocked = read();
    assert.match(blocked.textContent, /Choose two Tier 1 stances in Class \/ Subclass first/);
    assert.equal(find(blocked).disabled, true);
    available = true;
    const select = find(read());
    assert.equal(select.disabled, false);
    select.value = selected.id;
    select.dispatchEvent('change');
    assert.match(read().textContent, /Quick rule\./u);
    select.value = '';
    select.dispatchEvent('change');
    assert.deepEqual(calls, [[2, selected.id], [2, null]]);
    assert.doesNotMatch(read().textContent, /Quick rule\./u);
  } finally { restore(); }
});

test('Level keyboard replacement preserves selected text through focus, selection and mouse events', () => {
  const dom = installFakeDocument(); const calls: string[] = [];
  const pending: Array<() => void> = [];
  const previousWindow = Reflect.get(globalThis, 'window');
  Reflect.set(globalThis, 'window', { requestAnimationFrame: (callback: () => void) => pending.push(callback) });
  try {
    const app = managers(true, TIERS, calls);
    app.levelingManager.getLevelingViewModel = () => ({ ...model(), currentLevel: 1 });
    const root = createLevelingMessage(VIEW, app) as unknown as FakeDomElement;
    const input = findFakeElements(root, element => element.dataset.role === 'level-input')[0]!;
    input.focus(); input.dispatchEvent('focus');
    input.setSelectionRange(0, input.value.length);
    input.dispatchEvent('select'); input.dispatchEvent('mouseup');
    pending.splice(0).forEach(callback => callback());
    assert.equal(input.selectionStart, 0); assert.equal(input.selectionEnd, 1);
    assert.deepEqual(calls, []);
    input.value = input.value.slice(0, input.selectionStart!) + '5' + input.value.slice(input.selectionEnd!);
    input.setSelectionRange(1, 1); input.dispatchEvent('input');
    assert.deepEqual(calls, ['level:5']);
    const buttons = findFakeElements(root, element => element.tagName === 'button');
    buttons.find(element => element.attributes.get('aria-label') === 'Increase level')!.click();
    buttons.find(element => element.attributes.get('aria-label') === 'Decrease level')!.click();
    assert.deepEqual(calls, ['level:5', 'level:6', 'level:5']);
  } finally {
    dom.restore();
    if (previousWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Reflect.set(globalThis, 'window', previousWindow);
  }
});
