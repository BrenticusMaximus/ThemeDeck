// Exercise the production Navidrome UI component and chooser wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const sourceUrl = new URL('../src/navidrome.tsx', import.meta.url);
const source = fs.readFileSync(sourceUrl, 'utf8');
const indexSource = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');

// Static wiring/security checks.
for (const callableName of [
  'get_navidrome_status',
  'configure_navidrome',
  'clear_navidrome_settings',
  'test_navidrome_connection',
  'search_navidrome',
  'download_navidrome_song',
]) {
  assert.ok(source.includes(`"${callableName}"`), `Missing callable ${callableName}`);
}
assert.ok(source.includes('bIsPassword'), 'Password field must be masked');
assert.ok(!source.includes('localStorage'), 'Navidrome UI must not use localStorage');
assert.ok(!source.includes('console.log'), 'Navidrome UI must not log secrets/details');
assert.ok(source.includes('mountedRef'), 'Missing unmount guard');
assert.ok(source.includes('generationRef'), 'Missing stale-generation guard');
assert.ok(source.includes('InFlightRef'), 'Missing duplicate-action guards');
assert.ok(indexSource.includes('NavidromeMusic'), 'Chooser must render NavidromeMusic');
assert.ok(indexSource.includes('assignedNavidromeIds'), 'Chooser must track assigned Navidrome IDs');
assert.ok(indexSource.includes('navidromeId'), 'Chooser must normalize Navidrome IDs');
assert.match(
  indexSource,
  /NavidromeMusic[\s\S]{0,420}appId=\{appId\}/,
  'NavidromeMusic must receive the game/global/store appId'
);

const transpile = (name) =>
  ts.transpileModule(fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      jsxFactory: 'window.SP_REACT.createElement',
      jsxFragmentFactory: 'window.SP_REACT.Fragment',
    },
  }).outputText;

const errors = { exports: {} };
vm.runInNewContext(transpile('error-message.ts'), {
  exports: errors.exports,
  module: errors,
});

const unconfigured = {
  configured: false,
  url: '',
  username: '',
  insecure_http: false,
  http_warning: '',
  connected: false,
};
const baseUrl = 'http://127.0.0.1:4533';
const configured = {
  configured: true,
  url: baseUrl,
  username: 'alice',
  insecure_http: true,
  http_warning: 'Security warning: this server uses unencrypted HTTP.',
  connected: false,
};
const tested = { ...configured, connected: true, ok: true, server_version: '1.16.1' };
const songOne = {
  id: 'song-1',
  title: 'Hero Theme',
  artist: 'Band One',
  album: 'Album One',
  duration: 123,
  suffix: 'mp3',
};
const songTwo = {
  id: 'song-2',
  title: 'Second Song',
  artist: 'Band Two',
  album: 'Album Two',
  duration: 42,
  suffix: 'flac',
};
const downloadResponse = {
  tracks: { 123: { path: '/settings/downloads/navidrome/a/song.mp3', filename: 'song.mp3' } },
  path: '/settings/downloads/navidrome/a/song.mp3',
  filename: 'song.mp3',
  song_id: 'song-1',
  cached: false,
};

