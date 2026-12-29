// Loop points: validation, duration/seek decisions, watcher timing, and playlist wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../src/index.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set([
  'LOOP_POINT_PRECISION',
  'MAX_LOOP_POINT_SECONDS',
  'LOOP_POINT_TICK_MS',
  'normalizeLoopPoints',
  'finiteAudioDuration',
  'resolveLoopPointWindow',
  'getLoopPointDecision',
  'formatLoopPointSeconds',
  'updatePlaylistTrackLoopPoints',
  'getActivePlaylistTrack',
  'shouldUseNativeAudioLoop',
  'stopLoopPointWatcher',
  'applyLoopPointSeek',
  'resumeAudioPlayback',
  'restoreNativeLoopForActiveTrack',
  'loopPointTick',
  'handleLoopPointEnded',
  'startLoopPointWatcher',
]);
const declarations = tree.statements
  .filter(node => ts.isVariableStatement(node) && names.has(node.declarationList.declarations[0].name.getText(tree)))
  .map(node => node.getText(tree));
assert.equal(declarations.length, names.size, 'All loop point helpers were extracted');
const declarationText = declarations.join('\n');

const timers = new Map();
let nextTimer = 0;
let sharedAudio = null;
let playbackState = { appId: 42, reason: 'auto', status: 'playing' };
let currentPlayingTrack = null;
let playlistOverride = [];
let loopPointWatcher = null;
let loopPointWatcherInterval = null;
const window = {
  setInterval: (fn, ms) => {
    const id = ++nextTimer;
    timers.set(id, { fn, ms });
    return id;
  },
  clearInterval: id => timers.delete(id),
  clearAllTimers: () => timers.clear(),
  timerCount: () => timers.size,
  runAllTimers: count => {
    for (let i = 0; i < count; i += 1) {
      for (const timer of [...timers.values()]) timer.fn();
    }
  },
};
const playlistForScope = () => playlistOverride;
const sandbox = { window, console };
vm.createContext(sandbox);
vm.runInContext(
  ts.transpile(
    `let sharedAudio = null;
     let playbackState = { appId: 42, reason: 'auto', status: 'playing' };
     let currentPlayingTrack = null;
     let playlistOverride = [];
     let loopPointWatcher = null;
     let loopPointWatcherInterval = null;
     const playlistForScope = () => playlistOverride;
     ${declarationText}
     globalThis.harness = {
       normalizeLoopPoints,
       resolveLoopPointWindow,
       getLoopPointDecision,
       formatLoopPointSeconds,
       updatePlaylistTrackLoopPoints,
       finiteAudioDuration,
       shouldUseNativeAudioLoop,
       stopLoopPointWatcher,
       loopPointTick,
       handleLoopPointEnded,
       startLoopPointWatcher,
       attach(audio, track, options = {}) {
         sharedAudio = audio;
         currentPlayingTrack = track;
         playbackState = { appId: options.appId ?? track?.appId ?? 42, reason: 'auto', status: options.status ?? 'playing' };
         playlistOverride = options.playlist ?? (track ? [track] : []);
       },
       detach() {
         stopLoopPointWatcher();
         sharedAudio = null;
         currentPlayingTrack = null;
         playlistOverride = [];
       },
       setCurrentTrack(track) { currentPlayingTrack = track; },
       setPlayback(next) { playbackState = next; },
       setPlaylist(list) { playlistOverride = list; },
       setWatcherLoop(value) { if (loopPointWatcher) loopPointWatcher.loop = value; },
       getWatcher() { return loopPointWatcher; },
       getIntervalCount() { return window.timerCount(); },
       runIntervals(count = 1) { window.runAllTimers(count); },
       reset() {
         stopLoopPointWatcher();
         window.clearAllTimers();
       },
     };`,
    { target: ts.ScriptTarget.ES2022 }
  ),
  sandbox
);
const h = sandbox.harness;

const makeAudio = (duration = 10) => {
  const audio = { duration, paused: false, ended: false, loop: true, playCalls: 0, throwSeek: false, _time: 0 };
  Object.defineProperty(audio, 'currentTime', {
    get() { return this._time; },
    set(value) {
      if (this.throwSeek) throw new Error('seek failed');
      this._time = value;
    },
  });
  audio.play = () => {
    audio.playCalls += 1;
    audio.paused = false;
    return Promise.resolve();
  };
  return audio;
};
const track = (overrides = {}) => ({
  appId: 42, path: '/music/a.mp3', filename: 'a.mp3', volume: 1,
  startOffset: 0, loop: true, ...overrides,
});

