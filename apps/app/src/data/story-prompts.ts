import { supabaseStoriesSelected } from './hosted-preview';
import { getSupabaseClient } from './supabase-client';
import {
  containsDisallowedStoryPromptText,
  foldStoryPromptCase,
  parseStoryPromptIdeas,
  sanitizeStoryPromptLine,
  storyPromptTopicIssue,
  stripStoryPromptControls,
  STORY_PROMPT_LINE_MAX_LENGTH,
  STORY_PROMPT_TOPIC_MAX_LENGTH,
} from '../shared/story-prompt-sanitize';

export {
  containsDisallowedStoryPromptText,
  foldStoryPromptCase,
  parseStoryPromptIdeas,
  sanitizeStoryPromptLine,
  storyPromptTopicIssue,
  STORY_PROMPT_LINE_MAX_LENGTH,
  STORY_PROMPT_TOPIC_MAX_LENGTH,
};

export const STORY_PROMPT_GEMINI_DISCLOSURE =
  'Your topic is sent to Google Gemini to suggest ideas. Google may keep it briefly for safety checks. Don’t include names.';
export const STORY_PROMPT_LOCAL_DISCLOSURE =
  'Showing local preview ideas on this device. Nothing from this preview is sent to Google.';

/** Disclosure for the path the next request will use, before that request is sent. */
export function storyPromptDisclosure(hosted: boolean = supabaseStoriesSelected): string {
  return hosted ? STORY_PROMPT_GEMINI_DISCLOSURE : STORY_PROMPT_LOCAL_DISCLOSURE;
}

export const STORY_PROMPT_THEMES = [
  { value: 'memories', label: 'Childhood memories' },
  { value: 'bedtime', label: 'Bedtime & calm' },
  { value: 'playful', label: 'Silly & playful' },
  { value: 'traditions', label: 'Family traditions' },
  { value: 'encouragement', label: 'Warm encouragement' },
] as const;

export type StoryPromptTheme = (typeof STORY_PROMPT_THEMES)[number]['value'];

export type StoryPromptIdea = {
  prompt: string;
  talkingPoints: string[];
};

export type StoryPromptResult = {
  ideas: StoryPromptIdea[];
  source: 'gemini' | 'local-preview';
};

export class StoryPromptsUnavailableError extends Error {
  constructor(message = 'We couldn’t load story ideas right now. You can still choose a prompt above or tell your own story.') {
    super(message);
    this.name = 'StoryPromptsUnavailableError';
  }
}

/** Personal Story Prompt Spark is hidden unless EXPO_PUBLIC_STORY_PROMPTS is exactly `on`. */
export function isStoryPromptsEnabled(flagValue: string | undefined = process.env.EXPO_PUBLIC_STORY_PROMPTS): boolean {
  return flagValue === 'on';
}

export function normalizeStoryPromptTopicInput(value: string): string {
  return Array.from(stripStoryPromptControls(value)).slice(0, STORY_PROMPT_TOPIC_MAX_LENGTH).join('');
}

export function validateStoryPromptTopic(value: string | undefined): { ok: true; topic?: string } | { ok: false; message: string } {
  const issue = storyPromptTopicIssue(value);
  if (issue.error) return { ok: false, message: issue.error.endsWith('.') ? issue.error : `${issue.error}.` };
  return issue.topic ? { ok: true, topic: issue.topic } : { ok: true };
}

