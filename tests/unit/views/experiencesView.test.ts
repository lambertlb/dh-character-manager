import test from 'node:test';
import assert from 'node:assert/strict';

import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';
import {
  createExperienceModifierInfoPanelContent,
  createExperiencesMessage,
} from '../../../src/app/views/experiencesView.ts';
import type {
  AppManagers,
  AppSessionUiState,
  AppView,
  ICharacterExperience,
  ExperienceModifierBreakdown,
} from '../../../src/app/types.ts';
import {
  FakeDomElement,
  findFakeElement,
  installFakeDocument,
} from '../../support/fakeDom.ts';

const VIEW: AppView = {
  id: 'experiences',
  label: 'Experiences',
  title: 'Experiences',
  description: 'Edit Experiences.',
};

const EXPERIENCE: ICharacterExperience = {
  id: 'bodyguard',
  profileId: 'primary',
  modifierKey: 'experience-modifier:550e8400-e29b-41d4-a716-446655440001' as ICharacterExperience['modifierKey'],
  name: 'Bodyguard',
  baseModifier: 2,
  sourceKind: 'starting',
  sourceId: 'starting:experience:1',
};

function modifierBreakdown(): ExperienceModifierBreakdown {
  return {
    base: 2,
    bonus: 1,
    total: 3,
    contributions: [{
      id: 'bonus',
      sourceKind: 'leveling',
      sourceId: 'tier-2',
      profileId: 'primary',
      target: EXPERIENCE.modifierKey,
      operation: 'add',
      amount: { kind: 'fixed', value: 1 },
      duration: 'permanent',
    }],
  };
}

function createManagers(calls: string[]): AppManagers {
  return {
    characterManager: {
      getPlayState: () => ({
        profiles: [{ id: 'primary', kind: 'character', label: 'Hero' }],
      }),
    },
    experiencesManager: {
      getCounters: () => ({
        addedCount: 1,
        allowedCount: 2,
        remainingAllowed: 1,
        pendingRequests: 0,
        startingRequired: 2,
        startingRemaining: 1,
        outstandingCount: 1,
      }),
      listExperiences: () => [structuredClone(EXPERIENCE)],
      getPendingExperienceBonusRequests: () => [],
      getExperienceModifierBreakdown: () => modifierBreakdown(),
      validateExperienceInput: (input: { name: string }) => ({
        isValid: input.name.trim().length > 0,
        normalizedName: input.name.trim(),
        reason: input.name.trim() ? null : 'blank-name',
        message: input.name.trim() ? null : 'Experience name is required.',
      }),
      createExperience: (input: { name: string }) => {
        calls.push(`create:${input.name}`);
        return { ...EXPERIENCE, name: input.name };
      },
      updateExperience: () => null,
      deleteExperience: () => false,
    },
  } as unknown as AppManagers;
}

test('Experience info presentation uses the owner-provided record-specific breakdown', () => {
  assert.deepEqual(
    createExperienceModifierInfoPanelContent(EXPERIENCE, modifierBreakdown()),
    {
      title: 'Bodyguard',
      subtitle: 'Experience modifier breakdown',
      lines: [
        'Base modifier: +2',
        '+1 from Leveling · Tier 2',
        'Total modifier: +3',
      ],
    },
  );
});

test('Experience selection updates only session selection and refreshes the local editor', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const selected: string[] = [];
  const session: AppSessionUiState['experiences'] = { profileId: 'primary', selectedId: null };
  try {
    const root = createExperiencesMessage(
      VIEW,
      createManagers(calls),
      session,
      (id) => selected.push(id ?? 'none'),
      () => undefined,
    ) as unknown as FakeDomElement;
    const row = findFakeElement(root, (entry) => entry.dataset.entryId === EXPERIENCE.id);
    assert.ok(row);
    row.dispatchEvent('click');
    assert.equal(session.selectedId, EXPERIENCE.id);
    assert.deepEqual(selected, [EXPERIENCE.id]);
    assert.match(root.textContent, /\+3/);
  } finally {
    restore();
  }
});

