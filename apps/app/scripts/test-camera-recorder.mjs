import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';
import { Disk, boot, json, normalize, record } from './storage-test-harness.mjs';

// Execute the real recorder/route JSX with persistent hooks, controllable native
// promises and timers, and the same real repository/disk used by the kill sweep.
const scripts = new Map();
for (const path of ['components/record/camera-recorder.tsx', 'components/record/recording-budget.ts',
  'components/record/recording-controls.ts', 'components/confirm.ts', 'app/record.tsx']) {
  const source = await readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');
  scripts.set(path, new Script(`(function(require, exports) { ${ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText}\n})`, { filename: path }));
}
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object'
  ? [tree, ...nodes(tree.props?.children)] : [];
const byId = (tree, id) => nodes(tree).find(node => node.props?.testID === id);
const mediaPaths = media => media?.kind === 'file' ? [media.relativePath] : Array.from(media?.relativePaths ?? []);
const settle = () => new Promise(resolve => setImmediate(resolve));
const sameDeps = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

function hooksRuntime() {
  let current;
  const react = {
    forwardRef: component => component,
    useState(initial) {
      const renderer = current;
      const hook = renderer.slot(() => ({ value: typeof initial === 'function' ? initial() : initial }));
      return [hook.value, next => {
        const value = typeof next === 'function' ? next(hook.value) : next;
        if (!Object.is(value, hook.value)) { hook.value = value; renderer.schedule(); }
      }];
    },
    useRef: value => current.slot(() => ({ current: value })),
    useCallback(callback, deps) {
      const hook = current.slot(() => ({}));
      if (!sameDeps(hook.deps, deps)) { hook.value = callback; hook.deps = deps; }
      return hook.value;
    },
    useEffect(effect, deps) {
      const hook = current.slot(() => ({}));
      if (!sameDeps(hook.deps, deps)) {
        hook.deps = deps;
        current.effects.push(() => { hook.cleanup?.(); hook.cleanup = effect(); });
      }
    },
    useImperativeHandle(ref, create, deps) { react.useEffect(() => { ref.current = create(); }, deps); },
  };
  class Renderer {
    constructor(component, props = {}, ref = { current: null }, attach = () => {}) {
      Object.assign(this, { component, props, ref, attach, hooks: [], active: true });
      this.render();
    }
    slot(create) {
      const index = this.cursor++;
      return this.hooks[index] ??= create();
    }
    render() {
      if (!this.active) return;
      this.queued = false; this.cursor = 0; this.effects = [];
      current = this;
      this.tree = this.component(this.props, this.ref);
      current = undefined;
      this.attach(this.tree);
      for (const effect of this.effects) effect();
    }
    schedule() {
      if (!this.active || this.queued) return;
      this.queued = true;
      queueMicrotask(() => this.render());
    }
    unmount() { this.active = false; for (const hook of this.hooks) hook.cleanup?.(); }
    kill() { this.active = false; } // A process kill runs no effect cleanups.
  }
  return { react, Renderer };
}

function fakeClock() {
  let now = Date.now(), sequence = 0;
  const timers = new Map();
  const set = (callback, delay, interval = 0) => {
    const id = ++sequence;
    timers.set(id, { at: now + delay, callback, interval });
    return id;
  };
  return {
    Date: class extends Date { static now() { return now; } },
    setTimeout: (fn, delay) => set(fn, delay), clearTimeout: id => timers.delete(id),
    setInterval: (fn, delay) => set(fn, delay, delay), clearInterval: id => timers.delete(id),
    async advance(ms) {
      const until = now + ms;
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at;
        if (timer.interval) timer.at += timer.interval; else timers.delete(id);
        timer.callback();
        await settle();
      }
      now = until;
      await settle();
    },
  };
}

const manifest = 'document/stories/manifest.json';
const readerId = 'reader-camera', bookshelfId = 'bookshelf-test';
const shelf = { id: bookshelfId, name: 'Test Bookshelf', childName: 'Test Child A' };
const priorPath = 'stories/local-camera-prior.mp4';
const prior = record('camera', 'native', {
  readerId, state: 'draft', durationMs: 7000, media: { kind: 'file', relativePath: priorPath },
});

