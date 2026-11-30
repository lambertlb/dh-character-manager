import type {
  AppEventPublisher,
  ContributionDuration,
  IEnhancementManager,
  IEquipmentManager,
  ILevelingManager,
  IClassFeatureManager,
  FavorBalanceSnapshot,
  IDiceResolutionManager,
  IRestManager,
  DiceResultReadModel,
  CharacterProfileCounterKey,
  RestCompletionInput,
  RestKind,
  RestMoveCommandResult,
  RestMoveId,
  RestMoveInput,
  RestMoveReadModel,
  RestPrepareOptionReadModel,
  RestPrepareMode,
  RestReadModel,
  RestReminderReadModel,
  ScalarEnhancementOperation,
} from '../types.ts';

import { BaseManager } from './BaseManager.ts';

interface RestManagerOptions {
  eventBus: Pick<AppEventPublisher, 'publishRestCompleted'>;
  levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  classFeatureManager: Pick<
    IClassFeatureManager,
    'getPrimaryProfilePlayState' | 'getAttachedProfileReadModels' | 'updateProfileCounter' | 'recoverAttachedProfileCounters' | 'getFavorReadModel' | 'setFavor' | 'getFavorBalanceSnapshot' | 'restoreFavorBalance'
  >;
  equipmentManager: Pick<
    IEquipmentManager,
    | 'getEquippedArmorSlotReadModel'
    | 'markEquippedArmorSlot'
    | 'unmarkEquippedArmorSlot'
    | 'repairEquippedArmorSlots'
    | 'repairAllEquippedArmorSlots'
  >;
  diceResolutionManager: IDiceResolutionManager;
  enhancementManager: Pick<IEnhancementManager, 'expireContributionsByDuration'>;
}

interface ProfileRecoveryMoveDefinition {
  move: RestMoveReadModel;
  owner: 'profile';
  counter: CharacterProfileCounterKey;
  recoveryKind: 'dice' | 'all';
}

interface ArmorRecoveryMoveDefinition {
  move: RestMoveReadModel;
  owner: 'equipment';
  recoveryKind: 'dice' | 'all';
}

type RestMoveDefinition =
  | ProfileRecoveryMoveDefinition
  | ArmorRecoveryMoveDefinition
  | {
    move: RestMoveReadModel;
    recoveryKind: 'prepare' | 'reminder' | 'tribute';
  };

const REST_OPTIONS: RestReadModel['restOptions'] = [
  {
    id: 'short',
    label: 'Short Rest',
  },
  {
    id: 'long',
    label: 'Long Rest',
  },
];

const DOWNTIME_MOVE_SLOTS: RestReadModel['downtimeMoveSlots'] = [
  {
    id: 'slot-1',
    label: 'Downtime Move 1',
    allowDuplicateMoves: true,
  },
  {
    id: 'slot-2',
    label: 'Downtime Move 2',
    allowDuplicateMoves: true,
  },
];

const PREPARE_OPTIONS: RestPrepareOptionReadModel[] = [
  {
    id: 'solo',
    label: 'Solo Prepare',
    hopeGain: 1,
  },
  {
    id: 'party',
    label: 'Party Prepare',
    hopeGain: 2,
  },
];

const GM_FEAR_REMINDER: RestReminderReadModel = {
  id: 'gm-fear',
  label: 'GM Fear',
  text: 'Remember any GM Fear consequences at the table; the app does not manage the GM Fear pool.',
};

const WORK_PROJECT_REMINDER: RestReminderReadModel = {
  id: 'work-on-a-project',
  label: 'Work on a Project',
  text: 'Advance project work with the GM; the app does not manage project countdowns.',
};

