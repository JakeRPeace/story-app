import { useLocalSearchParams } from 'expo-router';

import { ChildSettingsScreen } from '@/components/settings/child-settings-screen';

export default function ChildSettingsRoute() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const bookshelfId = Array.isArray(id) ? id[0] : id;
  return <ChildSettingsScreen bookshelfId={bookshelfId ?? ''} />;
}
