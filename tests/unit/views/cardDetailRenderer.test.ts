import {
  assert,
  FakeDomElement,
  findFakeElement,
  installFakeDocument,
  test,
} from '../../support/testSupport.ts';
import { buildCardDetailModel } from '../../../src/app/views/detailManagers.ts';
import {
  createCardDetail,
  createCardDetailSurface,
} from '../../../src/app/views/cardDetailRenderer.ts';
import type { DomainCardCatalogEntry } from '../../../src/app/types.ts';

function createCardEntry(overrides: Partial<DomainCardCatalogEntry> = {}): DomainCardCatalogEntry {
  return {
    id: 'domain-valor-hold-fast',
    title: 'Hold Fast',
    domainName: 'Valor',
    level: 2,
    cardKind: 'ability',
    recallCost: 1,
    text: 'Fallback card text.',
    contentBlocks: [
      { kind: 'text', text: 'Opening text.' },
      {
        kind: 'options',
        leadIn: 'Choose one:',
        items: [
          { name: 'First', text: 'First option.' },
          { name: 'Second', text: 'Second option.' },
        ],
      },
      { kind: 'text', text: 'Closing text.' },
    ],
    isOwned: true,
    location: 'loadout',
    canAcquire: false,
    ...overrides,
  };
}

test('shared card detail manager preserves canonical card facts and authored content ordering', () => {
  const entry = createCardEntry();
  const model = buildCardDetailModel(entry);

  assert.deepEqual(model, {
    title: 'Hold Fast',
    level: 2,
    domainName: 'Valor',
    cardKind: 'ability',
    recallCost: 1,
    text: 'Fallback card text.',
    contentBlocks: entry.contentBlocks,
  });
  assert.equal(Object.hasOwn(model, 'isOwned'), false);
  assert.equal(Object.hasOwn(model, 'location'), false);
  assert.equal(Object.hasOwn(model, 'canAcquire'), false);
});

test('shared card detail renderer preserves structured option order and fallback card text', () => {
  const { restore } = installFakeDocument();

  try {
    const structured = createCardDetail(buildCardDetailModel(createCardEntry())) as unknown as FakeDomElement;
    const structuredText = structured.textContent;
    assert.match(structuredText, /Hold Fast/);
    assert.match(structuredText, /Level 2 Valor Ability/);
    assert.match(structuredText, /Recall Cost: 1/);
    const orderedText = [
      'Opening text.',
      'Choose one:',
      'First:',
      'First option.',
      'Second:',
      'Second option.',
      'Closing text.',
    ];

    for (let index = 1; index < orderedText.length; index += 1) {
      assert.ok(structuredText.indexOf(orderedText[index - 1]!) < structuredText.indexOf(orderedText[index]!));
    }
    assert.doesNotMatch(structuredText, /Fallback card text/);
    assert.equal(findFakeElement(structured, (entry) => entry.tagName === 'button'), null);

    const fallback = createCardDetail(buildCardDetailModel(createCardEntry({
      contentBlocks: undefined,
      text: 'First fallback paragraph.\n\nSecond fallback paragraph.',
    }))) as unknown as FakeDomElement;
    assert.match(fallback.textContent, /First fallback paragraph\./);
    assert.match(fallback.textContent, /Second fallback paragraph\./);
    assert.ok(fallback.textContent.indexOf('First fallback') < fallback.textContent.indexOf('Second fallback'));
  } finally {
    restore();
  }
});

test('shared card detail surface provides the reusable card frame around detail content', () => {
  const { restore } = installFakeDocument();

  try {
    const detail = createCardDetail(buildCardDetailModel(createCardEntry()));
    const context = document.createElement('p');
    context.textContent = 'Context';
    const surface = createCardDetailSurface(detail, context) as unknown as FakeDomElement;

    assert.ok(surface.className.split(/\s+/).includes('domain-cards-detail-section'));
    assert.equal(surface.children.length, 2);
    assert.equal(surface.children[1], detail);
  } finally {
    restore();
  }
});

test('shared card detail renderer covers unnamed list options and absent metadata fallbacks', () => {
  const { restore } = installFakeDocument();
  try {
    const detail = createCardDetail({
      title: 'Untitled Rule', level: null, domainName: '', cardKind: '', recallCost: null,
      text: '   ', contentBlocks: [{ kind: 'options', items: [{ text: 'First' }, { text: 'Second' }] }],
    }) as unknown as FakeDomElement;
    assert.match(detail.textContent, /Recall Cost: -/);
    assert.match(detail.textContent, /FirstSecond/);
    assert.ok(findFakeElement(detail, (entry) => entry.tagName === 'ul'));

    const unnamedMixed = createCardDetail({
      title: 'Mixed', level: 1, domainName: 'Grace', cardKind: 'ability', recallCost: 0,
      text: '', contentBlocks: [{ kind: 'options', items: [{ name: 'Named', text: 'One' }, { text: 'Two' }] }],
    }) as unknown as FakeDomElement;
    assert.match(unnamedMixed.textContent, /Named: OneTwo/);
  } finally { restore(); }
});
