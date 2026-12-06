import type { StoryPromptsEnv } from './env.ts';

export const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
export const GEMINI_STORY_PROMPTS_MODEL = 'gemini-4-hydrogen';
export const GEMINI_API_REVISION = '2026-05-20';

export const STORY_PROMPT_THEMES = [
  'memories',
  'bedtime',
  'playful',
  'traditions',
  'encouragement',
] as const;

export type StoryPromptTheme = (typeof STORY_PROMPT_THEMES)[number];

export type StoryPromptIdea = {
  prompt: string;
  talkingPoints: string[];
};

const THEME_DESCRIPTIONS: Record<StoryPromptTheme, string> = {
  memories: 'warm childhood memories and favorite moments growing up',
  bedtime: 'gentle, cozy, calming stories for winding down at bedtime',
  playful: 'silly, lighthearted, playful stories that spark a smile',
  traditions: 'family traditions, cooking, holidays, and everyday rituals',
  encouragement: 'kind words, courage, and reassurance for a child to revisit anytime',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_AND_BIDI_RE = /[\u0000-\u001f\u007f-\u009f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const DISALLOWED_TOPIC_RE = /(?:@|https?:\/\/|www\.|\d[\d\s().-]{5,}\d)/i;

const MAX_TOPIC_LENGTH = 80;
const MAX_IDEAS = 4;
const MAX_PROMPT_LENGTH = 120;
const MAX_TALKING_POINT_LENGTH = 120;
const MAX_TALKING_POINTS = 3;
const RATE_LIMIT_MAX_REQUESTS = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_KEYS = 500;

const SYSTEM_INSTRUCTION = [
  'You help grandparents, relatives, and family friends choose a warm personal story to record for a young child in Family Story.',
  'Return 3 or 4 distinct, inviting personal-story prompts tailored to the chosen theme and optional topic word.',
  'For each prompt, include 2 or 3 short, natural talking points that help the speaker tell the story in their own voice.',
  'Keep every prompt under 90 characters and every talking point under 90 characters.',
  'Use simple, warm, everyday language with typographic apostrophes when using contractions.',
  'Never invent or include personal names, emails, addresses, or phone numbers; refer to the listener neutrally when needed.',
].join(' ');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    ideas: {
      type: 'array',
      description: 'Three or four warm personal-story prompts with brief talking points.',
      items: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'A short, warm personal story prompt under 90 characters.',
          },
          talkingPoints: {
            type: 'array',
            description: 'Two or three brief, natural talking-point cues for telling the story.',
            items: {
              type: 'string',
              description: 'A single short talking-point cue under 90 characters.',
            },
          },
        },
        required: ['prompt', 'talkingPoints'],
        additionalProperties: false,
      },
    },
  },
  required: ['ideas'],
  additionalProperties: false,
} as const;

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

function isStoryPromptTheme(value: unknown): value is StoryPromptTheme {
  return typeof value === 'string' && (STORY_PROMPT_THEMES as readonly string[]).includes(value);
}

function buildUserPrompt(theme: StoryPromptTheme, topic?: string): string {
  const description = THEME_DESCRIPTIONS[theme];
  if (topic) {
    return `Theme: ${description}. Optional topic word: "${topic}". Suggest 3 or 4 warm personal story prompts with 2 or 3 gentle talking points each.`;
  }
  return `Theme: ${description}. Suggest 3 or 4 warm personal story prompts with 2 or 3 gentle talking points each.`;
}

function extractInteractionOutputText(interaction: unknown): string | undefined {
  if (!interaction || typeof interaction !== 'object' || Array.isArray(interaction)) return undefined;
  const record = interaction as { status?: unknown; steps?: unknown };
  if (typeof record.status === 'string' && record.status !== 'completed') return undefined;
  if (!Array.isArray(record.steps) || record.steps.length === 0) return undefined;

  const chunks: string[] = [];
  for (let i = record.steps.length - 1; i >= 0; i -= 1) {
    const step = record.steps[i];
    if (!step || typeof step !== 'object' || Array.isArray(step)) break;
    const typedStep = step as { type?: unknown; content?: unknown };
    if (typedStep.type !== 'model_output') {
      if (chunks.length > 0) break;
      continue;
    }
    if (!Array.isArray(typedStep.content)) continue;
    const stepParts: string[] = [];
    for (const part of typedStep.content) {
      if (!part || typeof part !== 'object' || Array.isArray(part)) continue;
      const typedPart = part as { type?: unknown; text?: unknown };
      if (typedPart.type === 'text' && typeof typedPart.text === 'string') {
        stepParts.push(typedPart.text);
      }
    }
    if (stepParts.length > 0) {
      chunks.unshift(stepParts.join(''));
    }
  }
  const combined = chunks.join('').trim();
  return combined || undefined;
}

