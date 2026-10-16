import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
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

/** Resolves bundled native assets before passing them to the video player. */
export function usePlayableSources(sources: (number | string)[]): {
  sources: (number | string)[] | undefined;
  failed: boolean;
} {
  const sourceKey = JSON.stringify(sources);
  const platform = Platform.OS;
  const needsResolution = platform !== 'web' && sources.some((source) => typeof source === 'number');
  const [resolution, setResolution] = useState<ResolutionState>({ key: '', failed: false });

  useEffect(() => {
    if (!needsResolution) return;

    let cancelled = false;
    const sourceSnapshot = JSON.parse(sourceKey) as PlayableSource[];
    void resolvePlayableSources(sourceSnapshot, platform, async (moduleId) => {
      const asset = Asset.fromModule(moduleId);
      await asset.downloadAsync();
      return asset;
    }).then((resolvedSources) => {
      if (!cancelled) setResolution({ key: sourceKey, sources: resolvedSources, failed: false });
    }).catch(() => {
      if (!cancelled) setResolution({ key: sourceKey, failed: true });
    });

    return () => {
      cancelled = true;
    };
  }, [needsResolution, platform, sourceKey]);

  if (!needsResolution) return { sources, failed: false };
  if (resolution.key !== sourceKey) return { sources: undefined, failed: false };
  return { sources: resolution.sources, failed: resolution.failed };
}
