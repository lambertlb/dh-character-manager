import test from 'node:test';
import assert from 'node:assert/strict';
import { DiceResolutionManager } from '../../../src/app/managers/DiceResolutionManager.ts';
import { CharacterScalarDefinition } from '../../../src/app/scalars/scalarDefinitions.generated.ts';

import type {
  IDiceResolutionManager,
  DiceResultRequestInput,
} from '../../../src/app/types.ts';

function createRecoveryRequestInput(
  overrides: Partial<DiceResultRequestInput> = {},
): DiceResultRequestInput {
  return {
    sourceKind: 'rest',
    sourceId: 'short:tend-to-wounds',
    actionLabel: 'Tend to Wounds',
    target: 'resource.current_hit_points',
    operation: 'subtract',
    diceAmount: {
      kind: 'dice',
      count: 1,
      dieSize: 4,
    },
    fixedModifier: 2,
    displayText: 'Roll 1d4 + 2, then enter the result.',
    ...overrides,
  };
}

function createManager(): IDiceResolutionManager {
  return new DiceResolutionManager();
}

test('all public IDiceResolutionManager members are available', () => {
  const manager = createManager();
  const members: Array<keyof IDiceResolutionManager> = [
    'getPendingDiceResultRequest',
    'createDiceResultRequest',
    'cancelDiceResultRequest',
    'validateDiceResultCompletion',
    'completeDiceResultRequest',
  ];

  assert.deepEqual(members.map((member) => typeof manager[member]), members.map(() => 'function'));
});

test('createDiceResultRequest creates canonical runtime-only read models and defensive copies', () => {
  const manager = createManager();
  const request = manager.createDiceResultRequest(createRecoveryRequestInput());

  assert.deepEqual(request, {
    id: 'runtime-dice-result:1',
    sourceKind: 'rest',
    sourceId: 'short:tend-to-wounds',
    actionLabel: 'Tend to Wounds',
    target: 'resource.current_hit_points',
    operation: 'subtract',
    diceAmount: {
      kind: 'dice',
      count: 1,
      dieSize: 4,
    },
    fixedModifier: 2,
    status: 'pending',
    displayText: 'Roll 1d4 + 2, then enter the result.',
  });

  const pending = manager.getPendingDiceResultRequest();
  assert.deepEqual(pending, request);
  assert.notStrictEqual(pending, request);
  assert.notStrictEqual(pending?.diceAmount, request.diceAmount);

  request.diceAmount.count = 2;
  assert.equal(manager.getPendingDiceResultRequest()?.diceAmount.count, 1);
});

test('createDiceResultRequest trims required text and supplies optional-field defaults', () => {
  const manager = createManager();
  const request = manager.createDiceResultRequest(createRecoveryRequestInput({
    sourceKind: ' item ',
    sourceId: ' potion ',
    actionLabel: ' Recover ',
    target: CharacterScalarDefinition.COMBAT_DAMAGE.key,
    operation: 'add',
    fixedModifier: undefined,
    displayText: ' ',
  }));

  assert.equal(request.sourceKind, 'item');
  assert.equal(request.sourceId, 'potion');
  assert.equal(request.actionLabel, 'Recover');
  assert.equal(request.displayText, 'Recover');
  assert.equal('fixedModifier' in request, false);
});