function harness(options = {}) {
  let slots = [];
  let cursor = 0;
  let effects = [];
  let cleanups = new Map();
  let changed = true;
  let tree;
  let unmounted = false;
  let props = options.props || {};
  const calls = {
    get_navidrome_status: [],
    configure_navidrome: [],
    test_navidrome_connection: [],
    clear_navidrome_settings: [],
    search_navidrome: [],
    download_navidrome_song: [],
  };
  const assigned = [];
  const cancelled = [];
  const statusValue = options.status || unconfigured;
  const baseImpl = {
    get_navidrome_status: async () => statusValue,
    configure_navidrome: async () => configured,
    test_navidrome_connection: async () => tested,
    clear_navidrome_settings: async () => unconfigured,
    search_navidrome: async (query, limit, offset) => ({
      results: offset ? [songTwo] : [songOne, songTwo],
      limit: limit ?? 20,
      offset: offset ?? 0,
      has_more: !offset,
    }),
    download_navidrome_song: async () => downloadResponse,
  };
  const impls = { ...baseImpl, ...(options.impls || {}) };
  const apis = {};
  for (const name of Object.keys(baseImpl)) {
    apis[name] = async (...args) => {
      calls[name].push(args);
      return impls[name](...args);
    };
  }

  const React = {
    Fragment: 'Fragment',
    createElement: (type, elementProps, ...children) => ({
      type,
      props: elementProps || {},
      children: children.flat(Infinity),
    }),
    useState(initial) {
      const key = cursor++;
      if (!(key in slots)) slots[key] = initial;
      return [
        slots[key],
        (value) => {
          if (unmounted) throw new Error('State update after unmount');
          const next = typeof value === 'function' ? value(slots[key]) : value;
          if (!Object.is(next, slots[key])) {
            slots[key] = next;
            changed = true;
          }
        },
      ];
    },
    useRef(initial) {
      const key = cursor++;
      return (slots[key] ||= { current: initial });
    },
    useEffect(fn, deps) {
      const key = cursor++;
      const previous = slots[key];
      const shouldRun =
        !previous ||
        !deps ||
        !previous.deps ||
        deps.length !== previous.deps.length ||
        deps.some((value, index) => !Object.is(value, previous.deps[index]));
      if (shouldRun) {
        slots[key] = { deps };
        effects.push(() => {
          const previousCleanup = cleanups.get(key);
          if (previousCleanup) previousCleanup();
          const cleanup = fn();
          if (typeof cleanup === 'function') cleanups.set(key, cleanup);
        });
      }
    },
  };

  const output = { exports: {} };
  const ui = {
    PanelSection: 'section',
    PanelSectionRow: 'row',
    Spinner: 'spinner',
    TextField: 'text-field',
    ToggleField: 'toggle-field',
    Focusable: 'focusable',
  };
  const sandbox = {
    exports: output.exports,
    module: output,
    window: { SP_REACT: React },
    require: (name) =>
      name === 'react'
        ? React
        : name === '@decky/ui'
        ? ui
        : name === '@decky/api'
        ? { callable: (callableName) => apis[callableName] }
        : name === './error-message'
        ? errors.exports
        : {},
  };
  vm.runInNewContext(transpile('navidrome.tsx'), sandbox);

  const baseProps = {
    appId: 123,
    selectionName: 'Test Game',
    Button: 'button',
    onCancel: () => cancelled.push(true),
    onAssigned: (response) => assigned.push(response),
    hasExistingTrack: false,
    assignedSongIds: [],
    ...props,
  };
  props = baseProps;

  const render = () => {
    if (unmounted) return;
    cursor = 0;
    effects = [];
    changed = false;
    tree = output.exports.NavidromeMusic(props);
    effects.forEach((run) => run());
  };
  const settle = async () => {
    for (let i = 0; i < 40; i++) {
      if (unmounted) break;
      if (changed || !tree) render();
      await Promise.resolve();
    }
    return tree;
  };
  const text = (node) => {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node !== 'object') return String(node);
    return (node.children || []).map(text).join(' ');
  };
  const find = (node, predicate) => {
    if (!node || typeof node !== 'object') return null;
    if (predicate(node)) return node;
    for (const child of node.children || []) {
      const found = find(child, predicate);
      if (found) return found;
    }
    return null;
  };
  const findButton = (labelOrPredicate) => {
    const match =
      typeof labelOrPredicate === 'function'
        ? labelOrPredicate
        : labelOrPredicate instanceof RegExp
        ? (node) =>
            node.type === 'button' && labelOrPredicate.test(text(node).trim())
        : (node) =>
            node.type === 'button' &&
            text(node).trim().replace(/\(\s+/g, '(').replace(/\s+\)/g, ')') ===
              labelOrPredicate;
    return find(tree, match);
  };
  const findButtonByData = (attribute, value) =>
    find(
      tree,
      (node) =>
        node.type === 'button' &&
        node.props[attribute] === value &&
        !node.props.disabled
    );
  const resolveButton = (labelOrPredicate) =>
    labelOrPredicate && typeof labelOrPredicate === 'object' && labelOrPredicate.type
      ? labelOrPredicate
      : findButton(labelOrPredicate);
  const click = async (labelOrPredicate) => {
    await settle();
    const button = resolveButton(labelOrPredicate);
    assert.ok(button, `Missing button: ${String(labelOrPredicate)}`);
    assert.ok(!button.props.disabled, `Disabled button: ${String(labelOrPredicate)}`);
    const result = button.props.onClick?.();
    if (result?.then) await result;
    await settle();
  };
  const trigger = async (labelOrPredicate) => {
    await settle();
    const button = resolveButton(labelOrPredicate);
    assert.ok(button, `Missing button: ${String(labelOrPredicate)}`);
    assert.ok(!button.props.disabled, `Disabled button: ${String(labelOrPredicate)}`);
    return { promise: button.props.onClick?.() };
  };
  const field = (label) =>
    find(tree, (node) => node.type === 'text-field' && node.props.label === label);
  const toggle = (label) =>
    find(tree, (node) => node.type === 'toggle-field' && node.props.label === label);
  const setField = async (label, value) => {
    await settle();
    const input = field(label);
    assert.ok(input, `Missing field: ${label}`);
    input.props.onChange?.({ target: { value } });
    await settle();
  };

  return {
    calls,
    assigned,
    cancelled,
    settle,
    click,
    trigger,
    setField,
    field,
    toggle,
    find,
    findButton,
    findButtonByData,
    text: () => text(tree),
    get tree() {
      return tree;
    },
    get props() {
      return props;
    },
    async rerender(patch) {
      props = { ...props, ...patch };
      changed = true;
      await settle();
    },
    unmount() {
      unmounted = true;
      for (const cleanup of cleanups.values()) cleanup();
      cleanups = new Map();
    },
  };
}

