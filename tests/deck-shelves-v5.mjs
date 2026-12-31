import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const dir = mkdtempSync(join(tmpdir(), 'themedeck-shelves-v5-'));
class FakeWindow extends EventTarget {
  constructor() {
    super();
    this.listeners = new Map();
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
    return super.addEventListener(type, listener);
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
    return super.removeEventListener(type, listener);
  }
  emit(type) {
    this.dispatchEvent(new Event(type));
  }
  listenerCount() {
    return [...this.listeners.values()].reduce((total, set) => total + set.size, 0);
  }
}

function createV5Host() {
  const registry = (map) => (descriptor) => {
    if (map.has(descriptor.id)) throw new Error(`Duplicate descriptor ${descriptor.id}`);
    map.set(descriptor.id, descriptor);
    return () => map.delete(descriptor.id);
  };
  const state = {
    sources: new Map(),
    providers: new Map(),
    refreshed: [],
    registerCalls: 0,
    unsubCalls: 0,
    integration: null,
    api: null,
  };
  const makeApi = () => ({
    version: 5,
    registerShelfSource: registry(state.sources),
    registerDataProvider: registry(state.providers),
    getShelves: () => [{ id: 'regular' }, { id: 'themedeck.with-music' }],
    getSmartShelves: () => [{ id: 'smart' }],
    refreshShelf: (id) => state.refreshed.push(id),
  });
  state.api = makeApi();
  const host = {
    version: 5,
    contractVersion: '5.0.0',
    get api() { return state.api; },
    register(integration) {
      state.registerCalls += 1;
      if (state.integration) throw new Error('A ThemeDeck integration is already registered');
      state.integration = integration;
      const activeApi = state.api;
      integration.onMount(activeApi);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        state.unsubCalls += 1;
        try { integration.onUnmount?.(); } catch {}
        state.integration = null;
        state.sources.clear();
        state.providers.clear();
      };
    },
    teardown() {
      if (!state.integration) return;
      try { state.integration.onUnmount?.(); } catch {}
      state.sources.clear();
      state.providers.clear();
      state.refreshed.length = 0;
    },
    restart() {
      if (!state.integration) throw new Error('No integration registered');
      state.api = makeApi();
      state.integration.onMount(state.api);
    },
  };
  return { host, state };
}

function createV4Host() {
  const registry = (map) => (descriptor) => {
    map.set(descriptor.id, descriptor);
    return () => map.delete(descriptor.id);
  };
  const state = { sources: new Map(), filters: new Map(), sorts: new Map(), refreshed: [], registerCalls: 0, integration: null };
  const api = {
    version: 4,
    registerShelfSource: registry(state.sources),
    registerFilterType: registry(state.filters),
    registerSortOption: registry(state.sorts),
    getShelves: () => [{ id: 'regular' }],
    getSmartShelves: () => [{ id: 'smart' }],
    refreshShelf: (id) => state.refreshed.push(id),
  };
  const host = {
    version: 4,
    api,
    register(integration) {
      state.registerCalls += 1;
      state.integration = integration;
      integration.onMount(api);
      return () => {
        try { integration.onUnmount?.(); } catch {}
        state.integration = null;
        state.sources.clear();
        state.filters.clear();
        state.sorts.clear();
      };
    },
  };
  return { host, state };
}