test('successful Experience creation resets to a blank New draft, clears selection, and focuses Name', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const changed: string[] = [];
  const selected: string[] = [];
  const session: AppSessionUiState['experiences'] = { profileId: 'primary', selectedId: null };
  try {
    const root = createExperiencesMessage(
      VIEW,
      createManagers(calls),
      session,
      (id) => selected.push(id ?? 'none'),
      (id) => changed.push(id ?? 'none'),
    ) as unknown as FakeDomElement;
    (document.body as unknown as FakeDomElement).append(root);
    const name = findFakeElement(root, (entry) => entry.dataset.field === 'name');
    const save = findFakeElement(root, (entry) => entry.dataset.action === 'save-experience');
    assert.ok(name);
    assert.ok(save);
    assert.equal(save.disabled, true);
    name.value = 'Scout';
    name.dispatchEvent('input');
    assert.equal(save.disabled, false);
    save.click();
    assert.deepEqual(calls, ['create:Scout']);
    assert.deepEqual(changed, ['none']);
    assert.deepEqual(selected, ['none']);
    assert.equal(session.selectedId, null);
    const resetName = findFakeElement(root, (entry) => entry.dataset.field === 'name');
    assert.equal(resetName?.value, '');
    assert.equal(Reflect.get(document, 'activeElement'), resetName);
    assert.ok(resetName);
    resetName.value = 'Scholar';
    resetName.dispatchEvent('input');
    findFakeElement(root, (entry) => entry.dataset.action === 'save-experience')?.click();
    assert.deepEqual(calls, ['create:Scout', 'create:Scholar']);
    assert.equal(findFakeElement(root, (entry) => entry.dataset.field === 'name')?.value, '');
  } finally {
    restore();
  }
});

test('successful Experience edit resets the editor while command failure retains draft, selection, focus, and error', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const managers = createManagers(calls);
  let fail = true;
  Object.assign(managers.experiencesManager, {
    updateExperience: (id: string, input: { name: string; description?: string }) => {
      calls.push(`update:${id}:${input.name}`);
      if (fail) throw new Error('Storage unavailable.');
      return { ...EXPERIENCE, ...input };
    },
  });
  const session: AppSessionUiState['experiences'] = { profileId: 'primary', selectedId: EXPERIENCE.id };
  try {
    const root = createExperiencesMessage(VIEW, managers, session) as unknown as FakeDomElement;
    (document.body as unknown as FakeDomElement).append(root);
    const name = findFakeElement(root, (entry) => entry.dataset.field === 'name');
    const save = findFakeElement(root, (entry) => entry.dataset.action === 'save-experience');
    assert.ok(name);
    assert.ok(save);
    name.value = 'Guardian';
    name.dispatchEvent('input');
    name.focus();
    save.click();
    assert.equal(session.selectedId, EXPERIENCE.id);
    assert.equal(name.value, 'Guardian');
    assert.equal(Reflect.get(document, 'activeElement'), name);
    assert.match(root.textContent, /Storage unavailable/);

    fail = false;
    save.click();
    assert.equal(session.selectedId, null);
    const resetName = findFakeElement(root, (entry) => entry.dataset.field === 'name');
    assert.equal(resetName?.value, '');
    assert.equal(Reflect.get(document, 'activeElement'), resetName);
  } finally {
    restore();
  }
});

