import { Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';

import { BookshelfScreen } from '@/components/bookshelf/bookshelf-screen';

export default function BookshelfRoute() {
  const { id, readerId } = useLocalSearchParams<{ id: string; readerId?: string }>();
  const [storyTime, setStoryTime] = useState(false);

  usePreventRemove(storyTime, ({ data, repeat }) => {
    const type = String(data.action.type);
    if (!['GO_BACK', 'POP', 'POP_TO_TOP'].includes(type)) repeat();
  });

  return (
    <>
      <Stack.Screen options={{ headerShown: !storyTime, gestureEnabled: !storyTime }} />
      <StatusBar style={storyTime ? 'light' : 'dark'} />
      <BookshelfScreen bookshelfId={id ?? ''} readerId={readerId} onStoryTimeChange={setStoryTime} />
    </>
  );
}
