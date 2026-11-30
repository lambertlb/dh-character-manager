import profilesData from '../../docs/compiler-format-profiles.json' with {type:'json'};
import catalog from '../../tools/pack_metadata/compiler-format-compatibility.json' with {type:'json'};
import meta from '../../tools/pack_metadata/compiler-release-meta.json' with {type:'json'};
import type {CompilerFormatDriver} from '../compiler/driver/SourceInterpretationDriver.ts';
import {createNormalizedMarkdownReader} from '../compiler/reading/markdownReader.ts';
import {createSourceRecordReconstructor} from '../compiler/reconstruction/recordReconstructor.ts';
import {recordGrammar} from '../compiler/reconstruction/recordIdentity.ts';
import {createSheetSourceReconstructor} from '../compiler/sheets/sheetSourceReconstructor.ts';
import {createInterpretedMetadataMerger} from '../compiler/merging/metadataMerger.ts';
import {createRetainedMetadataResolver} from '../compiler/retained/retainedMetadataResolver.ts';
import {createPackModelAssembler} from '../compiler/assembly/packModelAssembler.ts';
import {createPackCompilationPipeline} from '../compiler/runtime/packCompilationPipeline.ts';
import type {CompilerReleaseVerification} from '../compiler/contracts/browser';
import release from '../../tools/pack_metadata/compiler-release-authority.json' with {type:'json'};
import {createCompilerCandidateVerifier} from '../compiler/runtime/compilerCandidateVerifier';
import {createSourceDigest} from '../compiler/normalization/sourceDigest';
import {createCompilerLaunchCoordinator} from '../compiler/browser/compilerLaunchCoordinator';
import {createNativeCompilerHandoffHost} from '../compiler/browser/compilerNativeEnvironment';
import { createAppEventBus } from './events/createAppEventBus';
import { PackManager } from './managers/PackManager';
import { CharacterManager } from './managers/CharacterManager';
import { ClassManager } from './managers/ClassManager';
import { CustomContentManager } from './managers/CustomContentManager';
import { DerivedDataManager } from './managers/DerivedDataManager';
import { EquipmentManager } from './managers/EquipmentManager';
import { ExperiencesManager } from './managers/ExperiencesManager';
import { DomainCardsManager } from './managers/DomainCardsManager';
import { HeritageManager } from './managers/HeritageManager';
import { LevelingManager } from './managers/LevelingManager';
import { NotesManager } from './managers/NotesManager';
import { ClassFeatureManager } from './managers/ClassFeatureManager';
import { EffectsManager } from './managers/EffectsManager';
import { RestManager } from './managers/RestManager';
import { DiceResolutionManager } from './managers/DiceResolutionManager';
import { CharacterSheetManager } from './managers/CharacterSheetManager';
import { SettingsManager } from './managers/SettingsManager';
import { TraitsManager } from './managers/TraitsManager';

import type { AppManagers, BuildCompletionProviderMap } from './types';

/**
 * Creates the shared manager graph for the current app session.
 *
 * This keeps bootstrap wiring in one place so later phases can extend manager
 * dependencies without pushing construction details into views.
 */
