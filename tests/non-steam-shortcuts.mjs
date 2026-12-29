// Exercise non-Steam shortcut preference, filtering, and UI/backend wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set([
  'INCLUDE_NON_STEAM_STORAGE_KEY',
  'INCLUDE_NON_STEAM_EVENT',
  'SKIP_LAUNCHER_SHORTCUTS_STORAGE_KEY',
  'SKIP_LAUNCHER_SHORTCUTS_EVENT',
  'NON_STEAM_APP_ID_MIN',
  'isNonSteamAppId',
  'filterNonSteamShortcuts',
  'buildNonSteamSearchNames',
  'readPreference',
  'persistPreference',
  'readIncludeNonSteamSetting',
  'persistIncludeNonSteamSetting',
  'readSkipLauncherShortcutsSetting',
  'persistSkipLauncherShortcutsSetting',
]);
const declarations = tree.statements
  .filter(node => ts.isVariableStatement(node) && names.has(node.declarationList.declarations[0].name.getText(tree)))
  .map(node => node.getText(tree));
assert.equal(declarations.length, names.size, 'All non-Steam helpers were extracted');

const storage = new Map();
const events = [];
class CustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
}
const window = {
  localStorage: {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, value),
  },
  dispatchEvent: event => events.push(event),
};
const sandbox = { window, CustomEvent, console };
vm.createContext(sandbox);
vm.runInContext(
  ts.transpile(
    `${declarations.join('\n')}\nglobalThis.api = {
      isNonSteamAppId,
      filterNonSteamShortcuts,
      buildNonSteamSearchNames,
      readInclude: readIncludeNonSteamSetting,
      persistInclude: persistIncludeNonSteamSetting,
      readSkip: readSkipLauncherShortcutsSetting,
      persistSkip: persistSkipLauncherShortcutsSetting,
    };`,
    { target: ts.ScriptTarget.ES2022 }
  ),
  sandbox
);
const api = sandbox.api;

assert.equal(api.isNonSteamAppId(0x7fffffff), false);
assert.equal(api.isNonSteamAppId(0x80000000), true, 'Signed int32 min maps to unsigned non-Steam ID');
assert.equal(api.isNonSteamAppId(4294967295), true);
assert.equal(api.isNonSteamAppId(42), false);

assert.equal(api.readInclude(), true, 'Include non-Steam shortcuts defaults on');
assert.equal(api.readSkip(), true, 'Skip launcher shortcuts defaults on');
api.persistInclude(false);
assert.equal(api.readInclude(), false);
assert.equal(storage.get('themedeck:bulkIncludeNonSteam'), 'false');
assert.equal(events.at(-1).type, 'themedeck:bulk-include-non-steam-changed');
assert.equal(events.at(-1).detail, false);
api.persistSkip(false);
assert.equal(api.readSkip(), false);
assert.equal(storage.get('themedeck:bulkSkipLauncherShortcuts'), 'false');
assert.equal(events.at(-1).type, 'themedeck:bulk-skip-launcher-shortcuts-changed');
api.persistInclude(true);
api.persistSkip(true);

const shortcuts = [
  { appid: 0x80000001, name: 'The Witcher 3 [GOG]', search_name: 'The Witcher 3', launcher: false },
  { appid: 0x80000002, name: 'Battle.net', search_name: 'Battle.net', launcher: true },
  { appid: 0x80000003, name: 'Hades', search_name: '', launcher: false },
];
assert.deepEqual(
  [...api.filterNonSteamShortcuts(shortcuts, false, true)].map(item => item.appid),
  [],
  'Including shortcuts can be disabled'
);
assert.deepEqual(
  [...api.filterNonSteamShortcuts(shortcuts, true, true)].map(item => item.appid),
  [0x80000001, 0x80000003],
  'Launcher and app shortcuts are skipped by default'
);
assert.deepEqual(
  [...api.filterNonSteamShortcuts(shortcuts, true, false)].map(item => item.appid),
  [0x80000001, 0x80000002, 0x80000003],
  'Disabling the skip toggle includes launcher shortcuts'
);
const namesMap = api.buildNonSteamSearchNames(shortcuts);
assert.equal(namesMap.get(0x80000001), 'The Witcher 3');
assert.equal(namesMap.get(0x80000003), 'Hades', 'Falls back to the shortcut name');
assert.equal(namesMap.get(0x80000002), 'Battle.net');

// Source wiring stays connected without running real searches or downloads.
assert.match(source, /const getNonSteamShortcuts = callable<\[\], NonSteamShortcutsResponse>\(\s*"get_non_steam_shortcuts"\s*\)/);
assert.match(source, /const shortcutsResponse = await getNonSteamShortcuts\(\)/);
assert.match(source, /isNonSteamAppId\(shortcut\.appid\)/);
assert.match(source, /if \(isNonSteamAppId\(appid\)\) \{\s*return;\s*\}/, 'Steam library scan skips non-Steam IDs');
assert.match(source, /getGameName = useCallback[\s\S]*?nonSteamShortcuts\.find\(\(shortcut\) => shortcut\.appid === appId\)\?\.name/);
assert.match(source, /const nonSteamSearchName = nonSteamSearchNames\.get\(game\.appid\);/);
assert.ok(
  (source.match(/if \(latestTracks\[game\.appid\]\) \{/g) || []).length >= 2,
  'Bulk auto-assign keeps its existing assignment skip guards'
);
assert.match(source, /checked=\{includeNonSteam\}[\s\S]*?label="Include non-Steam shortcuts"/);
assert.match(source, /includeNonSteam && \([\s\S]*?checked=\{skipLauncherShortcuts\}[\s\S]*?label="Skip launcher and app shortcuts"/);
assert.match(source, /description="Also download music for games added to Steam as shortcuts/);
assert.match(source, /including \$\{eligibleNonSteamShortcuts\.length\} non-Steam/);
assert.match(source, /label="Include non-Steam shortcuts"[\s\S]*?disabled=\{bulkAssign\.running\}/);
assert.match(source, /label="Skip launcher and app shortcuts"[\s\S]*?disabled=\{bulkAssign\.running\}/);

console.log('Non-Steam shortcuts: defaults, persistence, filtering, search names, skip guards, and UI wiring passed');
