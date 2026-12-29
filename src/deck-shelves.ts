// Structural subsets of the public @deck-shelves/api contracts, pinned to
// v5.0.0 (9403759f8508) and MIGRATING.md (Deck Shelves 3.5), with the v4
// registration path retained for Deck Shelves 3.4.x. Runtime globals avoid
// making Deck Shelves an installation requirement.
type Track = { app_id?: number; path: string; assigned_at?: number };
type Tracks = Record<string, Track>;
type Off = () => void;
type Shelf = { id: string };
type ShelfSourceDescriptor = {
  id: string;
  label: string;
  resolve(limit: number): Promise<number[]>;
};
type BaseShelfApi = {
  version: number;
  registerShelfSource(d: ShelfSourceDescriptor): Off;
  getShelves(): readonly Shelf[];
  getSmartShelves(): readonly Shelf[];
  refreshShelf(id: string): void;
};
type ShelfApiV4 = BaseShelfApi & {
  registerFilterType(d: {
    id: string;
    label: string;
    invertible: boolean;
    evaluate(app: { appid: number }): boolean;
  }): Off;
  registerSortOption(d: {
    id: string;
    label: string;
    sort(ids: readonly number[], apps: readonly unknown[]): number[];
  }): Off;
};
type DataCell =
  | { known: true; value: boolean | number | string | ReadonlyArray<string> }
  | { known: false; value?: undefined };
type DataQuery = {
  scope: 'game' | 'device';
  entities: ReadonlyArray<string>;
  fields: ReadonlyArray<string>;
  account: unknown;
  revision: number;
};
type DataEnvelope = {
  cells: Readonly<Record<string, Readonly<Record<string, DataCell>>>>;
  complete: boolean;
  offline?: boolean;
};
type DataChange = {
  entities?: ReadonlyArray<string>;
  fields?: ReadonlyArray<string>;
};
type FieldDescriptor = {
  id: string;
  scope: 'game' | 'device';
  displayName: string;
  uses: ReadonlyArray<'filter' | 'sort' | 'widget'>;
  dependsOnAccount: boolean;
} & (
  | { type: 'boolean' }
  | { type: 'number'; unit?: string }
  | { type: 'datetime' }
);
type AliasFieldCondition = {
  field: string;
  operator: 'equals';
  value: boolean;
  ifUnknown?: boolean;
};
type FilterAlias = {
  filterType: string;
  displayName?: string;
  condition: AliasFieldCondition;
};
type AliasSortPart = {
  field: string;
  descending?: boolean;
  unknownAs?: boolean | number;
};
type SortAlias = {
  sortKey: string;
  displayName?: string;
  parts: ReadonlyArray<AliasSortPart>;
};
type DataProviderDescriptor = {
  id: string;
  displayName: string;
  version?: string | number;
  fields: ReadonlyArray<FieldDescriptor>;
  resolve(query: DataQuery, signal: AbortSignal): Promise<DataEnvelope>;
  subscribe?(onChange: (change: DataChange) => void): Off;
  aliases?: ReadonlyArray<FilterAlias | SortAlias>;
};
type ShelfApiV5 = BaseShelfApi & {
  registerDataProvider(d: DataProviderDescriptor): Off;
};
type ShelfApi = ShelfApiV4 | ShelfApiV5;
type Integration = {
  name: string;
  version: string;
  apiRange: string;
  onMount(api: ShelfApi): void;
  onUnmount?(): void;
};
type Host = {
  version?: number;
  contractVersion?: string;
  api?: ShelfApi;
  register(integration: Integration): Off;
};

const MUSIC_ASSIGNED_FIELD = 'themedeck.music-assigned';
const ASSIGNED_AT_FIELD = 'themedeck.assigned-at';
const APP_ID_FIELD = 'themedeck.app-id';
const PROVIDER_FIELDS = [
  MUSIC_ASSIGNED_FIELD,
  ASSIGNED_AT_FIELD,
  APP_ID_FIELD,
] as const;

let assignments = new Map<number, number>();
let activeApi: BaseShelfApi | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let loaded = false;
const providerListeners = new Set<(change: DataChange) => void>();

const refresh = () => {
  if (!activeApi || refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    try {
      // Filters may be nested or saved, so refresh both shelf collections.
      const ids = new Set([...activeApi!.getShelves(), ...activeApi!.getSmartShelves()].map(s => s.id));
      ids.forEach(id => activeApi!.refreshShelf(id));
    } catch (error) { console.warn('[ThemeDeck] Shelf refresh failed', error); }
  }, 250);
};

