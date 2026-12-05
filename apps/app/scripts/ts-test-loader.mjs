import { readFileSync, statSync } from 'node:fs';
import Module from 'node:module';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** Absolute path to `apps/app`. */
export const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));
/** Absolute path to `apps/app/src` (target of the `@/*` path alias). */
export const SRC_ROOT = join(APP_ROOT, 'src');

/** Pass as a stub value to bypass `DEFAULT_STUBS` and load the real module instead. */
export const USE_REAL_MODULE = Symbol('USE_REAL_MODULE');

const TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.json'];

/**
 * @typedef {Object} TsTestLoaderOptions
 * @property {Record<string, unknown>} [stubs] Module specifier overrides (exact specifier or canonical `@/...` alias).
 * @property {boolean} [defaultStubs=true] Whether to apply `DEFAULT_STUBS` for React Native / Expo / common UI modules.
 * @property {boolean} [dev] Value for `globalThis.__DEV__` while compiling modules; defaults to `false` when unset.
 */

/**
 * @typedef {Object} TsTestLoader
 * @property {<T = Record<string, any>>(specifier: string | URL, overrideStubs?: Record<string, unknown>) => T} load
 * @property {Map<string, Module>} cache
 */

const themeNumber = new Proxy({}, { get: () => 8 });
const themeColor = new Proxy({}, { get: () => '#f8f4e9' });
const themeFont = new Proxy({}, { get: () => 'font' });

export const DEFAULT_JSX_RUNTIME = {
  jsx: (type, props, key) => (key === undefined ? { type, props } : { type, props, key }),
  jsxs: (type, props, key) => (key === undefined ? { type, props } : { type, props, key }),
  Fragment: 'Fragment',
};

/**
 * Default stubs shared across Node-run TypeScript/TSX tests so screens and layouts
 * do not break one-by-one when a shared UI primitive or native package is imported.
 * @type {Record<string, unknown>}
 */
