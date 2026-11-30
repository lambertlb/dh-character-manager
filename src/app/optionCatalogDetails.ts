export interface OptionCatalogDetailFact {
  label: string;
  value: string;
}

export interface OptionCatalogDetailFeature {
  name?: string;
  text: string;
}

export interface OptionCatalogOptionDetail {
  title: string;
  facts: OptionCatalogDetailFact[];
  features: OptionCatalogDetailFeature[];
  text?: string;
}

export interface OptionCatalogDetailSource {
  id?: unknown;
  name?: unknown;
  text?: unknown;
  examples?: unknown;
  traitBonus?: unknown;
  evasionBonus?: unknown;
  attack?: unknown;
  advantages?: unknown;
  features?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(new Set(value.flatMap((entry) => {
    const text = readOptionalString(entry);
    return text ? [text] : [];
  })));
}

function humanizeLabel(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[:/_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function formatSignedValue(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

function formatTraitBonus(value: unknown): string | null {
  if (!isRecord(value)) {
    return null;
  }

  const trait = readOptionalString(value.trait);
  const bonus = typeof value.value === 'number' && Number.isFinite(value.value)
    ? Math.trunc(value.value)
    : null;

  return trait && bonus !== null ? `${trait} ${formatSignedValue(bonus)}` : null;
}

function formatAttack(value: unknown): string | null {
  if (!isRecord(value)) {
    return null;
  }

  const range = readOptionalString(value.range);
  const trait = readOptionalString(value.trait);
  const damage = readOptionalString(value.damage);
  const damageType = readOptionalString(value.damageType);
  const text = readOptionalString(value.text);
  const damageLine = [damage, damageType].filter(Boolean).join(' ');
  const parts = [
    range ? `Range: ${range}` : null,
    trait ? `Trait: ${trait}` : null,
    damageLine ? `Damage: ${damageLine}` : null,
    text,
  ].filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join('; ') : null;
}

function readFeatures(value: unknown): OptionCatalogDetailFeature[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry): OptionCatalogDetailFeature[] => {
    if (!isRecord(entry)) {
      return [];
    }

    const text = readOptionalString(entry.text);
    if (!text) {
      return [];
    }

    const name = readOptionalString(entry.name);
    return [{
      ...(name ? { name } : {}),
      text,
    }];
  });
}

function formatExamples(option: OptionCatalogDetailSource): string | null {
  const examples = readStringArray(option.examples);
  return examples.length > 0 ? examples.join(', ') : null;
}

function formatEvasionBonus(value: unknown): string | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatSignedValue(Math.trunc(value))
    : null;
}

function formatAdvantages(option: OptionCatalogDetailSource): string | null {
  const advantages = readStringArray(option.advantages);
  return advantages.length > 0 ? advantages.map(humanizeLabel).join(', ') : null;
}

const OPTION_FACT_READERS: ReadonlyArray<{
  label: string;
  read: (option: OptionCatalogDetailSource) => string | null;
}> = [
  { label: 'Examples', read: formatExamples },
  { label: 'Trait bonus', read: (option) => formatTraitBonus(option.traitBonus) },
  { label: 'Evasion bonus', read: (option) => formatEvasionBonus(option.evasionBonus) },
  { label: 'Attack', read: (option) => formatAttack(option.attack) },
  { label: 'Advantages', read: formatAdvantages },
];

function readOptionFacts(option: OptionCatalogDetailSource): OptionCatalogDetailFact[] {
  return OPTION_FACT_READERS.flatMap(({ label, read }) => {
    const value = read(option);
    return value ? [{ label, value }] : [];
  });
}

export function createOptionCatalogOptionDetail(
  option: OptionCatalogDetailSource,
): OptionCatalogOptionDetail | null {
  const title = readOptionalString(option.name)
    ?? readOptionalString(option.id)
    ?? 'Selected option';
  const facts = readOptionFacts(option);
  const features = readFeatures(option.features);
  const text = readOptionalString(option.text);

  if (facts.length === 0 && features.length === 0 && !text) {
    return null;
  }

  return {
    title: humanizeLabel(title),
    facts,
    features,
    ...(text ? { text } : {}),
  };
}