test('Experience bonus controls preserve owner selection, apply eligibility, and local refresh', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const managers = createManagers(calls);
  Object.assign(managers.experiencesManager, {
    getCounters: () => ({
      addedCount: 1,
      allowedCount: 3,
      remainingAllowed: 2,
      pendingRequests: 1,
      startingRequired: 2,
      startingRemaining: 1,
      outstandingCount: 2,
    }),
    getPendingExperienceBonusRequests: () => [{
      request: {
        id: 'request:bonus',
        sourceKind: 'leveling',
        sourceId: 'tier-2',
        profileId: 'primary',
        appliedAtLevel: 2,
        requestKind: 'experience-bonus',
        status: 'pending',
        targetDomain: 'experiences',
        resolution: null,
      },
      requiredCount: 1,
      bonusAmount: 1,
      selectedExperienceIds: [EXPERIENCE.id],
      selectedCount: 1,
      canApply: true,
      status: 'Ready.',
    }],
    toggleExperienceBonusSelection: (_profileId: string, requestId: string, experienceId: string) => {
      calls.push(`toggle:${requestId}:${experienceId}`);
      return null;
    },
    resolveExperienceBonusRequest: (_profileId: string, requestId: string) => {
      calls.push(`apply:${requestId}`);
      return modifierBreakdown().contributions[0];
    },
  });
  try {
    const root = createExperiencesMessage(
      VIEW,
      managers,
      { profileId: 'primary', selectedId: null },
      () => undefined,
      () => calls.push('refresh'),
    ) as unknown as FakeDomElement;
    assert.match(root.textContent, /Only the selected Experiences receive the bonus\./);
    const checkbox = findFakeElement(
      root,
      (entry) => entry.dataset.action === 'toggle-experience-bonus-selection',
    );
    const apply = findFakeElement(
      root,
      (entry) => entry.dataset.action === 'apply-experience-bonus-request',
    );
    assert.ok(checkbox);
    assert.ok(apply);
    assert.equal(apply.disabled, false);
    checkbox.dispatchEvent('change');
    apply.click();
    assert.deepEqual(calls, [
      `toggle:request:bonus:${EXPERIENCE.id}`,
      'refresh',
      'apply:request:bonus',
      'refresh',
    ]);
  } finally {
    restore();
  }
});

test('Experience view covers request provenance, capacity, edit deletion, editor reset, and guarded commands', () => {
  const requestExperience = { ...EXPERIENCE, requestId: 'request:experience' };
  assert.match(createExperienceModifierInfoPanelContent(requestExperience, {
    base: 2, bonus: -1, total: 1, contributions: [{
      id: 'request-bonus', sourceKind: 'advancement', sourceId: 'request:experience-bonus:2', profileId: 'primary', appliedAtLevel: 3,
      target: EXPERIENCE.modifierKey, operation: 'subtract', amount: { kind: 'fixed', value: 1 }, duration: 'permanent',
    }],
  }).lines.join(' '), /-1 from Experience Bonus/s);

  const { restore } = installFakeDocument(); const calls: string[] = [];
  const managers = createManagers(calls);
  Object.assign(managers.experiencesManager, {
    getCounters: () => ({
      addedCount: 1, allowedCount: 1, remainingAllowed: 0, pendingRequests: 1,
      startingRequired: 2, startingRemaining: 1, outstandingCount: 2,
    }),
    validateExperienceInput: (input: { name: string }) => ({
      isValid: false,
      normalizedName: input.name.trim(),
      reason: 'capacity-complete',
      message: 'All allowed Experiences have been added.',
    }),
    listExperiences: () => [requestExperience],
    getPendingExperienceBonusRequests: () => [{ request: { id: 'bonus', sourceKind: 'leveling', sourceId: 'tier', profileId: 'primary', requestKind: 'experience-bonus', status: 'pending', targetDomain: 'experiences', resolution: null }, requiredCount: 1, bonusAmount: 1, selectedExperienceIds: [], selectedCount: 0, canApply: false, status: 'Choose.' }],
    updateExperience: (id: string) => { calls.push(`update:${id}`); return requestExperience; },
    deleteExperience: (_profileId: string, id: string) => { calls.push(`delete:${id}`); return true; },
  });
  try {
    Object.assign(document, { addEventListener: () => undefined, removeEventListener: () => undefined });
    const root = createExperiencesMessage(VIEW, managers, { profileId: 'primary', selectedId: EXPERIENCE.id }, () => calls.push('selected'), (id) => calls.push(`changed:${id}`)) as unknown as FakeDomElement;
    assert.match(root.textContent, /Request.*Experience Bonus/s);
    findFakeElement(root, (entry) => entry.className.includes('experiences-modifier-info-control'))?.dispatchEvent('click', { stopPropagation: () => calls.push('stopped') });
    findFakeElement(root, (entry) => entry.dataset.action === 'delete-experience')?.click();
    findFakeElement(root, (entry) => entry.dataset.action === 'new-experience')?.click();
    findFakeElement(root, (entry) => entry.dataset.action === 'save-experience')?.click();
    assert.ok(calls.includes(`delete:${EXPERIENCE.id}`));
    assert.ok(calls.includes('changed:null'));
    Object.assign(managers.experiencesManager, { listExperiences: () => [] });
    const empty = createExperiencesMessage(VIEW, managers, { profileId: 'primary', selectedId: null }, () => undefined, () => undefined) as unknown as FakeDomElement;
    assert.match(empty.textContent, /Add an Experience before resolving this bonus.*All allowed Experiences have been added/s);
  } finally { restore(); }
});

