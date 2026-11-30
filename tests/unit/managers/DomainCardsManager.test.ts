import test from 'node:test';
import assert from 'node:assert/strict';

import { DomainCardsManager } from '../../../src/app/managers/DomainCardsManager.ts';
import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  CharacterCardsState,
  CharacterClassState,
  CharacterState,
  DerivedDataRequest,
  DerivedDataState,
  EnhancementEntry,
  ICharacterStorageManager,
  IDomainCardsManager,
  IEnhancementManager,
} from '../../../src/app/types.ts';

const EMPTY_CARDS: CharacterCardsState = {
  owned: [],
  loadout: [],
  vault: [],
};

const PACK = {
  domains: [
    { id: 'blade', name: 'Blade' },
    { id: 'valor', name: 'Valor' },
    { id: 'codex', name: 'Codex' },
  ],
  classes: [
    { id: 'guardian', name: 'Guardian', domainIds: ['blade', 'valor'] },
    { id: 'wizard', name: 'Wizard', domainIds: ['codex'] },
  ],
  subclasses: [
    {
      id: 'stalwart',
      classId: 'guardian',
      foundationCardId: 'stalwart-foundation',
      upgradeCardIds: ['stalwart-specialization'],
    },
    {
      id: 'school-of-knowledge',
      classId: 'wizard',
      foundationCardId: 'prepared',
      upgradeCardIds: [],
    },
  ],
  cards: [
    {
      id: 'blade-one',
      name: 'Blade One',
      domainId: 'blade',
      level: 1,
      cardKind: 'ability',
      recallCost: 1,
      text: 'First blade card.',
      contentBlocks: [
        { kind: 'text', text: 'Rules.' },
        {
          kind: 'options',
          leadIn: 'Choose:',
          items: [{ name: 'One', text: 'First option.' }, { text: 'Second option.' }, null],
        },
        null,
      ],
    },
    { id: 'blade-two', name: 'Blade Two', domainId: 'blade', level: 1, cardKind: 'ability', text: 'Second.' },
    { id: 'blade-three', name: 'Blade Three', domainId: 'blade', level: 1, cardKind: 'ability', text: 'Third.' },
    { id: 'blade-four', name: 'Blade Four', domainId: 'blade', level: 1, cardKind: 'ability', text: 'Fourth.' },
    { id: 'blade-five', name: 'Blade Five', domainId: 'blade', level: 1, cardKind: 'ability', text: 'Fifth.' },
    { id: 'blade-six', name: 'Blade Six', domainId: 'blade', level: 1, cardKind: 'ability', text: 'Sixth.' },
    {
      id: 'blade-exempt',
      name: 'Blade Exempt',
      domainId: 'blade',
      level: 1,
      cardKind: 'ability',
      text: 'Exempt.',
      loadoutRules: {
        countsAgainstLimit: false,
        moveToVaultOnUse: true,
        caresAboutLoadoutComposition: false,
      },
    },
    { id: 'valor-one', name: 'Valor One', domainId: 'valor', level: 1, cardKind: 'ability', text: 'Valor.' },
    { id: 'codex-one', name: 'Codex One', domainId: 'codex', level: 1, cardKind: 'spell', text: 'Codex.' },
    { id: 'too-high', name: 'Too High', domainId: 'blade', level: 2, cardKind: 'ability', text: 'Later.' },
    {
      id: 'stalwart-foundation',
      name: 'Unwavering',
      cardType: 'subclass',
      subclassId: 'stalwart',
      text: 'Foundation.',
      enhancements: [{
        id: 'unwavering-thresholds', name: 'Unwavering', sourceText: 'Increase thresholds.',
        duration: { kind: 'persistent' }, profile: { scope: 'primary' },
        effects: [{
          type: 'modifier', target: 'combat.major_damage_threshold', operation: 'add',
          amount: { kind: 'fixed', value: 2 },
        }],
      }],
    },
    {
      id: 'stalwart-specialization',
      name: 'Specialization',
      cardType: 'subclass',
      subclassId: 'stalwart',
      text: 'Upgrade.',
    },
    {
      id: 'prepared',
      name: 'Prepared',
      cardType: 'subclass',
      subclassId: 'school-of-knowledge',
      text: 'Take an additional domain card.',
      enhancements: [{
        id: 'prepared-domain-card-selection',
        effects: [{ type: 'allowance', capability: 'domain_card_selection', count: 1 }],
      }],
    },
  ],
};

