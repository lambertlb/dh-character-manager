import {sourceDiagnostic} from '../reconstruction/recordIdentity.ts';
import formatPolicy from '../../../docs/compiler-format-profiles.json' with {type:'json'};
import type {CompilerFormatDriver,CompilerFormatProfile,SourceRole} from '../driver/SourceInterpretationDriver';
import type {ExtractedPage} from './types';
import {pageLines} from './pageLayout.ts';
import {tableHeaders} from './tableFlow.ts';

function ordered(value:unknown):unknown {
  if(['undefined','function','symbol','bigint'].includes(typeof value))throw Error('Invalid format driver/profile value');
  if(Array.isArray(value))return value.map(ordered);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,child])=>[key,ordered(child)]));
}
/** Only supported grammar policy is accepted; document identities are never policy. */
export function validatedFormatDriver(driver:CompilerFormatDriver):CompilerFormatDriver {
  if(JSON.stringify(ordered(driver))!==JSON.stringify(ordered(formatPolicy)))throw Error('Unsupported format driver/profile grammar');
  return structuredClone(driver);
}
function worksheet(lines:readonly string[]):boolean {
  const labels=new Set(lines.map(text=>text.toLowerCase()));
  return ['name','heritage','evasion','armor','hope','stress','strength','agility','finesse','instinct','presence','knowledge'].every(label=>labels.has(label));
}
function guide(lines:readonly string[]):boolean {
  return lines.some(text=>text.includes('CHARACTER GUIDE'))&&['SUGGESTED TRAITS','INVENTORY','BACKGROUND QUESTIONS'].every(label=>lines.includes(label));
}
export class FormatDetector {
  readonly #driver:CompilerFormatDriver;readonly sourceId:string;
  #sheets=false;
  #rulesHeading=false;
  #rulesStructure=false;
  #role:SourceRole='rules';
  #externalConfirmed=false;#externalTitle=false;#externalTier=false;#externalOption=false;#externalSetup=false;
  constructor(driver:CompilerFormatDriver,sourceId=''){this.#driver=driver;this.sourceId=sourceId;}
  observe(page:ExtractedPage):SourceRole {
    const lines=pageLines(page).map(line=>line.text.trim());
    if(worksheet(lines)||guide(lines))this.#sheets=true;
    this.#observeRules(page,lines);
    this.#observeExternal(lines);
    if(this.#sheets&&this.#rulesHeading&&this.#rulesStructure)throw sourceDiagnostic('ambiguous-format','Ambiguous or mixed source formats',this.sourceId,'normalize');
    if(this.#sheets)this.#role='characterSheets';
    return this.#role;
  }
  #observeRules(page:ExtractedPage,lines:readonly string[]):void {
    const rules=this.#profile('rules');
    if(lines.some(line=>Object.values(rules.topLevelHeadings).includes(line)))this.#rulesHeading=true;
    const candidates=rules.recordSets.flatMap(route=>route.headers?[route.headers]:route.header?[route.header.split(/\s+/u)]:[]);
    if(tableHeaders(page,candidates).length)this.#rulesStructure=true;
    if(rules.recordSets.some(route=>route.marker&&lines.includes(route.marker)))this.#rulesStructure=true;
  }
  #observeExternal(lines:readonly string[]):void {
    for(const line of lines)this.#externalLine(line);
  }
  #externalLine(line:string):void {
    if(/^[A-Z][A-Z '’&-]+$/u.test(line)&&!/^TIER /u.test(line))this.#externalTitle=true;
    if(this.#externalTitle&&/^TIER [1-4]$/u.test(line))this.#externalTier=true;
    if(this.#externalTier&&/^\([^)]+\)/u.test(line))this.#externalOption=true;
    this.#externalSetupLine(line);
    if(this.#externalOption)this.#confirmExternal();
  }
  #externalSetupLine(line:string):void {
    if(this.#externalTitle&&/^STEP [1-9]\d*:\s+.+/u.test(line))this.#externalSetup=true;
    if(this.#externalSetup&&/^(?:LEVELING UP|RULES)$/u.test(line))this.#confirmExternal();
  }
  #confirmExternal():void {this.#externalConfirmed=true;}
  finish():CompilerFormatProfile {
    if(this.#sheets)return this.#profile('characterSheets');
    if(this.#externalConfirmed||this.#rulesHeading&&this.#rulesStructure)return this.#profile('rules');
    throw sourceDiagnostic('unsupported-format','Unsupported source format: required document structure is missing',this.sourceId,'normalize');
  }
  #profile(role:SourceRole):CompilerFormatProfile {return this.#driver.profiles.find(profile=>profile.role===role)!;}
}
