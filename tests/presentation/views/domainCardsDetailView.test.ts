import {
  assert,
  createAppManagers,
  createRuntimePackFile,
  FakeDomElement,
  findFakeElement,
  installFakeDocument,
  installWindow,
  test,
} from '../../support/testSupport.ts';
import { createDomainCardsMessage } from '../../../src/app/views/domainCardsView.ts';

test('Domains Cards selected detail keeps build context outside the shared card renderer', async () => {
  const { restore: restoreWindow } = installWindow();
  const { restore: restoreDocument } = installFakeDocument();

  try {
    const managers = createAppManagers();
    await managers.packManager.loadPackFromFile(createRuntimePackFile());
    managers.settingsManager.createNewCharacter('Domain Test');
    managers.classManager.setPrimaryClass('guardian');

    const element = createDomainCardsMessage(
      {
        id: 'domains-cards',
        label: 'Domains / Cards',
        title: 'Domains / Cards',
        description: 'Review domain cards.',
      },
      managers,
      {
        section: 'available',
        selectedCardIds: {},
        filters: {},
        sort: {},
      },
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
      () => undefined,
    ) as unknown as FakeDomElement;
    const sharedDetail = findFakeElement(element, (entry) => entry.className.split(/\s+/).includes('card-detail'));
    const selectedCardLabel = findFakeElement(element, (entry) => entry.textContent === 'Selected card');

    assert.ok(sharedDetail);
    assert.ok(selectedCardLabel);
    assert.equal(findFakeElement(sharedDetail, (entry) => entry.textContent === 'Selected card'), null);
    assert.equal(selectedCardLabel.parentElement, sharedDetail.parentElement);
  } finally {
    restoreDocument();
    restoreWindow();
  }
});