function cardRequest(overrides: Partial<DerivedDataRequest> = {}): DerivedDataRequest {
  return {
    id: 'request:level-2-card',
    sourceKind: 'leveling',
    sourceId: 'level:2:domain-card:1',
    profileId: 'primary',
    appliedAtLevel: 2,
    requestKind: 'domain-card',
    status: 'pending',
    targetDomain: 'cards',
    resolution: null,
    ...overrides,
  };
}

class FakeCharacterStorage {
  cards = structuredClone(EMPTY_CARDS);
  classState: CharacterClassState = {
    primary: { slot: 'primary', source: 'base', classId: 'guardian' },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };
  advancement = {
    level: 1,
    tierStates: {
      2: { tier: 2, unlocked: false, optionStates: {} },
      3: { tier: 3, unlocked: false, optionStates: {} },
      4: { tier: 4, unlocked: false, optionStates: {} },
    },
    companionTraining: { selections: [] },
    history: [],
    multiclass: { availableSlots: 0, claimedSlots: 0, claims: [] },
  };
  replaceCount = 0;

  getCardState(): CharacterCardsState { return structuredClone(this.cards); }
  getClassState(): CharacterClassState { return structuredClone(this.classState); }
  getAdvancementState() { return structuredClone(this.advancement); }
  replaceCardState(cards: CharacterCardsState): CharacterState {
    this.replaceCount += 1;
    this.cards = structuredClone(cards);
    return this.getSnapshot();
  }
  getSnapshot(): CharacterState {
    return { document: { build: { cards: structuredClone(this.cards) } } } as unknown as CharacterState;
  }
}

class FakeEnhancementManager {
  requests: DerivedDataRequest[] = [];
  contributions: EnhancementEntry[] = [];
  addCalls: DerivedDataRequest[] = [];
  removeCalls: string[] = [];
  materializations: Array<{ records: unknown[]; source: Record<string, unknown> }> = [];
  reconciliations: Array<{ sourceKind: string; sourceId: string; contributions: EnhancementEntry[] }> = [];
  failNextReconcile = false;

  getSnapshot(): DerivedDataState {
    return structuredClone({ requests: this.requests, contributions: this.contributions });
  }
  getPendingRequests(): DerivedDataRequest[] {
    return structuredClone(this.requests.filter((entry) => entry.status === 'pending'));
  }
  getContribution(id: string): EnhancementEntry | null {
    return structuredClone(this.contributions.find((entry) => entry.id === id) ?? null);
  }
  inspectEnhancementTemplateRecords(records: unknown) {
    const normalized = Array.isArray(records) ? structuredClone(records) as Array<{
      id: string;
      duration: { kind: string };
      effects: Array<Record<string, unknown>>;
    }> : [];
    return {
      records: normalized,
      scalarRecords: [],
      resourceChanges: [],
      allowances: normalized.flatMap((record) => record.effects
        .filter((effect) => effect.type === 'allowance')
        .map((effect) => ({ templateId: record.id, duration: record.duration, effect }))),
      capabilities: [],
      playerManagedRules: [],
    };
  }
  addRequest(request: DerivedDataRequest): DerivedDataState {
    this.addCalls.push(structuredClone(request));
    this.requests = [...this.requests.filter((entry) => entry.id !== request.id), structuredClone(request)];
    return this.getSnapshot();
  }
  removeRequest(id: string): DerivedDataState {
    this.removeCalls.push(id);
    this.requests = this.requests.filter((entry) => entry.id !== id);
    return this.getSnapshot();
  }
  createContributionsFromEnhancementRecords(records: unknown[], source: Record<string, unknown>): EnhancementEntry[] {
    this.materializations.push({ records: structuredClone(records), source: structuredClone(source) });
    return records.flatMap((record, recordIndex) => {
      const value = record as { id: string; effects: Array<Record<string, unknown>> };
      return value.effects.map((effect, effectIndex) => ({
        id: `${source.sourceKind}:${source.sourceId}:${value.id}:${effectIndex}`,
        sourceKind: String(source.sourceKind), sourceId: String(source.sourceId),
        profileId: String(source.profileId), target: effect.target as EnhancementEntry['target'],
        operation: effect.operation as EnhancementEntry['operation'],
        amount: effect.amount as EnhancementEntry['amount'], duration: 'until_removed',
        featureId: source.featureId as string, templateId: value.id,
      }));
    });
  }
  reconcileSourceContributions(request: { sourceKind: string; sourceId: string; contributions: EnhancementEntry[] }): DerivedDataState {
    if (this.failNextReconcile) {
      this.failNextReconcile = false;
      throw new Error('Reconciliation failed.');
    }
    this.reconciliations.push(structuredClone(request));
    this.contributions = [
      ...this.contributions.filter((entry) => entry.sourceKind !== request.sourceKind || entry.sourceId !== request.sourceId),
      ...structuredClone(request.contributions),
    ];
    return this.getSnapshot();
  }
}

