import { useCallback, useEffect, useRef, useState } from 'react';

type SettledOutcome =
  | { key: string; status: 'loading' }
  | { key: string; status: 'success' }
  | { key: string; status: 'error'; error: string };

type AsyncLoadState<T> = {
  lastData: { key: string; value: T } | null;
  settled: SettledOutcome | null;
};

export type AsyncLoadResult<T> = {
  data: T | undefined;
  loadedKey: string | undefined;
  loading: boolean;
  error: string | undefined;
  failed: boolean;
  reload: () => Promise<void>;
};

/**
 * Cancellation-safe async loader keyed by `key`.
 *
 * Derives pending/error state from the last settled `(key, status)` instead of calling
 * `setState` synchronously inside `useEffect`, and guards against stale responses when
 * `key` changes, `enabled` turns false, `reload()` is called again, or the caller unmounts.
 */
export function useAsyncLoad<T>({
  enabled,
  key,
  load,
  errorMessage,
}: {
  enabled: boolean;
  key: string;
  load: () => Promise<T>;
  errorMessage: string;
}): AsyncLoadResult<T> {
  const [state, setState] = useState<AsyncLoadState<T>>({ lastData: null, settled: null });
  const requestVersion = useRef(0);
  const currentKeyRef = useRef(key);
  const unmountedRef = useRef(false);
  const loadRef = useRef(load);
  const errorMessageRef = useRef(errorMessage);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      requestVersion.current += 1;
    };
  }, []);

  useEffect(() => {
    currentKeyRef.current = key;
    loadRef.current = load;
    errorMessageRef.current = errorMessage;
  }, [key, load, errorMessage]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const version = ++requestVersion.current;

    let request: Promise<T>;
    try {
      request = Promise.resolve(loadRef.current());
    } catch (error) {
      request = Promise.reject(error);
    }
    request
      .then((value) => {
        if (cancelled || version !== requestVersion.current) return;
        setState({ lastData: { key, value }, settled: { key, status: 'success' } });
      })
      .catch(() => {
        if (cancelled || version !== requestVersion.current) return;
        setState((prev) => ({
          lastData: prev.lastData?.key === key ? prev.lastData : null,
          settled: { key, status: 'error', error: errorMessageRef.current },
        }));
      });

    return () => {
      cancelled = true;
      requestVersion.current += 1;
    };
  }, [enabled, key]);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const version = ++requestVersion.current;
    setState((prev) => ({
      lastData: prev.lastData?.key === key ? prev.lastData : null,
      settled: { key, status: 'loading' },
    }));
    try {
      const value = await loadRef.current();
      if (unmountedRef.current || currentKeyRef.current !== key || version !== requestVersion.current) return;
      setState({ lastData: { key, value }, settled: { key, status: 'success' } });
    } catch {
      if (unmountedRef.current || currentKeyRef.current !== key || version !== requestVersion.current) return;
      setState((prev) => ({
        lastData: prev.lastData?.key === key ? prev.lastData : null,
        settled: { key, status: 'error', error: errorMessageRef.current },
      }));
    }
  }, [enabled, key]);

  const settledForKey = state.settled?.key === key ? state.settled : null;
  const hasDataForKey = enabled && state.lastData?.key === key;
  const failed = enabled && settledForKey?.status === 'error';

  return {
    data: hasDataForKey ? state.lastData?.value : undefined,
    loadedKey: hasDataForKey ? key : undefined,
    loading: enabled && (settledForKey === null || settledForKey.status === 'loading'),
    error: failed ? settledForKey.error : undefined,
    failed,
    reload,
  };
}
