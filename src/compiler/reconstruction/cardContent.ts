import type { DomainCardContentBlock } from '../../app/types';
const named=/^([A-Z][A-Za-z'’]+(?:[ -][A-Z][A-Za-z'’]+){0,4}):\s*(\S.*)$/u;
const lead=/choose one of the following options(?:, then make a [^.:\n]+)?:|from the following options:/iu;
function namedOptions(lines:readonly string[]):DomainCardContentBlock[]|undefined {
  const items:{name:string;text:string}[]=[];
  for (const line of lines) {
    const match=named.exec(line);
    if (match) {items.push({name:match[1],text:match[2]});continue;}
    if (!items.length || line.startsWith('• ')) return undefined;
    items.at(-1)!.text+=' '+line;
  }
  return items.length>=2?[{kind:'options',items}]:undefined;
}
function textBlock(lines:readonly string[]):DomainCardContentBlock[] {return lines.length?[{kind:'text',text:lines.join(' ')}]:[];}
function bulletPositions(lines:readonly string[],start:number):number[] {return lines.map((line,i)=>line.startsWith('• ') && i>start?i:-1).filter(i=>i>=0);}
function bulletOptions(lines:readonly string[]):DomainCardContentBlock[]|undefined {
  const start=lines.findIndex(line=>/choose one of the following options|from the following options/iu.test(line));if (start<0) return undefined;
  const positions=bulletPositions(lines,start);if (positions.length<2) return undefined;
  const leadIn=lines.slice(start,positions[0]).join(' ');if (!lead.test(leadIn)) return undefined;
  const items=positions.map((position,i)=>({text:lines.slice(position,positions[i+1] ?? position+1).join(' ').slice(2)}));
  return [...textBlock(lines.slice(0,start)),{kind:'options',leadIn,items},...textBlock(lines.slice(positions.at(-1)!+1))];
}
export function cardContent(lines:readonly string[]):DomainCardContentBlock[]|undefined {return namedOptions(lines) ?? bulletOptions(lines);}
