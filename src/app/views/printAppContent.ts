const PRINT_TARGET_CLEANUP_DELAY_MS = 120_000;
let activePrintCleanup: (() => void) | undefined;

interface PrintLifecycleHost {
  addEventListener?: (name: string, handler: (event: Event) => void) => void;
  removeEventListener?: (name: string, handler: (event: Event) => void) => void;
  matchMedia?: (query: string) => MediaQueryList;
  setTimeout?: (handler: () => void, timeout: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

function getPrintLifecycleHost(): PrintLifecycleHost {
  const windowCandidate = Reflect.get(globalThis, 'window');
  return typeof windowCandidate === 'object' && windowCandidate !== null
    ? windowCandidate as PrintLifecycleHost
    : globalThis as PrintLifecycleHost;
}

function setPrintCleanupFallback(host: PrintLifecycleHost, cleanup: () => void): unknown {
  return host.setTimeout?.(cleanup, PRINT_TARGET_CLEANUP_DELAY_MS)
    ?? globalThis.setTimeout(cleanup, PRINT_TARGET_CLEANUP_DELAY_MS);
}

function addPrintMediaCleanup(host: PrintLifecycleHost, cleanup: () => void): () => void {
  const printMedia = host.matchMedia?.('print');

  if (!printMedia) {
    return () => undefined;
  }

  const onMediaChange = (event: MediaQueryListEvent): void => {
    if (!event.matches) {
      cleanup();
    }
  };

  printMedia.addEventListener?.('change', onMediaChange);
  printMedia.addListener?.(onMediaChange);
  return (): void => {
    printMedia.removeEventListener?.('change', onMediaChange);
    printMedia.removeListener?.(onMediaChange);
  };
}

function keepPrintTargetUntilPrintCompletes(printTarget: HTMLElement, previousTitle: string): () => void {
  const printDocument = document;
  const host = getPrintLifecycleHost();
  let cleaned = false;
  let fallbackHandle: unknown;
  let removePrintMediaCleanup = (): void => undefined;

  const cleanup = (): void => {
    if (cleaned) {
      return;
    }

    cleaned = true;
    host.removeEventListener?.('afterprint', cleanup);
    removePrintMediaCleanup();
    if (typeof fallbackHandle !== 'undefined') {
      host.clearTimeout?.(fallbackHandle);
    }
    printTarget.remove();
    printDocument.title = previousTitle;
    if (activePrintCleanup === cleanup) activePrintCleanup = undefined;
  };

  host.addEventListener?.('afterprint', cleanup);
  removePrintMediaCleanup = addPrintMediaCleanup(host, cleanup);
  fallbackHandle = setPrintCleanupFallback(host, cleanup);
  return cleanup;
}

export function printAppContent(content: HTMLElement, title?: string): void {
  activePrintCleanup?.();
  const previousTitle = document.title;
  if (title?.trim()) document.title = title;
  const printTarget = document.createElement('div');
  printTarget.className = 'settings-print-target';
  printTarget.append(content);
  document.body.append(printTarget);
  const cleanup = keepPrintTargetUntilPrintCompletes(printTarget, previousTitle);
  activePrintCleanup = cleanup;
  try {
    if (typeof globalThis.print === 'function') globalThis.print();
    else cleanup();
  } catch (error) {
    cleanup();
    throw error;
  }
}