async function setup({ reuse = false, nativePause = false, freeBytes = 950_000_000, route = false, params = { bookshelfId }, shelves = [shelf] } = {}) {
  const disk = new Disk('native', [[manifest, json(reuse ? [prior] : [])], ...(reuse ? [[`document/${priorPath}`, 'synthetic-prior-take']] : [])]);
  const world = boot(disk);
  await world.repo.hydrateLocalStories();
  const { react, Renderer } = hooksRuntime();
  const clock = fakeClock();
  const appListeners = new Set(), dialogs = [], dispatches = [], saved = [], captures = [], sizes = new Map();
  const settings = { freeBytes, fileBytes: 1_000_000, freeReads: 0, throwFree: false };
  const events = [];
  let activeCapture, stops = 0, toggles = 0, routeRenderer, cameraRenderer, beforeRemove;
  const camera = {
    getSupportedFeatures: () => ({ toggleRecordingAsyncAvailable: nativePause }),
    recordAsync(options) {
      assert.equal(activeCapture, undefined, 'only one native recording at a time');
      events.push('record'); captures.push(normalize(options));
      return new Promise(resolve => {
        const timeout = clock.setTimeout(() => camera.complete(), options.maxDuration * 1000);
        activeCapture = { resolve, timeout };
      });
    },
    complete() {
      assert.ok(activeCapture, 'native capture is active');
      const { resolve, timeout } = activeCapture;
      activeCapture = undefined;
      clock.clearTimeout(timeout);
      const uri = `cache/Camera/capture-${captures.length}.mp4`;
      disk.op('capture', uri, () => disk.data.set(uri, `synthetic-camera-segment-${captures.length}`));
      sizes.set(uri, settings.fileBytes);
      resolve({ uri });
    },
    stopRecording() { stops++; if (activeCapture) camera.complete(); },
    async toggleRecordingAsync() { toggles++; },
  };
  const native = {
    AppState: { addEventListener: (_, fn) => { appListeners.add(fn); return { remove: () => appListeners.delete(fn) }; } },
    Alert: { alert: (...args) => dialogs.push(args) },
    StyleSheet: { create: value => value }, Platform: { OS: 'ios' }, Keyboard: { dismiss() {} },
    View: 'View', ScrollView: 'ScrollView', KeyboardAvoidingView: 'KeyboardAvoidingView',
  };
  const data = { ...world.core, ...world.repo, useLocalStories: () => ({ ...world.repo.useLocalStories(), repository: { listBookshelves: () => shelves } }) };
  let holdSave;
  data.retryPendingTake = async (...args) => { if (holdSave) await holdSave.promise; return world.repo.retryPendingTake(...args); };
  const hosts = {
    react,
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' },
    'react-native': native,
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-camera': { CameraView: 'CameraView' },
    'expo-file-system': {
      File: class { constructor(uri) { this.uri = uri; } get size() { return sizes.get(this.uri); } },
      Paths: { get availableDiskSpace() { settings.freeReads++; if (settings.throwFree) throw new Error('Storage unavailable'); return settings.freeBytes; } },
    },
    'expo-screen-orientation': {
      Orientation: { PORTRAIT_UP: 1, PORTRAIT_DOWN: 2, LANDSCAPE_LEFT: 3, LANDSCAPE_RIGHT: 4 },
      OrientationLock: { PORTRAIT_UP: 1 }, getOrientationAsync: async () => 1,
      lockAsync: async () => events.push('lock'), unlockAsync: async () => events.push('unlock'),
      addOrientationChangeListener: () => ({ remove() {} }),
    },
    'expo-router': {
      router: { replace() {} }, useLocalSearchParams: () => params,
      useNavigation: () => navigation,
    },
    'expo-router/react-navigation': { useHeaderHeight: () => 92 },
    '@/auth/auth-provider': { useAuth: () => ({ session: { identity: { id: readerId } } }) },
    '@/auth/story-viewer': { resolveStoryViewer: () => ({ id: readerId, role: 'reader' }) },
    '@/data/story-repository': {
      resolveRecordingBookshelf: (bookshelves, requested) => requested
        ? bookshelves.some(item => item.id === requested) ? { kind: 'selected', bookshelf: bookshelves.find(item => item.id === requested) } : { kind: 'unavailable' }
        : bookshelves.length === 1 ? { kind: 'selected', bookshelf: bookshelves[0] } : { kind: 'pick', bookshelves },
    },
    '@/data': data,
    '@/lib/haptics': { hapticSuccess() {}, hapticLightImpact() {} },
    '@/constants/theme': { Palette: {}, SpacingScale: {}, Radii: {}, FontFamily: {} },
    '@/components/player/player-buttons': { PlayerButton: 'PlayerButton', PlayerLinkButton: 'PlayerLinkButton' },
    '@/components/record/draft-review': { DraftReview: 'DraftReview' },
    '@/components/themed-text': { ThemedText: 'ThemedText' },
    './permission-gate': { PermissionGate: 'PermissionGate' },
  };
  const navigation = { addListener: (_, fn) => { beforeRemove = fn; return () => { beforeRemove = undefined; }; }, dispatch: action => dispatches.push(action) };
  const context = createContext({ ...clock, __DEV__: false, console });
  const load = path => {
    const exports = {};
    scripts.get(path).runInContext(context)(name => {
      assert.ok(hosts[name], `Unexpected camera dependency: ${name}`);
      return hosts[name];
    }, exports);
    return exports;
  };
  hosts['./recording-budget'] = load('components/record/recording-budget.ts');
  hosts['./recording-controls'] = load('components/record/recording-controls.ts');
  hosts['@/components/confirm'] = load('components/confirm.ts');
  const { CameraRecorder } = load('components/record/camera-recorder.tsx');
  hosts['@/components/record/camera-recorder'] = { CameraRecorder: 'CameraRecorder' };
  let cameraKey;
  const mountCamera = props => {
    cameraRenderer = new Renderer(CameraRecorder, props, props.ref ?? { current: null }, tree => {
      const preview = nodes(tree).find(node => node.type === 'CameraView');
      preview.props.ref.current = camera;
      if (preview.key !== cameraKey) {
        cameraKey = preview.key;
        queueMicrotask(() => { if (cameraRenderer?.active) preview.props.onCameraReady(); });
      }
    });
  };
  const api = {
    disk, world, clock, settings, captures, saved, dialogs, dispatches, events,
    get tree() { return cameraRenderer?.tree; }, get routeTree() { return routeRenderer?.tree; },
    get stops() { return stops; }, get toggles() { return toggles; },
    get draft() { return world.repo.getActiveDraft(readerId, bookshelfId); },
    get bytes() { return mediaPaths(this.draft?.media).map(path => disk.data.get(`document/${path}`)); },
    async press(id, isRoute = false) {
      const button = byId(isRoute ? routeRenderer.tree : cameraRenderer.tree, id);
      assert.ok(button, `Missing button ${id}`); assert.ok(!button.props.disabled, `${id} is enabled`);
      button.props.onPress(); await settle();
    },
    async answer(index = 1) { const dialog = dialogs.at(-1); assert.ok(dialog); dialog[2][index].onPress(); await settle(); },
    async start() { await api.press('start-recording'); assert.equal(captures.length, 0); await clock.advance(3000); assert.equal(captures.length, 1); },
    async pause() { await clock.advance(1000); await api.press('pause-recording'); },
    async finish() { await api.press('stop-recording'); assert.equal(dialogs.at(-1)[0], 'Finish your Story?'); await api.answer(); },
    background() { for (const fn of appListeners) fn('background'); return settle(); },
    permissionLost() { nodes(cameraRenderer.tree).find(node => node.type === 'PermissionGate').props.onPermissionLost(); return settle(); },
    async leave() { let prevented = false; beforeRemove({ preventDefault: () => { prevented = true; }, data: { action: 'GO_BACK' } }); await settle(); assert.ok(prevented); },
    holdSave() { let resolve; const promise = new Promise(done => { resolve = done; }); holdSave = { promise }; return () => { holdSave = undefined; resolve(); }; },
    async mountRouteCamera() {
      const node = nodes(routeRenderer.tree).find(node => node.type === 'CameraRecorder'); assert.ok(node, 'route mounts the recorder');
      mountCamera(node.props); await settle();
    },
    kill() { cameraRenderer.kill(); routeRenderer?.kill(); disk.dead = true; },
    async close() { cameraRenderer?.unmount(); routeRenderer?.unmount(); await settle(); },
  };
  if (route) routeRenderer = new Renderer(load('app/record.tsx').default);
  else mountCamera({ readerId, bookshelfId, reuseExistingDraft: reuse, onBusyChange() {}, onCaptureActive() {}, onSaved: result => saved.push(normalize(result)) });
  await settle();
  return api;
}

