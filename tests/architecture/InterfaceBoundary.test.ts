import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { test, assert, PROJECT_ROOT } from '../support/testSupport.ts';

type SourceFile = {
  path: string;
  source: string;
};

type RecordBoundaryApproval = {
  path: string;
  reason: string;
  matches: RegExp[];
};

const SOURCE_ROOT = join(PROJECT_ROOT, 'src', 'app');
const MANAGER_CLASS_NAMES = [
  'PackManager',
  'CharacterManager',
  'ClassManager',
  'CustomContentManager',
  'DerivedDataManager',
  'EquipmentManager',
  'ExperiencesManager',
  'DomainCardsManager',
  'HeritageManager',
  'LevelingManager',
  'NotesManager',
  'ClassFeatureManager',
  'EffectsManager',
  'RestManager',
  'DiceResolutionManager',
  'CharacterSheetManager',
  'SettingsManager',
  'TraitsManager',
];

function readSource(path: string): string {
  return readFileSync(join(PROJECT_ROOT, path), 'utf8');
}

function readAppSources(directory = SOURCE_ROOT): SourceFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = join(directory, entry.name);

    if (entry.isDirectory()) {
      return readAppSources(absolutePath);
    }

    if (!entry.isFile() || !entry.name.endsWith('.ts')) {
      return [];
    }

    return [{
      path: relative(PROJECT_ROOT, absolutePath),
      source: readFileSync(absolutePath, 'utf8'),
    }];
  });
}

function declaration(source: string, name: string): string {
  return new RegExp(`export\\s+(?:interface|type)\\s+${name}\\b[\\s\\S]*?(?=\\nexport\\s+(?:interface|type)|\\n$)`)
    .exec(source)?.[0] ?? '';
}

function assertNoMatches(files: SourceFile[], pattern: RegExp, message: string): void {
  const matches = files.flatMap((file) => {
    const found = file.source.match(pattern) ?? [];
    return found.map((match) => `${file.path}: ${match}`);
  });

  assert.deepEqual(matches, [], message);
}

function findRecordBoundaryReason(
  approvals: RecordBoundaryApproval[],
  path: string,
  line: string,
): string | null {
  return approvals.find((approval) => (
    approval.path === path
      && approval.matches.some((pattern) => pattern.test(line))
  ))?.reason ?? null;
}

test('subclass card ownership reuses the canonical card owner and one partitioned read model', () => {
  const types = readSource('src/app/types.ts');
  const cardsManager = readSource('src/app/managers/DomainCardsManager.ts');
  const characterManager = readSource('src/app/managers/CharacterManager.ts');

  assert.match(types, /export interface DomainCardsOwnershipReadModel\s*{[\s\S]*ownedDomainCardIds: string\[\];[\s\S]*ownedSubclassCardIds: string\[\];[\s\S]*}/);
  assert.match(
    declaration(types, 'IDomainCardsManager'),
    /getOwnershipReadModel\(\): DomainCardsOwnershipReadModel;/,
  );
  assert.match(cardsManager, /extends CharacterSliceManager<CharacterCardsState>/);
  assert.doesNotMatch(types, /\bsubclassCards\b/);
  assert.doesNotMatch(characterManager, /\bsubclassCards\b/);
  assert.doesNotMatch(cardsManager, /\bsubclassCards\b/);
});

