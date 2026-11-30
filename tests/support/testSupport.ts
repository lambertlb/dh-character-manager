import { createSyntheticPack } from './syntheticPack.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getClassFeatureDisplayCopy,
  getHeritageFeatureDisplayCopy,
  getHeritageSummaryFeatures,
  getNavigationGateState,
  getSubclassSummaryFeatures,
  readClassViewCatalog,
  readHeritageViewCatalog,
  readTraitViewCatalog,
  readEquipmentViewCatalog,
  readStartingItemsPanelModel,
  createCustomContentMessage,
  createEquipmentMessage,
  createLevelingMessage,
  createExperienceModifierInfoPanelContent,
  createExperiencesMessage,
  createDomainCardsMessage,
  createTraitsMessage,
  createEquipmentModeContextKey,
  filterDomainCardEntries,
  getEquipmentModeOptions,
  filterEquipmentCatalogEntries,
  resolveEquipmentMode,
  resolveEquipmentModeForContextChange,
  sortDomainCardEntries,
  sortEquipmentCatalogEntries,
  shouldShowStartingItemsMode,
  updateStartingSuggestedGearSelection,
  updateStartingItemChoiceSelection,
  getTraitSuggestionPreviewText,
  formatTraitContributionLine,
  formatTraitContributionProvenanceLine,
  formatTraitContributionSourceLabel,
  createTraitInfoPanelContent,
  createAppInfoControl,
  createAppInfoPanel,
  createAppInfoPanelContentFromDetailModel,
  createDirtyStateController,
  createFilterControl,
  createInfoControl,
  createNumberStepper,
  createSelectionController,
  createSharedTable,
  openAppInfoPanel,
  shouldSelectTraitRowFromClickTarget,
  resolveAllowedActiveViewId,
} from '../../src/app/createAppShell.ts';
import { createAppManagers } from '../../src/app/createAppManagers.ts';
import { readClassFeatureModulePackReadModel } from '../../src/app/classFeatureModulePackReadModel.ts';
import { createAppEventBus } from '../../src/app/events/createAppEventBus.ts';
import { readLevelingPackReadModel } from '../../src/app/packReadModels.ts';
import { CharacterManager } from '../../src/app/managers/CharacterManager.ts';
import { ClassManager } from '../../src/app/managers/ClassManager.ts';
import { DerivedDataManager } from '../../src/app/managers/DerivedDataManager.ts';
import { DomainCardsManager } from '../../src/app/managers/DomainCardsManager.ts';
import { EquipmentManager } from '../../src/app/managers/EquipmentManager.ts';
import { ExperiencesManager } from '../../src/app/managers/ExperiencesManager.ts';
import { HeritageManager } from '../../src/app/managers/HeritageManager.ts';
import { LevelingManager } from '../../src/app/managers/LevelingManager.ts';
import { ClassFeatureManager } from '../../src/app/managers/ClassFeatureManager.ts';
import { DiceResolutionManager } from '../../src/app/managers/DiceResolutionManager.ts';
import { SettingsManager } from '../../src/app/managers/SettingsManager.ts';
import { TraitsManager } from '../../src/app/managers/TraitsManager.ts';

import type {
  CharacterClassState,
  CharacterEquipmentState,
  CharacterStartingEquipmentEntry,
  CharacterHeritageState,
  CharacterState,
  LevelingTierDefinition,
  PackState,
} from '../../src/app/types.ts';