// A storage-limited first render must reach the native call, even though the
// async start handler still belongs to the initial 30-minute UI render.
const initial = await setup({ freeBytes: 200_000_000 + 2 * 83_556_000 });
await initial.start();
assert.equal(initial.captures[0].maxDuration, 120);
assert.equal(initial.captures[0].maxFileSize, 2 * 83_556_000);
assert.equal(initial.captures[0].codec, 'avc1');
await initial.finish(); await initial.close();

const limited = await setup({ freeBytes: 200_000_000 + 2 * 83_556_000 });
await limited.start();
limited.settings.fileBytes = 1.5 * 83_556_000;
await limited.pause();
assert.equal(limited.captures.length, 1, 'fallback pause waits for Resume');
const firstPath = mediaPaths(limited.draft.media)[0];
await limited.press('resume-recording');
assert.equal(limited.captures[1].maxFileSize, 0.5 * 83_556_000, 'saved bytes reduce the next segment cap');
assert.equal(limited.captures[1].maxDuration, 30, 'byte budget also caps duration');
await limited.finish();
assert.equal(limited.draft.media.kind, 'segments');
assert.equal(limited.draft.media.relativePaths[0], firstPath);
assert.equal(limited.draft.durationMs, 1001);
assert.deepEqual(limited.bytes, ['synthetic-camera-segment-1', 'synthetic-camera-segment-2']);
await limited.close();