const REST_MOVE_DEFINITIONS: RestMoveDefinition[] = [
  {
    recoveryKind: 'dice',
    owner: 'profile',
    counter: 'markedHitPoints',
    move: {
      id: 'tend-to-wounds',
      label: 'Tend to Wounds',
      description: 'Clear 1d4 + Tier Hit Points.',
      restKind: 'short',
      target: 'resource.current_hit_points',
      operation: 'subtract',
      diceAmount: {
        kind: 'dice',
        count: 1,
        dieSize: 4,
      },
    },
  },
  {
    recoveryKind: 'dice',
    owner: 'profile',
    counter: 'markedStress',
    move: {
      id: 'clear-stress',
      label: 'Clear Stress',
      description: 'Clear 1d4 + Tier Stress.',
      restKind: 'short',
      target: 'resource.current_stress',
      operation: 'subtract',
      diceAmount: {
        kind: 'dice',
        count: 1,
        dieSize: 4,
      },
    },
  },
  {
    recoveryKind: 'dice',
    owner: 'equipment',
    move: {
      id: 'repair-armor',
      label: 'Repair Armor',
      description: 'Clear 1d4 + Tier Armor Slots.',
      restKind: 'short',
      target: 'resource.current_armor_slots',
      operation: 'subtract',
      diceAmount: {
        kind: 'dice',
        count: 1,
        dieSize: 4,
      },
    },
  },
  {
    recoveryKind: 'prepare',
    move: {
      id: 'prepare',
      label: 'Gain Hope',
      description: 'Gain Hope.',
      restKind: 'short',
      target: 'resource.hope',
      operation: 'add',
      prepareOptions: PREPARE_OPTIONS,
    },
  },
  {
    recoveryKind: 'all',
    owner: 'profile',
    counter: 'markedHitPoints',
    move: {
      id: 'tend-to-all-wounds',
      label: 'Tend to All Wounds',
      description: 'Clear all Hit Points.',
      restKind: 'long',
      target: 'resource.current_hit_points',
      operation: 'subtract',
    },
  },
  {
    recoveryKind: 'all',
    owner: 'profile',
    counter: 'markedStress',
    move: {
      id: 'clear-all-stress',
      label: 'Clear All Stress',
      description: 'Clear all Stress.',
      restKind: 'long',
      target: 'resource.current_stress',
      operation: 'subtract',
    },
  },
  {
    recoveryKind: 'all',
    owner: 'equipment',
    move: {
      id: 'repair-all-armor',
      label: 'Repair All Armor',
      description: 'Clear all Armor Slots.',
      restKind: 'long',
      target: 'resource.current_armor_slots',
      operation: 'subtract',
    },
  },
  {
    recoveryKind: 'prepare',
    move: {
      id: 'prepare',
      label: 'Gain Hope',
      description: 'Gain Hope.',
      restKind: 'long',
      target: 'resource.hope',
      operation: 'add',
      prepareOptions: PREPARE_OPTIONS,
    },
  },
  {
    recoveryKind: 'reminder',
    move: {
      id: 'work-on-a-project',
      label: 'Work on a Project',
      description: WORK_PROJECT_REMINDER.text,
      restKind: 'long',
      reminderOnly: true,
    },
  },
];

const TRIBUTE_MOVE_ID = 'pay-tribute' as const;

function createTributeMove(restKind: RestKind, gain: number): RestMoveReadModel {
  return {
    id: TRIBUTE_MOVE_ID,
    restKind,
    label: 'Pay Tribute to Your Patron',
    description: `Describe how you honor your patron. Gain ${gain} Favor when the rest is completed, up to your maximum.`,
  };
}

const REST_COMPLETION_DURATIONS: Record<RestKind, ContributionDuration[]> = {
  short: ['until_short_rest'],
  long: ['until_short_rest', 'until_long_rest'],
};

function cloneMove(move: RestMoveReadModel, characterTier: number): RestMoveReadModel {
  return {
    ...move,
    ...(move.diceAmount ? { diceAmount: { ...move.diceAmount } } : {}),
    ...(move.diceAmount ? { fixedModifier: characterTier } : {}),
    ...(move.prepareOptions ? { prepareOptions: move.prepareOptions.map((option) => ({ ...option })) } : {}),
  };
}

function requireDiceMoveFields(
  move: RestMoveReadModel,
): move is RestMoveReadModel & {
  target: NonNullable<RestMoveReadModel['target']>;
  operation: ScalarEnhancementOperation;
  diceAmount: NonNullable<RestMoveReadModel['diceAmount']>;
} {
  return Boolean(move.target && move.operation && move.diceAmount);
}

