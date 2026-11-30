import type { DriverSheetLayout, DriverSheetLayoutGroup } from '../driver/SourceInterpretationDriver.ts';
import { pageLines, panelPageLines, type PageLine } from './pageLayout.ts';
import type { ExtractedPage } from './types.ts';
import { plainProseLine, proseLinePitch } from './proseFlow.ts';

interface SheetBand {
  readonly markers: readonly PageLine[];
  readonly columnCount?: number;
}

function headingText(text: string): string { return text.trim().toUpperCase(); }

function matchesHeading(text: string, heading: string): boolean {
  const normalized = headingText(text);
  if (normalized === headingText(heading)) return true;
  return /^TIER \d+$/u.test(headingText(heading))
    && normalized.replace(/:(?:\s*LEVELS\s+.*)?$/u, '') === headingText(heading);
}

function headingBand(headings: readonly string[], lines: readonly PageLine[]): SheetBand[] {
  const matches = headings.map((heading) => lines.filter((line) => matchesHeading(line.text, heading)));
  if (matches.every((found) => found.length === 0)) return [];
  if (matches.some((found) => found.length !== 1)) throw new Error('Ambiguous sheet layout heading group');
  const markers = matches.map((found) => found[0]);
  validateMarkers(markers);
  return [{ markers }];
}

function validateMarkers(markers: readonly PageLine[]): void {
  for (let index = 1; index < markers.length; index++) {
    const prior = markers[index - 1];
    const current = markers[index];
    if (Math.abs(current.y - markers[0].y) > 3 || current.x <= prior.x) {
      throw new Error('Unaligned or reversed sheet layout heading group');
    }
  }
}

function tierBands(tierPattern: string, columnCount: number,
  lines: readonly PageLine[]): SheetBand[] {
  if (!Number.isInteger(columnCount) || columnCount < 1) throw new Error('Invalid sheet column count');
  const escaped = tierPattern.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace('<number>', '(\\d+)');
  const pattern = new RegExp(`^${escaped}$`, 'iu');
  const markers = lines.filter((line) => pattern.test(line.text)).sort((a, b) => b.y - a.y);
  const names = markers.map((line) => headingText(line.text));
  if (new Set(names).size !== names.length) throw new Error('Duplicate sheet tier band');
  return markers.map((marker) => ({ markers: [marker], columnCount }));
}

function groupBands(group: DriverSheetLayoutGroup, lines: readonly PageLine[]): SheetBand[] {
  return 'headings' in group ? headingBand(group.headings, lines) : tierBands(group.tierPattern, group.columnCount, lines);
}

function bandBoundaries(band: SheetBand, page: ExtractedPage): number[] {
  if (band.columnCount === undefined) {
    const centers = band.markers.map((line) => (line.x + line.endX) / 2);
    return centers.slice(1).map((x, index) => (centers[index] + x) / 2);
  }
  const body = page.items.filter((item) => item.text.trim());
  const start = Math.min(...body.map((item) => item.transform[4]));
  const end = Math.max(...body.map((item) => item.transform[4] + item.width));
  return Array.from({ length: band.columnCount - 1 }, (_, index) =>
    start + (end - start) * (index + 1) / band.columnCount!);
}

function readBand(page: ExtractedPage, band: SheetBand, floor: number): PageLine[] {
  const ceiling = band.markers[0].y + 3;
  const items = page.items.filter((item) => item.transform[5] <= ceiling && item.transform[5] > floor);
  const body = band.columnCount === undefined ? items : items.filter((item) =>
    Math.abs(item.transform[5] - band.markers[0].y) > 3);
  const scoped = { ...page, items: body };
  const lines = panelPageLines(scoped, bandBoundaries(band, scoped));
  if (band.columnCount !== undefined) {
    const occupied = new Set(lines.map((line) => line.panel));
    if (occupied.size !== band.columnCount) throw new Error('Incomplete sheet tier columns');
    return [...band.markers, ...lines];
  }
  return lines;
}

function headerPanels(left: readonly PageLine[], right: readonly PageLine[], heading: string): boolean {
  if (left.length < 2 || right.length < 2) return false;
  if (!left.some((line) => headingText(line.text) === headingText(heading))) return false;
  if (Math.max(...left.map((line) => line.endX)) > Math.min(...right.map((line) => line.x))) return false;
  const bottom = Math.max(Math.min(...left.map((line) => line.y)), Math.min(...right.map((line) => line.y)));
  const top = Math.min(Math.max(...left.map((line) => line.y)), Math.max(...right.map((line) => line.y)));
  return bottom <= top;
}

function headerLines(page: ExtractedPage, heading: string): PageLine[] {
  const lines = pageLines(page, false);
  const anchors = lines.filter((line) => line.text.trim()).sort((a, b) => a.x - b.x);
  if (anchors.length < 4) return lines;
  const gaps = anchors.slice(1).map((line, index) => line.x - anchors[index].x);
  const largest = Math.max(...gaps);
  if (largest < page.width / 5) return lines;
  if (gaps.filter((gap) => Math.abs(gap - largest) <= 0.5).length !== 1) {
    throw new Error('Ambiguous sheet header gutter');
  }
  const split = gaps.indexOf(largest) + 1;
  if (!headerPanels(anchors.slice(0, split), anchors.slice(split), heading)) {
    throw new Error('Invalid sheet header panels');
  }
  return centeredHeaderLines(panelPageLines(page, [(anchors[split - 1].x + anchors[split].x) / 2]));
}

function centeredContinuation(prior: PageLine | undefined, current: PageLine): boolean {
  if (!prior || prior.panel !== 1 || current.panel !== 1) return false;
  if (!plainProseLine(prior) || !plainProseLine(current)) return false;
  return prior.size === current.size
    && Math.abs((prior.x + prior.endX - current.x - current.endX) / 2) <= 3
    && prior.y > current.y && prior.y - current.y <= proseLinePitch(prior);
}

function centeredHeaderLines(lines: readonly PageLine[]): PageLine[] {
  const result: PageLine[] = [];
  let prior: PageLine | undefined;
  for (const current of lines) {
    if (centeredContinuation(prior, current)) {
      const last = result.at(-1)!;
      result[result.length - 1] = { ...last, text: `${last.text} ${current.text}`,
        x: Math.min(last.x, current.x), endX: Math.max(last.endX, current.endX) };
    } else result.push(current);
    prior = current;
  }
  return result;
}

export function sheetLayoutLines(page: ExtractedPage, layouts: readonly DriverSheetLayout[]): PageLine[] | undefined {
  const raw = pageLines(page, false);
  const selected = layouts.filter((layout) => raw.some((line) => headingText(line.text) === headingText(layout.pageHeading)));
  if (selected.length > 1) throw new Error('Multiple sheet layouts match page');
  if (selected.length === 0) return undefined;
  const bands = selected[0].groups.flatMap((group) => groupBands(group, raw));
  if (bands.length === 0) return undefined;
  for (let index = 1; index < bands.length; index++) {
    if (bands[index].markers[0].y >= bands[index - 1].markers[0].y - 3) {
      throw new Error('Reversed sheet layout bands');
    }
  }
  const header = headerLines({ ...page, items: page.items.filter((item) =>
    item.transform[5] > bands[0].markers[0].y + 3) }, selected[0].pageHeading);
  return [...header, ...bands.flatMap((band, index) => readBand(page, band,
    index + 1 < bands.length ? bands[index + 1].markers[0].y + 3 : -Infinity))];
}
