import type { ReviewedSheetIdentityMatcher, SheetSourceOwnerOptions } from '../contracts/sheets';
import { readSourceCompatibilityCatalog, snapshotCompatibilityInput, fingerprintSourceDefinition, fingerprintSourceContext, compatibilityHash, compatibilityTargetKey } from '../merging/sourceCompatibility.ts';
import { canonicalSourceFingerprint } from '../retained/retainedFingerprint.ts';
import type { SourceCompatibilityOptions, SourceCompatibilityInput, SheetCompatibilityRule, SheetTemplateCompatibility, CanonicalTargetAddress } from '../contracts/metadata';
import type { SourceDigest } from '../normalization/types';
import {validatedFormatDriver} from '../normalization/formatDetector';
import {freezeData,sourceDiagnostic} from '../reconstruction/recordIdentity';
import type {CompilerFormatDriver,CompilerRecordGrammar,SourceInterpretationDriver} from '../driver/SourceInterpretationDriver';
import type {SourceContributionInput,BoundNormalizedMarkdownReader,NormalizedMarkdownReader,ReadNormalizedSourceInput} from '../contracts/source';
import type {SheetSourceReconstructor,SheetSourceFacts,SheetAssociationInput,SheetAssociationResult,SheetDeferredEquipmentResolutionInput,SourceSheetReconstructor,SourceSheetAssociationInput,CompatibleSourceSheetReconstructor,CompatibleSourceSheetAssociationInput,SheetSectionFact} from '../contracts/sheets';
import {recordGrammar} from '../reconstruction/recordIdentity';
import {parseSheetSource} from './sheetParsing';
import {associateCompatibleSourceSheets,associateSourceSheets,associateSheets,resolveDeferredSheetEquipment} from './sheetAssociation';
const routes=['spellcastingFocusItems','classGuides','classGuides.suggestedBuild','classGuides.classAdvancement','classSheets','externalSectionSheets','sharedAdvancement','sharedAdvancement.options','sharedAdvancement.fixedBenefits'];

