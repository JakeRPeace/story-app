export const STORY_PROMPT_TOPIC_MAX_LENGTH = 80;
export const STORY_PROMPT_LINE_MAX_LENGTH = 120;
export const MAX_STORY_PROMPT_IDEAS = 4;
export const MAX_STORY_PROMPT_TALKING_POINTS = 3;

const CONTROL_AND_BIDI_RE = /[\u0000-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const DISALLOWED_CONTACT_RE = /(?:@|https?:\/\/|www\.|\d[\d\s().-]{5,}\d)/i;
const INAPPROPRIATE_TEXT_RE = /\b(?:sex|sexual|sexually|sexy|porn|nude|naked|erotic|fetish|rape|murder|suicide|kill|killing|killed)\b/i;
const TOPIC_CHAR_RE = /^[A-Za-z0-9 .,'’\-]+$/;
const TOPIC_EDGE_RE = /^[ .,'’\-]+|[ .,'’\-]+$/g;

/** Theme words. Any other word is treated as a name, compared without regard to case. */
const THEME_WORD_ALLOWLIST = new Set([
  'adventure',
  'autumn',
  'baking',
  'beach',
  'bedtime',
  'birthday',
  'breakfast',
  'cake',
  'calm',
  'camping',
  'christmas',
  'cocoa',
  'cookies',
  'cooking',
  'courage',
  'cozy',
  'day',
  'days',
  'dinner',
  'encouragement',
  'fall',
  'family',
  'farm',
  'fishing',
  'flower',
  'flowers',
  'food',
  'garden',
  'gardening',
  'holiday',
  'holidays',
  'home',
  'kitchen',
  'kites',
  'lunch',
  'memories',
  'memory',
  'morning',
  'mountain',
  'music',
  'night',
  'ocean',
  'outside',
  'pancakes',
  'park',
  'picnic',
  'pie',
  'playful',
  'puddles',
  'rainy',
  'recipe',
  'river',
  'school',
  'silly',
  'snow',
  'song',
  'songs',
  'soup',
  'spring',
  'stories',
  'story',
  'summer',
  'tea',
  'tradition',
  'traditions',
  'tree',
  'trees',
  'weather',
  'weekend',
  'winter',
]);

export type StoryPromptIdeaText = {
  prompt: string;
  talkingPoints: string[];
};

export function stripStoryPromptControls(value: string): string {
  return value
    .replace(/[\t-\r\u0085\u2028\u2029]+/g, ' ')
    .replace(CONTROL_AND_BIDI_RE, '');
}

export function sanitizeStoryPromptLine(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = stripStoryPromptControls(value).replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  return Array.from(cleaned).slice(0, maxLength).join('').trimEnd() || undefined;
}

export function containsDisallowedStoryPromptText(value: string): boolean {
  return DISALLOWED_CONTACT_RE.test(value) || INAPPROPRIATE_TEXT_RE.test(value);
}

/** Locale-invariant case fold so name matching does not depend on the server locale. */
export function foldStoryPromptCase(value: string): string {
  return value.toLowerCase();
}

function topicWordLooksLikeName(word: string): boolean {
  const folded = foldStoryPromptCase(word);
  if (folded.length < 2) return false;
  return !THEME_WORD_ALLOWLIST.has(folded);
}

/**
 * Restricts a free-text topic to letters, numbers, and basic punctuation.
 * Words are lowercased before the name check, so "Emma" and "emma" match the same way.
 * An empty result means "no topic", which is allowed.
 */
export function storyPromptTopicIssue(value: string | undefined): { error?: string; topic?: string } {
  if (value == null || value === '') return {};
  if (Array.from(value.trim()).length > STORY_PROMPT_TOPIC_MAX_LENGTH) {
    return { error: 'Topic is too long' };
  }
  const line = sanitizeStoryPromptLine(value, STORY_PROMPT_TOPIC_MAX_LENGTH);
  if (!line) return {};
  if (!TOPIC_CHAR_RE.test(line) || containsDisallowedStoryPromptText(line)) {
    return { error: 'Share a short theme word without contact details or links' };
  }
  const topic = line.replace(TOPIC_EDGE_RE, '');
  if (!topic) {
    return { error: 'Share a short theme word without contact details or links' };
  }
  const words = topic.split(/[^A-Za-z]+/).filter((word) => word.length >= 2);
  if (words.some(topicWordLooksLikeName)) {
    return { error: 'Use a general topic word, not a name' };
  }
  return { topic };
}

export function parseStoryPromptIdeas(raw: unknown): StoryPromptIdeaText[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const rawIdeas = (raw as { ideas?: unknown }).ideas;
  if (!Array.isArray(rawIdeas)) return [];

  const seenPrompts = new Set<string>();
  const ideas: StoryPromptIdeaText[] = [];
  for (const item of rawIdeas) {
    if (ideas.length >= MAX_STORY_PROMPT_IDEAS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const candidate = item as { prompt?: unknown; talkingPoints?: unknown };
    const prompt = sanitizeStoryPromptLine(candidate.prompt, STORY_PROMPT_LINE_MAX_LENGTH);
    if (!prompt || containsDisallowedStoryPromptText(prompt)) continue;
    const promptKey = foldStoryPromptCase(prompt);
    if (seenPrompts.has(promptKey)) continue;
    if (!Array.isArray(candidate.talkingPoints)) continue;

    const seenPoints = new Set<string>();
    const talkingPoints: string[] = [];
    for (const rawPoint of candidate.talkingPoints) {
      if (talkingPoints.length >= MAX_STORY_PROMPT_TALKING_POINTS) break;
      const point = sanitizeStoryPromptLine(rawPoint, STORY_PROMPT_LINE_MAX_LENGTH);
      if (!point || containsDisallowedStoryPromptText(point)) continue;
      const pointKey = foldStoryPromptCase(point);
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
