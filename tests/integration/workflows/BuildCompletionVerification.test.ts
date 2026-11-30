import {createFixtureManagers,acceptFixturePack} from '../../support/sourceCompiledPackFixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createNavigationTabButtons,
  getBuildCompletionProviders,
} from '../../../src/app/shell/navigation.ts';
import { APP_VIEWS } from '../../../src/app/views.ts';
import { createClassMessage } from '../../../src/app/views/classView.ts';
import { createDomainCardsMessage } from '../../../src/app/views/domainCardsView.ts';
import { createEquipmentMessage } from '../../../src/app/views/equipmentView.ts';
import { createExperiencesMessage } from '../../../src/app/views/experiencesView.ts';
import { createHeritageMessage } from '../../../src/app/views/heritageView.ts';
import { createLevelingMessage } from '../../../src/app/views/levelingView.ts';
import {
  applyBuildCompletionIndicators,
  BUILD_COMPLETION_DESCRIPTION_ID,
} from '../../../src/app/views/shared.ts';
import { createTraitsMessage } from '../../../src/app/views/traitsView.ts';
import type {
  AppManagers,
  AppSessionUiState,
  BuildCompletionRequirementId,
  BuildViewId,
} from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElements,
  installFakeDocument,
} from '../../support/fakeDom.ts';
import {
  createCharacterFile,
  createRuntimePackFile,
  installWindow,
} from '../../support/sourceTestSupport.ts';

const DOMAIN_SESSION: AppSessionUiState['domainCards'] = {
  section: 'available',
  selectedCardIds: {},
  filters: {},
  sort: {},
};

const EQUIPMENT_SESSION: AppSessionUiState['equipment'] = {
  category: 'startingItems',
  contextKey: '',
  search: '',
  filters: {
    weapons: { search: '' },
    armor: { search: '' },
    items: { search: '' },
  },
  sort: {},
  selectedEntryIds: {},
  amount: 1,
  startingItemSelections: {},
};

function appView(viewId: string) {
  const view = APP_VIEWS.find((entry) => entry.id === viewId);
  assert.ok(view, `Expected ${viewId} view`);
  return view;
}

function completionSnapshot(managers: AppManagers): Record<BuildViewId, readonly BuildCompletionRequirementId[]> {
  return Object.fromEntries(Object.entries(managers.buildCompletionProviders).map(([viewId, providers]) => [
    viewId,
    providers.flatMap((provider) => provider.missingRequirementIds),
  ])) as Record<BuildViewId, readonly BuildCompletionRequirementId[]>;
}

function createCompletionTabs(managers: AppManagers, activeViewId = 'settings'): FakeDomElement[] {
  return createNavigationTabButtons(
    activeViewId,
    new Set(managers.settingsManager.getViewAccessState().enabledViewIds),
    managers.buildCompletionProviders,
    () => undefined,
  ) as unknown as FakeDomElement[];
}

function incompleteTabIds(tabs: FakeDomElement[]): string[] {
  return tabs
    .filter((tab) => tab.className.includes('app-tab--incomplete'))
    .map((tab) => tab.dataset.viewId);
}

function completePrimaryClass(managers: AppManagers): void {
  managers.classManager.setPrimaryClass('bard');
  managers.classManager.setPrimarySubclass('troubadour');
}

function completeStartingBuild(managers: AppManagers): void {
  completePrimaryClass(managers);
  managers.heritageManager.setPrimaryAncestry('human');
  managers.heritageManager.setCommunity('highborne');
  managers.traitsManager.applyClassSuggestions();
  managers.equipmentManager.addPrimaryClassStartingItems('bard');
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Troubadour' });
  managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Courtier' });
  const startingCards = managers.domainCardsManager.getAvailableCardCatalog()
    .filter((card) => card.canAcquire)
    .slice(0, managers.domainCardsManager.getStartingCardSelectionLimit());
  assert.equal(startingCards.length, 2);
  for (const card of startingCards) managers.domainCardsManager.acquireCard(card.id);
}

