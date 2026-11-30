import { repairText } from './repairs.ts';
import type { ExtractedPage, ExtractedTextItem } from './types.ts';
import type { SourceRole } from '../driver/SourceInterpretationDriver.ts';

export interface PageLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly endX: number;
  readonly size: number;
  readonly page: number;
  readonly panel?: number;
}

const baselineTolerance = 3;
const phraseGap = 20;

export function publisherNotice(page: ExtractedPage, role: SourceRole): string | undefined {
  if (role !== 'characterSheets') return undefined;
  return page.items.map((item) => repairText(item.text)).find((text) =>
    /^Daggerheart © Darrington Press \d{4}$/u.test(text));
}

export function withoutPageFurniture(page: ExtractedPage, role: SourceRole): ExtractedPage {
  if (role === 'characterSheets') {
    return { ...page, items: page.items.filter((item) => item.transform[5] >= 35
      || !/^Daggerheart © Darrington Press \d{4}$/u.test(repairText(item.text))) };
  }
  const footerItems = page.items.filter((item) => item.transform[5] < 35 && item.text.trim());
  const footerTitle = footerItems.map((item) => repairText(item.text)).join(' ');
  const hasSourceFooter = footerTitle.includes('Daggerheart SRD');
  return { ...page, items: page.items.filter((item) => {
    if (item.transform[5] >= 35) return true;
    const label = repairText(item.text);
    if (label === String(page.pageNumber)) return false;
    return !hasSourceFooter || !['Daggerheart', 'SRD', 'Daggerheart SRD'].includes(label);
  }) };
}

function ordered(items: readonly ExtractedTextItem[], width: number,
  allowColumns: boolean, minimumColumnItems: number): number[] {
  const indexes = items.map((_, index) => index).filter((index) => items[index].text !== ''
    && !structuralGutter(items[index]));
  const split = width / 2 - 20;
  let left = 0;
  let right = 0;
  for (const item of items) {
    if (item.text.length < 8) continue;
    const x = item.transform[4];
    if (x < split - 20) left += 1;
    else if (x >= split - 5) right += 1;
  }
  const sort = (values: number[]) => values.sort((a, b) =>
    items[b].transform[5] - items[a].transform[5]
      || items[a].transform[4] - items[b].transform[4] || a - b);
  if (!allowColumns || left < minimumColumnItems || right < minimumColumnItems) return sort(indexes);
  const columns = inlineColumns(items, [split]);
  return [...sort(indexes.filter((index) => columns[index] === 0)),
    ...sort(indexes.filter((index) => columns[index] === 1))];
}

function inlineColumns(items: readonly ExtractedTextItem[], boundaries: readonly number[]): number[] {
  const columns: number[] = [];
  let prior: ExtractedTextItem | undefined;
  let column = 0;
  for (const item of items) {
    if (!sameReadingLine(prior, item)) column = boundaries.filter((x) => item.transform[4] >= x).length;
    columns.push(column);
    prior = item.text === '' || structuralGutter(item) ? undefined : item;
  }
  return columns;
}

function structuralGutter(item: ExtractedTextItem): boolean {
  return item.text.trim() === '' && item.width > phraseGap;
}

export function panelPageLines(page: ExtractedPage, boundaries: readonly number[]): PageLine[] {
  const panels = inlineColumns(page.items, boundaries);
  return Array.from({ length: boundaries.length + 1 }, (_, panel) =>
    pageLines({ ...page, items: page.items.filter((_, index) => panels[index] === panel) }, false)
      .map((line) => ({ ...line, panel }))).flat();
}

export function sameReadingLine(prior: ExtractedTextItem | undefined, current: ExtractedTextItem): boolean {
  return prior !== undefined
    && !structuralGutter(current)
    && Math.abs(prior.transform[5] - current.transform[5]) <= baselineTolerance
    && current.transform[4] >= prior.transform[4] + prior.width - 3
    && current.transform[4] - (prior.transform[4] + prior.width) <= phraseGap;
}

function sourceLineText(items: readonly ExtractedTextItem[]): string {
  return items.map((item, index) => {
    const prior = items[index - 1];
    if (!prior || /\s$/u.test(prior.text) || /^\s/u.test(item.text)) return item.text;
    const gap = item.transform[4] - (prior.transform[4] + prior.width);
    return `${Math.abs(gap) <= 0.5 ? '' : ' '}${item.text}`;
  }).join('');
}

export function sourceLine(members: readonly ExtractedTextItem[], page: number): PageLine {
  return { text: repairText(sourceLineText(members)),
    x: Math.min(...members.map((member) => member.transform[4])), y: members[0].transform[5],
    endX: Math.max(...members.map((member) => member.transform[4] + member.width)),
    size: Math.max(...members.map((member) => Math.abs(member.transform[0]))), page };
}

export function pageLines(page: ExtractedPage, allowColumns = true,
  minimumColumnItems = 8): PageLine[] {
  const groups: number[][] = [];
  for (const index of ordered(page.items, page.width, allowColumns, minimumColumnItems)) {
    const lastGroup = groups.at(-1);
    const priorIndex = lastGroup?.at(-1);
    const prior = priorIndex === undefined ? undefined : page.items[priorIndex];
    const current = page.items[index];
    if (lastGroup && sameReadingLine(prior, current)) {
      lastGroup.push(index);
    } else groups.push([index]);
  }
  const lines = groups.map((group) => sourceLine(group.map((index) => page.items[index]), page.pageNumber));
  return orderParallelPanels(lines);
}

function orderParallelPanels(lines: readonly PageLine[]): PageLine[] {
  const tiers = lines.filter((line) => /^tier\s+\d+:/iu.test(line.text));
  if (tiers.length < 2) return [...lines];
  const starts = tiers.map((line) => line.x).sort((a, b) => a - b);
  if (starts.at(-1)! - starts[0] < 100) return [...lines];
  const panels = starts.map(() => [] as PageLine[]);
  for (const line of lines) {
    let nearest = 0;
    for (let index = 1; index < starts.length; index += 1) {
      if (Math.abs(line.x - starts[index]) < Math.abs(line.x - starts[nearest])) nearest = index;
    }
    panels[nearest].push({ ...line, panel: nearest });
  }
  return panels.flatMap((panel) => panel.sort((a, b) => b.y - a.y || a.x - b.x));
}