// Validation and .25 s precision.
assert.deepEqual({ ...h.normalizeLoopPoints(1.125, 2.375) }, { loopStart: 1.25, loopEnd: 2.5 });
assert.deepEqual({ ...h.normalizeLoopPoints(0, 3) }, { loopStart: 0, loopEnd: 3 });
assert.deepEqual({ ...h.normalizeLoopPoints(0.1, 0.2) }, { loopStart: 0, loopEnd: 0.25 });
assert.deepEqual({ ...h.normalizeLoopPoints(86399.75, 86400) }, { loopStart: 86399.75, loopEnd: 86400 });
for (const [start, end] of [
  [-0.25, 2], [0, -2], [-1e308, 2], [2, 2], [3, 2], [0.1, 0.1],
  [0.2, 0.3], [1.0, 1.1], [1e308, 1e307], [0, 1e308],
  [0, 86400.25], [86400, 86401],
  [NaN, 2], [0, Infinity], [0, -Infinity], [undefined, 2], [1, null], ['1', 2],
]) {
  assert.equal(h.normalizeLoopPoints(start, end), null, `Invalid points ${start}..${end}`);
}
assert.equal(h.formatLoopPointSeconds(1.25), '1.25s');
assert.equal(h.formatLoopPointSeconds(2), '2s');

// Duration clamping and safe invalid intervals.
assert.deepEqual({ ...h.resolveLoopPointWindow(1, 20, 10) }, { loopStart: 1, loopEnd: 10 });
assert.deepEqual({ ...h.resolveLoopPointWindow(1, 20, null) }, { loopStart: 1, loopEnd: 20 });
assert.deepEqual({ ...h.resolveLoopPointWindow(1, 20, NaN) }, { loopStart: 1, loopEnd: 20 });
assert.equal(h.resolveLoopPointWindow(10, 20, 10), null, 'Start at duration is invalid');
assert.equal(h.resolveLoopPointWindow(11, 20, 10), null, 'Start past duration is invalid');
assert.deepEqual({ ...h.resolveLoopPointWindow(9.75, 20, 10) }, { loopStart: 9.75, loopEnd: 10 });
assert.equal(h.resolveLoopPointWindow(5, 2, 10), null, 'Inverted interval is invalid');
assert.equal(h.finiteAudioDuration(0), null);
assert.equal(h.finiteAudioDuration(Infinity), null);
assert.equal(h.finiteAudioDuration(12.5), 12.5);

// Decision boundaries.
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, false, 2, 10, false) }, { action: 'disable', reason: 'loop_disabled' });
assert.deepEqual({ ...h.getLoopPointDecision(undefined, undefined, true, 2, 10, false) }, { action: 'disable', reason: 'no_loop_points' });
assert.deepEqual({ ...h.getLoopPointDecision(10, 20, true, 2, 10, false) }, { action: 'disable', reason: 'invalid_interval' });
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, true, 2.999, 10, false) }, { action: 'wait' });
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, true, 3, 10, false) }, { action: 'seek', start: 1 });
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, true, 4, 10, false) }, { action: 'seek', start: 1 });
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, true, NaN, 10, false) }, { action: 'wait' });
assert.deepEqual({ ...h.getLoopPointDecision(1, 20, true, 10, 10, false) }, { action: 'seek', start: 1 });
assert.deepEqual({ ...h.getLoopPointDecision(1, 3, true, 2, 10, true) }, { action: 'seek', start: 1 });

