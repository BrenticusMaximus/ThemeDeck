// Regression checks for issue #50 (nonexistent tab probes) and the
// store-to-Home route portion of #13.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set([
  'SP_TAB_CANDIDATES',
  'STORE_TAB_PROBE_TIMEOUT_MS',
  'getStoreRouteCandidates',
  'looksLikeStoreSignal',
  'looksLikeThemeDeckSignal',
  'isStoreRoute',
  'detectStoreFromWindowState',
  'isThemeDeckRouteActive',
  'getStoreRouterRoute',
  'isStorePathSync',
  'isStorePath',
  'detectStoreFromTabs',
  'refreshStoreContext',
  'getRouterPath',
]);
const declarations = tree.statements
  .filter(node => ts.isVariableStatement(node) && names.has(node.declarationList.declarations[0].name.getText(tree)))
  .map(node => node.getText(tree))
  .join('\n');

function createHarness() {
  const state = {
    routerPath: '/index.html',
    retainedStoreWindowUrl: null,
    domStore: false,
    tabResult: false,
    calls: [],
    timers: new Map(),
    nextTimer: 1,
    now: 0,
    scheduled: 0,
  };
  const focusedWindow = () => ({
    m_history: { location: { pathname: state.routerPath } },
    BrowserWindow: {
      location: {
        pathname: state.routerPath,
        href: `https://steamdeck.local${state.routerPath}`,
      },
    },
  });
  const steamUIStore = {
    GetFocusedWindowInstance: focusedWindow,
    GetWindowForRunningAppNavigation: focusedWindow,
  };
  Object.defineProperty(steamUIStore, 'retainedStoreWindow', {
    enumerable: true,
    get: () => state.retainedStoreWindowUrl
      ? { BrowserWindow: { location: { href: state.retainedStoreWindowUrl } } }
      : undefined,
  });
  const windowObj = {
    location: { pathname: '/index.html', href: 'https://steamdeck.local/index.html' },
    SteamUIStore: steamUIStore,
    setTimeout: (fn, ms) => {
      const id = state.nextTimer++;
      state.timers.set(id, { fn, at: state.now + ms });
      return id;
    },
    clearTimeout: (id) => state.timers.delete(id),
    getComputedStyle: () => ({ display: 'none' }),
  };
  windowObj.top = windowObj;
  const documentObj = {
    querySelector: (selector) => state.domStore && String(selector).includes('store.steampowered.com') ? {} : null,
    getElementsByClassName: () => [],
  };
  const context = {
    window: windowObj,
    document: documentObj,
    Router: {},
    console,
    executeInTab: async (tab) => {
      state.calls.push(tab);
      return { success: true, result: state.tabResult };
    },
    getLibraryPath: () => '',
    scheduleAutoPlaybackFromContext: () => { state.scheduled += 1; },
  };
  vm.createContext(context);
  vm.runInContext(
    ts.transpile(
      `let autoPlaybackStoreProbeInFlight = false;\nlet storeContextActive = false;\n${declarations}\n` +
      `globalThis.api = {\n` +
      `  candidates: typeof SP_TAB_CANDIDATES === 'undefined' ? null : Array.from(SP_TAB_CANDIDATES),\n` +
      `  detectStoreFromTabs, isStorePathSync, isStorePath, refreshStoreContext, getRouterPath,\n` +
      `  getStoreRouterRoute: typeof getStoreRouterRoute === 'undefined' ? null : getStoreRouterRoute,\n` +
      `  getStoreActive: () => storeContextActive,\n` +
      `  setStoreActive: (value) => { storeContextActive = value; },\n` +
      `  getProbeInFlight: () => autoPlaybackStoreProbeInFlight,\n` +
      `};\n`,
      { target: ts.ScriptTarget.ES2022 }
    ),
    context
  );
  return { state, api: context.api };
}

