import { escapeSource, sourceBlock } from './markdown.ts';
import type { PageLine } from './pageLayout.ts';
import type { SourceRole } from '../driver/SourceInterpretationDriver.ts';
interface PendingBlock {
  readonly kind: 'paragraph' | 'list';
  text: string;
  readonly prefix: string;
  readonly indent: string;
  last: PageLine;
}

const namedFeature = /^([A-Z][^:]{2,65}:)\s+(.+)$/u;

export function proseLinePitch(line: PageLine): number { return Math.max(10.5, line.size * 1.25); }

export function plainProseLine(line: PageLine): boolean {
  return headingLevel(line, new Set(), 'characterSheets') === undefined
    && listMarker(line.text) === undefined && !namedFeature.test(line.text);
}

export function headingLevel(line: PageLine, topHeadings: ReadonlySet<string>, role: SourceRole): number | undefined {
  if (topHeadings.has(line.text)) return 2;
  if (/^tier\s+\d+:/iu.test(line.text)) return 4;
  if (/^[A-Z][^:]{1,64}:$/u.test(line.text)) return 5;
  if (line.size >= 12 && line.text.length < 90) return role === 'characterSheets' ? 2 : 3;
  return isUpperHeading(line.text) ? (line.size >= 12 ? 3 : 4) : undefined;
}

function isUpperHeading(text: string): boolean {
  return text.length < 90 && /[A-Z]/u.test(text)
    && text === text.toUpperCase() && !/[.!?]$/u.test(text);
}

function listMarker(text: string): { prefix: string; body: string } | undefined {
  const unordered = /^(?:[•◦□▪]\s*|-\s+)(.+)$/u.exec(text);
  if (unordered) return { prefix: '- ', body: unordered[1] };
  const numbered = /^(\d+)\.\s+(.+)$/u.exec(text);
  if (numbered) return { prefix: `${numbered[1]}. `, body: numbered[2] };
  return undefined;
}

function canContinue(block: PendingBlock, line: PageLine, pageHeight: number, pageWidth: number): boolean {
  if (block.last.page === line.page) {
    return sameColumnContinuation(block, line) || nextColumnContinuation(block, line, pageHeight, pageWidth);
  }
  return block.last.page + 1 === line.page && block.last.y < 70
    && line.y > pageHeight - 70 && Math.abs(block.last.x - line.x) <= 12;
}

function sameColumnContinuation(block: PendingBlock, line: PageLine): boolean {
  return Math.abs(block.last.x - line.x) <= 70 && block.last.y - line.y > 0
    && block.last.y - line.y <= proseLinePitch(block.last);
}

function nextColumnContinuation(block: PendingBlock, line: PageLine,
  pageHeight: number, pageWidth: number): boolean {
  return line.x - block.last.x > pageWidth * 0.3
    && block.last.y < pageHeight * 0.25 && line.y > pageHeight * 0.75
    && !/[.!?]$/u.test(block.text);
}

export class ProseFlow {
  #pending?: PendingBlock;
  #checklistActive = false;
  #listLevels: number[] = [];
  #lastPanel?: number;
  readonly #headings: ReadonlySet<string>;
  #role: SourceRole;
  readonly #checklistMarkers: readonly string[];

  constructor(headings: ReadonlySet<string>, role: SourceRole, checklistMarkers: readonly string[]) {
    this.#headings = headings;
    this.#role = role;
    this.#checklistMarkers = checklistMarkers;
  }

  setRole(role:SourceRole):void {this.#role=role;}

  accept(line: PageLine, pageHeight: number, pageWidth: number): string[] {
    const chunks = this.#enterPanel(line.panel);
    const level = headingLevel(line, this.#headings, this.#role);
    if (level !== undefined) {
      chunks.push(...this.flush());
      this.#checklistActive = false;
      this.#listLevels = [];
      chunks.push(sourceBlock(`${'#'.repeat(level)} ${escapeSource(line.text)}`));
      return chunks;
    }
    if (this.#checklistMarkers.some((marker) => line.text.startsWith(marker))) {
      chunks.push(...this.flush());
      this.#checklistActive = true;
      this.#pending = { kind: 'paragraph', prefix: '', text: line.text,
        indent: '',
        last: line };
      return chunks;
    }
    const named = namedFeature.exec(line.text);
    if (named) {
      chunks.push(...this.flush());
      chunks.push(sourceBlock(`##### ${escapeSource(named[1])}`));
      this.#pending = { kind: 'paragraph', prefix: '', text: named[2],
        indent: '',
        last: line };
      return chunks;
    }
    const list = listMarker(line.text);
    if (list) {
      chunks.push(...this.flush());
      this.#pending = { kind: 'list', prefix: list.prefix, text: list.body,
        indent: this.#listIndent(line.x),
        last: line };
      return chunks;
    }
    if (this.#pending && canContinue(this.#pending, line, pageHeight, pageWidth)) {
      this.#pending.text += ` ${line.text}`;
      this.#pending.last = line;
      return chunks;
    }
    chunks.push(...this.flush());
    this.#pending = { kind: this.#checklistActive ? 'list' : 'paragraph',
      prefix: this.#checklistActive ? '- ' : '', text: line.text,
      indent: this.#checklistActive ? this.#listIndent(line.x) : '',
      last: line };
    return chunks;
  }

  endPage(): string[] {
    return this.#pending && this.#pending.last.y >= 70 ? this.flush() : [];
  }

  flush(): string[] {
    if (!this.#pending) return [];
    const block = this.#pending;
    this.#pending = undefined;
    return [sourceBlock(`${block.prefix}${escapeSource(block.text)}`, block.indent)];
  }

  #listIndent(x: number): string {
    while (this.#listLevels.length && x < this.#listLevels.at(-1)! - 8) this.#listLevels.pop();
    if (!this.#listLevels.length || x > this.#listLevels.at(-1)! + 12) this.#listLevels.push(x);
    return '  '.repeat(this.#listLevels.length - 1);
  }

  #enterPanel(panel: number | undefined): string[] {
    if (panel === this.#lastPanel) return [];
    const chunks = this.flush();
    this.#checklistActive = false;
    this.#listLevels = [];
    this.#lastPanel = panel;
    return chunks;
  }
}
