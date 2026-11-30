import type {
  CharacterCustomArmor,
  CharacterCustomArmorThresholds,
  CharacterCustomContentArmorEditorModel,
  CharacterCustomContentCreateArmorInput,
  CharacterCustomContentCreateEffectInput,
  CharacterCustomContentCreateItemInput,
  CharacterCustomContentCreateWeaponInput,
  CharacterCustomContentDeleteInspection,
  CharacterCustomContentDeleteReference,
  CharacterCustomContentEffectAuthoringInput,
  CharacterCustomContentEffectEditorEntryModel,
  CharacterCustomContentEffectEditorModel,
  CharacterCustomContentEnhancementEditorDuration,
  CharacterCustomContentEnhancementEditorModel,
  CharacterCustomContentEquipmentEnhancementAuthoringInput,
  CharacterCustomContentEquipmentEditorOption,
  CharacterCustomContentItemEditorModel,
  CharacterCustomContentKind,
  CharacterCustomContentRecord,
  CharacterCustomContentRecordReference,
  CharacterCustomContentState,
  CharacterCustomContentWeaponEditorModel,
  CharacterCustomEffect,
  CharacterCustomEquipmentEnhancement,
  CharacterCustomItem,
  CharacterCustomWeapon,
  WeaponAttackTrait,
  WeaponDamage,
  EnhancementAmountKind,
  EnhancementTemplateAmount,
  EnhancementTemplateCapabilities,
  EnhancementTemplateRecord,
  ICharacterStorageManager,
  IEnhancementManager,
  IEquipmentManager,
  ScalarEnhancementOperation,
  StaticCharacterScalarKey,
} from '../types.ts';
import {
  CHARACTER_SINGLETON_SCALAR_DEFINITIONS,
  CharacterScalarDefinition,
} from '../scalars/scalarDefinitions.generated.ts';

import { CharacterSliceManager } from './BaseManager.ts';

interface CustomContentManagerOptions {
  characterManager: ICharacterStorageManager;
  enhancementManager: IEnhancementManager;
  equipmentManager: Pick<IEquipmentManager, 'removeDeletedCustomEquipmentReferences'>;
}

type CustomContentCollectionKey = keyof CharacterCustomContentState;
type CustomEquipmentContentKind = Exclude<CharacterCustomContentKind, 'effect'>;
type CustomContentCreateInput =
  | CharacterCustomContentCreateWeaponInput
  | CharacterCustomContentCreateArmorInput
  | CharacterCustomContentCreateItemInput
  | CharacterCustomContentCreateEffectInput;

interface CustomContentKindDescriptor {
  collection: CustomContentCollectionKey;
  getCollection(): CharacterCustomContentRecord[];
  normalize(input: CustomContentCreateInput, existing?: CharacterCustomContentRecord): CharacterCustomContentRecord;
  replace(record: CharacterCustomContentRecord): void;
  deleteCleanup(record: CharacterCustomContentRecord): void;
  getDeleteReferences(record: CharacterCustomContentRecord): CharacterCustomContentDeleteReference[];
}

type CustomContentKindRegistry = Record<CharacterCustomContentKind, CustomContentKindDescriptor>;

const CUSTOM_CONTENT_TRAIT_OPTIONS = [
  'agility',
  'strength',
  'finesse',
  'instinct',
  'presence',
  'knowledge',
] as const;
const WEAPON_SLOT_OPTIONS = ['primary', 'secondary'] as const;
const WEAPON_RANGE_OPTIONS = ['melee', 'very_close', 'close', 'far', 'very_far'] as const;
const WEAPON_DAMAGE_TYPE_OPTIONS = ['physical', 'magic', 'physical-or-magic'] as const;
const WEAPON_BURDEN_OPTIONS = ['one-handed', 'two-handed'] as const;
const CUSTOM_CONTENT_TIER_OPTIONS = [1, 2, 3, 4] as const;
const ITEM_TYPE_OPTIONS = ['loot', 'consumable', 'miscellaneous', 'class-item'] as const;
const AMOUNT_KIND_ALLOWLIST = new Set<EnhancementAmountKind>(['fixed', 'dice']);
const CUSTOM_CONTENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EQUIPMENT_DURATION_OPTIONS = {
  weapon: ['while_equipped'],
  armor: ['while_equipped'],
  item: ['while_carried'],
} as const;

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function requireNonEmptyString(value: unknown, label: string): string {
  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    throw new Error(`${label} is required.`);
  }
  return normalized;
}

function sanitizeIdSegment(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'entry';
}

function createGeneratedId(label: string): string {
  return `custom-${sanitizeIdSegment(label)}`;
}