export const updateShelfAssignments = (tracks: Tracks) => {
  const next = new Map<number, number>();
  for (const [key, track] of Object.entries(tracks)) {
    // Reserved global/store keys must never become game assignments.
    if (!/^\d+$/.test(key) || !track?.path) continue;
    const id = Number(key);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    next.set(id, typeof track.assigned_at === 'number' && Number.isFinite(track.assigned_at) ? track.assigned_at : 0);
  }
  const changed = !loaded || next.size !== assignments.size || [...next].some(([id, date]) => assignments.get(id) !== date);
  assignments = next;
  loaded = true;
  if (changed) {
    providerListeners.forEach(listener => {
      try {
        listener({ fields: [...PROVIDER_FIELDS] });
      } catch (error) { console.warn('[ThemeDeck] Deck Shelves provider listener failed', error); }
    });
    refresh();
  }
};

export const sortRecentlyAssigned = (ids: readonly number[]) => [...ids].sort((a, b) => {
  const aHas = assignments.has(a), bHas = assignments.has(b);
  if (aHas !== bHas) return aHas ? -1 : 1;
  return (assignments.get(b) ?? 0) - (assignments.get(a) ?? 0) || a - b;
});

export const startDeckShelvesIntegration = (
  fetchTracks: () => Promise<Tracks>,
  fetchLibrary: () => Promise<{ games?: { appid: number }[] }>,
): Off => {
  let disposed = false;
  let offHost: Off | undefined;
  let registrations: Off[] = [];
  let generation = 0;
  let registeredVersion = 0;
  const clear = () => {
    generation++;
    activeApi = undefined;
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = undefined;
    providerListeners.clear();
    registrations.splice(0).reverse().forEach(off => {
      try { off(); } catch (error) { console.warn('[ThemeDeck] Deck Shelves cleanup failed', error); }
    });
  };
  const integration: Integration = {
    name: 'ThemeDeck', version: '3.1.1',
    apiRange: '>=3.0.0 <4.0.0 || >=4.0.0 <5.0.0 || >=5.0.0 <6.0.0',
    onMount(api) {
      clear();
      if (disposed || !api || typeof api.version !== 'number' || api.version < 3) return;
      registeredVersion = api.version;
      activeApi = api;
      const current = generation;
      const sync = async () => {
        const tracks = await fetchTracks();
        if (!disposed && generation === current) updateShelfAssignments(tracks);
      };
      const add = (off: Off) => registrations.push(off);
      for (const [mode, label] of [
        ['with-music', 'ThemeDeck: Games with music'],
        ['without-music', 'ThemeDeck: Games without music'],
        ['recent-music', 'ThemeDeck: Recently assigned music'],
      ]) {
        add(api.registerShelfSource({
          id: `themedeck.${mode}`, label,
          async resolve(limit) {
            await sync();
            if (disposed || generation !== current) return [];
            let ids: number[];
            if (mode === 'without-music') {
              const library = await fetchLibrary();
              if (disposed || generation !== current) return [];
              const libraryIds = new Set((library.games ?? []).map(g => g.appid));
              // Include unplayed games and non-Steam shortcuts in Steam's live library.
              const store = (window as unknown as { appStore?: { m_mapAppOverview?: Map<number, { appid?: number; app_type?: number }> } }).appStore;
              store?.m_mapAppOverview?.forEach((app, id) => {
                if (app.app_type === 1 || app.app_type === 1073741824) libraryIds.add(app.appid ?? id);
              });
              ids = [...libraryIds].filter(id => Number.isSafeInteger(id) && id > 0 && !assignments.has(id));
            } else ids = [...assignments.keys()];
            ids = mode === 'recent-music' ? sortRecentlyAssigned(ids) : ids.sort((a, b) => a - b);
            return ids.slice(0, Math.max(0, limit));
          },
        }));
      }
      if (api.version >= 5) {
        const v5 = api as ShelfApiV5;
        if (typeof v5.registerDataProvider !== 'function') {
          console.warn('[ThemeDeck] Deck Shelves API 5 is missing registerDataProvider');
        } else {
          add(v5.registerDataProvider({
            id: 'themedeck',
            displayName: 'ThemeDeck',
            fields: [
              {
                id: MUSIC_ASSIGNED_FIELD,
                scope: 'game',
                type: 'boolean',
                displayName: 'ThemeDeck: Has music assigned',
                uses: ['filter', 'sort'],
                dependsOnAccount: false,
              },
              {
                id: ASSIGNED_AT_FIELD,
                scope: 'game',
                type: 'datetime',
                displayName: 'ThemeDeck: Music assigned date',
                uses: ['filter', 'sort'],
                dependsOnAccount: false,
              },
              {
                id: APP_ID_FIELD,
                scope: 'game',
                type: 'number',
                displayName: 'ThemeDeck: App ID',
                uses: ['sort'],
                dependsOnAccount: false,
              },
            ],
            aliases: [
              {
                filterType: 'themedeck.has-music',
                displayName: 'ThemeDeck: Has music assigned',
                condition: {
                  field: MUSIC_ASSIGNED_FIELD,
                  operator: 'equals',
                  value: true,
                  ifUnknown: false,
                },
              },
              {
                filterType: 'themedeck.no-music',
                displayName: 'ThemeDeck: Has no music assigned',
                condition: {
                  field: MUSIC_ASSIGNED_FIELD,
                  operator: 'equals',
                  value: false,
                  ifUnknown: false,
                },
              },
              {
                sortKey: 'themedeck.recent-music',
                displayName: 'ThemeDeck: Most recently assigned music',
                parts: [
                  { field: MUSIC_ASSIGNED_FIELD, descending: true, unknownAs: false },
                  { field: ASSIGNED_AT_FIELD, descending: true, unknownAs: 0 },
                  { field: APP_ID_FIELD, descending: false, unknownAs: 0 },
                ],
              },
            ],
            subscribe(onChange) {
              providerListeners.add(onChange);
              return () => { providerListeners.delete(onChange); };
            },
            async resolve(query, signal) {
              try {
                await sync();
              } catch (error) {
                console.warn('[ThemeDeck] Could not refresh Deck Shelves data', error);
              }
              if (disposed || generation !== current || signal?.aborted || query.scope !== 'game') {
                return { cells: {}, complete: false };
              }
              const requested = new Set(query.fields);
              const cells: Record<string, Record<string, DataCell>> = {};
              for (const entity of query.entities) {
                const appId = Number.parseInt(entity, 10);
                const validId = /^\d+$/.test(entity) && Number.isSafeInteger(appId) && appId > 0;
                const entityCells: Record<string, DataCell> = {};
                if (requested.has(MUSIC_ASSIGNED_FIELD)) {
                  entityCells[MUSIC_ASSIGNED_FIELD] = loaded && validId
                    ? { known: true, value: assignments.has(appId) }
                    : { known: false };
                }
                if (requested.has(ASSIGNED_AT_FIELD)) {
                  const date = loaded && validId ? assignments.get(appId) : undefined;
                  entityCells[ASSIGNED_AT_FIELD] = typeof date === 'number' && date > 0
                    ? { known: true, value: date * 1000 }
                    : { known: false };
                }
                if (requested.has(APP_ID_FIELD)) {
                  entityCells[APP_ID_FIELD] = validId
                    ? { known: true, value: appId }
                    : { known: false };
                }
                cells[entity] = entityCells;
              }
              const complete = query.fields.every(field =>
                (PROVIDER_FIELDS as readonly string[]).includes(field)
              );
              return { cells, complete };
            },
          }));
        }
      } else {
        const v4 = api as ShelfApiV4;
        if (typeof v4.registerFilterType === 'function') {
          for (const hasMusic of [true, false]) add(v4.registerFilterType({
            id: `themedeck.${hasMusic ? 'has-music' : 'no-music'}`,
            label: `ThemeDeck: ${hasMusic ? 'Has music assigned' : 'Has no music assigned'}`,
            invertible: true,
            evaluate: app => loaded && assignments.has(app.appid) === hasMusic,
          }));
        }
        if (typeof v4.registerSortOption === 'function') add(v4.registerSortOption({
          id: 'themedeck.recent-music', label: 'ThemeDeck: Most recently assigned music',
          sort: ids => sortRecentlyAssigned(ids),
        }));
      }
      void sync().catch(error => console.warn('[ThemeDeck] Could not load shelf assignments', error));
    },
    onUnmount: clear,
  };
  const attach = () => {
    if (disposed || offHost) return;
    const host = (window as unknown as { deckShelves?: Host }).deckShelves;
    if (!host) return;
    try { offHost = host.register(integration); }
    catch (error) { clear(); console.warn('[ThemeDeck] Deck Shelves registration failed', error); }
  };
  const teardown = () => {
    clear();
    // Deck Shelves 3.5 keeps a v5 registration across its own restarts and
    // calls onMount again itself. Older lines re-register on the next ready.
    if (registeredVersion < 5) {
      offHost = undefined;
      registeredVersion = 0;
    }
  };
  window.addEventListener('deck-shelves:ready', attach);
  window.addEventListener('deck-shelves:teardown', teardown);
  attach();
  return () => {
    disposed = true;
    window.removeEventListener('deck-shelves:ready', attach);
    window.removeEventListener('deck-shelves:teardown', teardown);
    offHost?.();
    offHost = undefined;
    registeredVersion = 0;
    clear();
    assignments.clear();
    loaded = false;
  };
};