// Unconfigured flow: masked fields, validation, save + test, no duplicate calls.
{
  let resolveConfigure;
  let resolveTest;
  const screen = harness({
    impls: {
      configure_navidrome: () =>
        new Promise((resolve) => {
          resolveConfigure = resolve;
        }),
      test_navidrome_connection: () =>
        new Promise((resolve) => {
          resolveTest = resolve;
        }),
    },
  });
  await screen.settle();
  assert.equal(screen.calls.get_navidrome_status.length, 1, 'Status loaded once');
  assert.match(screen.text(), /Navidrome not configured/);
  assert.ok(screen.field('Navidrome server URL'));
  assert.ok(screen.field('Username'));
  const passwordField = screen.field('Password');
  assert.ok(passwordField);
  assert.equal(passwordField.props.bIsPassword, true, 'Password field masked');
  assert.equal(passwordField.props.value, '');
  const insecureToggle = screen.toggle('Allow insecure HTTP');
  assert.ok(insecureToggle);
  insecureToggle.props.onChange(false);
  await screen.settle();

  await screen.click('Connect & save');
  assert.equal(screen.calls.configure_navidrome.length, 0, 'Blank form must not call backend');
  assert.match(screen.text(), /server URL is required/i);

  await screen.setField('Navidrome server URL', 'http://127.0.0.1:4533');
  await screen.setField('Username', 'alice');
  await screen.setField('Password', 's3cret-pass');
  assert.match(screen.text(), /Warning: unencrypted HTTP/);
  const { promise: connectPromise } = await screen.trigger('Connect & save');
  await screen.settle();
  assert.equal(screen.calls.configure_navidrome.length, 1);
  assert.deepEqual(
    Array.from(screen.calls.configure_navidrome[0]),
    ['http://127.0.0.1:4533', 'alice', 's3cret-pass', false]
  );
  const connectButton = screen.findButton('Connecting...');
  assert.ok(connectButton && connectButton.props.disabled);
  // A second direct invocation while in flight is ignored.
  await connectButton.props.onClick();
  assert.equal(screen.calls.configure_navidrome.length, 1, 'Configure must not duplicate');
  assert.equal(screen.calls.test_navidrome_connection.length, 0);
  resolveConfigure(configured);
  await new Promise((resolve) => setImmediate(resolve));
  await screen.settle();
  assert.equal(screen.calls.test_navidrome_connection.length, 1);
  assert.equal(screen.field('Password').props.value, '', 'Password cleared after save');
  resolveTest(tested);
  await connectPromise;
  await screen.settle();
  assert.equal(screen.calls.test_navidrome_connection.length, 1);
  assert.match(screen.text(), /Connected to 127\.0\.0\.1:4533|Connected to http:\/\/127\.0\.0\.1:4533/);
  assert.match(screen.text(), /Search Navidrome/);
}