test('active subclass card details stay behind the canonical card owner and runtime owner interface', () => {
  const types = readSource('src/app/types.ts');
  const cardsManager = readSource('src/app/managers/DomainCardsManager.ts');
  const characterSheetManager = readSource('src/app/managers/CharacterSheetManager.ts');
  const managerFactory = readSource('src/app/createAppManagers.ts');
  const characterSheetView = readSource('src/app/views/characterSheetView.ts');
  const activeDetailDeclaration = declaration(types, 'ActiveSubclassCardDetailReadModel');
  const runtimeFeatureDeclaration = declaration(types, 'CharacterSheetFeatureSummaryReadModel');

  assert.match(activeDetailDeclaration, /extends DomainCardCatalogEntry\b/);
  assert.match(activeDetailDeclaration, /subclassSource: SubclassCardSource;/);
  assert.match(activeDetailDeclaration, /classId: string;/);
  assert.match(activeDetailDeclaration, /subclassId: string;/);
  assert.match(activeDetailDeclaration, /subclassName: string;/);
  assert.match(activeDetailDeclaration, /sourceLabel: string;/);
  assert.match(
    declaration(types, 'IDomainCardsManager'),
    /getActiveSubclassCardDetails\(\): ActiveSubclassCardDetailReadModel\[\];/,
  );
  assert.match(runtimeFeatureDeclaration, /sourceId\?: string;/);
  assert.match(runtimeFeatureDeclaration, /subclassSource\?: SubclassCardSource;/);
  assert.match(runtimeFeatureDeclaration, /sourceLabel\?: string;/);
  assert.match(cardsManager, /getActiveSubclassCardDetails\(\): ActiveSubclassCardDetailReadModel\[\]/);
  assert.match(characterSheetManager, /domainCardsManager: Pick<IDomainCardsManager,\s*'getActiveSubclassCardDetails'>/);
  assert.match(characterSheetManager, /getActiveSubclassCardDetails\(\)/);
  assert.doesNotMatch(characterSheetManager, /selectedSubclass\?\.features\.map/);
  assert.match(managerFactory, /domainCardsManager,/);
  assert.doesNotMatch(characterSheetView, /foundationCardId|upgradeCardIds/);
  assert.doesNotMatch(types, /subclass-card-details:(?:changed|updated)|activeSubclassCardsChanged/);
});

