import { supabaseStoriesSelected } from './hosted-preview';
import { DRAFT_PROMPT_MAX_LENGTH } from './local-manifest-core';
import { getSupabaseClient } from './supabase-client';

export const STORY_PROMPT_TOPIC_MAX_LENGTH = 80;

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

const CONTROL_AND_BIDI_RE = /[\u0000-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const DISALLOWED_TOPIC_RE = /(?:@|https?:\/\/|www\.|\d[\d\s().-]{5,}\d)/i;
const MAX_IDEAS = 4;
const MAX_TALKING_POINTS = 3;
const MAX_TALKING_POINT_LENGTH = 120;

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
  const clean = value
    .replace(/[\t-\r\u0085\u2028\u2029]+/g, ' ')
    .replace(CONTROL_AND_BIDI_RE, '');
  return Array.from(clean).slice(0, STORY_PROMPT_TOPIC_MAX_LENGTH).join('');
}

export function validateStoryPromptTopic(value: string | undefined): { ok: true; topic?: string } | { ok: false; message: string } {
  if (!value) return { ok: true };
  const cleaned = normalizeStoryPromptTopicInput(value).replace(/\s+/g, ' ').trim();
  if (!cleaned) return { ok: true };
  if (DISALLOWED_TOPIC_RE.test(cleaned)) {
    return { ok: false, message: 'Share a short theme word without contact details or links.' };
  }
  return { ok: true, topic: cleaned };
}

function sanitizeLine(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/[\t-\r\u0085\u2028\u2029]+/g, ' ')
    .replace(CONTROL_AND_BIDI_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return undefined;
  return Array.from(cleaned).slice(0, maxLength).join('').trimEnd() || undefined;
}

export function parseStoryPromptIdeas(raw: unknown): StoryPromptIdea[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const rawIdeas = (raw as { ideas?: unknown }).ideas;
  if (!Array.isArray(rawIdeas)) return [];

  const seenPrompts = new Set<string>();
  const ideas: StoryPromptIdea[] = [];
  for (const item of rawIdeas) {
    if (ideas.length >= MAX_IDEAS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const candidate = item as { prompt?: unknown; talkingPoints?: unknown };
    const prompt = sanitizeLine(candidate.prompt, Math.min(120, DRAFT_PROMPT_MAX_LENGTH));
    if (!prompt) continue;
    const promptKey = prompt.toLocaleLowerCase();
    if (seenPrompts.has(promptKey)) continue;
    if (!Array.isArray(candidate.talkingPoints)) continue;

    const seenPoints = new Set<string>();
    const talkingPoints: string[] = [];
    for (const rawPoint of candidate.talkingPoints) {
      if (talkingPoints.length >= MAX_TALKING_POINTS) break;
      const point = sanitizeLine(rawPoint, MAX_TALKING_POINT_LENGTH);
      if (!point) continue;
      const pointKey = point.toLocaleLowerCase();
      if (seenPoints.has(pointKey)) continue;
      seenPoints.add(pointKey);
      talkingPoints.push(point);
    }
    if (talkingPoints.length === 0) continue;

    seenPrompts.add(promptKey);
    ideas.push({ prompt, talkingPoints });
  }
  return ideas;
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
  const themedPrompt = sanitizeLine(`A ${theme === 'bedtime' ? 'cozy' : 'favorite'} story about ${topic}`, 120);
  if (!themedPrompt) return base;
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
