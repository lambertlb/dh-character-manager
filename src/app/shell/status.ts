import type { AppManagers } from '../types';

const DEFAULT_VIEW_ID = 'settings';

export type RestorableInputRole =
  | 'equipment-search-input'
  | 'level-input'
  | 'leveling-companion-input';

export interface RestorableInputSnapshot {
  role: RestorableInputRole;
  selectionStart: number | null;
  selectionEnd: number | null;
  key?: string;
  scrollRole?: string;
  scrollTop?: number;
}

type SettingsSnapshot = ReturnType<AppManagers['settingsManager']['getSnapshot']>;
type LocalMessage = readonly [bodyText: string, tone: 'error' | 'info'];

function readCharacterError(snapshot: SettingsSnapshot): LocalMessage | null {
  return snapshot.character.status === 'error' && snapshot.character.error
    ? [snapshot.character.error, 'error']
    : null;
}

function readPackError(snapshot: SettingsSnapshot): LocalMessage | null {
  return snapshot.pack.status === 'error' && snapshot.pack.error
    ? [snapshot.pack.error, 'error']
    : null;
}

function readCharacterLoadingMessage(snapshot: SettingsSnapshot): LocalMessage | null {
  return snapshot.character.status === 'loading'
    ? [
      snapshot.character.message
        ?? 'Reading the selected character file and replacing the current working character.',
      'info',
    ]
    : null;
}

function readPackLoadingMessage(snapshot: SettingsSnapshot): LocalMessage | null {
  return snapshot.pack.status === 'loading'
    ? [
      snapshot.pack.message
        ?? 'Restoring saved imported rules and validating their metadata.',
      'info',
    ]
    : null;
}

function readLocalMessage(snapshot: SettingsSnapshot): LocalMessage | null {
  return readCharacterError(snapshot)
    ?? readPackError(snapshot)
    ?? readCharacterLoadingMessage(snapshot)
    ?? readPackLoadingMessage(snapshot);
}

export function createLocalMessageRegion(activeViewId: string, managers?: AppManagers): HTMLElement | null {
  if (activeViewId !== DEFAULT_VIEW_ID || !managers) {
    return null;
  }

  const message = readLocalMessage(managers.settingsManager.getSnapshot());

  if (!message) {
    return null;
  }

  const [bodyText, tone] = message;
  const section = document.createElement('section');
  section.className = 'local-messages';
  section.setAttribute('aria-live', 'polite');

  const heading = document.createElement('h3');
  heading.className = 'region-title';
  heading.textContent = 'Local warnings and messages';

  const body = document.createElement('p');
  body.className = 'region-copy';
  body.textContent = bodyText;
  section.dataset.tone = tone;

  section.append(heading, body);
  return section;
}

export function getGlobalStatusMessage(): string | null {
  return null;
}

export function readRestorableInputSnapshot(activeElement: Element | null): RestorableInputSnapshot | null {
  if (!(activeElement instanceof HTMLInputElement)) {
    return null;
  }

  const { role } = activeElement.dataset;

  if (role === 'leveling-companion-input') {
    const key = activeElement.dataset.restorableKey;
    const scrollContainer = findAncestorByScrollRole(activeElement, 'leveling-companion-training');
    if (!key || !scrollContainer) {
      return null;
    }
    return {
      role,
      key,
      selectionStart: null,
      selectionEnd: null,
      scrollRole: 'leveling-companion-training',
      scrollTop: scrollContainer.scrollTop,
    };
  }

  if (role !== 'equipment-search-input' && role !== 'level-input') {
    return null;
  }

  return {
    role,
    selectionStart: activeElement.selectionStart,
    selectionEnd: activeElement.selectionEnd,
  };
}

function findAncestorByScrollRole(element: Element, scrollRole: string): HTMLElement | null {
  let current = element.parentElement;
  while (current) {
    if (current.dataset.scrollRole === scrollRole) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function findRestorableInput(container: ParentNode, snapshot: RestorableInputSnapshot): HTMLInputElement | null {
  if (snapshot.role !== 'leveling-companion-input') {
    return container.querySelector<HTMLInputElement>(`[data-role="${snapshot.role}"]`);
  }
  return Array.from(container.querySelectorAll<HTMLInputElement>('[data-role="leveling-companion-input"]'))
    .find((input) => input.dataset.restorableKey === snapshot.key) ?? null;
}

export function restoreInputFocus(container: ParentNode, snapshot: RestorableInputSnapshot | null): void {
  if (!snapshot) {
    return;
  }

  const nextInput = findRestorableInput(container, snapshot);

  if (!nextInput) {
    return;
  }

  nextInput.focus({ preventScroll: true });

  if (snapshot.role === 'leveling-companion-input') {
    const scrollContainer = snapshot.scrollRole
      ? findAncestorByScrollRole(nextInput, snapshot.scrollRole)
      : null;
    if (scrollContainer && typeof snapshot.scrollTop === 'number') {
      scrollContainer.scrollTop = snapshot.scrollTop;
    }
    return;
  }

  if (snapshot.selectionStart === null || snapshot.selectionEnd === null) {
    const cursorPosition = nextInput.value.length;
    nextInput.setSelectionRange(cursorPosition, cursorPosition);
    return;
  }

  nextInput.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
}

export function createStatusBarRegion(message: string): HTMLElement {
  const footer = document.createElement('footer');
  footer.className = 'global-status-bar';
  footer.setAttribute('aria-live', 'polite');
  footer.textContent = message;
  return footer;
}
