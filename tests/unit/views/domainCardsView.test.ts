import test from 'node:test';
import assert from 'node:assert/strict';

import { createDomainCardsMessage, filterDomainCardEntries, sortDomainCardEntries } from '../../../src/app/views/domainCardsView.ts';
import type { AppManagers, AppSessionUiState, AppView, DomainCardCatalogEntry } from '../../../src/app/types.ts';
import { FakeDomElement, findFakeElement, findFakeElements, installFakeDocument } from '../../support/fakeDom.ts';

const VIEW: AppView = { id: 'domain-cards', label: 'Cards', title: 'Domain Cards', description: 'Cards.' };
const available: DomainCardCatalogEntry[] = [
  { id: 'owned', title: 'Owned Card', domainId: 'grace', domainName: 'Grace', level: 1, cardKind: 'ability', recallCost: 1, text: 'Owned text.', contentBlocks: [], isOwned: true, location: 'loadout', canAcquire: true },
  { id: 'new', title: 'New Card', domainId: 'grace', domainName: 'Grace', level: 2, cardKind: 'spell', text: 'New text.', isOwned: false, location: null, canAcquire: true },
  { id: 'blocked', title: 'Blocked Card', domainName: 'Codex', cardKind: 'grimoire', text: 'Blocked.', isOwned: false, location: null, canAcquire: false, acquisitionBlockedReason: 'No selections.' },
];

function session(section: 'available' | 'loadout' | 'vault'): AppSessionUiState['domainCards'] {
  return { section, filters: { available: {}, loadout: {}, vault: {} }, sort: {}, selectedCardIds: {}, scrollTops: {} } as never;
}

function harness(calls: string[], active = true, domains = true): AppManagers {
  const owned = ['owned', 'vault'];
  const vaultCard = { ...available[0]!, id: 'vault', title: 'Vault Card', location: 'vault' as const };
  const byId = new Map([...available, vaultCard].map((entry) => [entry.id, entry]));
  return {
    packManager: { getSnapshot: () => ({ activePack: active ? { name: 'Core' } : null }) },
    characterManager: { hasPrimaryClassSelected: () => true },
    domainCardsManager: {
      getCardState: () => ({ owned: [...owned], loadout: ['owned'], vault: ['vault'] }),
      getOwnershipReadModel: () => ({ ownedDomainCardIds: [...owned], ownedSubclassCardIds: [] }),
      getLoadoutState: () => ({ limit: 3, occupiedCount: 1, countedCardIds: ['owned'], exemptCardIds: [] }),
      getAccessibleDomains: () => domains ? [{ id: 'grace', name: 'Grace', classId: 'bard', className: 'Bard' }, { id: 'codex', name: 'Codex', classId: 'wizard', className: 'Wizard' }] : [],
      getSelectionsRemaining: () => 1,
      getAvailableCardCatalog: () => available,
      getLoadoutCards: () => [available[0]], getVaultCards: () => [vaultCard],
      getSelectedCardDetails: (id?: string) => id ? byId.get(id) ?? null : null,
      acquireCard: (id: string) => { calls.push(`acquire:${id}`); if (!owned.includes(id)) owned.push(id); return { owned: [...owned], loadout: ['owned'], vault: ['vault'] }; },
      removeCardAcquisition: (id: string) => { calls.push(`remove:${id}`); const index = owned.indexOf(id); if (index >= 0) owned.splice(index, 1); return { owned: [...owned], loadout: [], vault: ['vault'] }; },
      moveCardToLoadout: (id: string) => calls.push(`loadout:${id}`), moveCardToVault: (id: string) => calls.push(`vault:${id}`),
    },
  } as unknown as AppManagers;
}

test('domain card helpers filter ownership and metadata and preserve stable owned and value sorting', () => {
  assert.deepEqual(filterDomainCardEntries('available', available, { domain: 'Grace', level: 'L2', type: 'Spell', ownership: 'unowned' }).map((entry) => entry.id), ['new']);
  assert.deepEqual(filterDomainCardEntries('available', available, { ownership: 'owned' }).map((entry) => entry.id), ['owned']);
  assert.deepEqual(filterDomainCardEntries('available', available, { domain: 'Missing' }), []);
  assert.deepEqual(sortDomainCardEntries(available, undefined), available);
  assert.deepEqual(sortDomainCardEntries(available, { key: 'isOwned', direction: 'asc' }).map((entry) => entry.id), ['owned', 'new', 'blocked']);
  assert.equal(sortDomainCardEntries(available, { key: 'level', direction: 'desc' })[0]?.id, 'new');
  for (const key of ['title', 'domainName', 'cardKind'] as const) assert.equal(sortDomainCardEntries(available, { key, direction: 'asc' }).length, 3);
});

