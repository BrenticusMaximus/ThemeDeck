// Volume modes, scope levels, persistence events, and live active-audio updates.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const closeTo = (actual, expected, label) => {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${label}: expected ${expected}, got ${actual}`
  );
};

const dir = mkdtempSync(join(tmpdir(), 'themedeck-volume-'));
try {
  execFileSync(process.execPath, [
    'node_modules/typescript/bin/tsc',
    'src/volume.ts',
    '--target', 'ES2020',
    '--module', 'commonjs',
    '--strict',
    '--outDir', dir,
  ]);
  const volumeModule = createRequire(import.meta.url)(join(dir, 'volume.js'));
  const {
    computeEffectiveVolume,
    getVolumeScopeForAppId,
    normalizeVolume,
    parseVolumeMode,
  } = volumeModule;

  // Pure helper: legacy override remains the default and reproduces the old behavior.
  assert.equal(parseVolumeMode(null), 'override');
  assert.equal(parseVolumeMode('unknown'), 'override');
  assert.equal(parseVolumeMode('multiply'), 'multiply');
  assert.equal(parseVolumeMode('track-priority'), 'track-priority');
  assert.equal(normalizeVolume(undefined), 1);
  assert.equal(normalizeVolume(-0.2), 0);
  assert.equal(normalizeVolume(2), 1);
  assert.equal(getVolumeScopeForAppId(-1), 'ambient');
  assert.equal(getVolumeScopeForAppId(-2), 'store');
  assert.equal(getVolumeScopeForAppId(42), 'game');
  assert.equal(getVolumeScopeForAppId(null), 'game');

  closeTo(computeEffectiveVolume('override', 1, 0.8, 1), 0.8, 'override master 100 uses playlist');
  closeTo(computeEffectiveVolume('override', 0.35, 0.8, 1), 0.35, 'override master below 100 replaces playlist');
  closeTo(computeEffectiveVolume('override', 0.5, 0.8, 0.5), 0.25, 'override scope applies after base');
  closeTo(computeEffectiveVolume('multiply', 0.5, 0.75, 0.8), 0.3, 'multiply master x scope x playlist');
  closeTo(computeEffectiveVolume('multiply', 1, 1, 1), 1, 'multiply caps at 100%');
  closeTo(computeEffectiveVolume('track-priority', 0.35, 0.45, 1), 0.45, 'playlist priority below 100 wins');
  closeTo(computeEffectiveVolume('track-priority', 0.35, 1, 1), 0.35, 'playlist priority 100 falls back to master');
  closeTo(computeEffectiveVolume('track-priority', 0.35, 0.45, 0.5), 0.225, 'playlist priority with scope level');
  closeTo(computeEffectiveVolume('override', 1, 0.8, 0), 0, 'scope level 0 mutes');
  closeTo(computeEffectiveVolume('multiply', 0, 0.8, 1), 0, 'master 0 mutes');
  closeTo(computeEffectiveVolume('track-priority', 0.5, 0, 1), 0, 'playlist volume 0 mutes');

  // Integration: source functions use the pure helper, persist themedeck:* prefs,
  // fire events, and update the active browser audio element without restarting.
  const source = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
  const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set([
    'clamp', 'readNumericPreference', 'persistNumericPreference',
    'MASTER_VOLUME_STORAGE_KEY', 'MASTER_VOLUME_EVENT',
    'VOLUME_MODE_STORAGE_KEY', 'VOLUME_MODE_EVENT',
    'VOLUME_SCOPE_STORAGE_KEYS', 'VOLUME_SCOPE_EVENTS',
    'GLOBAL_AMBIENT_APP_ID', 'STORE_TRACK_APP_ID', 'USE_BACKEND_PLAYBACK',
    'readMasterVolumeSetting', 'persistMasterVolumeSetting',
    'readVolumeModeSetting', 'persistVolumeModeSetting',
    'setScopeVolumeLevelRuntime', 'getScopeVolumeLevelRuntime',
    'readScopeVolumeLevelSetting', 'persistScopeVolumeLevelSetting',
    'getEffectiveTrackVolume', 'applyVolumeToActiveTrack',
    'getTrackVolumeForPlaybackState', 'applyMasterVolumeToActiveTrack',
    'handleVolumeSettingsChanged',
  ]);
  const declarations = tree.statements
    .filter((node) => ts.isVariableStatement(node) && names.has(node.declarationList.declarations[0].name.getText(tree)))
    .map((node) => node.getText(tree))
    .join('\n');

  class FakeWindow extends EventTarget {
    constructor() {
      super();
      this.items = new Map();
      this.events = [];
      this.localStorage = {
        getItem: (key) => this.items.has(key) ? this.items.get(key) : null,
        setItem: (key, value) => this.items.set(key, String(value)),
      };
    }
    addEventListener(type, listener) {
      this.events.push(type);
      return super.addEventListener(type, listener);
    }
  }
  const window = new FakeWindow();
  const sandbox = {
    window,
    console,
    CustomEvent,
    computeEffectiveVolume,
    getVolumeScopeForAppId,
    parseVolumeMode,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    ts.transpile(
      `let masterVolumeRuntime = 1;\n` +
      `let volumeModeRuntime = "override";\n` +
      `let gameVolumeLevelRuntime = 1;\n` +
      `let ambientVolumeLevelRuntime = 1;\n` +
      `let storeVolumeLevelRuntime = 1;\n` +
      `let sharedAudio = null;\n` +
      `let playbackState = { appId: null, status: "stopped", reason: "auto" };\n` +
      `let latestTracksForAutoPlay = {};\n` +
      `let latestGlobalTrackForAutoPlay = null;\n` +
      `let latestStoreTrackForAutoPlay = null;\n` +
      `${declarations}\n` +
      `globalThis.api = {\n` +
      `  readMasterVolumeSetting, persistMasterVolumeSetting,\n` +
      `  readVolumeModeSetting, persistVolumeModeSetting,\n` +
      `  readScopeVolumeLevelSetting, persistScopeVolumeLevelSetting,\n` +
      `  getEffectiveTrackVolume, applyVolumeToActiveTrack,\n` +
      `  applyMasterVolumeToActiveTrack, handleVolumeSettingsChanged,\n` +
      `  setAudio: (audio) => { sharedAudio = audio; },\n` +
      `  setPlayback: (state) => { playbackState = state; },\n` +
      `  setTracks: (tracks, globalTrack, storeTrack) => {\n` +
      `    latestTracksForAutoPlay = tracks;\n` +
      `    latestGlobalTrackForAutoPlay = globalTrack;\n` +
      `    latestStoreTrackForAutoPlay = storeTrack;\n` +
      `  },\n` +
      `  runtime: () => ({ master: masterVolumeRuntime, mode: volumeModeRuntime, game: gameVolumeLevelRuntime, ambient: ambientVolumeLevelRuntime, store: storeVolumeLevelRuntime }),\n` +
      `};\n`,
      { target: ts.ScriptTarget.ES2022 }
    ),
    sandbox
  );
  const api = sandbox.api;

  // Defaults preserve existing behavior and settings.
  assert.equal(api.readMasterVolumeSetting(), 100);
  assert.equal(api.readVolumeModeSetting(), 'override');
  assert.equal(api.readScopeVolumeLevelSetting('game'), 100);
  assert.equal(api.readScopeVolumeLevelSetting('ambient'), 100);
  assert.equal(api.readScopeVolumeLevelSetting('store'), 100);
  assert.equal(api.runtime().mode, 'override');
  assert.equal(api.runtime().game, 1);

  // New prefs persist, clamp, and dispatch themedeck:* events.
  const events = [];
  for (const name of [
    'themedeck:volume-mode-changed',
    'themedeck:game-volume-changed',
    'themedeck:ambient-volume-changed',
    'themedeck:store-volume-changed',
    'themedeck:master-volume-changed',
  ]) {
    window.addEventListener(name, (event) => events.push([name, event.detail]));
  }
  api.persistVolumeModeSetting('multiply');
  api.persistScopeVolumeLevelSetting('game', 80);
  api.persistScopeVolumeLevelSetting('ambient', 0);
  api.persistScopeVolumeLevelSetting('store', 150);
  api.persistMasterVolumeSetting(50);
  assert.equal(window.items.get('themedeck:volumeMode'), 'multiply');
  assert.equal(window.items.get('themedeck:gameVolume'), '80');
  assert.equal(window.items.get('themedeck:ambientVolume'), '0');
  assert.equal(window.items.get('themedeck:storeVolume'), '100');
  assert.equal(window.items.get('themedeck:masterVolume'), '50');
  closeTo(api.runtime().master, 0.5, 'master runtime');
  closeTo(api.runtime().game, 0.8, 'game runtime');
  assert.equal(api.runtime().ambient, 0);
  assert.equal(api.runtime().store, 1);
  assert.ok(events.some(([name, detail]) => name === 'themedeck:volume-mode-changed' && detail === 'multiply'));
  assert.ok(events.some(([name, detail]) => name === 'themedeck:game-volume-changed' && detail === 80));
  assert.ok(events.some(([name, detail]) => name === 'themedeck:ambient-volume-changed' && detail === 0));
  assert.ok(events.some(([name, detail]) => name === 'themedeck:store-volume-changed' && detail === 100));
  assert.ok(events.some(([name, detail]) => name === 'themedeck:master-volume-changed' && detail === 50));

  // Valid stored prefs load back; invalid mode falls back to legacy override.
  assert.equal(api.readVolumeModeSetting(), 'multiply');
  assert.equal(api.readScopeVolumeLevelSetting('game'), 80);
  window.items.set('themedeck:volumeMode', 'bogus');
  assert.equal(api.readVolumeModeSetting(), 'override');

  // Live update for active browser playback: master/scope/mode all apply,
  // playlist changes apply, and unrelated scopes do not touch the active track.
  api.persistVolumeModeSetting('multiply');
  api.persistMasterVolumeSetting(50);
  api.persistScopeVolumeLevelSetting('game', 80);
  api.persistScopeVolumeLevelSetting('ambient', 0);
  api.persistScopeVolumeLevelSetting('store', 25);
  api.setTracks(
    { 42: { volume: 0.75 } },
    { volume: 0.8 },
    { volume: 0.5 }
  );
  const activeAudio = { volume: 1, paused: false, currentTime: 12, src: 'game-track' };
  api.setAudio(activeAudio);
  api.setPlayback({ appId: 42, status: 'playing', reason: 'auto', paused: false });
  api.handleVolumeSettingsChanged();
  closeTo(activeAudio.volume, 0.3, 'multiply live master x scope x playlist');
  assert.equal(activeAudio.currentTime, 12);
  assert.equal(activeAudio.src, 'game-track');
  api.applyVolumeToActiveTrack(42, 0.5);
  closeTo(activeAudio.volume, 0.2, 'playlist volume change uses current mode and scope');
  const beforeUnrelated = activeAudio.volume;
  api.applyVolumeToActiveTrack(99, 0.1);
  assert.equal(activeAudio.volume, beforeUnrelated, 'unrelated app volume change leaves active audio unchanged');

  // Paused ambient is still updated live, including mute=0, without resuming it.
  const pausedAmbient = { volume: 0.8, paused: true, currentTime: 7, src: 'ambient-track' };
  api.setAudio(pausedAmbient);
  api.setPlayback({ appId: -1, status: 'playing', reason: 'auto', paused: true });
  api.handleVolumeSettingsChanged();
  assert.equal(pausedAmbient.volume, 0, 'ambient scope level 0 mutes paused ambient');
  assert.equal(pausedAmbient.paused, true, 'muting must not resume paused ambient');
  assert.equal(pausedAmbient.currentTime, 7);
  assert.equal(pausedAmbient.src, 'ambient-track');
  api.persistScopeVolumeLevelSetting('ambient', 50);
  api.persistVolumeModeSetting('override');
  api.persistMasterVolumeSetting(40);
  api.applyVolumeToActiveTrack(-1, 0.8);
  closeTo(pausedAmbient.volume, 0.2, 'paused ambient updates from master override and ambient level');
  assert.equal(pausedAmbient.paused, true);

  // Store scope level is separate and applies after the base mode.
  const storeAudio = { volume: 1, paused: false, currentTime: 4, src: 'store-track' };
  api.setAudio(storeAudio);
  api.setPlayback({ appId: -2, status: 'playing', reason: 'auto', paused: false });
  api.persistVolumeModeSetting('multiply');
  api.persistMasterVolumeSetting(50);
  api.persistScopeVolumeLevelSetting('store', 25);
  api.applyVolumeToActiveTrack(-2, 0.5);
  closeTo(storeAudio.volume, 0.0625, 'store level x multiply');

  // Playlist priority mode and 100% cap.
  api.persistVolumeModeSetting('track-priority');
  api.persistMasterVolumeSetting(35);
  api.persistScopeVolumeLevelSetting('game', 100);
  api.setAudio(activeAudio);
  api.setPlayback({ appId: 42, status: 'playing', reason: 'auto', paused: false });
  api.applyVolumeToActiveTrack(42, 0.45);
  closeTo(activeAudio.volume, 0.45, 'playlist below 100 overrides master');
  api.applyVolumeToActiveTrack(42, 1);
  closeTo(activeAudio.volume, 0.35, 'playlist 100 uses master');
  api.persistMasterVolumeSetting(100);
  api.persistScopeVolumeLevelSetting('game', 100);
  api.persistVolumeModeSetting('multiply');
  api.applyVolumeToActiveTrack(42, 1);
  closeTo(activeAudio.volume, 1, 'effective volume capped at 100%');

  // Stopped playback is not touched; only active status is updated.
  const stoppedAudio = { volume: 0.7, paused: true, currentTime: 0, src: 'stopped' };
  api.setAudio(stoppedAudio);
  api.setPlayback({ appId: 42, status: 'stopped', reason: 'auto' });
  api.handleVolumeSettingsChanged();
  assert.equal(stoppedAudio.volume, 0.7);

  console.log('Volume modes, scope levels, persistence events, and live browser audio checks passed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
