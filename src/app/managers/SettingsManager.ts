import type {CompilerLaunchCoordinator,CompilerHandoffSnapshot} from '../../compiler/contracts/browser';
import applicationHelp from '../../../docs/DH_APP_HELP.md?raw';
import type {
  SettingsSnapshot,
  SrdMarkdownDownload,
  ApplicationPreferences,
  AppEventBus,
  CharacterExportData,
  CharacterState,
  ICharacterImportExportManager,
  IClassFeatureManager,
  IPackManager,
  PackState,
  ViewAccessState,
} from '../types';
import { APP_VIEWS, DEFAULT_VIEW_ID } from '../views';
import { BaseManager, isRecord } from './BaseManager';

const APPLICATION_SETTINGS_STORAGE_KEY = 'dhcm.application-settings';
const APPLICATION_SETTINGS_SCHEMA_VERSION = 1;
export const DEFAULT_APPLICATION_PREFERENCES: Readonly<ApplicationPreferences> = Object.freeze({
  showDetailsIcons: false,
});

function sourceFileLeaf(sourceUrl:string|undefined):string|undefined {
  if(!sourceUrl)return;
  try{
    const url=new URL(sourceUrl);
    if(!['http:','https:'].includes(url.protocol)||url.pathname.endsWith('/'))return;
    return url.pathname.slice(url.pathname.lastIndexOf('/')+1);
  }catch{return;}
}
function decodedFileLeaf(leaf:string):string {
  try{return decodeURIComponent(leaf);}catch{return leaf;}
}
function markdownFileName(sourceUrl:string|undefined,sourceId:string):string {
  const leaf=sourceFileLeaf(sourceUrl);
  if(!leaf)return sourceId+'.md';
  const safe=decodedFileLeaf(leaf).replace(/[<>:"/\\|?*\p{Cc}]/gu,'_').replace(/[. ]+$/u,'');
  const stem=safe.replace(/\.pdf$/iu,'').replace(/[. ]+$/u,'');
  return stem?stem+'.md':sourceId+'.md';
}

interface SettingsManagerOptions {
  compilerCoordinator?:CompilerLaunchCoordinator;
  eventBus: AppEventBus;
  packManager: IPackManager;
  characterManager: ICharacterImportExportManager;
  classFeatureManager: Pick<IClassFeatureManager, 'getAlternateFormReadModels'>;
}

/**
 * SettingsManager owns app-level Settings workflows and read models.
 *
 * Responsibilities for this first scaffold:
 * - coordinate Settings-facing data that spans pack state and character state
 * - provide a future command surface for new/import/export/reset actions
 * - keep Settings orchestration separate from view code and separate from app/session UI state
 *
 * Explicitly out of scope here:
 * - implementing those Settings actions in full
 * - owning the canonical character document or pack state itself
 * - bypassing other managers to mutate state directly
 */
export class SettingsManager extends BaseManager {
  #packManager: IPackManager;
  #characterManager: ICharacterImportExportManager;
  #classFeatureManager: Pick<IClassFeatureManager, 'getAlternateFormReadModels'>;
  #applicationPreferences: ApplicationPreferences;
  readonly #compilerCoordinator:CompilerLaunchCoordinator|undefined;

  constructor({ eventBus, packManager, characterManager, classFeatureManager, compilerCoordinator }: SettingsManagerOptions) {
    super({ eventBus });
    this.#compilerCoordinator=compilerCoordinator;
    this.#packManager = packManager;
    this.#characterManager = characterManager;
    this.#classFeatureManager = classFeatureManager;
    this.#applicationPreferences = this.readJsonCache(
      APPLICATION_SETTINGS_STORAGE_KEY,
      (value) => this.#readApplicationSettingsCache(value),
      { onInvalidCache: 'remove' },
    ) ?? { ...DEFAULT_APPLICATION_PREFERENCES };
  }

  getSnapshot(): SettingsSnapshot {
    return {
      compiler:this.#compilerCoordinator?.getSnapshot()??{status:'idle',message:null},
      srdMarkdown:this.#packManager.getSrdMarkdownState(),
      pack: this.#packManager.getSnapshot(),
      character: this.#characterManager.getSnapshot(),
    };
  }

  getSrdMarkdownDownload(sourceId:string):SrdMarkdownDownload|null {
    const reference=this.#packManager.getSrdMarkdownReference(sourceId);
    if(!reference)return null;
    const summary=this.#packManager.getSrdMarkdownState().documents.find(value=>value.sourceId===reference.sourceId);
    return {fileName:markdownFileName(summary?.name,reference.sourceId),content:reference.markdown};
  }

  getAiHelpDownloads(): readonly SrdMarkdownDownload[] {
    const files = [{ fileName: 'DH_APP_HELP.md', content: applicationHelp }];
    for (const { sourceId } of this.#packManager.getSrdMarkdownState().documents) {
      const reference = this.#packManager.getSrdMarkdownReference(sourceId);
      if (!reference) continue;

      const suffix = files.length === 1 ? '' : `_${files.length}`;
      files.push({ fileName: `DH_SRD_HELP${suffix}.md`, content: reference.markdown });
    }
    return files;
  }

  launchCompiler():void {this.#compilerCoordinator?.launch();}
  cancelCompiler():void {this.#compilerCoordinator?.cancel();}
  subscribeCompilerState(listener:(state:CompilerHandoffSnapshot)=>void):()=>void {
    if(this.#compilerCoordinator)return this.#compilerCoordinator.subscribe(listener);
    try{listener({status:'idle',message:null});}catch{/* Observation does not own Settings. */}
    return ()=>{};
  }

  getApplicationPreferences(): ApplicationPreferences {
    return { ...this.#applicationPreferences };
  }

  getPdfExportReadiness() {
    if (!this.#characterManager.isCharacterLoaded()) {
      return {
        characterSheet: {
          available: false,
          reason: 'Create or import a character before exporting a character sheet PDF.',
        },
        activeAlternateForm: {
          available: false,
          reason: 'Create or import a character before exporting an active form PDF.',
        },
      };
    }
    const active = this.#classFeatureManager.getAlternateFormReadModels().some((model) => model.active);
    return {
      characterSheet: { available: true },
      activeAlternateForm: active
        ? { available: true }
        : { available: false, reason: 'Transform before exporting an active form PDF.' },
    };
  }

  setShowDetailsIcons(showDetailsIcons: boolean): ApplicationPreferences {
    if (this.#applicationPreferences.showDetailsIcons === showDetailsIcons) {
      return this.getApplicationPreferences();
    }

    this.#applicationPreferences = { showDetailsIcons };
    this.persistJsonCache(APPLICATION_SETTINGS_STORAGE_KEY, {
      schemaVersion: APPLICATION_SETTINGS_SCHEMA_VERSION,
      preferences: this.#applicationPreferences,
    });
    return this.getApplicationPreferences();
  }

  getViewAccessState(): ViewAccessState {
    const enabledViewIds = new Set<string>([DEFAULT_VIEW_ID]);

    if (!this.#packManager.isPackLoaded() || !this.#characterManager.isCharacterLoaded()) {
      return {
        enabledViewIds: Array.from(enabledViewIds),
      };
    }

    const classViewIndex = APP_VIEWS.findIndex((view) => view.id === 'class-subclass');
    const classAndSubclassChosen = this.#characterManager.hasSelectedClassAndSubclass();

    APP_VIEWS.forEach((view, index) => {
      if (view.id === DEFAULT_VIEW_ID) {
        return;
      }

      if (classAndSubclassChosen || classViewIndex === -1 || index <= classViewIndex) {
        enabledViewIds.add(view.id);
      }
    });

    return {
      enabledViewIds: Array.from(enabledViewIds),
    };
  }

  canAccessView(viewId: string): boolean {
    return this.getViewAccessState().enabledViewIds.includes(viewId);
  }

  canEnterNewCharacterName(): boolean {
    return this.#packManager.isPackLoaded();
  }

  canCreateNewCharacter(name: string): boolean {
    return name.trim().length > 0 && this.#packManager.isPackLoaded();
  }

  createNewCharacter(name: string): void {
    const activePack = this.#packManager.getSnapshot().activePack;

    if (!activePack) {
      throw new Error('Load a pack before creating a new character.');
    }

    this.#characterManager.createNewCharacter(name, activePack);
  }

  async importCharacterFromFile(file: File): Promise<void> {
    await this.#characterManager.importCharacterFromFile(file);
  }

  exportCurrentCharacter(): CharacterExportData {
    return this.#characterManager.exportCurrentCharacter();
  }

  #readApplicationSettingsCache(value: unknown): ApplicationPreferences {
    if (!isRecord(value)) {
      throw new Error('Invalid application settings cache.');
    }

    this.readStoredCacheSchemaVersion(
      value.schemaVersion,
      APPLICATION_SETTINGS_SCHEMA_VERSION,
      'Unsupported application settings cache schema.',
    );

    if (!isRecord(value.preferences) || typeof value.preferences.showDetailsIcons !== 'boolean') {
      throw new Error('Invalid application settings preferences.');
    }

    return {
      showDetailsIcons: value.preferences.showDetailsIcons,
    };
  }
}
