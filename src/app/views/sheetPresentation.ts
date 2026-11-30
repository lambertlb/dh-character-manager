import type {
  CharacterSheetDerivedValueReadModel,
  CharacterSheetTraitReadModel,
} from '../types';
import { createInfoControl } from './shared';

type SheetDetailValue = CharacterSheetDerivedValueReadModel | CharacterSheetTraitReadModel;

function createSheetText(tagName: 'h2' | 'p' | 'span', className: string, text: string): HTMLElement {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

export function createSheetDerivedValueInfoControl(
  model: SheetDetailValue,
  associatedValue?: HTMLElement,
): HTMLButtonElement {
  const control = createInfoControl({
    title: model.label,
    subtitle: 'Derived value breakdown',
    lines: model.breakdownLines,
  }, associatedValue);
  control.classList.add('runtime-sheet-derived-info-control');
  return control;
}

export function createSheetHeader(title: string, subtitle?: string): HTMLElement {
  const header = document.createElement('header');
  header.className = 'runtime-sheet-header';
  header.append(createSheetText('h2', 'runtime-sheet-header-title', title));
  if (subtitle) {
    header.append(createSheetText('p', 'runtime-sheet-header-subtitle', subtitle));
  }
  return header;
}

export function createSheetTopPanel(ariaLabel: string, ...children: HTMLElement[]): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'runtime-sheet-top-panel';
  panel.setAttribute('aria-label', ariaLabel);
  panel.append(...children);
  return panel;
}

export function createSheetTopPanelRow(className: string, ...children: HTMLElement[]): HTMLElement {
  const row = document.createElement('div');
  row.className = className;
  row.append(...children);
  return row;
}

export function createSheetTopPanelField(
  label: string,
  value: string | number,
  className = '',
  details?: SheetDetailValue,
): HTMLElement {
  const item = document.createElement('p');
  const valueElement = createSheetText('span', 'runtime-sheet-field-value', String(value));
  item.className = ['runtime-sheet-field', className].filter(Boolean).join(' ');
  item.setAttribute('aria-readonly', 'true');
  item.append(createSheetText('span', 'runtime-sheet-field-label', label));

  if (details) {
    const valueControl = document.createElement('span');
    valueControl.className = 'runtime-sheet-derived-value-control';
    valueControl.append(valueElement, createSheetDerivedValueInfoControl(details, valueElement));
    item.append(valueControl);
  } else {
    item.append(valueElement);
  }

  return item;
}

export function createSheetTopPanelDerivedValue(
  model: CharacterSheetDerivedValueReadModel,
  className = 'runtime-sheet-stat-block',
): HTMLElement {
  return createSheetTopPanelField(model.label, model.value, className, model);
}

export function setSheetTabSelected(tab: HTMLElement, selected: boolean): void {
  tab.className = selected
    ? 'runtime-sheet-tab runtime-sheet-tab-selected'
    : 'runtime-sheet-tab';
  tab.setAttribute('aria-selected', selected ? 'true' : 'false');
}

export function createSheetTab(
  label: string,
  selected: boolean,
  onClick: () => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'tab');
  button.textContent = label;
  setSheetTabSelected(button, selected);
  button.addEventListener('click', onClick);
  return button;
}

export function createSheetTabList(...tabs: HTMLElement[]): HTMLElement {
  const tabList = document.createElement('div');
  tabList.className = 'runtime-sheet-tab-list';
  tabList.setAttribute('role', 'tablist');
  tabList.append(...tabs);
  return tabList;
}
