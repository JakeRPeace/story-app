import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import ts from 'typescript';

const settle = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createHookHarness(hookFn) {
  const states = [];
  const refs = [];
  const effects = [];
  let stateIndex = 0;
  let refIndex = 0;
  let effectIndex = 0;
  let stateUpdates = 0;

  const depsChanged = (prev, next) =>
    !prev || !next || prev.length !== next.length || next.some((value, index) => !Object.is(value, prev[index]));

  const react = {
    useState(initial) {
      const i = stateIndex++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      const setState = (update) => {
        stateUpdates += 1;
        states[i] = typeof update === 'function' ? update(states[i]) : update;
      };
      return [states[i], setState];
    },
    useRef(initial) {
      const i = refIndex++;
      if (!(i in refs)) refs[i] = { current: initial };
      return refs[i];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(effect, deps) {
      const i = effectIndex++;
      const prev = effects[i];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[i] = { effect, deps, cleanup: prev?.cleanup, pending: true };
      }
    },
  };

  let latest;
  return {
    react,
    get stateUpdates() {
      return stateUpdates;
    },
    render(props) {
      stateIndex = 0;
      refIndex = 0;
      effectIndex = 0;
      latest = hookFn(props);
      for (const entry of effects) {
        if (!entry?.pending) continue;
        entry.pending = false;
        entry.cleanup?.();
        entry.cleanup = entry.effect() ?? undefined;
      }
      return latest;
    },
    read(props) {
      stateIndex = 0;
      refIndex = 0;
      effectIndex = 0;
      latest = hookFn(props);
      return latest;
    },
    unmount() {
      for (const entry of effects) {
        entry?.cleanup?.();
        if (entry) entry.cleanup = undefined;
      }
    },
  };
}

