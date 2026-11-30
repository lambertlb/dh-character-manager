import type { PackModel } from '../../src/compiler/contracts/model';

/** Original, deliberately small actor fixture. This is not a publisher corpus. */
export function createSyntheticPack(): PackModel {
  const prompts = (id: string, kind: string) => [1, 2, 3].map(index => ({
    id: `${id}-${kind}-question-${index}`, text: `Describe an invented ${kind} event numbered ${index}.`,
  }));
  const classRecord = (id: string, name: string, subclassIds: string[]) => ({
    id, name, domainIds: ['grace', 'codex'], startingEvasion: 10, startingHpSlots: 6,
    startingStressSlots: 6, startingHope: 2, classFeatureIds: [], subclassIds,
    description: `${name} is an original fixture role.`, overviewText: `An invented ${name} overview.`,
    hopeFeature: { name: 'Fixture Hope', text: 'An original fixture reminder.' },
    suggestedTraits: { agility: 1, strength: 0, finesse: 1, instinct: 0, presence: 2, knowledge: -1 },
    suggestedLoadout: { primaryWeaponId: 'rapier', armorId: 'gambeson-armor' },
    classItemChoices: ['fixture-token'],
    backgroundQuestionPrompts: prompts(id, 'background'), connectionQuestionPrompts: prompts(id, 'connection'),
    startingInventory: { take: [{ kind: 'item' as const, itemId: 'torch', quantity: 1 }], choices: [{
      id: `${id}-class-item`, choose: 1, label: 'Select an invented keepsake', options: [{ kind: 'item' as const, itemId: 'fixture-token', quantity: 1 }],
    }] },
  });
  const subclass = (id: string, classId: string, name: string) => ({
    id, classId, name, foundationCardId: `${id}-foundation`, upgradeCardIds: [],
    description: 'An original fixture specialization.', foundationFeatureText: 'An original fixture foundation.',
    ...(id === 'troubadour' ? { spellcastTraitId: 'presence' } : {}),
  });
  const subclasses = [subclass('troubadour', 'bard', 'Troubadour'), subclass('wordsmith', 'bard', 'Wordsmith'),
    subclass('stalwart', 'guardian', 'Stalwart')];
  return {
    meta: { id: 'daggerheart-core', name: 'Original Test Catalog', version: '1', description: 'Original deterministic test data.', compatibility: { minAppVersion: '0.1.0' } },
    classes: [classRecord('bard', 'Bard', ['troubadour', 'wordsmith']), classRecord('guardian', 'Guardian', ['stalwart'])],
    subclasses, classFeatures: [],
    cards: subclasses.map(row => ({ id: row.foundationCardId, name: row.name, cardType: 'subclass' as const, subclassId: row.id, text: row.foundationFeatureText })),
    traits: ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'].map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), description: 'An original test trait.', quickUse: 'An invented test activity.' })),
    domains: [{ id: 'grace', name: 'Grace', description: 'An invented test domain.', classIds: ['bard','guardian'] }, { id: 'codex', name: 'Codex', description: 'A second invented test domain.', classIds: ['bard','guardian'] }],
    ancestries: [{ id: 'elf', name: 'Elf', description: 'An original fixture ancestry.', features: [] }],
    communities: [{ id: 'highborne', name: 'Highborne', description: 'An original fixture community.', feature: { id: 'fixture-background', name: 'Fixture background', text: 'Describe a fictional neighborhood.' } }],
    transformations: [{ id: 'ghost', name: 'Ghost', text: 'An invented test transformation.', features: [], questions: [] }],
    conditions: [{ id: 'hidden', name: 'Hidden', text: 'An original fixture condition.' }],
    weapons: [{ id: 'rapier', name: 'Rapier', tier: 1, slot: 'primary', attackTrait: { kind: 'fixed', traitId: 'presence' }, range: 'melee', burden: 'one-handed', damage: { terms: [{ dicePerProficiency: 1, die: 'd8' }], modifier: 0, type: 'physical' }, features: [{name:'Original Fixture Feature',text:'A fictional reminder for the fixture weapon.'}] },
      { id: 'shortsword', name: 'Shortsword', tier: 1, slot: 'secondary', attackTrait: { kind: 'fixed', traitId: 'agility' }, range: 'melee', burden: 'one-handed', damage: { terms: [{ dicePerProficiency: 1, die: 'd6' }], modifier: 0, type: 'physical' }, features: [] }],
    armors: [{ id: 'gambeson-armor', name: 'Gambeson Armor', tier: 1, baseThresholds: { minor: 0, major: 5, severe: 11 }, armorScore: 3, armorSlots: 3, features: [] }],
    items: [{ id: 'torch', name: 'Torch', itemType: 'starter-gear', text: 'An original fixture light source.' }, { id: 'fixture-token', name: 'Fixture Token', itemType: 'class-item', text: 'An original test keepsake.' }],
    externalRulesSections: [],
    advancement: { tiers: [2, 3, 4].map(tier => ({ tier, levelRange: tier === 2 ? [2, 4] : tier === 3 ? [5, 7] : [8, 10],
      choice: { caption: 'Select original test improvements.', chooseCount: 2, allowPreviousTierOptions: tier > 2,
        options: [{ id: 'stress-slot', kind: 'stress-slot', text: 'An original fixture improvement.' }] },
      fixedBenefits: { benefits: ['An original fixture tier reminder.'] } })) },
  } as PackModel;
}