function createManagers(readPack: () => Record<string, unknown> = readRuntimePack) {
  let activePackData: Record<string, unknown> | null = null;
  const resolveActivePackData = () => {
    activePackData ??= readPack();
    return activePackData;
  };
  const eventBus = createAppEventBus();
  const characterManager = new CharacterManager({ eventBus });
  const derivedDataManager = new DerivedDataManager({
    eventBus,
    characterManager,
    baseScalarSource: characterManager,
  });
  const experiencesManager = new ExperiencesManager({
    eventBus,
    characterManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
  });
  const diceResolutionManager = new DiceResolutionManager();
  const classManager = new ClassManager({
    characterManager,
    enhancementManager: derivedDataManager,
    packManager: {
      getClassPackReadModel: () => readClassViewCatalog(resolveActivePackData()),
    },
  });
  const levelingTiers = () => readLevelingPackReadModel(resolveActivePackData()).tiers;
  const levelingManager = new LevelingManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    packManager: {
      isPackLoaded: () => true,
      getClassPackReadModel: () => readClassViewCatalog(resolveActivePackData()),
      getClassFeatureModulePackReadModel: (classState, cardOwnership) => (
        readClassFeatureModulePackReadModel(resolveActivePackData(), classState, cardOwnership)
      ),
    },
    resolveLevelingTiers: levelingTiers,
  });
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
  });
  const equipmentManager = new EquipmentManager({
    characterManager,
    classManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    packManager: {
      getClassPackReadModel: () => readClassViewCatalog(resolveActivePackData()),
    },
    classFeatureManager,
    diceResolutionManager,
    resolveActivePackData,
  });
  const heritageManager = new HeritageManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    resolveActivePackData,
    resolveAncestryFeatureIds: (ancestryId) => {
      switch (ancestryId) {
        case 'human':
          return ['human.adaptable', 'human.versatile'];
        case 'elf':
          return ['elf.swift', 'elf.graceful'];
        case 'orc':
          return ['orc.mighty', 'orc.tenacious'];
        default:
          return [];
      }
    },
  });
  const traitsManager = new TraitsManager({
    characterManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    resolveSuggestedTraits: () => {
      switch (characterManager.getClassState().primary.classId) {
        case 'guardian':
          return {
            agility: 0,
            strength: 2,
            finesse: -1,
            instinct: 1,
            presence: 0,
            knowledge: -1,
          };
        case 'bard':
          return {
            agility: 0,
            strength: -1,
            finesse: 1,
            instinct: 0,
            presence: 2,
            knowledge: 1,
          };
        default:
          return null;
      }
    },
  });
  const domainCardsManager = new DomainCardsManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    resolveActivePackData,
  });
  characterManager.createNewCharacter('Test Character', {
    id: 'daggerheart-core',
    name: 'DaggerHeart Core',
    version: '1.0.0',
    description: '',
    source: { kind: 'file', label: 'daggerheart-core.pack.json' },
    counts: {},
  });

  return {
    eventBus,
    characterManager,
    experiencesManager,
    classManager,
    classFeatureManager,
    diceResolutionManager,
    domainCardsManager,
    derivedDataManager,
    heritageManager,
    traitsManager,
    equipmentManager,
    levelingManager,
  };
}

function createSettingsManagerForAccessTests({
  pack,
  character,
  isPackLoaded = pack.activePack !== null && pack.status !== 'loading' && pack.status !== 'error',
  isCharacterLoaded = character.status === 'ready' && character.source !== null,
  hasPrimaryClassSelected = typeof character.document.build.classState.primary.classId === 'string'
    && character.document.build.classState.primary.classId.length > 0,
  hasPrimarySubclassSelected = typeof character.document.build.classState.primary.subclassId === 'string'
    && character.document.build.classState.primary.subclassId.length > 0,
  hasSelectedClassAndSubclass = hasPrimaryClassSelected && hasPrimarySubclassSelected,
}: {
  pack: PackState;
  character: CharacterState;
  isPackLoaded?: boolean;
  isCharacterLoaded?: boolean;
  hasPrimaryClassSelected?: boolean;
  hasPrimarySubclassSelected?: boolean;
  hasSelectedClassAndSubclass?: boolean;
}): SettingsManager {
  return new SettingsManager({
    eventBus: createAppEventBus(),
    packManager: {
      getSnapshot: () => pack,
      isPackLoaded: () => isPackLoaded,
      loadPackFromFile: async () => undefined,
    } as never,
    characterManager: {
      getSnapshot: () => character,
      isCharacterLoaded: () => isCharacterLoaded,
      getClassState: () => character.document.build.classState,
      replaceClassState: () => character,
      getHeritageState: () => character.document.build.heritage,
      replaceHeritageState: () => character,
      getTraitState: () => character.document.runtime.profiles[0]?.base.traits,
      getPrimaryRuntimeProfileBase: () => character.document.runtime.profiles[0]?.base,
      replaceTraitState: () => character,
      getBaseTraitValue: (traitId) => character.document.runtime.profiles[0]?.base.traits[traitId],
      hasPrimaryClassSelected: () => hasPrimaryClassSelected,
      hasPrimarySubclassSelected: () => hasPrimarySubclassSelected,
      hasSelectedClassAndSubclass: () => hasSelectedClassAndSubclass,
      isMixedAncestryEnabled: () => character.document.build.heritage.ancestryMode === 'mixed',
      hasPrimaryAncestrySelected: () => typeof character.document.build.heritage.primaryAncestryId === 'string'
        && character.document.build.heritage.primaryAncestryId.length > 0,
      hasSecondaryAncestrySelected: () => typeof character.document.build.heritage.secondaryAncestryId === 'string'
        && character.document.build.heritage.secondaryAncestryId.length > 0,
      hasCommunitySelected: () => typeof character.document.build.heritage.communityId === 'string'
        && character.document.build.heritage.communityId.length > 0,
      getAdvancementState: () => character.document.advancement,
      replaceAdvancementState: () => character,
      getDerivedDataRequests: () => character.document.enhancements.requests,
      replaceDerivedDataRequests: () => character,
      getDerivedDataContributions: () => character.document.enhancements.contributions,
      replaceDerivedDataContributions: () => character,
      importCharacterFromFile: async () => undefined,
      exportCurrentCharacter: () => ({
        fileName: 'test.json',
        content: '{}',
      }),
      createNewCharacter: () => undefined,
    } as never,
    classFeatureManager: {
      getAlternateFormReadModels: () => [],
    },
  });
}

