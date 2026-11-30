export class FakeDomElement {
  readonly tagName: string;
  className = '';
  dataset: Record<string, string> = {};
  children: FakeDomElement[] = [];
  parentElement: FakeDomElement | null = null;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, ((event: FakeDomEvent) => void)[]>();
  disabled = false;
  checked = false;
  selected = false;
  type = '';
  value = '';
  title = '';
  scrollTop = 0;
  scrollLeft = 0;
  hidden = false;
  tabIndex = 0;
  scope = '';
  colSpan = 1;
  selectionStart: number | null = null;
  selectionEnd: number | null = null;
  private ownTextContent = '';

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  get classList() {
    return {
      add: (...classNames: string[]) => {
        const next = new Set(this.className.split(/\s+/).filter(Boolean));
        for (const className of classNames) next.add(className);
        this.className = [...next].join(' ');
      },
      remove: (...classNames: string[]) => {
        const blocked = new Set(classNames);
        this.className = this.className
          .split(/\s+/)
          .filter((className) => className && !blocked.has(className))
          .join(' ');
      },
    };
  }

  get textContent(): string {
    return `${this.ownTextContent}${this.children.map((child) => child.textContent).join('')}`;
  }

  set textContent(value: string) {
    this.ownTextContent = value;
    this.children = [];
  }

  append(...nodes: unknown[]): void {
    for (const node of nodes) {
      if (node instanceof FakeDomElement) {
        node.parentElement = this;
        this.children.push(node);
      } else if (typeof node === 'string') {
        const textNode = new FakeDomElement('#text');
        textNode.textContent = node;
        textNode.parentElement = this;
        this.children.push(textNode);
      }
    }
  }

  replaceChildren(...nodes: unknown[]): void {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this.ownTextContent = '';
    this.append(...nodes);
  }

  remove(): void {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(name: string, handler: (event: FakeDomEvent) => void): void {
    const handlers = this.listeners.get(name) ?? [];
    handlers.push(handler);
    this.listeners.set(name, handlers);
  }

  removeEventListener(name: string, handler: (event: FakeDomEvent) => void): void {
    this.listeners.set(name, (this.listeners.get(name) ?? []).filter(existing => existing !== handler));
  }

  dispatchEvent(name: string, event: Partial<FakeDomEvent> = {}): void {
    const fullEvent: FakeDomEvent = {
      target: this,
      key: '',
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
      ...event,
    };
    for (const handler of this.listeners.get(name) ?? []) handler(fullEvent);
  }

  click(): void {
    this.dispatchEvent('click');
  }

  focus(): void {
    Reflect.set(document, 'activeElement', this);
  }

  setSelectionRange(start: number, end: number): void {
    this.selectionStart = start;
    this.selectionEnd = end;
  }

  querySelector(selector: string): FakeDomElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeDomElement[] {
    const match = /^\[data-([a-z-]+)="([^"]+)"\]$/.exec(selector);
    if (!match) return [];
    const datasetKey = match[1]!.replace(/-([a-z])/gu, (_value, letter: string) => letter.toUpperCase());
    return findFakeElements(this, (element) => element.dataset[datasetKey] === match[2]);
  }
}

interface FakeDomEvent {
  target: unknown;
  key: string;
  preventDefault: () => void;
  stopPropagation: () => void;
}

export function installFakeDocument(): { restore: () => void; body: FakeDomElement } {
  const previousDocument = Reflect.get(globalThis, 'document');
  const body = new FakeDomElement('body');

  Reflect.set(globalThis, 'document', {
    activeElement: null,
    body,
    createElement: (tagName: string) => new FakeDomElement(tagName),
  });

  return {
    body,
    restore: () => {
      if (typeof previousDocument === 'undefined') {
        Reflect.deleteProperty(globalThis, 'document');
      } else {
        Reflect.set(globalThis, 'document', previousDocument);
      }
    },
  };
}

export function findFakeElement(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
): FakeDomElement | null {
  if (predicate(root)) return root;
  for (const child of root.children) {
    const found = findFakeElement(child, predicate);
    if (found) return found;
  }
  return null;
}

export function findFakeElements(
  root: FakeDomElement,
  predicate: (element: FakeDomElement) => boolean,
): FakeDomElement[] {
  const matches = predicate(root) ? [root] : [];
  for (const child of root.children) matches.push(...findFakeElements(child, predicate));
  return matches;
}
