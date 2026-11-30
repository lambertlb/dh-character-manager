import type {
  DomainCardContentBlock,
  DomainCardOptionItem,
} from '../types';
import type { CardDetailModel } from './detailManagers';
import { humanizeLabel } from './shared';

type CardOptionsContentBlock = Extract<DomainCardContentBlock, { kind: 'options' }>;

function createCardDetailHeader(model: CardDetailModel): HTMLElement {
  const header = document.createElement('div');
  header.className = 'class-summary-header';

  const title = document.createElement('h3');
  title.className = 'class-detail-heading domain-cards-detail-title';
  title.textContent = model.title;

  const meta = document.createElement('div');
  meta.className = 'domain-cards-detail-meta';

  const primaryMeta = document.createElement('p');
  primaryMeta.className = 'class-detail-copy domain-cards-detail-meta-line';
  primaryMeta.textContent = [
    model.level === null ? null : `Level ${model.level}`,
    model.domainName,
    humanizeLabel(model.cardKind),
  ].filter((value): value is string => Boolean(value)).join(' ');

  const recallMeta = document.createElement('p');
  recallMeta.className = 'class-detail-copy domain-cards-detail-recall';
  recallMeta.textContent = model.recallCost === null
    ? 'Recall Cost: -'
    : `Recall Cost: ${model.recallCost}`;

  meta.append(primaryMeta, recallMeta);
  header.append(title, meta);
  return header;
}

function createCardDetailParagraph(text: string): HTMLElement {
  const paragraph = document.createElement('p');
  paragraph.className = 'domain-cards-detail-paragraph';
  paragraph.textContent = text;
  return paragraph;
}

function createNamedCardOption(item: DomainCardOptionItem): HTMLElement {
  const optionRow = document.createElement('p');
  optionRow.className = 'domain-cards-detail-option-row';

  if (!item.name) {
    optionRow.textContent = item.text;
    return optionRow;
  }

  const optionTitle = document.createElement('span');
  optionTitle.className = 'domain-cards-detail-option-title';
  optionTitle.textContent = `${item.name}:`;
  optionRow.append(optionTitle, ` ${item.text}`);
  return optionRow;
}

function createCardOption(item: DomainCardOptionItem): HTMLElement {
  const listItem = document.createElement('li');
  listItem.className = 'domain-cards-detail-option-item';
  listItem.textContent = item.text;
  return listItem;
}

function createCardOptionsBlock(block: CardOptionsContentBlock): HTMLElement {
  const optionsSection = document.createElement('div');
  optionsSection.className = 'domain-cards-detail-options';

  if (block.leadIn) {
    const leadIn = createCardDetailParagraph(block.leadIn);
    leadIn.className = 'domain-cards-detail-paragraph domain-cards-detail-option-leadin';
    optionsSection.append(leadIn);
  }

  const hasNamedOptions = block.items.some((item) => Boolean(item.name));
  const optionsList = document.createElement(hasNamedOptions ? 'div' : 'ul');
  optionsList.className = hasNamedOptions
    ? 'domain-cards-detail-option-rows'
    : 'domain-cards-detail-option-list';

  for (const item of block.items) {
    optionsList.append(hasNamedOptions ? createNamedCardOption(item) : createCardOption(item));
  }

  optionsSection.append(optionsList);
  return optionsSection;
}

function appendCardContentBlocks(target: HTMLElement, blocks: DomainCardContentBlock[]): void {
  for (const block of blocks) {
    target.append(block.kind === 'text'
      ? createCardDetailParagraph(block.text)
      : createCardOptionsBlock(block));
  }
}

function appendFallbackCardText(target: HTMLElement, text: string): void {
  const paragraphs = text.split(/\n{2,}/).map((entry) => entry.trim()).filter(Boolean);
  for (const paragraph of paragraphs.length > 0 ? paragraphs : [text]) {
    target.append(createCardDetailParagraph(paragraph));
  }
}

function createCardDetailCopy(model: CardDetailModel): HTMLElement {
  const copy = document.createElement('div');
  copy.className = 'class-detail-copy domain-cards-detail-copy';

  if (model.contentBlocks.length > 0) {
    appendCardContentBlocks(copy, model.contentBlocks);
  } else {
    appendFallbackCardText(copy, model.text);
  }

  return copy;
}

export function createCardDetail(model: CardDetailModel): HTMLElement {
  const detail = document.createElement('div');
  detail.className = 'card-detail';
  detail.append(createCardDetailHeader(model), createCardDetailCopy(model));
  return detail;
}

export function createCardDetailSurface(detail: HTMLElement, context?: HTMLElement): HTMLElement {
  const surface = document.createElement('section');
  surface.className = 'class-summary-section domain-cards-detail-section';
  if (context) {
    surface.append(context);
  }
  surface.append(detail);
  return surface;
}