// Playlist helper updates only the target entry and preserves other fields.
const rootTrack = track({ loopStart: 1, loopEnd: 4, volume: 0.4, additionalTracks: [
  track({ path: '/music/b.mp3', filename: 'b.mp3', loopStart: 2, loopEnd: 6 }),
  track({ path: '/music/c.mp3', filename: 'c.mp3' }),
] });
const updatedRoot = h.updatePlaylistTrackLoopPoints(rootTrack, '/music/a.mp3', 0.5, 3.25);
assert.deepEqual([updatedRoot.loopStart, updatedRoot.loopEnd], [0.5, 3.25]);
assert.equal(updatedRoot.volume, 0.4);
assert.deepEqual([updatedRoot.additionalTracks[0].loopStart, updatedRoot.additionalTracks[0].loopEnd], [2, 6]);
const updatedSecond = h.updatePlaylistTrackLoopPoints(rootTrack, '/music/b.mp3', 4, 8);
assert.equal(updatedSecond.path, rootTrack.path);
assert.deepEqual([updatedSecond.additionalTracks[0].loopStart, updatedSecond.additionalTracks[0].loopEnd], [4, 8]);
assert.deepEqual([updatedSecond.additionalTracks[1].path, updatedSecond.additionalTracks[1].loopStart], ['/music/c.mp3', undefined]);
const cleared = h.updatePlaylistTrackLoopPoints(rootTrack, '/music/b.mp3', null, null);
assert.ok(!('loopStart' in cleared.additionalTracks[0]) && !('loopEnd' in cleared.additionalTracks[0]));
assert.equal(h.updatePlaylistTrackLoopPoints(rootTrack, '/music/a.mp3', 3, 1), rootTrack, 'Invalid update is ignored');

// Watcher timing: intro plays until end, then seeks to start repeatedly.
h.reset();
const audio = makeAudio(10);
const introTrack = track({ loopStart: 1, loopEnd: 3 });
h.attach(audio, introTrack);
h.startLoopPointWatcher(introTrack);
assert.ok(h.getWatcher(), 'Watcher starts for valid loop points');
assert.equal(audio.loop, false, 'Native full-track loop is disabled while interval loops');
assert.equal(h.getIntervalCount(), 1);
audio.currentTime = 2.5;
h.loopPointTick();
assert.equal(audio.currentTime, 2.5, 'Intro before loop end is not seeked');
audio.currentTime = 3;
h.loopPointTick();
assert.equal(audio.currentTime, 1, 'Boundary seeks back to loop start');
audio.currentTime = 3.2;
h.runIntervals();
assert.equal(audio.currentTime, 1, 'Repeated interval loops again');
audio.paused = true;
audio.currentTime = 3.5;
h.loopPointTick();
assert.equal(audio.currentTime, 3.5, 'Paused playback is not seeked');
audio.paused = false;

// Ended event keeps looping instead of advancing playlist.
audio.currentTime = 10;
audio.ended = true;
audio.paused = true;
assert.equal(h.handleLoopPointEnded(), true);
assert.equal(audio.currentTime, 1);
assert.equal(audio.playCalls, 1, 'Ended loop resumes playback');
audio.ended = false;

// Loop disabled: no watcher and no loop; ended allows playlist advance.
h.reset();
const disabledAudio = makeAudio(10);
const disabledTrack = track({ loop: false, loopStart: 1, loopEnd: 3 });
h.attach(disabledAudio, disabledTrack);
h.startLoopPointWatcher(disabledTrack);
assert.equal(h.getWatcher(), null);
assert.equal(disabledAudio.loop, false);
assert.equal(h.handleLoopPointEnded(), false, 'Loop disabled lets the playlist proceed');

// Missing points: existing native loop behavior is preserved.
h.reset();
const nativeAudio = makeAudio(10);
const plainTrack = track();
h.attach(nativeAudio, plainTrack);
h.startLoopPointWatcher(plainTrack);
assert.equal(h.getWatcher(), null);
assert.equal(nativeAudio.loop, true, 'Single track without points keeps native loop');

// Duration becomes known after start and clamps a too-long loop end.
h.reset();
const lateAudio = makeAudio(NaN);
const longTrack = track({ loopStart: 1, loopEnd: 20 });
h.attach(lateAudio, longTrack);
h.startLoopPointWatcher(longTrack);
assert.ok(h.getWatcher());
lateAudio.duration = 10;
lateAudio.currentTime = 10;
h.loopPointTick();
assert.equal(lateAudio.currentTime, 1, 'Loop end clamps to metadata duration');
assert.ok(h.getWatcher());

// Duration shorter than loop start invalidates points and restores fallback safely.
h.reset();
const tinyAudio = makeAudio(10);
const invalidTrack = track({ loopStart: 11, loopEnd: 20 });
h.attach(tinyAudio, invalidTrack);
h.startLoopPointWatcher(invalidTrack);
assert.equal(h.getWatcher(), null);
assert.equal(tinyAudio.loop, true, 'Usable duration makes points invalid, so native loop fallback applies');