const definitions:Readonly<Record<string,readonly unknown[]>>={
 spellcastingFocusItems:['guideSpellCarrierExamples','classSpellcastingFocus','items',undefined,'sheets','classGuides'],
 classGuides:['asAClassGuidePage','classNameSlug','classes',undefined,'sheets','pages'],
 'classGuides.suggestedBuild':['suggestedTraitAndLoadoutFields','parentSingleton',['classes.suggestedTraits','classes.suggestedLoadout'],'classGuides'],
 'classGuides.classAdvancement':['classSpecificTierRows','classTierLabel',['classes.advancementOptions','classes.baseValues','classes.valueCatalogs'],'classGuides'],
 classSheets:['classNameHeadingPage','classNameSlug','sheetAssociation',undefined,'sheets','pages'],
 externalSectionSheets:['referenceNameTokensPage','nameSlug','sheetAssociation',undefined,'sheets','pages'],
 sharedAdvancement:['tierAndChecklistMarkers','tierNumber','advancement',undefined,'sheets','classGuides'],
 'sharedAdvancement.options':['tierChecklistOptionRows','tierLocalOption','advancement.tiers.choice.options','sharedAdvancement'],
 'sharedAdvancement.fixedBenefits':['tierFixedBenefitRows','tierOrdinal','advancement.tiers.fixedBenefits','sharedAdvancement']
};
function validateRouteKeys(route:SourceInterpretationDriver['parser']['recordSets'][number]):void {
 const cues:Readonly<Record<string,readonly string[]>>={spellcastingFocusItems:['startMarker','endMarker'],sharedAdvancement:['startMarker','checklistMarker'],'classGuides.classAdvancement':['tierMarkers'],'sharedAdvancement.options':['tierMarkers']};
 const allowed=['key','locator','idRule','emits','parent','source','region',...(cues[route.key]??[])];if(Object.keys(route).some(key=>!allowed.includes(key)))throw new Error('Unexpected sheet driver route cue');
}
function validateDriver(driver:SourceInterpretationDriver):void {
 for(const key of routes){const entries=driver.parser.recordSets.filter(r=>r.key===key);const r=entries[0];
 if(entries.length!==1||JSON.stringify([r.locator,r.idRule,r.emits,r.parent,r.source,r.region])!==JSON.stringify([...definitions[key],undefined,undefined].slice(0,6)))throw new Error('Invalid sheet driver route configuration: '+key);validateRouteKeys(r);}
 validateCues(driver);
}
function validateCues(driver:SourceInterpretationDriver):void {
 const get=(key:string)=>driver.parser.recordSets.find(r=>r.key===key)!;
 if(get('spellcastingFocusItems').startMarker!=='THEN DECIDE WHAT YOU CARRY'||get('spellcastingFocusItems').endMarker!=='YOUR SPELLS IN:')throw new Error('Invalid focus driver cues');
 if(get('sharedAdvancement').startMarker!=='TIER 4: LEVELS 8'||get('sharedAdvancement').checklistMarker!=='Choose two options from the list below')throw new Error('Invalid advancement driver cues');
 for(const key of ['classGuides.classAdvancement','sharedAdvancement.options'])if(get(key).tierMarkers?.map(s=>s.toLowerCase()).join('|')!=='tier 2|tier 3|tier 4')throw new Error('Invalid driver tier cues');
}
class SheetReconstructor implements SheetSourceReconstructor {
 readonly #reader:NormalizedMarkdownReader;readonly #driver:SourceInterpretationDriver;
 constructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver){this.#reader=reader;this.#driver=driver;}
 async parse(input:ReadNormalizedSourceInput):Promise<SheetSourceFacts>{if(!this.#driver.sources.some(s=>s.id===input.sourceId&&s.role==='characterSheets'))throw new Error('Unsupported sheet source');return parseSheetSource(this.#reader,input);}
 resolveDeferredEquipment(input:SheetDeferredEquipmentResolutionInput):SheetAssociationResult{return resolveDeferredSheetEquipment(input,this.#driver);}
 associate(input:SheetAssociationInput):SheetAssociationResult{return associateSheets(input,this.#driver);}
}
export function createSheetSourceReconstructor(reader:BoundNormalizedMarkdownReader,driver:CompilerFormatDriver,requestedSheetRoutes:readonly string[],options:SourceCompatibilityOptions & SheetSourceOwnerOptions):CompatibleSourceSheetReconstructor;
export function createSheetSourceReconstructor(reader:BoundNormalizedMarkdownReader,driver:CompilerFormatDriver,requestedSheetRoutes:readonly string[],options?:SheetSourceOwnerOptions):SourceSheetReconstructor;
export function createSheetSourceReconstructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver,requestedSheetRoutes:readonly string[]):SheetSourceReconstructor;
export function createSheetSourceReconstructor(reader:NormalizedMarkdownReader,driver:SourceInterpretationDriver|CompilerFormatDriver,requestedSheetRoutes:readonly string[],options?:(SourceCompatibilityOptions & SheetSourceOwnerOptions)|SheetSourceOwnerOptions):SheetSourceReconstructor|SourceSheetReconstructor|CompatibleSourceSheetReconstructor {
 if(driver.schemaVersion===3){const owner=sourceSheetOwner(reader,driver,requestedSheetRoutes,options?.reviewedIdentityMatcher);return options&&'catalog'in options?compatibleSheetOwner(owner,driver,options):owner;}
 if(requestedSheetRoutes.length!==routes.length||new Set(requestedSheetRoutes).size!==routes.length||!routes.every(r=>requestedSheetRoutes.includes(r)))throw new Error('Missing/invalid sheet route scope');validateDriver(driver);return new SheetReconstructor(reader,driver);
}

function sheetGrammar(driver:CompilerFormatDriver):CompilerRecordGrammar {
 const rules=recordGrammar(driver,'rules'),sheets=recordGrammar(driver,'characterSheets');
 return {...rules,parser:{...rules.parser,sheetLayouts:sheets.parser.sheetLayouts,recordSets:[...rules.parser.recordSets,...sheets.parser.recordSets]}};
}

function sourceSheetOwner(reader:NormalizedMarkdownReader,driver:CompilerFormatDriver,scope:readonly string[],identityMatcher?:ReviewedSheetIdentityMatcher):SourceSheetReconstructor {
 if(scope.length!==routes.length||new Set(scope).size!==routes.length||!routes.every(route=>scope.includes(route)))throw Error('Invalid sheet route scope');
 const configured=validatedFormatDriver(driver),grammar=sheetGrammar(configured);
 return Object.freeze({
  async parse(input:SourceContributionInput){
   input={...input,binding:{...input.binding}};
   try {
    input.signal?.throwIfAborted();
    if(input.sourceId!==input.binding.sourceId||input.binding.format!=='daggerheart-character-sheets-v2'||!/^[a-f0-9]{64}$/u.test(input.binding.pdfSha256))throw Error('Invalid sheet source binding');
    return await parseSheetSource(reader,input);
   }catch(error){input.signal?.throwIfAborted();throw sourceDiagnostic('invalid-content',error instanceof Error?error.message:String(error),input.sourceId,'associate');}
  },
  associate:(input:SourceSheetAssociationInput)=>associateSourceSheets(input,grammar,identityMatcher),
  resolveDeferredEquipment:(input:SheetDeferredEquipmentResolutionInput)=>resolveDeferredSheetEquipment(input,grammar)
 });
}

function compatibleSheetOwner(owner: SourceSheetReconstructor, driver: CompilerFormatDriver,
  options: SourceCompatibilityOptions & SheetSourceOwnerOptions): CompatibleSourceSheetReconstructor {
  const configured = validatedFormatDriver(driver);
  const policy = readSourceCompatibilityCatalog(options.catalog, configured);
  const digest = options.digest;
  const grammar = sheetGrammar(configured);
  return Object.freeze({ ...owner, async associate(input: CompatibleSourceSheetAssociationInput) {
    const snapshot = snapshotCompatibilityInput({ sourceReconstruction: input.rules, reconstruction: input.rules,
      contributors: input.contributors, bindings: input.bindings, signal: input.signal });
    const sources = freezeData(structuredClone(input.sources));
    const captured = { ...input, rules: snapshot.reconstruction, sources, contributors: snapshot.contributors, bindings: snapshot.bindings };
    const authorized = await authorizedWorksheetRules(captured, snapshot, policy.worksheetRules, policy.sheetTemplates, digest);
    input.signal?.throwIfAborted();
    return associateCompatibleSourceSheets(captured, grammar, authorized, options.reviewedIdentityMatcher);
  } });
}

/** Hash the entire typed worksheet context, retaining every field except diagnostic spans. */
export function fingerprintWorksheetContext(section: SheetSectionFact, digest: SourceDigest): Promise<string> {
  const context: unknown = JSON.parse(JSON.stringify(section, (key, value) => key === 'span' ? undefined : value));
  return compatibilityHash(context, digest);
}

function worksheetClass(section: SheetSectionFact, input: SourceSheetAssociationInput) {
  const classes = input.rules.records.filter(entry => entry.collection === 'classes'
    && entry.record.name.toLowerCase() === section.detectedName.toLowerCase());
  if (classes.length !== 1 || classes[0].collection !== 'classes') return;
  return classes[0].record;
}

function worksheetTarget(classId: string, name: string, input: SourceSheetAssociationInput): CanonicalTargetAddress {
  const cls = input.rules.records.find(entry => entry.collection === 'classes' && entry.record.id === classId);
  if (!cls || cls.collection !== 'classes') throw Error('Missing worksheet class');
  const targets: CanonicalTargetAddress[] = [];
  if (cls.record.hopeFeature.name.toLowerCase() === name.toLowerCase()) {
    targets.push({ collection: 'classes.hopeFeature', parentIds: [classId], localId: 'hopeFeature' });
  }
  for (const feature of input.rules.records) {
    if (feature.collection === 'classFeatures' && feature.record.classId === classId && feature.record.name.toLowerCase() === name.toLowerCase()) {
      targets.push({ collection: 'classFeatures', parentIds: [], localId: feature.record.id });
    }
  }
  if (targets.length !== 1) throw Error('Missing/ambiguous named worksheet owner');
  return targets[0];
}

async function verifyWorksheetRule(rule: SheetCompatibilityRule, section: SheetSectionFact, text: string,
  context: SourceCompatibilityInput, digest: SourceDigest): Promise<void> {
  if (!rule.rulesContext.parts.length) throw Error('Missing whole worksheet rules context');
  if (await canonicalSourceFingerprint(worksheetRulesText(rule.owner, context), digest) !== rule.rulesTextSha256) throw Error('Changed worksheet rules text');
  if (await canonicalSourceFingerprint(text, digest) !== rule.worksheetTextSha256
    || await fingerprintWorksheetContext(section, digest) !== rule.worksheetContextSha256) throw Error('Unreviewed worksheet context');
  await verifyWorksheetSourceContext(rule, context, digest);
}

async function verifyWorksheetSourceContext(rule: SheetCompatibilityRule, context: SourceCompatibilityInput, digest: SourceDigest): Promise<void> {
  if (compatibilityTargetKey(rule.owner) !== compatibilityTargetKey(rule.rulesContext.target)
    || await fingerprintSourceDefinition(context.sourceReconstruction, rule.owner, digest) !== rule.rulesContext.definitionSha256) throw Error('Changed worksheet rules definition');
  for (const part of rule.rulesContext.parts) {
    const hashes = await fingerprintSourceContext(context, part, digest);
    if (!hashes.length || hashes.some(hash => hash !== part.sha256)) throw Error('Changed worksheet rules context');
  }
}

async function authorizeSection(section: SheetSectionFact, input: CompatibleSourceSheetAssociationInput,
  context: SourceCompatibilityInput, rules: readonly SheetCompatibilityRule[], digest: SourceDigest, authorized: Set<string>): Promise<void> {
  const cls = worksheetClass(section, input);
  if (!cls) return;
  const binding = input.bindings.filter(binding => binding.sourceId === section.span.sourceId);
  if (binding.length !== 1 || binding[0].format !== 'daggerheart-character-sheets-v2') throw Error('Invalid worksheet runtime binding');
  for (const field of section.fields) {
    if (field.value.kind !== 'namedRule') continue;
    const target = worksheetTarget(cls.id, field.value.name, input);
    const matches = rules.filter(rule => rule.classId === cls.id && compatibilityTargetKey(rule.owner) === compatibilityTargetKey(target));
    if (!matches.length) continue;
    if (matches.length !== 1) throw Error('Ambiguous worksheet policy');
    await verifyWorksheetRule(matches[0], section, field.value.text, context, digest);
    authorized.add(JSON.stringify([cls.id, field.value.name.toLowerCase(), field.value.text, field.span.sourceId]));
  }
}

async function authorizedWorksheetRules(input: CompatibleSourceSheetAssociationInput,
  context: SourceCompatibilityInput, rules: readonly SheetCompatibilityRule[], templates: readonly SheetTemplateCompatibility[], digest: SourceDigest): Promise<ReadonlySet<string>> {
  validateWorksheetSources(input);
  const authorized = new Set<string>();
  for (const source of input.sources) for (const section of source.sections) {
    context.signal?.throwIfAborted();
    await verifyGenericTemplate(section, templates, digest);
    await authorizeSection(section, input, context, rules, digest, authorized);
  }
  return authorized;
}

function worksheetRulesText(target: CanonicalTargetAddress, context: SourceCompatibilityInput): string {
  const rootId = target.collection === 'classes.hopeFeature' ? target.parentIds[0] : target.localId;
  const records = context.sourceReconstruction.records.filter(entry => entry.record.id === rootId);
  const owner = records.find(entry => entry.collection === (target.collection === 'classes.hopeFeature' ? 'classes' : 'classFeatures'));
  if (owner?.collection === 'classes' && target.collection === 'classes.hopeFeature') return owner.record.hopeFeature.text;
  if (owner?.collection === 'classFeatures' && target.collection === 'classFeatures') return owner.record.text;
  throw Error('Missing worksheet rules text');
}

function validateWorksheetSources(input: CompatibleSourceSheetAssociationInput): void {
  if (new Set(input.bindings.map(binding => binding.sourceId)).size !== input.bindings.length) throw Error('Duplicate runtime bindings');
  for (const source of input.sources) {
    const bindings = input.bindings.filter(binding => binding.sourceId === source.sourceId);
    if (bindings.length !== 1 || bindings[0].format !== 'daggerheart-character-sheets-v2') throw Error('Missing sheet runtime binding');
    for (const section of source.sections) {
      if (section.span.sourceId !== source.sourceId || section.fields.some(field => field.span.sourceId !== source.sourceId)) throw Error('Mismatched worksheet source span');
    }
  }
}

async function verifyGenericTemplate(section: SheetSectionFact, templates: readonly SheetTemplateCompatibility[], digest: SourceDigest): Promise<void> {
  if (section.detectedName.toUpperCase() !== 'CHARACTER SHEET') return;
  const hash = await fingerprintWorksheetContext(section, digest);
  if (templates.filter(template => template.contextSha256 === hash).length !== 1) {
    throw sourceDiagnostic('unsupported-mechanics', 'Unknown structural character-sheet template context', section.span.sourceId, 'associate');
  }
}