function createCharacterStateForAccessTests(build: Record<string, unknown>, overrides: Partial<CharacterState> = {}): CharacterState {
  const classState = build.classState && typeof build.classState === 'object'
    ? build.classState as Record<string, unknown>
    : {};
  const primary = classState.primary && typeof classState.primary === 'object'
    ? classState.primary as Record<string, unknown>
    : {};
  const secondary = classState.secondary && typeof classState.secondary === 'object'
    ? classState.secondary as Record<string, unknown>
    : {};
  const heritageState = build.heritage && typeof build.heritage === 'object'
    ? build.heritage as Record<string, unknown>
    : {};
  const equipmentState = build.equipment && typeof build.equipment === 'object'
    ? build.equipment as Record<string, unknown>
    : {};
  const equippedState = equipmentState.equipped && typeof equipmentState.equipped === 'object'
    ? equipmentState.equipped as Record<string, unknown>
    : {};
  const selectedAncestryFeatureIds = Array.isArray(heritageState.selectedAncestryFeatureIds)
    ? heritageState.selectedAncestryFeatureIds.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const availableWeaponIds = Array.isArray(equipmentState.availableWeaponIds)
    ? equipmentState.availableWeaponIds.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const availableArmorIds = Array.isArray(equipmentState.availableArmorIds)
    ? equipmentState.availableArmorIds.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const availableItems = Array.isArray(equipmentState.availableItems)
    ? equipmentState.availableItems.flatMap((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return [];
      }

      const itemRecord = entry as Record<string, unknown>;

      return typeof itemRecord.itemId === 'string' && typeof itemRecord.quantity === 'number'
        ? [{ itemId: itemRecord.itemId, quantity: itemRecord.quantity }]
        : [];
    })
    : [];
  const activeNonSlotWeaponIds = Array.isArray(equippedState.activeNonSlotWeaponIds)
    ? equippedState.activeNonSlotWeaponIds.filter((entry): entry is string => typeof entry === 'string')
    : [];

  return {
    document: {
      schemaVersion: 1,
      metadata: {
        name: 'Navigation Gate Test',
        packId: 'core',
        packName: 'Core',
        packVersion: '1.0.0',
        packSourceLabel: 'Local file',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      build: {
        ...build,
        classState: {
          primary: {
            ...(typeof build.classId === 'string' ? { classId: build.classId } : {}),
            ...(typeof build.subclassId === 'string' ? { subclassId: build.subclassId } : {}),
            ...primary,
            slot: 'primary',
            source: 'base',
          },
          secondary: {
            ...secondary,
            slot: 'secondary',
            source: 'multiclass',
            enabled: typeof secondary.enabled === 'boolean' ? secondary.enabled : false,
          },
        },
        heritage: {
          ancestryMode: heritageState.ancestryMode === 'mixed' ? 'mixed' : 'standard',
          ...(typeof heritageState.primaryAncestryId === 'string' ? { primaryAncestryId: heritageState.primaryAncestryId } : {}),
          ...(typeof heritageState.secondaryAncestryId === 'string' ? { secondaryAncestryId: heritageState.secondaryAncestryId } : {}),
          ...(typeof heritageState.communityId === 'string' ? { communityId: heritageState.communityId } : {}),
          selectedAncestryFeatureIds,
        },
        equipment: {
          availableWeaponIds,
          availableArmorIds,
          availableItems,
          equipped: {
            ...(typeof equippedState.primaryWeaponId === 'string' ? { primaryWeaponId: equippedState.primaryWeaponId } : {}),
            ...(typeof equippedState.secondaryWeaponId === 'string' ? { secondaryWeaponId: equippedState.secondaryWeaponId } : {}),
            ...(typeof equippedState.armorId === 'string' ? { armorId: equippedState.armorId } : {}),
            activeNonSlotWeaponIds,
          },
        },
      },
      advancement: {
        level: 1,
        tierStates: {},
        history: [],
        multiclass: {
          availableSlots: 0,
          claimedSlots: 0,
          claims: [],
        },
      },
      enhancements: {
        requests: [],
        contributions: [],
      },
      runtime: {
        profiles: [{
          id: 'primary',
          kind: 'character',
          label: 'Normal',
          base: {
            sourceKind: 'character',
            traits: {},
            combat: {},
            resources: {},
          },
          playState: {
            markedHitPoints: 0,
            markedStress: 0,
            markedArmorSlots: 0,
            hope: 0,
          },
          progression: {
            selectedOptionIds: [],
            resolvedRequestIds: [],
            contributionIds: [],
          },
        }],
      },
      play: {},
      notes: {
        text: '',
      },
    },
    status: 'ready',
    source: {
      kind: 'file',
      label: 'Navigation Gate Test',
    },
    error: null,
    message: null,
    ...overrides,
  };
}