class FakeEventBus {
  readonly handlers = new Map<keyof AppEvents, AppEventHandler<AppEvents[keyof AppEvents]>[]>();
  on<Key extends keyof AppEvents>(type: Key, handler: AppEventHandler<AppEvents[Key]>): void {
    const handlers = this.handlers.get(type) ?? [];
    handlers.push(handler as AppEventHandler<AppEvents[keyof AppEvents]>);
    this.handlers.set(type, handlers);
  }
  off(): void {}
  publishPackChanged(): void {}
  publishCharacterChanged(): void {}
  publishDerivedDataRequestsChanged(): void {}
  publishDerivedDataContributionsChanged(): void {}
  publishDerivedScalarValuesChanged(): void {}
  publishLevelingSelectionChanged(): void {}
  emit(type: keyof AppEvents): void {
    for (const handler of this.handlers.get(type) ?? []) handler({} as never);
  }
}

function createHarness(options: {
  pack?: Record<string, unknown> | null;
  events?: boolean;
} = {}) {
  const character = new FakeCharacterStorage();
  const enhancements = new FakeEnhancementManager();
  const eventBus = new FakeEventBus();
  let pack = options.pack === undefined ? PACK : options.pack;
  const manager: IDomainCardsManager = new DomainCardsManager({
    characterManager: character as unknown as ICharacterStorageManager,
    enhancementManager: enhancements as unknown as IEnhancementManager,
    resolveActivePackData: () => pack,
    eventBus: options.events ? eventBus as unknown as AppEventBus : undefined,
  });
  return {
    manager,
    character,
    enhancements,
    eventBus,
    setPack: (value: Record<string, unknown> | null) => { pack = value; },
  };
}

test('public catalog reads expose pack rules, eligibility, details, and defensive copies', () => {
  const { manager } = createHarness();

  assert.deepEqual(manager.getAccessibleDomains().map((entry) => entry.id), ['blade', 'valor']);
  const catalog = manager.getAvailableCardCatalog();
  assert.equal(catalog.find((entry) => entry.id === 'blade-one')?.canAcquire, true);
  assert.equal(catalog.find((entry) => entry.id === 'too-high')?.acquisitionBlockedReason, 'Requires level 2.');
  assert.deepEqual(manager.getSelectedCardDetails('blade-one')?.contentBlocks, [
    { kind: 'text', text: 'Rules.' },
    {
      kind: 'options',
      leadIn: 'Choose:',
      items: [{ name: 'One', text: 'First option.' }, { text: 'Second option.' }],
    },
  ]);
  assert.equal(manager.getSelectedCardDetails('missing'), null);
  assert.equal(manager.getSelectedCardDetails('  '), null);
  assert.deepEqual(manager.getDefaultEffectHandling(), {
    authoredTextVisible: true,
    autoApplyDerivedEffects: false,
    autoApplyEffects: false,
  });
  catalog[0].title = 'mutated';
  assert.notEqual(manager.getAvailableCardCatalog()[0].title, 'mutated');
});