function parseGeneratedIdeas(rawText: string): StoryPromptIdea[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
  const rawIdeas = (parsed as { ideas?: unknown }).ideas;
  if (!Array.isArray(rawIdeas)) return [];

  const seenPrompts = new Set<string>();
  const ideas: StoryPromptIdea[] = [];
  for (const candidate of rawIdeas) {
    if (ideas.length >= MAX_IDEAS) break;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const item = candidate as { prompt?: unknown; talkingPoints?: unknown };
    const prompt = sanitizeLine(item.prompt, MAX_PROMPT_LENGTH);
    if (!prompt) continue;
    const promptKey = prompt.toLocaleLowerCase();
    if (seenPrompts.has(promptKey)) continue;
    if (!Array.isArray(item.talkingPoints)) continue;

    const seenPoints = new Set<string>();
    const talkingPoints: string[] = [];
    for (const rawPoint of item.talkingPoints) {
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

/**
 * Generates personal-story prompt ideas via the Gemini Interactions API (`gemini-4-hydrogen`, `store: false`).
 * Never accepts child names, emails, or media, and never logs request or prompt text.
 */
export function createStoryPromptsHandler(
  env: StoryPromptsEnv,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  const requestTimestampsByUser = new Map<string, number[]>();

  function allowRequest(userId: string): boolean {
    const currentTime = now();
    const windowStart = currentTime - RATE_LIMIT_WINDOW_MS;
    if (requestTimestampsByUser.size > RATE_LIMIT_MAX_KEYS) {
      for (const [key, timestamps] of requestTimestampsByUser) {
        const recent = timestamps.filter((timestamp) => timestamp > windowStart);
        if (recent.length === 0) {
          requestTimestampsByUser.delete(key);
        } else {
          requestTimestampsByUser.set(key, recent);
        }
      }
    }
    const recent = (requestTimestampsByUser.get(userId) ?? []).filter((timestamp) => timestamp > windowStart);
    if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
      requestTimestampsByUser.set(userId, recent);
      return false;
    }
    recent.push(currentTime);
    requestTimestampsByUser.set(userId, recent);
    return true;
  }

  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin');
    const allowedOrigin = env.STORY_PROMPTS_ALLOWED_ORIGIN || env.MUX_UPLOAD_ALLOWED_ORIGIN || 'https://story.peaces.lol';
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      ...(origin === allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });

    if (origin && origin !== allowedOrigin) return reply(403, { error: 'Story ideas are unavailable' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Story ideas are unavailable' });

    const enabled = env.STORY_PROMPTS_ENABLED === 'on';
    const supabaseUrl = env.SUPABASE_URL?.trim();
    const publicKey = env.SUPABASE_PUBLISHABLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim();
    const geminiApiKey = env.GEMINI_API_KEY?.trim();
    if (!enabled || !supabaseUrl || !publicKey || !geminiApiKey) {
      return reply(501, { error: 'Story ideas are unavailable' });
    }

    const authorization = request.headers.get('authorization') ?? '';
    if (!authorization.startsWith('Bearer ') || authorization.length <= 'Bearer '.length) {
      return reply(401, { error: 'Sign-in required' });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return reply(400, { error: 'Invalid request' });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return reply(400, { error: 'Invalid request' });
    }
    const payload = body as Record<string, unknown>;
    const allowedKeys = new Set(['theme', 'topic']);
    if (Object.keys(payload).some((key) => !allowedKeys.has(key))) {
      return reply(400, { error: 'Invalid request' });
    }
    if (!isStoryPromptTheme(payload.theme)) {
      return reply(400, { error: 'Choose a valid story theme' });
    }
    let topic: string | undefined;
    if (payload.topic !== undefined && payload.topic !== null) {
      if (typeof payload.topic !== 'string') {
        return reply(400, { error: 'Invalid topic' });
      }
      if (Array.from(payload.topic.trim()).length > MAX_TOPIC_LENGTH) {
        return reply(400, { error: 'Topic is too long' });
      }
      topic = sanitizeLine(payload.topic, MAX_TOPIC_LENGTH);
      if (topic && DISALLOWED_TOPIC_RE.test(topic)) {
        return reply(400, { error: 'Share a short theme word without contact details or links' });
      }
    }

    try {
      const userResponse = await fetcher(new URL('/auth/v1/user', supabaseUrl), {
        headers: { apikey: publicKey, Authorization: authorization },
      });
      if (!userResponse.ok) return reply(401, { error: 'Sign-in required' });
      const user = await userResponse.json();
      const userId = typeof user?.id === 'string' ? user.id : '';
      if (!UUID_RE.test(userId)) return reply(401, { error: 'Sign-in required' });

      if (!allowRequest(userId)) {
        return reply(429, { error: 'Too many requests. Try again in a moment.' });
      }

      const geminiResponse = await fetcher(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey,
          'Api-Revision': GEMINI_API_REVISION,
        },
        body: JSON.stringify({
          model: GEMINI_STORY_PROMPTS_MODEL,
          store: false,
          system_instruction: SYSTEM_INSTRUCTION,
          input: buildUserPrompt(payload.theme, topic),
          generation_config: {
            thinking_level: 'low',
            max_output_tokens: 32768,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: RESPONSE_SCHEMA,
          },
        }),
      });
      if (!geminiResponse.ok) {
        return reply(502, { error: 'Story ideas are unavailable right now' });
      }

      const interaction = await geminiResponse.json();
      const outputText = extractInteractionOutputText(interaction);
      if (!outputText) {
        return reply(502, { error: 'Story ideas are unavailable right now' });
      }
      const ideas = parseGeneratedIdeas(outputText);
      if (ideas.length === 0) {
        return reply(502, { error: 'Story ideas are unavailable right now' });
      }
      return reply(200, { ideas });
    } catch {
      return reply(502, { error: 'Story ideas are unavailable right now' });
    }
  };
}