// Insecure flag passes explicitly; connect+test failure reports error and clears password.
{
  const screen = harness({
    impls: {
      configure_navidrome: async () => configured,
      test_navidrome_connection: async () => {
        throw { python_message: 'Navidrome authentication failed. Check the username and password.' };
      },
    },
  });
  await screen.settle();
  await screen.setField('Navidrome server URL', 'http://192.168.1.20:4533');
  await screen.setField('Username', 'alice');
  await screen.setField('Password', 's3cret-pass');
  screen.toggle('Allow insecure HTTP').props.onChange(true);
  await screen.settle();
  await screen.click('Connect & save');
  assert.deepEqual(
    Array.from(screen.calls.configure_navidrome[0]),
    ['http://192.168.1.20:4533', 'alice', 's3cret-pass', true]
  );
  assert.equal(screen.calls.test_navidrome_connection.length, 1);
  assert.match(screen.text(), /authentication failed/i);
  assert.equal(screen.field('Password').props.value, '');
}

// Configured search, results, pagination, assignment, and errors.
{
  const screen = harness({
    status: configured,
    props: { assignedSongIds: ['song-1'], appId: 123, hasExistingTrack: true },
  });
  await screen.settle();
  assert.equal(screen.calls.get_navidrome_status.length, 1);
  assert.match(screen.text(), /Navidrome configured/);
  assert.ok(!screen.field('Password'), 'Settings collapsed when configured');
  assert.ok(screen.field('Search songs, artists, or albums'));
  await screen.click('Search Navidrome');
  assert.equal(screen.calls.search_navidrome.length, 0, 'Blank query must not search');
  assert.match(screen.text(), /Enter a song/);

  await screen.setField('Search songs, artists, or albums', 'hero');
  await screen.click('Search Navidrome');
  assert.equal(screen.calls.search_navidrome.length, 1);
  assert.deepEqual(
    Array.from(screen.calls.search_navidrome[0]),
    ['hero', 20, 0]
  );
  assert.match(screen.text(), /Hero Theme/);
  assert.match(screen.text(), /Band One • Album One • 2:03/);
  assert.match(screen.text(), /Currently assigned/);
  assert.match(screen.text(), /Download & Add/);
  assert.match(screen.text(), /Load more results/);
  const downloadButton = screen.findButtonByData('data-themedeck-navidrome-download', 'song-2');
  assert.ok(downloadButton, 'Download button exists for second song');
  assert.equal(downloadButton.props.onCancel, screen.props.onCancel);
  await screen.click(downloadButton);
  assert.equal(screen.calls.download_navidrome_song.length, 1);
  assert.deepEqual(Array.from(screen.calls.download_navidrome_song[0]), [123, 'song-2']);
  assert.equal(screen.assigned.length, 1);
  assert.equal(screen.assigned[0].filename, 'song.mp3');
  assert.match(screen.text(), /Added "song\.mp3" for Test Game/);

  await screen.click('Load more results');
  assert.equal(screen.calls.search_navidrome.length, 2);
  assert.deepEqual(Array.from(screen.calls.search_navidrome[1]), ['hero', 20, 2]);
  assert.equal(screen.text().split('Second Song').length - 1, 1, 'No duplicate results');

  // Search failure resets busy and shows backend message.
  const failing = harness({
    status: configured,
    impls: {
      search_navidrome: async () => {
        throw { python_message: 'Navidrome request timed out' };
      },
    },
  });
  await failing.settle();
  await failing.setField('Search songs, artists, or albums', 'hero');
  await failing.click('Search Navidrome');
  assert.match(failing.text(), /Navidrome request timed out/);
  assert.ok(!failing.text().includes('Searching...'));
  assert.ok(failing.findButton('Search Navidrome'));
}