test('starting entitlement acquires two primary-domain cards and exposes canonical ownership reads', () => {
  const { manager, character } = createHarness();

  assert.equal(manager.getStartingCardSelectionLimit(), 2);
  assert.equal(manager.getSelectionsRemaining(), 2);
  assert.equal(manager.isStartingCardFlowActive(), true);
  manager.acquireCard('blade-one');
  manager.acquireCard('valor-one');

  assert.deepEqual(manager.getStartingCardSelections(), ['blade-one', 'valor-one']);
  assert.equal(manager.getSelectionsRemaining(), 0);
  assert.equal(manager.isStartingCardFlowActive(), false);
  assert.deepEqual(manager.getOwnershipReadModel(), {
    ownedDomainCardIds: ['blade-one', 'valor-one'],
    ownedSubclassCardIds: [],
  });
  assert.deepEqual(manager.acquireCard('blade-two'), character.getCardState());
  assert.deepEqual(manager.acquireCard(''), character.getCardState());
});

test('completion follows starting-card and pending-grant selection transitions', () => {
  const { manager, enhancements, eventBus } = createHarness({ events: true });
  assert.deepEqual(manager.missingRequirementIds, ['domains-cards.starting-selections']);
  manager.acquireCard('blade-one');
  manager.acquireCard('valor-one');
  assert.deepEqual(manager.missingRequirementIds, []);
  assert.equal(manager.hasMissingInformation, false);

  enhancements.requests = [cardRequest()];
  eventBus.emit('derived-data:requests-changed');
  assert.deepEqual(manager.missingRequirementIds, ['domains-cards.pending-grants']);
  manager.acquireCard('blade-two');
  assert.deepEqual(manager.missingRequirementIds, []);

  enhancements.requests = [cardRequest()];
  eventBus.emit('derived-data:requests-changed');
  assert.deepEqual(manager.missingRequirementIds, ['domains-cards.pending-grants']);
  assert.equal(manager.hasMissingInformation, true);
});

test('loadout and vault commands enforce ownership, membership, and the five-card cap', () => {
  const { manager, character } = createHarness();
  character.cards = {
    owned: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five', 'blade-six'],
    loadout: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five'],
    vault: ['blade-six'],
  };

  assert.deepEqual(manager.getLoadoutState(), {
    limit: 5,
    occupiedCount: 5,
    countedCardIds: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five'],
    exemptCardIds: [],
  });
  assert.deepEqual(manager.moveCardToLoadout('blade-six'), character.getCardState());
  manager.moveCardToVault('blade-one');
  assert.deepEqual(manager.getVaultCards().map((entry) => entry.id), ['blade-one', 'blade-six']);
  manager.moveCardToLoadout('blade-six');
  assert.deepEqual(manager.getLoadoutCards().map((entry) => entry.id), [
    'blade-five', 'blade-four', 'blade-six', 'blade-three', 'blade-two',
  ]);
  assert.deepEqual(manager.moveCardToVault('missing'), character.getCardState());
  assert.deepEqual(manager.moveCardToLoadout(''), character.getCardState());
});

test('loadout rules support exempt cards and missing-pack owned ids without parallel calculations', () => {
  const { manager, character } = createHarness();
  character.cards = {
    owned: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five', 'blade-exempt', 'missing-card'],
    loadout: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five', 'blade-exempt', 'missing-card'],
    vault: [],
  };

  assert.deepEqual(manager.getLoadoutState(), {
    limit: 5,
    occupiedCount: 6,
    countedCardIds: ['blade-one', 'blade-two', 'blade-three', 'blade-four', 'blade-five', 'missing-card'],
    exemptCardIds: ['blade-exempt'],
  });
  assert.equal(manager.getSelectedCardDetails('missing-card')?.title, 'Missing Card');
});

