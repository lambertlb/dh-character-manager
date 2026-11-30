import type {
  DomainCardCatalogEntry,
  DomainCardContentBlock,
  EquipmentCatalogEntry,
} from '../types';

export interface DetailModel {
  title: string;
  subtitle?: string;
  body?: string;
  lines: string[];
}

export interface CardDetailModel {
  title: string;
  level: number | null;
  domainName: string;
  cardKind: string;
  recallCost: number | null;
  text: string;
  contentBlocks: DomainCardContentBlock[];
}

type CardDetailSource = Pick<
  DomainCardCatalogEntry,
  'title' | 'level' | 'domainName' | 'cardKind' | 'recallCost' | 'text' | 'contentBlocks'
>;

type EquipmentDetailSource = Pick<
  EquipmentCatalogEntry,
  'title' | 'subtitle' | 'summary' | 'detailLines' | 'featureLines' | 'enhancementLines' | 'enhancementDetailLines'
>;

function hasDisplayText(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

export function hasDetailModelContent(model: DetailModel): boolean {
  return hasDisplayText(model.body)
    || model.lines.some((line) => hasDisplayText(line));
}

function appendUniqueDisplayLines(target: string[], lines: string[], omittedLines: Set<string> = new Set()): void {
  for (const line of lines) {
    const displayLine = line.trim();
    const displayKey = createDetailLineKey(displayLine);

    if (
      displayLine
      && !omittedLines.has(displayKey)
      && !hasEquivalentDetailLine(target, displayLine)
    ) {
      target.push(displayLine);
    }
  }
}

function createDetailLineKey(line: string): string {
  return line.trim().replace(/\s+/g, ' ').toLowerCase();
}

function readDetailLineSuffixKey(line: string): string | null {
  const suffix = /^([^:]{1,40}):\s+(.+)$/.exec(line)?.[2]?.trim();
  return suffix ? createDetailLineKey(suffix) : null;
}

function hasEquivalentDetailLine(lines: string[], candidate: string): boolean {
  const candidateKey = createDetailLineKey(candidate);
  return lines.some((line) => (
    createDetailLineKey(line) === candidateKey
      || readDetailLineSuffixKey(line) === candidateKey
  ));
}

function readDescriptionLikeLines(source: EquipmentDetailSource): string[] {
  const enhancementLineKeys = new Set((source.enhancementLines ?? []).map(createDetailLineKey));
  return (source.enhancementDetailLines ?? []).filter((line) => (
    !enhancementLineKeys.has(createDetailLineKey(line))
  ));
}

function isStandaloneSummary(source: EquipmentDetailSource): boolean {
  const summary = source.summary.trim();
  return Boolean(summary)
    && !hasEquivalentDetailLine(source.detailLines, summary)
    && !hasEquivalentDetailLine(source.featureLines, summary)
    && !hasEquivalentDetailLine(source.enhancementLines ?? [], summary)
    && !hasEquivalentDetailLine(source.enhancementDetailLines ?? [], summary);
}

function readEquipmentDetailBody(source: EquipmentDetailSource, descriptionLines: string[]): string | undefined {
  return descriptionLines[0] ?? (isStandaloneSummary(source) ? source.summary : undefined);
}

function readOrderedEquipmentDetailLines(source: EquipmentDetailSource, omittedBody?: string): string[] {
  const lines: string[] = [];
  const omittedLines = new Set(
    [omittedBody?.trim() ?? '']
      .filter((line) => line.length > 0)
      .map(createDetailLineKey),
  );
  appendUniqueDisplayLines(lines, readDescriptionLikeLines(source), omittedLines);
  appendUniqueDisplayLines(lines, source.detailLines, omittedLines);
  appendUniqueDisplayLines(lines, source.featureLines, omittedLines);
  appendUniqueDisplayLines(lines, source.enhancementDetailLines ?? [], omittedLines);
  return lines;
}

export function buildEquipmentDetailModel(source: EquipmentDetailSource): DetailModel {
  const descriptionLines = readDescriptionLikeLines(source);
  const body = readEquipmentDetailBody(source, descriptionLines);

  return {
    title: source.title,
    subtitle: source.subtitle,
    body,
    lines: readOrderedEquipmentDetailLines(source, descriptionLines[0]),
  };
}

export function buildCardDetailModel(source: CardDetailSource): CardDetailModel {
  return {
    title: source.title,
    level: source.level ?? null,
    domainName: source.domainName,
    cardKind: source.cardKind,
    recallCost: source.recallCost ?? null,
    text: source.text,
    contentBlocks: source.contentBlocks ?? [],
  };
}