function completeLevelTwoAdvancement(managers: AppManagers): void {
  const tiers = managers.packManager.getLevelingPackReadModel().tiers;
  const tier = tiers.find((entry) => entry.tier === 2);
  const option = tier?.options.find((entry) => entry.kind === 'stress-slot');
  assert.ok(tier);
  assert.ok(option);
  managers.levelingManager.setOptionBoxSelected(tiers, tier, option, 'tier-2:stress-slot:1', true);
  managers.levelingManager.setOptionBoxSelected(tiers, tier, option, 'tier-2:stress-slot:2', true);
}

function renderBuildView(viewId: BuildViewId, managers: AppManagers): FakeDomElement {
  const view = appView(viewId);
  const noOp = () => undefined;
  switch (viewId) {
    case 'class-subclass':
      return createClassMessage(view, managers) as unknown as FakeDomElement;
    case 'ancestry-community':
      return createHeritageMessage(view, managers) as unknown as FakeDomElement;
    case 'traits':
      return createTraitsMessage(view, managers, null, noOp, noOp) as unknown as FakeDomElement;
    case 'equipment':
      return createEquipmentMessage(
        view,
        managers,
        EQUIPMENT_SESSION,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
      ) as unknown as FakeDomElement;
    case 'domains-cards':
      return createDomainCardsMessage(
        view,
        managers,
        DOMAIN_SESSION,
        noOp,
        noOp,
        noOp,
        noOp,
        noOp,
      ) as unknown as FakeDomElement;
    case 'experiences':
      return createExperiencesMessage(view, managers) as unknown as FakeDomElement;
    case 'leveling':
      return createLevelingMessage(view, managers) as unknown as FakeDomElement;
    default:
      throw new Error(`No required completion view renderer for ${viewId}`);
  }
}

function verifyMappedTargets(viewId: BuildViewId, managers: AppManagers): void {
  const root = renderBuildView(viewId, managers);
  const providers = getBuildCompletionProviders(viewId, managers.buildCompletionProviders);
  const missingIds = new Set(providers.flatMap((provider) => provider.missingRequirementIds));
  const targets = findFakeElements(root, (entry) => Boolean(entry.dataset.buildCompletionRequirementIds));
  const visibleTextBeforeIndicators = targets.map((target) => target.textContent);
  applyBuildCompletionIndicators(root as unknown as HTMLElement, providers);
  assert.ok(targets.length > 0, `${viewId} should expose completion targets`);
  for (const [index, target] of targets.entries()) {
    assert.equal(target.textContent, visibleTextBeforeIndicators[index]);
    const requirementIds = (target.dataset.buildCompletionRequirementIds ?? '').split(/\s+/u).filter(Boolean);
    const shouldBeIncomplete = requirementIds.some((id) => missingIds.has(id as BuildCompletionRequirementId));
    assert.equal(
      target.className.includes('build-completion-target--incomplete'),
      shouldBeIncomplete,
      `${viewId} target ${requirementIds.join(',')} completion state`,
    );
    assert.equal(
      target.attributes.get('aria-describedby')?.split(/\s+/u).includes(BUILD_COMPLETION_DESCRIPTION_ID) ?? false,
      shouldBeIncomplete,
      `${viewId} target ${requirementIds.join(',')} accessible state`,
    );
  }
}

function assertNoPersistedCompletion(value: unknown): void {
  if (Array.isArray(value)) {
    for (const entry of value) assertNoPersistedCompletion(entry);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, entry] of Object.entries(value)) {
    assert.doesNotMatch(key, /completion|missingRequirement/iu);
    assertNoPersistedCompletion(entry);
  }
}