test('request-backed acquisition resolves and removal restores the exact request record', () => {
  const { manager, character, enhancements } = createHarness();
  character.advancement.level = 2;
  character.cards = {
    owned: ['blade-one', 'valor-one'],
    loadout: ['blade-one', 'valor-one'],
    vault: [],
    startingCardIds: ['blade-one', 'valor-one'],
  };
  const pending = cardRequest({
    prompt: 'Choose one.',
    optionId: 'domain-card',
    boxId: 'box-1',
  });
  enhancements.requests = [pending];

  manager.acquireCard('blade-two');

  assert.deepEqual(enhancements.addCalls.at(-1), {
    ...pending,
    status: 'resolved',
    resolution: { cardId: 'blade-two' },
  });
  assert.equal(enhancements.removeCalls.length, 0);
  assert.equal(manager.getSelectionsRemaining(), 0);
  assert.deepEqual(character.cards.ownedCardRecords, [{
    cardId: 'blade-two',
    sourceKind: pending.sourceKind,
    sourceId: pending.sourceId,
    requestId: pending.id,
    appliedAtLevel: 2,
  }]);

  manager.removeCardAcquisition('blade-two');
  assert.deepEqual(enhancements.addCalls.at(-1), {
    ...pending,
    status: 'pending',
    resolution: null,
  });
  assert.equal(manager.getSelectionsRemaining(), 1);
  assert.deepEqual(manager.removeCardAcquisition('missing'), character.getCardState());
});

test('generic pack allowance effects increase card entitlement without becoming scalar keys', () => {
  const { manager, character, eventBus } = createHarness({ events: true });
  character.classState = {
    primary: {
      slot: 'primary',
      source: 'base',
      classId: 'wizard',
      subclassId: 'school-of-knowledge',
    },
    secondary: { slot: 'secondary', source: 'multiclass', enabled: false },
  };
  eventBus.emit('character:changed');

  assert.equal(manager.getStartingCardSelectionLimit(), 3);
  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, ['prepared']);
  manager.acquireCard('codex-one');
  assert.equal(manager.getSelectionsRemaining(), 2);
});

test('an additional-card allowance can select from every completed multiclass-accessible domain', () => {
  const { manager, character, enhancements, eventBus } = createHarness({ events: true });
  character.cards = {
    owned: ['blade-one', 'valor-one'],
    loadout: ['blade-one', 'valor-one'],
    vault: [],
    startingCardIds: ['blade-one', 'valor-one'],
  };
  character.classState.secondary = {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    classId: 'wizard',
    subclassId: 'school-of-knowledge',
    contributionId: 'multiclass-marker',
  };
  enhancements.contributions = [{
    id: 'multiclass-marker',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: 'primary',
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  }];
  eventBus.emit('character:changed');

  assert.equal(manager.getAvailableCardCatalog().find((entry) => entry.id === 'codex-one')?.canAcquire, true);
  manager.acquireCard('codex-one');
  assert.equal(manager.getSelectionsRemaining(), 0);
  assert.deepEqual(manager.getStartingCardSelections(), ['blade-one', 'valor-one', 'codex-one']);
});

test('primary and completed multiclass subclass foundations remain source-linked and out of loadout', () => {
  const { manager, character, enhancements, eventBus } = createHarness({ events: true });
  character.classState.primary.subclassId = 'stalwart';
  character.classState.secondary = {
    slot: 'secondary',
    source: 'multiclass',
    enabled: true,
    classId: 'wizard',
    subclassId: 'school-of-knowledge',
    contributionId: 'multiclass-marker',
  };
  enhancements.contributions = [{
    id: 'multiclass-marker',
    sourceKind: 'advancement',
    sourceId: 'tier-3:multiclass',
    profileId: 'primary',
    kind: 'multiclass-slot',
    value: 1,
    duration: 'until_removed',
  }];
  eventBus.emit('character:changed');

  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, ['stalwart-foundation', 'prepared']);
  assert.deepEqual(manager.getActiveSubclassCardDetails().map((entry) => entry.subclassSource), ['primary', 'multiclass']);
  assert.deepEqual(manager.getLoadoutCards(), []);

  enhancements.contributions = [];
  eventBus.emit('derived-data:contributions-changed');
  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, ['stalwart-foundation']);
  assert.deepEqual(manager.getAccessibleDomains().map((entry) => entry.id), ['blade', 'valor']);
});