const switched = await setup();
await switched.start(); await switched.clock.advance(2000); await switched.press('switch-camera');
assert.equal(switched.captures.length, 2, 'camera switch saves then resumes a new segment');
assert.equal(nodes(switched.tree).find(node => node.type === 'CameraView').props.facing, 'back');
await switched.clock.advance(1000); await switched.finish();
assert.equal(switched.draft.durationMs, 3000);
assert.equal(switched.draft.media.relativePaths.length, 2);
await switched.close();

for (const freeBytes of [199_999_999, undefined, Number.NaN, 'throw', 200_000_000 + 83_556_000 / 4]) {
  const session = await setup(); await session.start(); await session.pause();
  if (freeBytes === 'throw') session.settings.throwFree = true; else session.settings.freeBytes = freeBytes;
  await session.press('resume-recording');
  if (typeof freeBytes === 'number' && freeBytes > 200_000_000) {
    assert.equal(session.captures[1].maxDuration, 15, 'fresh free space caps the resumed duration');
    assert.equal(session.captures[1].maxFileSize, 83_556_000 / 4);
    await session.finish();
  } else {
    assert.equal(session.captures.length, 1, 'no native capture below the reserve or with unknown free space');
    assert.deepEqual(session.saved, [{ interrupted: true }]);
    assert.deepEqual(session.bytes, ['synthetic-camera-segment-1'], 'saved segment survives low storage');
  }
  assert.ok(session.settings.freeReads >= 3, 'free space is queried between segments');
  await session.close();
}

for (const nativePause of [false, true]) for (const event of ['background', 'permissionLost']) {
  const session = await setup({ nativePause }); await session.start(); await session.pause();
  await session[event]();
  assert.deepEqual(session.saved, [{ interrupted: true }], `${event} while ${nativePause ? 'natively' : 'segment'} paused finishes safely`);
  assert.equal(session.captures.length, 1);
  assert.equal(session.draft.durationMs, 1000, 'pause time never becomes recorded duration');
  assert.deepEqual(session.bytes, ['synthetic-camera-segment-1']);
  await session.close();
}

// Interruption during a fallback save must not install a waiter after the
// lifecycle event has already tried to wake it.
for (const event of ['background', 'permissionLost']) {
  const session = await setup(); await session.start();
  const release = session.holdSave(); await session.pause();
  await session[event](); release(); await settle();
  assert.deepEqual(session.saved, [{ interrupted: true }], `${event} during save does not hang`);
  await session.close();
}