test('composition-backed completion tabs transition independently without changing the class navigation gate', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Completion Verification');

    let tabs = createCompletionTabs(managers);
    assert.deepEqual(incompleteTabIds(tabs), [
      'class-subclass',
      'ancestry-community',
      'traits',
      'domains-cards',
      'experiences',
    ]);
    assert.deepEqual(managers.settingsManager.getViewAccessState().enabledViewIds, [
      'settings',
      'leveling',
      'class-subclass',
    ]);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'summary-sheet')?.disabled, true);

    completePrimaryClass(managers);
    tabs = createCompletionTabs(managers, 'class-subclass');
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'class-subclass')?.className.includes('app-tab--incomplete'), false);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'equipment')?.className.includes('app-tab--incomplete'), true);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'domains-cards')?.className.includes('app-tab--incomplete'), true);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'summary-sheet')?.disabled, false);

    managers.classManager.setPrimaryClass('guardian');
    assert.equal(managers.classManager.hasMissingInformation, true);
    completePrimaryClass(managers);

    managers.heritageManager.setPrimaryAncestry('human');
    managers.heritageManager.setCommunity('highborne');
    assert.equal(managers.heritageManager.hasMissingInformation, false);
    managers.heritageManager.setCommunity('missing-community');
    assert.equal(managers.heritageManager.hasMissingInformation, true);
    managers.heritageManager.setCommunity('highborne');

    managers.traitsManager.applyClassSuggestions();
    assert.equal(managers.traitsManager.hasMissingInformation, false);
    managers.traitsManager.setBaseTrait('agility', 1);
    assert.equal(managers.traitsManager.hasMissingInformation, true);
    managers.traitsManager.applyClassSuggestions();

    managers.equipmentManager.addPrimaryClassStartingItems('bard');
    assert.equal(managers.equipmentManager.hasMissingInformation, false);
    const starterGear = managers.equipmentManager.getEquipmentState().equipped;
    assert.equal(starterGear.primaryWeaponId, 'rapier');
    assert.equal(starterGear.secondaryWeaponId, 'small-dagger');
    assert.equal(starterGear.armorId, 'gambeson-armor');
    managers.equipmentManager.removePrimaryClassStartingItemSets('bard');
    assert.equal(managers.equipmentManager.hasMissingInformation, true);
    managers.equipmentManager.addPrimaryClassStartingItems('bard');
    managers.equipmentManager.unequipArmorInPlay();
    managers.equipmentManager.unequipWeaponInPlay('primary');
    assert.equal(managers.equipmentManager.hasMissingInformation, false);

    managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Troubadour' });
    managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Courtier' });
    assert.equal(managers.experiencesManager.hasMissingInformation, false);
    const removedExperienceId = managers.experiencesManager.listExperiences('primary')[0]?.id;
    assert.ok(removedExperienceId);
    managers.experiencesManager.deleteExperience('primary', removedExperienceId);
    assert.equal(managers.experiencesManager.hasMissingInformation, true);
    managers.experiencesManager.createExperience({ profileId: 'primary', name: 'Envoy' });

    const cardIds = managers.domainCardsManager.getAvailableCardCatalog()
      .filter((card) => card.canAcquire)
      .slice(0, 2)
      .map((card) => card.id);
    assert.equal(cardIds.length, 2);
    for (const cardId of cardIds) managers.domainCardsManager.acquireCard(cardId);
    assert.equal(managers.domainCardsManager.hasMissingInformation, false);
    managers.domainCardsManager.removeCardAcquisition(cardIds[0]);
    assert.equal(managers.domainCardsManager.hasMissingInformation, true);
    managers.domainCardsManager.acquireCard(cardIds[0]);

    assert.equal(managers.levelingManager.hasMissingInformation, false);
    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    managers.levelingManager.setLevel(2, tiers);
    assert.deepEqual(managers.levelingManager.missingRequirementIds, ['leveling.advancement-budget']);
    assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), true);
    const newExperienceRequest = managers.experiencesManager.getPendingNewExperienceRequests('primary')[0];
    assert.ok(newExperienceRequest);
    completeLevelTwoAdvancement(managers);
    assert.deepEqual(managers.levelingManager.missingRequirementIds, []);
    assert.equal(managers.experiencesManager.missingRequirementIds.includes('experiences.pending-grants'), true);
    assert.equal(managers.domainCardsManager.missingRequirementIds.includes('domains-cards.pending-grants'), true);
    managers.experiencesManager.resolveNewExperienceRequest(newExperienceRequest.id, {
      profileId: 'primary',
      name: 'Level Two Renown',
    });
    const levelCard = managers.domainCardsManager.getAvailableCardCatalog().find((card) => card.canAcquire);
    assert.ok(levelCard);
    managers.domainCardsManager.acquireCard(levelCard.id);
    assert.deepEqual(managers.enhancementManager.getPendingRequests(), []);
    assert.deepEqual(managers.levelingManager.missingRequirementIds, []);
    const tier = tiers.find((entry) => entry.tier === 2)!;
    const option = tier.options.find((entry) => entry.kind === 'stress-slot')!;
    managers.levelingManager.setOptionBoxSelected(tiers, tier, option, 'tier-2:stress-slot:2', false);
    assert.deepEqual(managers.levelingManager.missingRequirementIds, ['leveling.advancement-budget']);
    managers.levelingManager.setOptionBoxSelected(tiers, tier, option, 'tier-2:stress-slot:2', true);

    assert.deepEqual(incompleteTabIds(createCompletionTabs(managers)), []);
    assert.deepEqual(getBuildCompletionProviders('summary-sheet', managers.buildCompletionProviders), []);
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('multiclass completion guides the Class view without changing primary-only navigation readiness', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Multiclass Completion');
    completePrimaryClass(managers);
    const enabledBeforeMulticlass = managers.settingsManager.getViewAccessState().enabledViewIds;

    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    const tierThree = tiers.find((tier) => tier.tier === 3);
    const multiclass = tierThree?.options.find((option) => option.kind === 'multiclass');
    assert.ok(tierThree);
    assert.ok(multiclass);
    managers.levelingManager.setLevel(5, tiers);
    managers.levelingManager.setOptionBoxSelected(
      tiers,
      tierThree,
      multiclass,
      'tier-3:multiclass:completion',
      true,
    );

    assert.deepEqual(managers.classManager.missingRequirementIds, [
      'class.secondary-class',
      'class.secondary-subclass',
    ]);
    assert.deepEqual(managers.settingsManager.getViewAccessState().enabledViewIds, enabledBeforeMulticlass);
    let tabs = createCompletionTabs(managers);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'class-subclass')?.className.includes('app-tab--incomplete'), true);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'summary-sheet')?.disabled, false);

    let classView = renderBuildView('class-subclass', managers);
    applyBuildCompletionIndicators(
      classView as unknown as HTMLElement,
      getBuildCompletionProviders('class-subclass', managers.buildCompletionProviders),
    );
    let secondaryTarget = findFakeElements(classView, (entry) => entry.dataset.slotTone === 'secondary')[0];
    assert.ok(secondaryTarget);
    assert.equal(secondaryTarget.className.includes('build-completion-target--incomplete'), true);
    assert.equal(secondaryTarget.attributes.get('aria-describedby'), BUILD_COMPLETION_DESCRIPTION_ID);

    managers.classManager.setSecondaryClass('druid');
    assert.deepEqual(managers.classManager.missingRequirementIds, ['class.secondary-subclass']);
    managers.classManager.setSecondarySubclass('warden-of-the-elements');
    assert.deepEqual(managers.classManager.missingRequirementIds, []);
    tabs = createCompletionTabs(managers);
    assert.equal(tabs.find((tab) => tab.dataset.viewId === 'class-subclass')?.className.includes('app-tab--incomplete'), false);
    assert.deepEqual(managers.settingsManager.getViewAccessState().enabledViewIds, enabledBeforeMulticlass);

    managers.classManager.setSecondarySubclass('');
    assert.deepEqual(managers.classManager.missingRequirementIds, ['class.primary-subclass']);
    assert.deepEqual(managers.classManager.getSnapshot(), {
      primary: { slot: 'primary', source: 'base', classId: 'druid' },
      secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
    });
    classView = renderBuildView('class-subclass', managers);
    applyBuildCompletionIndicators(
      classView as unknown as HTMLElement,
      getBuildCompletionProviders('class-subclass', managers.buildCompletionProviders),
    );
    const primaryTarget = findFakeElements(classView, (entry) => entry.dataset.slotTone === 'primary')[0];
    assert.ok(primaryTarget);
    assert.equal(primaryTarget.className.includes('build-completion-target--incomplete'), true);
    assert.equal(
      managers.settingsManager.getViewAccessState().enabledViewIds.includes('summary-sheet'),
      false,
    );
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('every visible tier trait grant guides only Traits after the Leveling budget is complete', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    for (const [targetTier, level] of [[2, 2], [3, 5], [4, 8]] as const) {
      const managers = (await createFixtureManagers());
      await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
      managers.settingsManager.createNewCharacter(`Tier ${targetTier} Trait Completion`);
      completePrimaryClass(managers);
      managers.traitsManager.applyClassSuggestions();
      const enabledBeforeLeveling = managers.settingsManager.getViewAccessState().enabledViewIds;
      const tiers = managers.packManager.getLevelingPackReadModel().tiers;
      managers.levelingManager.setLevel(level, tiers);

      const immediateKinds = new Set([
        'evasion-bonus',
        'hit-point-slot',
        'proficiency-increase',
        'stress-slot',
      ]);
      for (const tier of tiers.filter((entry) => entry.tier <= targetTier)) {
        for (const option of tier.options.filter((entry) => immediateKinds.has(entry.kind))) {
          for (const boxIndex of [1, 2, 3]) {
            if (managers.levelingManager.getLevelingViewModel(tiers).totalRemaining <= 1) break;
            const boxId = `tier-${tier.tier}:${option.id}:${boxIndex}`;
            if (!managers.levelingManager.isOptionBoxDisabled(tiers, tier, option, boxId)) {
              managers.levelingManager.setOptionBoxSelected(tiers, tier, option, boxId, true);
            }
          }
        }
      }

      const tier = tiers.find((entry) => entry.tier === targetTier);
      const traitBonus = tier?.options.find((option) => option.kind === 'trait-bonus');
      assert.ok(tier);
      assert.ok(traitBonus);
      const beforeTraitGrant = completionSnapshot(managers);
      assert.equal(managers.levelingManager.getLevelingViewModel(tiers).totalRemaining, 1);
      assert.deepEqual(managers.levelingManager.missingRequirementIds, ['leveling.advancement-budget']);
      assert.deepEqual(managers.traitsManager.missingRequirementIds, []);

      managers.levelingManager.setOptionBoxSelected(
        tiers,
        tier,
        traitBonus,
        `tier-${targetTier}:${traitBonus.id}:1`,
        true,
      );

      assert.deepEqual(managers.levelingManager.missingRequirementIds, []);
      assert.deepEqual(managers.traitsManager.missingRequirementIds, ['traits.pending-grants']);
      assert.deepEqual(managers.settingsManager.getViewAccessState().enabledViewIds, enabledBeforeLeveling);
      const afterTraitGrant = completionSnapshot(managers);
      for (const viewId of Object.keys(afterTraitGrant) as BuildViewId[]) {
        if (viewId !== 'traits' && viewId !== 'leveling') {
          assert.deepEqual(afterTraitGrant[viewId], beforeTraitGrant[viewId], `${viewId} tier ${targetTier}`);
        }
      }
      const tabs = createCompletionTabs(managers);
      assert.equal(tabs.find((tab) => tab.dataset.viewId === 'traits')?.className.includes('app-tab--incomplete'), true);
      assert.equal(tabs.find((tab) => tab.dataset.viewId === 'leveling')?.className.includes('app-tab--incomplete'), false);

      managers.traitsManager.toggleTraitBonusSelection('agility');
      managers.traitsManager.toggleTraitBonusSelection('strength');
      managers.traitsManager.applyPendingTraitBonusRequest();
      assert.deepEqual(managers.traitsManager.missingRequirementIds, []);
      assert.deepEqual(managers.levelingManager.missingRequirementIds, []);
    }
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('actual build views map owner requirements to only affected hidden accessible targets', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();
  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Mapped Completion');

    verifyMappedTargets('class-subclass', managers);
    completePrimaryClass(managers);
    for (const viewId of [
      'ancestry-community',
      'traits',
      'equipment',
      'domains-cards',
      'experiences',
    ] as const) verifyMappedTargets(viewId, managers);

    const tiers = managers.packManager.getLevelingPackReadModel().tiers;
    managers.levelingManager.setLevel(2, tiers);
    verifyMappedTargets('leveling', managers);

    const tabs = createCompletionTabs(managers, 'class-subclass');
    const activeIncomplete = tabs.find((tab) => tab.dataset.viewId === 'class-subclass')!;
    const inactiveIncomplete = tabs.find((tab) => tab.dataset.viewId === 'equipment')!;
    const runtime = tabs.find((tab) => tab.dataset.viewId === 'summary-sheet')!;
    assert.equal(activeIncomplete.attributes.get('role'), 'tab');
    assert.equal(activeIncomplete.attributes.get('aria-selected'), 'true');
    assert.equal(activeIncomplete.tabIndex, 0);
    assert.equal(activeIncomplete.textContent, appView('class-subclass').label);
    assert.equal(inactiveIncomplete.attributes.get('aria-label'), `${appView('equipment').label}, incomplete`);
    assert.equal(inactiveIncomplete.textContent, appView('equipment').label);
    assert.equal(inactiveIncomplete.children.length, 0);
    assert.equal(runtime.className.includes('app-tab--incomplete'), false);
    assert.equal(runtime.attributes.has('aria-label'), false);
  } finally {
    restoreDocument();
    restoreWindow();
  }
});

