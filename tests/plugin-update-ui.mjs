// Exercise the production update banner with a mocked backend update API.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const transpile = name => ts.transpileModule(fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, jsxFactory: 'window.SP_REACT.createElement', jsxFragmentFactory: 'window.SP_REACT.Fragment'}}).outputText;
const errors = {exports: {}};
vm.runInNewContext(transpile('error-message.ts'), {exports: errors.exports, module: errors});

function harness({status, update}) {
  let slots = [], cursor = 0, effects = [], changed = true, tree;
  const calls = [];
  const loaderCalls = [];
  const React = {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({type, props: props || {}, children: children.flat(Infinity)}),
    useState(initial) {const key = cursor++; if (!(key in slots)) slots[key] = initial; return [slots[key], value => {slots[key] = typeof value === 'function' ? value(slots[key]) : value; changed = true;}];},
    useEffect(fn, deps) {const key = cursor++; const previous = slots[key]; if (!previous || deps.some((value, index) => !Object.is(value, previous[index]))) {slots[key] = deps; effects.push(fn);}},
  };
  const apis = {
    check_plugin_update: async () => {calls.push(['check']); return status;},
    prepare_plugin_update: async () => {calls.push(['prepare']); return update;},
  };
  const loader = {
    eventListeners: new Map([['loader/add_plugin_install_prompt', new Set(['original-listener'])]]),
    async call(route, ...args) {
      loaderCalls.push([route, ...args]);
      if (route === 'utilities/install_plugin') {
        for (const listener of loader.eventListeners.get('loader/add_plugin_install_prompt') || []) {
          listener('ThemeDeck', args[2], 'req-42', args[3], args[4]);
        }
      }
      return null;
    },
  };
  const output = {exports: {}};
  const sandbox = {exports: output.exports, module: output, console, Date, setTimeout, window: {SP_REACT: React, DeckyBackend: loader, setTimeout, clearTimeout}, require: name => name === 'react' ? React : name === '@decky/api' ? {callable: name => apis[name]} : name === '@decky/ui' ? {PanelSection: 'section', PanelSectionRow: 'row'} : name === './error-message' ? errors.exports : {}};
  vm.runInNewContext(transpile('plugin-updates.tsx'), sandbox);
  const render = () => {cursor = 0; effects = []; changed = false; tree = output.exports.PluginUpdateBanner({Button: 'button'}); const pending = effects.splice(0); pending.forEach(fn => fn());};
  const settle = async () => {for (let i = 0; i < 8; i++) {if (changed || !tree) render(); await Promise.resolve();} return tree;};
  const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : (node.children || []).map(text).join(' ');
  const find = (node, label) => {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'button' && text(node).trim() === label) return node;
    for (const child of node.children || []) {const found = find(child, label); if (found) return found;}
    return null;
  };
  const click = async label => {await settle(); const button = find(tree, label); assert.ok(button, `Missing button: ${label}`); const promise = button.props.onClick(); if (promise?.then) await promise; await settle();};
  return {calls, loaderCalls, loader, settle, click, text: () => text(tree), find: label => find(tree, label)};
}

const base = {current_version: '1.0.0', latest_version: '1.1.0', update_available: true, release_name: 'ThemeDeck v1.1.0', release_url: '', published_at: '', notes: '', asset_name: '', asset_url: '', asset_digest: '', error: ''};
const prepared = {...base, prepared: true, artifact: 'file:///updates/ThemeDeck-v1.1.0.zip', asset_digest: 'sha256:' + 'a'.repeat(64), install_type: 2, message: 'Prepared ThemeDeck v1.1.0 for installation.'};
const banner = harness({status: base, update: prepared});
await banner.settle();
assert.match(banner.text(), /ThemeDeck v\s*1\.1\.0\s+is available/);
await banner.click('Update to v1.1.0');
assert.ok(banner.calls.some(call => call[0] === 'prepare'));
assert.deepEqual(banner.loaderCalls[0], ['utilities/install_plugin', prepared.artifact, 'ThemeDeck', '1.1.0', 'a'.repeat(64), 2]);
assert.deepEqual(banner.loaderCalls[1], ['utilities/confirm_plugin_install', 'req-42']);
assert.ok(banner.loader.eventListeners.get('loader/add_plugin_install_prompt').has('original-listener'), 'Existing Decky Loader listeners are restored');
assert.match(banner.text(), /ThemeDeck v1\.1\.0 installed\. Reloading plugin/);
assert.equal(banner.find('Update to v1.1.0'), null, 'Update button disappears after success');
const current = harness({status: {...base, update_available: false, latest_version: '1.0.0'}, update: {...base, prepared: false}});
await current.settle();
assert.ok(!current.text().includes('Update available'), 'No alert when current version is latest');
assert.ok(!current.calls.some(call => call[0] === 'prepare'));
console.log('Update UI banner: alert, one-click update handoff to Decky Loader, listener restoration, and quiet current-version state passed');