function createPackStateForAccessTests(overrides: Partial<PackState> = {}): PackState {
  return {
    status: 'ready',
    activePack: {
      id: 'core',
      name: 'Core',
      version: '1.0.0',
      description: 'Core pack',
      source: {
        kind: 'file',
        label: 'Local file',
      },
      counts: {},
    },
    activePackData: null,
    importedFile: null,
    error: null,
    message: null,
    ...overrides,
  };
}

const TIERS: LevelingTierDefinition[] = [
  {
    tier: 2,
    levelRange: [2, 4],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: false,
    options: [
      {
        id: 'stress-slots',
        kind: 'stress-slot',
        text: 'Permanently gain one Stress slot.',
      },
      {
        id: 'trait-bonuses',
        kind: 'trait-bonus',
        text: 'Gain a +1 bonus to two unmarked character traits and mark them.',
      },
    ],
  },
];

const TIER = TIERS[0];
const STRESS_OPTION = TIER.options[0];
const TRAIT_OPTION = TIER.options[1];

const EXPERIENCE_BONUS_TIERS: LevelingTierDefinition[] = [
  {
    tier: 2,
    levelRange: [2, 4],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: false,
    options: [
      {
        id: 'experience-bonus',
        kind: 'experience-bonus',
        text: 'Permanently gain a +1 bonus to two Experiences.',
      },
    ],
  },
];

const EXPERIENCE_BONUS_TIER = EXPERIENCE_BONUS_TIERS[0];
const EXPERIENCE_BONUS_OPTION = EXPERIENCE_BONUS_TIER.options[0];

const MULTICLASS_TIERS: LevelingTierDefinition[] = [
  {
    tier: 3,
    levelRange: [5, 7],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: false,
    options: [
      {
        id: 'multiclass',
        kind: 'multiclass',
        text: 'Gain access to a secondary class.',
      },
    ],
  },
  {
    tier: 4,
    levelRange: [8, 10],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: true,
    options: [
      {
        id: 'subclass-upgrade',
        kind: 'subclass-upgrade',
        text: 'Take an upgraded subclass card.',
      },
    ],
  },
];

const MULTICLASS_TIER_TWO = MULTICLASS_TIERS[0];
const MULTICLASS_TIER_THREE = MULTICLASS_TIERS[1];
const MULTICLASS_OPTION = MULTICLASS_TIER_TWO.options[0];

const MULTICLASS_CONFLICT_TIERS: LevelingTierDefinition[] = [
  {
    tier: 3,
    levelRange: [5, 7],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: false,
    options: [
      {
        id: 'multiclass',
        kind: 'multiclass',
        text: 'Gain access to a secondary class.',
      },
      {
        id: 'subclass-upgrade',
        kind: 'subclass-upgrade',
        text: 'Take an upgraded subclass card.',
      },
    ],
  },
  {
    tier: 4,
    levelRange: [8, 10],
    choiceCaption: 'Choose options from the list.',
    chooseCount: 2,
    allowPreviousTierOptions: true,
    options: [
      {
        id: 'multiclass',
        kind: 'multiclass',
        text: 'Gain access to a secondary class.',
      },
      {
        id: 'subclass-upgrade',
        kind: 'subclass-upgrade',
        text: 'Take an upgraded subclass card.',
      },
    ],
  },
];

