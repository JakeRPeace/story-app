/**
 * Invented placeholder clips for the Story Player, keyed by Story id.
 * Each is a 12-second title card with a soft tone, generated with ffmpeg: no
 * real people, voices or footage. Real family media waits on the
 * deletion/retention (A-05) and recording/upload (A-06) decisions.
 *
 * Bundled with require() so the clips play offline on iOS, Android and web.
 * Screens never import these directly; they reach them through StoryRepository.
 */
export const sampleMediaByStoryId: Readonly<Record<string, number>> = {
  'story-peter-rabbit': require('@/assets/sample-media/story-peter-rabbit.mp4'),
  'story-velveteen-rabbit': require('@/assets/sample-media/story-velveteen-rabbit.mp4'),
  'story-when-grandma-was-little': require('@/assets/sample-media/story-when-grandma-was-little.mp4'),
};

export const sampleClipKeys = ['sample-recording'] as const;
export const sampleClipByKey: Readonly<Record<string, number>> = {
  'sample-recording': sampleMediaByStoryId['story-when-grandma-was-little'],
};
