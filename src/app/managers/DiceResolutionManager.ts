import type {
  DiceEnhancementAmount,
  IDiceResolutionManager,
  ResourceChangeTarget,
  DiceResultCompletion,
  DiceResultReadModel,
  DiceResultRequestInput,
  DiceResultTarget,
  ScalarEnhancementOperation,
} from '../types.ts';
import { characterScalarKeyFactory } from '../scalars/CharacterScalarKey.ts';
import { CharacterScalarDefinition } from '../scalars/scalarDefinitions.generated.ts';

import { BaseManager } from './BaseManager.ts';

const RUNTIME_DICE_RESULT_ID_PREFIX = 'runtime-dice-result';
const RESOURCE_CHANGE_TARGETS = new Set<ResourceChangeTarget>([
  'resource.current_hit_points',
  'resource.current_stress',
  'resource.current_armor_slots',
  'resource.hope',
]);
const DICE_OPERATIONS = new Set<ScalarEnhancementOperation>(['add', 'subtract']);
const DICE_SIZES = new Set<DiceEnhancementAmount['dieSize']>([4, 6, 8, 10, 12, 20]);

function normalizeRequiredText(value: string, label: string): string {
  const text = typeof value === 'string' ? value.trim() : '';

  if (!text) {
    throw new Error(`${label} is required for a Dice Resolution request.`);
  }

  return text;
}

function normalizeRuntimeDiceTarget(value: unknown): DiceResultTarget {
  if (value === 'focus.refocus') return value;
  if (typeof value === 'string') {
    if (RESOURCE_CHANGE_TARGETS.has(value as ResourceChangeTarget)) {
      return value as ResourceChangeTarget;
    }
    const definition = CharacterScalarDefinition.tryFromKey(value);
    if (definition?.isSingleton()) {
      return definition.key;
    }
    if (characterScalarKeyFactory.isRecordCharacterScalarKey(value)) {
      return value;
    }
  }
  throw new Error('Dice Resolution result target is not supported.');
}

interface RuntimeDiceAmountCandidate {
  kind: 'dice';
  count: unknown;
  dieSize: unknown;
}

function isRuntimeDiceAmountCandidate(value: unknown): value is RuntimeDiceAmountCandidate {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return 'kind' in value
    && value.kind === 'dice'
    && 'count' in value
    && 'dieSize' in value;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value > 0;
}

function isSupportedDieSize(value: unknown): value is DiceEnhancementAmount['dieSize'] {
  return typeof value === 'number'
    && DICE_SIZES.has(value as DiceEnhancementAmount['dieSize']);
}

function normalizeRuntimeDiceAmount(value: unknown): DiceEnhancementAmount {
  if (
    !isRuntimeDiceAmountCandidate(value)
    || !isPositiveInteger(value.count)
    || !isSupportedDieSize(value.dieSize)
  ) {
    throw new Error('Dice Resolution result requests require a canonical dice amount.');
  }

  return {
    kind: 'dice',
    count: value.count,
    dieSize: value.dieSize,
  };
}

function normalizeOptionalFixedModifier(value: number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Dice Resolution result fixed modifier must be numeric.');
  }

  return Math.trunc(value);
}

function normalizeEnteredResult(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Dice Resolution result completion requires a numeric result.');
  }

  return Math.trunc(value);
}

function normalizeRefocusDice(input: DiceResultRequestInput): DiceEnhancementAmount {
  const value = input.diceAmount;
  if (input.operation !== 'set' || input.fixedModifier !== undefined || !isRuntimeDiceAmountCandidate(value)
    || value.dieSize !== 6 || (value.count !== 0 && !isPositiveInteger(value.count))) {
    throw new Error('Refocus requires a number of d6s with no fixed modifier.');
  }
  return { kind: 'dice', count: value.count, dieSize: 6 };
}

function validateRefocusResult(result: number, request: DiceResultReadModel): number {
  const valid = request.diceAmount.count === 0
    ? result === 0
    : Number.isInteger(result) && result >= 1 && result <= request.diceAmount.dieSize;
  if (!valid) throw new Error('Enter the highest d6 result, or confirm zero if no dice were rolled.');
  return result;
}