test('subclass upgrades reuse canonical request resolution events and rollback without a parallel workflow', () => {
  const types = readSource('src/app/types.ts');
  const levelingManager = readSource('src/app/managers/LevelingManager.ts');
  const derivedDataManager = readSource('src/app/managers/DerivedDataManager.ts');
  const cardsManager = readSource('src/app/managers/DomainCardsManager.ts');

  assert.match(derivedDataManager, /resolveRequest\(id: string, resolution: DerivedDataRequestResolution\)/);
  assert.match(levelingManager, /onDerivedDataRequestsChanged/);
  assert.match(cardsManager, /#enhancementManager\.getSnapshot\(\)\.requests/);
  assert.match(cardsManager, /#enhancementManager\.addRequest\(/);
  assert.doesNotMatch(types, /subclass-upgrade:(?:changed|resolved)|subclassUpgrade:(?:changed|resolved)/);
  assert.doesNotMatch(types, /resolveSubclassUpgrade|rollbackSubclassUpgrade|removeSubclassUpgrade/);
  assert.doesNotMatch(levelingManager, /replaceCardState/);
  assert.doesNotMatch(cardsManager, /getDerivedDataRequests\(/);
});

test('custom effects use the same enhancement collection model as custom weapons, armor, and items', () => {
  const typesSource = readSource('src/app/types.ts');
  const effectDeclaration = declaration(typesSource, 'CharacterCustomEffect');
  const createEffectInputDeclaration = declaration(typesSource, 'CharacterCustomContentCreateEffectInput');
  const effectAuthoringDeclaration = declaration(typesSource, 'CharacterCustomContentEffectAuthoringInput');

  assert.notEqual(effectDeclaration, '', 'CharacterCustomEffect should have a canonical declaration');
  assert.match(effectDeclaration, /extends CharacterCustomRecord\b/);
  assert.doesNotMatch(effectDeclaration, /extends EnhancementEntry\b/);
  assert.match(effectDeclaration, /enhancements\?: CharacterCustomEquipmentEnhancement\[\]/);

  assert.doesNotMatch(createEffectInputDeclaration, /\btarget:|\bmode:|\bvalue:|\bduration:/);
  assert.match(createEffectInputDeclaration, /enhancements\?: CharacterCustomEquipmentEnhancement\[\]/);
  assert.match(effectAuthoringDeclaration, /enhancements: CharacterCustomContentEquipmentEnhancementAuthoringInput\[\]/);
});

test('custom effects can contain multiple enhancements through editor and save models', () => {
  const typesSource = readSource('src/app/types.ts');
  const effectEditorEntryDeclaration = declaration(typesSource, 'CharacterCustomContentEffectEditorEntryModel');
  const customContentInterfaceDeclaration = declaration(typesSource, 'ICustomContentManager');

  assert.match(effectEditorEntryDeclaration, /enhancements: CharacterCustomContentEnhancementEditorModel\[\]/);
  assert.doesNotMatch(effectEditorEntryDeclaration, /\benhancement: CharacterCustomContentEnhancementEditorModel/);
  assert.match(customContentInterfaceDeclaration, /createCustomEffectFromEditor\(input: CharacterCustomContentEffectAuthoringInput\): CharacterCustomEffect/);
  assert.match(customContentInterfaceDeclaration, /replaceCustomEffectsFromEditor\(inputs: CharacterCustomContentEffectAuthoringInput\[\]\): CharacterCustomEffect\[\]/);
});

test('custom effect save and delete flows do not persist direct contribution fields on effect records', () => {
  const managerSource = readSource('src/app/managers/CustomContentManager.ts');
  const normalizeEffectRecord = /^  #normalizeEffectRecord\([\s\S]*?\n  \}/m.exec(managerSource)?.[0] ?? '';
  const createEffectEntry = /^  #createEffectEntryFromAuthoringInput\([\s\S]*?\n  \}/m.exec(managerSource)?.[0] ?? '';
  const cleanupEffectReferences = /^  #cleanupEffectReferences\([\s\S]*?\n  \}/m.exec(managerSource)?.[0] ?? '';

  assert.notEqual(normalizeEffectRecord, '', 'effect normalization should be inspectable');
  assert.doesNotMatch(normalizeEffectRecord, /\btarget: input\.target|\bvalue: input\.value|\bduration: input\.duration|normalizeContributionInput/);
  assert.doesNotMatch(createEffectEntry, /normalizeContributionInput|\.\.\.enhancement/);
  assert.doesNotMatch(cleanupEffectReferences, /\.target|\.mode|\.value|\.duration/);
});

test('custom-content enhancement cleanup goes through IEnhancementManager ownership', () => {
  const customContentSource = readSource('src/app/managers/CustomContentManager.ts');
  const customContentOptions = /interface CustomContentManagerOptions \{[\s\S]*?\n\}/.exec(customContentSource)?.[0] ?? '';
  const cleanupEffectReferences = /^  #cleanupEffectReferences\([\s\S]*?\n  \}/m.exec(customContentSource)?.[0] ?? '';

  assert.match(customContentOptions, /enhancementManager: IEnhancementManager/);
  assert.match(cleanupEffectReferences, /this\.#enhancementManager\./);
  assert.doesNotMatch(cleanupEffectReferences, /this\.characterManager\.replaceDerivedData(?:Requests|Contributions|State)/);
});

test('views and shell use manager read models instead of raw character document reads', () => {
  const files = readAppSources().filter((file) => (
    file.path.startsWith('src/app/views/')
      || file.path.startsWith('src/app/shell/')
      || file.path === 'src/app/createAppShell.ts'
  ));
  const allowedSettingsReads = new Set([
    'snapshot.character.document.metadata.name',
    'snapshot.character.document.metadata.updatedAt',
    'snapshot.character.document.schemaVersion',
    'snapshot.character.document.metadata.packId',
    'snapshot.character.document.metadata.packVersion',
    'snapshot.character.document.metadata.createdAt',
  ]);
  const illegalReads = files.flatMap((file) => (
    file.source.match(/\b\w+(?:\.\w+)*\.document\.[A-Za-z0-9_.]+/g) ?? []
  ).filter((entry) => !allowedSettingsReads.has(entry)).map((entry) => `${file.path}: ${entry}`));

  assert.deepEqual(illegalReads, [], 'views and shell should consume manager read models instead of raw document paths');
});

test('views use manager-owned pack catalog read models instead of parsing raw pack records directly', () => {
  const files = readAppSources().filter((file) => (
    file.path.startsWith('src/app/views/')
      && file.path !== 'src/app/views/shared.ts'
  ));
  const illegalPatterns = [
    /\bactivePackData\b/g,
    /Record<string, unknown>/g,
    /\bisRecord\(/g,
    /\bread[A-Z]\w*Catalog\(activePackData/g,
    /\bbackgroundQuestionPrompts\b/g,
    /\bconnectionQuestionPrompts\b/g,
  ];
  const matches = illegalPatterns.flatMap((pattern) => files.flatMap((file) => (
    file.source.match(pattern) ?? []
  ).map((match) => `${file.path}: ${match}`)));

  assert.deepEqual(matches, [], 'views should consume typed pack catalog read models from managers');
});

test('app-level manager interfaces do not expose raw slice replacement methods', () => {
  const appManagers = declaration(readSource('src/app/types.ts'), 'AppManagers');

  assert.notEqual(appManagers, '', 'AppManagers should have a canonical declaration');
  assert.doesNotMatch(appManagers, /\breplace[A-Z]\w*\(/);
  assert.doesNotMatch(appManagers, /\breplaceAll(?:Requests|Contributions)\(/);
});

test('ordinary character manager interface does not expose internal replacement methods', () => {
  const characterManager = declaration(readSource('src/app/types.ts'), 'ICharacterManager');
  const storageManager = declaration(readSource('src/app/types.ts'), 'ICharacterStorageManager');
  const derivedDataManager = declaration(readSource('src/app/types.ts'), 'IDerivedDataManager');
  const derivedStorageManager = declaration(readSource('src/app/types.ts'), 'IDerivedDataStorageManager');
  const appManagers = declaration(readSource('src/app/types.ts'), 'AppManagers');

  assert.notEqual(characterManager, '', 'ICharacterManager should be a named public interface');
  assert.notEqual(storageManager, '', 'ICharacterStorageManager should be a named internal interface');
  assert.notEqual(derivedDataManager, '', 'IDerivedDataManager should be a named public interface');
  assert.notEqual(derivedStorageManager, '', 'IDerivedDataStorageManager should be a named internal interface');
  assert.doesNotMatch(characterManager, /\breplace[A-Z]\w*\(/);
  assert.doesNotMatch(characterManager, /\bcreateNewCharacter\(/);
  assert.doesNotMatch(derivedDataManager, /\breplaceAll(?:Requests|Contributions)\(/);
  assert.doesNotMatch(appManagers, /characterManager:\s*ICharacterStorageManager\b/);
  assert.doesNotMatch(appManagers, /derivedDataManager:\s*IDerivedDataStorageManager\b/);
  assert.match(appManagers, /characterManager:\s*ICharacterManager\b/);
  assert.match(appManagers, /derivedDataManager:\s*IDerivedDataManager\b/);
  assert.match(storageManager, /\breplaceClassState\(/);
  assert.match(storageManager, /\breplaceDerivedDataState\(/);
  assert.match(derivedStorageManager, /\breplaceAllRequests\(/);
  assert.match(derivedStorageManager, /\breplaceAllContributions\(/);
});

test('app manager surface exposes named manager interfaces only', () => {
  const appManagers = declaration(readSource('src/app/types.ts'), 'AppManagers');

  for (const interfaceName of [
    'IPackManager',
    'ICharacterManager',
    'IClassManager',
    'IHeritageManager',
    'ITraitsManager',
    'IEquipmentManager',
    'IDomainCardsManager',
    'IExperiencesManager',
    'ICustomContentManager',
    'ILevelingManager',
    'INotesManager',
    'IClassFeatureManager',
    'IEffectsManager',
    'IRestManager',
    'IDiceResolutionManager',
    'ICharacterSheetManager',
    'IDerivedDataManager',
    'ISettingsManager',
  ]) {
    assert.match(appManagers, new RegExp(`:\\s*${interfaceName}\\b`));
  }

  assert.doesNotMatch(appManagers, /\{\s*\n\s+\w+\(/);
});

test('concrete managers are imported only by approved composition, factory, and test files', () => {
  const approvedFiles = new Set(['src/app/createAppManagers.ts']);
  const files = readAppSources().filter((file) => !approvedFiles.has(file.path));
  const managerImportPattern = new RegExp(`import\\s+\\{\\s*(?:${MANAGER_CLASS_NAMES.join('|')})\\s*\\}\\s+from\\s+['"].*managers/`, 'g');

  assertNoMatches(files, managerImportPattern, 'ordinary app files should not import concrete manager classes');
});

test('concrete managers are constructed only by approved composition, factory, and test files', () => {
  const approvedFiles = new Set(['src/app/createAppManagers.ts']);
  const files = readAppSources().filter((file) => !approvedFiles.has(file.path));
  const concreteConstructionPattern = new RegExp(`\\bnew\\s+(?:${MANAGER_CLASS_NAMES.join('|')})\\b`, 'g');

  assertNoMatches(files, concreteConstructionPattern, 'ordinary app files should not construct concrete manager classes');
});

test('ordinary consumers receive interfaces rather than concrete manager classes', () => {
  const files = readAppSources().filter((file) => file.path !== 'src/app/createAppManagers.ts');
  const concreteTypePattern = new RegExp(`:\\s*(?:${MANAGER_CLASS_NAMES.join('|')})\\b|private\\s+readonly\\s+\\w+:\\s*(?:${MANAGER_CLASS_NAMES.join('|')})\\b`, 'g');
  const appManagers = declaration(readSource('src/app/types.ts'), 'AppManagers');

  assert.match(appManagers, /packManager: IPackManager/);
  assert.match(appManagers, /characterManager: ICharacterManager/);
  assert.match(appManagers, /notesManager: INotesManager/);
  assert.match(appManagers, /diceResolutionManager: IDiceResolutionManager/);
  assert.match(appManagers, /restManager: IRestManager/);
  assert.match(appManagers, /effectsManager: IEffectsManager/);
  assert.match(appManagers, /customContentManager: ICustomContentManager/);
  assert.match(appManagers, /derivedDataManager: IDerivedDataManager/);
  assertNoMatches(files, concreteTypePattern, 'ordinary consumers should be typed against manager interfaces');
});

test('every concrete application manager derives from BaseManager and single-slice owners use the approved hierarchy', () => {
  const managerFiles = readAppSources(join(SOURCE_ROOT, 'managers'))
    .filter((file) => file.path !== 'src/app/managers/BaseManager.ts');
  const declarations = managerFiles.flatMap((file) => (
    Array.from(file.source.matchAll(/export class (\w+Manager)\b([^\{]*)/g), (match) => ({
      path: file.path,
      name: match[1],
      declaration: match[2],
    }))
  ));

  assert.ok(declarations.length > 0, 'concrete application managers should be discoverable');
  for (const entry of declarations) {
    assert.match(
      entry.declaration,
      /extends\s+(?:BaseManager|CharacterSliceManager)\b/,
      `${entry.path}: ${entry.name} must derive from BaseManager directly or through CharacterSliceManager`,
    );
  }

  const notesManager = readSource('src/app/managers/NotesManager.ts');
  const traitsManager = readSource('src/app/managers/TraitsManager.ts');
  assert.match(notesManager, /class NotesManager extends CharacterSliceManager<IProfileNotesState\[\]>/);
  assert.match(traitsManager, /class TraitsManager extends CharacterSliceManager<CharacterTraitState>/);
});

test('persisted data objects are created through owner commands or approved factories', () => {
  const files = readAppSources().filter((file) => (
    file.path.startsWith('src/app/views/')
      || file.path === 'src/app/createAppShell.ts'
      || file.path.startsWith('src/app/shell/')
  ));
  const persistedObjectLiteralPattern = /\b(?:customContent|enhancements|advancement|runtime|build|metadata|notes|play|classState|heritage|equipment|cards|experiences):\s*\{/g;

  assertNoMatches(files, persistedObjectLiteralPattern, 'views and shell should not create persisted document object literals');
});

test('event payloads use named interfaces instead of ad-hoc object shapes', () => {
  const typesSource = readSource('src/app/types.ts');
  const appEvents = declaration(typesSource, 'AppEvents');
  const eventPayloads = appEvents.match(/'[^']+':\s*([^;\n]+)/g) ?? [];
  const unnamedPayloads = eventPayloads.filter((entry) => !/:\s*[A-Z]\w*Event\b/.test(entry));

  assert.deepEqual(unnamedPayloads, [], 'AppEvents payloads should be named event interfaces');
  assert.doesNotMatch(appEvents, /:\s*\{[\s\S]*?\}/);
  assert.doesNotMatch(appEvents, /Record<string, unknown>/);
});

test('app-facing Record<string, unknown> stays inside approved parser, import, validation, or translation boundaries', () => {
  const approvedBoundaries: RecordBoundaryApproval[] = [
    {
      path: 'src/app/alternateFormCustomForm.ts',
      reason: 'pure custom-form validation boundary narrows unknown character-owned form input into its closed typed model',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/readModelParsing.ts',
      reason: 'shared parser helpers narrow unknown imported pack values before typed read-model translation',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/optionCatalogDetails.ts',
      reason: 'option catalog detail translation boundary returns typed option detail view models',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/enhancements/moduleStructureCodec.ts',
      reason: 'shared module structural parser validates unknown pack values into closed canonical module leaves',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/classFeatureModulePackReadModel.ts',
      reason: 'class runtime module translation boundary narrows imported active-pack values into strict typed descriptors',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/packReadModels.ts',
      reason: 'central pack-to-view-read-model translation boundary',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/BaseManager.ts',
      reason: 'base parser helpers narrow imported or persisted unknown objects for owner managers',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/CharacterManager.ts',
      reason: 'character import and persisted document normalization boundary owned by CharacterManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/CustomContentManager.ts',
      reason: 'custom-content authoring input validation boundary owned by CustomContentManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/DerivedDataManager.ts',
      reason: 'derived-data validation and pack enhancement translation boundary owned by DerivedDataManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/DomainCardsManager.ts',
      reason: 'domain card pack catalog translation boundary owned by DomainCardsManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/EquipmentManager.ts',
      reason: 'equipment pack catalog, starting item, and equipment runtime translation boundary owned by EquipmentManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/ExperiencesManager.ts',
      reason: 'experience request and persisted entry validation boundary owned by ExperiencesManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/HeritageManager.ts',
      reason: 'heritage feature pack translation boundary owned by HeritageManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/LevelingManager.ts',
      reason: 'leveling and companion-training pack translation boundary owned by LevelingManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/PackManager.ts',
      reason: 'pack import, validation, metadata, and active-pack storage boundary owned by PackManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/ClassFeatureManager.ts',
      reason: 'character profile setup pack translation boundary owned by ClassFeatureManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/structuralEquality.ts',
      reason: 'internal structural comparison utility for normalized owner data',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/managers/TraitsManager.ts',
      reason: 'class suggested-traits pack translation boundary owned by TraitsManager',
      matches: [/Record<string, unknown>/],
    },
    {
      path: 'src/app/types.ts',
      reason: 'documented extensible runtime/request/pack boundary field, not a blanket app-facing model approval',
      matches: [
        /resolution\??: Record<string, unknown> \| null/,
        /profile\??: Record<string, unknown>/,
        /CharacterProfileBaseValues = Record<string, unknown>/,
        /play: Record<string, unknown>/,
        /activePackData: Record<string, unknown> \| null/,
      ],
    },
  ];
  const matches = readAppSources().flatMap((file) => file.source.split('\n').flatMap((line, index) => {
    if (!line.includes('Record<string, unknown>')) {
      return [];
    }

    const reason = findRecordBoundaryReason(approvedBoundaries, file.path, line);

    return reason === null
      ? [`${file.path}:${index + 1}: ${line.trim()}`]
      : [];
  }));

  assert.deepEqual(matches, [], 'app-facing code should expose named typed models instead of raw record bags');
});

test('as any is limited to tests or explicitly approved boundary shims', () => {
  assertNoMatches(readAppSources(), /\bas\s+any\b/g, 'production app code should not use as any');
});

test('sensitive manager internals use #private where runtime privacy is required', () => {
  const files = readAppSources(join(SOURCE_ROOT, 'managers')).filter((file) => file.path !== 'src/app/managers/BaseManager.ts');

  assertNoMatches(files, /\bprivate\s+(?:readonly\s+)?[#A-Za-z_]\w*/g, 'manager internals should use #private for runtime privacy-sensitive state and helpers');
});

test('high-complexity manager dispatch targets are table-driven', () => {
  const selectedFiles = [
    'src/app/managers/CustomContentManager.ts',
    'src/app/managers/EquipmentManager.ts',
    'src/app/managers/DerivedDataManager.ts',
    'src/app/managers/ClassFeatureManager.ts',
  ].map((path) => ({ path, source: readSource(path) }));

  assertNoMatches(selectedFiles, /switch\s*\(|case\s+['"`][^'"`]+['"`]\s*:/g, 'selected high-complexity manager methods should use typed dispatch registries');
});

test('custom content and equipment kind registries own kind-specific behavior', () => {
  const customContentSource = readSource('src/app/managers/CustomContentManager.ts');
  const equipmentSource = readSource('src/app/managers/EquipmentManager.ts');

  assert.match(customContentSource, /customContentKindRegistry|CUSTOM_CONTENT_KIND_REGISTRY/);
  assert.match(equipmentSource, /equipmentKindRegistry|EQUIPMENT_KIND_REGISTRY/);
  assert.doesNotMatch(customContentSource, /switch\s*\(\s*(?:currentRecord\.kind|collection|record\.kind)/);
  assert.doesNotMatch(equipmentSource, /switch\s*\(\s*(?:kind|entry\.kind|category)/);
});

test('character profiles consume typed module descriptors without re-parsing pack source links', () => {
  const source = readSource('src/app/managers/ClassFeatureManager.ts');

  assert.match(source, /ClassFeatureModuleDescriptor/);
  assert.match(source, /resolveClassFeatureModules/);
  assert.doesNotMatch(source, /externalRulesSections|runtimeProfileSourceLinkResolvers|RUNTIME_PROFILE_SOURCE_LINK_RESOLVERS/);
  assert.doesNotMatch(source, /switch\s*\(|case\s+['"`](?:class|subclass|ancestry|community)/);
});

test('custom content editor factory registration is centralized', () => {
  const source = readSource('src/app/views/customContentView.ts');

  assert.match(source, /customContentEditorFactoryRegistry|CUSTOM_CONTENT_EDITOR_FACTORY_REGISTRY/);
  assert.doesNotMatch(source, /switch\s*\(|case\s+['"`](?:weapon|armor|item|effect)/);
});

test('shared view helpers own repeated table, selection, filter, stepper, info-control, and dirty-state behavior', () => {
  const sharedSource = readSource('src/app/views/shared.ts');
  const viewFiles = readAppSources(join(SOURCE_ROOT, 'views')).filter((file) => file.path !== 'src/app/views/shared.ts');

  for (const helperName of [
    'createSharedTable',
    'createSelectionController',
    'createFilterControl',
    'createNumberStepper',
    'createInfoControl',
    'createDirtyStateController',
  ]) {
    assert.match(sharedSource, new RegExp(`\\b${helperName}\\b`), `${helperName} should exist in shared view helpers`);
  }

  assertNoMatches(viewFiles, /\bcreateElement\(['"`](?:table|thead|tbody|tr|th|td|input)['"`]\)/g, 'views should reuse shared table/control helpers instead of duplicating DOM patterns');
});

test('typed app-facing pack read models exist for all view domains', () => {
  const typesSource = readSource('src/app/types.ts');
  const appManagers = declaration(typesSource, 'AppManagers');
  const readModelDeclarations = typesSource.match(/(?:interface|type)\s+\w*Pack\w*ReadModel\b/g) ?? [];

  assert.ok(
    readModelDeclarations.length >= 8,
    'pack-backed view domains should expose named typed pack read models',
  );
  assert.doesNotMatch(appManagers, /activePackData: Record<string, unknown>|getSnapshot\(\): PackState/);
  assert.doesNotMatch(typesSource, /read[A-Z]\w*Catalog\(activePackData: Record<string, unknown>/);
});

test('shared storage and cache behavior is owned by a common boundary', () => {
  const characterManagerSource = readSource('src/app/managers/CharacterManager.ts');
  const packManagerSource = readSource('src/app/managers/PackManager.ts');
  const baseManagerSource = readSource('src/app/managers/BaseManager.ts');

  assert.match(baseManagerSource, /StorageCache|CacheStorage|persistJsonCache|readJsonCache/);
  assert.doesNotMatch(characterManagerSource, /localStorage\.(?:getItem|setItem|removeItem)/);
  assert.doesNotMatch(packManagerSource, /localStorage\.(?:getItem|setItem|removeItem)/);
});