export class RestManager extends BaseManager implements IRestManager {
  readonly #eventBus: Pick<AppEventPublisher, 'publishRestCompleted'>;
  readonly #levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;
  readonly #classFeatureManager: Pick<
    IClassFeatureManager,
    'getPrimaryProfilePlayState' | 'getAttachedProfileReadModels' | 'updateProfileCounter' | 'recoverAttachedProfileCounters' | 'getFavorReadModel' | 'setFavor' | 'getFavorBalanceSnapshot' | 'restoreFavorBalance'
  >;
  readonly #equipmentManager: Pick<
    IEquipmentManager,
    | 'getEquippedArmorSlotReadModel'
    | 'markEquippedArmorSlot'
    | 'unmarkEquippedArmorSlot'
    | 'repairEquippedArmorSlots'
    | 'repairAllEquippedArmorSlots'
  >;
  readonly #diceResolutionManager: IDiceResolutionManager;
  readonly #enhancementManager: Pick<IEnhancementManager, 'expireContributionsByDuration'>;

  constructor({
    eventBus,
    levelingManager,
    classFeatureManager,
    equipmentManager,
    diceResolutionManager,
    enhancementManager,
  }: RestManagerOptions) {
    super();
    this.#eventBus = eventBus;
    this.#levelingManager = levelingManager;
    this.#classFeatureManager = classFeatureManager;
    this.#equipmentManager = equipmentManager;
    this.#diceResolutionManager = diceResolutionManager;
    this.#enhancementManager = enhancementManager;
  }

  getReadModel(): RestReadModel {
    const characterTier = this.#levelingManager.getCurrentTier();

    return {
      restOptions: REST_OPTIONS.map((option) => ({ ...option })),
      downtimeMoveSlots: DOWNTIME_MOVE_SLOTS.map((slot) => ({ ...slot })),
      moves: {
        short: this.#getMovesForRest('short', characterTier),
        long: this.#getMovesForRest('long', characterTier),
      },
      reminders: [{ ...GM_FEAR_REMINDER }],
      characterTier,
    };
  }

  applyRestMove(input: RestMoveInput): RestMoveCommandResult {
    const definition = this.#getMoveDefinition(input.restKind, input.moveId);

    switch (definition.recoveryKind) {
      case 'dice':
        return this.#requestDiceRecovery(definition, input.restKind);
      case 'all':
        this.#applyFullRecovery(definition);
        return this.#createAppliedResult();
      case 'prepare':
        this.#applyPrepare(input.prepareMode);
        return this.#createAppliedResult();
      case 'tribute':
        return { status: 'deferred', readModel: this.getReadModel() };
      case 'reminder':
        return {
          status: 'reminder_only',
          readModel: this.getReadModel(),
          reminder: { ...WORK_PROJECT_REMINDER },
        };
    }
  }

  completeRestDiceResult(requestId: string, result: number): RestReadModel {
    const completion = this.#diceResolutionManager.validateDiceResultCompletion(requestId, result);
    const definition = this.#getMoveDefinitionFromDiceRequest(completion.request);
    const recovery = completion.result + (completion.request.fixedModifier ?? 0);
    if (definition.owner === 'equipment') {
      const armorBefore = this.#equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots ?? 0;
      try {
        this.#equipmentManager.repairEquippedArmorSlots(recovery);
        this.#diceResolutionManager.completeDiceResultRequest(requestId, result);
      } catch (error) {
        this.#attemptArmorSlotRestore(armorBefore);
        throw error;
      }
    } else {
      const playState = this.#classFeatureManager.getPrimaryProfilePlayState();
      const nextValue = Math.max(0, playState[definition.counter] - recovery);
      const attachedBefore = this.#readAttachedCounterValues();
      try {
        this.#classFeatureManager.updateProfileCounter('primary', definition.counter, nextValue);
        if (definition.counter === 'markedStress') {
          const committed = this.#classFeatureManager.getPrimaryProfilePlayState().markedStress;
          const actualRecovery = Math.max(0, playState.markedStress - committed);
          if (actualRecovery > 0) {
          this.#classFeatureManager.recoverAttachedProfileCounters(
            'primary_downtime_stress_cleared',
            actualRecovery,
          );
          }
        }
        this.#diceResolutionManager.completeDiceResultRequest(requestId, result);
      } catch (error) {
        this.#attemptAttachedCounterRestore(attachedBefore);
        this.#attemptProfileCounterRestore('primary', definition.counter, playState[definition.counter]);
        throw error;
      }
    }

