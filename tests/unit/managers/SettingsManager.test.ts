import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SettingsManager } from '../../../src/app/managers/SettingsManager.ts';
import { APP_VIEWS } from '../../../src/app/views.ts';
import type {
  AppEventBus,
  CharacterExportData,
  CharacterState,
  ICharacterImportExportManager,
  IPackManager,
  ISettingsManager,
  PackState,
  PackSummary,
} from '../../../src/app/types.ts';

const ACTIVE_PACK: PackSummary = {
  id: 'core',
  name: 'Core',
  version: '1.0.0',
  description: 'Core rules',
  source: { kind: 'file', label: 'core.pack.json' },
  counts: {},
};

function createPackState(activePack: PackSummary | null = ACTIVE_PACK): PackState {
  return {
    status: activePack ? 'ready' : 'idle',
    activePack,
    activePackData: null,
    importedFile: null,
    error: null,
    message: null,
  };
}

function createCharacterState(): CharacterState {
  return {
    status: 'ready',
    source: { kind: 'new', label: 'Vesper' },
    error: null,
    message: null,
    document: {
      metadata: { name: 'Vesper' },
    },
  } as unknown as CharacterState;
}

interface SettingsHarness {
  manager: ISettingsManager;
  setReference(value:import('../../../src/compiler/contracts/browser').SrdMarkdownReference|null):void;
  packState: PackState;
  characterState: CharacterState;
  packImports: File[];
  characterImports: File[];
  createdCharacters: Array<{ name: string; pack: PackSummary }>;
  setPackLoaded(value: boolean): void;
  setCharacterLoaded(value: boolean): void;
  setClassAndSubclassSelected(value: boolean): void;
  setActiveAlternateForm(value: boolean): void;
}

class MemoryStorage {
  readonly entries = new Map<string, string>();
  writes = 0;

  getItem(key: string): string | null {
    return this.entries.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    this.entries.set(key, value);
  }

  removeItem(key: string): void {
    this.entries.delete(key);
  }
}

function installStorage(storage = new MemoryStorage()): { storage: MemoryStorage; restore(): void } {
  const previousWindow = Reflect.get(globalThis, 'window');
  Reflect.set(globalThis, 'window', { localStorage: storage });

  return {
    storage,
    restore: () => {
      if (typeof previousWindow === 'undefined') {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Reflect.set(globalThis, 'window', previousWindow);
      }
    },
  };
}

function createHarness(): SettingsHarness {
  const packState = createPackState();
  const characterState = createCharacterState();
  const packImports: File[] = [];
  const characterImports: File[] = [];
  const createdCharacters: Array<{ name: string; pack: PackSummary }> = [];
  const exportData: CharacterExportData = {
    fileName: 'vesper.character.json',
    content: '{"schemaVersion":1}',
  };
  let reference:import('../../../src/compiler/contracts/browser').SrdMarkdownReference|null=null;
  let packLoaded = true;
  let characterLoaded = true;
  let classAndSubclassSelected = false;
  let activeAlternateForm = false;

  const packManager = {
    getSnapshot: () => packState,
    getSrdMarkdownReference:(sourceId:string)=>reference?.sourceId===sourceId?reference:null,
    getSrdMarkdownState:()=>({documents:reference?[{sourceId:reference.sourceId,name:'https://example.test/rules.pdf'}]:[]}),
    isPackLoaded: () => packLoaded,
    loadPackFromFile: async (file: File) => {
      packImports.push(file);
    },
  } as unknown as IPackManager;

  const characterManager = {
    getSnapshot: () => characterState,
    isCharacterLoaded: () => characterLoaded,
    hasSelectedClassAndSubclass: () => classAndSubclassSelected,
    createNewCharacter: (name: string, pack: PackSummary) => {
      createdCharacters.push({ name, pack });
    },
    importCharacterFromFile: async (file: File) => {
      characterImports.push(file);
    },
    exportCurrentCharacter: () => exportData,
  } as unknown as ICharacterImportExportManager;

  const manager: ISettingsManager = new SettingsManager({
    eventBus: { on: () => undefined } as unknown as AppEventBus,
    packManager,
    characterManager,
    classFeatureManager: {
      getAlternateFormReadModels: () => activeAlternateForm ? [{ active: { formId: 'wolf' } }] : [],
    } as never,
  });

  return {
    manager,
    setReference:value=>{reference=value;},
    packState,
    characterState,
    packImports,
    characterImports,
    createdCharacters,
    setPackLoaded: (value) => {
      packLoaded = value;
    },
    setCharacterLoaded: (value) => {
      characterLoaded = value;
    },
    setClassAndSubclassSelected: (value) => {
      classAndSubclassSelected = value;
    },
    setActiveAlternateForm: (value) => {
      activeAlternateForm = value;
    },
  };
}

