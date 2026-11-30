import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createTabButton,
  createNavigationTabButtons,
  getBuildCompletionProviders,
  isBuildViewIncomplete,
} from '../../../src/app/shell/navigation.ts';
import {
  BUILD_COMPLETION_DESCRIPTION_ID,
  applyBuildCompletionIndicators,
} from '../../../src/app/views/shared.ts';
import { APP_VIEWS } from '../../../src/app/views.ts';
import type {
  BuildCompletionProviderMap,
  BuildCompletionRequirementId,
  IBuildCompletionProvider,
} from '../../../src/app/types.ts';
import { FakeDomElement, installFakeDocument } from '../../support/fakeDom.ts';

function provider(readMissing: () => readonly BuildCompletionRequirementId[]): IBuildCompletionProvider {
  return {
    get missingRequirementIds() {
      return readMissing();
    },
    get hasMissingInformation() {
      return readMissing().length > 0;
    },
  };
}

test('build-view completion aggregates only interface providers and excludes Runtime', () => {
  let classMissing: readonly BuildCompletionRequirementId[] = ['class.primary-subclass'];
  let profileMissing: readonly BuildCompletionRequirementId[] = [];
  const classProvider = provider(() => classMissing);
  const profileProvider = provider(() => profileMissing);
  const completeProvider = provider(() => []);
  const providers = {
    settings: [completeProvider], leveling: [completeProvider],
    'class-subclass': [classProvider, profileProvider],
    'ancestry-community': [completeProvider], traits: [completeProvider], equipment: [completeProvider],
    'domains-cards': [completeProvider], experiences: [completeProvider],
    'custom-content': [completeProvider], 'notes-background': [completeProvider],
  } satisfies BuildCompletionProviderMap;

  assert.deepEqual(getBuildCompletionProviders('class-subclass', providers), [classProvider, profileProvider]);
  assert.equal(isBuildViewIncomplete(getBuildCompletionProviders('class-subclass', providers)), true);
  assert.deepEqual(getBuildCompletionProviders('summary-sheet', providers), []);
  assert.equal(isBuildViewIncomplete(getBuildCompletionProviders('summary-sheet', providers)), false);

  classMissing = [];
  profileMissing = ['runtime-profile.primary-class-setup'];
  assert.equal(isBuildViewIncomplete(getBuildCompletionProviders('class-subclass', providers)), true);
  profileMissing = [];
  assert.equal(isBuildViewIncomplete(getBuildCompletionProviders('class-subclass', providers)), false);

  classMissing = ['class.primary-class'];
  const { restore } = installFakeDocument();
  try {
    const buttons = createNavigationTabButtons(
      'settings',
      new Set(APP_VIEWS.map((view) => view.id)),
      providers,
      () => undefined,
    ) as unknown as FakeDomElement[];
    assert.deepEqual(buttons.map((button) => button.dataset.viewId), APP_VIEWS.filter((view) => view.id !== 'class-features').map((view) => view.id));
    assert.equal(buttons.find((button) => button.dataset.viewId === 'class-subclass')?.className.includes('app-tab--incomplete'), true);
    assert.equal(buttons.find((button) => button.dataset.viewId === 'summary-sheet')?.className.includes('app-tab--incomplete'), false);
  } finally {
    restore();
  }
});

test('tabs and mapped targets expose structural and hidden accessible incomplete state in both directions', () => {
  const { restore } = installFakeDocument();
  try {
    let missing: readonly BuildCompletionRequirementId[] = ['class.primary-class'];
    const completionProvider = provider(() => missing);
    const view = APP_VIEWS.find((entry) => entry.id === 'class-subclass')!;
    const tab = createTabButton(view, view.id, false, () => undefined, true) as unknown as FakeDomElement;
    assert.equal(tab.className.includes('app-tab--incomplete'), true);
    assert.equal(tab.attributes.get('aria-label'), `${view.label}, incomplete`);
    assert.equal(tab.attributes.get('aria-selected'), 'true');
    assert.equal(tab.textContent, view.label);

    const root = document.createElement('section') as unknown as FakeDomElement;
    const matchingTarget = document.createElement('section') as unknown as FakeDomElement;
    matchingTarget.dataset.buildCompletionRequirementIds = 'class.primary-class class.primary-subclass';
    const unrelatedTarget = document.createElement('section') as unknown as FakeDomElement;
    unrelatedTarget.dataset.buildCompletionRequirementIds = 'runtime-profile.primary-class-setup';
    root.append(matchingTarget, unrelatedTarget);

    applyBuildCompletionIndicators(root as unknown as HTMLElement, [completionProvider]);
    assert.equal(matchingTarget.className.includes('build-completion-target--incomplete'), true);
    assert.equal(matchingTarget.attributes.get('aria-describedby'), BUILD_COMPLETION_DESCRIPTION_ID);
    assert.equal(unrelatedTarget.className.includes('build-completion-target--incomplete'), false);

    missing = [];
    applyBuildCompletionIndicators(root as unknown as HTMLElement, [completionProvider]);
    assert.equal(matchingTarget.className.includes('build-completion-target--incomplete'), false);
    assert.equal(matchingTarget.attributes.has('aria-describedby'), false);
  } finally {
    restore();
  }
});