test('createDiceResultRequest rejects a second pending request and invalid canonical input', () => {
  const cases: Array<[Partial<DiceResultRequestInput>, RegExp]> = [
    [{ sourceKind: ' ' }, /source kind/i],
    [{ sourceId: ' ' }, /source id/i],
    [{ actionLabel: ' ' }, /action label/i],
    [{ target: 'unknown.target' as never }, /target/i],
    [{ operation: 'set' }, /operation/i],
    [{ operation: 'multiply' as never }, /operation/i],
    [{ diceAmount: null as never }, /dice amount/i],
    [{ diceAmount: {} as never }, /dice amount/i],
    [{ diceAmount: { kind: 'fixed', value: 4 } as never }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', dieSize: 4 } as never }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: '1', dieSize: 4 } as never }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: 0, dieSize: 4 } }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: 1.5, dieSize: 4 } }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: 1 } as never }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: 1, dieSize: '4' } as never }, /dice amount/i],
    [{ diceAmount: { kind: 'dice', count: 1, dieSize: 3 as never } }, /dice amount/i],
    [{ fixedModifier: Number.NaN }, /fixed modifier/i],
  ];

  for (const [overrides, expected] of cases) {
    const manager = createManager();
    assert.throws(
      () => manager.createDiceResultRequest(createRecoveryRequestInput(overrides)),
      expected,
    );
  }

  const manager = createManager();
  manager.createDiceResultRequest(createRecoveryRequestInput());
  assert.throws(
    () => manager.createDiceResultRequest(createRecoveryRequestInput({ sourceId: 'other' })),
    /pending dice-result request/i,
  );
});

test('cancelDiceResultRequest cancels only the matching request and returns a defensive copy', () => {
  const manager = createManager();
  const request = manager.createDiceResultRequest(createRecoveryRequestInput());

  assert.equal(manager.cancelDiceResultRequest('missing'), null);
  assert.deepEqual(manager.getPendingDiceResultRequest(), request);

  const canceled = manager.cancelDiceResultRequest(request.id);
  assert.deepEqual(canceled, request);
  assert.notStrictEqual(canceled, request);
  assert.equal(manager.getPendingDiceResultRequest(), null);
});

test('completeDiceResultRequest validates, truncates, and clears only a matching pending request', () => {
  const manager = createManager();
  assert.throws(
    () => manager.completeDiceResultRequest('missing', 4),
    /pending dice-result request/i,
  );

  const request = manager.createDiceResultRequest(createRecoveryRequestInput());
  assert.throws(
    () => manager.completeDiceResultRequest(request.id, Number.NaN),
    /numeric result/i,
  );
  assert.deepEqual(manager.getPendingDiceResultRequest(), request);

  const completion = manager.completeDiceResultRequest(request.id, 7.9);
  assert.deepEqual(completion, {
    request,
    result: 7,
  });
  assert.equal(manager.getPendingDiceResultRequest(), null);
});

test('completion validation is side-effect-free and completion revalidates the same identity and result', () => {
  const manager = createManager();
  assert.throws(() => manager.validateDiceResultCompletion('missing', 4), /pending dice-result request/i);
  const request = manager.createDiceResultRequest(createRecoveryRequestInput());
  assert.throws(() => manager.validateDiceResultCompletion(request.id, Number.NaN), /numeric result/i);
  assert.deepEqual(manager.getPendingDiceResultRequest(), request);

  const preview = manager.validateDiceResultCompletion(request.id, 7.9);
  assert.deepEqual(preview, { request, result: 7 });
  assert.deepEqual(manager.getPendingDiceResultRequest(), request);
  preview.request.diceAmount.count = 2;
  assert.equal(manager.getPendingDiceResultRequest()?.diceAmount.count, 1);

  assert.deepEqual(manager.completeDiceResultRequest(request.id, 7.9), { request, result: 7 });
  assert.equal(manager.getPendingDiceResultRequest(), null);
});

test('completed or canceled requests release the slot and request ids remain unique', () => {
  const manager = createManager();
  const first = manager.createDiceResultRequest(createRecoveryRequestInput());
  manager.cancelDiceResultRequest(first.id);
  const second = manager.createDiceResultRequest(createRecoveryRequestInput());
  manager.completeDiceResultRequest(second.id, 1);
  const third = manager.createDiceResultRequest(createRecoveryRequestInput());

  assert.deepEqual([first.id, second.id, third.id], [
    'runtime-dice-result:1',
    'runtime-dice-result:2',
    'runtime-dice-result:3',
  ]);
});

test('Refocus manual requests accept only a legal highest d6 or confirmed zero dice', () => {
  const manager: IDiceResolutionManager = new DiceResolutionManager();
  const input = { sourceKind: 'martial-stance', sourceId: 'refocus', actionLabel: 'Refocus',
    target: 'focus.refocus', operation: 'set', diceAmount: { kind: 'dice', count: 3, dieSize: 6 } } as const;
  const positive = manager.createDiceResultRequest(input);
  for (const invalid of [0, 7, 2.5, NaN]) {
    assert.throws(() => manager.completeDiceResultRequest(positive.id, invalid));
    assert.equal(manager.getPendingDiceResultRequest()?.id, positive.id);
  }
  assert.equal(manager.completeDiceResultRequest(positive.id, 6).result, 6);
  const zero = manager.createDiceResultRequest({ ...input, diceAmount: { ...input.diceAmount, count: 0 } });
  assert.throws(() => manager.validateDiceResultCompletion(zero.id, 1));
  assert.equal(manager.completeDiceResultRequest(zero.id, 0).result, 0);
  for (const invalid of [
    { ...input, operation: 'add' },
    { ...input, fixedModifier: 1 },
    { ...input, diceAmount: { ...input.diceAmount, count: -1 } },
    { ...input, diceAmount: { ...input.diceAmount, dieSize: 8 } },
  ]) assert.throws(() => manager.createDiceResultRequest(invalid as DiceResultRequestInput));
});