export async function createAppManagers({signal,compilationReplay}:{signal?:AbortSignal;compilationReplay?:Pick<import('../compiler/contracts/browser').PackCompilationPipeline,'replay'>}={}):Promise<AppManagers> {
  signal?.throwIfAborted();
  const eventBus = createAppEventBus();
  const driver=profilesData as CompilerFormatDriver,digest=createSourceDigest(),options={catalog,digest};
  const reader=createNormalizedMarkdownReader(driver);
  const replay=compilationReplay??createPackCompilationPipeline({meta,
    rules:createSourceRecordReconstructor(reader,driver,recordGrammar(driver,'rules').parser.recordSets.map(route=>route.key)),
    sheets:createSheetSourceReconstructor(reader,driver,recordGrammar(driver,'characterSheets').parser.recordSets.map(route=>route.key),options),
    merger:createInterpretedMetadataMerger(driver,options),retained:createRetainedMetadataResolver(driver,options),assembler:createPackModelAssembler(driver)});
  const verifier=createCompilerCandidateVerifier({digest,release:release as CompilerReleaseVerification,replay});
  const packManager = new PackManager({ eventBus,compiledVerifier:verifier });
  await packManager.initialize();
  signal?.throwIfAborted();
  const compilerCoordinator=createCompilerLaunchCoordinator({host:createNativeCompilerHandoffHost(),compilerUrl:typeof window==='undefined'?'about:blank':window.location?.href??'about:blank',packManager});
  const characterManager = new CharacterManager({ eventBus,
    resolveTransformationIds: () => packManager.isPackLoaded()
      ? packManager.getHeritagePackReadModel().transformations.map((entry) => entry.id) : null,
  });
  const notesManager = new NotesManager({ characterManager });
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
  const domainCardsManager = new DomainCardsManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    resolveActivePackData: () => packManager.getSnapshot().activePackData,
  });
  const diceResolutionManager = new DiceResolutionManager();
  const classManager = new ClassManager({
    characterManager,
    enhancementManager: derivedDataManager,
    packManager,
  });
  const levelingManager = new LevelingManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    packManager,
    resolveLevelingTiers: () => packManager.getLevelingPackReadModel().tiers,
  });
  const classFeatureManager = new ClassFeatureManager({
    eventBus,
    characterManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    diceResolutionManager,
    resolveSlayerDiceSource: () => classManager.getSlayerDiceSource(domainCardsManager.getActiveSubclassCardDetails().map(card => card.id)),
    resolvePrayerDiceSource: () => classManager.getPrayerDiceSource(),
    resolveFavorSource: () => classManager.getFavorSource(),
    resolveMartialStanceLearning: () => packManager.isPackLoaded() ? levelingManager.getMartialStanceLearning() : undefined,
    resolveActiveSubclassCardIds: () => domainCardsManager.getActiveSubclassCardDetails().map(card => card.id),
    resolveClassFeatureModules: () => packManager.getClassFeatureModulePackReadModel(
      characterManager.getClassState(),
      domainCardsManager.getOwnershipReadModel(),
    ).modules,
  });
  const equipmentManager = new EquipmentManager({
    eventBus,
    characterManager,
    classManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    packManager,
    classFeatureManager,
    diceResolutionManager,
    resolveActivePackData: () => packManager.getSnapshot().activePackData,
  });
  const customContentManager = new CustomContentManager({
    characterManager,
    enhancementManager: derivedDataManager,
    equipmentManager,
  });
  const heritageManager = new HeritageManager({
    eventBus,
    characterManager,
    enhancementManager: derivedDataManager,
    resolveActivePackData: () => packManager.getSnapshot().activePackData,
  });
  const traitsManager = new TraitsManager({
    characterManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    resolveActivePackData: () => packManager.getSnapshot().activePackData,
  });
  const restManager = new RestManager({
    eventBus,
    levelingManager,
    classFeatureManager,
    equipmentManager,
    diceResolutionManager,
    enhancementManager: derivedDataManager,
  });
  const effectsManager = new EffectsManager({
    domainActionSource:domainCardsManager,
    spellcastTraitSource:classManager,
    eventBus,
    packManager,
    customContentManager,
    characterManager,
    experiencesManager,
    domainCardsManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    classFeatureManager,
  });
  const settingsManager = new SettingsManager({
    compilerCoordinator,
    eventBus,
    packManager,
    characterManager,
    classFeatureManager,
  });
  const characterSheetManager = new CharacterSheetManager({
    eventBus,
    settingsManager,
    packManager,
    classManager,
    heritageManager,
    levelingManager,
    traitsManager,
    classFeatureManager,
    equipmentManager,
    domainCardsManager,
    experiencesManager,
    derivedDataManager,
    effectsManager,
  });
  const buildCompletionProviders: BuildCompletionProviderMap = {
    settings: [settingsManager],
    leveling: [levelingManager],
    'class-subclass': [classManager, classFeatureManager],
    'ancestry-community': [heritageManager],
    traits: [traitsManager],
    equipment: [equipmentManager],
    'domains-cards': [domainCardsManager],
    experiences: [experiencesManager],
    'custom-content': [customContentManager],
    'notes-background': [notesManager],
  };

  if(packManager.isPackLoaded())classFeatureManager.reconcileClassFeatureState();

  return {
    compilerCoordinator,
    eventBus,
    packManager,
    characterManager,
    notesManager,
    experiencesManager,
    customContentManager,
    classManager,
    classFeatureManager,
    characterSheetManager,
    diceResolutionManager,
    restManager,
    effectsManager,
    heritageManager,
    traitsManager,
    equipmentManager,
    domainCardsManager,
    derivedDataManager,
    enhancementManager: derivedDataManager,
    levelingManager,
    settingsManager,
    buildCompletionProviders,
  };
}
