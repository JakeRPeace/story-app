export type PlayableSource = number | string;

export type PlayableAsset = {
  localUri: string | null;
  uri: string;
};

export type PlayableAssetLoader = (moduleId: number) => Promise<PlayableAsset>;

/** Resolve bundled asset module IDs to local file URIs on native platforms. */
export async function resolvePlayableSources(
  sources: PlayableSource[],
  platform: string,
  loadAsset: PlayableAssetLoader,
): Promise<PlayableSource[]> {
  if (platform === 'web') return sources;

  return Promise.all(sources.map(async (source) => {
    if (typeof source === 'string') return source;
    const asset = await loadAsset(source);
    return asset.localUri ?? asset.uri;
  }));
}
