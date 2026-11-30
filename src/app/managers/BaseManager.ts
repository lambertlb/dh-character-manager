import type {
  AppEventBus,
  AppEventHandler,
  AppEvents,
  CharacterChangedEvent,
  CharacterState,
  DerivedDataContributionsChangedEvent,
  DerivedDataRequestsChangedEvent,
  ExperienceCreatedEvent,
  BuildCompletionRequirementId,
  IBuildCompletionProvider,
  ICharacterStorageManager,
  LevelingSelectionChangedEvent,
  PackChangedEvent,
  RestCompletedEvent,
} from '../types';

import { stableStructuralEqual } from './structuralEquality.ts';

type AppEventHandlerRegistry = Partial<{
  [Key in keyof AppEvents]: AppEventHandler<AppEvents[Key]>;
}>;

interface BaseManagerOptions {
  eventBus?: AppEventBus | null;
}

interface JsonCacheReadOptions {
  onInvalidCache?: 'ignore' | 'remove' | 'throw';
}

interface JsonCacheWriteOptions {
  requireStorage?:boolean;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

export function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}

const STANDARD_APP_EVENT_NAMES = [
  'pack:changed',
  'character:changed',
  'derived-data:requests-changed',
  'derived-data:contributions-changed',
  'leveling:selection-changed',
  'runtime-rest:completed',
  'experiences:created',
] as const satisfies ReadonlyArray<keyof AppEvents>;

