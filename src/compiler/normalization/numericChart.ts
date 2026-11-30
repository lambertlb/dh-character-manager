import { sameReadingLine, sourceLine, type PageLine } from './pageLayout.ts';
import type { ExtractedPage, ExtractedTextItem } from './types.ts';
import type { TableHeader } from './tableFlow.ts';

export function isNumericChart(header: TableHeader): boolean {
  return header.labels[0].toLowerCase() === 'roll' && header.labels.at(-1)?.toLowerCase() === 'effect';
}
function columnAt(x: number, header: TableHeader): number {
  return header.columns.findIndex((anchor) => Math.abs(anchor - x) <= 8);
}
function completeKey(text: string): boolean { return /^\d+(?:-\d+)?$/u.test(text); }

function startsRun(group: readonly ExtractedTextItem[] | undefined, item: ExtractedTextItem, header: TableHeader): boolean {
  if (!group) return true;
  const column = columnAt(item.transform[4], header);
  const crossing = column >= 0 && column !== columnAt(group[0].transform[4], header);
  return crossing || !sameReadingLine(group.at(-1), item);
}

// Original stream runs retain contiguous font fragments before any column assignment.
function chartRuns(page: ExtractedPage, header: TableHeader): PageLine[] {
  const groups: ExtractedTextItem[][] = [];
  let group: ExtractedTextItem[] | undefined;
  for (const item of page.items) {
    if (!item.text.trim() && (item.text === '' || item.width > 20)) { group = undefined; continue; }
    if (startsRun(group, item, header)) {
      group = []; groups.push(group);
    }
    group!.push(item);
  }
  return groups.map((items) => ({ ...sourceLine(items, page.pageNumber), x: items[0].transform[4] }));
}
function belowHeader(runs: readonly PageLine[], header: TableHeader): PageLine[] {
  return runs.filter((line) => line.y < header.y - 3 && line.x >= header.startX - 15 && line.x < header.endX);
}
function keys(runs: readonly PageLine[], header: TableHeader): PageLine[] {
  return runs.filter((line) => columnAt(line.x, header) === 0 && completeKey(line.text));
}
export function numericChartHeader(page: ExtractedPage, header: TableHeader): TableHeader {
  const runs = belowHeader(chartRuns(page, header), header);
  const anchors = keys(runs, header);
  if (!anchors.length) throw new Error('Numeric chart has no row keys');
  const bottom = Math.min(...anchors.map((line) => line.y)) - 12;
  const foreign = runs.filter((line) => columnAt(line.x, header) < 0 && line.y >= bottom);
  return { ...header, endX: Math.min(header.endX, ...foreign.map((line) => line.x)) };
}
export function numericChartBoundary(page: ExtractedPage, header: TableHeader, floor: number): number {
  const runs = belowHeader(chartRuns(page, header), header);
  const anchors = keys(runs, header);
  const lastY = Math.min(...anchors.map((line) => line.y));
  const prose = runs.filter((line) => columnAt(line.x, header) === 0
    && !completeKey(line.text) && line.y < lastY);
  return Math.max(floor, ...prose.map((line) => line.y + 3));
}
function paragraphs(lines: readonly PageLine[]): PageLine[][] {
  const result: PageLine[][] = [];
  for (const line of [...lines].sort((a, b) => b.y - a.y)) {
    const previous = result.at(-1)?.at(-1);
    if (previous && previous.y - line.y <= Math.max(previous.size, line.size) * 1.25) result.at(-1)!.push(line);
    else result.push([line]);
  }
  return result;
}
function paragraphKey(lines: readonly PageLine[], anchors: readonly PageLine[]): number {
  const top = Math.max(...lines.map((line) => line.y)) + 3;
  const bottom = Math.min(...lines.map((line) => line.y)) - 3;
  const matches = anchors.map((line, index) => ({ line, index })).filter(({ line }) => line.y <= top && line.y >= bottom);
  if (matches.length !== 1) throw new Error('Missing or ambiguous numeric chart row key');
  return matches[0].index;
}
function fillColumn(rows: string[][], column: number, runs: readonly PageLine[], anchors: readonly PageLine[]): void {
  for (const paragraph of paragraphs(runs)) {
    const row = paragraphKey(paragraph, anchors);
    if (rows[row][column]) throw new Error('Ambiguous numeric chart cell paragraphs');
    rows[row][column] = paragraph.map((line) => line.text).join(' ');
  }
}
export function numericChartRows(page: ExtractedPage, header: TableHeader, floor: number): string[][] {
  const runs = belowHeader(chartRuns(page, header), header).filter((line) => line.y > floor);
  const anchors = keys(runs, header).sort((a, b) => b.y - a.y);
  if (!anchors.length) throw new Error('Numeric chart has no row keys');
  const rows = anchors.map((line) => header.labels.map((_, index) => index === 0 ? line.text : ''));
  for (let column = 1; column < header.columns.length; column += 1) {
    fillColumn(rows, column, runs.filter((line) => columnAt(line.x, header) === column), anchors);
  }
  if (rows.some((row) => row.some((cell) => !cell))) throw new Error('Incomplete numeric chart row');
  return rows;
}
