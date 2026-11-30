import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('scalar read, base-map, amount, and effect contracts are closed at compile time', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dhcm-scalar-contract-'));
  const probe = join(directory, 'scalar-contract-probe.ts');
  const root = process.cwd();

  writeFileSync(probe, `
    import { CharacterScalarDefinition } from '${join(root, 'src/app/scalars/scalarDefinitions.generated.ts')}';
    import type {
      AllowanceTemplateEffect,
      AppliedEnhancementAmount,
      CapabilityTemplateEffect,
      CharacterScalarKey,
      CharacterPlayBaseIndex,
      CharacterSingletonBaseValues,
      DiceEnhancementAmount,
      NonScalarEnhancementTemplateEffect,
      PlayerManagedRollRule,
      ResourceChangeTemplateEffect,
      ScalarEnhancementTemplate,
      ScalarLookupEnhancementAmount,
      StaticCharacterScalarKey,
    } from '${join(root, 'src/app/scalars/contracts.ts')}';
    import type { RecordCharacterScalarKey } from '${join(root, 'src/app/scalars/CharacterScalarKey.ts')}';
    import type { ICharacterManager, IDerivedDataManager } from '${join(root, 'src/app/types.ts')}';

    declare const character: ICharacterManager;
    declare const derived: IDerivedDataManager;
    declare const recordKey: RecordCharacterScalarKey;
    const singletonKey: StaticCharacterScalarKey = CharacterScalarDefinition.TRAIT_STRENGTH.key;
    character.getBaseScalarValue(singletonKey);
    character.getBaseScalarValue(recordKey, 'companion');
    derived.getDerivedScalarValue(singletonKey);
    derived.getScalarBreakdown(recordKey);

    // @ts-expect-error arbitrary strings are not scalar read keys
    character.getBaseScalarValue('trait.strength');
    // @ts-expect-error unresolved record-target definitions are not applied scalar keys
    derived.getDerivedScalarValue(CharacterScalarDefinition.EXPERIENCE_MODIFIER.key);

    const bases: CharacterSingletonBaseValues = {
      'trait.agility': 0,
      'trait.strength': 0,
      'trait.finesse': 0,
      'trait.instinct': 0,
      'trait.presence': 0,
      'trait.knowledge': 0,
      'combat.evasion': 0,
      'combat.armor_score': 0,
      'combat.major_damage_threshold': 0,
      'combat.severe_damage_threshold': 0,
      'combat.action_roll': 0,
      'combat.reaction_roll': 0,
      'combat.attack_roll': 0,
      'combat.spellcast': 0,
      'combat.damage': 0,
      'combat.proficiency': 0,
      'class.combo_die_size': 0,
      'combat.damage_die_size': 0,
      'combat.attack_range_step': 0,
      'resource.max_hit_points': 0,
      'resource.max_stress': 0,
      'resource.max_hope': 0,
      'resource.max_armor_slots': 0,
    };
    const runtimeIndex: CharacterPlayBaseIndex = new Map<CharacterScalarKey, number>([
      [singletonKey, bases['trait.strength']],
      [recordKey, 2],
    ]);

    const fixed: AppliedEnhancementAmount = { kind: 'fixed', value: 2 };
    const dice: DiceEnhancementAmount = { kind: 'dice', count: 2, dieSize: 6 };
    const lookup: ScalarLookupEnhancementAmount = {
      kind: 'scalar_lookup',
      target: CharacterScalarDefinition.COMBAT_PROFICIENCY.key,
    };
    const templates: ScalarEnhancementTemplate[] = [
      { type: 'modifier', target: singletonKey, operation: 'add', amount: fixed },
      { type: 'modifier', target: singletonKey, operation: 'subtract', amount: dice },
      { type: 'modifier', target: singletonKey, operation: 'add', amount: lookup },
      { type: 'modifier', target: singletonKey, operation: 'set', amount: fixed },
    ];
    const resourceChange: ResourceChangeTemplateEffect = {
      type: 'resource_change',
      target: 'resource.current_stress',
      operation: 'subtract',
      amount: dice,
    };
    const allowance: AllowanceTemplateEffect = {
      type: 'allowance',
      capability: 'domain_card_selection',
      count: 1,
    };
    const capability: CapabilityTemplateEffect = {
      type: 'capability',
      capability: 'multiclass',
      availability: 'enabled',
    };
    const rollRule: PlayerManagedRollRule = {
      type: 'roll_rule',
      rule: 'advantage',
      handling: 'player_managed',
    };
    const nonScalarEffects: NonScalarEnhancementTemplateEffect[] = [
      resourceChange,
      allowance,
      capability,
      rollRule,
    ];

    // @ts-expect-error applied contribution amounts are resolved fixed values only
    const unresolvedApplied: AppliedEnhancementAmount = dice;
    // @ts-expect-error set templates require a fixed amount
    const invalidSet: ScalarEnhancementTemplate = { type: 'modifier', target: singletonKey, operation: 'set', amount: dice };
    // @ts-expect-error current resource changes are not scalar modifier templates
    const invalidResourceModifier: ScalarEnhancementTemplate = resourceChange;
    void runtimeIndex;
    void templates;
    void nonScalarEffects;
    void unresolvedApplied;
    void invalidSet;
    void invalidResourceModifier;
  `);

  try {
    const result = spawnSync(
      './node_modules/.bin/tsc',
      [
        '--noEmit',
        '--strict',
        '--allowImportingTsExtensions',
        '--moduleResolution',
        'bundler',
        '--module',
        'ESNext',
        '--target',
        'ES2022',
        '--lib',
        'ES2022,DOM',
        probe,
      ],
      { cwd: root, encoding: 'utf8' },
    );

    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
