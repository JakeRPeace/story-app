import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';
import ts from 'typescript';
import { Disk, boot, json, normalize, record } from './storage-test-harness.mjs';

// Execute the real recorder/route JSX with persistent hooks, controllable native
// promises and timers, and the same real repository/disk used by the kill sweep.
const scripts = new Map();
for (const path of ['components/record/camera-recorder.tsx', 'components/record/recording-budget.ts',
  'components/record/recording-controls.ts', 'components/record/bookshelf-picker-state.ts',
  'components/confirm.ts', 'app/record.tsx']) {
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
    useMemo(factory, deps) {
      const hook = current.slot(() => ({}));
      if (!sameDeps(hook.deps, deps)) { hook.value = factory(); hook.deps = deps; }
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
const shelf = { id: bookshelfId, name: 'Test Bookshelf', childName: 'Test Child A', viewerRole: 'reader' };
const priorPath = 'stories/local-camera-prior.mp4';
const prior = record('camera', 'native', {
  readerId, state: 'draft', durationMs: 7000, media: { kind: 'file', relativePath: priorPath },
});

async function setup({ reuse = false, priorRecord = prior, nativePause = false, freeBytes = 950_000_000, route = false, params = { bookshelfId }, shelves = [shelf] } = {}) {
  const readerShelves = shelves.map(item => ({ ...item, viewerRole: item.viewerRole ?? 'reader' }));
  const disk = new Disk('native', [[manifest, json(reuse ? [priorRecord] : [])],
    ...(reuse ? mediaPaths(priorRecord.media).map(path => [`document/${path}`, 'synthetic-prior-take']) : [])]);
  const world = boot(disk);
  for (const item of readerShelves) if (!world.fixtureRelationships.some(relationship => relationship.personId === readerId && relationship.bookshelfId === item.id)) {
    world.fixtureRelationships.push({ personId: readerId, bookshelfId: item.id, status: 'active' });
  }
  await world.repo.hydrateLocalStories();
  const { react, Renderer } = hooksRuntime();
  const clock = fakeClock();
  const appListeners = new Set(), dialogs = [], dispatches = [], saved = [], captures = [], sizes = new Map();
  const settings = { freeBytes, fileBytes: 1_000_000, freeReads: 0, throwFree: false, throwSize: false };
  const events = [];
  let activeCapture, stops = 0, toggles = 0, routeRenderer, cameraRenderer, preventRemoveCallback, preventRemoveActive = false;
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
  const data = { ...world.core, ...world.repo, useLocalStories: () => ({ ...world.repo.useLocalStories(), repository: { listBookshelves: () => readerShelves } }) };
  data.useAppStories = data.useLocalStories;
  data.submitDraft = async (...args) => ({ storyId: args[0], linkedBookshelfIds: await world.repo.finishDraft(...args) });
  let holdSave;
  data.retryPendingTake = async (...args) => { if (holdSave) await holdSave.promise; return world.repo.retryPendingTake(...args); };
  const hosts = {
    react,
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' },
    'react-native': native,
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) },
    'expo-camera': { CameraView: 'CameraView' },
    'expo-file-system': {
      File: class { constructor(uri) { this.uri = uri; } get size() {
        if (settings.throwSize) throw new Error('Size unavailable');
        return sizes.get(this.uri);
      } },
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
      usePreventRemove: (prevent, callback) => {
        preventRemoveActive = !!prevent;
        preventRemoveCallback = prevent ? callback : undefined;
        return () => { preventRemoveActive = false; preventRemoveCallback = undefined; };
      },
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
    '@/lib/safe-area-content': { addSafeAreaInset: (padding, inset) => padding + Math.max(0, inset) },
    '@/constants/theme': { Palette: {}, SpacingScale: {}, Radii: {}, FontFamily: {} },
    '@/components/player/player-buttons': { PlayerButton: 'PlayerButton', PlayerLinkButton: 'PlayerLinkButton' },
    '@/components/record/draft-review': { DraftReview: 'DraftReview' },
    '@/components/record/bookshelf-picker': { BookshelfPicker: 'BookshelfPicker' },
    '@/components/record/story-selection': { StorySelection: 'StorySelection' },
    '@/components/garden/garden-artwork': { GardenArtwork: 'GardenArtwork' },
    '@/components/themed-text': { ThemedText: 'ThemedText' },
    './permission-gate': { PermissionGate: 'PermissionGate' },
  };
  const context = createContext({
    ...clock,
    __DEV__: false,
    console,
    // record.tsx gates sample clip on process.env; keep auth non-local in this VM.
    process: { env: { EXPO_PUBLIC_AUTH_PROVIDER: 'supabase' } },
  });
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
  hosts['@/components/record/bookshelf-picker-state'] = load('components/record/bookshelf-picker-state.ts');
  const { CameraRecorder } = load('components/record/camera-recorder.tsx');
  hosts['@/components/record/camera-recorder'] = { CameraRecorder: 'CameraRecorder' };
  let cameraKey;
  const mountCamera = props => {
    const cameraProps = route && props.onSaved
      ? { ...props, onSaved: result => { saved.push(normalize(result)); props.onSaved(result); } }
      : props;
    cameraRenderer = new Renderer(CameraRecorder, cameraProps, props.ref ?? { current: null }, tree => {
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
      await button.props.onPress(); await settle();
    },
    async answer(index = 1) { const dialog = dialogs.at(-1); assert.ok(dialog); dialog[2][index].onPress(); await settle(); },
    async start() { await api.press('start-recording'); assert.equal(captures.length, 0); await clock.advance(3000); assert.equal(captures.length, 1); },
    async waitForButton(id) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (byId(cameraRenderer.tree, id)) return;
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      throw new Error(`Timed out waiting for button ${id}; rendered buttons: ${nodes(cameraRenderer.tree).map(node => node.props?.testID).filter(Boolean).join(', ')}; captures=${captures.length}; saved=${saved.length}; events=${events.join(', ')}`);
    },
    async waitForSave() {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (saved.length > 0) return;
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      throw new Error(`Timed out waiting for the recording save to finish; captures=${captures.length}; saved=${saved.length}; stops=${stops}; events=${events.join(', ')}`);
    },
    async waitForCapture(count) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (captures.length >= count) return;
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      throw new Error(`Timed out waiting for ${count} captures; captures=${captures.length}; events=${events.join(', ')}`);
    },
    async waitForDispatch(count) {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (dispatches.length >= count) return;
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      throw new Error(`Timed out waiting for ${count} navigation dispatches; dispatches=${dispatches.length}`);
    },
    async pause() {
      await clock.advance(1000);
      await api.press('pause-recording');
      // Fallback pause saves its segment before exposing Resume. A held save
      // intentionally leaves the test in that intermediate state.
      if (!holdSave) await api.waitForButton('resume-recording');
    },
    async finish() { await api.press('stop-recording'); assert.equal(dialogs.at(-1)[0], 'Finish your Story?'); await api.answer(); await api.waitForSave(); },
    async background() {
      for (const fn of appListeners) fn('background');
      if (holdSave) await settle(); else await api.waitForSave();
    },
    async permissionLost() {
      nodes(cameraRenderer.tree).find(node => node.type === 'PermissionGate').props.onPermissionLost();
      if (holdSave) await settle(); else await api.waitForSave();
    },
    async leave() {
      assert.ok(preventRemoveActive, 'removal prevention is active while capturing');
      assert.ok(preventRemoveCallback, 'usePreventRemove registered a leave callback');
      preventRemoveCallback({
        data: { action: { type: 'GO_BACK' } },
        repeat: () => { dispatches.push({ type: 'GO_BACK' }); },
      });
      await settle();
    },
    holdSave() { let resolve; const promise = new Promise(done => { resolve = done; }); holdSave = { promise }; return () => { holdSave = undefined; resolve(); }; },
    async mountRouteCamera() {
      const node = nodes(routeRenderer.tree).find(node => node.type === 'CameraRecorder'); assert.ok(node, 'route mounts the recorder');
      mountCamera(node.props); await settle();
    },
    kill() { cameraRenderer.kill(); routeRenderer?.kill(); disk.dead = true; },
    async close() { cameraRenderer?.unmount(); routeRenderer?.unmount(); await settle(); },
  };
  if (route) {
    routeRenderer = new Renderer(load('app/record.tsx').default);
    const storySelection = nodes(routeRenderer.tree).find(node => node.type === 'StorySelection');
    if (storySelection) storySelection.props.onContinue({ type: 'personal' });
  }
  else mountCamera({ readerId, bookshelfId, reuseExistingDraft: reuse, onBusyChange() {}, onCaptureActive() {}, onSaved: result => saved.push(normalize(result)) });
  await settle();
  return api;
}


export { setup, manifest, readerId, bookshelfId, shelf, prior, priorPath, mediaPaths, nodes, byId, settle };
