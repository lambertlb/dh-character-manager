import { isNumericChart, numericChartRows } from './numericChart.ts';
import type { ExtractedPage } from './types.ts';
import { escapeTableHeaderLabel, tableRow } from './markdown.ts';
import { repairText } from './repairs.ts';

export interface TableHeader {
  readonly labels: readonly string[];
  readonly columns: readonly number[];
  readonly y: number;
  readonly startX: number;
  readonly endX: number;
}
interface PendingRow { cells: string[]; pages: Set<number> }
interface HeaderEntry { text: string; x: number; y: number }

function matchingLabel(entries: readonly HeaderEntry[], label: string, anchorY: number,
  afterX: number, beforeX: number): HeaderEntry | undefined {
  const parts = label.toLowerCase().split(/\s+/u);
  for (const start of entries) {
    if (start.text.toLowerCase() !== parts[0] || start.x <= afterX || start.x >= beforeX
      || Math.abs(start.y - anchorY) > 12) continue;
    let bottom = start.y;
    let previous = start;
    let matched = true;
    const sourceWords = [start.text];
    for (const part of parts.slice(1)) {
      const next = entries.find((entry) => entry.text.toLowerCase() === part
        && Math.abs(entry.x - start.x) <= 4 && previous.y - entry.y >= 0
        && previous.y - entry.y <= 12);
      if (!next) { matched = false; break; }
      bottom = next.y;
      previous = next;
      sourceWords.push(next.text);
    }
    if (matched) return { text: sourceWords.join(' '), x: start.x, y: bottom };
  }
  return undefined;
}

function headerLabel(entries: readonly HeaderEntry[], match: HeaderEntry, baseline: number,
  nextColumnX: number): string {
  const above = entries.find((entry) => entry.x >= match.x - 5 && entry.x < nextColumnX
    && entry.x <= match.x + 30
    && entry.y > baseline + 3 && entry.y <= baseline + 12
    && entry.text.trim().length > 0
    && !match.text.toLowerCase().startsWith(`${entry.text.toLowerCase()} `));
  return above ? `${above.text} ${match.text}` : match.text;
}

export function tableHeaders(page: ExtractedPage, candidates: readonly (readonly string[])[]): TableHeader[] {
  const entries = page.items.map((item) => ({ text: repairText(item.text), x: item.transform[4], y: item.transform[5] }));
  const result: TableHeader[] = [];
  for (const labels of candidates) {
    for (const first of entries.filter((entry) => entry.text.toLowerCase() === labels[0].toLowerCase())) {
      const endX = Math.min(page.width, ...entries.filter((entry) =>
        entry.text.toLowerCase() === labels[0].toLowerCase()
        && Math.abs(entry.y - first.y) <= 3 && entry.x > first.x).map((entry) => entry.x));
      let cursor = first.x - 1;
      const found = labels.map((label) => {
        const match = matchingLabel(entries, label, first.y, cursor, endX);
        if (match) cursor = match.x;
        return match;
      });
      if (found.every(Boolean)) {
        const baseline = Math.min(...found.map((entry) => entry!.y));
        const header = { labels: found.map((entry, index) => headerLabel(entries, entry!, baseline,
          found[index + 1]?.x ?? page.width)),
          columns: found.map((entry) => entry!.x), y: baseline,
          startX: first.x, endX };
        const previous = result.findIndex((entry) => Math.abs(entry.y - baseline) <= 3
          && Math.abs(entry.startX - first.x) <= 3);
        if (previous < 0) result.push(header);
        else if (result[previous].labels.length < header.labels.length) result[previous] = header;
      }
    }
  }
  return result.sort((a, b) => b.y - a.y || a.startX - b.startX);
}

function rowFragments(page: ExtractedPage, header: TableHeader, lowerY: number): string[][] {
  const rows = new Map<number, { text: string; x: number }[]>();
  for (const item of page.items) {
    const y = item.transform[5];
    if (!item.text.trim() || y >= header.y - 3 || y <= lowerY
      || item.transform[4] < header.startX - 15 || item.transform[4] >= header.endX) continue;
    const key = Math.round(y / 3) * 3;
    const fragments = rows.get(key) ?? [];
    fragments.push({ text: repairText(item.text), x: item.transform[4] });
    rows.set(key, fragments);
  }
  return [...rows.entries()].sort(([a], [b]) => b - a).map(([, fragments]) => {
    const cells = header.labels.map(() => '');
    for (const fragment of fragments.sort((a, b) => a.x - b.x)) {
      let column = 0;
      for (let index = 1; index < header.columns.length; index += 1) {
        if (fragment.x >= header.columns[index] - 8) column = index;
      }
      cells[column] += `${cells[column] ? ' ' : ''}${fragment.text}`;
    }
    return cells;
  });
}

function requiredCells(row: PendingRow, labels: readonly string[]): boolean {
  const discriminator = labels.findIndex((label) => label === 'Trait' || label === 'Thresholds');
  return Boolean(row.cells[0]?.trim()) && (discriminator < 0 || Boolean(row.cells[discriminator]?.trim()));
}

export class TableFlow {
  #header?: TableHeader;
  #row?: PendingRow;
  readonly #sourceId: string;

  constructor(sourceId: string) { this.#sourceId = sourceId; }

  get active(): boolean { return this.#header !== undefined; }
  get header(): TableHeader | undefined { return this.#header; }

  continuePage(pageHeight: number): void {
    if (this.#header) this.#header = { ...this.#header, y: pageHeight + 1 };
  }

  begin(header: TableHeader): string[] {
    const chunks: string[] = [];
    if (this.#header && (this.#header.labels.join('|') !== header.labels.join('|')
      || Math.abs(this.#header.startX - header.startX) > 100)) chunks.push(...this.finish());
    if (!this.#header) {
      chunks.push(`| ${header.labels.map(escapeTableHeaderLabel).join(' | ')} |\n`
        + `| ${header.labels.map(() => '---').join(' | ')} |\n`);
    }
    this.#header = header;
    return chunks;
  }

  accept(page: ExtractedPage, lowerY: number): string[] {
    if (!this.#header) return [];
    if (isNumericChart(this.#header)) return numericChartRows(page, this.#header, lowerY).map(tableRow);
    const chunks: string[] = [];
    for (const cells of rowFragments(page, this.#header, lowerY)) {
      const discriminator = this.#header.labels.findIndex((label) => label === 'Trait' || label === 'Thresholds');
      const starts = Boolean(cells[0]) && (discriminator < 0 || Boolean(cells[discriminator]));
      if (starts && this.#row) chunks.push(this.#emitRow());
      if (starts || !this.#row) this.#row = { cells, pages: new Set([page.pageNumber]) };
      else {
        cells.forEach((cell, index) => {
          if (cell) this.#row!.cells[index] += `${this.#row!.cells[index] ? ' ' : ''}${cell}`;
        });
        this.#row.pages.add(page.pageNumber);
      }
    }
    return chunks;
  }

  finish(): string[] {
    if (!this.#header) return [];
    const chunks = this.#row ? [this.#emitRow(), '\n'] : ['\n'];
    this.#header = undefined;
    return chunks;
  }

  #emitRow(): string {
    if (!this.#row || !this.#header || !requiredCells(this.#row, this.#header.labels)) {
      throw new Error(`Incomplete row in ${this.#sourceId} (${this.#header?.labels.join('/') ?? 'unknown table'})`
        + ` pages ${[...(this.#row?.pages ?? [])].join(',')} at x ${this.#header?.startX ?? '?'}`);
    }
    const chunk = tableRow(this.#row.cells);
    this.#row = undefined;
    return chunk;
  }
}