// #50: only probe the known-existing SharedJSContext target, never the legacy
// names that no longer exist and make Decky's loader log serialization errors.
{
  const { state, api } = createHarness();
  assert.deepEqual([...api.candidates], ['SharedJSContext'], 'Only the existing SharedJSContext tab may be probed');
  await api.detectStoreFromTabs();
  assert.deepEqual(state.calls, ['SharedJSContext'], 'Tab probe must not call nonexistent CEF targets');
  assert.equal(state.timers.size, 0, 'Completed tab probe must clear its timeout');
  assert.equal(api.getProbeInFlight(), false, 'Probe lock is released');
}

// #13: a concrete Home/Library/ThemeDeck route must beat retained Store
// windows, Store DOM links, and stale storeContextActive state.
{
  const { state, api } = createHarness();
  for (const route of ['/library/home', '/home', '/routes/library/home', '/themedeck/42', '/themedeck/store', '/routes/themedeck/store']) {
    state.routerPath = route;
    state.retainedStoreWindowUrl = 'https://store.steampowered.com/app/123';
    state.domStore = true;
    api.setStoreActive(true);
    state.calls.length = 0;
    state.scheduled = 0;
    assert.equal(api.isStorePathSync(), false, `${route}: stale Store window/DOM signals must not mark Store active`);
    assert.equal(api.isStorePath(), false, `${route}: stale storeContextActive must not mark Store active`);
    await api.refreshStoreContext();
    assert.equal(api.getStoreActive(), false, `${route}: refresh must clear stale Store state`);
    assert.equal(api.isStorePath(), false, `${route}: Store state remains false after refresh`);
    assert.deepEqual(state.calls, [], `${route}: no tab probe is needed on a concrete non-Store route`);
    assert.ok(state.scheduled > 0, `${route}: state change schedules auto playback refresh`);
  }
}

// Actual Store detection still works through concrete Store routes, wrapper
// state, and the SharedJSContext tab fallback.
{
  const { state, api } = createHarness();
  state.routerPath = '/routes/store';
  state.retainedStoreWindowUrl = null;
  state.domStore = false;
  api.setStoreActive(false);
  assert.equal(api.isStorePathSync(), true, 'Concrete Store route is detected');
  await api.refreshStoreContext();
  assert.equal(api.getStoreActive(), true, 'Refresh records Store route');
  assert.equal(api.isStorePath(), true);

  // Big Picture can keep the wrapper URL at /index.html while the Store is in
  // a retained window; this path must keep working.
  state.routerPath = '/index.html';
  state.retainedStoreWindowUrl = 'https://store.steampowered.com/app/123';
  state.calls.length = 0;
  api.setStoreActive(false);
  assert.equal(api.isStorePathSync(), true, 'Store window signal still detected behind wrapper URL');
  await api.refreshStoreContext();
  assert.equal(api.getStoreActive(), true, 'Wrapper Store signal is recorded');
  assert.equal(api.isStorePath(), true);

  // Unknown route with no synchronous Store signal may use SharedJSContext.
  state.routerPath = '/index.html';
  state.retainedStoreWindowUrl = null;
  state.domStore = false;
  state.tabResult = true;
  state.calls.length = 0;
  api.setStoreActive(false);
  await api.refreshStoreContext();
  assert.equal(api.getStoreActive(), true, 'SharedJSContext tab probe still detects Store');
  assert.equal(api.isStorePath(), true);
  assert.deepEqual(state.calls, ['SharedJSContext'], 'Fallback probe uses only SharedJSContext');

  state.tabResult = false;
  state.calls.length = 0;
  api.setStoreActive(false);
  await api.refreshStoreContext();
  assert.equal(api.getStoreActive(), false, 'Tab probe false clears Store state');
  assert.equal(api.isStorePath(), false);
  assert.deepEqual(state.calls, ['SharedJSContext'], 'Fallback probe uses only SharedJSContext');
}

console.log('Store routing and log-spam regression checks passed');