for (const reuse of [false, true]) for (const leaveDuring of ['paused', 'recording', 'saving']) {
  const session = await setup({ route: true, reuse });
  if (reuse) { await session.press('record-again', true); await session.answer(); }
  await session.mountRouteCamera(); await session.start();
  await session.pause();
  if (reuse) {
    assert.deepEqual(normalize(session.draft.previousMedia), prior.media, 'replaceExistingMedia preserves the prior take');
    assert.equal(session.draft.previousDurationMs, 7000);
    assert.equal(session.draft.durationMs, 1000, 'first replacement segment resets duration');
    await session.press('resume-recording'); await session.pause();
    assert.equal(session.draft.media.relativePaths.length, 2, 'later segments append to the replacement');
    assert.deepEqual(normalize(session.draft.previousMedia), prior.media);
  }
  let releaseSave;
  if (leaveDuring !== 'paused') {
    await session.press('resume-recording');
    await session.clock.advance(1000);
    if (leaveDuring === 'saving') { releaseSave = session.holdSave(); await session.press('pause-recording'); }
  }
  await session.leave(); assert.equal(session.dialogs.at(-1)[0], "You're still recording");
  await session.answer(0); assert.equal(session.dispatches.length, 0, 'Keep Recording cancels leaving');
  await session.leave(); await session.answer(); assert.equal(session.dialogs.at(-1)[0], 'Discard this Story?');
  await session.answer(0); assert.equal(session.dispatches.length, 0, 'Cancel discard retains saved footage');
  const discardedPaths = mediaPaths(session.draft.media);
  await session.leave(); await session.answer(); await session.answer();
  if (releaseSave) {
    assert.equal(session.dispatches.length, 0, 'leave waits for the pending segment save before discarding');
    releaseSave(); await settle();
  }
  assert.deepEqual(session.dispatches, ['GO_BACK'], 'navigation waits for durable discard');
  assert.ok(discardedPaths.every(path => !session.disk.data.has(`document/${path}`)), 'discard removes saved attempt segments');
  if (reuse) {
    assert.deepEqual(normalize(session.draft.media), prior.media);
    assert.equal(session.draft.durationMs, 7000);
    assert.equal(session.disk.data.get(`document/${priorPath}`), 'synthetic-prior-take');
  } else assert.equal(session.draft, undefined, 'normal leave discards all saved footage after both confirmations');
  const remainingVideos = [...session.disk.data.keys()].filter(path => /\.mp4$/.test(path));
  assert.deepEqual(remainingVideos, reuse ? [`document/${priorPath}`] : [], 'the final in-flight segment is also discarded');
  await session.close();
}

for (const reuse of [false, true]) {
  const session = await setup({ reuse }); await session.start(); await session.pause();
  const draftId = session.draft.id, paths = mediaPaths(session.draft.media);
  session.kill(); session.disk.resume();
  const restarted = boot(session.disk); await restarted.repo.hydrateLocalStories();
  const recovered = restarted.repo.getActiveDraft(readerId, bookshelfId);
  assert.equal(recovered.id, draftId, 'process kill between segment saves retains the draft');
  assert.deepEqual(mediaPaths(normalize(recovered.media)), paths);
  assert.equal(recovered.durationMs, 1000);
  if (reuse) assert.deepEqual(normalize(recovered.previousMedia), prior.media);
  assert.ok(paths.every(path => session.disk.data.has(`document/${path}`)));
  session.disk.assertBackupsNoteFree('camera process kill');
}

// Exercise route normalization through the screen, including picker rules.
for (const [param, picker, selected] of [
  [[bookshelfId, 'ignored'], false, bookshelfId], [['  ' + bookshelfId + '  '], false, bookshelfId],
  [[], true], [['  '], true], [42, true], [undefined, true], [['missing', bookshelfId], false],
]) {
  const session = await setup({ route: true, params: { bookshelfId: param }, shelves: [shelf, { id: 'bookshelf-second', name: 'Second Test Bookshelf' }] });
  assert.equal(!!byId(session.routeTree, 'bookshelf-picker'), picker);
  const cameraNode = nodes(session.routeTree).find(node => node.type === 'CameraRecorder');
  assert.equal(cameraNode?.props.bookshelfId, selected);
  if (picker) {
    await session.press('choose-bookshelf-bookshelf-second', true);
    assert.equal(nodes(session.routeTree).find(node => node.type === 'CameraRecorder').props.bookshelfId, 'bookshelf-second');
  }
  await session.close();
}
const single = await setup({ route: true, params: { bookshelfId: [] } });
assert.equal(nodes(single.routeTree).find(node => node.type === 'CameraRecorder').props.bookshelfId, bookshelfId, 'invalid param skips picker for one shelf');
await single.close();

console.info('Mocked camera: native limits, segment budgets, pause/switch, lifecycle, leave/discard, replacement, process restart and route params passed.');