export abstract class BaseManager implements IBuildCompletionProvider {
  readonly #eventHandlers: AppEventHandlerRegistry = {
    'pack:changed': (event) => this.onPackChanged(event),
    'character:changed': (event) => this.onCharacterChanged(event),
    'derived-data:requests-changed': (event) => this.onDerivedDataRequestsChanged(event),
    'derived-data:contributions-changed': (event) => this.onDerivedDataContributionsChanged(event),
    'leveling:selection-changed': (event) => this.onLevelingSelectionChanged(event),
    'runtime-rest:completed': (event) => this.onRestCompleted(event),
    'experiences:created': (event) => this.onExperienceCreated(event),
  };

  protected constructor({ eventBus }: BaseManagerOptions = {}) {
    this.#registerStandardEventHandlers(eventBus);
  }

  get missingRequirementIds(): readonly BuildCompletionRequirementId[] {
    return [];
  }

  get hasMissingInformation(): boolean {
    return this.missingRequirementIds.length > 0;
  }

  protected cloneData<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  protected structuralEqual(left: unknown, right: unknown): boolean {
    return stableStructuralEqual(left, right);
  }

  protected readJsonCache<T>(
    storageKey: string,
    readCache: (value: unknown) => T,
    options: JsonCacheReadOptions = {},
  ): T | null {
    const storage = this.#getCacheStorage();

    if (!storage) {
      if(options.onInvalidCache==='throw')throw Error('Local cache storage is unavailable');
      return null;
    }

    try {
      return this.#parseCachedValue(storage.getItem(storageKey),readCache,options.onInvalidCache==='throw');
    } catch(error) {
      if(options.onInvalidCache==='throw')throw error;
      if (options.onInvalidCache === 'remove') {
        this.#removeJsonCache(storageKey);
      }

      return null;
    }
  }

  #parseCachedValue<T>(rawValue:string|null,readCache:(value:unknown)=>T,strict:boolean):T|null {
    if(rawValue===null)return null;
    if(rawValue===''&&!strict)return null;
    return readCache(JSON.parse(rawValue) as unknown);
  }

  protected persistJsonCache(storageKey: string, cache: unknown, options:JsonCacheWriteOptions={}): void {
    const storage = this.#getCacheStorage();

    if (!storage) {
      if(options.requireStorage)throw Error('Local cache storage is unavailable');
      return;
    }

    storage.setItem(storageKey, JSON.stringify(cache));
  }

  protected readStoredCacheSchemaVersion<TSchemaVersion extends number>(
    value: unknown,
    expectedSchemaVersion: TSchemaVersion,
    unsupportedMessage: string,
  ): TSchemaVersion {
    if (value !== expectedSchemaVersion) {
      throw new Error(unsupportedMessage);
    }

    return expectedSchemaVersion;
  }

  protected readStoredCacheTimestamp(value: unknown, missingMessage: string): string {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(missingMessage);
    }

    return value;
  }

  protected commitCharacterState<T>(
    nextState: T,
    replaceState: (state: T) => CharacterState,
    selectState: (state: CharacterState) => T,
  ): T {
    return selectState(replaceState(this.cloneData(nextState)));
  }

  protected commitCharacterManagerState<TManager, T>(
    manager: TManager,
    nextState: T,
    replaceState: (manager: TManager, state: T) => CharacterState,
    selectState: (state: CharacterState) => T,
  ): T {
    return selectState(replaceState(manager, this.cloneData(nextState)));
  }

  protected commitCharacterManagerStates<TManager, TLeft, TRight, TResult>(
    manager: TManager,
    nextLeft: TLeft,
    nextRight: TRight,
    replaceState: (manager: TManager, left: TLeft, right: TRight) => CharacterState,
    selectState: (state: CharacterState) => TResult,
  ): TResult {
    return selectState(replaceState(
      manager,
      this.cloneData(nextLeft),
      this.cloneData(nextRight),
    ));
  }

  #registerStandardEventHandlers(eventBus: AppEventBus | null | undefined): void {
    for (const eventName of STANDARD_APP_EVENT_NAMES) {
      eventBus?.on(eventName, (event) => this.dispatchEvent(eventName, event));
    }
  }

  protected dispatchEvent<Key extends keyof AppEvents>(eventName: Key, event: AppEvents[Key]): void {
    this.#eventHandlers[eventName]?.(event);
  }

  protected onCharacterChanged(_event: CharacterChangedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onPackChanged(_event: PackChangedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onDerivedDataRequestsChanged(_event: DerivedDataRequestsChangedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onDerivedDataContributionsChanged(_event: DerivedDataContributionsChangedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onLevelingSelectionChanged(_event: LevelingSelectionChangedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onRestCompleted(_event: RestCompletedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  protected onExperienceCreated(_event: ExperienceCreatedEvent): void {
    // Default lifecycle handlers intentionally ignore events child managers do not need.
  }

  #getCacheStorage(): Storage | null {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
      ? window.localStorage
      : null;
  }

  #removeJsonCache(storageKey: string): void {
    this.#getCacheStorage()?.removeItem(storageKey);
  }
}

export abstract class CharacterSliceManager<
  TSlice,
  TCharacterManager extends ICharacterStorageManager = ICharacterStorageManager,
> extends BaseManager {
  protected readonly characterManager: TCharacterManager;
  readonly #replaceSlice: (manager: TCharacterManager, state: TSlice) => CharacterState;
  readonly #selectSlice: (state: CharacterState) => TSlice;

  protected constructor(
    characterManager: TCharacterManager,
    replaceSlice: (manager: TCharacterManager, state: TSlice) => CharacterState,
    selectSlice: (state: CharacterState) => TSlice,
    options: BaseManagerOptions = {},
  ) {
    super(options);
    this.characterManager = characterManager;
    this.#replaceSlice = replaceSlice;
    this.#selectSlice = selectSlice;
  }

  protected getCurrentSlice(): TSlice {
    return this.#selectSlice(this.characterManager.getSnapshot());
  }

  protected cloneSlice(slice: TSlice): TSlice {
    return this.cloneData(slice);
  }

  protected commitSliceValue(nextSlice: TSlice): TSlice {
    const committedSlice = this.#selectSlice(
      this.#replaceSlice(this.characterManager, this.cloneSlice(nextSlice)),
    );
    this.afterSliceCommit(committedSlice);

    return committedSlice;
  }

  protected commitSliceValueIfChanged(nextSlice: TSlice): TSlice {
    const currentSlice = this.getCurrentSlice();

    if (this.structuralEqual(nextSlice, currentSlice)) {
      return this.cloneSlice(currentSlice);
    }

    return this.commitSliceValue(nextSlice);
  }

  protected commitSlice(
    applyValue: (currentSlice: TSlice) => TSlice,
  ): TSlice {
    return this.commitSliceValue(applyValue(this.cloneSlice(this.getCurrentSlice())));
  }

  protected commitSliceIfChanged(
    applyValue: (currentSlice: TSlice) => TSlice,
  ): TSlice {
    return this.commitSliceValueIfChanged(applyValue(this.cloneSlice(this.getCurrentSlice())));
  }

  protected afterSliceCommit(_committedSlice: TSlice): void {
    // Child managers can hook post-commit reconciliation without owning commit mechanics.
  }
}