test('Experience profile selector appears conditionally, uses runtime labels, and exposes per-profile pending work', () => {
  const { restore } = installFakeDocument();
  const calls: string[] = [];
  const managers = createManagers(calls);
  const companion = {
    ...EXPERIENCE,
    id: 'guardian',
    profileId: 'companion-sheet',
    name: 'Guardian',
  };
  Object.assign(managers.characterManager, {
    getPlayState: () => ({
      profiles: [
        { id: 'primary', kind: 'character', label: 'Normal' },
        { id: 'companion-sheet', kind: 'companion', label: 'Juniper' },
      ],
    }),
  });
  Object.assign(managers.experiencesManager, {
    listExperiences: (profileId: string) => profileId === 'primary' ? [EXPERIENCE] : [companion],
    getCounters: (profileId: string) => profileId === 'primary'
      ? {
          addedCount: 1, allowedCount: 2, remainingAllowed: 1, pendingRequests: 0,
          startingRequired: 2, startingRemaining: 1, outstandingCount: 1,
        }
      : {
          addedCount: 1, allowedCount: 3, remainingAllowed: 2, pendingRequests: 1,
          startingRequired: 2, startingRemaining: 1, outstandingCount: 2,
        },
    getPendingExperienceBonusRequests: () => [],
    getExperienceModifierBreakdown: (_profileId: string, experienceId: string) => ({
      ...modifierBreakdown(), total: experienceId === companion.id ? 2 : 3,
    }),
  });
  const session = { profileId: 'companion-sheet', selectedId: companion.id };
  const selectedProfiles: string[] = [];
  try {
    const root = createExperiencesMessage(
      VIEW,
      managers,
      session,
      () => undefined,
      () => undefined,
      (profileId: string) => selectedProfiles.push(profileId),
    ) as unknown as FakeDomElement;
    const selector = findFakeElement(root, (entry) => entry.dataset.action === 'select-experience-profile');
    assert.ok(selector);
    assert.equal(selector.value, 'companion-sheet');
    assert.match(selector.textContent, /Character.*1 required/);
    assert.doesNotMatch(selector.textContent, /Normal/);
    assert.match(selector.textContent, /Juniper.*1 required.*1 pending/);
    assert.match(root.textContent, /Guardian/);
    assert.doesNotMatch(root.textContent, /Bodyguard/);
    assert.match(root.textContent, /Starting Experiences.*1 required.*Pending Requests.*1/s);

    selector.value = 'primary';
    selector.dispatchEvent('change');
    assert.equal(session.profileId, 'primary');
    assert.equal(session.selectedId, null);
    assert.deepEqual(selectedProfiles, ['primary']);
  } finally {
    restore();
  }
});

test('primary-only Experiences preserve the existing layout without a profile selector', () => {
  const { restore } = installFakeDocument();
  const managers = createManagers([]);
  Object.assign(managers.characterManager, {
    getPlayState: () => ({ profiles: [{ id: 'primary', kind: 'character', label: 'Aria' }] }),
  });
  try {
    const root = createExperiencesMessage(
      VIEW,
      managers,
      { profileId: 'primary', selectedId: null },
    ) as unknown as FakeDomElement;
    assert.equal(findFakeElement(root, (entry) => entry.dataset.action === 'select-experience-profile'), null);
    assert.match(root.textContent, /Bodyguard/);
  } finally {
    restore();
  }
});