function versionSatisfiesRange(range, version) {
  const cmp = (a, b) => {
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
      const diff = (left[i] ?? 0) - (right[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  };
  return range.split('||').some((set) =>
    set.trim().split(/\s+/).every((part) => {
      const match = /^(>=|<=|>|<|=)(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(part);
      assert.ok(match, `Unsupported apiRange comparator: ${part}`);
      const [, op, target] = match;
      const diff = cmp(version, target);
      if (op === '>=') return diff >= 0;
      if (op === '<=') return diff <= 0;
      if (op === '>') return diff > 0;
      if (op === '<') return diff < 0;
      return diff === 0;
    })
  );
}

const evaluateFieldCondition = (condition, environment, entity) => {
  const cell = environment.cells[entity]?.[condition.field];
  if (!cell?.known) return condition.ifUnknown ?? false;
  if (condition.operator === 'equals') return cell.value === condition.value;
  throw new Error(`Unexpected alias operator ${condition.operator}`);
};

const applySortAlias = (alias, environment, ids) => [...ids].sort((a, b) => {
  for (const part of alias.parts) {
    const ca = environment.cells[String(a)]?.[part.field];
    const cb = environment.cells[String(b)]?.[part.field];
    const va = ca?.known ? ca.value : (part.unknownAs ?? 0);
    const vb = cb?.known ? cb.value : (part.unknownAs ?? 0);
    if (va === vb) continue;
    const ascending = va < vb ? -1 : 1;
    return part.descending ? -ascending : ascending;
  }
  return 0;
});

try {
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', 'src/deck-shelves.ts', '--target', 'ES2020', '--module', 'commonjs', '--strict', '--outDir', dir]);
  const {
    startDeckShelvesIntegration,
    updateShelfAssignments,
    sortRecentlyAssigned,
  } = createRequire(import.meta.url)(join(dir, 'deck-shelves.js'));

  const window = new FakeWindow();
  globalThis.window = window;
  window.appStore = {
    m_mapAppOverview: new Map([
      [50, { appid: 50, app_type: 1 }],
      [60, { appid: 60, app_type: 1073741824 }],
      [70, { appid: 70, app_type: 32 }],
    ]),
  };
  let tracks = {
    '10': { path: 'a', assigned_at: 100 },
    '20': { path: 'b', assigned_at: 200 },
    '30': { path: 'c' },
    '__global__': { path: 'g' },
    '__store__': { path: 's' },
  };
  const fetchTracks = async () => tracks;
  const fetchLibrary = async () => ({ games: [10, 20, 30, 40, 40].map((appid) => ({ appid })) });

  // Absence and load-order: ThemeDeck starts first with no Deck Shelves installed.
  const off = startDeckShelvesIntegration(fetchTracks, fetchLibrary);
  assert.equal(window.listenerCount(), 2, 'Ready and teardown listeners are installed for optional load order');

  // A v4 host still uses the preserved v4 registration path and ignores apiRange.
  const v4 = createV4Host();
  window.deckShelves = v4.host;
  window.emit('deck-shelves:ready');
  assert.equal(v4.state.registerCalls, 1);
  assert.equal(v4.state.sources.size, 3);
  assert.equal(v4.state.filters.size, 2);
  assert.equal(v4.state.sorts.size, 1);
  assert.ok(v4.state.integration.apiRange, 'Integration advertises a range for Deck Shelves 3.5');
  off();

  // Start a fresh v5 integration on the same window for the remainder.
  v4.host.register = () => { throw new Error('v4 host should not be used again'); };
  window.deckShelves = undefined;
  const v5 = createV5Host();
  let offV5 = startDeckShelvesIntegration(fetchTracks, fetchLibrary);
  window.deckShelves = v5.host;
  window.emit('deck-shelves:ready');
  assert.equal(v5.state.registerCalls, 1);
  assert.equal(window.listenerCount(), 2, 'Ready duplicate does not add listeners');

  const integration = v5.state.integration;
  assert.ok(versionSatisfiesRange(integration.apiRange, '4.1.1'));
  assert.ok(versionSatisfiesRange(integration.apiRange, '5.0.0'));
  assert.ok(!versionSatisfiesRange(integration.apiRange, '6.0.0'));

  // v5 uses registerDataProvider, not the removed filter/sort registration methods.
  assert.equal(v5.state.sources.size, 3);
  assert.equal(v5.state.providers.size, 1);
  const provider = v5.state.providers.get('themedeck');
  assert.ok(provider, 'v5 data provider is registered under the dot-free provider id');
  assert.equal(provider.id.includes('.'), false, 'Provider id holds no dot');
  assert.ok(provider.fields.every((field) => field.id.startsWith('themedeck.') && field.scope === 'game'));
  const fields = new Map(provider.fields.map((field) => [field.id, field]));
  assert.equal(fields.get('themedeck.music-assigned')?.type, 'boolean');
  assert.deepEqual(fields.get('themedeck.music-assigned').uses, ['sort'], 'Its filter aliases are the only filter entries');
  assert.equal(fields.get('themedeck.assigned-at')?.type, 'datetime');
  assert.equal(fields.get('themedeck.app-id')?.type, 'number');

  const filterAliases = new Map(provider.aliases.filter((alias) => 'filterType' in alias).map((alias) => [alias.filterType, alias]));
  const sortAlias = provider.aliases.find((alias) => 'sortKey' in alias && alias.sortKey === 'themedeck.recent-music');
  assert.deepEqual([...filterAliases.keys()].sort(), ['themedeck.has-music', 'themedeck.no-music']);
  assert.equal(filterAliases.get('themedeck.has-music').displayName, 'ThemeDeck: Has music assigned');
  assert.equal(filterAliases.get('themedeck.no-music').displayName, 'ThemeDeck: Has no music assigned');
  assert.ok(sortAlias, 'v5 sort alias preserves themedek.recent-music');
  assert.equal(sortAlias.displayName, 'ThemeDeck: Most recently assigned music');
  for (const alias of provider.aliases) {
    const condition = 'condition' in alias ? alias.condition : null;
    if (condition) assert.ok(fields.has(condition.field), 'Alias condition names this provider field');
    if ('parts' in alias) {
      for (const part of alias.parts) assert.ok(fields.has(part.field), 'Alias sort part names this provider field');
    }
  }

  // Shelf sources behave as they did on v4.
  assert.deepEqual(await v5.state.sources.get('themedeck.with-music').resolve(10), [10, 20, 30]);
  assert.deepEqual(await v5.state.sources.get('themedeck.without-music').resolve(10), [40, 50, 60]);
  assert.deepEqual(await v5.state.sources.get('themedeck.recent-music').resolve(2), [20, 10]);
  assert.deepEqual(await v5.state.sources.get('themedeck.recent-music').resolve(10), [20, 10, 30]);

  // Data provider cells, saved condition aliases, and the preserved sort order.
  const controller = new AbortController();
  const envelope = await provider.resolve({
    scope: 'game',
    entities: ['10', '20', '30', '40'],
    fields: provider.fields.map((field) => field.id),
    account: null,
    revision: 1,
  }, controller.signal);
  assert.equal(envelope.complete, true);
  assert.deepEqual(envelope.cells['10']['themedeck.music-assigned'], { known: true, value: true });
  assert.deepEqual(envelope.cells['10']['themedeck.assigned-at'], { known: true, value: 100000 });
  assert.deepEqual(envelope.cells['20']['themedeck.assigned-at'], { known: true, value: 200000 });
  assert.deepEqual(envelope.cells['30']['themedeck.music-assigned'], { known: true, value: true });
  assert.deepEqual(envelope.cells['30']['themedeck.assigned-at'], { known: false });
  assert.deepEqual(envelope.cells['40']['themedeck.music-assigned'], { known: true, value: false });
  assert.deepEqual(envelope.cells['10']['themedeck.app-id'], { known: true, value: 10 });

  for (const filterType of ['themedeck.has-music', 'themedeck.no-music']) {
    const alias = filterAliases.get(filterType);
    assert.equal(evaluateFieldCondition(alias.condition, envelope, '10'), filterType === 'themedeck.has-music');
    assert.equal(evaluateFieldCondition(alias.condition, envelope, '40'), filterType === 'themedeck.no-music');
  }
  assert.deepEqual(applySortAlias(sortAlias, envelope, [40, 30, 10, 20]), [20, 10, 30, 40]);
  assert.deepEqual(sortRecentlyAssigned([40, 30, 10, 20]), [20, 10, 30, 40]);

  // Provider subscribe and shelf refresh both react to assignment changes.
  assert.ok(provider.subscribe, 'v5 provider exposes subscribe for value invalidation');
  const changes = [];
  const offSubscribe = provider.subscribe((change) => changes.push(change));
  tracks = { '10': { path: 'a', assigned_at: 300 } };
  updateShelfAssignments(tracks);
  assert.ok(changes.length > 0, 'Assignment change notifies provider subscribers');
  assert.ok(changes.at(-1).fields.includes('themedeck.music-assigned'));
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(v5.state.refreshed, ['regular', 'themedeck.with-music', 'smart']);
  offSubscribe();

  const updatedEnvelope = await provider.resolve({
    scope: 'game',
    entities: ['10', '20', 'not-an-id'],
    fields: ['themedeck.music-assigned', 'themedeck.assigned-at'],
    account: null,
    revision: 2,
  }, controller.signal);
  assert.equal(updatedEnvelope.complete, true);
  assert.deepEqual(updatedEnvelope.cells['10']['themedeck.music-assigned'], { known: true, value: true });
  assert.deepEqual(updatedEnvelope.cells['10']['themedeck.assigned-at'], { known: true, value: 300000 });
  assert.deepEqual(updatedEnvelope.cells['20']['themedeck.music-assigned'], { known: true, value: false });
  assert.deepEqual(updatedEnvelope.cells['not-an-id']['themedeck.music-assigned'], { known: false });
  assert.equal((await provider.resolve({ scope: 'device', entities: ['local'], fields: ['themedeck.music-assigned'], account: null, revision: 3 }, controller.signal)).complete, false);

  // Teardown keeps the v5 registration; Deck Shelves restart calls onMount again
  // without ThemeDeck re-registering the same name.
  window.emit('deck-shelves:teardown');
  v5.host.teardown();
  window.emit('deck-shelves:ready');
  assert.equal(v5.state.registerCalls, 1, 'ThemeDeck does not register a duplicate v5 integration');
  v5.host.restart();
  assert.equal(v5.state.sources.size, 3, 'v5 remount restores sources');
  assert.equal(v5.state.providers.size, 1, 'v5 remount restores the data provider');
  assert.equal(v5.state.registerCalls, 1);
  assert.equal(window.listenerCount(), 2);

  // Plugin unload cancels the one registration and removes ready/teardown listeners.
  offV5();
  assert.equal(v5.state.unsubCalls, 1);
  assert.equal(v5.state.sources.size, 0);
  assert.equal(v5.state.providers.size, 0);
  assert.equal(window.listenerCount(), 0);
  window.emit('deck-shelves:ready');
  assert.equal(v5.state.registerCalls, 1, 'No registration after ThemeDeck unload');

  // Current Steam clients expose allApps instead of m_mapAppOverview.
  window.appStore = { allApps: [
    { appid: 10, app_type: 1 }, { appid: 50, app_type: 1 },
    { appid: 3000000000, app_type: 1073741824 }, { appid: 70, app_type: 4 },
  ] };
  const current = createV5Host();
  const translations = {};
  current.state.api.registerTranslations = (locale, dict) => { translations[locale] = dict; };
  window.deckShelves = current.host;
  const offCurrent = startDeckShelvesIntegration(fetchTracks, fetchLibrary);
  assert.deepEqual(await current.state.sources.get('themedeck.without-music').resolve(10), [50, 3000000000]);
  const currentProvider = current.state.providers.get('themedeck');
  assert.ok(currentProvider.fields.every((field) => !field.displayName.startsWith('ThemeDeck')), 'The host prefixes field names');
  const named = [
    ...current.state.sources.keys(),
    ...currentProvider.fields.map((field) => field.id),
    ...currentProvider.aliases.map((alias) => alias.filterType ?? alias.sortKey),
  ];
  for (const id of named) assert.ok(translations['pt-BR'][`integration_${id}`], `${id} has a pt-BR name`);
  offCurrent();
  const offFailed = startDeckShelvesIntegration(async () => { throw new Error('backend not ready'); }, fetchLibrary);
  await assert.rejects(
    current.state.providers.get('themedeck').resolve({ scope: 'game', entities: ['10'], fields: ['themedeck.music-assigned'], account: null, revision: 1 }, controller.signal),
    /backend not ready/,
    'A failed first read reaches the host, which retries it',
  );
  offFailed();

  // Absence/unload before Deck Shelves ever loads leaves no listeners behind.
  const preWindow = new FakeWindow();
  globalThis.window = preWindow;
  const beforeHostOff = startDeckShelvesIntegration(fetchTracks, fetchLibrary);
  assert.equal(preWindow.listenerCount(), 2);
  beforeHostOff();
  assert.equal(preWindow.listenerCount(), 0);
  preWindow.emit('deck-shelves:ready');
  globalThis.window = window;

  console.log('Deck Shelves v5 contract, v4 compatibility, aliases, refresh, and lifecycle checks passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