const LOCAL_PREVIEW_BANK: Record<StoryPromptTheme, StoryPromptIdea[]> = {
  memories: [
    {
      prompt: 'A favorite game you played outside as a kid',
      talkingPoints: ['Where you loved to play', 'Who played alongside you', 'What made it so much fun'],
    },
    {
      prompt: 'A small adventure that turned into a big memory',
      talkingPoints: ['What you set out to do', 'A surprise along the way', 'Why you still smile about it'],
    },
    {
      prompt: 'Something you learned to make with your own hands',
      talkingPoints: ['Who showed you the first steps', 'The trickiest part to learn', 'How proud you felt finishing'],
    },
  ],
  bedtime: [
    {
      prompt: 'A quiet, cozy evening you love to remember',
      talkingPoints: ['The sounds and lights around you', 'What made the moment feel peaceful', 'A gentle wish for good dreams'],
    },
    {
      prompt: 'A comforting bedtime story about a sleepy garden',
      talkingPoints: ['Who lives in the garden at dusk', 'How the night sky settles in', 'A calm way to say goodnight'],
    },
    {
      prompt: 'What you like to think about when winding down',
      talkingPoints: ['A favorite peaceful place', 'Small things that bring calm', 'A warm goodnight message'],
    },
  ],
  playful: [
    {
      prompt: 'A funny mix-up that still makes everyone laugh',
      talkingPoints: ['What was supposed to happen', 'The silly twist no one expected', 'How everyone reacted'],
    },
    {
      prompt: 'An imaginary pet you would invite to tea',
      talkingPoints: ['What silly creature shows up', 'Its favorite snack and trick', 'Where the two of you explore'],
    },
    {
      prompt: 'The silliest weather day you can remember',
      talkingPoints: ['What the sky or wind did', 'How you stayed dry or jumped in puddles', 'The funniest part of the day'],
    },
  ],
  traditions: [
    {
      prompt: 'A kitchen smell that always feels like home',
      talkingPoints: ['What was cooking or baking', 'Who gathered around the table', 'Your favorite part to taste'],
    },
    {
      prompt: 'A seasonal tradition you look forward to each year',
      talkingPoints: ['How the tradition begins', 'A small detail that makes it special', 'Why you want to pass it along'],
    },
    {
      prompt: 'A simple weekend ritual from growing up',
      talkingPoints: ['How the morning started', 'What everyone did together', 'A moment you hope never fades'],
    },
  ],
  encouragement: [
    {
      prompt: 'A time you felt nervous and tried anyway',
      talkingPoints: ['What felt big or scary at first', 'What helped you take the first step', 'How you felt afterward'],
    },
    {
      prompt: 'Three small things you admire about growing curious',
      talkingPoints: ['Why asking questions is wonderful', 'How mistakes help us learn', 'A reminder that you are always cheering them on'],
    },
    {
      prompt: 'A pep talk for a rainy or wiggly day',
      talkingPoints: ['A gentle way to pause and breathe', 'Something cheerful to look forward to', 'A warm hug in words'],
    },
  ],
};

/** Offline/local-preview fallback when running without hosted Supabase. */
export function buildLocalPreviewIdeas(theme: StoryPromptTheme, topic?: string): StoryPromptIdea[] {
  const base = LOCAL_PREVIEW_BANK[theme];
  if (!topic) return base;
  const themedPrompt = sanitizeStoryPromptLine(`A ${theme === 'bedtime' ? 'cozy' : 'favorite'} story about ${topic}`, 120);
  if (!themedPrompt || containsDisallowedStoryPromptText(themedPrompt)) return base;
  return [
    {
      prompt: themedPrompt,
      talkingPoints: [
        `How ${topic} first became special to you`,
        'A favorite detail you still picture clearly',
        'What you would love to share about it together',
      ],
    },
    ...base.slice(0, 2),
  ];
}

export type StoryPromptInvokeFn = (body: { theme: StoryPromptTheme; topic?: string }) => Promise<{
  data: unknown;
  error: { context?: unknown } | null;
}>;

/**
 * Fetches personal-story prompt ideas. Only sends the chosen mood and optional
 * non-PII keyword — never child names, emails, Bookshelf IDs, or media.
 */
export async function fetchStoryPromptIdeas(
  input: { theme: StoryPromptTheme; topic?: string },
  deps?: {
    enabled?: boolean;
    hosted?: boolean;
    invoke?: StoryPromptInvokeFn;
  },
): Promise<StoryPromptResult> {
  const enabled = deps?.enabled ?? isStoryPromptsEnabled();
  if (!enabled) {
    throw new StoryPromptsUnavailableError('Story ideas are turned off in this build.');
  }

  const checkedTopic = validateStoryPromptTopic(input.topic);
  if (!checkedTopic.ok) {
    throw new StoryPromptsUnavailableError(checkedTopic.message);
  }

  const hosted = deps?.hosted ?? supabaseStoriesSelected;
  if (!hosted) {
    return {
      ideas: buildLocalPreviewIdeas(input.theme, checkedTopic.topic),
      source: 'local-preview',
    };
  }

  const requestBody: { theme: StoryPromptTheme; topic?: string } = {
    theme: input.theme,
    ...(checkedTopic.topic ? { topic: checkedTopic.topic } : {}),
  };

  try {
    const invoke: StoryPromptInvokeFn = deps?.invoke ?? (async (body) => {
      const client = await getSupabaseClient();
      return client.functions.invoke('story-prompts', { body });
    });
    const { data, error } = await invoke(requestBody);
    if (error) {
      const context = error.context;
      if (context instanceof Response) {
        try {
          const errorBody = await context.clone().json() as { error?: unknown };
          if (typeof errorBody.error === 'string' && errorBody.error.trim()) {
            throw new StoryPromptsUnavailableError(errorBody.error.trim());
          }
        } catch (cause) {
          if (cause instanceof StoryPromptsUnavailableError) throw cause;
        }
      }
      throw new StoryPromptsUnavailableError();
    }
    const ideas = parseStoryPromptIdeas(data);
    if (ideas.length === 0) {
      throw new StoryPromptsUnavailableError();
    }
    return { ideas, source: 'gemini' };
  } catch (error) {
    if (error instanceof StoryPromptsUnavailableError) throw error;
    throw new StoryPromptsUnavailableError();
  }
}