function requireInteger(value: unknown, label: string, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} is required.`);
  }
  const normalized = Math.trunc(value);
  if (normalized < minimum) {
    throw new Error(`${label} must be at least ${String(minimum)}.`);
  }
  return normalized;
}

function requireChoice<T extends string>(value: unknown, choices: readonly T[], label: string): T {
  if (typeof value !== 'string' || !choices.includes(value as T)) {
    throw new Error(`${label} is required.`);
  }
  return value as T;
}

function normalizeWeaponAttackTrait(value: WeaponAttackTrait): WeaponAttackTrait {
  if (value?.kind === 'fixed') {
    return { kind: 'fixed', traitId: requireChoice(value.traitId, CUSTOM_CONTENT_TRAIT_OPTIONS, 'Weapon trait') };
  }
  if (value?.kind === 'any' || value?.kind === 'spellcast') return { kind: value.kind };
  throw new Error('Weapon attack trait is required.');
}

function normalizeWeaponDamage(value: WeaponDamage): WeaponDamage {
  if (!Array.isArray(value?.terms) || value.terms.length === 0) throw new Error('Weapon damage terms are required.');
  const terms = value.terms.map((term) => ({
    die: requireChoice(term?.die, ['d4', 'd6', 'd8', 'd10', 'd12', 'd20'], 'Weapon damage die'),
    dicePerProficiency: requireInteger(term?.dicePerProficiency, 'Weapon damage dice per Proficiency', 1),
  }));
  if (!Number.isInteger(value.modifier)) throw new Error('Weapon damage modifier must be a finite integer.');
  return { terms, modifier: value.modifier,
    type: requireChoice(value.type, ['physical', 'magic', 'physical-or-magic'], 'Weapon damage type') };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function createOptions(values: readonly string[]): CharacterCustomContentEquipmentEditorOption[] {
  return values.map((value) => ({
    value,
    label: value
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (character) => character.toUpperCase()),
  }));
}

function createOperationOptions(
  operations: readonly ScalarEnhancementOperation[],
): CharacterCustomContentEquipmentEditorOption[] {
  const labels: Record<ScalarEnhancementOperation, string> = {
    add: 'Add',
    subtract: 'Subtract',
    set: 'Set',
  };
  return operations.map((value) => ({ value, label: labels[value] }));
}

function getAmountEditorValues(amount: EnhancementTemplateAmount): {
  amountKind: EnhancementAmountKind;
  value: string;
  diceCount: string;
  dieSize: string;
} {
  if (amount.kind === 'fixed') {
    return {
      amountKind: 'fixed',
      value: String(amount.value),
      diceCount: '',
      dieSize: '',
    };
  }
  if (amount.kind === 'dice') {
    return {
      amountKind: 'dice',
      value: '',
      diceCount: String(amount.count),
      dieSize: String(amount.dieSize),
    };
  }
  throw new Error('Scalar lookup amounts are not directly authorable in Custom Content.');
}

export class CustomContentManager extends CharacterSliceManager<
  CharacterCustomContentState
> {
  readonly #enhancementManager: IEnhancementManager;
  readonly #equipmentManager: CustomContentManagerOptions['equipmentManager'];
  readonly #customContentKindRegistry: CustomContentKindRegistry;

  constructor(options: CustomContentManagerOptions) {
    super(
      options.characterManager,
      (manager, state) => manager.replaceCustomContent(state),
      (state) => state.document.build.customContent,
    );
    this.#enhancementManager = options.enhancementManager;
    this.#equipmentManager = options.equipmentManager;
    this.#customContentKindRegistry = this.#createCustomContentKindRegistry();
  }

  #createCustomContentKindRegistry(): CustomContentKindRegistry {
    return {
      weapon: this.#createEquipmentKindDescriptor(
        'weapons',
        (input, existing) => this.#normalizeWeaponRecord(
          input as CharacterCustomContentCreateWeaponInput,
          existing as CharacterCustomWeapon | undefined,
        ),
        'weapon',
      ),
      armor: this.#createEquipmentKindDescriptor(
        'armor',
        (input, existing) => this.#normalizeArmorRecord(
          input as CharacterCustomContentCreateArmorInput,
          existing as CharacterCustomArmor | undefined,
        ),
        'armor',
      ),
      item: this.#createEquipmentKindDescriptor(
        'items',
        (input, existing) => this.#normalizeItemRecord(
          input as CharacterCustomContentCreateItemInput,
          existing as CharacterCustomItem | undefined,
        ),
        'item',
      ),
      effect: {
        collection: 'effects',
        getCollection: () => this.getCustomEffects(),
        normalize: (input, existing) => this.#normalizeEffectRecord(
          input as CharacterCustomContentCreateEffectInput,
          existing as CharacterCustomEffect | undefined,
        ),
        replace: (record) => this.#replaceRecord('effects', record as CharacterCustomEffect),
        deleteCleanup: (record) => this.#cleanupEffectReferences(record as CharacterCustomEffect),
        getDeleteReferences: (record) => this.#getEffectDeleteReferences(record as CharacterCustomEffect),
      },
    };
  }

  #createEquipmentKindDescriptor(
    collection: 'weapons' | 'armor' | 'items',
    normalize: CustomContentKindDescriptor['normalize'],
    kind: CustomEquipmentContentKind,
  ): CustomContentKindDescriptor {
    return {
      collection,
      getCollection: () => this.#getCollection(collection),
      normalize,
      replace: (record) => this.#replaceRecord(collection, record),
      deleteCleanup: (record) => this.#equipmentManager.removeDeletedCustomEquipmentReferences(kind, record.id),
      getDeleteReferences: (record) => this.#getEquipmentDeleteReferences(kind, record.id),
    };
  }

  getCustomContent(): CharacterCustomContentState {
    return this.characterManager.getCustomContent();
  }

  getCustomWeapons(): CharacterCustomWeapon[] {
    return this.characterManager.getCustomWeapons();
  }

  getCustomArmor(): CharacterCustomArmor[] {
    return this.characterManager.getCustomArmor();
  }

  getCustomItems(): CharacterCustomItem[] {
    return this.characterManager.getCustomItems();
  }

  getCustomEffects(): CharacterCustomEffect[] {
    return this.characterManager.getCustomEffects();
  }

  getCustomRecordById(recordId: string | null | undefined): CharacterCustomContentRecordReference | null {
    const id = normalizeOptionalString(recordId);
    if (!id) {
      return null;
    }
    for (const kind of Object.keys(this.#customContentKindRegistry) as CharacterCustomContentKind[]) {
      const record = this.#customContentKindRegistry[kind].getCollection().find((entry) => entry.id === id);
      if (record) {
        return clone({ kind, record } as CharacterCustomContentRecordReference);
      }
    }
    return null;
  }

  inspectCustomRecordDelete(recordId: string | null | undefined): CharacterCustomContentDeleteInspection | null {
    const reference = this.getCustomRecordById(recordId);
    if (!reference) {
      return null;
    }
    return {
      record: reference,
      references: this.#customContentKindRegistry[reference.kind].getDeleteReferences(reference.record),
    };
  }

  createCustomWeapon(input: CharacterCustomContentCreateWeaponInput): CharacterCustomWeapon {
    return this.#createRecord('weapon', input) as CharacterCustomWeapon;
  }

  createCustomArmor(input: CharacterCustomContentCreateArmorInput): CharacterCustomArmor {
    return this.#createRecord('armor', input) as CharacterCustomArmor;
  }

  createCustomItem(input: CharacterCustomContentCreateItemInput): CharacterCustomItem {
    return this.#createRecord('item', input) as CharacterCustomItem;
  }

  createCustomEffect(input: CharacterCustomContentCreateEffectInput): CharacterCustomEffect {
    return this.#createRecord('effect', input) as CharacterCustomEffect;
  }

  createCustomEffectFromEditor(input: CharacterCustomContentEffectAuthoringInput): CharacterCustomEffect {
    return this.createCustomEffect(this.#createEffectInput(input));
  }

  #createRecord(kind: CharacterCustomContentKind, input: CustomContentCreateInput): CharacterCustomContentRecord {
    const descriptor = this.#customContentKindRegistry[kind];
    const record = descriptor.normalize(input);
    this.#replaceCollection(descriptor.collection, [...descriptor.getCollection(), record]);
    return clone(record);
  }

  updateCustomWeapon(
    recordId: string,
    input: CharacterCustomContentCreateWeaponInput,
  ): CharacterCustomWeapon | null {
    return this.#updateRecord('weapon', recordId, input) as CharacterCustomWeapon | null;
  }

  updateCustomArmor(
    recordId: string,
    input: CharacterCustomContentCreateArmorInput,
  ): CharacterCustomArmor | null {
    return this.#updateRecord('armor', recordId, input) as CharacterCustomArmor | null;
  }

  updateCustomItem(
    recordId: string,
    input: CharacterCustomContentCreateItemInput,
  ): CharacterCustomItem | null {
    return this.#updateRecord('item', recordId, input) as CharacterCustomItem | null;
  }

  updateCustomEffect(
    recordId: string,
    input: CharacterCustomContentCreateEffectInput,
  ): CharacterCustomEffect | null {
    return this.#updateRecord('effect', recordId, input) as CharacterCustomEffect | null;
  }

  updateCustomEffectFromEditor(
    recordId: string,
    input: CharacterCustomContentEffectAuthoringInput,
  ): CharacterCustomEffect | null {
    const existing = this.getCustomRecordById(recordId);
    if (!existing || existing.kind !== 'effect') {
      return null;
    }
    return this.updateCustomEffect(recordId, this.#createEffectInput(input, existing.record));
  }

  #updateRecord(
    kind: CharacterCustomContentKind,
    recordId: string,
    input: CustomContentCreateInput,
  ): CharacterCustomContentRecord | null {
    const current = this.getCustomRecordById(recordId);
    if (!current || current.kind !== kind) {
      return null;
    }
    const descriptor = this.#customContentKindRegistry[kind];
    const next = descriptor.normalize(input, current.record);
    descriptor.replace(next);
    return clone(next);
  }

  updateCustomRecord(record: CharacterCustomContentRecord): CharacterCustomContentRecordReference | null {
    const current = this.getCustomRecordById(record.id);
    if (!current) {
      return null;
    }
    const descriptor = this.#customContentKindRegistry[current.kind];
    const next = descriptor.normalize(record as CustomContentCreateInput, current.record);
    descriptor.replace(next);
    return clone({ kind: current.kind, record: next } as CharacterCustomContentRecordReference);
  }

  replaceCustomEffectsFromEditor(
    inputs: CharacterCustomContentEffectAuthoringInput[],
  ): CharacterCustomEffect[] {
    const current = this.getCustomEffects();
    const reservedIds = new Set(this.#getAllRecordIds());
    const next = inputs.map((input) => {
      const existing = input.recordId
        ? current.find((effect) => effect.id === input.recordId)
        : undefined;
      const requestedId = existing?.id ?? this.#createUniqueId(undefined, input.name, reservedIds);
      reservedIds.add(requestedId);
      return this.#normalizeEffectRecord(
        this.#createEffectInput(input, existing, requestedId),
        existing,
      );
    });
    this.#requireUniqueRecordIds(next);
    this.#cleanupRemovedEffects(current, next);
    this.#replaceCollection('effects', next);
    return clone(next);
  }

  createEquipmentEnhancementsFromEditor(
    kind: CharacterCustomContentKind,
    input: CharacterCustomContentEquipmentEnhancementAuthoringInput,
  ): CharacterCustomEquipmentEnhancement[] {
    return this.createEquipmentEnhancementsFromEditors(kind, [input]);
  }

  createEquipmentEnhancementsFromEditors(
    _kind: CharacterCustomContentKind,
    inputs: CharacterCustomContentEquipmentEnhancementAuthoringInput[],
  ): CharacterCustomEquipmentEnhancement[] {
    const records = inputs.flatMap((input, index): unknown[] => {
      if (!input.enabled) {
        return [];
      }
      return [{
        id: normalizeOptionalString(input.enhancementId) ?? `enhancement-${index + 1}`,
        duration: { kind: input.duration },
        effects: [{
          type: 'modifier',
          target: input.target,
          operation: input.operation,
          amount: clone(input.amount),
        }],
      }];
    });
    return this.#enhancementManager.normalizeEnhancementTemplateRecords(records) ?? [];
  }

  getCustomWeaponEditorModel(recordId?: string | null): CharacterCustomContentWeaponEditorModel {
    return {
      fields: {
        slotOptions: createOptions(WEAPON_SLOT_OPTIONS),
        traitOptions: createOptions(CUSTOM_CONTENT_TRAIT_OPTIONS),
        rangeOptions: createOptions(WEAPON_RANGE_OPTIONS),
        damageTypeOptions: createOptions(WEAPON_DAMAGE_TYPE_OPTIONS),
        burdenOptions: createOptions(WEAPON_BURDEN_OPTIONS),
      },
      enhancements: this.#getEquipmentEnhancementEditorModels('weapon', recordId),
    };
  }

  getCustomArmorEditorModel(recordId?: string | null): CharacterCustomContentArmorEditorModel {
    return {
      fields: {
        tierOptions: CUSTOM_CONTENT_TIER_OPTIONS.map((tier) => ({
          value: String(tier),
          label: `Tier ${String(tier)}`,
        })),
      },
      enhancements: this.#getEquipmentEnhancementEditorModels('armor', recordId),
    };
  }

  getCustomItemEditorModel(recordId?: string | null): CharacterCustomContentItemEditorModel {
    return {
      fields: { itemTypeOptions: createOptions(ITEM_TYPE_OPTIONS) },
      enhancements: this.#getEquipmentEnhancementEditorModels('item', recordId),
    };
  }

  getSharedEnhancementEditorModel(recordId?: string | null): CharacterCustomContentEnhancementEditorModel {
    const reference = this.getCustomRecordById(recordId);
    const effect = reference?.kind === 'effect' ? reference.record : null;
    return this.#createEditorModel(
      effect?.enhancements?.[0],
      effect ? 'edit' : 'create',
      effect?.id,
      'permanent',
    );
  }

  getCustomEffectEditorModel(recordId?: string | null): CharacterCustomContentEffectEditorModel {
    const effects = this.getCustomEffects();
    if (effects.length === 0) {
      return { effects: [this.#createEffectEditorEntry(null)] };
    }
    const entries = effects.map((effect) => this.#createEffectEditorEntry(effect));
    const selectedIndex = entries.findIndex((entry) => entry.recordId === recordId);
    if (selectedIndex > 0) {
      entries.unshift(entries.splice(selectedIndex, 1)[0]);
    }
    return { effects: entries };
  }

  #getEquipmentEnhancementEditorModels(
    kind: CustomEquipmentContentKind,
    recordId?: string | null,
  ): CharacterCustomContentEnhancementEditorModel[] {
    const reference = this.getCustomRecordById(recordId);
    const record = reference?.kind === kind ? reference.record : null;
    const records = record?.enhancements?.length ? record.enhancements : [undefined];
    return records.map((entry) => this.#createEditorModel(
      entry,
      entry ? 'edit' : 'create',
      record?.id,
      EQUIPMENT_DURATION_OPTIONS[kind][0],
    ));
  }

  #createEffectEditorEntry(effect: CharacterCustomEffect | null): CharacterCustomContentEffectEditorEntryModel {
    if (!effect) {
      return {
        mode: 'create',
        values: { name: '', description: '' },
        enhancements: [this.#createEditorModel(undefined, 'create', undefined, 'permanent')],
      };
    }
    return {
      mode: 'edit',
      recordId: effect.id,
      values: {
        name: effect.name,
        description: effect.description ?? '',
      },
      enhancements: effect.enhancements?.length
        ? effect.enhancements.map((entry) => this.#createEditorModel(entry, 'edit', effect.id, 'permanent'))
        : [this.#createEditorModel(undefined, 'create', effect.id, 'permanent')],
    };
  }

  #createEditorModel(
    record: CharacterCustomEquipmentEnhancement | undefined,
    mode: 'create' | 'edit',
    recordId: string | undefined,
    defaultDuration: CharacterCustomContentEnhancementEditorDuration,
  ): CharacterCustomContentEnhancementEditorModel {
    const capabilities = this.#enhancementManager.getEnhancementTemplateCapabilities();
    const selection = this.#getEditorSelection(record, defaultDuration);
    return {
      mode,
      ...(recordId ? { recordId } : {}),
      ...(record?.id ? { enhancementId: record.id } : {}),
      values: {
        enabled: Boolean(record),
        target: selection.target,
        operation: selection.operation,
        ...getAmountEditorValues(selection.amount),
        duration: selection.duration,
      },
      fields: this.#createEnhancementEditorFields(capabilities, defaultDuration),
    };
  }

  #getEditorSelection(
    record: CharacterCustomEquipmentEnhancement | undefined,
    defaultDuration: CharacterCustomContentEnhancementEditorDuration,
  ): {
    target: StaticCharacterScalarKey;
    operation: ScalarEnhancementOperation;
    amount: EnhancementTemplateAmount;
    duration: CharacterCustomContentEnhancementEditorDuration;
  } {
    if (!record) {
      return {
        target: CHARACTER_SINGLETON_SCALAR_DEFINITIONS[0].key,
        operation: 'add',
        amount: { kind: 'fixed', value: 1 },
        duration: defaultDuration,
      };
    }
    const effect = record.effects[0];
    return {
      target: this.#readStaticTarget(effect?.target),
      operation: effect?.operation ?? 'add',
      amount: effect?.amount ?? { kind: 'fixed', value: 1 },
      duration: record.duration.kind,
    };
  }

  #createEnhancementEditorFields(
    capabilities: EnhancementTemplateCapabilities,
    contextualDuration: CharacterCustomContentEnhancementEditorDuration,
  ): CharacterCustomContentEnhancementEditorModel['fields'] {
    const operations = capabilities.operations;
    const amountKinds = capabilities.amountKinds.filter((kind) => AMOUNT_KIND_ALLOWLIST.has(kind));
    const durationKinds = new Set<CharacterCustomContentEnhancementEditorDuration>(
      capabilities.contributionDurations,
    );
    durationKinds.add(contextualDuration);
    return {
      targetOptions: CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => ({
        value: definition.key,
        label: definition.displayName,
      })),
      operationOptions: createOperationOptions(operations),
      amountKindOptions: amountKinds.map((value) => ({
        value,
        label: value === 'dice' ? 'Dice' : 'Fixed',
      })),
      dieSizeOptions: capabilities.dieSizes.map((value) => ({
        value: String(value),
        label: `d${String(value)}`,
      })),
      durationOptions: createOptions([...durationKinds]),
      targetMetadata: CHARACTER_SINGLETON_SCALAR_DEFINITIONS.map((definition) => ({
        target: definition.key,
        displayName: definition.displayName,
        category: definition.category,
        operations: [...operations],
        amountKinds: [...amountKinds],
      })),
    };
  }

  #readStaticTarget(value: unknown): StaticCharacterScalarKey {
    if (typeof value === 'string') {
      const definition = CharacterScalarDefinition.tryFromKey(value);
      if (definition?.isSingleton()) {
        return definition.key;
      }
    }
    return CHARACTER_SINGLETON_SCALAR_DEFINITIONS[0].key;
  }

  deleteCustomRecord(recordId: string | null | undefined): boolean {
    const reference = this.getCustomRecordById(recordId);
    if (!reference) {
      return false;
    }
    const descriptor = this.#customContentKindRegistry[reference.kind];
    descriptor.deleteCleanup(reference.record);
    this.#replaceCollection(
      descriptor.collection,
      descriptor.getCollection().filter((record) => record.id !== reference.record.id),
    );
    return true;
  }

  #normalizeWeaponRecord(
    input: CharacterCustomContentCreateWeaponInput,
    existing?: CharacterCustomWeapon,
  ): CharacterCustomWeapon {
    const name = requireNonEmptyString(input.name, 'Weapon name');
    return {
      id: existing?.id ?? this.#createUniqueId(input.id, name),
      name,
      ...this.#optionalDescription(input.description ?? existing?.description),
      slot: requireChoice(input.slot, WEAPON_SLOT_OPTIONS, 'Weapon slot'),
      attackTrait: normalizeWeaponAttackTrait(input.attackTrait),
      range: requireChoice(input.range, WEAPON_RANGE_OPTIONS, 'Weapon range'),
      damage: normalizeWeaponDamage(input.damage),
      burden: requireChoice(input.burden, WEAPON_BURDEN_OPTIONS, 'Weapon burden'),
      tier: requireInteger(input.tier, 'Weapon tier', 1),
      ...this.#optionalEnhancements(input.enhancements ?? existing?.enhancements),
    };
  }

  #normalizeArmorRecord(
    input: CharacterCustomContentCreateArmorInput,
    existing?: CharacterCustomArmor,
  ): CharacterCustomArmor {
    const name = requireNonEmptyString(input.name, 'Armor name');
    return {
      id: existing?.id ?? this.#createUniqueId(input.id, name),
      name,
      ...this.#optionalDescription(input.description ?? existing?.description),
      baseThresholds: this.#normalizeArmorThresholds(input.baseThresholds),
      armorScore: requireInteger(input.armorScore, 'Armor score'),
      armorSlots: requireInteger(input.armorSlots, 'Armor slots'),
      tier: requireInteger(input.tier, 'Armor tier', 1),
      ...this.#optionalEnhancements(input.enhancements ?? existing?.enhancements),
    };
  }

  #normalizeArmorThresholds(input: CharacterCustomArmorThresholds): CharacterCustomArmorThresholds {
    return {
      minor: requireInteger(input?.minor, 'Minor threshold'),
      major: requireInteger(input?.major, 'Major threshold'),
      severe: requireInteger(input?.severe, 'Severe threshold'),
    };
  }

  #normalizeItemRecord(
    input: CharacterCustomContentCreateItemInput,
    existing?: CharacterCustomItem,
  ): CharacterCustomItem {
    const name = requireNonEmptyString(input.name, 'Item name');
    return {
      id: existing?.id ?? this.#createUniqueId(input.id, name),
      name,
      itemType: requireChoice(input.itemType, ITEM_TYPE_OPTIONS, 'Item type'),
      text: normalizeOptionalString(input.description ?? input.text ?? existing?.text) ?? '',
      ...this.#optionalEnhancements(input.enhancements ?? existing?.enhancements),
    };
  }

  #normalizeEffectRecord(
    input: CharacterCustomContentCreateEffectInput,
    existing?: CharacterCustomEffect,
  ): CharacterCustomEffect {
    const name = requireNonEmptyString(input.sourceLabel ?? existing?.name, 'Effect name');
    const id = existing?.id ?? this.#createUniqueId(input.id, name);
    return {
      id,
      name,
      ...this.#optionalDescription(input.description ?? existing?.description),
      ...this.#normalizeEffectSource(input, existing, id),
      sourceLabel: name,
      ...this.#optionalEnhancements(input.enhancements ?? existing?.enhancements),
    };
  }

  #normalizeEffectSource(
    input: CharacterCustomContentCreateEffectInput,
    existing: CharacterCustomEffect | undefined,
    id: string,
  ): Pick<CharacterCustomEffect, 'sourceKind' | 'sourceId'> & {
    sourceDetailLabel?: string;
    appliedAtLevel?: number;
  } {
    return {
      sourceKind: this.#readEffectSourceKind(input, existing),
      sourceId: this.#readEffectSourceId(input, existing, id),
      ...this.#readEffectOptionalSourceMetadata(input, existing),
    };
  }

  #readEffectSourceKind(
    input: CharacterCustomContentCreateEffectInput,
    existing?: CharacterCustomEffect,
  ): string {
    return existing?.sourceKind ?? normalizeOptionalString(input.sourceKind) ?? 'custom-content';
  }

  #readEffectSourceId(
    input: CharacterCustomContentCreateEffectInput,
    existing: CharacterCustomEffect | undefined,
    id: string,
  ): string {
    return existing?.sourceId ?? normalizeOptionalString(input.sourceId) ?? id;
  }

  #readEffectOptionalSourceMetadata(
    input: CharacterCustomContentCreateEffectInput,
    existing?: CharacterCustomEffect,
  ): { sourceDetailLabel?: string; appliedAtLevel?: number } {
    const sourceDetailLabel = normalizeOptionalString(
      existing?.sourceDetailLabel ?? input.sourceDetailLabel,
    );
    const appliedAtLevel = existing?.appliedAtLevel ?? input.appliedAtLevel;
    return {
      ...(sourceDetailLabel ? { sourceDetailLabel } : {}),
      ...(typeof appliedAtLevel === 'number'
        ? { appliedAtLevel: requireInteger(appliedAtLevel, 'Applied level', 1) }
        : {}),
    };
  }

  #createEffectInput(
    input: CharacterCustomContentEffectAuthoringInput,
    existing?: CharacterCustomEffect,
    requestedId?: string,
  ): CharacterCustomContentCreateEffectInput {
    return {
      id: existing?.id ?? requestedId,
      sourceLabel: requireNonEmptyString(input.name, 'Effect name'),
      description: normalizeOptionalString(input.description),
      sourceKind: existing?.sourceKind,
      sourceId: existing?.sourceId,
      sourceDetailLabel: existing?.sourceDetailLabel,
      appliedAtLevel: existing?.appliedAtLevel,
      enhancements: this.createEquipmentEnhancementsFromEditors('effect', input.enhancements),
    };
  }

  #optionalDescription(value: unknown): { description?: string } {
    const description = normalizeOptionalString(value);
    return description ? { description } : {};
  }

  #optionalEnhancements(
    records: unknown,
  ): { enhancements?: CharacterCustomEquipmentEnhancement[] } {
    const enhancements = this.#enhancementManager.normalizeEnhancementTemplateRecords(records);
    return enhancements ? { enhancements } : {};
  }

  #createUniqueId(
    requestedId: string | undefined,
    name: string,
    reservedIds: ReadonlySet<string> = new Set(),
  ): string {
    const ids = new Set([...this.#getAllRecordIds(), ...reservedIds]);
    const requested = normalizeOptionalString(requestedId);
    if (requested && CUSTOM_CONTENT_ID_PATTERN.test(requested) && !ids.has(requested)) {
      return requested;
    }
    const base = createGeneratedId(name);
    if (!ids.has(base)) {
      return base;
    }
    let suffix = 2;
    while (ids.has(`${base}-${String(suffix)}`)) {
      suffix += 1;
    }
    return `${base}-${String(suffix)}`;
  }

  #getAllRecordIds(): string[] {
    const content = this.getCustomContent();
    return [
      ...content.weapons.map((record) => record.id),
      ...content.armor.map((record) => record.id),
      ...content.items.map((record) => record.id),
      ...content.effects.map((record) => record.id),
    ];
  }

  #replaceRecord(
    collection: CustomContentCollectionKey,
    record: CharacterCustomContentRecord,
  ): void {
    const records = this.#getCollection(collection).map((entry) => (
      entry.id === record.id ? record : entry
    ));
    this.#replaceCollection(collection, records);
  }

  #replaceCollection(
    collection: CustomContentCollectionKey,
    records: CharacterCustomContentRecord[],
  ): void {
    const next = {
      ...this.getCustomContent(),
      [collection]: records,
    } as CharacterCustomContentState;
    this.commitSliceValueIfChanged(next);
  }

  #getCollection(collection: CustomContentCollectionKey): CharacterCustomContentRecord[] {
    return clone(this.getCustomContent()[collection]);
  }

  #requireUniqueRecordIds(records: CharacterCustomContentRecord[]): void {
    const ids = new Set<string>();
    for (const record of records) {
      if (ids.has(record.id)) {
        throw new Error(`Duplicate custom content id: ${record.id}.`);
      }
      ids.add(record.id);
    }
  }

  #cleanupRemovedEffects(current: CharacterCustomEffect[], next: CharacterCustomEffect[]): void {
    const nextIds = new Set(next.map((effect) => effect.id));
    const groups = new Map<string, Set<string>>();
    for (const effect of current.filter((entry) => !nextIds.has(entry.id))) {
      const sourceKind = effect.sourceKind ?? 'custom-content';
      const ids = groups.get(sourceKind) ?? new Set<string>();
      for (const sourceId of this.#getEffectSourceIds(effect)) {
        ids.add(sourceId);
      }
      groups.set(sourceKind, ids);
    }
    for (const [sourceKind, sourceIds] of groups) {
      this.#enhancementManager.removeRequestsAndContributionsBySource(sourceKind, [...sourceIds]);
    }
  }

  #getEquipmentDeleteReferences(
    kind: CustomEquipmentContentKind,
    recordId: string,
  ): CharacterCustomContentDeleteReference[] {
    const equipment = this.characterManager.getEquipmentState();
    const readers: Record<CustomEquipmentContentKind, () => CharacterCustomContentDeleteReference[]> = {
      weapon: () => this.#createDeleteReferences([
        ['equipment:available-weapon', equipment.availableWeaponIds.filter((id) => id === recordId).length],
        ['equipment:equipped-primary-weapon', equipment.equipped.primaryWeaponId === recordId ? 1 : 0],
        ['equipment:equipped-secondary-weapon', equipment.equipped.secondaryWeaponId === recordId ? 1 : 0],
      ]),
      armor: () => this.#createDeleteReferences([
        ['equipment:available-armor', equipment.availableArmors.filter((entry) => entry.armorId === recordId).length],
        ['equipment:equipped-armor', equipment.equipped.armorId === recordId ? 1 : 0],
      ]),
      item: () => this.#createDeleteReferences([
        ['equipment:available-item', equipment.availableItems
          .filter((entry) => entry.itemId === recordId)
          .reduce((sum, entry) => sum + entry.quantity, 0)],
      ]),
    };
    return readers[kind]();
  }

  #getEffectDeleteReferences(record: CharacterCustomEffect): CharacterCustomContentDeleteReference[] {
    const sourceKind = record.sourceKind ?? 'custom-content';
    const sourceIds = this.#getEffectSourceIds(record);
    const state = this.#enhancementManager.getSnapshot();
    return this.#createDeleteReferences([
      ['derived-data:request', state.requests
        .filter((entry) => entry.sourceKind === sourceKind && sourceIds.has(entry.sourceId)).length],
      ['derived-data:contribution', state.contributions
        .filter((entry) => entry.sourceKind === sourceKind && sourceIds.has(entry.sourceId)).length],
    ]);
  }

  #createDeleteReferences(
    entries: Array<[CharacterCustomContentDeleteReference['kind'], number]>,
  ): CharacterCustomContentDeleteReference[] {
    return entries.flatMap(([kind, count]) => count > 0 ? [{ kind, count }] : []);
  }

  #cleanupEffectReferences(record: CharacterCustomEffect): void {
    this.#enhancementManager.removeRequestsAndContributionsBySource(
      record.sourceKind ?? 'custom-content',
      [...this.#getEffectSourceIds(record)],
    );
  }

  #getEffectSourceIds(record: CharacterCustomEffect): Set<string> {
    const sourceIds = new Set([record.id]);
    const sourceId = normalizeOptionalString(record.sourceId);
    if (sourceId) {
      sourceIds.add(sourceId);
    }
    return sourceIds;
  }
}