test('optional content never changes completion and export/import recomputes the same provider state', async () => {
  const { restore } = installWindow();
  try {
    const managers = (await createFixtureManagers());
    await acceptFixturePack(managers.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    managers.settingsManager.createNewCharacter('Persisted Completion');
    completeStartingBuild(managers);

    const beforeOptionalChanges = completionSnapshot(managers);
    managers.notesManager.setDescription('primary', 'A traveling performer.');
    managers.notesManager.upsertBackgroundAnswer('primary', { id: 'origin', prompt: 'Where?', answer: 'Highborne court.' });
    managers.notesManager.upsertConnection('primary', {
      id: 'ally',
      characterName: 'Mira',
      prompt: 'What connects you?',
      description: 'Old friend.',
    });
    managers.notesManager.addSessionNote('primary', 'Played at the Glass Hall.');
    managers.notesManager.setFreeform('primary', 'Remember the encore.');
    managers.customContentManager.createCustomItem({ name: 'Silver Pick', itemType: 'loot', description: 'A keepsake.' });
    assert.deepEqual(completionSnapshot(managers), beforeOptionalChanges);

    const removedExperienceId = managers.experiencesManager.listExperiences('primary')[0]?.id;
    assert.ok(removedExperienceId);
    managers.experiencesManager.deleteExperience('primary', removedExperienceId);
    const beforeExport = completionSnapshot(managers);
    const exported = managers.settingsManager.exportCurrentCharacter();
    const parsed = JSON.parse(exported.content) as unknown;
    assertNoPersistedCompletion(parsed);

    const imported = (await createFixtureManagers());
    await acceptFixturePack(imported.packManager, JSON.parse(await (createRuntimePackFile()).text()));
    await imported.settingsManager.importCharacterFromFile(createCharacterFile(exported.content));
    assert.deepEqual(completionSnapshot(imported), beforeExport);
    assert.deepEqual(imported.experiencesManager.missingRequirementIds, ['experiences.starting-experiences']);
  } finally {
    restore();
  }
});