// Metadata can also invalidate a watcher that started before duration was known.
h.reset();
const shrinkAudio = makeAudio(NaN);
h.attach(shrinkAudio, invalidTrack);
h.startLoopPointWatcher(invalidTrack);
assert.ok(h.getWatcher());
shrinkAudio.duration = 10;
shrinkAudio.currentTime = 2;
h.loopPointTick();
assert.equal(h.getWatcher(), null, 'Invalid interval after metadata stops watcher');
assert.equal(shrinkAudio.loop, true, 'Fallback restores single-track native loop');

// Seek failure falls back rather than leaving silent/stuck behavior.
h.reset();
const failingAudio = makeAudio(10);
h.attach(failingAudio, introTrack);
h.startLoopPointWatcher(introTrack);
failingAudio.currentTime = 3;
failingAudio.throwSeek = true;
h.loopPointTick();
assert.equal(h.getWatcher(), null, 'Failed seek clears watcher');
assert.equal(h.getIntervalCount(), 0);
assert.equal(failingAudio.loop, true, 'Single-track seek failure restores native loop');

// The same failure in a multi-track playlist restores advancing behavior.
h.reset();
const failureListAudio = makeAudio(10);
h.attach(failureListAudio, introTrack, { playlist: [introTrack, track({ path: '/music/b.mp3', filename: 'b.mp3' })] });
h.startLoopPointWatcher(introTrack);
failureListAudio.currentTime = 3;
failureListAudio.throwSeek = true;
h.loopPointTick();
assert.equal(h.getWatcher(), null);
assert.equal(failureListAudio.loop, false, 'Multi-track seek failure leaves advancing loop off');
assert.equal(h.handleLoopPointEnded(), false, 'Multi-track failure lets ended advance playlist');

// Deleted or replaced track stops watcher without seeking the wrong media.
h.reset();
const deletedAudio = makeAudio(10);
h.attach(deletedAudio, introTrack);
h.startLoopPointWatcher(introTrack);
h.setCurrentTrack(track({ path: '/music/other.mp3' }));
deletedAudio.currentTime = 3.5;
h.loopPointTick();
assert.equal(h.getWatcher(), null, 'Changed current track stops old watcher');
assert.equal(deletedAudio.currentTime, 3.5);
assert.equal(h.getIntervalCount(), 0);

h.reset();
const mismatchAudio = makeAudio(10);
h.attach(mismatchAudio, introTrack);
h.startLoopPointWatcher(introTrack);
h.setPlayback({ appId: 99, reason: 'auto', status: 'playing' });
mismatchAudio.currentTime = 3.5;
h.loopPointTick();
assert.equal(h.getWatcher(), null, 'Scope/app change stops old watcher');
assert.equal(mismatchAudio.currentTime, 3.5);

// Multi-track playlists: explicit loop holds the current song; loop off advances.
h.reset();
const listAudio = makeAudio(10);
const listTrack = track({ loopStart: 1, loopEnd: 3 });
const other = track({ path: '/music/b.mp3', filename: 'b.mp3' });
h.attach(listAudio, listTrack, { playlist: [listTrack, other] });
h.startLoopPointWatcher(listTrack);
assert.ok(h.getWatcher());
listAudio.currentTime = 3;
h.loopPointTick();
assert.equal(listAudio.currentTime, 1, 'Multi-track loop does not advance at interval end');
assert.equal(h.handleLoopPointEnded(), true, 'Ended is consumed by explicit loop');
h.setWatcherLoop(false);
assert.equal(h.handleLoopPointEnded(), false, 'Loop off lets ended advance playlist');
assert.equal(h.getWatcher(), null);

// Source wiring for persistence, UI, and backend limitation documentation.
assert.match(source, /const updateLoopPoints = callable<[\s\S]*?"set_loop_points"\s*\)/);
assert.match(source, /const handleTrackLoopPointsChange = async/);
assert.match(source, /label="Loop section"/);
assert.match(source, /label="Loop start"/);
assert.match(source, /label="Loop end"/);
assert.match(source, /step=\{0\.25\}/);
assert.match(source, /onLoopPointsChange=\{handleTrackLoopPointsChange\}/);
assert.match(source, /PlaylistLoopPointsEditor/);
assert.match(source, /backend_loop_points_unsupported/);
assert.match(source, /audio\.loop = shouldUseNativeAudioLoop\(track\.appId, track, audio\.duration\)/);

console.log('Loop points: validation, precision, duration clamp, seek boundaries, timing, loop-off, deleted/mismatched tracks, playlist behavior, and wiring passed');
