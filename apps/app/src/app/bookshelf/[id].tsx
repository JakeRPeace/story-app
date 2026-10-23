import { useLocalSearchParams } from 'expo-router';

import { BookshelfScreen } from '@/components/bookshelf/bookshelf-screen';

export default function BookshelfRoute() {
  const { id, readerId } = useLocalSearchParams<{ id: string; readerId?: string }>();
  return <BookshelfScreen bookshelfId={id ?? ''} readerId={readerId} />;
}