test('SettingsManager owns normal and active PDF export readiness through owner queries', () => {
  const harness = createHarness();
  assert.deepEqual(harness.manager.getPdfExportReadiness(), {
    characterSheet: { available: true },
    activeAlternateForm: { available: false, reason: 'Transform before exporting an active form PDF.' },
  });
  harness.setActiveAlternateForm(true);
  assert.deepEqual(harness.manager.getPdfExportReadiness(), {
    characterSheet: { available: true },
    activeAlternateForm: { available: true },
  });
  harness.setCharacterLoaded(false);
  assert.deepEqual(harness.manager.getPdfExportReadiness(), {
    characterSheet: { available: false, reason: 'Create or import a character before exporting a character sheet PDF.' },
    activeAlternateForm: { available: false, reason: 'Create or import a character before exporting an active form PDF.' },
  });
});

test('SettingsManager exposes owner snapshots and gates views from owner readiness', () => {
  const harness = createHarness();

  assert.deepEqual(harness.manager.getSnapshot(), {
    compiler:{status:'idle',message:null},
    srdMarkdown:{documents:[]},
    pack: harness.packState,
    character: harness.characterState,
  });

  harness.setPackLoaded(false);
  assert.deepEqual(harness.manager.getViewAccessState().enabledViewIds, ['settings']);
  assert.equal(harness.manager.canAccessView('summary-sheet'), false);

  harness.setPackLoaded(true);
  harness.setCharacterLoaded(true);
  assert.deepEqual(
    harness.manager.getViewAccessState().enabledViewIds,
    ['settings', 'leveling', 'class-subclass'],
  );

  harness.setClassAndSubclassSelected(true);
  assert.deepEqual(
    harness.manager.getViewAccessState().enabledViewIds,
    APP_VIEWS.map((view) => view.id),
  );
  assert.equal(harness.manager.canAccessView('summary-sheet'), true);
});

test('SettingsManager inherits default completion without changing its existing navigation gate', () => {
  const harness = createHarness();
  assert.deepEqual(harness.manager.missingRequirementIds, []);
  assert.equal(harness.manager.hasMissingInformation, false);
  assert.deepEqual(harness.manager.getViewAccessState().enabledViewIds, [
    'settings', 'leveling', 'class-subclass',
  ]);
});

test('SettingsManager validates new-character availability and delegates creation to CharacterManager', () => {
  const harness = createHarness();

  assert.equal(harness.manager.canEnterNewCharacterName(), true);
  assert.equal(harness.manager.canCreateNewCharacter('  '), false);
  assert.equal(harness.manager.canCreateNewCharacter('Vesper'), true);

  harness.manager.createNewCharacter('Vesper');
  assert.deepEqual(harness.createdCharacters, [{ name: 'Vesper', pack: ACTIVE_PACK }]);

  harness.packState.activePack = null;
  harness.setPackLoaded(false);
  assert.equal(harness.manager.canEnterNewCharacterName(), false);
  assert.equal(harness.manager.canCreateNewCharacter('Vesper'), false);
  assert.throws(
    () => harness.manager.createNewCharacter('Vesper'),
    /Load a pack before creating a new character/,
  );
  assert.equal(harness.createdCharacters.length, 1);
});

test('SettingsManager delegates character interchange without creating another file shape', async () => {
  const harness = createHarness();
  const packFile = new File(['{}'], 'core.pack.json', { type: 'application/json' });
  const characterFile = new File(['{}'], 'vesper.json', { type: 'application/json' });

  await harness.manager.importCharacterFromFile(characterFile);

  assert.deepEqual(harness.characterImports, [characterFile]);
  assert.deepEqual(harness.manager.exportCurrentCharacter(), {
    fileName: 'vesper.character.json',
    content: '{"schemaVersion":1}',
  });
});