function appendDetailFacts(
  preview: HTMLElement,
  facts: OptionCatalogDetailFact[],
  sheetPresentation: boolean,
): void {
  if (facts.length === 0) {
    return;
  }

  const list = document.createElement('dl');
  list.className = 'option-catalog-detail-facts';

  for (const fact of facts) {
    const row = document.createElement('div');
    row.className = sheetPresentation
      ? 'option-catalog-detail-fact runtime-sheet-inline-value'
      : 'option-catalog-detail-fact';

    const term = document.createElement('dt');
    term.className = sheetPresentation
      ? 'option-catalog-detail-label runtime-sheet-label'
      : 'option-catalog-detail-label';
    term.textContent = fact.label;

    const value = document.createElement('dd');
    value.className = sheetPresentation
      ? 'option-catalog-detail-value runtime-sheet-value'
      : 'option-catalog-detail-value';
    value.textContent = fact.value;

    row.append(term, value);
    list.append(row);
  }

  preview.append(list);
}

function formatFeatureText(feature: OptionCatalogDetailFeature): string {
  return feature.name ? `${feature.name}: ${feature.text}` : feature.text;
}

function appendDetailFeatures(
  preview: HTMLElement,
  features: OptionCatalogDetailFeature[],
  sheetPresentation: boolean,
): void {
  const list = document.createElement('ul');
  list.className = sheetPresentation
    ? 'option-catalog-detail-features option-catalog-detail-features-sheet'
    : 'option-catalog-detail-features';

  for (const feature of features) {
    const item = document.createElement('li');
    item.className = sheetPresentation
      ? 'option-catalog-detail-feature runtime-sheet-inline-value runtime-sheet-feature-row'
      : 'option-catalog-detail-feature';
    const text = formatFeatureText(feature);
    if (sheetPresentation) {
      const value = document.createElement('span');
      value.className = 'runtime-sheet-feature-body';
      value.textContent = text;
      item.append(value);
    } else {
      item.textContent = text;
    }
    list.append(item);
  }

  preview.append(list);
}

function appendDetailContent(
  preview: HTMLElement,
  detail: OptionCatalogOptionDetail,
  sheetPresentation: boolean,
): void {
  if (detail.features.length > 0) {
    appendDetailFeatures(preview, detail.features, sheetPresentation);
    return;
  }

  if (detail.text) {
    const body = document.createElement('p');
    body.className = sheetPresentation
      ? 'option-catalog-detail-text runtime-sheet-feature-body'
      : 'option-catalog-detail-text';
    body.textContent = detail.text;
    preview.append(body);
  }
}

export function createOptionCatalogOptionDetailPreview(
  detail: OptionCatalogOptionDetail,
  options: { compact?: boolean; presentation?: 'catalog' | 'sheet' } = {},
): HTMLElement {
  const compact = options.compact !== false;
  const sheetPresentation = options.presentation === 'sheet';
  const preview = document.createElement('article');
  preview.className = [
    'option-catalog-detail-preview',
    ...(compact ? ['option-catalog-detail-preview-compact'] : []),
    ...(sheetPresentation ? ['option-catalog-detail-preview-sheet'] : []),
  ].join(' ');
  preview.setAttribute('aria-label', `${detail.title} details`);

  const title = document.createElement('h6');
  title.className = sheetPresentation
    ? 'option-catalog-detail-title runtime-sheet-value'
    : 'option-catalog-detail-title';
  title.textContent = detail.title;
  preview.append(title);

  appendDetailFacts(preview, detail.facts, sheetPresentation);
  appendDetailContent(preview, detail, sheetPresentation);

  return preview;
}
