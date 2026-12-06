import { useEffect, useState } from 'react';

import { FamilyAvatarMark } from '@/components/parent-setup/family-avatar-choice';
import { signedChildPhotoUrl } from '@/data/child-photo-storage';
import type { FamilyAvatarKey } from '@/domain/family-setup';

/** Shows a short-lived child photo when one exists, otherwise the preset avatar or initials. */
export function ChildAvatar({
  photoPath,
  avatarKey,
  fallbackLabel,
  size = 42,
}: {
  photoPath?: string;
  avatarKey?: FamilyAvatarKey;
  fallbackLabel: string;
  size?: number;
}) {
  const [loaded, setLoaded] = useState<{ path: string; url?: string } | null>(null);
  const imageUrl = photoPath && loaded?.path === photoPath ? loaded.url : undefined;

  useEffect(() => {
    if (!photoPath) return undefined;
    let cancelled = false;
    void signedChildPhotoUrl(photoPath).then((url) => {
      if (!cancelled) setLoaded({ path: photoPath, url });
    });
    return () => {
      cancelled = true;
    };
  }, [photoPath]);

  return (
    <FamilyAvatarMark
      avatarKey={avatarKey}
      fallbackLabel={fallbackLabel}
      size={size}
      imageUrl={imageUrl}
    />
  );
}