// 1. Test useAsyncLoad lifecycle, INV-20 failure recovery, key-switch cancellation, and unmount safety.
{
  const hookSource = await readFile(new URL('../src/hooks/use-async-load.ts', import.meta.url), 'utf8');
  const previousLoad = Module._load;
  let currentReact;
  const reactProxy = new Proxy({}, {
    get(_target, prop) {
      return (...args) => currentReact[prop](...args);
    },
  });
  Module._load = function (request, parent, isMain) {
    if (request === 'react') return reactProxy;
    return previousLoad.call(this, request, parent, isMain);
  };
  let useAsyncLoad;
  try {
    const mod = new Module('use-async-load-unit');
    mod._compile(
      ts.transpileModule(hookSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
      'use-async-load-unit',
    );
    useAsyncLoad = mod.exports.useAsyncLoad;
  } finally {
    Module._load = previousLoad;
  }

  // Disabled state never calls load and is not stuck loading.
  {
    let calls = 0;
    const harness = createHookHarness((props) => useAsyncLoad(props));
    currentReact = harness.react;
    const result = harness.render({
      enabled: false,
      key: 'shelf-a',
      load: async () => { calls++; return ['row-a']; },
      errorMessage: 'Load failed.',
    });
    await settle();
    assert.equal(calls, 0);
    assert.equal(result.loading, false);
    assert.equal(result.failed, false);
    assert.equal(result.data, undefined);
    assert.equal(result.loadedKey, undefined);
  }

  // INV-20 regression: a failed load clears loading so retry is enabled, then retry recovers.
  {
    let attempt = 0;
    const harness = createHookHarness((props) => useAsyncLoad(props));
    currentReact = harness.react;
    const props = {
      enabled: true,
      key: 'shelf-a',
      load: async () => {
        attempt++;
        if (attempt === 1) throw new Error('synthetic failure');
        return ['reader-a'];
      },
      errorMessage: 'Check your connection, then try again. No access was changed.',
    };
    const initial = harness.render(props);
    assert.equal(initial.loading, true);
    assert.equal(initial.failed, false);
    await settle();

    const failed = harness.render(props);
    assert.equal(failed.loading, false, 'failed load must clear loading so Try Again is enabled');
    assert.equal(failed.failed, true);
    assert.equal(failed.error, props.errorMessage);
    assert.equal(failed.data, undefined);

    const retryPromise = failed.reload();
    const retrying = harness.read(props);
    assert.equal(retrying.loading, true);
    assert.equal(retrying.failed, false);
    assert.equal(retrying.error, undefined);

    await retryPromise;
    const recovered = harness.render(props);
    assert.equal(recovered.loading, false);
    assert.equal(recovered.failed, false);
    assert.equal(recovered.error, undefined);
    assert.deepEqual(recovered.data, ['reader-a']);
    assert.equal(recovered.loadedKey, 'shelf-a');
  }

  // Stale response from an earlier key cannot overwrite a newer key, and overlapping reloads keep only the latest.
  {
    const shelfA = deferred();
    const shelfB = deferred();
    const reload1 = deferred();
    const reload2 = deferred();
    let shelfBCalls = 0;
    const harness = createHookHarness((props) => useAsyncLoad(props));
    currentReact = harness.react;

    const propsA = {
      enabled: true,
      key: 'shelf-a',
      load: () => shelfA.promise,
      errorMessage: 'Failed.',
    };
    const propsB = {
      enabled: true,
      key: 'shelf-b',
      load: () => {
        shelfBCalls++;
        if (shelfBCalls === 1) return shelfB.promise;
        if (shelfBCalls === 2) return reload1.promise;
        return reload2.promise;
      },
      errorMessage: 'Failed.',
    };

    harness.render(propsA);
    const switched = harness.render(propsB);
    assert.equal(switched.loading, true);
    assert.equal(switched.data, undefined);

    shelfA.resolve(['stale-a']);
    await settle();
    const afterStaleA = harness.render(propsB);
    assert.equal(afterStaleA.loading, true, 'late response for shelf-a must be ignored');
    assert.equal(afterStaleA.data, undefined);

    shelfB.resolve(['fresh-b']);
    await settle();
    const afterB = harness.render(propsB);
    assert.equal(afterB.loading, false);
    assert.deepEqual(afterB.data, ['fresh-b']);
    assert.equal(afterB.loadedKey, 'shelf-b');

    const p1 = afterB.reload();
    const p2 = harness.read(propsB).reload();
    reload2.resolve(['latest-b']);
    await p2;
    reload1.resolve(['older-reload-b']);
    await p1;
    const afterOverlapping = harness.render(propsB);
    assert.deepEqual(afterOverlapping.data, ['latest-b'], 'older reload must not overwrite newer reload');
  }

  // Unmounting while a request is in flight discards the late response cleanly.
  {
    const pending = deferred();
    const harness = createHookHarness((props) => useAsyncLoad(props));
    currentReact = harness.react;
    harness.render({
      enabled: true,
      key: 'owner-1',
      load: () => pending.promise,
      errorMessage: 'Failed.',
    });
    const updatesBeforeUnmount = harness.stateUpdates;
    harness.unmount();
    pending.resolve(['too-late']);
    await settle();
    assert.equal(harness.stateUpdates, updatesBeforeUnmount, 'unmounted hook ignores late responses');
  }
}

// 2. Test optional-dev-login helper respects __DEV__/local-auth gate without loading
// dev-login-panel in hosted production.
{
  const helperSource = await readFile(new URL('../src/components/dev/optional-dev-login.ts', import.meta.url), 'utf8');
  const previousLoad = Module._load;
  const previousDev = globalThis.__DEV__;
  const previousAuthProvider = process.env.EXPO_PUBLIC_AUTH_PROVIDER;
  let panelLoads = 0;
  Module._load = function (request, parent, isMain) {
    if (request === './dev-login-panel') {
      panelLoads += 1;
      return { DevLoginPanel: 'StubDevLoginPanel' };
    }
    return previousLoad.call(this, request, parent, isMain);
  };
  try {
    globalThis.__DEV__ = false;
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'supabase';
    const prodMod = new Module('optional-dev-login-prod');
    prodMod._compile(
      ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
      'optional-dev-login-prod',
    );
    assert.equal(prodMod.exports.DevLoginPanel, null);
    assert.equal(panelLoads, 0, 'hosted production must not require dev-login-panel');

    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'local';
    const localMod = new Module('optional-dev-login-local');
    localMod._compile(
      ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
      'optional-dev-login-local',
    );
    assert.equal(localMod.exports.DevLoginPanel, 'StubDevLoginPanel');
    assert.equal(panelLoads, 1, 'local auth export must require dev-login-panel');

    globalThis.__DEV__ = true;
    process.env.EXPO_PUBLIC_AUTH_PROVIDER = 'supabase';
    const devMod = new Module('optional-dev-login-dev');
    devMod._compile(
      ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
      'optional-dev-login-dev',
    );
    assert.equal(devMod.exports.DevLoginPanel, 'StubDevLoginPanel');
    assert.equal(panelLoads, 2);
  } finally {
    globalThis.__DEV__ = previousDev;
    if (previousAuthProvider === undefined) delete process.env.EXPO_PUBLIC_AUTH_PROVIDER;
    else process.env.EXPO_PUBLIC_AUTH_PROVIDER = previousAuthProvider;
    Module._load = previousLoad;
  }
}

// 3. Reproducible proof: ESLint rule catches pre-fix suppression patterns and names the shared helpers.
{
  const appDir = fileURLToPath(new URL('..', import.meta.url));
  const eslint = new ESLint({ cwd: appDir });

  const preFixDevLoginSnippet = `
const DevLoginPanel = __DEV__
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ? (require('@/components/dev/dev-login-panel') as typeof import('@/components/dev/dev-login-panel')).DevLoginPanel
  : null;
export { DevLoginPanel };
`;
  const [devLoginResult] = await eslint.lintText(preFixDevLoginSnippet, {
    filePath: `${appDir}src/components/bookshelf/__proof-dev-login.tsx`,
  });
  const devLoginMsg = devLoginResult.messages.find((m) => m.ruleId === 'family-story/no-guarded-rule-suppressions');
  assert.ok(devLoginMsg, 'ESLint must reject @typescript-eslint/no-require-imports suppression in src/');
  assert.match(devLoginMsg.message, /@\/components\/dev\/optional-dev-login/);

  const preFixEffectSnippet = `
import { useEffect } from 'react';
export function Proof({ load }: { load: () => Promise<void> }) {
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  return null;
}
`;
  const [effectResult] = await eslint.lintText(preFixEffectSnippet, {
    filePath: `${appDir}src/app/bookshelf/[id]/__proof-readers.tsx`,
  });
  const effectMsg = effectResult.messages.find((m) => m.ruleId === 'family-story/no-guarded-rule-suppressions');
  assert.ok(effectMsg, 'ESLint must reject react-hooks/set-state-in-effect suppression in src/');
  assert.match(effectMsg.message, /@\/hooks\/use-async-load/);

  const cleanSnippet = `
import { DevLoginPanel } from '@/components/dev/optional-dev-login';
import { useAsyncLoad } from '@/hooks/use-async-load';
export function CleanProof() {
  const loaded = useAsyncLoad({ enabled: true, key: 'k', load: async () => 1, errorMessage: 'err' });
  return DevLoginPanel ? loaded.data : null;
}
`;
  const [cleanResult] = await eslint.lintText(cleanSnippet, {
    filePath: `${appDir}src/components/bookshelf/__proof-clean.tsx`,
  });
  assert.equal(cleanResult.errorCount, 0, `expected clean snippet to pass lint, got: ${JSON.stringify(cleanResult.messages)}`);
  assert.equal(cleanResult.warningCount, 0);
}

console.log('useAsyncLoad, optional-dev-login, and lint suppression guard checks passed.');