test('domain card available view routes filters, sorts, selection, scrolling, acquisition, and section state', () => {
  const { restore } = installFakeDocument(); const calls: string[] = []; const state = session('available');
  try {
    const root = createDomainCardsMessage(VIEW, harness(calls), state,
      (section) => calls.push(`section:${section}`), (section) => calls.push(`filter:${section}`), (section) => calls.push(`sort:${section}`), (section, id) => calls.push(`select:${section}:${id}`), () => calls.push('action')) as unknown as FakeDomElement;
    assert.match(root.textContent, /Class: Bard.*Wizard.*Domains: Grace.*Codex.*Selections Remaining: 1/s);
    findFakeElement(root, (entry) => entry.textContent === 'Vault' && entry.tagName === 'button')?.click();
    for (const select of findFakeElements(root, (entry) => entry.tagName === 'select')) { select.value = ''; select.dispatchEvent('change'); }
    findFakeElement(root, (entry) => entry.className.includes('equipment-sort-button'))?.click();
    const row = findFakeElement(root, (entry) => entry.dataset.entryId === 'new')!; row.click(); row.dispatchEvent('keydown', { key: 'Enter', preventDefault: () => undefined });
    const wrap = findFakeElement(root, (entry) => entry.className.includes('domain-cards-table-wrap'))!; wrap.scrollTop = 9; wrap.dispatchEvent('scroll');
    const acquire = findFakeElement(root, (entry) => entry.dataset.cardId === 'new')!; acquire.dispatchEvent('click', { stopPropagation: () => undefined }); acquire.checked = true; acquire.dispatchEvent('change');
    const remove = findFakeElement(root, (entry) => entry.dataset.cardId === 'owned')!; remove.checked = false; remove.dispatchEvent('change');
    assert.ok(calls.includes('acquire:new')); assert.ok(calls.includes('remove:owned')); assert.equal(state.scrollTops?.available, 9);
  } finally { restore(); }
});

test('domain card loadout and vault actions remain owner commands and empty states explain missing prerequisites', () => {
  const { restore } = installFakeDocument(); const calls: string[] = [];
  try {
    const loadout = createDomainCardsMessage(VIEW, harness(calls), session('loadout'), () => undefined, () => undefined, () => undefined, () => undefined, () => calls.push('action')) as unknown as FakeDomElement;
    findFakeElement(loadout, (entry) => entry.textContent === 'To Vault')?.click();
    const vault = createDomainCardsMessage(VIEW, harness(calls), session('vault'), () => undefined, () => undefined, () => undefined, () => undefined, () => calls.push('action')) as unknown as FakeDomElement;
    findFakeElement(vault, (entry) => entry.textContent === 'To Loadout')?.click();
    assert.deepEqual(calls.slice(0, 4), ['vault:owned', 'action', 'loadout:vault', 'action']);
    assert.match((createDomainCardsMessage(VIEW, harness([], false), session('available'), () => undefined, () => undefined, () => undefined, () => undefined, () => undefined) as unknown as FakeDomElement).textContent, /Import a pack/);
    assert.match((createDomainCardsMessage(VIEW, harness([], true, false), session('available'), () => undefined, () => undefined, () => undefined, () => undefined, () => undefined) as unknown as FakeDomElement).textContent, /No accessible domains/);
  } finally { restore(); }
});

test('rejected card acquisition restores the owner checkbox and reports the reason without changing selection', () => {
  const { restore } = installFakeDocument();
  try {
    const calls: string[] = [], state = session('available');
    state.selectedCardIds.available = 'owned';
    const managers = harness(calls);
    managers.domainCardsManager.acquireCard = (id: string) => {
      calls.push(`rejected:${id}`);
      return managers.domainCardsManager.getCardState();
    };
    let changed = 0;
    const root = createDomainCardsMessage(VIEW, managers, state, () => undefined, () => undefined, () => undefined,
      () => undefined, () => { changed += 1; }) as unknown as FakeDomElement;
    const checkbox = findFakeElement(root, entry => entry.dataset.cardId === 'blocked')!;
    assert.equal(checkbox.disabled, true);
    checkbox.checked = true;
    checkbox.dispatchEvent('change');
    assert.equal(checkbox.checked, false);
    assert.equal(checkbox.disabled, true);
    assert.match(checkbox.parentElement?.textContent ?? '', /No selections\./);
    assert.equal(state.selectedCardIds.available, 'owned');
    assert.equal(changed, 0);
    assert.deepEqual(calls, ['rejected:blocked']);
  } finally { restore(); }
});