// Empty result state and download failure, duplicate-download guard.
{
  const empty = harness({
    status: configured,
    impls: {
      search_navidrome: async () => ({ results: [], limit: 20, offset: 0, has_more: false }),
    },
  });
  await empty.settle();
  await empty.setField('Search songs, artists, or albums', 'nothing');
  await empty.click('Search Navidrome');
  assert.match(empty.text(), /No Navidrome songs found/);

  let resolveDownload;
  const failing = harness({
    status: configured,
    impls: {
      search_navidrome: async () => ({
        results: [songOne],
        limit: 20,
        offset: 0,
        has_more: false,
      }),
      download_navidrome_song: () =>
        new Promise((_, reject) => {
          resolveDownload = reject;
        }),
    },
  });
  await failing.settle();
  await failing.setField('Search songs, artists, or albums', 'hero');
  await failing.click('Search Navidrome');
  const { promise: pending } = await failing.trigger(
    failing.findButtonByData('data-themedeck-navidrome-download', 'song-1')
  );
  await failing.settle();
  assert.equal(failing.calls.download_navidrome_song.length, 1);
  assert.match(failing.text(), /Downloading\.\.\./);
  const disabledButton = failing.find(
    failing.tree,
    (node) =>
      node.type === 'button' &&
      node.props['data-themedeck-navidrome-download'] === 'song-1'
  );
  assert.ok(disabledButton.props.disabled);
  await disabledButton.props.onClick();
  assert.equal(failing.calls.download_navidrome_song.length, 1, 'Download must not duplicate');
  resolveDownload({ python_message: 'Navidrome authentication failed' });
  await pending;
  await failing.settle();
  assert.match(failing.text(), /Navidrome authentication failed/);
  assert.ok(!failing.text().includes('Downloading...'));
}

// App scope mapping for game, global (-1), and store (-2).
for (const [appId, expected] of [[456, 456], [-1, -1], [-2, -2]]) {
  const screen = harness({
    status: configured,
    props: { appId, selectionName: `Scope ${appId}` },
  });
  await screen.settle();
  await screen.setField('Search songs, artists, or albums', 'hero');
  await screen.click('Search Navidrome');
  const button = screen.findButtonByData('data-themedeck-navidrome-download', 'song-1');
  await screen.click(button);
  assert.equal(screen.calls.download_navidrome_song.length, 1);
  assert.deepEqual(
    Array.from(screen.calls.download_navidrome_song[0]),
    [expected, 'song-1']
  );
  assert.equal(screen.assigned.length, 1);
}

// Test connection, disconnect, duplicate connect, stale appId and unmount guards.
{
  const screen = harness({ status: configured });
  await screen.settle();
  await screen.click('Navidrome settings');
  await screen.click('Test connection');
  assert.equal(screen.calls.test_navidrome_connection.length, 1);
  assert.match(screen.text(), /Connection successful/);
  await screen.click('Disconnect & remove credentials');
  assert.equal(screen.calls.clear_navidrome_settings.length, 1);
  assert.match(screen.text(), /Navidrome not configured/);
  assert.match(screen.text(), /Disconnected/);
  assert.ok(screen.field('Password'));
  assert.equal(screen.field('Password').props.value, '');
  assert.ok(!screen.findButtonByData('data-themedeck-navidrome-search', 'true'));
}

{
  let resolveSearch;
  const screen = harness({
    status: configured,
    impls: {
      search_navidrome: () =>
        new Promise((resolve) => {
          resolveSearch = resolve;
        }),
    },
  });
  await screen.settle();
  await screen.setField('Search songs, artists, or albums', 'stale');
  const { promise: pending } = await screen.trigger('Search Navidrome');
  await screen.rerender({ appId: 999, selectionName: 'Other Game' });
  resolveSearch({ results: [songOne], limit: 20, offset: 0, has_more: false });
  await pending;
  await screen.settle();
  assert.ok(!screen.text().includes('Hero Theme'), 'Stale results must be ignored');

  let resolveSearch2;
  const unmounting = harness({
    status: configured,
    impls: {
      search_navidrome: () =>
        new Promise((resolve) => {
          resolveSearch2 = resolve;
        }),
    },
  });
  await unmounting.settle();
  await unmounting.setField('Search songs, artists, or albums', 'unmount');
  const { promise: pending2 } = await unmounting.trigger('Search Navidrome');
  unmounting.unmount();
  resolveSearch2({ results: [songOne], limit: 20, offset: 0, has_more: false });
  await pending2;
  assert.ok(true, 'Resolved request after unmount must not throw');

  const cancelled = harness({ status: configured });
  await cancelled.settle();
  const cancelButton = cancelled.findButtonByData('data-themedeck-navidrome-search', 'true');
  assert.equal(cancelButton.props.onCancel, cancelled.props.onCancel);
  cancelButton.props.onCancel();
  assert.equal(cancelled.cancelled.length, 1);
}

console.log(
  'Navidrome UI settings, masked password, sync/test/disconnect, search, pagination, ' +
    'assignment, scope mapping, errors, and guard checks passed'
);