function cloneDiceResultRequest(request: DiceResultReadModel): DiceResultReadModel {
  return {
    ...request,
    diceAmount: { ...request.diceAmount },
  };
}

export class DiceResolutionManager extends BaseManager implements IDiceResolutionManager {
  #nextRequestNumber = 1;
  #pendingDiceResultRequest: DiceResultReadModel | null = null;

  constructor() {
    super();
  }

  getPendingDiceResultRequest(): DiceResultReadModel | null {
    return this.#pendingDiceResultRequest
      ? cloneDiceResultRequest(this.#pendingDiceResultRequest)
      : null;
  }

  createDiceResultRequest(input: DiceResultRequestInput): DiceResultReadModel {
    if (this.#pendingDiceResultRequest) {
      throw new Error('A pending dice-result request is already active.');
    }

    const request = this.#createDiceResultReadModel(input);
    this.#pendingDiceResultRequest = request;

    return cloneDiceResultRequest(request);
  }

  cancelDiceResultRequest(requestId: string): DiceResultReadModel | null {
    const request = this.#getMatchingPendingDiceResultRequest(requestId);

    if (!request) {
      return null;
    }

    this.#pendingDiceResultRequest = null;

    return cloneDiceResultRequest(request);
  }

  completeDiceResultRequest(requestId: string, result: number): DiceResultCompletion {
    const completion = this.validateDiceResultCompletion(requestId, result);
    this.#pendingDiceResultRequest = null;

    return completion;
  }

  validateDiceResultCompletion(requestId: string, result: number): DiceResultCompletion {
    const request = this.#getMatchingPendingDiceResultRequest(requestId);

    if (!request) {
      throw new Error('No matching pending dice-result request exists.');
    }

    const completion = {
      request: cloneDiceResultRequest(request),
      result: request.target === 'focus.refocus' ? validateRefocusResult(result, request) : normalizeEnteredResult(result),
    };

    return completion;
  }

  #createDiceResultReadModel(input: DiceResultRequestInput): DiceResultReadModel {
    const target = normalizeRuntimeDiceTarget(input.target);
    const operation = target === 'focus.refocus' ? 'set' : this.#normalizeOperation(input.operation);
    const diceAmount = target === 'focus.refocus' ? normalizeRefocusDice(input) : normalizeRuntimeDiceAmount(input.diceAmount);
    const actionLabel = normalizeRequiredText(input.actionLabel, 'Action label');

    return {
      id: this.#createRequestId(),
      sourceKind: normalizeRequiredText(input.sourceKind, 'Source kind'),
      sourceId: normalizeRequiredText(input.sourceId, 'Source id'),
      actionLabel,
      target,
      operation,
      diceAmount,
      ...this.#createFixedModifierField(input.fixedModifier),
      status: 'pending',
      displayText: this.#normalizeDisplayText(input.displayText, actionLabel),
    };
  }

  #normalizeOperation(
    operation: ScalarEnhancementOperation,
  ): ScalarEnhancementOperation {
    if (!DICE_OPERATIONS.has(operation)) {
      throw new Error('Dice Resolution result operation is not supported for the target.');
    }

    return operation;
  }

  #createFixedModifierField(fixedModifier: number | undefined): Pick<DiceResultReadModel, 'fixedModifier'> {
    const normalizedModifier = normalizeOptionalFixedModifier(fixedModifier);

    return normalizedModifier === undefined ? {} : { fixedModifier: normalizedModifier };
  }

  #normalizeDisplayText(value: string | undefined, actionLabel: string): string {
    return typeof value === 'string' && value.trim().length > 0
      ? value.trim()
      : actionLabel;
  }

  #getMatchingPendingDiceResultRequest(requestId: string): DiceResultReadModel | null {
    return this.#pendingDiceResultRequest?.id === requestId
      ? this.#pendingDiceResultRequest
      : null;
  }

  #createRequestId(): string {
    const id = `${RUNTIME_DICE_RESULT_ID_PREFIX}:${this.#nextRequestNumber}`;
    this.#nextRequestNumber += 1;

    return id;
  }
}