    return this.getReadModel();
  }

  completeRest(input: RestCompletionInput): RestReadModel {
    this.#requireRestKind(input.restKind);
    const tribute = this.#readTributeChange(input);
    const attachedBefore = this.#readAttachedCounterValues();
    if (input.restKind === 'long') {
      this.#classFeatureManager.recoverAttachedProfileCounters('long_rest_start');
    }
    try {
      if (tribute) this.#classFeatureManager.setFavor(tribute.after);
      this.#enhancementManager.expireContributionsByDuration(REST_COMPLETION_DURATIONS[input.restKind]);
    } catch (error) {
      this.#attemptAttachedCounterRestore(attachedBefore);
      if (tribute) {
        try { this.#classFeatureManager.restoreFavorBalance(tribute.before); }
        catch { /* Preserve the original completion failure. */ }
      }
      throw error;
    }
    this.#eventBus.publishRestCompleted({ profileId: 'primary', kind: input.restKind });

    return this.getReadModel();
  }

  #readTributeChange(input: RestCompletionInput): { before: FavorBalanceSnapshot; after: number } | null {
    const moves = this.#readCompletedMoves(input);
    const count = moves.filter(move => move.moveId === TRIBUTE_MOVE_ID).length;
    if (!count) return null;
    return this.#planTributeChange(count);
  }

  #readCompletedMoves(input: RestCompletionInput): readonly RestMoveInput[] {
    const moves = input.completedMoves ?? [];
    if (moves.length > DOWNTIME_MOVE_SLOTS.length) throw new Error('Too many completed downtime moves.');
    for (const move of moves) {
      if (move.restKind !== input.restKind) throw new Error('Downtime moves must belong to the completed rest.');
      this.#getMoveDefinition(move.restKind, move.moveId);
    }
    return moves;
  }

  #planTributeChange(count: number): { before: FavorBalanceSnapshot; after: number } | null {
    if (this.#diceResolutionManager.getPendingDiceResultRequest()) {
      throw new Error('Resolve or cancel the pending roll before completing this rest.');
    }
    const favor = this.#classFeatureManager.getFavorReadModel();
    if (!favor || favor.tributeGain === null) throw new Error('Tribute requires an active patron and Spellcast trait.');
    if (favor.tributeGain === 0 || favor.current >= favor.maximum) return null;
    const before = this.#classFeatureManager.getFavorBalanceSnapshot();
    if (!before) throw new Error('Tribute requires an active Favor balance.');
    return { before, after: favor.current + favor.tributeGain * count };
  }

  #getTributeMove(restKind: RestKind): RestMoveReadModel | null {
    const gain = this.#classFeatureManager.getFavorReadModel?.()?.tributeGain;
    return gain === null || gain === undefined ? null : createTributeMove(restKind, gain);
  }

  #getMovesForRest(restKind: RestKind, characterTier: number): RestMoveReadModel[] {
    const moves = REST_MOVE_DEFINITIONS
      .filter((definition) => definition.move.restKind === restKind)
      .map((definition) => cloneMove(definition.move, characterTier));
    const tribute = this.#getTributeMove(restKind);
    return tribute ? [...moves, tribute] : moves;
  }

  #getMoveDefinition(restKind: RestKind, moveId: RestMoveId): RestMoveDefinition {
    this.#requireRestKind(restKind);
    if (moveId === TRIBUTE_MOVE_ID) {
      const move = this.#getTributeMove(restKind);
      if (move) return { move, recoveryKind: 'tribute' };
    }
    const definition = REST_MOVE_DEFINITIONS.find((entry) => (
      entry.move.restKind === restKind && entry.move.id === moveId
    ));

    if (!definition) {
      throw new Error(`Rest move "${moveId}" is not available for ${restKind} rest.`);
    }

    return definition;
  }

  #getMoveDefinitionFromDiceRequest(
    request: DiceResultReadModel,
  ): ProfileRecoveryMoveDefinition | ArmorRecoveryMoveDefinition {
    const definition = REST_MOVE_DEFINITIONS.find((entry) => (
      entry.recoveryKind === 'dice'
        && request.sourceKind === 'rest'
        && entry.move.restKind === this.#getRestKindFromSourceId(request.sourceId)
        && entry.move.id === this.#getMoveIdFromSourceId(request.sourceId)
    ));

    if (!definition || definition.recoveryKind !== 'dice') {
      throw new Error('Rest dice-result request is not owned by Rest.');
    }

    return definition;
  }

  #requestDiceRecovery(
    definition: ProfileRecoveryMoveDefinition | ArmorRecoveryMoveDefinition,
    restKind: RestKind,
  ): RestMoveCommandResult {
    const characterTier = this.#levelingManager.getCurrentTier();
    const move = cloneMove(definition.move, characterTier);

    if (!requireDiceMoveFields(move)) {
      throw new Error('Rest dice recovery requires canonical dice request fields.');
    }

    const diceResultRequest = this.#diceResolutionManager.createDiceResultRequest({
      sourceKind: 'rest',
      sourceId: `${restKind}:${move.id}`,
      actionLabel: move.label,
      target: move.target,
      operation: move.operation,
      diceAmount: move.diceAmount,
      fixedModifier: characterTier,
      displayText: `${move.label}: roll 1d4 + Tier, then enter the d4 result.`,
    });

    return {
      status: 'dice_result_requested',
      readModel: this.getReadModel(),
      diceResultRequest,
    };
  }

  #applyPrepare(prepareMode: RestPrepareMode | undefined): void {
    const option = PREPARE_OPTIONS.find((entry) => entry.id === prepareMode);

    if (!option) {
      throw new Error('Prepare mode is required for the Prepare rest move.');
    }

    const playState = this.#classFeatureManager.getPrimaryProfilePlayState();
    this.#classFeatureManager.updateProfileCounter('primary', 'hope', playState.hope + option.hopeGain);
  }

  #applyFullRecovery(
    definition: ProfileRecoveryMoveDefinition | ArmorRecoveryMoveDefinition,
  ): void {
    if (definition.owner === 'equipment') {
      this.#equipmentManager.repairAllEquippedArmorSlots();
      return;
    }
    const playState = this.#classFeatureManager.getPrimaryProfilePlayState();
    const attachedBefore = definition.counter === 'markedStress'
      ? this.#readAttachedCounterValues()
      : [];
    this.#classFeatureManager.updateProfileCounter('primary', definition.counter, 0);
    if (definition.counter === 'markedStress') {
      const actualRecovery = playState[definition.counter];
      if (actualRecovery === 0) return;
      try {
        this.#classFeatureManager.recoverAttachedProfileCounters(
          'primary_downtime_stress_cleared',
          actualRecovery,
        );
      } catch (error) {
        this.#attemptAttachedCounterRestore(attachedBefore);
        this.#attemptProfileCounterRestore('primary', definition.counter, playState[definition.counter]);
        throw error;
      }
    }
  }

  #createAppliedResult(): RestMoveCommandResult {
    return {
      status: 'applied',
      readModel: this.getReadModel(),
    };
  }

  #readAttachedCounterValues(): Array<{ profileId: string; counter: CharacterProfileCounterKey; value: number }> {
    return this.#classFeatureManager.getAttachedProfileReadModels().flatMap((profile) => (
      profile.counters.map((counter) => ({
        profileId: profile.profileId, counter: counter.stateField, value: counter.value,
      }))
    ));
  }

  #attemptAttachedCounterRestore(
    values: Array<{ profileId: string; counter: CharacterProfileCounterKey; value: number }>,
  ): void {
    for (const value of values) {
      this.#attemptProfileCounterRestore(value.profileId, value.counter, value.value);
    }
  }

  #attemptProfileCounterRestore(
    profileId: string,
    counter: CharacterProfileCounterKey,
    value: number,
  ): void {
    try {
      this.#classFeatureManager.updateProfileCounter(profileId, counter, value);
    } catch { /* Continue attempting the complete compensation plan. */ }
  }

  #attemptArmorSlotRestore(markedSlots: number): void {
    let current: number;
    try {
      current = this.#equipmentManager.getEquippedArmorSlotReadModel()?.markedSlots ?? 0;
    } catch {
      return;
    }
    const command = current < markedSlots
      ? () => this.#equipmentManager.markEquippedArmorSlot()
      : () => this.#equipmentManager.unmarkEquippedArmorSlot();
    for (let index = 0; index < Math.abs(markedSlots - current); index += 1) {
      try { command(); } catch { /* Continue the complete compensation plan. */ }
    }
  }

  #requireRestKind(restKind: RestKind): void {
    if (!REST_OPTIONS.some((option) => option.id === restKind)) {
      throw new Error('Rest kind is required.');
    }
  }

  #getRestKindFromSourceId(sourceId: string): RestKind {
    const [restKind] = sourceId.split(':');
    this.#requireRestKind(restKind as RestKind);

    return restKind as RestKind;
  }

  #getMoveIdFromSourceId(sourceId: string): RestMoveId {
    return sourceId.split(':')[1] as RestMoveId;
  }
}
