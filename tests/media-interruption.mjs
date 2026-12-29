// Exercise external media detection, bounds, accessible-frame traversal, and teardown.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/media-interruption.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { isAudibleMediaElement, collectAccessibleDocuments, observeExternalMedia } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

const media = (overrides = {}) => ({ paused: false, ended: false, muted: false, volume: 1, ...overrides });
assert.equal(isAudibleMediaElement(media()), true);
assert.equal(isAudibleMediaElement(media({ paused: true })), false, 'paused media is ignored');
assert.equal(isAudibleMediaElement(media({ ended: true })), false, 'ended media is ignored');
assert.equal(isAudibleMediaElement(media({ muted: true })), false, 'muted media is ignored');
assert.equal(isAudibleMediaElement(media({ volume: 0 })), false, 'zero volume media is ignored');
assert.equal(isAudibleMediaElement(media({ volume: Number.NaN })), false, 'invalid volume is ignored');
assert.equal(isAudibleMediaElement(null), false);

const makeDoc = (items = [], frames = [], view = {}) => {
  const listeners = new Map();
  return {
    items,
    frames,
    listeners,
    documentElement: {},
    defaultView: view,
    querySelectorAll(selector) {
      if (selector === 'audio, video') return items;
      if (selector === 'iframe, frame') return frames;
      return [];
    },
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) {
      listeners.get(name)?.delete(fn);
    },
    emit(name) {
      for (const fn of [...(listeners.get(name) ?? [])]) fn({ type: name });
    },
  };
};

const main = makeDoc();
const own = media();
const video = media({ paused: true });
main.items.push(own, video);
const changes = [];
let timerFn = null, timerHandle = null, cleared = null, intervalMs = null;
const observers = [];
class FakeObserver {
  constructor(callback) { this.callback = callback; this.targets = []; this.disconnected = 0; observers.push(this); }
  observe(target, options) { this.targets.push([target, options]); }
  disconnect() { this.disconnected += 1; }
}
let roots = [main];
const stop = observeExternalMedia({
  getRootDocuments: () => roots,
  isOwnMedia: item => item === own,
  onChange: audible => changes.push(audible),
  pollIntervalMs: 400,
  MutationObserverCtor: FakeObserver,
  setIntervalFn: (fn, ms) => { timerFn = fn; intervalMs = ms; timerHandle = { fn }; return timerHandle; },
  clearIntervalFn: handle => { cleared = handle; },
});
assert.equal(intervalMs, 400, 'bounded fallback poll is installed');
assert.equal(main.listeners.get('play')?.size, 1, 'capture listener attached to accessible document');
assert.equal(observers.length, 1, 'mutation observer attached');
assert.deepEqual(changes, [], 'own audio and paused media do not interrupt');

// Own audio playing is ignored; muted, zero-volume, paused, and ended media are ignored.
own.paused = false;
main.emit('play');
assert.deepEqual(changes, [], 'ThemeDeck audio is ignored');
video.classList = null;
video.muted = true;
video.paused = false;
main.emit('volumechange');
assert.deepEqual(changes, [], 'muted video is ignored');
video.muted = false;
video.volume = 0;
main.emit('volumechange');
assert.deepEqual(changes, [], 'zero volume video is ignored');
video.volume = 1;
main.emit('play');
assert.deepEqual(changes, [true], 'unmuted audible video interrupts');

// Multiple media: pausing one while another still plays keeps the state active.
const second = media({ paused: false });
main.items.push(second);
video.paused = true;
main.emit('pause');
assert.deepEqual(changes, [true], 'one paused video does not end interruption while another plays');
second.muted = true;
main.emit('volumechange');
assert.deepEqual(changes, [true, false], 'muting the last playing video ends interruption');
second.muted = false;
main.emit('volumechange');
assert.deepEqual(changes, [true, false, true], 'unmuting resumes interruption');

// Poll fallback observes state changes even without media events.
second.paused = true;
timerFn();
assert.deepEqual(changes, [true, false, true, false], 'fallback poll detects silent state change');
second.paused = false;
timerFn();
assert.deepEqual(changes, [true, false, true, false, true]);

// Cross-origin frames fail safely; accessible same-origin frames are traversed.
const crossOrigin = { get contentDocument() { throw new Error('SecurityError'); } };
const sameOrigin = makeDoc();
const sameOriginVideo = media({ paused: false });
sameOrigin.items.push(sameOriginVideo);
main.frames.push(crossOrigin, { contentDocument: sameOrigin });
assert.deepEqual(collectAccessibleDocuments([main]), [main, sameOrigin]);
second.paused = true;
video.paused = true;
sameOriginVideo.paused = true;
main.emit('pause');
assert.deepEqual(changes.at(-1), false);
sameOriginVideo.paused = false;
sameOrigin.emit('play');
assert.deepEqual(changes.at(-1), true, 'media in an accessible child frame is detected');

// Navigation: old document listeners and observers are torn down, new document attaches.
const nextDoc = makeDoc();
roots = [nextDoc];
timerFn();
assert.equal(main.listeners.get('play')?.size ?? 0, 0, 'old document listeners are removed on navigation');
assert.ok(observers[0].disconnected >= 1, 'old document observer is disconnected');
assert.equal(nextDoc.listeners.get('play')?.size, 1, 'new document receives listeners');
assert.equal(observers.at(-1).targets.length, 1, 'new document receives observer');
assert.deepEqual(changes.at(-1), false, 'leaving media document clears audible state');

// Teardown is idempotent and removes all listeners, observers, and timers.
const beforeTeardown = changes.length;
stop();
stop();
assert.equal(cleared, timerHandle, 'fallback timer is cleared');
assert.equal(nextDoc.listeners.get('play')?.size ?? 0, 0, 'new document listeners are removed');
assert.ok(observers.every(observer => observer.disconnected >= 1));
nextDoc.emit('play');
assert.equal(changes.length, beforeTeardown, 'events after teardown are ignored');

// Unavailable document access is safe: getters that throw yield no documents and no crash.
const brokenRoots = observeExternalMedia({
  getRootDocuments: () => { throw new Error('unavailable'); },
  isOwnMedia: () => false,
  onChange: () => assert.fail('no documents should not report playback'),
  pollIntervalMs: 500,
  MutationObserverCtor: FakeObserver,
  setIntervalFn: () => ({}),
  clearIntervalFn: () => {},
});
brokenRoots();
console.log('External media interruption: audible filtering, multiple media, mute/volume changes, cross-origin frames, fallback polling, navigation, and teardown passed');
