import { Asset } from 'expo-asset';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import {
  resolvePlayableSources,
  type PlayableSource,
} from '@/components/player/resolve-playable-sources';

type ResolutionState = {
  key: string;
  sources?: PlayableSource[];
  failed: boolean;
};

export const PLAYABLE_SOURCE_RESOLUTION_TIMEOUT_MS = 15_000;

/** Resolves bundled native assets before passing them to the video player. */
export function usePlayableSources(sources: (number | string)[]): {
  sources: (number | string)[] | undefined;
  failed: boolean;
  pending: boolean;
  retry(): void;
} {
  const sourceKey = JSON.stringify(sources);
  const platform = Platform.OS;
  const needsResolution = platform !== 'web' && sources.some((source) => typeof source === 'number');
  const [resolution, setResolution] = useState<ResolutionState>({ key: '', failed: false });
  const [retryCount, setRetryCount] = useState(0);

  const retry = useCallback(() => {
    setResolution({ key: '', failed: false });
    setRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    if (!needsResolution) return;

    let active = true;
    const timeout = setTimeout(() => {
      if (!active) return;
      active = false;
      setResolution({ key: sourceKey, failed: true });
    }, PLAYABLE_SOURCE_RESOLUTION_TIMEOUT_MS);
    const sourceSnapshot = JSON.parse(sourceKey) as PlayableSource[];
    void resolvePlayableSources(sourceSnapshot, platform, async (moduleId) => {
      const asset = Asset.fromModule(moduleId);
      await asset.downloadAsync();
      return asset;
    }).then((resolvedSources) => {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      setResolution({ key: sourceKey, sources: resolvedSources, failed: false });
    }).catch(() => {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      setResolution({ key: sourceKey, failed: true });
    });

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [needsResolution, platform, retryCount, sourceKey]);

  if (!needsResolution) return { sources, failed: false, pending: false, retry };
  if (resolution.key !== sourceKey) return { sources: undefined, failed: false, pending: true, retry };
  return { sources: resolution.sources, failed: resolution.failed, pending: !resolution.failed && resolution.sources === undefined, retry };
}