const MULTICLASS_CONFLICT_TIER_THREE = MULTICLASS_CONFLICT_TIERS[0];
const MULTICLASS_CONFLICT_TIER_FOUR = MULTICLASS_CONFLICT_TIERS[1];
const MULTICLASS_CONFLICT_TIER_THREE_MULTICLASS = MULTICLASS_CONFLICT_TIER_THREE.options[0];
const MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS = MULTICLASS_CONFLICT_TIER_THREE.options[1];
const MULTICLASS_CONFLICT_TIER_FOUR_MULTICLASS = MULTICLASS_CONFLICT_TIER_FOUR.options[0];
const MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS = MULTICLASS_CONFLICT_TIER_FOUR.options[1];
const PROJECT_ROOT = process.cwd();

function getState(managers: ReturnType<typeof createManagers>) {
  return managers.characterManager.getSnapshot().document;
}

class MemoryLocalStorage {
  private readonly entries = new Map<string, string>();

  getItem(key: string): string | null {
    return this.entries.has(key) ? this.entries.get(key) ?? null : null;
  }

  setItem(key: string, value: string): void {
    this.entries.set(key, String(value));
  }

  removeItem(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}

function installWindow(localStorage = new MemoryLocalStorage()): { localStorage: MemoryLocalStorage; restore: () => void } {
  const previousWindow = Reflect.get(globalThis, 'window');
  Reflect.set(globalThis, 'window', { localStorage });

  return {
    localStorage,
    restore: () => {
      if (typeof previousWindow === 'undefined') {
        Reflect.deleteProperty(globalThis, 'window');
        return;
      }

      Reflect.set(globalThis, 'window', previousWindow);
    },
  };
}

function createCharacterFile(content: string): File {
  return {
    name: 'character-import.dhchar.json',
    text: async () => content,
  } as File;
}

function createPackFile(content: string): File {
  return {
    name: 'daggerheart-core.pack.json',
    text: async () => content,
  } as File;
}

function createRuntimePackFile(): File {
  return createPackFile(readRuntimePackText());
}

class FakeDomElement {
  readonly tagName: string;
  className = '';
  dataset: Record<string, string> = {};
  children: FakeDomElement[] = [];
  parentElement: FakeDomElement | null = null;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, ((event: unknown) => void)[]>();
  disabled = false;
  checked = false;
  selected = false;
  type = '';
  accept = '';
  value = '';
  title = '';
  files: File[] | null = null;
  scrollTop = 0;
  scrollLeft = 0;
  hidden = false;
  private ownTextContent = '';

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  get classList() {
    return {
      add: (...classNames: string[]) => {
        const next = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const className of classNames) {
          next.add(className);
        }
        this.className = Array.from(next).join(' ');
      },
      remove: (...classNames: string[]) => {
        const blocked = new Set(classNames);
        this.className = this.className
          .split(/\s+/)
          .filter((className) => className && !blocked.has(className))
          .join(' ');
      },
    };
  }

  get textContent(): string {
    return `${this.ownTextContent}${this.children.map((child) => child.textContent).join('')}`;
  }

  set textContent(value: string) {
    this.ownTextContent = value;
    this.children = [];
  }

  append(...nodes: unknown[]): void {
    for (const node of nodes) {
      if (node instanceof FakeDomElement) {
        node.parentElement = this;
        this.children.push(node);
      } else if (typeof node === 'string') {
        const textNode = new FakeDomElement('#text');
        textNode.textContent = node;
        textNode.parentElement = this;
        this.children.push(textNode);
      }
    }
  }

  replaceChildren(...nodes: unknown[]): void {
    for (const child of this.children) {
      child.parentElement = null;
    }

    this.children = [];
    this.ownTextContent = '';
    this.append(...nodes);
  }

  removeChild(node: FakeDomElement): void {
    this.children = this.children.filter((child) => child !== node);
    node.parentElement = null;
  }

