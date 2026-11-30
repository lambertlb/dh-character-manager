import { APP_VIEWS, DEFAULT_VIEW_ID } from '../views';

import type {
  AppView,
  ClassFeatureModulePackReadModel,
  BuildCompletionProviderMap,
  BuildViewId,
  IBuildCompletionProvider,
  ViewAccessState,
} from '../types';

export interface NavigationGateState {
  enabledViewIds: Set<string>;
}

export function createTabButton(
  view: AppView,
  activeViewId: string,
  disabled: boolean,
  onSelect: (viewId: string) => void,
  incomplete = false,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'app-tab';
  button.dataset.viewId = view.id;
  button.textContent = view.label;
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-selected', String(view.id === activeViewId));
  if (incomplete) {
    button.classList.add('app-tab--incomplete');
    button.setAttribute('aria-label', `${view.label}, incomplete`);
  }
  button.tabIndex = view.id === activeViewId && !disabled ? 0 : -1;
  button.disabled = disabled;
  button.addEventListener('click', () => {
    if (!disabled) {
      onSelect(view.id);
    }
  });
  return button;
}

export function getBuildCompletionProviders(
  viewId: string,
  providers: BuildCompletionProviderMap | undefined,
): readonly IBuildCompletionProvider[] {
  if (!providers || !Object.hasOwn(providers, viewId)) {
    return [];
  }
  return providers[viewId as BuildViewId];
}

export function isBuildViewIncomplete(providers: readonly IBuildCompletionProvider[]): boolean {
  return providers.some((provider) => provider.hasMissingInformation);
}

export function createNavigationTabButtons(
  activeViewId: string,
  enabledViewIds: ReadonlySet<string>,
  completionProviders: BuildCompletionProviderMap | undefined,
  onSelect: (viewId: string) => void,
  standaloneModules: ClassFeatureModulePackReadModel = { modules: [] },
): HTMLButtonElement[] {
  return APP_VIEWS.filter((view) => (
    view.id !== 'class-features' || standaloneModules.modules.length > 0
  )).map((view) => createTabButton(
    view,
    activeViewId,
    !enabledViewIds.has(view.id),
    onSelect,
    isBuildViewIncomplete(getBuildCompletionProviders(view.id, completionProviders)),
  ));
}

export function getNavigationGateState(
  viewAccessState?: ViewAccessState,
  standaloneModules: ClassFeatureModulePackReadModel = { modules: [] },
): NavigationGateState {
  const enabledViewIds = new Set<string>(viewAccessState?.enabledViewIds ?? APP_VIEWS.map((view) => view.id));
  if (standaloneModules.modules.length === 0) {
    enabledViewIds.delete('class-features');
  }
  return { enabledViewIds };
}

export function resolveAllowedActiveViewId(activeViewId: string, gateState: NavigationGateState): string {
  if (gateState.enabledViewIds.has(activeViewId)) {
    return activeViewId;
  }

  const activeIndex = APP_VIEWS.findIndex((view) => view.id === activeViewId);

  if (activeIndex === -1) {
    return DEFAULT_VIEW_ID;
  }

  for (let distance = 1; distance < APP_VIEWS.length; distance += 1) {
    const previousView = APP_VIEWS[activeIndex - distance];

    if (previousView && gateState.enabledViewIds.has(previousView.id)) {
      return previousView.id;
    }

    const nextView = APP_VIEWS[activeIndex + distance];

    if (nextView && gateState.enabledViewIds.has(nextView.id)) {
      return nextView.id;
    }
  }

  return DEFAULT_VIEW_ID;
}

export function createPlaceholderMessage(view: AppView): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'view-card';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'view-eyebrow';
  eyebrow.textContent = 'Phase 2 placeholder';

  const title = document.createElement('h2');
  title.className = 'view-title';
  title.textContent = view.title;

  const status = document.createElement('p');
  status.className = 'view-status';
  status.textContent = 'This view is not implemented yet.';

  const body = document.createElement('p');
  body.className = 'view-description';
  body.textContent = view.description;

  wrapper.append(eyebrow, title, status, body);

  if (view.placeholderPurpose) {
    const purpose = document.createElement('p');
    purpose.className = 'view-note';
    purpose.textContent = view.placeholderPurpose;
    wrapper.append(purpose);
  }

  return wrapper;
}
