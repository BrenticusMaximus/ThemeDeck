// Exercise ThemeDeck's pause/mute state, restoration rules, mode changes, and user pause.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set([
  'parseMediaInterruptionMode',
  'isAmbientOrStoreScope',
  'isThemeDeckOwnMedia',
  'clearExternalMediaInterruptionState',
  'releaseExternalMediaInterruptionForEnding',
  'isInterruptedTrackStillCurrent',
  'handleExternalMediaPlayPromise',
  'restoreExternalMediaInterruption',
  'applyExternalMediaInterruption',
  'handleExternalMediaAudibleChange',
  'startExternalMediaObservation',
  'stopExternalMediaObservation',
  'handleMediaInterruptionModeChanged',
  'toggleCardPlayback',
]);
const functions = tree.statements
  .filter(node => ts.isVariableStatement(node) && names.has(node.declarationList.declarations[0].name.getText(tree)))
  .map(node => node.getText(tree))
  .join('\n');
const state = `
const GLOBAL_AMBIENT_APP_ID=-1, STORE_TRACK_APP_ID=-2;
let sharedAudio=null;
let playbackState={appId:-1,reason:'auto',status:'playing',path:'ambient.m4a',paused:false};
let currentPlayingTrack={appId:-1,path:'ambient.m4a'};
const playlistSelections=new Map();
let playlistItems=[{path:'ambient.m4a'},{path:'other.m4a'}];
const playlistForScope = () => playlistItems;
let userPausedScope=null;
let externalMediaAudible=false;
let externalMediaInterruption=null;
let stopExternalMediaObserver=null;
const collectSteamMediaDocuments=()=>[];
let modeVar='pause';
let observationStarts=0, observationStops=0;
const readMediaInterruptionModeSetting=()=>modeVar;
const getMediaInterruptionModeRuntime=()=>modeVar;
const logClient=()=>{};
const playbackEvents=[];
const scheduleAutoPlaybackFromContext=()=>{};
const notifyPlayback=next=>{playbackState=next;playbackEvents.push(next);};
const toaster={toast:()=>{}};
const getErrorMessage=(error,fallback)=>fallback;
const observeExternalMedia=options=>{observationStarts+=1;return ()=>{observationStops+=1;};};
let sharedFromWindow=undefined;
const window={get __themedeckSharedAudio(){return sharedFromWindow;}};
`;
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(ts.transpileModule(state + functions + `
globalThis.api={
  parse:parseMediaInterruptionMode,
  own:isThemeDeckOwnMedia,
  apply:applyExternalMediaInterruption,
  audible:handleExternalMediaAudibleChange,
  modeChanged:handleMediaInterruptionModeChanged,
  toggle:toggleCardPlayback,
  state:()=>externalMediaInterruption,
  setAudio:a=>{sharedAudio=a;},
  setPlaying:(appId,path)=>{playbackState={appId,path,reason:'auto',status:'playing',paused:false};currentPlayingTrack={appId,path};playlistSelections.set(appId,path);},
  setPlayback:next=>{playbackState=next;},
  setPausedScope:scope=>{userPausedScope=scope;},
  setPlaylistItems:items=>{playlistItems=items;},
  selectPlaylistPath:path=>{playlistSelections.set(playbackState.appId,path);},
  setCurrentPlayingPath:path=>{if(currentPlayingTrack)currentPlayingTrack={...currentPlayingTrack,path};},
  setMode:mode=>{modeVar=mode;},
  setAudible:a=>{externalMediaAudible=a;},
  events:()=>playbackEvents,
  counts:()=>({observationStarts,observationStops}),
  setSharedFromWindow:a=>{sharedFromWindow=a;},
};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, sandbox);
const api = sandbox.api;
const makeAudio = () => ({
  paused: false, ended: false, muted: false, currentTime: 12.5,
  playCalls: 0, pauseCalls: 0,
  play() { this.playCalls += 1; this.paused = false; return Promise.resolve(); },
  pause() { this.pauseCalls += 1; this.paused = true; },
});

assert.equal(api.parse(undefined), 'off', 'off is the default');
assert.equal(api.parse('pause'), 'pause');
assert.equal(api.parse('mute'), 'mute');
assert.equal(api.parse('bogus'), 'off');

const ownAudio = makeAudio();
api.setAudio(ownAudio);
assert.equal(api.own(ownAudio), true, 'shared audio reference is ThemeDeck own audio');
api.setSharedFromWindow(ownAudio);
assert.equal(api.own({ ...ownAudio }), false);
assert.equal(api.own({ getAttribute: name => name === 'data-themedeck-audio' ? 'shared' : null }), true);
api.setSharedFromWindow(null);
const audio = makeAudio();
api.setAudio(audio);
api.setPlaying(-1, 'ambient.m4a');

// Pause mode captures position, pauses, and restores the same track at its position.
api.apply('pause');
assert.equal(api.state()?.mode, 'pause');
assert.equal(audio.paused, true);
assert.equal(audio.pauseCalls, 1);
assert.equal(api.events().at(-1).paused, true);
api.audible(false);
assert.equal(audio.paused, false, 'returning to the same track resumes playback');
assert.equal(audio.playCalls, 1);
assert.equal(audio.currentTime, 12.5, 'playback position is preserved');
assert.equal(api.events().at(-1).paused, false);
assert.equal(api.state(), null);

// Store theme is covered too; a game track is not.
api.setPlaying(-2, 'store.m4a');
api.apply('pause');
assert.equal(api.state()?.appId, -2);
api.audible(false);
api.setPlaying(42, 'game.m4a');
api.apply('pause');
assert.equal(api.state(), null, 'non-ambient/store tracks are not interrupted');
api.setPlaying(-1, 'ambient.m4a');

// Mute mode does not pause playback.
audio.paused = false; audio.pauseCalls = 0; audio.playCalls = 0;
api.apply('mute');
assert.equal(api.state()?.mode, 'mute');
assert.equal(audio.muted, true);
assert.equal(audio.paused, false);
assert.equal(audio.pauseCalls, 0);
api.audible(false);
assert.equal(audio.muted, false);
assert.equal(audio.playCalls, 0);

// Explicit user pause while muted must not be undone when media ends.
audio.muted = false; audio.paused = false; audio.pauseCalls = 0; audio.playCalls = 0;
api.setPausedScope(null);
api.apply('mute');
await api.toggle();
assert.equal(audio.paused, true, 'user pause pauses music');
assert.equal(audio.pauseCalls, 1);
api.audible(false);
assert.equal(audio.muted, false, 'mute is cleaned up');
assert.equal(audio.paused, true, 'user-paused track is not resurrected');
assert.equal(audio.playCalls, 0);
api.setPausedScope(null);
api.setPlaying(-1, 'ambient.m4a');

// Mute interruption -> user pause via card -> explicit user resume must not stay muted.
audio.muted = false; audio.paused = false; audio.pauseCalls = 0; audio.playCalls = 0;
api.setPausedScope(null);
api.apply('mute');
assert.equal(audio.muted, true);
await api.toggle();
assert.equal(audio.paused, true);
assert.equal(audio.pauseCalls, 1);
await api.toggle();
assert.equal(audio.muted, false, 'explicit resume releases ThemeDeck-owned mute');
assert.equal(audio.paused, false);
assert.equal(audio.playCalls, 1);
assert.equal(api.state(), null);
api.audible(false);
assert.equal(audio.playCalls, 1, 'resumed interrupted track is not resumed a second time');
api.setPlaying(-1, 'ambient.m4a');

// Stopped playback is not resurrected.
audio.paused = false; audio.muted = false; audio.playCalls = 0;
api.apply('pause');
api.setPlayback({ appId: null, reason: 'auto', status: 'stopped' });
api.audible(false);
assert.equal(audio.playCalls, 0, 'stopped track stays stopped');
assert.equal(api.state(), null);
api.setPlaying(-1, 'ambient.m4a');

// Changed playlist selection/track is not resurrected.
api.setPlaying(-1, 'ambient.m4a');
audio.paused = false; audio.playCalls = 0;
api.apply('pause');
api.selectPlaylistPath('other.m4a');
api.audible(false);
assert.equal(audio.playCalls, 0, 'changed playlist selection is not resurrected with the old track');
assert.equal(api.state(), null);

// Removed assignment is not resurrected.
api.setPlaying(-1, 'ambient.m4a');
audio.paused = false; audio.playCalls = 0;
api.apply('pause');
api.setPlaylistItems([{ path: 'other.m4a' }]);
api.audible(false);
assert.equal(audio.playCalls, 0, 'changed assignment is not resurrected with the old track');
assert.equal(api.state(), null);
api.setPlaylistItems([{ path: 'ambient.m4a' }, { path: 'other.m4a' }]);

// Current playing track changing while interrupted does not resume the old track.
api.setPlaying(-1, 'ambient.m4a');
audio.paused = false; audio.playCalls = 0;
api.apply('pause');
api.setCurrentPlayingPath('other.m4a');
api.audible(false);
assert.equal(audio.playCalls, 0, 'changed current track is not resurrected');
assert.equal(api.state(), null);
api.setPlaying(-1, 'ambient.m4a');

// User paused before media starts: no interruption is recorded.
audio.paused = true; audio.pauseCalls = 0;
api.setPausedScope(-1);
api.apply('pause');
assert.equal(api.state(), null, 'already user-paused music is not captured');
api.setPausedScope(null);
api.setPlaying(-1, 'ambient.m4a');

// Mode changes while interrupted: pause -> mute resumes muted, off restores and cleans up.
audio.paused = false; audio.muted = false; audio.playCalls = 0; audio.pauseCalls = 0;
api.apply('pause');
assert.equal(api.state()?.mode, 'pause');
api.setAudible(true);
api.setMode('mute');
api.modeChanged();
assert.equal(api.state()?.mode, 'mute');
assert.equal(audio.muted, true);
assert.equal(audio.paused, false, 'pause -> mute resumes playback muted');
assert.equal(audio.playCalls, 1);
api.setMode('off');
api.modeChanged();
assert.equal(api.state(), null);
assert.equal(audio.muted, false);
assert.equal(api.counts().observationStops, 1, 'disabling observation cleans up');
assert.ok(api.counts().observationStarts >= 1);
api.setAudible(false);

// Early returns in playTrack must not clear or unmute an active interruption.
{
  const earlySource = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
  const earlyTree = ts.createSourceFile('index.tsx', earlySource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const earlyNames = new Set(['isAmbientOrStoreScope', 'clearExternalMediaInterruptionState', 'releaseExternalMediaInterruptionForEnding', 'playTrack']);
  const earlyFunctions = earlyTree.statements
    .filter(node => ts.isVariableStatement(node) && earlyNames.has(node.declarationList.declarations[0].name.getText(earlyTree)))
    .map(node => node.getText(earlyTree))
    .join('\n');
  const earlyState = `
const GLOBAL_AMBIENT_APP_ID=-1, STORE_TRACK_APP_ID=-2, USE_BACKEND_PLAYBACK=false;
let sharedAudio=null;
let playbackState={appId:-1,reason:'auto',status:'playing',path:'ambient.m4a',paused:false};
let currentPlayingTrack={appId:-1,path:'ambient.m4a'};
const playlistSelections=new Map();
let userPausedScope=null;
let externalMediaAudible=false;
let externalMediaInterruption={mode:'mute',appId:-1,path:'ambient.m4a',seconds:0};
const failedAutoPlaybackPaths=new Set(['blocked.m4a']);
let systemSuspending=false;
let stopPlaybackToken=0, stopPlaybackFadeInterval=null;
let playInvocationCounter=0, playInFlightSignature=null;
const window={setTimeout:()=>0};
const logClient=()=>{};
const notifyPlayback=next=>{playbackState=next;};
const selectedPlaylistTrack=track=>track;
const refreshDesktopModeState=async()=>false;
const shouldBlockRunningPlayback=()=>false;
const getPlaySignature=()=> 'sig';
const ensureAudio=()=>({paused:true,muted:true,ended:false,currentTime:0});
const resolveAudioUrl=async()=> 'url';
const seekAudioToOffset=async()=>true;
const playlistForScope=()=>[{path:'ambient.m4a'}];
const getEffectiveTrackVolume=()=>1;
const clearGlobalAmbientResumeSnapshot=()=>{};
const audio={paused:false,ended:false,muted:true,currentTime:0};
sharedAudio=audio;
`;
  const earlySandbox = {};
  vm.createContext(earlySandbox);
  vm.runInContext(ts.transpileModule(earlyState + earlyFunctions + `
globalThis.api={
  run:playTrack,
  state:()=>externalMediaInterruption,
  muted:()=>audio.muted,
  failPath:path=>failedAutoPlaybackPaths.add(path),
  suspend:value=>{systemSuspending=value;},
};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, earlySandbox);
  const early = earlySandbox.api;
  await early.run({ appId: 42, path: 'blocked.m4a', filename: 'blocked.m4a', volume: 1, startOffset: 0, loop: false }, 'auto');
  assert.equal(early.state()?.mode, 'mute', 'failed-auto-play early return keeps the active interruption');
  assert.equal(early.muted(), true, 'failed-auto-play early return keeps ThemeDeck mute ownership');
  early.failPath('other.m4a');
  early.suspend(true);
  await early.run({ appId: 42, path: 'other.m4a', filename: 'other.m4a', volume: 1, startOffset: 0, loop: false }, 'manual');
  assert.equal(early.state()?.mode, 'mute', 'suspend early return keeps the active interruption');
  assert.equal(early.muted(), true, 'suspend early return keeps ThemeDeck mute ownership');
}

// Source wiring guards: ambient/store autoplay cannot restart while external media is audible,
// stop clears interruption state, and the coordinator registers/removes the mode listener.
const playStart = source.slice(source.indexOf('const playTrack = async'), source.indexOf('const playTrack = async') + 500);
assert.ok(playStart.includes('isAmbientOrStoreScope(track.appId) && externalMediaAudible'));
assert.ok(source.includes('isAmbientOrStoreScope(nextTrack.appId) && externalMediaAudible'));
const stopStart = source.slice(source.indexOf('const stopPlayback = (fade'), source.indexOf('const stopPlayback = (fade') + 180);
assert.ok(stopStart.includes('releaseExternalMediaInterruptionForEnding()'));
assert.ok(source.includes('window.addEventListener(\n    MEDIA_INTERRUPTION_MODE_EVENT,\n    handleMediaInterruptionModeChanged'));
assert.ok(source.includes('window.removeEventListener(\n    MEDIA_INTERRUPTION_MODE_EVENT,\n    handleMediaInterruptionModeChanged'));
console.log('Media interruption integration: default off, pause position restore, store/global scope, mute mode, explicit user pause, stopped/changed/user-paused protection, mode changes, and cleanup passed');