test('owned passive subclass-card templates reconcile through the enhancement owner with exact card provenance', () => {
  const { manager, character, enhancements, eventBus } = createHarness({ events: true });
  character.classState.primary.subclassId = 'stalwart';
  eventBus.emit('character:changed');

  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, ['stalwart-foundation']);
  assert.equal(enhancements.materializations.at(-1)?.source.sourceKind, 'subclass-card');
  assert.equal(enhancements.materializations.at(-1)?.source.sourceId, 'stalwart-foundation');
  assert.equal(enhancements.materializations.at(-1)?.source.featureId, 'stalwart-foundation');
  assert.equal(enhancements.contributions.some((entry) => entry.templateId === 'unwavering-thresholds'), true);

  character.classState.primary.subclassId = undefined;
  eventBus.emit('character:changed');
  assert.equal(enhancements.contributions.some((entry) => entry.sourceKind === 'subclass-card'), false);
});

test('subclass-card reconciliation failure restores the prior owned-card state without a partial ledger batch', () => {
  const { character, enhancements, eventBus } = createHarness({ events: true });
  character.classState.primary.subclassId = 'stalwart';
  enhancements.failNextReconcile = true;

  assert.throws(() => eventBus.emit('character:changed'), /Reconciliation failed/u);
  assert.deepEqual(character.cards, EMPTY_CARDS);
  assert.equal(enhancements.contributions.some((entry) => entry.sourceKind === 'subclass-card'), false);
});

test('selected subclass-upgrade requests grant ordered cards and synchronize legal workflow state', () => {
  const { manager, character, enhancements, eventBus } = createHarness({ events: true });
  character.classState.primary.subclassId = 'stalwart';
  character.advancement.tierStates[2] = {
    tier: 2,
    unlocked: true,
    optionStates: {
      'subclass-upgrade': {
        optionId: 'subclass-upgrade',
        selectedBoxIds: ['upgrade-box'],
      },
    },
  };
  const upgrade = cardRequest({
    id: 'request:upgrade-box',
    sourceKind: 'advancement',
    sourceId: 'tier-2:subclass-upgrade',
    requestKind: 'subclass-upgrade',
    targetDomain: 'subclass',
    tier: 2,
    optionId: 'subclass-upgrade',
    boxId: 'upgrade-box',
  });
  enhancements.requests = [upgrade];
  eventBus.emit('derived-data:requests-changed');

  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, [
    'stalwart-foundation',
    'stalwart-specialization',
  ]);
  assert.deepEqual(enhancements.addCalls.at(-1), {
    ...upgrade,
    status: 'resolved',
    resolution: { cardId: 'stalwart-specialization' },
  });

  character.advancement.tierStates[2].optionStates['subclass-upgrade'].selectedBoxIds = [];
  eventBus.emit('leveling:selection-changed');
  assert.deepEqual(manager.getOwnershipReadModel().ownedSubclassCardIds, ['stalwart-foundation']);
});

test('pack changes invalidate materialized catalog data and missing-pack reads stay neutral', () => {
  const { manager, setPack, eventBus } = createHarness({ events: true });
  assert.equal(manager.getSelectedCardDetails('blade-one')?.title, 'Blade One');
  setPack({
    ...PACK,
    cards: PACK.cards.map((entry) => entry.id === 'blade-one' ? { ...entry, name: 'Renamed' } : entry),
  });
  eventBus.emit('pack:changed');
  assert.equal(manager.getSelectedCardDetails('blade-one')?.title, 'Renamed');

  setPack(null);
  eventBus.emit('pack:changed');
  assert.deepEqual(manager.getAvailableCardCatalog(), []);
  assert.deepEqual(manager.getAccessibleDomains(), []);
});

