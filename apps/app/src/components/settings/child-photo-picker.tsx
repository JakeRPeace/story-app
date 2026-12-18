import { reportClientFailure } from '@/data/client-failure-reporting';
import { PlayerButton } from '@/components/player/player-buttons';
import { preparePickedChildPhoto } from '@/lib/prepare-child-photo';

export function ChildPhotoPicker({
  disabled,
  onPhoto,
  onError,
}: {
  disabled?: boolean;
  onPhoto: (bytes: Uint8Array) => void;
  onError: (message: string) => void;
}) {
  return (
    <PlayerButton
      label="Choose photo"
      testID="child-photo-choose"
      disabled={disabled}
      onPress={() => {
        void preparePickedChildPhoto()
          .then((bytes) => { if (bytes) onPhoto(bytes); })
          .catch((error: unknown) => {
            reportClientFailure({ source: 'family', phase: 'prepareChildPhoto', error });
            onError(error instanceof Error ? error.message : 'This photo could not be prepared. Try another one.');
          });
      }}
    />
  );
}