test('SettingsManager defaults details icons off and restores explicitly saved on and off preferences', () => {
  const { storage, restore } = installStorage();

  try {
    const first = createHarness();
    assert.deepEqual(first.manager.getApplicationPreferences(), { showDetailsIcons: false });
    const returnedDefault = first.manager.getApplicationPreferences();
    returnedDefault.showDetailsIcons = true;
    assert.deepEqual(first.manager.getApplicationPreferences(), { showDetailsIcons: false });
    assert.deepEqual(first.manager.setShowDetailsIcons(false), { showDetailsIcons: false });
    assert.equal(storage.writes, 0);

    assert.deepEqual(first.manager.setShowDetailsIcons(true), { showDetailsIcons: true });
    assert.equal(storage.writes, 1);
    const restoredOn = createHarness();
    assert.deepEqual(restoredOn.manager.getApplicationPreferences(), { showDetailsIcons: true });
    assert.deepEqual(restoredOn.manager.setShowDetailsIcons(false), { showDetailsIcons: false });
    assert.deepEqual(
      JSON.parse(storage.getItem('dhcm.application-settings') ?? ''),
      { schemaVersion: 1, preferences: { showDetailsIcons: false } },
    );
    assert.doesNotMatch(first.manager.exportCurrentCharacter().content, /showDetailsIcons/);
    assert.deepEqual(createHarness().manager.getApplicationPreferences(), { showDetailsIcons: false });
  } finally {
    restore();
  }
});

test('SettingsManager rejects invalid application preference cache and restores the default', () => {
  const { storage, restore } = installStorage();
  storage.setItem(
    'dhcm.application-settings',
    JSON.stringify({ schemaVersion: 1, preferences: { showDetailsIcons: 'sometimes' } }),
  );

  try {
    const harness = createHarness();
    assert.deepEqual(harness.manager.getApplicationPreferences(), { showDetailsIcons: false });
    assert.equal(storage.getItem('dhcm.application-settings'), null);
  } finally {
    restore();
  }
});

test('SettingsManager compiler controls delegate one coordinator without window, cache or character mutation',()=>{
  const states:import('../../../src/compiler/contracts/browser').CompilerHandoffSnapshot[]=[];
  const current:import('../../../src/compiler/contracts/browser').CompilerHandoffSnapshot={status:'waiting',message:'Inspect candidate'};
  const calls:string[]=[];
  const coordinator={getSnapshot:()=>current,launch:()=>calls.push('launch'),cancel:()=>calls.push('cancel'),dispose:()=>calls.push('dispose'),
    subscribe:(listener:(state:typeof current)=>void)=>{calls.push('subscribe');listener(current);return ()=>calls.push('unsubscribe');}};
  const harness=createHarness();
  // Existing public collaborators remain the only Settings dependencies.
  const manager=new SettingsManager({eventBus:{on(){}} as unknown as AppEventBus,packManager:{getSnapshot:()=>createPackState(),getSrdMarkdownState:()=>({sourceId:null})} as IPackManager,
    characterManager:{getSnapshot:()=>createCharacterState()} as ICharacterImportExportManager,
    classFeatureManager:{getAlternateFormReadModels:()=>[]},compilerCoordinator:coordinator});
  assert.deepEqual(manager.getSnapshot().compiler,current);
  const off=manager.subscribeCompilerState(state=>states.push(state));manager.launchCompiler();manager.cancelCompiler();off();
  assert.deepEqual(states,[current]);assert.deepEqual(calls,['subscribe','launch','cancel','unsubscribe']);
  assert.deepEqual(harness.manager.getSnapshot().compiler,{status:'idle',message:null});
  assert.doesNotThrow(()=>harness.manager.launchCompiler());assert.doesNotThrow(()=>harness.manager.cancelCompiler());
  const fallback:typeof states=[];harness.manager.subscribeCompilerState(state=>fallback.push(state))();assert.deepEqual(fallback,[{status:'idle',message:null}]);
});


test('Settings exposes only reference summary and delegates exact Markdown download to Pack owner',()=>{
  const f=createHarness();assert.equal(f.manager.getSrdMarkdownDownload('daggerheart-srd-2.0'),null);
  const reference={sourceId:'daggerheart-srd-2.0',markdown:'# Exact 😀\r\nFull source outside pack.\n'};
  f.setReference(reference);
  assert.deepEqual(f.manager.getSnapshot().srdMarkdown,{documents:[{sourceId:reference.sourceId,name:'https://example.test/rules.pdf'}]});
  assert.deepEqual(f.manager.getSrdMarkdownDownload('daggerheart-srd-2.0'),{fileName:'rules.md',content:reference.markdown});
  assert.equal(JSON.stringify(f.manager.getSnapshot()).includes(reference.markdown),false);
  assert.equal(f.manager.getSrdMarkdownDownload('another-document'),null);
  f.setReference(null);assert.equal(f.manager.getSrdMarkdownDownload('daggerheart-srd-2.0'),null);
});