test('normalization removes duplicate, over-capacity, subclass-placement, and rolled-back records', () => {
  const { manager, character, eventBus } = createHarness({ events: true });
  character.cards = {
    owned: ['blade-one', 'blade-one', 'too-old', 'stalwart-foundation'],
    loadout: ['blade-one', 'blade-one', 'stalwart-foundation'],
    vault: ['blade-one', 'too-old'],
    startingCardIds: ['blade-one', 'missing'],
    ownedCardRecords: [{
      cardId: 'too-old',
      sourceKind: 'leveling',
      sourceId: 'level:2:domain-card:1',
      requestId: 'request:old',
      appliedAtLevel: 2,
    }],
  };
  character.classState.primary.subclassId = 'stalwart';
  character.advancement.level = 1;

  eventBus.emit('character:changed');

  assert.deepEqual(manager.getCardState(), {
    owned: ['blade-one', 'stalwart-foundation'],
    loadout: ['blade-one'],
    vault: [],
    startingCardIds: ['blade-one'],
    ownedCardRecords: [{
      cardId: 'stalwart-foundation',
      sourceKind: 'class',
      sourceId: 'primary-subclass:stalwart:foundation',
    }],
  });
});

test('malformed optional pack records fail closed while preserving neutral public reads', () => {
  const { manager, character } = createHarness({
    pack: {
      domains: [null, { id: 'mystery' }],
      classes: [null, { id: 'guardian', domainIds: ['mystery', 'mystery'] }],
      subclasses: [],
      cards: [
        null,
        { id: 'missing-name', domainId: 'mystery', text: 'No title.' },
        { id: 'mystery-card', name: 'Mystery Card', domainId: 'mystery', text: 'Known.' },
      ],
    },
  });
  character.classState.primary.subclassId = undefined;

  assert.deepEqual(manager.getAccessibleDomains(), [{
    id: 'mystery',
    name: 'Mystery',
    classId: 'guardian',
    className: 'Guardian',
  }]);
  assert.deepEqual(manager.getAvailableCardCatalog().map((entry) => entry.id), ['mystery-card']);
  assert.deepEqual(manager.getActiveSubclassCardDetails(), []);
});

function domainActionCard(id: string) {
  return {
    id, cardType: 'domain', runtimeActions: [{
      id: 'focus', activationLabel: 'Focus', sourceText: 'Complete source rule.',
      effectExpiration: { kind: 'scene' }, selectionCount: 1,
      options: [{ id: 'one', label: 'One', sourceText: 'Option rule.', enhancements: [] }],
    }],
  };
}

test('domain action sources require actual ownership and active loadout without mutating state', () => {
  const active = domainActionCard('active');
  const { manager, character } = createHarness({ pack: {
    cards: [active, domainActionCard('vaulted'), domainActionCard('unowned'),
      { ...domainActionCard('subclass'), cardType: 'subclass' }],
  } });
  character.cards = { owned: ['active', 'vaulted', 'subclass'],
    loadout: ['active', 'unowned', 'subclass', 'missing'], vault: ['vaulted'] };
  const before = structuredClone(character.cards);
  const result = manager.getActiveDomainActionSources();
  assert.deepEqual(result.map((entry) => [entry.sourceKind, entry.sourceId, entry.action.id]),
    [['domain-card', 'active', 'focus']]);
  assert.deepEqual(character.cards, before);
  assert.equal(character.replaceCount, 0);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result[0].action.options));
  assert.equal(Object.isFrozen(active), false);
});

test('domain action sources reject ambiguous actual identities and preserve per-action tolerance', () => {
  const card = domainActionCard('active');
  const { manager, character, setPack } = createHarness({ pack: { cards: [card, structuredClone(card)] } });
  character.cards = { owned: ['active'], loadout: ['active', 'active'], vault: [] };
  assert.deepEqual(manager.getActiveDomainActionSources(), []);
  setPack({ cards: [{ ...card, runtimeActions: [{}, ...card.runtimeActions] }] });
  assert.equal(manager.getActiveDomainActionSources().length, 1);
  setPack(null);
  assert.deepEqual(manager.getActiveDomainActionSources(), []);
  assert.equal(character.replaceCount, 0);
});
