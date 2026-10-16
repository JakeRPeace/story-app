import { useLocalSearchParams } from 'expo-router';

import { BookshelfScreen } from '@/components/bookshelf/bookshelf-screen';

export default function BookshelfRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BookshelfScreen bookshelfId={id ?? ''} />;
}