function filenameOwner(references:readonly {sourceId:string;markdown:string}[],documents:readonly {sourceId:string;name:string}[]):ISettingsManager {
 return new SettingsManager({eventBus:{on(){}} as unknown as AppEventBus,
  packManager:{getSnapshot:()=>createPackState(),getSrdMarkdownReference:(id:string)=>references.find(reference=>reference.sourceId===id)??null,getSrdMarkdownState:()=>({documents})} as IPackManager,
  characterManager:{getSnapshot:()=>createCharacterState()} as ICharacterImportExportManager,classFeatureManager:{getAlternateFormReadModels:()=>[]}});
}

test('Settings plans exact AI help downloads for cold, imported, and reopened states', () => {
  const app = { fileName: 'DH_APP_HELP.md', content: readFileSync('docs/DH_APP_HELP.md', 'utf8') };
  const cold = createHarness();
  cold.packState.activePack = null;
  assert.deepEqual(cold.manager.getAiHelpDownloads(), [app]);

  const first = { sourceId: 'one', markdown: '# One 😀\r\n' };
  const second = { sourceId: 'two', markdown: '# Two\n' };
  const imported = filenameOwner([first, second], [
    { sourceId: 'two', name: 'https://publisher.test/Second.pdf' },
    { sourceId: 'missing', name: 'https://publisher.test/Missing.pdf' },
    { sourceId: 'one', name: 'https://publisher.test/First.pdf' },
  ]);
  assert.deepEqual(imported.getAiHelpDownloads(), [
    app,
    { fileName: 'DH_SRD_HELP.md', content: second.markdown },
    { fileName: 'DH_SRD_HELP_2.md', content: first.markdown },
  ]);
  assert.deepEqual(createHarness().manager.getAiHelpDownloads(), [app]);
});

test('Settings Markdown names match only the requested source URL while every document keeps its exact bytes',()=>{
 const references=[{sourceId:'one',markdown:'# One 😀\r\n'},{sourceId:'two',markdown:'# Two\n'}];
 const manager=filenameOwner(references,[{sourceId:'two',name:'https://publisher.test/Other.PDF?download=ignore.pdf#fragment'},{sourceId:'one',name:'https://publisher.test/DH_SRD_2_2026_08_25.pdf'}]);
 assert.deepEqual(manager.getSrdMarkdownDownload('one'),{fileName:'DH_SRD_2_2026_08_25.md',content:references[0].markdown});
 assert.deepEqual(manager.getSrdMarkdownDownload('two'),{fileName:'Other.md',content:references[1].markdown});assert.equal(manager.getSrdMarkdownDownload('missing'),null);
 const absent=filenameOwner(references,[{sourceId:'unrelated',name:'https://publisher.test/Wrong.pdf'}]);assert.deepEqual(absent.getSrdMarkdownDownload('one'),{fileName:'one.md',content:references[0].markdown});
});

test('Settings URL-derived Markdown filenames preserve source text and handle portable leaf/fallback cases',()=>{
 const cases:[string,string][]=[
  ['https://example.test/a/Rules.v2.Final.PdF?name=other.pdf#tail','Rules.v2.Final.md'],
  ['https://example.test/%E7%A7%98%E5%AF%86%20Rules.pdf','秘密 Rules.md'],
  ['https://example.test/NoExtension','NoExtension.md'],
  ['https://example.test/Existing.md','Existing.md.md'],
  ['https://example.test/A%ZZ.pdf','A%ZZ.md'],
  ['https://example.test/One%2FTwo%5CThree%3F%3A%2A%22%3C%3E%7C%00.pdf','One_Two_Three________.md'],
  ['https://example.test/Rules.pdf.%20','Rules.md'],
  ['https://example.test/','runtime-id.md'],['https://example.test/folder/','runtime-id.md'],
  ['https://example.test/.pdf','runtime-id.md'],['https://example.test/...pdf','runtime-id.md'],['not a URL','runtime-id.md'],
 ];
 for(const [name,fileName]of cases){const reference={sourceId:'runtime-id',markdown:'Exact source \u0000 😀\r\n'};const manager=filenameOwner([reference],[{sourceId:reference.sourceId,name}]);assert.deepEqual(manager.getSrdMarkdownDownload(reference.sourceId),{fileName,content:reference.markdown},name);}
});

test('Settings exposes source import coordination without a manual pack-file activation API',()=>{
 assert.equal('importPackFromFile'in createHarness().manager,false);
});