export const DEFAULT_STUBS = {
  react: {
    useCallback: (fn) => fn,
    useEffect() {},
    useMemo: (factory) => factory(),
    useRef: (value) => ({ current: value }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  },
  'react/jsx-runtime': DEFAULT_JSX_RUNTIME,
  'react-native': {
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    BackHandler: { addEventListener: () => ({ remove() {} }) },
    Platform: { OS: 'web', select: (spec) => spec.web ?? spec.default },
    Pressable: 'Pressable',
    RefreshControl: 'RefreshControl',
    ScrollView: 'ScrollView',
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TextInput: 'TextInput',
    View: 'View',
  },
  'react-native-safe-area-context': {
    SafeAreaView: 'SafeAreaView',
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  },
  'expo-router': {
    DefaultTheme: {},
    Link: 'Link',
    Stack: { Screen: 'Screen' },
    ThemeProvider: 'ThemeProvider',
    router: { back() {}, push() {}, replace() {} },
    useFocusEffect() {},
    useLocalSearchParams: () => ({}),
    usePathname: () => '/',
  },
  '@react-native-async-storage/async-storage': {},
  '@/components/navigation/header-back-button': { HeaderBackButton: 'HeaderBackButton' },
  '@/components/themed-text': { ThemedText: 'ThemedText' },
  '@/components/themed-view': { ThemedView: 'ThemedView' },
  '@/constants/theme': {
    BookshelfMaxWidth: 600,
    FontFamily: themeFont,
    MaxContentWidth: 800,
    Palette: themeColor,
    Radii: themeNumber,
    Shadows: {},
    SpacingScale: themeNumber,
  },
  '@/lib/haptics': { hapticLightImpact() {}, hapticSuccess() {} },
  '@/lib/safe-area-content': { addSafeAreaInset: (value) => value },
};

/** @param {string} candidate */
function isFile(candidate) {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/**
 * Compute the canonical `@/...` alias for a file under `apps/app/src`, or `undefined`.
 * @param {string} absPath
 * @returns {string | undefined}
 */
function toSrcAlias(absPath) {
  const rel = relative(SRC_ROOT, absPath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return undefined;
  const posixRel = rel.split(sep).join('/');
  const withoutIndex = posixRel.replace(/\/index\.(?:ts|tsx|mts|cts)$/, '');
  if (withoutIndex !== posixRel) return `@/${withoutIndex}`;
  return `@/${posixRel.replace(/\.(?:ts|tsx|mts|cts)$/, '')}`;
}

/**
 * Resolve an `@/...`, relative, `src/...`, absolute, or `URL` specifier to a TS/TSX/JSON file path.
 * @param {string | URL} specifier
 * @param {string} [fromFile]
 * @returns {string | undefined}
 */
export function resolveTsSpecifier(specifier, fromFile) {
  const raw = specifier instanceof URL ? fileURLToPath(specifier) : specifier;
  let base;
  if (raw.startsWith('@/')) {
    base = join(SRC_ROOT, raw.slice(2));
  } else if (raw.startsWith('./') || raw.startsWith('../')) {
    base = resolve(fromFile ? dirname(fromFile) : APP_ROOT, raw);
  } else if (isAbsolute(raw)) {
    base = raw;
  } else if (raw.startsWith('src/')) {
    base = join(APP_ROOT, raw);
  } else {
    return undefined;
  }

  if (isFile(base)) return base;
  for (const ext of RESOLVE_EXTENSIONS) {
    const withExt = `${base}${ext}`;
    if (isFile(withExt)) return withExt;
  }
  for (const ext of RESOLVE_EXTENSIONS) {
    const indexPath = join(base, `index${ext}`);
    if (isFile(indexPath)) return indexPath;
  }
  return undefined;
}

/**
 * Create a reusable loader with a shared module cache and stub map so multiple
 * loaded TypeScript modules share singleton state (e.g. fixture arrays).
 * @param {TsTestLoaderOptions} [options]
 * @returns {TsTestLoader}
 */
export function createTsTestLoader(options = {}) {
  const baseStubs = options.stubs ?? {};
  const useDefaultStubs = options.defaultStubs ?? true;
  const cache = new Map();

  /**
   * @param {string} filePath
   * @param {Record<string, unknown>} activeStubs
   */
  function compileTsFile(filePath, activeStubs) {
    const existing = cache.get(filePath);
    if (existing) return existing.exports;

    const source = readFileSync(filePath, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      fileName: filePath,
      compilerOptions: {
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    });

    const mod = new Module(filePath);
    mod.filename = filePath;
    mod.paths = Module._nodeModulePaths(dirname(filePath));
    // Register before _compile so circular imports see the in-progress exports object.
    cache.set(filePath, mod);
    try {
      mod._compile(outputText, filePath);
      mod.loaded = true;
      return mod.exports;
    } catch (error) {
      cache.delete(filePath);
      throw error;
    }
  }

  /**
   * @template [T=Record<string, any>]
   * @param {string | URL} specifier
   * @param {Record<string, unknown>} [overrideStubs]
   * @returns {T}
   */
  function load(specifier, overrideStubs) {
    const entryPath = resolveTsSpecifier(specifier);
    if (!entryPath) {
      throw new Error(`ts-test-loader: cannot resolve TypeScript module "${String(specifier)}"`);
    }

    const activeStubs = overrideStubs ? { ...baseStubs, ...overrideStubs } : baseStubs;
    const previousLoad = Module._load;
    const hadDev = Object.hasOwn(globalThis, '__DEV__');
    const previousDev = globalThis.__DEV__;
    if (options.dev !== undefined) globalThis.__DEV__ = options.dev;
    else if (!hadDev) globalThis.__DEV__ = false;

    Module._load = function (request, parent, isMain) {
      if (Object.hasOwn(activeStubs, request)) {
        if (activeStubs[request] !== USE_REAL_MODULE) return activeStubs[request];
      }

      const parentInNodeModules =
        typeof parent?.filename === 'string' &&
        parent.filename.split(sep).includes('node_modules');
      const resolvedPath = parentInNodeModules
        ? undefined
        : resolveTsSpecifier(request, parent?.filename);
      const alias = resolvedPath ? toSrcAlias(resolvedPath) : undefined;

      if (alias && Object.hasOwn(activeStubs, alias)) {
        if (activeStubs[alias] !== USE_REAL_MODULE) return activeStubs[alias];
      }

      const explicitlyReal =
        (Object.hasOwn(activeStubs, request) && activeStubs[request] === USE_REAL_MODULE) ||
        (alias !== undefined &&
          Object.hasOwn(activeStubs, alias) &&
          activeStubs[alias] === USE_REAL_MODULE);

      if (useDefaultStubs && !explicitlyReal) {
        if (Object.hasOwn(DEFAULT_STUBS, request)) return DEFAULT_STUBS[request];
        if (alias && Object.hasOwn(DEFAULT_STUBS, alias)) return DEFAULT_STUBS[alias];
      }

      if (request.endsWith('.css')) return {};

      if (resolvedPath && TS_EXTENSIONS.has(extname(resolvedPath))) {
        return compileTsFile(resolvedPath, activeStubs);
      }

      return previousLoad.call(this, request, parent, isMain);
    };

    try {
      return compileTsFile(entryPath, activeStubs);
    } finally {
      Module._load = previousLoad;
      if (hadDev) globalThis.__DEV__ = previousDev;
      else delete globalThis.__DEV__;
    }
  }

  return { load, cache };
}

/**
 * Load a single `.ts`/`.tsx` module with `@/` alias resolution and default stubs.
 * @template [T=Record<string, any>]
 * @param {string | URL} specifier
 * @param {TsTestLoaderOptions} [options]
 * @returns {T}
 */
export function loadTsModule(specifier, options) {
  return createTsTestLoader(options).load(specifier);
}
