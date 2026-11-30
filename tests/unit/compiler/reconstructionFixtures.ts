import { readFileSync } from 'node:fs';
import type { SourceInterpretationDriver } from '../../../src/compiler/driver/SourceInterpretationDriver.ts';
const configuredSourceDriver: SourceInterpretationDriver = JSON.parse(readFileSync('docs/srd-interpretation-manifest.json','utf8'));
// Synthetic Markdown fixtures deliberately have fixture hashes rather than release PDF bytes.
export const sourceDriver: SourceInterpretationDriver = {...configuredSourceDriver,sources:configuredSourceDriver.sources.map(({pdfSha256:_pin,...source})=>source)};
export function syntheticAdvancementText(id: string): string { return id==='multiclass'?'Multiclass: An original fixture advancement.':`Original fixture advancement ${id}.`; }
export const driver: SourceInterpretationDriver = {...sourceDriver,
 sources:sourceDriver.sources.map(({pdfSha256: _pin,...source})=>source),
 identity:{...sourceDriver.identity,reviewedIds:sourceDriver.identity.reviewedIds.map(row=>{
  if(row.recordSet==='sharedAdvancement.options'||row.recordSet==='classGuides.classAdvancement')return {recordSet:row.recordSet,parentName:row.parentName,id:row.id,name:syntheticAdvancementText(row.id)};
  if(row.recordSet==='transformations.questions')return {recordSet:row.recordSet,parentName:row.parentName,id:row.id,name:'Which invented fixture memory matters to you?'};
  return row;
 })},
};
export const sourceId = driver.parser.rulesSourceId;
export const routes = ['communities','communities.features','weapons','weapons.features','armors','armors.features'];
export const header = `# ${sourceId}\n> source: ${sourceId}\n> role: rules\n> driver-rules: 2.0\n> format: 2\n> normalization: 5\n> sha256: ${'a'.repeat(64)}\n\n`;
export const community = '## COMMUNITIES\n\n### NEWBORNE\n\nA new community.\n\n#### COMMUNITY FEATURE\n\n##### Enduring:\n\nA literal \\| pipe and 😀.\n\n';
export const equipment = '## EQUIPMENT\n\n### PRIMARY WEAPON TABLES\n\n#### TIER 1 (LEVEL 1)\n\n| Name | Trait | Range | Damage | Burden | Feature |\n| --- | --- | --- | --- | --- | --- |\n| New Sword | Finesse | Very Close | d8+1 phy | One-Handed | Reliable: A \\| pipe. |\n\n### ARMOR TABLES\n\n#### TIER 2 (LEVELS 2-4)\n\n| Name | Base Thresholds | Base Score | Feature |\n| --- | --- | --- | --- |\n| New Mail | 6 / 15 | 3 | Flexible: +1 to Evasion |\n\n';
export async function* chunks(text: string, width = 7) { for (let i=0;i<text.length;i+=width) yield text.slice(i,i+width); }
export const document = (body:string) => header+body+'> complete: 1\n';
export const emptyMetadata = {schemaVersion:2,driverSchemaVersion:2,rulesVersion:'2.0',records:[]};
export const address = {collection:'weapons',parentIds:[],localId:'new-sword'};
export const bindingSource = {sourceId,recordSet:'weapons.features',parentIds:['new-sword'],sourceOrder:1,part:'text'};
export function metadata() {return structuredClone({...emptyMetadata,records:[{sourceId,recordSet:'weapons',recordId:'new-sword',target:address,data:{enhancements:[{id:'new-sword-reliable',duration:{kind:'while_equipped'},effects:[{type:'modifier',target:'combat.attack_roll',operation:'add',amount:{kind:'fixed',value:1}}]}]},sourceBindings:[{destination:'enhancements[id=new-sword-reliable].name',source:{...bindingSource,part:'name'}},{destination:'enhancements[id=new-sword-reliable].sourceText',source:bindingSource}]}]});}