  remove(): void {
    this.parentElement?.removeChild(this);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  addEventListener(name: string, handler: (event: unknown) => void): void {
    const handlers = this.listeners.get(name) ?? [];
    handlers.push(handler);
    this.listeners.set(name, handlers);
  }

  dispatchEvent(name: string, event: unknown = {}): void {
    for (const handler of this.listeners.get(name) ?? []) {
      handler(event);
    }
  }

  click(): void {
    this.dispatchEvent('click');
  }
}

interface FakeCanvasDataUrlCall {
  mimeType: string;
  quality?: number;
  width: number;
  height: number;
}

class FakeCanvasElement extends FakeDomElement {
  width = 0;
  height = 0;
  readonly toDataUrlCalls: FakeCanvasDataUrlCall[] = [];
  private readonly createDataUrl?: (
    canvas: FakeCanvasElement,
    mimeType: string,
    quality?: number,
  ) => string;

  constructor(
    createDataUrl?: (
      canvas: FakeCanvasElement,
      mimeType: string,
      quality?: number,
    ) => string,
  ) {
    super('canvas');
    this.createDataUrl = createDataUrl;
  }

  getContext(contextId: string): { drawImage: () => void } | null {
    return contextId === '2d' ? { drawImage: () => undefined } : null;
  }

  toDataURL(mimeType: string, quality?: number): string {
    this.toDataUrlCalls.push({
      mimeType,
      quality,
      width: this.width,
      height: this.height,
    });
    return this.createDataUrl?.(this, mimeType, quality) ?? `data:${mimeType};base64,compressed`;
  }
}

function installFakeDocument(options: {
  createCanvasDataUrl?: (canvas: FakeCanvasElement, mimeType: string, quality?: number) => string;
} = {}): { restore: () => void; canvasElements: FakeCanvasElement[] } {
  const previousDocument = Reflect.get(globalThis, 'document');
  const body = new FakeDomElement('body');
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const canvasElements: FakeCanvasElement[] = [];

  Reflect.set(globalThis, 'document', {
    activeElement: null,
    body,
    addEventListener(name: string, handler: (event: unknown) => void) {
      const handlers = listeners.get(name) ?? [];
      handlers.push(handler);
      listeners.set(name, handlers);
    },
    removeEventListener(name: string, handler: (event: unknown) => void) {
      listeners.set(
        name,
        (listeners.get(name) ?? []).filter((candidate) => candidate !== handler),
      );
    },
    dispatchEvent(name: string, event: unknown = {}) {
      for (const handler of listeners.get(name) ?? []) {
        handler(event);
      }
    },
    createElement(tagName: string) {
      if (tagName === 'canvas') {
        const canvas = new FakeCanvasElement(options.createCanvasDataUrl);
        canvasElements.push(canvas);
        return canvas;
      }

      return new FakeDomElement(tagName);
    },
  });

  return {
    canvasElements,
    restore: () => {
      if (typeof previousDocument === 'undefined') {
        Reflect.deleteProperty(globalThis, 'document');
        return;
      }

      Reflect.set(globalThis, 'document', previousDocument);
    },
  };
}

function findFakeElement(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
): FakeDomElement | null {
  if (predicate(root)) {
    return root;
  }

  for (const child of root.children) {
    const match = findFakeElement(child, predicate);
    if (match) {
      return match;
    }
  }

  return null;
}

function findFakeElements(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
): FakeDomElement[] {
  const matches = predicate(root) ? [root] : [];

  for (const child of root.children) {
    matches.push(...findFakeElements(child, predicate));
  }

  return matches;
}

function readStoredCharacterCache(localStorage: MemoryLocalStorage) {
  const rawCache = localStorage.getItem('dhcm.character');
  assert.notEqual(rawCache, null);
  return JSON.parse(rawCache) as {
    schemaVersion: 1;
    document: {
      metadata: {
        updatedAt: string;
      };
      build: {
        classState: CharacterClassState;
        heritage: CharacterHeritageState;
        equipment: CharacterEquipmentState;
      };
    };
  };
}

// Integration runs use their verified fresh model. Offline units use only original test data.
let runtimePackTextCache: string | null = null;
let runtimePackCache: Record<string, unknown> | null = null;

function readRuntimePackText(): string {
  if (runtimePackTextCache === null) {
    runtimePackTextCache = JSON.stringify(createSyntheticPack());
  }

  return runtimePackTextCache;
}

function readCachedRuntimePack(): Record<string, unknown> {
  if (runtimePackCache === null) {
    runtimePackCache = JSON.parse(readRuntimePackText()) as Record<string, unknown>;
  }

  return runtimePackCache;
}

function readRuntimePack() {
  return structuredClone(readCachedRuntimePack()) as Record<string, unknown>;
}

function cloneRuntimePack() {
  return readRuntimePack();
}

function getPackClass(pack: Record<string, unknown>, classId: string) {
  const classes = pack.classes;
  assert.ok(Array.isArray(classes));
  const classRecord = classes.find((entry) => {
    return entry && typeof entry === 'object' && (entry as Record<string, unknown>).id === classId;
  });
  assert.ok(classRecord && typeof classRecord === 'object');
  return classRecord as Record<string, unknown>;
}

function getStartingInventory(classRecord: Record<string, unknown>) {
  const startingInventory = classRecord.startingInventory;
  assert.ok(startingInventory && typeof startingInventory === 'object');
  return startingInventory as Record<string, unknown>;
}

export {
  test,
  assert,
  spawnSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  tmpdir,
  join,
  fileURLToPath,
  getClassFeatureDisplayCopy,
  getHeritageFeatureDisplayCopy,
  getHeritageSummaryFeatures,
  getNavigationGateState,
  readLevelingPackReadModel,
  getSubclassSummaryFeatures,
  readClassViewCatalog,
  readHeritageViewCatalog,
  readTraitViewCatalog,
  readEquipmentViewCatalog,
  readStartingItemsPanelModel,
  createCustomContentMessage,
  createEquipmentMessage,
  createLevelingMessage,
  createExperienceModifierInfoPanelContent,
  createExperiencesMessage,
  createDomainCardsMessage,
  createTraitsMessage,
  createEquipmentModeContextKey,
  filterDomainCardEntries,
  getEquipmentModeOptions,
  filterEquipmentCatalogEntries,
  resolveEquipmentMode,
  resolveEquipmentModeForContextChange,
  sortDomainCardEntries,
  sortEquipmentCatalogEntries,
  shouldShowStartingItemsMode,
  updateStartingSuggestedGearSelection,
  updateStartingItemChoiceSelection,
  getTraitSuggestionPreviewText,
  formatTraitContributionLine,
  formatTraitContributionProvenanceLine,
  formatTraitContributionSourceLabel,
  createTraitInfoPanelContent,
  createAppInfoControl,
  createAppInfoPanel,
  createAppInfoPanelContentFromDetailModel,
  createInfoControl,
  createSharedTable,
  createSelectionController,
  createFilterControl,
  createNumberStepper,
  createDirtyStateController,
  openAppInfoPanel,
  shouldSelectTraitRowFromClickTarget,
  resolveAllowedActiveViewId,
  createAppManagers,
  createAppEventBus,
  CharacterManager,
  ClassManager,
  DerivedDataManager,
  DomainCardsManager,
  EquipmentManager,
  HeritageManager,
  LevelingManager,
  ClassFeatureManager,
  SettingsManager,
  TraitsManager,
  createManagers,
  createSettingsManagerForAccessTests,
  createCharacterStateForAccessTests,
  createPackStateForAccessTests,
  TIERS,
  TIER,
  STRESS_OPTION,
  TRAIT_OPTION,
  EXPERIENCE_BONUS_TIERS,
  EXPERIENCE_BONUS_TIER,
  EXPERIENCE_BONUS_OPTION,
  MULTICLASS_TIERS,
  MULTICLASS_TIER_TWO,
  MULTICLASS_TIER_THREE,
  MULTICLASS_OPTION,
  MULTICLASS_CONFLICT_TIERS,
  MULTICLASS_CONFLICT_TIER_THREE,
  MULTICLASS_CONFLICT_TIER_FOUR,
  MULTICLASS_CONFLICT_TIER_THREE_MULTICLASS,
  MULTICLASS_CONFLICT_TIER_THREE_SUBCLASS,
  MULTICLASS_CONFLICT_TIER_FOUR_MULTICLASS,
  MULTICLASS_CONFLICT_TIER_FOUR_SUBCLASS,
  PROJECT_ROOT,
  getState,
  MemoryLocalStorage,
  installWindow,
  createCharacterFile,
  createPackFile,
  createRuntimePackFile,
  FakeDomElement,
  installFakeDocument,
  findFakeElement,
  findFakeElements,
  readStoredCharacterCache,
  readRuntimePack,
  cloneRuntimePack,
  getPackClass,
  getStartingInventory,
};
